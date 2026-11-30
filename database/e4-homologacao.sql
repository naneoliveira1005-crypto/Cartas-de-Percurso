begin;

alter table private.e4_grupos add column homologacao boolean not null default false;
create table private.e4_acessos_homologacao (
  id uuid primary key default gen_random_uuid(),
  grupo uuid not null references private.e4_grupos(id),
  chave_hash text not null unique,
  pesquisadora boolean not null default false,
  expira_em timestamptz not null
);
alter table private.e4_acessos_homologacao enable row level security;
revoke all on private.e4_acessos_homologacao from public, anon, authenticated;

alter table private.e4_producoes alter column autora drop not null,
  add column homologadora uuid references private.e4_acessos_homologacao(id),
  add check (num_nonnulls(autora, homologadora) = 1);
alter table private.e4_solicitacoes alter column autora drop not null,
  add column homologadora uuid references private.e4_acessos_homologacao(id),
  add check (num_nonnulls(autora, homologadora) = 1);

create table private.e4_respostas (
  id uuid primary key default gen_random_uuid(),
  solicitacao uuid not null references private.e4_solicitacoes(id),
  resposta text not null check (length(resposta) between 1 and 4000),
  criada_em timestamptz not null default clock_timestamp()
);
alter table private.e4_respostas enable row level security;
revoke all on private.e4_respostas from public, anon, authenticated;
create index on private.e4_respostas(solicitacao, criada_em);

create function private.e4_historico_solicitacoes(p_grupo uuid, p_homologacao boolean)
returns jsonb language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object('respostas',
    coalesce((select jsonb_agg(r order by r.criada_em, r.id) from private.e4_respostas r
      where r.solicitacao=s.id), '[]')) order by s.criada_em desc,s.id), '[]')
  from private.e4_solicitacoes s join private.e4_grupos g on g.id=s.grupo
  where g.homologacao=p_homologacao and (p_grupo is null or s.grupo=p_grupo);
$$;
revoke all on function private.e4_historico_solicitacoes(uuid,boolean) from public, anon, authenticated;

create function private.e4_inserir_resposta(p_dados jsonb,p_grupo uuid,p_homologacao boolean)
returns jsonb language plpgsql set search_path='' as $$
declare
  v_id uuid;
  v_texto text := btrim(p_dados->>'resposta');
begin
  if coalesce(length(v_texto),0) not between 1 and 4000 then raise exception 'RESPOSTA_INVALIDA'; end if;
  insert into private.e4_respostas(solicitacao,resposta)
    select s.id,v_texto from private.e4_solicitacoes s join private.e4_grupos g on g.id=s.grupo
    where s.id=(p_dados->>'solicitacao')::uuid and g.homologacao=p_homologacao
      and (p_grupo is null or s.grupo=p_grupo)
    returning id into v_id;
  if v_id is null then raise exception 'SOLICITACAO_INVALIDA'; end if;
  return jsonb_build_object('id',v_id);
end;
$$;
revoke all on function private.e4_inserir_resposta(jsonb,uuid,boolean) from public, anon, authenticated;

