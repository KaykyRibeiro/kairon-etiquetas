// Testes de ACEITAÇÃO do motor novo (js/zpl.js, js/imagem.js, js/bitmap.js, js/pdf.js),
// escritos contra docs/contrato-motor.md, sem olhar a implementação.
//
// Cada resultado esperado é construído aqui, de forma independente do motor, a partir dos
// bitmaps conhecidos das fixtures (bitmapAmostra, etiquetaCalibracao, bitmapShopee) e
// comparado PIXEL A PIXEL (compararPixels). O nº de pixels diferentes vai em t.diagnostic.
//
// O motor é carregado com import dinâmico: enquanto js/ não existir, cada teste falha com
// "motor ainda não implementado", sem derrubar o resto da suíte.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { criarBitmap, colar, compararPixels, caixaTinta, empacotarLinhas } from "./apoio/bitmap.js";
import { etiquetaCalibracao } from "./apoio/calibracao.js";
import { avaliarCalibracao, mapaIdentidade, naoAmostrados } from "./apoio/medir.js";
import { lerPdf } from "./apoio/pdf.js";
import { bitmapAmostra, bitmapShopee } from "./gerar-fixtures.js";

// ---------------------------------------------------------------- carregamento do motor

let promessaMotor = null;
function carregarMotor() {
  promessaMotor ??= (async () => {
    try {
      const [zpl, imagem, bitmap, pdf] = await Promise.all([
        import("../js/zpl.js"), import("../js/imagem.js"), import("../js/bitmap.js"), import("../js/pdf.js"),
      ]);
      const faltando = [
        ["js/zpl.js", "lerZpl", zpl.lerZpl], ["js/zpl.js", "ErroEtiqueta", zpl.ErroEtiqueta],
        ["js/imagem.js", "decodificarImagem", imagem.decodificarImagem],
        ["js/bitmap.js", "montarEtiqueta", bitmap.montarEtiqueta], ["js/bitmap.js", "paraLinhas1bit", bitmap.paraLinhas1bit],
        ["js/pdf.js", "gerarPdf", pdf.gerarPdf],
      ].filter(([, , f]) => typeof f !== "function").map(([a, n]) => `${a} → ${n}`);
      if (faltando.length) return { erro: "faltam exportações: " + faltando.join(", ") };
      return {
        lerZpl: zpl.lerZpl, ErroEtiqueta: zpl.ErroEtiqueta, decodificarImagem: imagem.decodificarImagem,
        montarEtiqueta: bitmap.montarEtiqueta, paraLinhas1bit: bitmap.paraLinhas1bit, gerarPdf: pdf.gerarPdf,
      };
    } catch (e) {
      return { erro: `${e?.code ?? e?.name ?? "erro"}: ${e?.message ?? e}` };
    }
  })();
  return promessaMotor;
}
async function motor() {
  const m = await carregarMotor();
  if (m.erro) assert.fail("motor ainda não implementado (" + m.erro + ")");
  return m;
}

// ---------------------------------------------------------------- utilitários

const fixture = nome => readFileSync(new URL("./fixtures/" + nome, import.meta.url), "utf8");

// Pipeline como a tela fará: lê, monta cada etiqueta UMA vez (cópias de ^PQ que são o
// mesmo objeto continuam sendo o mesmo bitmap).
// O motor guarda a página empacotada e `px` é derivado a CADA leitura (caro, nada fica
// retido). Os testes leem px ponto a ponto: lemos uma vez e fixamos a cópia no objeto.
function fixarPx(bm) {
  const px = bm.px;
  Object.defineProperty(bm, "px", { value: px, enumerable: false, configurable: true });
  return bm;
}

async function renderizar(nome, opcoes) {
  const m = await motor();
  const leitura = await m.lerZpl(fixture(nome), opcoes);
  const cache = new Map();
  const bitmaps = leitura.etiquetas.map(e => {
    if (!cache.has(e)) cache.set(e, fixarPx(m.montarEtiqueta(e)));
    return cache.get(e);
  });
  return { m, leitura, bitmaps };
}

