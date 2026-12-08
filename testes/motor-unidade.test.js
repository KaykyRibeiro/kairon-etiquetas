// Testes unitários do motor novo (js/imagem.js, js/zpl.js, js/bitmap.js, js/pdf.js).
// Casos de borda de cada função. Tudo sintético (fixtures geradas); nenhuma amostra real.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { inflateSync, deflateSync } from "node:zlib";
import { performance } from "node:perf_hooks";

import { decodificarImagem, decodificarHex, crc16, MAX_TOTAL } from "../js/imagem.js";
import {
  lerZpl, ErroEtiqueta, dpiPorLargura, casaCuringa, MAX_ARQUIVO, MAX_IMAGENS_BYTES, MAX_PARTES,
  MAX_GUARDADAS, MAX_COMANDOS_IMAGEM, CUSTO_MINIMO_IMAGEM,
} from "../js/zpl.js";
import { montarEtiqueta as montarBruto, montarTodas as montarTodasBruto, paraLinhas1bit, tintaDaImagem, pixels, ORCAMENTO_PAGINAS } from "../js/bitmap.js";
import { lerPdf } from "./apoio/pdf.js";
import { gerarPdf } from "../js/pdf.js";

import { criarBitmap, retangulo, compararPixels, empacotarLinhas, desempacotarLinhas, caixaTinta } from "./apoio/bitmap.js";
import { hexComprimido, hexPuro, b64, z64, crc16 as crc16Teste, etiquetaGF, campoDados } from "./apoio/codificar.js";
import { etiquetaCalibracao } from "./apoio/calibracao.js";
import { bitmapAmostra, bitmapShopee } from "./gerar-fixtures.js";

// O motor não guarda `px` na página (cada leitura desempacota tudo). Nos testes, que leem
// px ponto a ponto, fixamos uma cópia uma vez por página, preservando a identidade dos objetos.
const fixarPx = bm => { Object.defineProperty(bm, "px", { value: pixels(bm), enumerable: false, configurable: true }); return bm; };
const montarEtiqueta = (e, o) => fixarPx(montarBruto(e, o));
const montarTodas = (es, o) => { const bms = montarTodasBruto(es, o); for (const b of new Set(bms)) fixarPx(b); return bms; };

const fixture = nome => readFileSync(new URL("./fixtures/" + nome, import.meta.url), "utf8");

// Erro de usuário: ErroEtiqueta com mensagem não vazia que casa com o padrão.
async function rejeita(promessa, padrao) {
  await assert.rejects(promessa, e => {
    assert.ok(e instanceof ErroEtiqueta, "esperava ErroEtiqueta, veio " + e?.name + ": " + e?.message);
    assert.ok(e.message.trim().length > 0, "mensagem vazia");
    if (padrao) assert.match(e.message, padrao);
    return true;
  });
}

// Bitmap da página -> recorte (x, y, l, a) como bitmap de teste.
function recorte(bm, x, y, l, a) {
  const r = criarBitmap(l, a);
  for (let j = 0; j < a; j++)
    for (let i = 0; i < l; i++) {
      const xx = x + i, yy = y + j;
      if (xx >= 0 && yy >= 0 && xx < bm.largura && yy < bm.altura) r.px[j * l + i] = bm.px[yy * bm.largura + xx];
    }
  return r;
}

// Bitmap esperado: `origem` colada em (x, y) numa página l x a.
function pagina(l, a, origem, x, y) {
  const p = criarBitmap(l, a);
  for (let j = 0; j < origem.altura; j++)
    for (let i = 0; i < origem.largura; i++)
      if (origem.px[j * origem.largura + i]) {
        const xx = x + i, yy = y + j;
        if (xx >= 0 && yy >= 0 && xx < l && yy < a) p.px[yy * l + xx] = 1;
      }
  return p;
}

const iguais = (a, b, msg) => {
  const r = compararPixels(a, b);
  assert.ok(r.iguais, (msg || "bitmaps diferentes") + ": " + r.diferentes + " de " + r.total);
};

// ---------------------------------------------------------------- imagem.js

test("imagem: hex puro, hex comprimido, B64 e Z64 dão os mesmos bytes", async () => {
  const bm = bitmapAmostra();
  const { bytes, porLinha } = empacotarLinhas(bm);
  for (const dados of [hexPuro(bytes), hexComprimido(bytes, porLinha), b64(bytes), z64(bytes)]) {
    const img = await decodificarImagem({ total: bytes.length, porLinha, dados });
    assert.deepEqual(img.bytes, bytes);
    assert.equal(img.largura, porLinha * 8);
    assert.equal(img.altura, bm.altura);
    assert.equal(img.porLinha, porLinha);
  }
});

test("imagem: aceita total e porLinha em texto e quebras de linha no meio dos dados", async () => {
  const img = await decodificarImagem({ total: "4", porLinha: "2", dados: "FF\n00\r\n 0F F0" });
  assert.deepEqual([...img.bytes], [0xff, 0x00, 0x0f, 0xf0]);
});

test("imagem: ':' na primeira linha vira linha em branco", async () => {
  const img = await decodificarImagem({ total: 6, porLinha: 2, dados: ":FFFF:" });
  assert.deepEqual([...img.bytes], [0, 0, 0xff, 0xff, 0xff, 0xff]);
});

test("imagem: ',' e '!' completam a linha (ou uma linha inteira) e ':' repete a anterior", () => {
  // linha 0: "A" + resto 0; linha 1: "1" + resto F; linha 2: inteira F; linha 3: repete; linha 4: inteira 0
  const b = decodificarHex("A,1!!:,", 10, 2);
  assert.deepEqual([...b], [0xa0, 0x00, 0x1f, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x00]);
});

test("imagem: hex sem vírgula passa de uma linha para a outra", () => {
  assert.deepEqual([...decodificarHex("KF0", 3, 1)], [0xff, 0xff, 0xf0]);   // K = 5 nibbles F em linhas de 2 nibbles, depois 0
  assert.deepEqual([...decodificarHex("M0A", 4, 2)], [0x00, 0x00, 0x00, 0x0a]); // M = 7 zeros e depois A
});

