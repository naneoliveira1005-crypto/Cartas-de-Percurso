create table private.e4_suspensoes (
  participante uuid primary key references public.participantes(id)
);
create table private.e4_solicitacoes (
  id uuid primary key default gen_random_uuid(),
  grupo uuid not null references private.e4_grupos(id),
  autora uuid not null references public.participantes(id),
  pedido text not null,
  motivo text not null,
  criada_em timestamptz not null default clock_timestamp()
);
alter table private.e4_suspensoes enable row level security;
alter table private.e4_solicitacoes enable row level security;
revoke all on private.e4_suspensoes, private.e4_solicitacoes from public, anon, authenticated;

create or replace function public.e4_entrelacos(p_token text, p_pesquisadora boolean, p_acao text, p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  participante_id uuid;
  grupo_id uuid;
  movimento_num int;
  atual private.e4_producoes;
  grupo_nome text;
begin
  if p_pesquisadora is true then
    perform private.percurso_admin_validar(p_token);
    if p_acao = 'criar_grupo' then
      insert into private.e4_grupos(nome) values (btrim(p_dados->>'nome')) returning id into grupo_id;
      return jsonb_build_object('id', grupo_id);
    elsif p_acao = 'atribuir_grupo' then
      participante_id := (p_dados->>'participante')::uuid;
      grupo_id := (p_dados->>'grupo')::uuid;
      if grupo_id is null then
        delete from private.e4_integrantes where participante = participante_id;
      else
        insert into private.e4_integrantes(participante, grupo) values (participante_id, grupo_id)
        on conflict (participante) do update set grupo = excluded.grupo;
      end if;
      return jsonb_build_object('ok', true);
    elsif p_acao = 'painel' then
      return jsonb_build_object(
        'grupos', coalesce((select jsonb_agg(g order by g.nome) from private.e4_grupos g), '[]'),
        'integrantes', coalesce((select jsonb_agg(i) from private.e4_integrantes i), '[]'),
        'producoes', coalesce((select jsonb_agg(p order by p.grupo,p.movimento,p.revisao desc) from private.e4_producoes p), '[]')
      );
    end if;
    raise exception 'ACAO_INVALIDA';
  end if;

  participante_id := private.percurso_identificar(p_token);
  if exists (select 1 from private.e4_suspensoes where participante = participante_id) then
    raise exception 'E4_ACESSO_SUSPENSO';
  end if;
  if not exists (select 1 from private.percurso_modulos where id = 'e4' and liberado) then
    raise exception 'E4_AINDA_NAO_LIBERADO';
  end if;
  select i.grupo into grupo_id from private.e4_integrantes i where i.participante = participante_id for share;
  if grupo_id is null then raise exception 'GRUPO_NAO_ATRIBUIDO'; end if;
  select nome into grupo_nome from private.e4_grupos where id = grupo_id;
  if p_acao = 'carregar' then
    return jsonb_build_object(
      'grupo', grupo_id,
      'nome', grupo_nome,
      'producoes', coalesce((select jsonb_agg(p order by movimento) from (
        select distinct on (movimento) movimento, revisao, producao, salvo_em
        from private.e4_producoes where grupo = grupo_id order by movimento, revisao desc
      ) p), '[]')
    );
  elsif p_acao = 'solicitar' then
    if coalesce(length(btrim(p_dados->>'pedido')),0) not between 1 and 4000
      or coalesce(length(btrim(p_dados->>'motivo')),0) not between 1 and 4000 then
      raise exception 'SOLICITACAO_INVALIDA';
    end if;
    insert into private.e4_solicitacoes(grupo, autora, pedido, motivo)
    values (grupo_id, participante_id, btrim(p_dados->>'pedido'), btrim(p_dados->>'motivo'));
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
      return jsonb_build_object('conflito', true);
    end if;
    insert into private.e4_producoes(grupo, movimento, revisao, producao, autora)
      values (grupo_id, movimento_num, coalesce(atual.revisao, 0) + 1, p_dados->'producao', participante_id)
      returning * into atual;
    return jsonb_build_object('revisao', atual.revisao, 'salvo_em', atual.salvo_em);
  end if;
  raise exception 'ACAO_INVALIDA';
end;
$$;
revoke all on function public.e4_entrelacos(text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.e4_entrelacos(text, boolean, text, jsonb) to anon, authenticated;

create function public.e4_acompanhamento(p_chave text,p_acao text,p_dados jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare alvo uuid;
begin
  perform private.percurso_admin_validar(p_chave);
  if p_acao='carregar' then
    return jsonb_build_object(
      'aberto', (select liberado from private.percurso_modulos where id='e4'),
      'suspensas', coalesce((select jsonb_agg(participante) from private.e4_suspensoes),'[]'),
      'solicitacoes', coalesce((select jsonb_agg(s order by criada_em desc) from private.e4_solicitacoes s),'[]')
    );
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
revoke all on function public.e4_acompanhamento(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.e4_acompanhamento(text,text,jsonb) to anon,authenticated;