function pagina(dpi) {
  return dpi === 300 ? criarBitmap(1200, 1800) : criarBitmap(800, 1200);
}

// Copia `origem` deslocada: destino(x, y) = origem(x + dx, y + dy).
function deslocado(origem, largura, altura, dx, dy) {
  const out = criarBitmap(largura, altura);
  for (let y = 0; y < altura; y++) {
    const sy = y + dy;
    if (sy < 0 || sy >= origem.altura) continue;
    for (let x = 0; x < largura; x++) {
      const sx = x + dx;
      if (sx >= 0 && sx < origem.largura) out.px[y * largura + x] = origem.px[sy * origem.largura + sx];
    }
  }
  return out;
}

function girar180(bm) {
  const out = criarBitmap(bm.largura, bm.altura);
  for (let i = 0; i < bm.px.length; i++) out.px[bm.px.length - 1 - i] = bm.px[i];
  return out;
}

// Compara e reporta; falha mostrando quantos pixels diferem e onde fica a tinta de cada um.
function conferirPixels(t, obtido, esperado, rotulo) {
  assert.ok(obtido && obtido.px instanceof Uint8Array, `${rotulo}: bitmap sem px Uint8Array`);
  const r = compararPixels(obtido, esperado);
  const info = {
    rotulo, pixelsDiferentes: r.diferentes, total: r.total,
    tamanhoObtido: [obtido.largura, obtido.altura], tamanhoEsperado: [esperado.largura, esperado.altura],
  };
  if (!r.iguais) Object.assign(info, { tintaObtida: caixaTinta(obtido), tintaEsperada: caixaTinta(esperado) });
  t.diagnostic(JSON.stringify(info));
  assert.deepEqual([obtido.largura, obtido.altura], [esperado.largura, esperado.altura], `${rotulo}: tamanho da página`);
  assert.equal(r.diferentes, 0, `${rotulo}: ${r.diferentes} pixels diferentes (tinta obtida ${JSON.stringify(caixaTinta(obtido))}, esperada ${JSON.stringify(caixaTinta(esperado))})`);
}

// "Perfeito" = o que no diagnóstico do motor antigo deu defeito, agora zerado.
function conferirMedidasPerfeitas(t, av, rotulo) {
  const resumo = {
    rotulo,
    linhasPerdidas: av.linhasPerdidas, linhasFundidas: av.linhasFundidas,
    largurasH: Object.fromEntries(Object.entries(av.horizontais).map(([k, v]) => [k, v.larguras])),
    largurasV: Object.fromEntries(Object.entries(av.verticais).map(([k, v]) => [k, v.larguras])),
    xadrez: Object.fromEntries(Object.entries(av.xadrez).map(([k, v]) => [k, v.errados])),
    texto1x: av.texto1x, code128: av.code128,
  };
  t.diagnostic(JSON.stringify(resumo));
  assert.equal(av.linhasPerdidas, 0, `${rotulo}: linhas perdidas`);
  assert.equal(av.linhasFundidas, 0, `${rotulo}: linhas fundidas`);
  for (const [esp, g] of [...Object.entries(av.horizontais), ...Object.entries(av.verticais)]) {
    assert.equal(g.corridasPretas, 5, `${rotulo}: grupo de ${esp} ponto(s) deveria ter 5 traços`);
    assert.deepEqual(g.larguras, [Number(esp)], `${rotulo}: linhas de ${esp} ponto(s) com espessura errada`);
  }
  for (const [casa, x] of Object.entries(av.xadrez)) assert.equal(x.errados, 0, `${rotulo}: xadrez de ${casa} ponto(s)`);
  assert.equal(av.texto1x.letras, 28);
  assert.equal(av.texto1x.diferentes, 0, `${rotulo}: letras diferentes: ${av.texto1x.quais}`);
  assert.equal(av.texto1x.comTracoNaoAmostrado, 0, `${rotulo}: letras com traço perdido`);
  assert.equal(av.code128.leiturasCertas, av.code128.leituras, `${rotulo}: Code 128 (${av.code128.motivoFalha})`);
  assert.equal(av.code128.desvioMaxModulo, 0, `${rotulo}: Code 128 com barras irregulares`);
}