test("imagem: contagens acima de 400 (letras somadas, ex.: zzhJ = 844)", () => {
  // 500 bytes por linha = 1000 nibbles
  assert.equal(decodificarHex("zzhJF,", 500, 500).filter(b => b === 0xff).length, 422);
  const b = decodificarHex("zzhJF,", 500, 500);
  assert.equal(b[421], 0xff);
  assert.equal(b[422], 0x00);
  // linha inteira de 1000 nibbles numa letra só não existe: z + z + (n) somam
  const c = decodificarHex("zzzzzz8", 500, 500); // 2400 pedidos, só 1000 cabem
  assert.ok(c.every(v => v === 0x88));
});

test("imagem: ida e volta com codificador de teste em largura 4000 (contagens > 400)", async () => {
  const bm = criarBitmap(4000, 6);
  retangulo(bm, 0, 0, 3600, 1);        // corrida de 900 nibbles F
  retangulo(bm, 8, 2, 3992, 1);        // começa com 0 e termina em F (usa '!')
  retangulo(bm, 8, 3, 3992, 1);        // igual à anterior (usa ':')
  retangulo(bm, 0, 5, 4, 1);           // '8' e depois vírgula
  const { bytes, porLinha } = empacotarLinhas(bm);
  const dados = hexComprimido(bytes, porLinha);
  assert.match(dados, /z/);
  const img = await decodificarImagem({ total: bytes.length, porLinha, dados });
  iguais(desempacotarLinhas(img.bytes, porLinha), bm);
});

test("imagem: caractere inválido, incompleta e tamanho inválido têm mensagens distintas", async () => {
  const msgs = new Set();
  const pega = async (p, padrao) => {
    try { await p; assert.fail("deveria falhar"); } catch (e) {
      assert.ok(e instanceof ErroEtiqueta); assert.match(e.message, padrao); msgs.add(e.message);
    }
  };
  await pega(decodificarImagem({ total: 4, porLinha: 2, dados: "FFF#" }), /caractere/i);
  await pega(decodificarImagem({ total: 4, porLinha: 2, dados: "FFF" }), /incompleta/i);
  await pega(decodificarImagem({ total: 5, porLinha: 2, dados: "FFFFFFFFFF" }), /tamanho/i);
  assert.equal(msgs.size, 3);
});

test("imagem: limites defensivos (porLinha, total, zero, não inteiro)", async () => {
  // Recusados antes de alocar: porLinha > 512, altura > 4096
  await rejeita(decodificarImagem({ total: 513 * 2, porLinha: 513, dados: "," }), /grande demais/);
  await rejeita(decodificarImagem({ total: 4097, porLinha: 1, dados: "," }), /grande demais/);
  await rejeita(decodificarImagem({ total: 8 * 1024 * 1024, porLinha: 1024, dados: "," }), /grande demais/);
  await rejeita(decodificarImagem({ total: 0, porLinha: 1, dados: "" }), /tamanho/i);
  await rejeita(decodificarImagem({ total: 3.5, porLinha: 1, dados: "" }), /tamanho/i);
  await rejeita(decodificarImagem({ total: "abc", porLinha: 1, dados: "" }), /tamanho/i);
  // no limite exato (4096 x 4096 pontos) ainda abre
  const img = await decodificarImagem({ total: 512 * 4096, porLinha: 512, dados: ",".repeat(4096) });
  assert.equal(img.largura, 4096);
  assert.equal(img.altura, 4096);
});

test("imagem: CRC conferido em B64 e Z64 (errado = corrompida; minúsculo aceito)", async () => {
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const certo = b64(bytes);
  const [, , corpo, crc] = certo.split(":");
  assert.equal(crc16(corpo), crc16Teste(corpo));
  const ok = await decodificarImagem({ total: 4, porLinha: 2, dados: ":B64:" + corpo + ":" + crc.toLowerCase() });
  assert.deepEqual([...ok.bytes], [1, 2, 3, 4]);
  const errado = (parseInt(crc, 16) ^ 1).toString(16).padStart(4, "0");
  await rejeita(decodificarImagem({ total: 4, porLinha: 2, dados: ":B64:" + corpo + ":" + errado }), /corrompida/);
  await rejeita(lerZpl(fixture("corrompido-crc.zpl")), /corrompida/);
});

test("imagem: Z64 truncado e B64 sem CRC dão mensagem não vazia", async () => {
  await rejeita(lerZpl(fixture("corrompido-z64.zpl")));
  const bytes = new Uint8Array(64).fill(7);
  const [, , corpo] = z64(bytes).split(":");
  await rejeita(decodificarImagem({ total: 64, porLinha: 8, dados: ":Z64:" + corpo.slice(0, 8) }), /incompleta/i);
  // base64 cortado mas com CRC recalculado (passa no CRC): zlib truncado
  const curto = corpo.slice(0, 8);
  await rejeita(decodificarImagem({ total: 64, porLinha: 8, dados: ":Z64:" + curto + ":" + crc16(curto).toString(16).padStart(4, "0") }));
  await rejeita(lerZpl(fixture("corrompido-b64.zpl")), /caractere/i);
});

test("imagem: Z64 que infla mais que o declarado é recusado (bomba de compressão)", async () => {
  const texto = deflateSync(Buffer.alloc(100000)).toString("base64");
  await rejeita(decodificarImagem({ total: 100, porLinha: 10, dados: ":Z64:" + texto + ":" + crc16(texto).toString(16) .padStart(4, "0") }), /tamanho/i);
  // B64 com bytes de menos ou de mais
  const t2 = Buffer.from([1, 2, 3]).toString("base64");
  await rejeita(decodificarImagem({ total: 4, porLinha: 2, dados: ":B64:" + t2 + ":" + crc16(t2).toString(16).padStart(4, "0") }), /incompleta/i);
  const t3 = Buffer.from([1, 2, 3, 4, 5, 6]).toString("base64");
  await rejeita(decodificarImagem({ total: 4, porLinha: 2, dados: ":B64:" + t3 + ":" + crc16(t3).toString(16).padStart(4, "0") }), /tamanho/i);
});

// ---------------------------------------------------------------- zpl.js

test("zpl: formato da Shopee (~DG Z64 + ^XG ,1,1 + ^ID) dá 2 etiquetas de 203 dpi, sem avisos", async () => {
  const { etiquetas, avisos } = await lerZpl(fixture("formato-shopee.zpl"));
  assert.equal(etiquetas.length, 2);
  assert.deepEqual(avisos, []);
  for (const e of etiquetas) {
    assert.equal(e.dpi, 203);
    assert.equal(e.larguraPontos, 816);
    assert.equal(e.alturaPontos, 1218);
    assert.equal(e.invertida, false);
    assert.equal(e.partes.length, 1);
    assert.equal(e.partes[0].x, 0);
    assert.equal(e.partes[0].y, 0);
  }
});

