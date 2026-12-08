// Diagnóstico do motor ANTIGO (referencia/motor-antigo.js) e da etapa de impressão.
//
// Cada teste "DEFEITO: ..." PASSA quando o defeito existe: ele afirma, com números,
// o que o código antigo faz de errado. Os números também vão para t.diagnostic(...)
// e para testes/saida/diagnostico.json (pasta ignorada pelo git), para o relatório.
// Tudo é sintético (fixtures geradas); nenhuma amostra real é lida aqui.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { lerZpl, montarPixels, desenharAntigo, pngTamanhoImpresso, LARG, ALT } from "../referencia/motor-antigo.js";
import { etiquetaCalibracao } from "./apoio/calibracao.js";
import { caixaTinta, compararPixels, criarBitmap } from "./apoio/bitmap.js";
import { bitmapAmostra } from "./gerar-fixtures.js";
import {
  gradeDispositivo, imprimirModelo, reamostrar1D, binarizar, mapaVizinho, MODELOS,
} from "./apoio/impressao.js";
import {
  avaliarCalibracao, avaliarPerfil, mapaMotorAntigo, comporMapas, naoAmostrados,
  gradeDeLinhas, decodificarCode128, arred,
} from "./apoio/medir.js";
import { code128Larguras } from "./apoio/calibracao.js";

const fixture = nome => readFileSync(new URL("./fixtures/" + nome, import.meta.url), "utf8");
const RESUMO = {};

// Roda o motor antigo (lerZpl -> desenharAntigo) e devolve o canvas 800x1200 + mapas canvas -> etiqueta.
async function motorAntigo(nome, indice = 0) {
  const etiquetas = await lerZpl(fixture(nome));
  const e = etiquetas[indice];
  const m = montarPixels(e);
  const d = desenharAntigo(e);
  const bw = m.x1 - m.x0 + 1, bh = m.y1 - m.y0 + 1;
  return {
    etiquetas, m, d,
    canvas: { largura: LARG, altura: ALT, px: d.px },
    mapaX: mapaMotorAntigo(LARG, d.dx, d.dw, m.x0, bw),
    mapaY: mapaMotorAntigo(ALT, d.dy, d.dh, m.y0, bh),
  };
}

const geom = d => ({ escala: arred(d.escala, 6), dw: d.dw, dh: d.dh, dx: d.dx, dy: d.dy });

// Linhas de espessura t (espaço t) cobrindo um eixo de n pontos, levadas para m pontos.
function estatisticaGrade(n, m, modelo = "vizinho") {
  const out = {};
  for (const t of [1, 2, 3]) {
    const { sinal, inicios } = gradeDeLinhas(n, t);
    const r = avaliarPerfil(binarizar(reamostrar1D(sinal, m, modelo)), mapaVizinho(n, m), inicios, t);
    out[t] = { linhas: inicios.length, perdidas: r.perdidas, fundidas: r.fundidas, larguras: r.larguras };
  }
  return out;
}

// ======================================================================
// Hipótese 1 — redução por vizinho mais próximo dentro do motor antigo
// ======================================================================