// Mapa destino -> origem com deslocamento fixo (1:1).
function mapaDeslocado(n, desloc) {
  const m = mapaIdentidade(n);
  for (let i = 0; i < n; i++) m[i] = i + desloc;
  return m;
}

// ======================================================================
// Formatos e comandos de posição (amostra 336 x 80)
// ======================================================================
// Posição esperada da amostra (canto superior esquerdo), pela especificação ZPL/contrato.
// Mesmos valores do teste "comandos ignorados" de testes/diagnostico.test.js.
const CASOS_AMOSTRA = {
  "hex-puro.zpl": { x: 50, y: 50, dpi: 203, nota: "hex sem compressão em ^FO50,50" },
  "hex-comprimido.zpl": { x: 50, y: 50, dpi: 203, nota: "hex comprimido (G–Y, g–z, ',', '!', ':')" },
  "b64.zpl": { x: 50, y: 50, dpi: 203, nota: ":B64: com CRC certo" },
  "z64.zpl": { x: 50, y: 50, dpi: 203, nota: ":Z64: com CRC certo" },
  "dg-xg.zpl": { x: 50, y: 50, dpi: 203, nota: "~DG + ^XG ,1,1" },
  "lh-fo.zpl": { x: 50, y: 50, dpi: 203, nota: "^LH30,40 + ^FO20,10" },
  "ft.zpl": { x: 50, y: 50, dpi: 203, nota: "^FT50,130 = canto inferior esquerdo" },
  "ls-lt.zpl": { x: 30, y: 65, dpi: 203, nota: "^LS20 (esquerda) ^LT15 (baixo)" },
  "pw-ll-300dpi.zpl": { x: 840, y: 1660, dpi: 300, nota: "^PW1181^LL1772 → 300 dpi, página 1200 x 1800" },
  "fw-rotacao.zpl": { x: 50, y: 50, dpi: 203, nota: "^FWR não afeta ^GF" },
  "pq-3-copias.zpl": { x: 50, y: 50, dpi: 203, copias: 3, nota: "^PQ3 → 3 etiquetas iguais" },
};

for (const [nome, c] of Object.entries(CASOS_AMOSTRA)) {
  test(`aceitação: ${nome} (${c.nota}) — página pixel a pixel`, async t => {
    const { leitura, bitmaps } = await renderizar(nome);
    const n = c.copias ?? 1;
    assert.equal(leitura.etiquetas.length, n, "nº de etiquetas");
    const esperado = pagina(c.dpi);
    colar(esperado, bitmapAmostra(), c.x, c.y);
    for (let i = 0; i < n; i++) {
      const e = leitura.etiquetas[i];
      t.diagnostic(JSON.stringify({ etiqueta: i, dpi: e.dpi, larguraPontos: e.larguraPontos, alturaPontos: e.alturaPontos, partes: e.partes.map(p => [p.x, p.y]) }));
      assert.equal(e.dpi, c.dpi, "dpi detectado");
      assert.equal(e.invertida, false);
      assert.equal(e.partes.length, 1);
      assert.deepEqual([e.partes[0].x, e.partes[0].y], [c.x, c.y], "posição da parte (^LH/^LS/^LT/^FO/^FT)");
      const b = bitmaps[i];
      assert.equal(b.dpi, c.dpi);
      assert.equal(b.pontosPorMm, c.dpi === 300 ? 12 : 8);
      assert.deepEqual(b.cortado, { esquerda: 0, direita: 0, cima: 0, baixo: 0 });
      conferirPixels(t, b, esperado, `${nome} etiqueta ${i + 1}`);
    }
  });
}