test("zpl: posições com ^FO, ^LH, ^FT, ^LS/^LT e ^FW", async () => {
  const pos = async nome => { const { etiquetas } = await lerZpl(fixture(nome)); return [etiquetas[0].partes[0].x, etiquetas[0].partes[0].y]; };
  assert.deepEqual(await pos("hex-comprimido.zpl"), [50, 50]);
  assert.deepEqual(await pos("lh-fo.zpl"), [50, 50]);
  assert.deepEqual(await pos("ft.zpl"), [50, 50]);         // y = 130 - 80
  assert.deepEqual(await pos("ls-lt.zpl"), [30, 65]);      // ^LS20 para a esquerda, ^LT15 para baixo
  assert.deepEqual(await pos("fw-rotacao.zpl"), [50, 50]); // ^FW não gira imagem
  assert.deepEqual(await pos("dg-xg.zpl"), [50, 50]);
});

test("zpl: ^POI marca a etiqueta como invertida; ^PON volta ao normal", async () => {
  const { etiquetas } = await lerZpl(fixture("po-invertida.zpl"));
  assert.equal(etiquetas[0].invertida, true);
  const img = campoDados(bitmapAmostra(), "hexComprimido");
  const gf = `^FO0,0^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS`;
  const r = await lerZpl(`^XA^POI${gf}^XZ^XA^PON${gf}^XZ`);
  assert.deepEqual(r.etiquetas.map(e => e.invertida), [true, false]);
});

test("zpl: ^PQ repete o mesmo objeto; limite de 300 etiquetas", async () => {
  const { etiquetas } = await lerZpl(fixture("pq-3-copias.zpl"));
  assert.equal(etiquetas.length, 3);
  assert.equal(etiquetas[0], etiquetas[1]);
  assert.equal(etiquetas[1], etiquetas[2]);
  const img = campoDados(criarBitmapPreto(8, 1), "hexPuro");
  const gf = `^FO0,0^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS`;
  assert.equal((await lerZpl(`^XA${gf}^PQ300,0,0,N^XZ`)).etiquetas.length, 300);
  await rejeita(lerZpl(`^XA${gf}^PQ301^XZ`), /300/);
  await rejeita(lerZpl(`^XA${gf}^PQ200^XZ^XA${gf}^PQ101^XZ`), /300/);
});

function criarBitmapPreto(l, a) {
  const bm = criarBitmap(l, a);
  bm.px.fill(1);
  return bm;
}

test("zpl: detecção de DPI por ^PW e pela maior imagem; DPI forçado", async () => {
  assert.equal(dpiPorLargura(800), 203);
  assert.equal(dpiPorLargura(900), 203);
  assert.equal(dpiPorLargura(901), 300);
  assert.equal(dpiPorLargura(1400), 300);
  assert.equal(dpiPorLargura(1401), 600);
  const r300 = await lerZpl(fixture("pw-ll-300dpi.zpl"));
  assert.equal(r300.etiquetas[0].dpi, 300);
  assert.equal(r300.etiquetas[0].larguraPontos, 1181);
  assert.equal(r300.etiquetas[0].alturaPontos, 1772);
  assert.deepEqual(r300.avisos, []);
  assert.equal((await lerZpl(fixture("calibracao-300.zpl"))).etiquetas[0].dpi, 300);
  assert.equal((await lerZpl(fixture("calibracao-203.zpl"))).etiquetas[0].dpi, 203);
  // Sem ^PW, imagem pequena: 203 dpi com aviso de incerteza
  const pequena = await lerZpl(fixture("hex-comprimido.zpl"));
  assert.equal(pequena.etiquetas[0].dpi, 203);
  assert.ok(pequena.avisos.some(a => /resolução/.test(a)));
  // Sem ^PW, imagem de 1200 pontos: 300 dpi
  const larga = campoDados(criarBitmapPreto(1200, 2), "hexComprimido");
  const r = await lerZpl(`^XA^FO0,0^GFA,${larga.total},${larga.total},${larga.porLinha},${larga.dados}^FS^XZ`);
  assert.equal(r.etiquetas[0].dpi, 300);
  // Forçado
  assert.equal((await lerZpl(fixture("pw-ll-300dpi.zpl"), { dpi: 203 })).etiquetas[0].dpi, 203);
  await rejeita(lerZpl(fixture("hex-comprimido.zpl"), { dpi: 150 }));
});

test("zpl: recusas e erros com mensagem clara", async () => {
  await rejeita(lerZpl(fixture("texto-fd.zpl")), /desenhado por comandos/);
  await rejeita(lerZpl(fixture("vazio.zpl")), /Nenhuma etiqueta/);
  await rejeita(lerZpl("   \n"), /Nenhuma etiqueta/);
  await rejeita(lerZpl("^XA^PW800^XZ"), /Nenhuma etiqueta/); // bloco sem imagem não vira etiqueta
  await rejeita(lerZpl("^XA^FO10,10^GB100,100,3^FS^XZ"), /desenhado por comandos/);
  await rejeita(lerZpl("^XA^GFB,2,2,1,ab^FS^XZ"), /binário/);
  await rejeita(lerZpl("~DGR:X.GRF,2,1,FFFF^XA^FO0,0^XGR:X.GRF,2,2^FS^XZ"), /ampliação/);
  await rejeita(lerZpl("^XA^FO0,0^XGR:NAOEXISTE.GRF,1,1^FS^XZ"), /imagem/);
  // ^ID apaga a imagem guardada
  await rejeita(lerZpl("~DGR:X.GRF,2,1,FFFF^XA^IDR:X.GRF^FS^XZ^XA^FO0,0^XGR:X.GRF^FS^XZ"), /imagem/);
  for (const nome of ["corrompido-hex.zpl", "corrompido-tamanho.zpl", "corrompido-z64.zpl", "corrompido-crc.zpl", "corrompido-b64.zpl"])
    await rejeita(lerZpl(fixture(nome)));
  await rejeita(lerZpl(fixture("corrompido-hex.zpl")), /incompleta/i);
  await rejeita(lerZpl(fixture("corrompido-tamanho.zpl")), /tamanho/i);
});