test("DEFEITO: calibração 300 dpi (1181x1772) é reduzida por vizinho mais próximo e perde linhas de 1 ponto, xadrez e texto", async t => {
  const a = await motorAntigo("calibracao-300.zpl");
  const { regioes } = etiquetaCalibracao(300);
  const av = avaliarCalibracao(a.canvas, a.mapaX, a.mapaY, regioes);
  const r = { ...geom(a.d), ...av, gradeEixoX: estatisticaGrade(1181, 800), gradeEixoY: estatisticaGrade(1772, 1200) };
  RESUMO.h1_reducao_300dpi = r;
  t.diagnostic(JSON.stringify(r));

  // Escala não inteira 800/1181 (< 1): o motor reduz.
  assert.ok(a.d.escala < 0.678 && a.d.escala > 0.677);
  assert.deepEqual([a.d.dw, a.d.dh], [800, 1200]);
  // 381 de 1181 colunas e 572 de 1772 linhas da etiqueta nunca chegam ao canvas (32 %).
  assert.equal(av.colunasNaoAmostradas, 381);
  assert.equal(av.linhasNaoAmostradas, 572);
  // Linhas de 1 ponto: 5 horizontais viram 2 traços; 5 verticais viram 2 traços.
  assert.deepEqual([av.horizontais[1].perdidas, av.horizontais[1].fundidas, av.horizontais[1].corridasPretas], [1, 2, 2]);
  assert.deepEqual([av.verticais[1].perdidas, av.verticais[1].fundidas, av.verticais[1].corridasPretas], [2, 1, 2]);
  assert.equal(av.linhasPerdidas, 3);
  assert.equal(av.linhasFundidas, 3);
  // Linhas de 2 e 3 pontos sobrevivem, mas com espessura variável.
  for (const k of [2, 3]) assert.equal(av.horizontais[k].perdidas + av.verticais[k].perdidas, 0);
  // Xadrez de 1 ponto destruído (> 99 % dos pixels em corridas erradas); o de 2 pontos fica regular (vira 1 ponto).
  assert.ok(av.xadrez[1].percentual > 99);
  // Todas as 28 letras do texto 1x perdem coluna ou linha de traço.
  assert.deepEqual([av.texto1x.letras, av.texto1x.comTracoNaoAmostrado], [28, 28]);
  // O Code 128 (módulo 3 -> ~2 pontos) ainda decodifica, mas com larguras irregulares.
  assert.equal(av.code128.leiturasCertas, 5);
  assert.ok(av.code128.desvioMaxModulo > 0.4);
  // Em qualquer posição: das 591 linhas de 1 ponto num eixo de 1181, 189 somem e 192 espaços se fecham.
  assert.ok(r.gradeEixoX[1].perdidas > 0 && r.gradeEixoX[1].fundidas > 0);
});

test("DEFEITO: calibração 203 dpi um pouco maior (832x1210) aciona a redução: colunas/linhas descartadas, xadrez e letras danificados", async t => {
  const a = await motorAntigo("calibracao-203-832x1210.zpl");
  const { regioes } = etiquetaCalibracao(203, { largura: 832, altura: 1210 });
  const av = avaliarCalibracao(a.canvas, a.mapaX, a.mapaY, regioes);
  const r = {
    ...geom(a.d), ...av,
    colunasDescartadas: naoAmostrados(a.mapaX, 0, 832).slice(0, 8),
    gradeEixoX: estatisticaGrade(832, 800), gradeEixoY: estatisticaGrade(1210, 1163),
  };
  RESUMO.h1_reducao_832x1210 = r;
  t.diagnostic(JSON.stringify(r));

  // 832 > 800 + 16: reduz por 800/832 = 0,9615 (passa só 4 % do tamanho).
  assert.equal(a.d.escala, 800 / 832);
  assert.deepEqual([a.d.dw, a.d.dh, a.d.dx, a.d.dy], [800, 1163, 0, 18]);
  // Uma coluna a cada 26 (32 no total) e uma linha a cada ~26 (47) desaparecem.
  assert.equal(av.colunasNaoAmostradas, 32);
  assert.equal(av.linhasNaoAmostradas, 47);
  assert.deepEqual(r.colunasDescartadas, [12, 38, 64, 90, 116, 142, 168, 194]);
  // Xadrez de 1 ponto: 15 % dos pixels em corridas erradas (costuras a cada 26 pontos).
  assert.equal(av.xadrez[1].percentual, 14.98);
  // 5 das 28 letras do texto 1x perdem um traço (O, 1, 5, 0, 0).
  assert.deepEqual([av.texto1x.comTracoNaoAmostrado, av.texto1x.quais], [5, "O1500"]);
  // Nesta calibração as 30 linhas de teste escaparam por sorte de posição; em qualquer
  // posição, das linhas de 1 ponto ao longo da largura, estas somem/fundem:
  assert.equal(av.linhasPerdidas + av.linhasFundidas, 0);
  assert.ok(r.gradeEixoX[1].perdidas + r.gradeEixoX[1].fundidas > 0);
  // Code 128 (módulo 2) ainda lê, mas no limite da tolerância (desvio ~0,48 de 0,5 módulo).
  assert.equal(av.code128.leiturasCertas, 5);
  assert.ok(av.code128.desvioMaxModulo > 0.45);
});