create or replace function public.e4_entrelacos(p_token text, p_pesquisadora boolean, p_acao text, p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  participante_id uuid;
  grupo_id uuid;
  movimento_num int;
  atual private.e4_producoes;
  grupo_nome text;
  teste private.e4_acessos_homologacao;
begin
  select a.* into teste from private.e4_acessos_homologacao a
    join private.e4_grupos g on g.id=a.grupo and g.homologacao
    where a.chave_hash=encode(extensions.digest(btrim(p_token),'sha256'),'hex')
      and a.expira_em > now();
  if teste.id is not null and teste.pesquisadora is distinct from p_pesquisadora then
    raise exception 'ACESSO_NEGADO';
  end if;
  if teste.id is not null and teste.pesquisadora then
    if p_acao='responder' then
      return private.e4_inserir_resposta(p_dados,teste.grupo,true);
    elsif p_acao='painel' then
      return jsonb_build_object(
        'homologacao',true,
        'grupos',(select jsonb_agg(g) from private.e4_grupos g where g.id=teste.grupo),
        'integrantes','[]'::jsonb,
        'producoes',coalesce((select jsonb_agg(p order by p.movimento,p.revisao desc)
          from private.e4_producoes p where p.grupo=teste.grupo),'[]'),
        'solicitacoes',private.e4_historico_solicitacoes(teste.grupo,true));
    end if;
    raise exception 'ACAO_INVALIDA';
  end if;
  if p_pesquisadora is true then
    perform private.percurso_admin_validar(p_token);
    if p_acao = 'criar_grupo' then
      insert into private.e4_grupos(nome) values (btrim(p_dados->>'nome')) returning id into grupo_id;
      return jsonb_build_object('id', grupo_id);
    elsif p_acao = 'atribuir_grupo' then
      participante_id := (p_dados->>'participante')::uuid;
      grupo_id := (p_dados->>'grupo')::uuid;
      if exists (select 1 from private.e4_grupos where id=grupo_id and homologacao) then
        raise exception 'GRUPO_INVALIDO';
      end if;
      if grupo_id is null then
        delete from private.e4_integrantes where participante = participante_id;
      else
        insert into private.e4_integrantes(participante, grupo) values (participante_id, grupo_id)
        on conflict (participante) do update set grupo = excluded.grupo;
      end if;
      return jsonb_build_object('ok', true);
    elsif p_acao = 'painel' then
      return jsonb_build_object(
        'grupos', coalesce((select jsonb_agg(g order by g.nome) from private.e4_grupos g where not g.homologacao), '[]'),
        'integrantes', coalesce((select jsonb_agg(i) from private.e4_integrantes i), '[]'),
        'producoes', coalesce((select jsonb_agg(p order by p.grupo,p.movimento,p.revisao desc) from private.e4_producoes p where p.homologadora is null), '[]')
      );
    end if;
    raise exception 'ACAO_INVALIDA';
  end if;

  if teste.id is not null then
    grupo_id := teste.grupo;
  else
    participante_id := private.percurso_identificar(p_token);
    if exists (select 1 from private.e4_suspensoes where participante = participante_id) then
      raise exception 'E4_ACESSO_SUSPENSO';
    end if;
    if not exists (select 1 from private.percurso_modulos where id = 'e4' and liberado) then
      raise exception 'E4_AINDA_NAO_LIBERADO';
    end if;
    select i.grupo into grupo_id from private.e4_integrantes i join private.e4_grupos g on g.id=i.grupo
      where i.participante=participante_id and not g.homologacao for share of i;
  end if;
  if grupo_id is null then raise exception 'GRUPO_NAO_ATRIBUIDO'; end if;
  select nome into grupo_nome from private.e4_grupos where id = grupo_id;
  if p_acao = 'carregar' then
    return jsonb_build_object(
      'grupo', grupo_id,
      'nome', grupo_nome,
      'homologacao', teste.id is not null,
      'producoes', coalesce((select jsonb_agg(p order by movimento) from (
        select distinct on (movimento) movimento, revisao, producao, salvo_em
        from private.e4_producoes where grupo = grupo_id order by movimento, revisao desc
      ) p), '[]')
    );
  elsif p_acao = 'solicitacoes' then
    return private.e4_historico_solicitacoes(grupo_id,teste.id is not null);
  elsif p_acao = 'solicitar' then
    if coalesce(length(btrim(p_dados->>'pedido')),0) not between 1 and 4000
      or coalesce(length(btrim(p_dados->>'motivo')),0) not between 1 and 4000 then
      raise exception 'SOLICITACAO_INVALIDA';
    end if;
    insert into private.e4_solicitacoes(grupo, autora, homologadora, pedido, motivo)
    values (grupo_id, participante_id, teste.id, btrim(p_dados->>'pedido'), btrim(p_dados->>'motivo'));
    return jsonb_build_object('ok',true);
  elsif p_acao = 'salvar' then
    if (p_dados->>'grupo')::uuid is distinct from grupo_id then raise exception 'GRUPO_ALTERADO'; end if;
    movimento_num := (p_dados->>'movimento')::int;
    if movimento_num is null or movimento_num not between 1 and 6
      or jsonb_typeof(p_dados->'producao') is distinct from 'object' then
      raise exception 'PRODUCAO_INVALIDA';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(grupo_id::text, movimento_num));
    select * into atual from private.e4_producoes
      where grupo = grupo_id and movimento = movimento_num order by revisao desc limit 1;
    if atual.producao = p_dados->'producao' then
      return jsonb_build_object('revisao', atual.revisao, 'salvo_em', atual.salvo_em);
    end if;
    if (p_dados->>'revisao')::int is distinct from coalesce(atual.revisao, 0) then
      return jsonb_build_object('conflito', true, 'revisao', atual.revisao, 'producao', atual.producao);
    end if;
    insert into private.e4_producoes(grupo, movimento, revisao, producao, autora, homologadora)
      values (grupo_id, movimento_num, coalesce(atual.revisao, 0) + 1, p_dados->'producao', participante_id, teste.id)
      returning * into atual;
    return jsonb_build_object('revisao', atual.revisao, 'salvo_em', atual.salvo_em);
  end if;
  raise exception 'ACAO_INVALIDA';
end;
$$;

create or replace function public.e4_acompanhamento(p_chave text,p_acao text,p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare alvo uuid;
begin
  perform private.percurso_admin_validar(p_chave);
  if p_acao='carregar' then
    return jsonb_build_object(
      'aberto', (select liberado from private.percurso_modulos where id='e4'),
      'suspensas', coalesce((select jsonb_agg(participante) from private.e4_suspensoes),'[]'),
      'solicitacoes', private.e4_historico_solicitacoes(null,false)
    );
  elsif p_acao='responder' then
    return private.e4_inserir_resposta(p_dados,null,false);
  elsif p_acao='abertura' and jsonb_typeof(p_dados->'aberto')='boolean' then
    update private.percurso_modulos set liberado=(p_dados->>'aberto')::boolean where id='e4';
  elsif p_acao='suspensao' and jsonb_typeof(p_dados->'suspensa')='boolean' then
    select id into strict alvo from public.participantes where id=(p_dados->>'participante')::uuid
      and nome_completo='Maria Ziziane Pinto da Silva';
    if (p_dados->>'suspensa')::boolean then
      insert into private.e4_suspensoes values (alvo) on conflict do nothing;
    else
      delete from private.e4_suspensoes where participante=alvo;
    end if;
  else
    raise exception 'ACAO_INVALIDA';
  end if;
  return jsonb_build_object('ok',true);
end;
$$;

insert into private.e4_suspensoes(participante)
select id from public.participantes where nome_completo='Maria Ziziane Pinto da Silva'
on conflict do nothing;

commit;
