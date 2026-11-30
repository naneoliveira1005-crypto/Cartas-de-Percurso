import { cenas, escola, espacos, movimentos } from './e4-conteudo.js';

const abas = ['Sobre o encontro', 'Produção individual', 'Produção coletiva', 'Materiais'];
const secoes = document.querySelector('#abas');
const conteudo = document.querySelector('#conteudo');
const producoes = movimentos.map(({ fields }) => fields.map(() => ''));
const plano = [];
const online = false;
const adminKey = null;
const token = adminKey || null;
const endpoint = 'https://zpsjuxusydfbptjotyxo.supabase.co/rest/v1/rpc/';
const apiKey = 'sb_publishable_n7giA7FAUqRmj1zv2JF8og_VQbjrxa7';
const revisoes = Array(6).fill(0);
const pendentes = new Set();
const timers = new Map();
const emEnvio = new Set();
const mensagens = new Map();
let grupo;

async function rpc(acao, dados = {}, nome = 'e4_entrelacos') {
  const body = nome === 'percurso_admin'
    ? { p_chave: token, p_acao: acao, p_dados: dados }
    : { p_token: token, p_pesquisadora: Boolean(adminKey), p_acao: acao, p_dados: dados };
  const resposta = await fetch(endpoint + nome, {
    method: 'POST',
    headers: { apikey: apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const resultado = await resposta.json();
  if (!resposta.ok) throw new Error(resultado.message);
  return resultado;
}

function producao(i) {
  return { campos: producoes[i], ...(i === 4 ? { plano } : {}) };
}

function status(i, mensagem) {
  mensagens.set(i, mensagem);
  if (aba === 2 && movimento === i && !adminKey) {
    const caixa = document.querySelector('#e4-status');
    if (caixa) caixa.textContent = mensagem;
  }
}

function alterado(i) {
  if (!online) return;
  pendentes.add(i);
  status(i, 'Alterações pendentes de sincronização.');
  clearTimeout(timers.get(i));
  timers.set(i, setTimeout(() => salvar(i), 1000));
}

async function salvar(i) {
  if (!pendentes.has(i) || emEnvio.has(i)) return;
  emEnvio.add(i);
  const versao = JSON.stringify(producao(i));
  status(i, 'Salvando…');
  try {
    const resultado = await rpc('salvar', {
      grupo: grupo.grupo, movimento: i + 1, revisao: revisoes[i], producao: JSON.parse(versao),
    });
    if (resultado.conflito) {
      status(i, 'Outra integrante salvou uma versão mais recente. Copie suas alterações antes de atualizar a página.');
      return;
    }
    revisoes[i] = resultado.revisao;
    if (versao === JSON.stringify(producao(i))) {
      pendentes.delete(i);
      status(i, 'Salvo online às ' + new Date(resultado.salvo_em).toLocaleTimeString('pt-BR'));
    } else {
      alterado(i);
    }
  } catch {
    status(i, 'Salvamento online indisponível. Mantenha a página aberta e tente salvar novamente.');
  } finally {
    emEnvio.delete(i);
  }
}

window.addEventListener('beforeunload', event => {
  if (!pendentes.size) return;
  event.preventDefault();
  event.returnValue = '';
});
window.addEventListener('online', () => {
  pendentes.forEach(i => salvar(i));
});
const colunas = [
  ['Prioridade', 'O que precisa da nossa atenção?'],
  ['Ação', 'O que faremos diante disso?'],
  ['Organização', 'Quando, como e com quem faremos?'],
  ['Acompanhamento', 'Como saberemos o que está acontecendo?'],
];
let aba = 0;
let cena = 0;
let aberturaConcluida = false;

function entrarNaOficina() {
  aberturaConcluida = true;
  abrir(2);
}

function reverAbertura() {
  cena = 0;
  aberturaConcluida = false;
  abrir(2);
}

function mostrarSobre() {
  conteudo.append(
    el('p', '30/11/2026 · 13h30 às 17h'),
    el('p', 'Neste encontro, vocês vão conhecer a Escola Municipal Entrelaços de Barrocas, consultar os documentos da escola e construir em grupo uma proposta de trabalho da coordenação pedagógica.')
  );
}
let movimento = 0;
let consulta = 0;

function el(tag, texto, classe) {
  const item = document.createElement(tag);
  item.textContent = texto ?? '';
  if (classe) item.className = classe;
  return item;
}

function botao(texto, acao, atual, desativado) {
  const item = el('button', texto);
  item.type = 'button';
  item.disabled = Boolean(desativado);
  if (atual) item.setAttribute('aria-current', 'true');
  item.addEventListener('click', acao);
  return item;
}

function abrir(indice) {
  aba = indice;
  renderizar();
  conteudo.focus();
}

function campo(titulo, valor, alterar) {
  const rotulo = el('label', titulo);
  const entrada = el('textarea');
  entrada.value = valor;
  entrada.addEventListener('input', () => { alterar(entrada.value); alterado(movimento); });
  rotulo.append(entrada);
  return rotulo;
}

const imagens = {
  fachada: [0, 0, 830, 320], marta: [844, 0, 366, 317],
  escola: [391, 768, 156, 86], equipe: [569, 768, 149, 86],
  curriculo: [740, 768, 148, 86], criancas: [905, 768, 142, 86],
  memoria: [1065, 768, 142, 86], rotina: [1224, 768, 134, 86],
};
const acervo = {
  3: [['Conselho de Classe · 2º A','Entrelacos_Conselho_2A.pdf'],['Conselho de Classe · 5º A','Entrelacos_Conselho_5A.pdf']],
  5: [['Calendário institucional de 2027','Entrelacos_Calendario_2027_Leve.pdf'],['Quadro de professoras e horários','Entrelacos_Quadro_Professoras_Horarios_2027_Revisado.pdf']],
};

function foto(chave, descricao) {
  const [x,y,w,h] = imagens[chave];
  const moldura = el('div', '', 'foto-e4');
  moldura.style.aspectRatio = w + '/' + h;
  const img = el('img');
  img.src = 'e4-referencia.webp';
  img.alt = descricao;
  img.style.width = (1672 / w * 100) + '%';
  img.style.left = (-x / w * 100) + '%';
  img.style.top = (-y / h * 100) + '%';
  moldura.append(img);
  return moldura;
}

function abrirPedido() {
  const dialogo = el('dialog');
  const pedido = el('textarea');
  const motivo = el('textarea');
  const info = el('p', 'Prévia do canal. O envio à pesquisadora ainda está indisponível.');
  for (const [rotulo, campo] of [['Que informação vocês precisam?', pedido], ['Por que essa informação é importante neste momento?', motivo]]) {
    const label = el('label', rotulo);
    label.append(campo);
    dialogo.append(label);
  }
  dialogo.prepend(el('h2', 'Precisamos saber mais!'));
  dialogo.append(info, botao('Fechar', () => dialogo.close()));
  dialogo.addEventListener('close', () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
}

function imagemCena(nome, descricao) {
  const imagem = el('img', '', 'imagem-cena');
  imagem.src = nome + '.webp';
  imagem.alt = descricao;
  return imagem;
}

function mudarCena(indice) {
  cena = indice;
  renderizar();
  conteudo.focus();
}

const titulosCenas = [
  'Bem-vindas à Entrelaços!', 'Marta chega à Entrelaços',
  'A primeira reunião na Entrelaços', 'Conhecendo a Entrelaços',
];

function mostrarCena() {
  const quadro = el('article', '', 'abertura-cena');
  const titulo = el('h3', titulosCenas[cena]);
  quadro.append(titulo);
  const acoes = el('div', '', 'acoes-nav-e4');
  acoes.append(botao('← Voltar', () => mudarCena(cena - 1), false, cena === 0));
  const avancar = botao(cena === 2 ? 'Avançar · iniciar percurso coletivo →' : 'Avançar →',
    () => mudarCena(cena + 1), false, cena === 1);
  if (cena < 3) acoes.append(avancar);
  if (cena === 0 || cena === 3) {
    const fachada = el('figure', '', 'fachada-identificada');
    fachada.append(imagemCena('fachada', 'Fachada da escola'),
      el('figcaption', 'Escola Municipal Entrelaços de Barrocas'));
    quadro.prepend(fachada);
    if (cena === 3) quadro.classList.add('ambientes-compactos');
    if (cena === 0) quadro.append(el('p', 'Janeiro de 2027'));
    if (cena === 3) quadro.append(cartoesConsulta(), botao('Chegamos à Entrelaços →', entrarNaOficina));
  }
  if (cena === 1) {
    const palco = el('div', '', 'palco-marta');
    const chegada = imagemCena('marta-porta', 'Marta na entrada da escola');
    const texto = 'Bem-vindas à Entrelaços! Venham comigo!';
    palco.append(chegada, el('span', '', 'porta-e4 porta-esquerda'), el('span', '', 'porta-e4 porta-direita'));
    quadro.append(palco, el('blockquote', texto));
    const computador = el('div', '', 'computador-e4');
    computador.append(imagemCena('marta-mesa', 'Marta, de costas, digita no computador'));
    const email = el('article', '', 'email-e4 tela-email');
    email.setAttribute('aria-label', 'Mensagem de Marta');
    email.classList.add('compositor-email');
    const mensagem = el('dialog', '', 'mensagem-marta');
    const fechar = botao('Fechar e-mail', () => mensagem.close());
    mensagem.append(el('h3', cenas[3][0]), el('p', 'Marta · Direção escolar → Maria e Luísa'),
      el('p', cenas[3][1], 'prosa'), fechar);
    const camposEmail = el('dl', '', 'campos-email');
    for (const [rotulo, valor] of [['De', 'Marta · Direção escolar'], ['Para', 'Maria e Luísa'], ['Assunto', cenas[3][0]]]) {
      camposEmail.append(el('dt', rotulo), el('dd', valor));
    }
    const aberturaEmail = cenas[3][1].split('\n\n').slice(0, 2).join('\n\n');
    const rascunho = el('p', aberturaEmail, 'rascunho-email');
    rascunho.setAttribute('aria-label', aberturaEmail);
    email.append(el('strong', 'Nova mensagem', 'barra-compositor'), camposEmail, rascunho);
    const ler = botao('Ler e-mail completo', () => mensagem.showModal());
    quadro.append(mensagem);
    computador.append(email);
    const destino = el('section', '', 'destino-marta');
    destino.append(computador, ler);
    destino.hidden = true;
    quadro.append(destino);
    let fala;
    const mostrarMesa = () => {
      if (!quadro.isConnected || !destino.hidden) return;
      palco.hidden = true;
      destino.hidden = false;
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const caracteres = Array.from(aberturaEmail);
        const inicio = performance.now();
        function digitar(agora) {
          if (!rascunho.isConnected) return;
          const posicao = Math.min(caracteres.length, Math.floor((agora - inicio) / 24));
          rascunho.textContent = caracteres.slice(0, posicao).join('');
          if (posicao < caracteres.length) requestAnimationFrame(digitar);
        }
        rascunho.textContent = '';
        requestAnimationFrame(digitar);
      }
      avancar.disabled = false;
    };
    function ouvir() {
      window.clearTimeout(espera);
      if (!('speechSynthesis' in window)) { mostrarMesa(); return; }
      speechSynthesis.cancel();
      fala = new SpeechSynthesisUtterance(texto);
      fala.lang = 'pt-BR';
      fala.onend = mostrarMesa;
      fala.onerror = mostrarMesa;
      speechSynthesis.speak(fala);
      espera = setTimeout(mostrarMesa, 6500);
    }
    let espera = setTimeout(mostrarMesa, 4400);
    quadro.insertBefore(botao('Ouvir Marta', ouvir), destino);
    const inicioFala = setTimeout(() => { if (quadro.isConnected) ouvir(); }, 1350);
    acoes.firstChild.addEventListener('click', () => {
      clearTimeout(espera);
      clearTimeout(inicioFala);
      if (fala) speechSynthesis.cancel();
    });
  }
  if (cena === 2) {
    quadro.classList.add('reuniao-central');
    quadro.append(imagemCena('reuniao', 'Marta, Maria e Luísa conversam à mesa'));
    const fala = el('details', '', 'fala-reuniao');
    fala.append(el('summary', 'Ler a fala de Marta'), el('p', cenas[5][1], 'prosa'));
    quadro.append(fala);
  }
  conteudo.append(quadro, acoes);
}

function cartoesConsulta() {
  const nav = el('nav', '', 'cartoes-e4');
  nav.setAttribute('aria-label', 'Ambientes da Entrelaços');
  espacos.forEach(({ title }, i) => {
    const cartao = botao('', () => { consulta = i; abrir(3); }, aba === 3 && consulta === i);
    const icone = el('span', ['⌂','♧','▤','♡','▣','▦'][i], 'icone-ambiente');
    icone.setAttribute('aria-hidden', 'true');
    const numero = el('small', String(i + 1).padStart(2, '0'));
    numero.setAttribute('aria-hidden', 'true');
    cartao.append(numero, icone, el('strong', title));
    nav.append(cartao);
  });
  return nav;
}

function mostrarMateriais() {
  const espaco = espacos[consulta];
  conteudo.append(cartoesConsulta(), el('h3', espaco.title));
  if (consulta === 0) conteudo.append(el('p', escola, 'prosa'));
  if (consulta === 1) {
    const perfil = el('article', '', 'cena-e4');
    perfil.append(foto('marta', 'Diretora Marta'), el('h3', 'Marta · Diretora escolar'), el('p', cenas[1][1]));
    conteudo.append(perfil);
  }
  if (consulta === 1) conteudo.append(el('p', 'Marta dirige a Entrelaços. Maria acompanha o G4, o G5, o 1º e o 2º ano. Luísa acompanha o 3º, o 4º e o 5º ano. Beatriz e Camila integram o AEE, em implantação em 2027.'));
  if (espaco.items.length) {
    const lista = el('ul');
    espaco.items.forEach(item => lista.append(el('li', item)));
    conteudo.append(el('p', 'Documentos previstos para este espaço.'), lista);
  }
  for (const [titulo, arquivo] of acervo[consulta] || []) {
    const link = el('a', titulo + ' · PDF', 'documento-e4');
    link.href = 'acervo/' + arquivo;
    link.target = '_blank';
    link.rel = 'noopener';
    conteudo.append(link);
  }
  conteudo.append(botao('Voltar aos ambientes', () => {
    cena = 3;
    aberturaConcluida = false;
    abrir(2);
  }));
}

function mostrarPlano() {
  conteudo.append(el('h3', 'Plano de trabalho da coordenação'));
  plano.forEach((linha, i) => {
    const grupo = el('fieldset');
    const campos = el('div', '', 'linha');
    colunas.forEach(([titulo, pergunta], j) => campos.append(campo(titulo + ' — ' + pergunta, linha[j], valor => { linha[j] = valor; })));
    const mover = destino => {
      [plano[i], plano[destino]] = [plano[destino], plano[i]];
      alterado(4);
      renderizar();
    };
    grupo.append(el('legend', 'Prioridade ' + (i + 1)), campos,
      botao('Subir', () => mover(i - 1), false, i === 0),
      botao('Descer', () => mover(i + 1), false, i === plano.length - 1),
      botao('Remover linha', () => { plano.splice(i, 1); alterado(4); renderizar(); }));
    conteudo.append(grupo);
  });
  conteudo.append(botao('Acrescentar linha', () => { plano.push(['', '', '', '']); alterado(4); renderizar(); }));
}

async function mostrarPainel() {
  const painel = el('div');
  conteudo.append(painel);
  try {
    const [dados, cadastro] = await Promise.all([rpc('painel'), rpc('carregar', {}, 'percurso_admin')]);
    painel.append(el('h3', 'Grupos e produções'));
    const nome = el('input');
    nome.placeholder = 'Nome do novo grupo';
    nome.setAttribute('aria-label', nome.placeholder);
    const atualizar = async (acao, corpo) => {
      try { await rpc(acao, corpo); renderizar(); }
      catch { painel.append(el('p', 'Não foi possível aplicar a alteração.')); }
    };
    painel.append(nome, botao('Criar grupo', () => atualizar('criar_grupo', { nome: nome.value })));
    for (const pessoa of cadastro.participantes) {
      const rotulo = el('label', pessoa.nome);
      const seletor = el('select');
      for (const item of [{ id: '', nome: 'Sem grupo' }, ...dados.grupos]) {
        const opcao = el('option', item.nome);
        opcao.value = item.id;
        seletor.append(opcao);
      }
      seletor.value = dados.integrantes.find(i => i.participante === pessoa.id)?.grupo || '';
      seletor.addEventListener('change', () => atualizar('atribuir_grupo', { participante: pessoa.id, grupo: seletor.value || null }));
      rotulo.append(seletor);
      painel.append(rotulo);
    }
    for (const grupo of dados.grupos) {
      painel.append(el('h3', grupo.nome));
      for (const item of dados.producoes.filter(p => p.grupo === grupo.id)) {
        const detalhes = el('details');
        const m = movimentos[item.movimento - 1];
        detalhes.append(el('summary', m.title + ' · versão ' + item.revisao + ' · ' + new Date(item.salvo_em).toLocaleString('pt-BR')));
        item.producao.campos?.forEach((campo, i) => detalhes.append(el('h4', m.fields[i]), el('p', campo, 'prosa')));
        for (const linha of item.producao.plano || []) {
          linha.forEach((valor, i) => detalhes.append(el('p', colunas[i][0] + ' — ' + valor, 'prosa')));
        }
        painel.append(detalhes);
      }
    }
  } catch {
    painel.append(el('p', 'Não foi possível carregar os grupos.'));
  }
}

function mostrarMovimento() {
  if (online && adminKey) { void mostrarPainel(); return; }
  const atual = movimentos[movimento];
  const nav = el('nav');
  nav.setAttribute('aria-label', 'Movimentos coletivos');
  movimentos.forEach(({ title }, i) => nav.append(botao((i + 1) + '. ' + title, () => { movimento = i; renderizar(); }, movimento === i)));
  conteudo.append(nav, el('h3', atual.title));
  if (atual.context) conteudo.append(el('p', atual.context.replaceAll('  \n', '\n'), 'prosa'));
  if (atual.questions.length) {
    const perguntas = el('ol');
    atual.questions.forEach(pergunta => perguntas.append(el('li', pergunta)));
    conteudo.append(perguntas);
  }
  if (movimento === 4) mostrarPlano();
  atual.fields.forEach((titulo, i) => conteudo.append(campo(titulo, producoes[movimento][i], valor => { producoes[movimento][i] = valor; })));
  if (online) {
    const aviso = el('p', mensagens.get(movimento) || '');
    aviso.id = 'e4-status';
    aviso.setAttribute('role', 'status');
    conteudo.append(botao('Salvar produção', () => salvar(movimento)), aviso);
  }
  conteudo.append(botao('Consultar os materiais da escola', () => abrir(3)));
}

function renderizar() {
  secoes.replaceChildren(...abas.map((titulo, i) => botao(titulo, () => abrir(i), aba === i)));
  conteudo.replaceChildren(el('h2', abas[aba]));
  if (aba === 0) mostrarSobre();
  if (aba === 1) conteudo.append(el('p', 'Neste encontro, a produção foi exclusivamente coletiva.'));
  if (aba === 2) {
    if ((online && adminKey) || aberturaConcluida) {
      if (!(online && adminKey)) conteudo.append(botao('← Voltar aos ambientes', () => { aberturaConcluida = false; mudarCena(3); }));
      mostrarMovimento();
      conteudo.append(botao('Precisamos saber mais!', abrirPedido));
    } else {
      mostrarCena();
    }
  }
  if (aba === 3) mostrarMateriais();
}

async function iniciar() {
  if (!online) { renderizar(); return; }
  conteudo.append(el('p', 'Conferindo seu acesso…'));
  try {
    if (!token) throw new Error('ACESSO_INVALIDO');
    grupo = await rpc(adminKey ? 'painel' : 'carregar');
    for (const item of grupo.producoes || []) {
      if (adminKey) break;
      const i = item.movimento - 1;
      revisoes[i] = item.revisao;
      producoes[i] = item.producao.campos;
      if (i === 4) plano.push(...(item.producao.plano || []));
    }
    renderizar();
  } catch (erro) {
    const mensagens = {
      E4_AINDA_NAO_LIBERADO: 'O E4 ainda não foi liberado.',
      GRUPO_NAO_ATRIBUIDO: 'Aguarde a pesquisadora atribuir seu grupo.',
    };
    const voltar = el('a', 'Voltar ao Por Escrito');
    voltar.href = adminKey ? 'organizador.html' : 'index.html';
    conteudo.replaceChildren(el('p', mensagens[erro.message] || 'Não foi possível acessar o E4.'), voltar);
  }
}

void iniciar();