test("DEFEITO: formato-shopee (816x1218, tinta 812x1104) NÃO reduz (escala 1), mas corta as colunas 0–5 e 806–811", async t => {
  const a = await motorAntigo("formato-shopee.zpl");
  // A calibração foi colada em (0, 36): mapa vertical em coordenadas da calibração.
  const mapaYCal = a.mapaY.map(v => (v < 0 ? -1 : v - 36));
  const { regioes } = etiquetaCalibracao(203, { largura: 812, altura: 1104 });
  const av = avaliarCalibracao(a.canvas, a.mapaX, mapaYCal, regioes);
  const cortadas = naoAmostrados(a.mapaX, 0, 812);
  const tintaOrigem = a.m.px.reduce((s, v) => s + v, 0);
  const tintaCanvas = a.d.px.reduce((s, v) => s + v, 0);
  let tintaNasCortadas = 0;
  for (const x of cortadas) for (let y = 0; y < a.m.h; y++) tintaNasCortadas += a.m.px[y * a.m.w + x];
  const r = {
    ...geom(a.d), etiquetas: a.etiquetas.length,
    colunasCortadas: [cortadas.slice(0, 6), cortadas.slice(6)],
    pixelsPretosOrigem: tintaOrigem, pixelsPretosCanvas: tintaCanvas, pixelsPretosPerdidos: tintaOrigem - tintaCanvas,
    linhasPerdidas: av.linhasPerdidas, linhasFundidas: av.linhasFundidas,
    xadrez1: av.xadrez[1].percentual, texto1xDiferentes: av.texto1x.diferentes, code128Leituras: av.code128.leiturasCertas,
  };
  RESUMO.h1_formato_shopee = r;
  t.diagnostic(JSON.stringify(r));

  assert.equal(a.d.escala, 1);
  assert.deepEqual([a.d.dw, a.d.dh, a.d.dx, a.d.dy], [812, 1104, -6, 48]);
  assert.deepEqual(r.colunasCortadas, [[0, 1, 2, 3, 4, 5], [806, 807, 808, 809, 810, 811]]);
  // Tudo que some é exatamente a tinta dessas 12 colunas (aqui: as duas laterais da moldura).
  assert.equal(r.pixelsPretosPerdidos, tintaNasCortadas);
  assert.ok(r.pixelsPretosPerdidos > 0);
  // O resto chega 1:1: nenhuma linha, xadrez, letra ou código danificado.
  assert.deepEqual([av.linhasPerdidas, av.linhasFundidas, av.xadrez[1].errados, av.texto1x.diferentes, av.code128.leiturasCertas], [0, 0, 0, 0, 5]);
  // Canvas pixel a pixel = recorte x 6..805, y 36..1139 da imagem, deslocado para y + 12.
  let dif = 0;
  for (let y = 0; y < ALT; y++)
    for (let x = 0; x < LARG; x++) {
      const sy = y - 48 + 36, sx = x + 6;
      const esperado = sy >= 36 && sy <= 1139 ? a.m.px[sy * a.m.w + sx] : 0;
      if (esperado !== a.d.px[y * LARG + x]) dif++;
    }
  assert.equal(dif, 0);
});

test("decodificador Code 128 lê a calibração 1:1 e recusa barra apagada (sanidade da medida)", () => {
  const larg = code128Larguras("KAIRON123");
  const v = [];
  for (let i = 0; i < 10; i++) v.push(0);
  larg.forEach((w, i) => { for (let k = 0; k < w * 2; k++) v.push(i % 2 === 0 ? 1 : 0); });
  for (let i = 0; i < 10; i++) v.push(0);
  assert.deepEqual(decodificarCode128(Uint8Array.from(v)), { ok: true, texto: "KAIRON123", desvioMax: 0 });
  const ruim = Uint8Array.from(v);
  ruim.fill(0, 10 + 2 * 11, 10 + 2 * 11 + 2); // apaga a primeira barra do 1º caractere
  assert.equal(decodificarCode128(ruim).ok, false);
});

// ======================================================================
// Hipótese 2 — altura 149,8 mm: escalas diferentes nos dois eixos
// ======================================================================