test("zpl: nome da imagem normalizado (dispositivo e .GRF) e comandos de mídia ignorados", async () => {
  const { etiquetas, avisos } = await lerZpl("~DGE:logo.grf,2,1,FFFF\n^XA^MMT^MNY^MD10~SD15^PR4^CI28^PMN^LRN^FO3,4^XGR:LOGO.GRF,1,1^FS^XZ");
  assert.equal(etiquetas.length, 1);
  assert.deepEqual([etiquetas[0].partes[0].x, etiquetas[0].partes[0].y], [3, 4]);
  assert.ok(!avisos.some(a => /ignorados/.test(a)));
});

// ---------------------------------------------------------------- bitmap.js

test("bitmap: Shopee 816x1218 vira 800x1200 idêntico ao original nas colunas 6-805, corte de 6 de cada lado", async () => {
  const { etiquetas } = await lerZpl(fixture("formato-shopee.zpl"));
  const origem = bitmapShopee();
  const esperado = recorte(origem, 6, 0, 800, 1200);
  for (const e of etiquetas) {
    const bm = montarEtiqueta(e);
    assert.equal(bm.largura, 800);
    assert.equal(bm.altura, 1200);
    assert.equal(bm.dpi, 203);
    assert.equal(bm.pontosPorMm, 8);
    assert.deepEqual(bm.cortado, { esquerda: 6, direita: 6, cima: 0, baixo: 0 });
    assert.deepEqual(bm.deslocamento, { x: -6, y: 0 });
    iguais(bm, esperado, "Shopee");
  }
});

test("bitmap: calibração 203 dpi idêntica pixel a pixel", async () => {
  const { etiquetas } = await lerZpl(fixture("calibracao-203.zpl"));
  const bm = montarEtiqueta(etiquetas[0]);
  assert.deepEqual(bm.cortado, { esquerda: 0, direita: 0, cima: 0, baixo: 0 });
  iguais(bm, etiquetaCalibracao(203).bitmap, "calibração 203");
});

test("bitmap: calibração 300 dpi intacta numa página de 1200x1800 (sem reduzir)", async () => {
  const { etiquetas } = await lerZpl(fixture("calibracao-300.zpl"));
  const bm = montarEtiqueta(etiquetas[0]);
  assert.equal(bm.dpi, 300);
  assert.equal(bm.pontosPorMm, 12);
  assert.equal(bm.largura, 1200);
  assert.equal(bm.altura, 1800);
  const cal = etiquetaCalibracao(300).bitmap;
  assert.equal(cal.largura, 1181);
  assert.equal(cal.altura, 1772);
  iguais(bm, pagina(1200, 1800, cal, 0, 0), "calibração 300");
});

test("bitmap: posições de ^FO/^LH/^FT/^LS/^LT desenhadas no lugar certo", async () => {
  const amostra = bitmapAmostra();
  for (const [nome, x, y] of [["hex-comprimido.zpl", 50, 50], ["lh-fo.zpl", 50, 50], ["ft.zpl", 50, 50],
    ["ls-lt.zpl", 30, 65], ["fw-rotacao.zpl", 50, 50], ["b64.zpl", 50, 50], ["z64.zpl", 50, 50], ["dg-xg.zpl", 50, 50]]) {
    const { etiquetas } = await lerZpl(fixture(nome));
    const bm = montarEtiqueta(etiquetas[0]);
    iguais(bm, pagina(800, 1200, amostra, x, y), nome);
  }
});

test("bitmap: ^POI gira 180° dentro da página (sem ^PW/^LL) ou de ^PW x ^LL (declarados)", async () => {
  const { etiquetas } = await lerZpl(fixture("po-invertida.zpl"));
  const e = etiquetas[0];
  assert.equal(e.pwDeclarado, false);
  assert.equal(e.llDeclarado, false);
  const amostra = bitmapAmostra();
  const girada = criarBitmap(amostra.largura, amostra.altura);
  for (let i = 0; i < amostra.px.length; i++) girada.px[amostra.px.length - 1 - i] = amostra.px[i];
  // Sem ^PW/^LL: gira em 800 x 1200 -> (800-50-336, 1200-50-80) = (414, 1070), como a impressora
  iguais(montarEtiqueta(e), pagina(800, 1200, girada, 414, 1070), "^POI na página");
  const img = campoDados(amostra, "hexComprimido");
  const gf = `^FO10,20^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS`;
  // ^PW/^LL declarados menores que a página: gira dentro deles
  const r = await lerZpl(`^XA^PW500^LL300^POI${gf}^XZ`);
  assert.equal(r.etiquetas[0].pwDeclarado, true);
  iguais(montarEtiqueta(r.etiquetas[0]), pagina(800, 1200, girada, 500 - 10 - 336, 300 - 20 - 80), "^POI 500x300");
  // Só ^PW declarado: largura do ^PW, altura da página
  const s = await lerZpl(`^XA^PW600^POI${gf}^XZ`);
  iguais(montarEtiqueta(s.etiquetas[0]), pagina(800, 1200, girada, 600 - 10 - 336, 1200 - 20 - 80), "^POI só ^PW");
  // 300 dpi sem ^PW/^LL forçado: gira na página 1200 x 1800
  const t3 = await lerZpl(`^XA^POI${gf}^XZ`, { dpi: 300 });
  iguais(montarEtiqueta(t3.etiquetas[0]), pagina(1200, 1800, girada, 1200 - 10 - 336, 1800 - 20 - 80), "^POI 300 dpi");
});

test("bitmap: tinta que cabe mas sai da página é deslocada o mínimo, sem corte", async () => {
  const amostra = bitmapAmostra(); // tinta em x 0-319 (16 colunas vazias à direita)
  const tinta = caixaTinta(amostra);
  // 300 dpi detectado: cabe no lugar (1200 x 1800)
  const r300 = await lerZpl(fixture("pw-ll-300dpi.zpl"));
  const b300 = montarEtiqueta(r300.etiquetas[0]);
  assert.deepEqual(b300.deslocamento, { x: 0, y: 0 });
  iguais(b300, pagina(1200, 1800, amostra, 840, 1660), "300 dpi no lugar");
  // Forçado em 203: desloca para a tinta encostar na borda direita/baixo
  const r203 = await lerZpl(fixture("pw-ll-300dpi.zpl"), { dpi: 203 });
  const b203 = montarEtiqueta(r203.etiquetas[0]);
  const dx = 799 - (840 + tinta.x1), dy = 1199 - (1660 + tinta.y1);
  assert.deepEqual(b203.deslocamento, { x: dx, y: dy });
  assert.deepEqual(b203.cortado, { esquerda: 0, direita: 0, cima: 0, baixo: 0 });
  iguais(b203, pagina(800, 1200, amostra, 840 + dx, 1660 + dy), "deslocada");
  // Posição negativa (^LS maior que ^FO): entra pela esquerda
  const img = campoDados(amostra, "hexComprimido");
  const neg = await lerZpl(`^XA^LS100^LT-40^FO10,10^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS^XZ`);
  const bn = montarEtiqueta(neg.etiquetas[0]);
  assert.deepEqual(bn.deslocamento, { x: 90, y: 30 });
  iguais(bn, pagina(800, 1200, amostra, 0, 0), "negativa");
});

