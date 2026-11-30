let carregamento;

function biblioteca() {
  if (window.PptxGenJS) return Promise.resolve(window.PptxGenJS);
  carregamento ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../vendor/pptxgen.bundle.js', import.meta.url).href;
    script.onload = () => resolve(window.PptxGenJS);
    script.onerror = () => {
      script.remove();
      carregamento = null;
      reject(new Error('Gerador de PowerPoint indisponível.'));
    };
    document.head.append(script);
  });
  return carregamento;
}

function quebrarLinhas(texto, largura, tamanho) {
  const medida = document.createElement('canvas').getContext('2d');
  medida.font = tamanho * 96 / 72 + 'px Arial';
  const limite = largura * 96 * .9;
  const linhas = [];
  for (const paragrafo of String(texto ?? '').replace(/\r\n?/g,'\n').split('\n')) {
    let linha = '';
    for (const trecho of paragrafo.match(/\S+|\s+/gu) || []) {
      if (medida.measureText(linha + trecho).width <= limite) {
        linha += trecho;
        continue;
      }
      if (linha) linhas.push(linha);
      linha = '';
      for (const letra of trecho) {
        if (medida.measureText(linha + letra).width > limite && linha) {
          linhas.push(linha);
          linha = '';
        }
        linha += letra;
      }
    }
    linhas.push(linha);
  }
  return linhas;
}

export async function baixarE4(grupo, movimentos, colunas, registros) {
  const PptxGenJS = await biblioteca();
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = 'Por Escrito · Entrelaços de Barrocas · ' + grupo;
  pptx.lang = 'pt-BR';
  const verde = '173D34';
  let numero = 0;
  function pagina(movimento, revisao) {
    const slide = pptx.addSlide();
    slide.background = { color:'FCF9F0' };
    slide.addText('POR ESCRITO · ENTRELAÇOS DE BARROCAS · E4', {
      x:.7,y:.36,w:11.9,h:.3,fontSize:13,bold:true,color:verde,margin:0
    });
    slide.addText(movimento, { x:.7,y:.8,w:11.9,h:.7,fontSize:24,bold:true,color:verde,margin:0 });
    slide.addText(grupo + '   ·   Versão ' + revisao + '   ·   ' + ++numero, {
      x:.7,y:7.07,w:11.9,h:.2,fontSize:11,color:verde,margin:0
    });
    return slide;
  }
  movimentos.forEach(({ title, fields }, i) => {
    const versao = registros.filter(p => p.movimento === i + 1)
      .reduce((atual, p) => !atual || p.revisao > atual.revisao ? p : atual, null);
    if (!versao) return;
    const { campos = [], plano = [] } = versao.producao;
    let houveConteudo = false;
    campos.forEach((texto,j) => {
      if (!texto?.trim()) return;
      houveConteudo = true;
      const linhas = quebrarLinhas(texto, 11.9, 16);
      const rotulo = quebrarLinhas(fields[j], 11.9, 15);
      for (let inicio = 0; inicio < linhas.length; inicio += 13) {
        const slide = pagina(title, versao.revisao);
        slide.addText(rotulo.join('\n') + (inicio ? ' (continuação)' : ''), {
          x:.7,y:1.54,w:11.9,h:1.1,fontSize:15,bold:true,color:verde,margin:0,valign:'top'
        });
        linhas.slice(inicio, inicio + 13).forEach((linha,k) => {
          slide.addText(linha, { x:.7,y:2.68 + .31*k,w:11.9,h:.3,fontSize:16,fontFace:'Arial',margin:0 });
        });
      }
    });
    plano.forEach((linha,j) => {
      if (!linha.some(texto => texto?.trim())) return;
      houveConteudo = true;
      const celulas = colunas.map((_, k) => quebrarLinhas(linha[k], 2.65, 13));
      const total = Math.max(...celulas.map(celula => celula.length));
      for (let inicio = 0; inicio < total; inicio += 15) {
        const slide = pagina(title, versao.revisao);
        slide.addText('Plano de trabalho · Prioridade ' + (j + 1) + (inicio ? ' (continuação)' : ''), {
          x:.7,y:1.55,w:11.9,h:.45,fontSize:15,bold:true,color:verde,margin:0
        });
        const cabecalho = colunas.map(([nome]) => ({
          text:nome, options:{ bold:true,color:'FFFFFF',fill:verde }
        }));
        const linhas = Array.from({ length:Math.min(15,total-inicio) }, (_, k) =>
          celulas.map(celula => celula[inicio+k] || ''));
        slide.addTable([cabecalho, ...linhas], {
          x:.7,y:2.1,w:11.9,colW:[2.975,2.975,2.975,2.975],rowH:.27,
          fontSize:13,fontFace:'Arial',margin:[1,5,1,5],autoPage:false,
          border:{ type:'solid',color:'D7C8A2',pt:.4 }
        });
      }
    });
    if (!houveConteudo) {
      pagina(title,versao.revisao).addText('Versão salva sem texto preenchido.', {
        x:.7,y:2,w:11.9,h:.4,fontSize:15,margin:0
      });
    }
  });
  await pptx.writeFile({ fileName:'E4-' + grupo.replace(/[^\p{L}\p{N}]+/gu,'-') + '.pptx' });
}