test("DEFEITO: CSS antigo (100 x 149,8 mm) dá px/mm diferentes nos eixos e exige reamostragem não inteira na impressora", t => {
  const css = pngTamanhoImpresso();
  const pxmmX = css.pontosLargura / css.larguraMm, pxmmY = css.pontosAltura / css.alturaMm;
  const grade = (l, a, dpi) => {
    const g = gradeDispositivo(l, a, dpi);
    return {
      exata: [arred(g.exataL, 2), arred(g.exataA, 2)], pontos: [g.largura, g.altura],
      fatorX: arred(g.largura / css.pontosLargura, 5), fatorY: arred(g.altura / css.pontosAltura, 5),
      fatorExatoX: arred(g.exataL / css.pontosLargura, 5), fatorExatoY: arred(g.exataA / css.pontosAltura, 5),
    };
  };
  // "8 pontos/mm": muitas térmicas "203 dpi" são na verdade 8 pontos/mm (203,2 dpi).
  const r = {
    pxPorMmX: arred(pxmmX, 4), pxPorMmY: arred(pxmmY, 4),
    distorcaoPercentual: arred((pxmmY / pxmmX - 1) * 100, 4),
    dpi203_css1498: grade(100, 149.8, 203),
    dpi203_2_oitoPorMm_css1498: grade(100, 149.8, 203.2),
    dpi300_css1498: grade(100, 149.8, 300),
    dpi203_css150: grade(100, 150, 203),
    dpi203_2_oitoPorMm_css150: grade(100, 150, 203.2),
  };
  RESUMO.h2_altura_1498 = r;
  t.diagnostic(JSON.stringify(r));

  assert.equal(pxmmX, 8);
  assert.equal(arred(pxmmY, 4), 8.0107);
  assert.notEqual(pxmmX, pxmmY); // eixos com escalas diferentes
  assert.equal(r.distorcaoPercentual, 0.1335);
  // 203 dpi: 799,21 x 1197,22 pontos -> 799 x 1197 (some 1 coluna e 3 linhas).
  assert.deepEqual(r.dpi203_css1498.pontos, [799, 1197]);
  assert.deepEqual(r.dpi203_css1498.exata, [799.21, 1197.22]);
  // 8 pontos/mm: largura fica 1:1 (800), mas altura 1198,4 -> 1198 (somem 2 linhas).
  assert.deepEqual(r.dpi203_2_oitoPorMm_css1498.pontos, [800, 1198]);
  // 300 dpi: 1181 x 1769 -> fatores 1,47625 e 1,47417 (não inteiros, e diferentes).
  assert.deepEqual(r.dpi300_css1498.pontos, [1181, 1769]);
  assert.notEqual(r.dpi300_css1498.fatorX, r.dpi300_css1498.fatorY);
  // Só 150 mm em impressora de 8 pontos/mm dá 1:1 nos dois eixos.
  assert.deepEqual(r.dpi203_2_oitoPorMm_css150.pontos, [800, 1200]);
  for (const k of ["dpi203_css1498", "dpi203_2_oitoPorMm_css1498", "dpi300_css1498"])
    assert.ok(r[k].fatorX !== 1 || r[k].fatorY !== 1, k);
});

// ======================================================================
// Hipótese 3 — pipeline de impressão (MODELO, não o driver real)
// ======================================================================
// O bitmap 800x1200 do canvas é levado para a grade da impressora no tamanho físico
// do CSS antigo (100 x 149,8 mm). Não sabemos o algoritmo real do Chrome/driver; por
// isso medimos três modelos (ver testes/apoio/impressao.js). O controle é o caminho
// ideal: bitmap enviado 1:1, sem reamostragem.

test("controle: calibração 203 dpi 1:1 (sem reamostragem) não perde nada", async t => {
  const a = await motorAntigo("calibracao-203.zpl");
  const { bitmap, regioes } = etiquetaCalibracao(203);
  const av = avaliarCalibracao(a.canvas, a.mapaX, a.mapaY, regioes);
  RESUMO.h3_controle_ideal = { ...geom(a.d), ...av };
  t.diagnostic(JSON.stringify(RESUMO.h3_controle_ideal));
  assert.deepEqual(geom(a.d), { escala: 1, dw: 800, dh: 1200, dx: 0, dy: 0 });
  assert.equal(compararPixels(a.canvas, bitmap).diferentes, 0);
  assert.deepEqual(
    [av.linhasPerdidas, av.linhasFundidas, av.xadrez[1].errados, av.xadrez[2].errados, av.texto1x.diferentes, av.code128.leiturasCertas, av.code128.desvioMaxModulo],
    [0, 0, 0, 0, 0, 5, 0],
  );
  // e o "pipeline" com grade 800x1200 (8 pontos/mm, 150 mm) é identidade nos três modelos
  for (const modelo of MODELOS) {
    const ideal = imprimirModelo(a.canvas, { larguraMm: 100, alturaMm: 150, dpi: 203.2, modelo });
    assert.equal(compararPixels(ideal.bitmap, bitmap).diferentes, 0, modelo);
  }
});