test("bitmap: tinta maior que a página é centralizada e cortada dos dois lados (excesso ímpar)", async () => {
  const largo = criarBitmap(808, 4); // tinta de 803 pontos em x 2..804
  retangulo(largo, 2, 0, 803, 4);
  const img = campoDados(largo, "hexComprimido");
  const r = await lerZpl(`^XA^FO0,0^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS^XZ`);
  const bm = montarEtiqueta(r.etiquetas[0]);
  assert.equal(bm.cortado.esquerda + bm.cortado.direita, 3);
  assert.ok(Math.abs(bm.cortado.esquerda - bm.cortado.direita) <= 1);
  assert.equal(bm.cortado.cima + bm.cortado.baixo, 0);
  // linha inteira preta de 0 a 799 nas 4 primeiras linhas
  for (let y = 0; y < 4; y++) for (let x = 0; x < 800; x++) assert.equal(bm.px[y * 800 + x], 1);
  // 300 dpi com folga: nada cortado
  const r300 = await lerZpl(`^XA^PW1181^FO0,0^GFA,${img.total},${img.total},${img.porLinha},${img.dados}^FS^XZ`);
  assert.deepEqual(montarEtiqueta(r300.etiquetas[0]).cortado, { esquerda: 0, direita: 0, cima: 0, baixo: 0 });
});

test("bitmap: várias partes somam com OR (preto vence)", async () => {
  const a = criarBitmap(8, 2); retangulo(a, 0, 0, 4, 2);
  const b = criarBitmap(8, 2); retangulo(b, 2, 0, 4, 2);
  const ia = campoDados(a, "hexPuro"), ib = campoDados(b, "hexPuro");
  const r = await lerZpl(`^XA^FO10,10^GFA,2,2,1,${ia.dados}^FS^FO10,10^GFA,2,2,1,${ib.dados}^FS^XZ`);
  const bm = montarEtiqueta(r.etiquetas[0]);
  const linha = [...bm.px.subarray(10 * 800 + 10, 10 * 800 + 18)];
  assert.deepEqual(linha, [1, 1, 1, 1, 1, 1, 0, 0]);
});

test("bitmap: etiqueta em branco, grande demais e DPI estranho dão ErroEtiqueta", async () => {
  const branca = await lerZpl("^XA^FO0,0^GFA,4,4,2,,,^FS^XZ").catch(e => e);
  // A imagem em branco é lida; a montagem é que recusa
  assert.ok(!(branca instanceof Error));
  assert.throws(() => montarEtiqueta(branca.etiquetas[0]), e => e instanceof ErroEtiqueta && /em branco/.test(e.message));
  const img = { bytes: new Uint8Array([0x80]), porLinha: 1, largura: 8, altura: 1 };
  assert.throws(() => montarEtiqueta({ dpi: 203, larguraPontos: 9000, alturaPontos: 10, invertida: false, partes: [{ img, x: 0, y: 0 }] }), ErroEtiqueta);
  assert.throws(() => montarEtiqueta({ dpi: 203, larguraPontos: 10, alturaPontos: 10, invertida: false, partes: [{ img, x: 0, y: 0 }, { img, x: 5000, y: 0 }] }), ErroEtiqueta);
  assert.throws(() => montarEtiqueta({ dpi: 150, larguraPontos: 10, alturaPontos: 10, invertida: false, partes: [{ img, x: 0, y: 0 }] }), ErroEtiqueta);
});

test("bitmap: caixa de tinta da imagem acha o bit exato", () => {
  const bm = criarBitmap(24, 3);
  bm.px[1 * 24 + 5] = 1; bm.px[2 * 24 + 18] = 1;
  const { bytes, porLinha } = empacotarLinhas(bm);
  assert.deepEqual(tintaDaImagem({ bytes, porLinha, largura: 24, altura: 3 }), { x0: 5, y0: 1, x1: 18, y1: 2 });
});

test("bitmap: paraLinhas1bit empacota MSB primeiro, 1 = preto, completa o byte", () => {
  const bm = criarBitmap(10, 2);
  bm.px[0] = 1; bm.px[9] = 1; bm.px[10 + 7] = 1;
  const { bytes, porLinha } = paraLinhas1bit(bm);
  assert.equal(porLinha, 2);
  assert.deepEqual([...bytes], [0x80, 0x40, 0x01, 0x00]);
  iguais(desempacotarLinhas(bytes, porLinha, 10), bm);
});

test("bitmap: montarTodas reaproveita o bitmap das cópias de ^PQ", async () => {
  const { etiquetas } = await lerZpl(fixture("pq-3-copias.zpl"));
  const bms = montarTodas(etiquetas);
  assert.equal(bms.length, 3);
  assert.equal(bms[0], bms[2]);
});

// ---------------------------------------------------------------- pdf.js
// Validador de PDF compartilhado do testador (testes/apoio/pdf.js).