// ^POI: pelo contrato (atualizado pelo gerente), gira 180° dentro de ^PW x ^LL quando
// declarados; sem eles, dentro da página em pontos (800 x 1200 a 203 dpi), como a impressora.
// larguraPontos/alturaPontos continuam 386 x 130 (maior x/y final), mas o giro usa a página:
// a amostra girada cai em (800-50-336, 1200-50-80) = (414, 1070), igual ao diagnóstico.
test("aceitação: po-invertida.zpl (^POI) — amostra girada 180° dentro de 800 x 1200, em (414, 1070)", async t => {
  const { leitura, bitmaps } = await renderizar("po-invertida.zpl");
  assert.equal(leitura.etiquetas.length, 1);
  const e = leitura.etiquetas[0];
  t.diagnostic(JSON.stringify({ larguraPontos: e.larguraPontos, alturaPontos: e.alturaPontos, invertida: e.invertida, partes: e.partes.map(p => [p.x, p.y]) }));
  assert.equal(e.invertida, true);
  assert.deepEqual([e.larguraPontos, e.alturaPontos], [386, 130]);
  const esperado = pagina(203);
  colar(esperado, girar180(bitmapAmostra()), 414, 1070);
  conferirPixels(t, bitmaps[0], esperado, "po-invertida");
});

test("aceitação: pq-3-copias — as 3 cópias saem idênticas e a 1ª tem a amostra inteira", async t => {
  const { bitmaps } = await renderizar("pq-3-copias.zpl");
  assert.equal(bitmaps.length, 3);
  for (const b of bitmaps.slice(1)) assert.equal(compararPixels(b, bitmaps[0]).diferentes, 0);
});

// ======================================================================
// Calibração
// ======================================================================

for (const dpi of [203, 300]) {
  test(`aceitação: calibracao-${dpi} — 0 pixels diferentes e medidas perfeitas (linhas 1/2/3, xadrez, texto 1x, Code 128)`, async t => {
    const { leitura, bitmaps } = await renderizar(`calibracao-${dpi}.zpl`);
    assert.equal(leitura.etiquetas.length, 1);
    assert.equal(leitura.etiquetas[0].dpi, dpi);
    const b = bitmaps[0];
    const { bitmap: cal, regioes } = etiquetaCalibracao(dpi);
    const esperado = pagina(dpi);
    colar(esperado, cal, 0, 0);
    assert.deepEqual(b.cortado, { esquerda: 0, direita: 0, cima: 0, baixo: 0 });
    conferirPixels(t, b, esperado, `calibracao-${dpi}`);
    const av = avaliarCalibracao(b, mapaIdentidade(b.largura), mapaIdentidade(b.altura), regioes);
    conferirMedidasPerfeitas(t, av, `calibracao-${dpi}`);
    assert.equal(av.colunasNaoAmostradas, 0, "nenhuma coluna descartada");
    assert.equal(av.linhasNaoAmostradas, 0, "nenhuma linha descartada");
  });
}

test("aceitação: calibracao-203-832x1210 — sem redução: centraliza, corta 16/16/5/5 e o interior sai 1:1", async t => {
  const { leitura, bitmaps } = await renderizar("calibracao-203-832x1210.zpl");
  assert.equal(leitura.etiquetas[0].dpi, 203);
  const b = bitmaps[0];
  const { bitmap: cal, regioes } = etiquetaCalibracao(203, { largura: 832, altura: 1210 });
  // Tinta 832 x 1210 numa página 800 x 1200: sobra 32 na largura (16 de cada lado) e 10 na altura (5 de cada lado).
  const esperado = deslocado(cal, 800, 1200, 16, 5);
  t.diagnostic(JSON.stringify({ cortado: b.cortado, deslocamento: b.deslocamento }));
  assert.deepEqual(b.cortado, { esquerda: 16, direita: 16, cima: 5, baixo: 5 });
  conferirPixels(t, b, esperado, "calibracao-203-832x1210");
  const mapaX = mapaDeslocado(b.largura, 16), mapaY = mapaDeslocado(b.altura, 5);
  const av = avaliarCalibracao(b, mapaX, mapaY, regioes);
  conferirMedidasPerfeitas(t, av, "calibracao-203-832x1210");
  // Só as bordas cortadas faltam; nenhuma coluna/linha do interior foi descartada.
  assert.deepEqual(naoAmostrados(mapaX, 0, 832), [...Array(16).keys(), ...Array.from({ length: 16 }, (_, i) => 816 + i)]);
  assert.deepEqual(naoAmostrados(mapaY, 0, 1210), [0, 1, 2, 3, 4, 1205, 1206, 1207, 1208, 1209]);
});