test("DEFEITO: impressão 100 x 149,8 mm numa térmica de 203 dpi reamostra 800x1200 -> 799x1197 e funde linhas de 1 ponto", async t => {
  const a = await motorAntigo("calibracao-203.zpl");
  const { bitmap, regioes } = etiquetaCalibracao(203);
  const r = {};
  for (const modelo of MODELOS) {
    const p = imprimirModelo(a.canvas, { larguraMm: 100, alturaMm: 149.8, dpi: 203, modelo });
    const mx = comporMapas(p.mapaX, a.mapaX), my = comporMapas(p.mapaY, a.mapaY);
    const av = avaliarCalibracao(p.bitmap, mx, my, regioes);
    r[modelo] = {
      grade: [p.largura, p.altura], fatorX: arred(p.fatorX, 5), fatorY: arred(p.fatorY, 5),
      colunasDescartadas: naoAmostrados(mx, 0, 800), linhasDescartadas: naoAmostrados(my, 0, 1200),
      ...av,
      gradeEixoX: estatisticaGrade(800, 799, modelo), gradeEixoY: estatisticaGrade(1200, 1197, modelo),
    };
  }
  RESUMO.h3_impressao_203dpi = r;
  t.diagnostic(JSON.stringify(r));

  for (const modelo of MODELOS) {
    const x = r[modelo];
    assert.deepEqual(x.grade, [799, 1197]);
    // Sempre some 1 coluna (x = 399) e 3 linhas (y = 199, 599, 999) do bitmap.
    assert.deepEqual(x.colunasDescartadas, [399], modelo);
    assert.deepEqual(x.linhasDescartadas, [199, 599, 999], modelo);
    // Em linhas de 1 ponto espalhadas por todo o eixo: 1 fusão na largura, 3 na altura.
    assert.deepEqual([x.gradeEixoX[1].perdidas, x.gradeEixoX[1].fundidas], [0, 1], modelo);
    assert.deepEqual([x.gradeEixoY[1].perdidas, x.gradeEixoY[1].fundidas], [0, 3], modelo);
    // Os elementos desta calibração não caem nessas posições: texto e código passam.
    assert.deepEqual([x.linhasPerdidas, x.linhasFundidas, x.texto1x.diferentes, x.code128.leiturasCertas], [0, 0, 0, 5], modelo);
  }
  // Bilinear e área (2D) borram cantos: o xadrez de 2 pontos ganha ~0,8 % de pixels errados.
  assert.equal(r.vizinho.xadrez[2].errados, 0);
  assert.equal(r.bilinear.xadrez[2].percentual, 0.77);
  assert.equal(r.area.xadrez[2].percentual, 0.79);
  // Em 1D, bilinear + limiar 50 % é idêntico ao vizinho mais próximo (prova abaixo).
  assert.deepEqual(r.bilinear.gradeEixoX, r.vizinho.gradeEixoX);
});

test("bilinear + limiar 50 % em 1D é exatamente o vizinho mais próximo (exceto empates)", () => {
  // Sinal pseudoaleatório determinístico de 1200 pontos
  const s = new Uint8Array(1200);
  let semente = 12345;
  for (let i = 0; i < s.length; i++) { semente = (Math.imul(semente, 1103515245) + 12345) >>> 0; s[i] = (semente >>> 16) & 1; }
  const n = s.length;
  for (const m of [1197, 1198, 1163, 1769]) {
    const viz = binarizar(reamostrar1D(s, m, "vizinho"));
    const bil = binarizar(reamostrar1D(s, m, "bilinear"));
    let dif = 0, foraDeEmpate = 0;
    for (let p = 0; p < m; p++) {
      if (viz[p] === bil[p]) continue;
      dif++;
      // empate exato: a posição de origem cai bem no meio de duas amostras (f = 0,5)
      const f = ((p + 0.5) * n) / m - 0.5;
      if (Math.abs(f - Math.floor(f) - 0.5) > 1e-9) foraDeEmpate++;
    }
    assert.equal(foraDeEmpate, 0, m + ": " + dif + " diferenças");
  }
});