test("pdf: calibração 203 vira PDF válido, MediaBox 100x150 mm, imagem 1-bit sem suavização e bits idênticos", async () => {
  const { etiquetas } = await lerZpl(fixture("calibracao-203.zpl"));
  const bm = montarEtiqueta(etiquetas[0]);
  const pdf = await gerarPdf([bm]);
  mkdirSync(new URL("./saida/", import.meta.url), { recursive: true });
  writeFileSync(new URL("./saida/calibracao-203.pdf", import.meta.url), pdf);

  const lido = lerPdf(pdf);
  assert.equal(lido.versao, "1.4");
  assert.equal(lido.paginas.length, 1);
  const pg = lido.paginas[0];
  assert.ok(Math.abs(pg.largura - 283.4646) < 0.001);
  assert.ok(Math.abs(pg.altura - 425.1969) < 0.001);
  assert.equal(lido.imagens.size, 1);
  const im = [...lido.imagens.values()][0];
  assert.equal(im.Interpolate, false);
  assert.equal(im.BitsPerComponent, 1);
  assert.equal(im.ImageMask, true);
  assert.deepEqual(im.Decode, [1, 0]);
  assert.deepEqual(im.Filter, ["FlateDecode"]);
  assert.equal(im.Width, 800);
  assert.equal(im.Height, 1200);
  // bits inflados pelo próprio node:zlib
  const bruto = lido.objetos.get(im.num).stream;
  assert.deepEqual(new Uint8Array(inflateSync(bruto)), paraLinhas1bit(bm).bytes);
  assert.deepEqual(new Uint8Array(im.bytes), empacotarLinhas(etiquetaCalibracao(203).bitmap).bytes);
  // Conteúdo: preto, imagem na página inteira
  assert.equal(pg.desenhos.length, 1);
  assert.equal(pg.desenhos[0].cinza, 0);
  const cm = pg.desenhos[0].cm;
  assert.ok(Math.abs(cm[0] - pg.largura) < 1e-9 && Math.abs(cm[3] - pg.altura) < 1e-9 && cm[4] === 0 && cm[5] === 0);
  // Sem fonte, sem JavaScript, sem data
  assert.doesNotMatch(lido.texto, /\/Font|\/JavaScript|\/JS|\/CreationDate|\/ModDate|\/OpenAction/);
});

test("pdf: várias páginas, cópias de ^PQ reutilizam o XObject, 300 dpi e determinismo", async () => {
  const { etiquetas } = await lerZpl(fixture("pq-3-copias.zpl"));
  const shopee = (await lerZpl(fixture("formato-shopee.zpl"))).etiquetas;
  const cal300 = (await lerZpl(fixture("calibracao-300.zpl"))).etiquetas;
  const bms = [...montarTodas(etiquetas), ...shopee.map(e => montarEtiqueta(e)), montarEtiqueta(cal300[0])];
  const pdf = await gerarPdf(bms);
  const lido = lerPdf(pdf);
  assert.equal(lido.paginas.length, 6);
  assert.equal(lido.imagens.size, 4); // 1 (3 cópias) + 2 Shopee + 1 calibração 300
  const usadas = lido.paginas.map(p => p.desenhos[0].imagem);
  assert.equal(usadas[0], usadas[1]);
  assert.equal(usadas[1], usadas[2]);
  const im300 = lido.imagens.get(usadas[5]);
  assert.equal(im300.Width, 1200);
  assert.equal(im300.Height, 1800);
  assert.deepEqual(new Uint8Array(im300.bytes), paraLinhas1bit(bms[5]).bytes);
  // 1200 x 1800 a 12 pontos/mm também é 100 x 150 mm
  for (const p of lido.paginas) {
    assert.ok(Math.abs(p.largura - 283.4646) < 0.001);
    assert.ok(Math.abs(p.altura - 425.1969) < 0.001);
  }
  assert.deepEqual(await gerarPdf(bms), pdf);
});

test("pdf: MediaBox sai do próprio bitmap (pontos ÷ pontos/mm), nunca estica a imagem", async () => {
  const e = (await lerZpl(fixture("calibracao-203.zpl"))).etiquetas[0];
  // Papel 4 x 6 pol: 813 x 1219 pontos a 8/mm -> MediaBox 813/8 mm x 1219/8 mm
  const bm = montarEtiqueta(e, { larguraMm: 101.6, alturaMm: 152.4 });
  assert.deepEqual([bm.largura, bm.altura], [813, 1219]);
  const pg = lerPdf(await gerarPdf([bm])).paginas[0];
  assert.ok(Math.abs(pg.largura - 813 / 8 * 72 / 25.4) < 0.001);
  assert.ok(Math.abs(pg.altura - 1219 / 8 * 72 / 25.4) < 0.001);
  // Coerência em todas as resoluções: pontos PDF por pixel = 72 / (25,4 x pontos/mm), igual nos dois eixos
  for (const dpi of [203, 300, 600]) {
    const b = montarEtiqueta({ ...e, dpi });
    const p = lerPdf(await gerarPdf([b])).paginas[0];
    const esperado = 72 / 25.4 / b.pontosPorMm;
    assert.ok(Math.abs(p.largura / b.largura - esperado) < 1e-6, dpi + " dpi largura");
    assert.ok(Math.abs(p.altura / b.altura - esperado) < 1e-6, dpi + " dpi altura");
  }
  // Bitmap sem tamanho físico (sem pontosPorMm) é recusado com ErroEtiqueta
  await rejeita(gerarPdf([criarBitmap(800, 1200)]), /tamanho físico/);
  await rejeita(gerarPdf([]));
});

// ---------------------------------------------------------------- limites e ataques

test("zpl: curinga do ^ID sem RegExp (*, ?, *.*, *.GRF) e sem tempo explosivo", async () => {
  assert.equal(casaCuringa("*", "QUALQUER"), true);
  assert.equal(casaCuringa("DE*", "DEMO"), true);
  assert.equal(casaCuringa("*MO", "DEMO"), true);
  assert.equal(casaCuringa("D?MO", "DEMO"), true);
  assert.equal(casaCuringa("D?MO", "DMO"), false);
  assert.equal(casaCuringa("*X*", "DEMO"), false);
  assert.equal(casaCuringa("", ""), true);
  assert.equal(casaCuringa("A*B*C", "AXXBYYC"), true);
  assert.equal(casaCuringa("A*B*C", "AXXBYY"), false);
  const um = "~DGR:UM.GRF,1,1,80\n~DGR:DOIS.GRF,1,1,80\n";
  const usar = "^XA^FO0,0^XGR:UM.GRF^FS^XGR:DOIS.GRF^FS^XZ";
  for (const padrao of ["*.*", "*.GRF", "*", "R:*.GRF"])
    await rejeita(lerZpl(um + `^XA^ID${padrao}^FS^XZ` + usar), /imagem/);
  // "U*" apaga só UM: DOIS continua
  await rejeita(lerZpl(um + "^XA^IDU*^FS^XZ^XA^FO0,0^XGR:UM.GRF^FS^XZ"), /imagem/);
  assert.equal((await lerZpl(um + "^XA^IDU*^FS^XZ^XA^FO0,0^XGR:DOIS.GRF^FS^XZ")).etiquetas.length, 1);
  // Ataque do guardião: muitos "*" contra nome longo (com RegExp levava 104 s)
  const nome = "A".repeat(64);
  const t0 = performance.now();
  const r = await lerZpl(`~DGR:${nome}.GRF,1,1,80^XA^ID${"*".repeat(60)}B^FS^XZ^XA^FO0,0^XGR:${nome}.GRF^FS^XZ`);
  assert.equal(r.etiquetas.length, 1); // não casou: imagem continua lá
  assert.ok(performance.now() - t0 < 50, "levou " + (performance.now() - t0) + " ms");
  // Nome acima de 64 caracteres é recusado
  await rejeita(lerZpl(`~DGR:${"A".repeat(65)}.GRF,1,1,80`), /longo demais/);
  await rejeita(lerZpl(`^XA^ID${"*".repeat(65)}^FS^XZ`), /longo demais/);
});