test("aceitação: formato-shopee — 2 etiquetas, corte de 6 colunas de cada lado, resto 1:1", async t => {
  const { leitura, bitmaps } = await renderizar("formato-shopee.zpl");
  assert.equal(leitura.etiquetas.length, 2, "dois blocos ~DG/^XG → 2 etiquetas");
  // Imagem 816 x 1218 com tinta em x 0–811, y 36–1139 (812 x 1104). 812 > 800: centraliza e
  // corta 6 de cada lado. Na altura a tinta cabe e já está dentro da página: fica em y 36.
  const esperado = deslocado(bitmapShopee(), 800, 1200, 6, 0);
  const { regioes } = etiquetaCalibracao(203, { largura: 812, altura: 1104 });
  for (let i = 0; i < 2; i++) {
    const b = bitmaps[i];
    assert.equal(leitura.etiquetas[i].dpi, 203);
    t.diagnostic(JSON.stringify({ etiqueta: i, cortado: b.cortado, deslocamento: b.deslocamento }));
    assert.deepEqual(b.cortado, { esquerda: 6, direita: 6, cima: 0, baixo: 0 });
    conferirPixels(t, b, esperado, `formato-shopee etiqueta ${i + 1}`);
    const av = avaliarCalibracao(b, mapaDeslocado(b.largura, 6), mapaDeslocado(b.altura, -36), regioes);
    conferirMedidasPerfeitas(t, av, `formato-shopee etiqueta ${i + 1}`);
  }
});

// ======================================================================
// Erros
// ======================================================================

const MSG_VAZIO = "Nenhuma etiqueta encontrada. Confira se é o arquivo .txt da etiqueta.";
const MSG_CORROMPIDA = "A imagem da etiqueta está corrompida. Baixe o arquivo novamente.";
const MSG_COMANDOS = "Este ZPL é desenhado por comandos (texto/código de barras). Por enquanto o Kairon só abre etiquetas em formato de imagem, como as da Shopee.";

// Roda o pipeline inteiro (ler + montar) e devolve o erro (ou null).
async function erroDe(nome) {
  const m = await motor();
  try {
    const { etiquetas } = await m.lerZpl(fixture(nome));
    for (const e of etiquetas) m.montarEtiqueta(e);
  } catch (e) {
    return { m, erro: e };
  }
  return { m, erro: null };
}

function conferirMensagem(m, erro, nome) {
  assert.ok(erro, `${nome}: deveria ser rejeitado, mas foi aceito`);
  assert.ok(erro instanceof m.ErroEtiqueta, `${nome}: erro deveria ser ErroEtiqueta, veio ${erro?.name}: ${erro?.message}`);
  assert.equal(typeof erro.message, "string");
  assert.ok(erro.message.trim().length >= 10, `${nome}: mensagem vazia ou curta demais: ${JSON.stringify(erro.message)}`);
  // Português simples, sem vazamento de mensagem técnica em inglês.
  assert.doesNotMatch(erro.message, /\b(error|invalid|unexpected|undefined|null|NaN|failed|incorrect|header|zlib|atob|TypeError|RangeError)\b/i, `${nome}: mensagem técnica/inglês: ${erro.message}`);
  assert.match(erro.message, /[ãõçáéíóúâêô]|\b(etiqueta|arquivo|imagem|não)\b/i, `${nome}: mensagem não parece português: ${erro.message}`);
}

const CASOS_ERRO = {
  "vazio.zpl": { mensagem: MSG_VAZIO },
  "corrompido-z64.zpl": {},
  "corrompido-hex.zpl": {},
  "corrompido-b64.zpl": {},
  "corrompido-crc.zpl": { mensagem: MSG_CORROMPIDA },
  "corrompido-tamanho.zpl": {},
  "texto-fd.zpl": { mensagem: MSG_COMANDOS },
};