test("DEFEITO: impressão numa térmica de 300 dpi amplia 800x1200 -> 1181x1769 com fator não inteiro: espessuras irregulares", async t => {
  const a = await motorAntigo("calibracao-203.zpl");
  const { regioes } = etiquetaCalibracao(203);
  const r = {};
  for (const modelo of MODELOS) {
    const p = imprimirModelo(a.canvas, { larguraMm: 100, alturaMm: 149.8, dpi: 300, modelo });
    const av = avaliarCalibracao(p.bitmap, comporMapas(p.mapaX, a.mapaX), comporMapas(p.mapaY, a.mapaY), regioes);
    r[modelo] = {
      grade: [p.largura, p.altura], fatorX: arred(p.fatorX, 5), fatorY: arred(p.fatorY, 5),
      linhasPerdidas: av.linhasPerdidas, linhasFundidas: av.linhasFundidas,
      largurasLinhas: Object.fromEntries([1, 2, 3].map(k => [k, { h: av.horizontais[k].larguras, v: av.verticais[k].larguras }])),
      xadrez: { 1: av.xadrez[1].percentual, 2: av.xadrez[2].percentual },
      code128: av.code128,
      gradeEixoX: estatisticaGrade(800, 1181, modelo),
    };
  }
  RESUMO.h3_impressao_300dpi = r;
  t.diagnostic(JSON.stringify(r));
  for (const modelo of MODELOS) {
    const x = r[modelo];
    assert.deepEqual(x.grade, [1181, 1769]);
    assert.deepEqual([x.linhasPerdidas, x.linhasFundidas], [0, 0], modelo); // ampliação não apaga
    // Mas uma linha de 1 ponto vira 1 ou 2 pontos e uma de 3 vira 4 ou 5, conforme a posição.
    assert.deepEqual(x.gradeEixoX[1].larguras, [1, 2], modelo);
    assert.deepEqual(x.gradeEixoX[3].larguras, [4, 5], modelo);
    // Barras do Code 128: módulo de 2 pontos vira 2 ou 3 -> desvio de ~0,31 módulo (lê, com folga menor).
    assert.equal(x.code128.leiturasCertas, 5);
    assert.equal(x.code128.desvioMaxModulo, 0.313);
  }
});

test("sensibilidade: redução extra no diálogo de impressão (margens / 'ajustar à página') multiplica as perdas", t => {
  // Linhas de 1 ponto ao longo da largura (800) com fator f aplicado sobre os 799 pontos.
  const r = {};
  for (const f of [1, 0.99, 0.97, 0.95, 0.9]) {
    const m = Math.round(799 * f);
    r[f] = Object.fromEntries(MODELOS.map(modelo => [modelo, estatisticaGrade(800, m, modelo)[1]]));
  }
  RESUMO.h3_sensibilidade_escala_dialogo = r;
  t.diagnostic(JSON.stringify(r));
  assert.equal(r[1].vizinho.fundidas, 1);
  assert.ok(r[0.95].vizinho.perdidas + r[0.95].vizinho.fundidas > 20);
  assert.ok(r[0.9].area.perdidas + r[0.9].area.fundidas > 20);
});

// ======================================================================
// Hipótese 4 — comandos ZPL ignorados pelo motor antigo
// ======================================================================
// A amostra tem tinta em 336 x 80. O motor antigo NÃO respeita posição: ele recorta a
// tinta e CENTRALIZA no canvas 800x1200, então toda amostra cai em (232, 560).

const AMOSTRA_TINTA = { l: 336, a: 80 };
const caixa = (x, y) => ({ x0: x, y0: y, x1: x + AMOSTRA_TINTA.l - 1, y1: y + AMOSTRA_TINTA.a - 1 });

function recorte(bm, c) {
  const out = criarBitmap(c.x1 - c.x0 + 1, c.y1 - c.y0 + 1);
  for (let y = 0; y < out.altura; y++)
    for (let x = 0; x < out.largura; x++) out.px[y * out.largura + x] = bm.px[(c.y0 + y) * bm.largura + c.x0 + x];
  return out;
}
function girar180(bm) {
  const out = criarBitmap(bm.largura, bm.altura);
  for (let i = 0; i < bm.px.length; i++) out.px[bm.px.length - 1 - i] = bm.px[i];
  return out;
}