test("zpl: limites do arquivo, da soma das imagens e de partes por etiqueta", async () => {
  await rejeita(lerZpl("x".repeat(MAX_ARQUIVO + 1)), /grande demais/);
  // Soma das imagens: reserva pelo tamanho declarado, antes de decodificar
  const n = Math.floor(MAX_IMAGENS_BYTES / MAX_TOTAL) + 1;
  const dg = `~DGR:G.GRF,${MAX_TOTAL},512,` + ",".repeat(4096) + "\n";
  await rejeita(lerZpl(dg.repeat(n)), /grande demais/);
  // Partes por etiqueta
  const img = "~DGR:P.GRF,1,1,80\n";
  const ok = await lerZpl(img + "^XA" + "^FO0,0^XGR:P.GRF^FS".repeat(MAX_PARTES) + "^XZ");
  assert.equal(ok.etiquetas[0].partes.length, MAX_PARTES);
  await rejeita(lerZpl(img + "^XA" + "^FO0,0^XGR:P.GRF^FS".repeat(MAX_PARTES + 1) + "^XZ"), /imagens demais/);
  // ^GF/^XG fora de ^XA são ignorados (nem decodifica)
  const r = await lerZpl("^FO0,0^GFA,1,1,1,80^FS^XGR:NADA.GRF^FS^XA^FO0,0^GFA,1,1,1,80^FS^XZ");
  assert.equal(r.etiquetas[0].partes.length, 1);
  // ^XA dentro de etiqueta aberta: a anterior é descartada com aviso
  const a = await lerZpl("^XA^FO0,0^GFA,1,1,1,80^FS^XA^FO5,5^GFA,1,1,1,80^FS^XZ");
  assert.equal(a.etiquetas.length, 1);
  assert.equal(a.etiquetas[0].partes[0].x, 5);
  assert.ok(a.avisos.some(v => /sem \^XZ/.test(v)));
});

test("zpl: limites de imagens guardadas e de comandos ~DG/^ID (ataque quadrático e de memória)", async () => {
  const dg = i => `~DGR:I${i}.GRF,1,1,80
`;
  const usar = "^XA^FO0,0^XGR:I0.GRF^FS^XZ";
  // Até MAX_GUARDADAS imagens ao mesmo tempo
  let z = "";
  for (let i = 0; i < MAX_GUARDADAS; i++) z += dg(i);
  assert.equal((await lerZpl(z + usar)).etiquetas.length, 1);
  await rejeita(lerZpl(z + dg(MAX_GUARDADAS) + usar), /imagens demais ao mesmo tempo/);
  // Regravar o mesmo nome não conta como imagem nova
  assert.equal((await lerZpl(z + dg(0) + dg(1) + usar)).etiquetas.length, 1);
  // ^ID libera espaço: guarda 512, apaga tudo, guarda mais 512 (2 x 512 + 1 comandos)
  assert.equal((await lerZpl(z + "^XA^ID*.*^FS^XZ" + z + usar)).etiquetas.length, 1);
  // Limite total de ~DG + ^ID por arquivo, com ^ID com curinga (antes: 20000 pares levavam 3,5 s)
  let ataque = "";
  for (let i = 0; i < 20000; i++) ataque += dg(i % 500) + "^XA^ID*Z*^FS^XZ";
  const t0 = performance.now();
  await rejeita(lerZpl(ataque + usar), /comandos de imagem demais/);
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, "levou " + Math.round(ms) + " ms");
  // No limite exato ainda abre: (MAX_COMANDOS_IMAGEM / 2) pares ~DG + ^ID com curinga que não casa
  let limite = "";
  for (let i = 0; i < MAX_COMANDOS_IMAGEM / 2; i++) limite += dg(i % 500) + "^XA^ID*Z*^FS^XZ";
  const t1 = performance.now();
  assert.equal((await lerZpl(limite + usar)).etiquetas.length, 1);
  assert.ok(performance.now() - t1 < 1000, "limite levou " + Math.round(performance.now() - t1) + " ms");
  // 300 etiquetas no formato Shopee (2 comandos por etiqueta) cabem com folga
  assert.ok(300 * 2 <= MAX_COMANDOS_IMAGEM);
  // Ataque de memória do guardião: 1,5 milhão de ~DG minúsculos (33 MB) -> recusa rápida
  assert.ok(CUSTO_MINIMO_IMAGEM >= 1024);
  const t2 = performance.now();
  await rejeita(lerZpl("~DGR:A.GRF,1,1,80\n".repeat(1500000)), /comandos de imagem demais/);
  assert.ok(performance.now() - t2 < 1000, "1,5 milhão de ~DG levou " + Math.round(performance.now() - t2) + " ms");
});

test("bitmap: 2000 partes não passam; 64 imagens enormes fora da página são rápidas", async () => {
  const preta = `~DGR:P.GRF,${512 * 4096},512,` + "!".repeat(4096);
  const t0 = performance.now();
  const r = await lerZpl(preta + "^XA^PW800^LL1200" + "^FO-1000,-1000^XGR:P.GRF^FS".repeat(MAX_PARTES) + "^XZ");
  const bm = montarEtiqueta(r.etiquetas[0]);
  assert.ok(bm.px.every(v => v === 1)); // a página inteira fica preta (4096 > 800: centraliza e corta)
  assert.ok(performance.now() - t0 < 2000, "levou " + Math.round(performance.now() - t0) + " ms");
  await rejeita(lerZpl(preta + "^XA" + "^FO0,0^XGR:P.GRF^FS".repeat(2000) + "^XZ"), /imagens demais/);
  // Montada à mão com muitas partes: montarEtiqueta também recusa
  const img = { bytes: new Uint8Array([0x80]), porLinha: 1, largura: 8, altura: 1 };
  const muitas = { dpi: 203, larguraPontos: 8, alturaPontos: 1, invertida: false, partes: Array(MAX_PARTES + 1).fill({ img, x: 0, y: 0 }) };
  assert.throws(() => montarEtiqueta(muitas), e => e instanceof ErroEtiqueta && /imagens demais/.test(e.message));
});

