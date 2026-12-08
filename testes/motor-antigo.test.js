// Fumaça do motor antigo extraído (referencia/motor-antigo.js), só diagnóstico.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib"; // só para gerar a fixture Z64 no teste
import { lerZpl, montarPixels, desenharAntigo, pngTamanhoImpresso, LARG, ALT } from "../referencia/motor-antigo.js";

// 8x8, 1 byte por linha; só o bit 3 da linha 2 aceso (0x10)
const ZPL_8x8 = "^XA^FO100,200^GFA,8,8,1,0000100000000000^FS^XZ";

test("motor antigo lê ^GF hex 8x8 e acha o pixel preto", async () => {
  const etiquetas = await lerZpl(ZPL_8x8);
  assert.equal(etiquetas.length, 1);
  const m = montarPixels(etiquetas[0]);
  assert.deepEqual([m.w, m.h], [LARG, ALT]);
  assert.deepEqual([m.x0, m.y0, m.x1, m.y1], [103, 202, 103, 202]);
  assert.equal(m.px.reduce((a, b) => a + b, 0), 1);
  assert.equal(m.px[202 * m.w + 103], 1);
});

test("motor antigo desenha o recorte 1x1 centralizado no canvas 800x1200", async () => {
  const [etiqueta] = await lerZpl(ZPL_8x8);
  const d = desenharAntigo(etiqueta);
  assert.equal(d.escala, 1);
  assert.deepEqual([d.dw, d.dh, d.dx, d.dy], [1, 1, 399, 599]);
  assert.equal(d.px.length, 800 * 1200);
  assert.equal(d.px.reduce((a, b) => a + b, 0), 1);
  assert.equal(d.px[599 * 800 + 399], 1);
});

test("motor antigo recusa ^FD com a mensagem original", async () => {
  await assert.rejects(
    lerZpl("^XA^FO10,10^A0N,30,30^FDOla^FS^XZ"),
    { message: "Este ZPL é desenhado por comandos (texto/código de barras), e esta versão só abre etiquetas em formato de imagem, como a da Shopee." },
  );
});

// Mesmo formato da Shopee (medido pelo gerente), com bitmap SINTÉTICO:
// ~DG Z64 816x1218 + ^XG ",1,1" + ^PQ1,0,0,N + bloco ^ID, repetido 2x.
// Tinta 812x1104 começando em (0,36), como na amostra real.
function zplFormatoShopee() {
  const larg = 816, alt = 1218, porLinha = larg / 8;
  const bytes = new Uint8Array(porLinha * alt);
  const acende = (x, y) => { bytes[y * porLinha + (x >> 3)] |= 128 >> (x & 7); };
  acende(0, 36);      // canto da tinta: deve ser cortado (coluna 0 < 6)
  acende(811, 1139);  // canto oposto: deve ser cortado (coluna 811 > 805)
  acende(6, 500);     // primeira coluna que sobrevive -> destino x=0
  acende(805, 500);   // última coluna que sobrevive -> destino x=799
  const z64 = deflateSync(bytes).toString("base64");
  const bloco =
    `~DGR:DEMO.GRF,${bytes.length},${porLinha},:Z64:${z64}:1A2B\n` +
    "^XA\n^MMT,Y\n^PON\n^MNY\n^FO0,0\n^XGR:DEMO.GRF,1,1\n^FS\n^PQ1,0,0,N\n^XZ\n" +
    "^XA\n^IDR:DEMO.GRF\n^FS\n^XZ\n";
  return bloco + bloco;
}

test("motor antigo lê o formato da Shopee (~DG Z64, ^XG ,1,1, ^PQ1,0,0,N, ^ID ignorado)", async () => {
  const etiquetas = await lerZpl(zplFormatoShopee());
  assert.equal(etiquetas.length, 2); // o bloco ^ID não vira etiqueta
  for (const e of etiquetas) {
    assert.equal(e.length, 1);
    assert.deepEqual([e[0].x, e[0].y, e[0].img.porLinha * 8, e[0].img.altura], [0, 0, 816, 1218]);
    const m = montarPixels(e);
    assert.deepEqual([m.w, m.h, m.x0, m.y0, m.x1, m.y1], [816, 1218, 0, 36, 811, 1139]);
  }
});

test("motor antigo reproduz o corte lateral de 6 pontos (escala 1, dx = -6)", async () => {
  const [e] = await lerZpl(zplFormatoShopee());
  const d = desenharAntigo(e);
  assert.equal(d.escala, 1);
  assert.deepEqual([d.dw, d.dh, d.dx, d.dy], [812, 1104, -6, 48]);
  // y de destino = 500 - 36 + 48 = 512; só as colunas 6..805 da origem sobrevivem
  assert.equal(d.px[512 * 800 + 0], 1);
  assert.equal(d.px[512 * 800 + 799], 1);
  assert.equal(d.px.reduce((a, b) => a + b, 0), 2); // os dois cantos foram cortados
});

test("constantes de impressão do CSS original", () => {
  assert.deepEqual(pngTamanhoImpresso(), { larguraMm: 100, alturaMm: 149.8, pontosLargura: 800, pontosAltura: 1200 });
});