test("DEFEITO: motor antigo ignora ^FO/^FT/^LS/^LT/^POI/^PW^LL e centraliza tudo em (232, 560)", async t => {
  const amostra = recorte(bitmapAmostra(), caixa(0, 0));
  // Esperado pela especificação ZPL (etiqueta 800x1200 quando não há ^PW/^LL):
  const casos = {
    "hex-comprimido.zpl": { esperado: caixa(50, 50), nota: "^FO50,50" },
    "lh-fo.zpl": { esperado: caixa(50, 50), nota: "^LH30,40 + ^FO20,10" },
    // ^FT: para ^GF a origem é o canto inferior esquerdo; ^FT50,130 -> topo em y = 50.
    "ft.zpl": { esperado: caixa(50, 50), nota: "^FT50,130 (canto inferior esquerdo)" },
    // ^POI: gira a etiqueta inteira 180° -> (800-1-385, 1200-1-129) = (414, 1070), de cabeça para baixo.
    "po-invertida.zpl": { esperado: caixa(414, 1070), nota: "^POI gira 180°", girada: true },
    // ^LS20: desloca 20 pontos para a ESQUERDA. ^LT15: pelo manual Zebra, valor POSITIVO
    // afasta do topo (desce 15). Esperado (30, 65). (O LEIA-ME das fixtures diz "para cima".)
    "ls-lt.zpl": { esperado: caixa(30, 65), nota: "^LS20 ^LT15" },
    // ^PW1181^LL1772: etiqueta de 300 dpi; a amostra fica perto do canto inferior direito.
    "pw-ll-300dpi.zpl": { esperado: caixa(840, 1660), nota: "^FO840,1660 numa etiqueta 1181x1772", tamanhoEsperadoMm: [arred(336 / 11.811, 1), arred(80 / 11.811, 1)] },
    // ^FW vale para texto/código de barras, não para ^GF: sem giro, em (50, 50).
    "fw-rotacao.zpl": { esperado: caixa(50, 50), nota: "^FWR (não se aplica a ^GF)" },
  };
  const r = {};
  for (const [nome, c] of Object.entries(casos)) {
    const a = await motorAntigo(nome);
    const obtido = caixaTinta(a.canvas);
    const conteudo = recorte(a.canvas, obtido);
    r[nome] = {
      nota: c.nota, esperado: c.esperado, obtido, escala: a.d.escala,
      orientacao: compararPixels(conteudo, amostra).iguais ? "normal" : compararPixels(conteudo, girar180(amostra)).iguais ? "180°" : "outra",
      orientacaoEsperada: c.girada ? "180°" : "normal",
      posicaoLidaPeloMotor: a.etiquetas[0].map(p => [p.x, p.y])[0],
      ...(c.tamanhoEsperadoMm ? { tamanhoImpressoMm: [336 / 8, 80 / 8], tamanhoEsperadoMm: c.tamanhoEsperadoMm } : {}),
    };
    assert.deepEqual(obtido, caixa(232, 560), nome);           // sempre centralizado
    assert.equal(r[nome].orientacao, "normal", nome);            // nunca gira
    assert.notDeepEqual(obtido, c.esperado, nome);               // posição errada em todos os casos
  }
  // ^FT é ignorado na leitura (posição 0,0); ^LS/^LT/^POI também (posição lida = ^FO).
  assert.deepEqual(r["ft.zpl"].posicaoLidaPeloMotor, [0, 0]);
  assert.deepEqual(r["ls-lt.zpl"].posicaoLidaPeloMotor, [50, 50]);
  assert.equal(r["po-invertida.zpl"].orientacaoEsperada, "180°");
  // ^PW/^LL de 300 dpi: imprime a amostra a 8 pontos/mm (42 x 10 mm em vez de 28,4 x 6,8 mm).
  assert.deepEqual(r["pw-ll-300dpi.zpl"].tamanhoImpressoMm, [42, 10]);
  RESUMO.h4_comandos_ignorados = r;
  t.diagnostic(JSON.stringify(r));
});

test("DEFEITO: corrompido-crc é aceito sem conferir CRC; corrompido-z64 falha com mensagem VAZIA", async t => {
  const [e] = await lerZpl(fixture("corrompido-crc.zpl"));
  const d = desenharAntigo(e);
  const aceito = compararPixels(recorte({ largura: LARG, altura: ALT, px: d.px }, caixa(232, 560)), recorte(bitmapAmostra(), caixa(0, 0)));
  let erro = null;
  try { await lerZpl(fixture("corrompido-z64.zpl")); } catch (x) { erro = x; }
  const r = {
    crcErrado: { aceito: true, pixelsDiferentesDaAmostra: aceito.diferentes },
    z64Truncado: { tipo: erro?.name ?? null, mensagem: erro?.message ?? null, codigo: erro?.code ?? null },
  };
  RESUMO.h4_corrompidos = r;
  t.diagnostic(JSON.stringify(r));
  assert.equal(aceito.diferentes, 0);           // CRC errado passa direto
  assert.ok(erro instanceof TypeError);
  assert.equal(erro.message, "");               // o usuário veria uma mensagem em branco
});