test("bitmap: orçamento de memória das páginas em montarTodas (600 dpi x 300 recusado)", async () => {
  const gf = "^FO0,0^GFA,1,1,1,80^FS";
  let z = "";
  for (let i = 0; i < 300; i++) z += `^XA^FO${i},0^GFA,1,1,1,80^FS^XZ`;
  const r600 = await lerZpl(z, { dpi: 600 });
  assert.equal(r600.etiquetas.length, 300);
  assert.throws(() => montarTodas(r600.etiquetas), e => e instanceof ErroEtiqueta && /Divida/.test(e.message));
  // 300 cópias (^PQ) da mesma etiqueta a 600 dpi: um bitmap só, cabe
  const pq = await lerZpl(`^XA${gf}^PQ300^XZ`, { dpi: 600 });
  assert.equal(new Set(montarTodas(pq.etiquetas)).size, 1);
  // 300 páginas a 300 dpi cabem no orçamento
  assert.ok(300 * 150 * 1800 <= ORCAMENTO_PAGINAS);
});

test("bitmap: desenho empacotado bate com o desenho ponto a ponto (cortes, giro, largura não múltipla de 8)", async () => {
  // Gerador pseudoaleatório fixo (teste reprodutível)
  let s = 12345;
  const aleat = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  for (let caso = 0; caso < 40; caso++) {
    const w = 8 * (1 + aleat(12)), h = 1 + aleat(30);
    const bytes = new Uint8Array((w / 8) * h);
    for (let i = 0; i < bytes.length; i++) bytes[i] = aleat(4) ? aleat(256) : 0;
    bytes[0] |= 0x80; // garante tinta
    const img = { bytes, porLinha: w / 8, largura: w, altura: h };
    const x = aleat(140) - 30, y = aleat(140) - 30;
    const inv = aleat(2) === 1;
    const etiqueta = { dpi: 203, larguraPontos: 90, alturaPontos: 80, pwDeclarado: true, llDeclarado: true, invertida: inv, partes: [{ img, x, y }] };
    // Papel de 12,5 x 9 mm = 100 x 72 pontos (100 não é múltiplo de 8)
    const bm = montarEtiqueta(etiqueta, { larguraMm: 12.5, alturaMm: 9 });
    assert.equal(bm.largura, 100);
    const esperado = criarBitmap(bm.largura, bm.altura);
    const ox = (inv ? 90 - x - w : x) + bm.deslocamento.x, oy = (inv ? 80 - y - h : y) + bm.deslocamento.y;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++)
        if (bytes[j * (w / 8) + (i >> 3)] & (0x80 >> (i & 7))) {
          const xx = ox + (inv ? w - 1 - i : i), yy = oy + (inv ? h - 1 - j : j);
          if (xx >= 0 && yy >= 0 && xx < bm.largura && yy < bm.altura) esperado.px[yy * bm.largura + xx] = 1;
        }
    iguais(bm, esperado, "caso " + caso);
    // linhas empacotadas == px reempacotado, e nada desenhado além da largura
    assert.deepEqual(bm.linhas, empacotarLinhas(esperado).bytes, "empacotado caso " + caso);
    assert.deepEqual(pixels(bm), bm.px);
  }
});

test("bitmap: página guarda só as linhas empacotadas; px é derivado a cada leitura e nada fica retido", async () => {
  const bm = montarBruto((await lerZpl(fixture("calibracao-203.zpl"))).etiquetas[0]);
  assert.equal(bm.porLinha, 100);
  assert.equal(bm.linhas.length, 100 * 1200);
  assert.ok(!Object.keys(bm).includes("px"));
  const a = bm.px, b = bm.px;
  assert.notEqual(a, b); // cada leitura gera um array novo
  assert.deepEqual(a, b);
  assert.deepEqual(a, pixels(bm));
  assert.ok(!Object.getOwnPropertyDescriptor(bm, "px").enumerable);
  assert.equal(typeof Object.getOwnPropertyDescriptor(bm, "px").get, "function"); // continua getter, sem cache
  assert.equal(paraLinhas1bit(bm).bytes, bm.linhas);
});

// ---------------------------------------------------------------- desempenho

test("desempenho: 300 etiquetas Shopee 800x1200 (lidas, montadas e em PDF), tempo e memória", async t => {
  // 150 blocos Shopee distintos (cada um com seu ~DG) = 300 etiquetas e 300 imagens diferentes
  const bloco = fixture("formato-shopee.zpl");
  const texto = bloco.repeat(150);
  const mem0 = process.memoryUsage();
  const t0 = performance.now();
  const { etiquetas } = await lerZpl(texto);
  const t1 = performance.now();
  const bms = montarTodasBruto(etiquetas); // sem fixar px: mede só o motor
  const t2 = performance.now();
  const mem1 = process.memoryUsage();
  const pdf = await gerarPdf(bms);
  const t3 = performance.now();
  const mem2 = process.memoryUsage();
  assert.equal(etiquetas.length, 300);
  assert.equal(new Set(bms).size, 300);
  const ms = v => Math.round(v) + " ms";
  const mb = v => (v / 1048576).toFixed(0) + " MiB";
  const paginas = bms.reduce((a, b) => a + b.linhas.length, 0);
  t.diagnostic(`lerZpl ${ms(t1 - t0)}, montar ${ms(t2 - t1)}, PDF ${ms(t3 - t2)} (${(pdf.length / 1048576).toFixed(1)} MB), total ${ms(t3 - t0)}`);
  t.diagnostic(`memória: páginas empacotadas ${mb(paginas)}; arrayBuffers ${mb(mem0.arrayBuffers)} -> ${mb(mem1.arrayBuffers)} (montadas) -> ${mb(mem2.arrayBuffers)} (PDF); rss ${mb(mem0.rss)} -> ${mb(Math.max(mem1.rss, mem2.rss))}`);
  assert.ok(paginas <= 300 * 100 * 1200);
  assert.ok(t3 - t0 < 15000, "levou " + ms(t3 - t0));
});