for (const [nome, c] of Object.entries(CASOS_ERRO)) {
  test(`aceitação: ${nome} é rejeitado com ErroEtiqueta e mensagem em português`, async t => {
    const { m, erro } = await erroDe(nome);
    t.diagnostic(JSON.stringify({ nome, tipo: erro?.name ?? null, mensagem: erro?.message ?? null }));
    conferirMensagem(m, erro, nome);
    if (c.mensagem) assert.equal(erro.message, c.mensagem);
  });
}

test("aceitação: imagem incompleta, caractere inválido e tamanho inválido têm mensagens distintas", async t => {
  const msgs = {};
  for (const nome of ["corrompido-hex.zpl", "corrompido-b64.zpl", "corrompido-tamanho.zpl"]) {
    const { m, erro } = await erroDe(nome);
    conferirMensagem(m, erro, nome);
    msgs[nome] = erro.message;
  }
  t.diagnostic(JSON.stringify(msgs));
  assert.equal(new Set(Object.values(msgs)).size, 3, "as três mensagens deveriam ser diferentes");
});

// ======================================================================
// PDF
// ======================================================================

const MM_PARA_PT = 72 / 25.4;
const L_PT = 100 * MM_PARA_PT, A_PT = 150 * MM_PARA_PT; // 283.4646 x 425.1969
const perto = (a, b, tol = 0.001) => Math.abs(a - b) <= tol;

// Valida o PDF e confere cada página contra o bitmap correspondente.
function conferirPdf(t, bytes, bitmaps, rotulo) {
  assert.ok(bytes instanceof Uint8Array, `${rotulo}: gerarPdf deve devolver Uint8Array`);
  const pdf = lerPdf(bytes); // lança com mensagem clara se a estrutura estiver errada
  assert.equal(pdf.versao, "1.4", `${rotulo}: versão do PDF`);
  assert.equal(pdf.paginas.length, bitmaps.length, `${rotulo}: 1 página por etiqueta`);
  // Sem fontes, JavaScript, ações ou metadados pessoais (dicionários não ficam comprimidos).
  assert.doesNotMatch(pdf.texto, /\/(Font|JavaScript|JS|OpenAction|AA|Launch|URI|EmbeddedFile|Author|CreationDate|ModDate|Title)\b/, `${rotulo}: PDF com objeto proibido`);
  const resumo = [];
  pdf.paginas.forEach((pg, i) => {
    const bm = bitmaps[i];
    assert.deepEqual(pg.mediaBox.slice(0, 2), [0, 0], `${rotulo} p${i + 1}: MediaBox começa em 0 0`);
    assert.ok(perto(pg.largura, L_PT) && perto(pg.altura, A_PT), `${rotulo} p${i + 1}: MediaBox ${pg.mediaBox} ≠ ${L_PT} x ${A_PT}`);
    assert.equal(pg.desenhos.length, 1, `${rotulo} p${i + 1}: deveria desenhar 1 imagem`);
    const d = pg.desenhos[0];
    // A imagem cobre a página inteira: cm = L 0 0 A 0 0.
    assert.ok(perto(d.cm[0], pg.largura) && d.cm[1] === 0 && d.cm[2] === 0 && perto(d.cm[3], pg.altura) && d.cm[4] === 0 && d.cm[5] === 0,
      `${rotulo} p${i + 1}: matriz cm ${JSON.stringify(d.cm)} não cobre a página`);
    assert.equal(d.cinza, 0, `${rotulo} p${i + 1}: deveria pintar em preto (0 g)`);
    const img = pdf.imagens.get(d.imagem);
    assert.equal(img.ImageMask, true, "ImageMask");
    assert.equal(img.BitsPerComponent, 1, "BitsPerComponent");
    assert.equal(img.Interpolate, false, "Interpolate deve ser false");
    assert.deepEqual(img.Decode, [1, 0], "Decode [1 0] (1 = preto)");
    assert.deepEqual(img.Filter, ["FlateDecode"]);
    assert.equal(img.ColorSpace, undefined, "máscara não leva ColorSpace");
    assert.deepEqual([img.Width, img.Height], [bm.largura, bm.altura], `${rotulo} p${i + 1}: tamanho da imagem = bitmap`);
    // Bits inflados == bitmap empacotado (MSB primeiro, linha completada com zero).
    const { bytes: esperado } = empacotarLinhas(bm);
    assert.equal(img.bytes.length, esperado.length, `${rotulo} p${i + 1}: tamanho dos dados da imagem`);
    let bytesDif = 0;
    for (let k = 0; k < esperado.length; k++) if (img.bytes[k] !== esperado[k]) bytesDif++;
    resumo.push({ pagina: i + 1, imagem: d.imagem, largura: img.Width, altura: img.Height, comprimidos: img.comprimidos, bytesDiferentes: bytesDif });
    assert.equal(bytesDif, 0, `${rotulo} p${i + 1}: ${bytesDif} bytes da imagem diferem do bitmap`);
  });
  t.diagnostic(JSON.stringify({ rotulo, tamanhoPdf: bytes.length, paginas: resumo }));
  return pdf;
}