// ======================================================================
// Hipótese 5 — DPI: etiqueta de 300 dpi no motor antigo
// ======================================================================

test("DEFEITO: calibração 300 dpi sai com 100 x 149,8 mm só porque foi reduzida por 0,6772 (perde 32 % das colunas/linhas)", async t => {
  const a = await motorAntigo("calibracao-300.zpl");
  const css = pngTamanhoImpresso();
  const mmPorPxX = css.larguraMm / css.pontosLargura, mmPorPxY = css.alturaMm / css.pontosAltura;
  const r = {
    origemPontos: [1181, 1772], origemMm: [arred(1181 / (300 / 25.4), 2), arred(1772 / (300 / 25.4), 2)],
    fatorAplicado: arred(a.d.escala, 6), canvas: [a.d.dw, a.d.dh],
    impressoMm: [arred(a.d.dw * mmPorPxX, 2), arred(a.d.dh * mmPorPxY, 2)],
    esperadoMm: [100, 150],
    diferencaMm: [arred(a.d.dw * mmPorPxX - 100, 2), arred(a.d.dh * mmPorPxY - 150, 2)],
    linha1PontoMm: { origem: arred(25.4 / 300, 4), noCanvas: 0.125 },
    // linha de 1 ponto (0,085 mm) na origem: ou some, ou vira 1 ponto de 0,125 mm (+48 %)
    fracaoColunasDescartadas: arred(naoAmostrados(a.mapaX, 0, 1181).length / 1181, 4),
    fracaoLinhasDescartadas: arred(naoAmostrados(a.mapaY, 0, 1772).length / 1772, 4),
    // se o motor não reduzisse (tratasse 300 dpi como 8 pontos/mm), sairia 147,6 x 221,5 mm
    semReducaoMm: [arred(1181 / 8, 1), arred(1772 / 8, 1)],
  };
  RESUMO.h5_dpi_300 = r;
  t.diagnostic(JSON.stringify(r));
  assert.equal(r.fatorAplicado, 0.677201); // = 1200/1772 (a altura limita)
  assert.equal(a.d.escala, 1200 / 1772);
  assert.deepEqual(r.impressoMm, [100, 149.8]);
  assert.deepEqual(r.diferencaMm, [0, -0.2]);
  assert.equal(r.fracaoColunasDescartadas, 0.3226);
  assert.equal(r.fracaoLinhasDescartadas, 0.3228);
  // O motor nunca lê ^PW/^LL nem o dpi: o tamanho certo é coincidência do "reduzir para caber".
  assert.ok(!/\^PW|\^LL/.test(readFileSync(new URL("../referencia/motor-antigo.js", import.meta.url), "utf8").replace(/\/\/.*$/gm, "")));
});

// ======================================================================
// Resumo JSON determinístico (testes/saida/diagnostico.json)
// ======================================================================

function ordenar(v) {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v instanceof Int32Array || v instanceof Uint8Array) return Array.from(v);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])]));
  return v;
}

after(() => {
  const pasta = fileURLToPath(new URL("./saida/", import.meta.url));
  mkdirSync(pasta, { recursive: true });
  // Indenta só os 3 primeiros níveis; abaixo disso, cada valor fica numa linha (mais fácil de ler).
  const fmt = (v, nivel) => {
    if (nivel >= 3 || v === null || typeof v !== "object" || Array.isArray(v)) return JSON.stringify(v);
    const pad = "  ".repeat(nivel + 1);
    return "{\n" + Object.entries(v).map(([k, x]) => pad + JSON.stringify(k) + ": " + fmt(x, nivel + 1)).join(",\n") + "\n" + "  ".repeat(nivel) + "}";
  };
  const json = fmt({ gerado: "testes/diagnostico.test.js", ...ordenar(RESUMO) }, 0) + "\n";
  writeFileSync(pasta + "diagnostico.json", json, "utf8");
});