test("aceitação PDF: calibracao-203 — estrutura válida, 100 x 150 mm, imagem 1-bit idêntica ao bitmap", async t => {
  const { m, bitmaps } = await renderizar("calibracao-203.zpl");
  const pdf = conferirPdf(t, await m.gerarPdf(bitmaps), bitmaps, "calibracao-203");
  assert.equal(pdf.imagens.size, 1);
});

test("aceitação PDF: calibracao-300 — imagem 1200 x 1800 na mesma página de 100 x 150 mm", async t => {
  const { m, bitmaps } = await renderizar("calibracao-300.zpl");
  conferirPdf(t, await m.gerarPdf(bitmaps), bitmaps, "calibracao-300");
});

test("aceitação PDF: formato-shopee — 2 páginas, cada uma com o bitmap da sua etiqueta", async t => {
  const { m, bitmaps } = await renderizar("formato-shopee.zpl");
  assert.equal(bitmaps.length, 2);
  conferirPdf(t, await m.gerarPdf(bitmaps), bitmaps, "formato-shopee");
});

test("aceitação PDF: determinístico — duas chamadas geram os mesmos bytes", async t => {
  const { m, bitmaps } = await renderizar("formato-shopee.zpl");
  const a = await m.gerarPdf(bitmaps), b = await m.gerarPdf(bitmaps);
  t.diagnostic(JSON.stringify({ tamanhoA: a.length, tamanhoB: b.length }));
  assert.equal(a.length, b.length);
  assert.ok(Buffer.from(a).equals(Buffer.from(b)), "PDFs diferentes em duas chamadas");
});

test("aceitação PDF: ^PQ3 — 3 páginas e um único XObject reutilizado", async t => {
  const { m, bitmaps } = await renderizar("pq-3-copias.zpl");
  assert.equal(bitmaps.length, 3);
  // A tela repete o mesmo bitmap para as cópias; mesmo que o motor monte 3 objetos, as
  // cópias são o mesmo desenho: garantimos aqui a referência ao mesmo objeto.
  const mesmo = [bitmaps[0], bitmaps[0], bitmaps[0]];
  const pdf = conferirPdf(t, await m.gerarPdf(mesmo), mesmo, "pq-3-copias");
  const usadas = new Set(pdf.paginas.map(p => p.desenhos[0].imagem));
  t.diagnostic(JSON.stringify({ paginas: pdf.paginas.length, xobjectsUsados: [...usadas], imagensNoArquivo: pdf.imagens.size, mesmoObjetoNoPipeline: bitmaps[0] === bitmaps[1] }));
  assert.equal(pdf.paginas.length, 3);
  assert.equal(usadas.size, 1, "as 3 páginas deveriam desenhar o mesmo XObject");
  assert.equal(pdf.imagens.size, 1, "o arquivo deveria ter 1 imagem só");
});

test("aceitação PDF: paraLinhas1bit empacota igual ao ZPL (MSB primeiro, 1 = preto)", async t => {
  const { m, bitmaps } = await renderizar("hex-comprimido.zpl");
  const r = m.paraLinhas1bit(bitmaps[0]);
  const e = empacotarLinhas(bitmaps[0]);
  assert.equal(r.porLinha, e.porLinha);
  assert.ok(Buffer.from(r.bytes).equals(Buffer.from(e.bytes)));
});
