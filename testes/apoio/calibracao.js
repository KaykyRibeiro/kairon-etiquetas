// Etiqueta de calibração 100 x 150 mm (puro, sem dependência).
//
// Tamanho em pontos = round(mm * dpi / 25,4):
//   203 dpi -> 800 x 1200 (a Zebra usa 8 pontos/mm exatos em "203 dpi"; por isso 203 é tratado como 8/mm)
//   300 dpi -> 1181 x 1772 (100 mm = 1181,1 -> 1181; 150 mm = 1771,65 -> 1772; 11,81 pontos/mm)
//
// Conteúdo (posições em mm a partir do canto superior esquerdo, convertidas para pontos):
//   moldura de 1 ponto na borda inteira;
//   horizontais: 3 grupos (1, 2 e 3 pontos), 5 linhas cada, espaço = espessura;
//   verticais:   3 grupos (1, 2 e 3 pontos), 5 linhas cada, espaço = espessura;
//   xadrez de 1 ponto e de 2 pontos;
//   texto "KAIRON 0123456789 CEP 00000-000" em fonte 5x7 própria, 1x e 2x;
//   Code 128 (subconjunto B) de "KAIRON123", módulo 2 (203 dpi) ou 3 (300 dpi), zona quieta de 10 módulos.
// Devolve { bitmap, regioes } — `regioes` tem as coordenadas (em pontos) de cada elemento.

import { criarBitmap, retangulo } from "./bitmap.js";

export const TEXTO_CALIBRACAO = "KAIRON 0123456789 CEP 00000-000";
export const CODIGO_CALIBRACAO = "KAIRON123";

// Pontos por mm. 203 dpi vira 8/mm (padrão Zebra); demais: dpi / 25,4.
export function pontosPorMm(dpi) {
  return dpi === 203 ? 8 : dpi / 25.4;
}

export function mmParaPontos(mm, dpi) {
  return Math.round(mm * pontosPorMm(dpi));
}

// ---------- Fonte 5x7 ----------
const FONTE = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "10001", "11001", "10101", "10011", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "10001", "01010", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
};
export const FONTE_5X7 = FONTE;

// Desenha texto; cada caractere ocupa 6 x 7 (5 + 1 de espaço) vezes a escala.
// Devolve { x, y, l, a } da caixa ocupada.
export function desenharTexto(bm, texto, x, y, escala = 1) {
  let cx = x;
  for (const ch of texto) {
    const g = FONTE[ch];
    if (!g) throw new Error("Caractere sem desenho na fonte 5x7: " + ch);
    for (let l = 0; l < 7; l++)
      for (let c = 0; c < 5; c++)
        if (g[l][c] === "1") retangulo(bm, cx + c * escala, y + l * escala, escala, escala);
    cx += 6 * escala;
  }
  return { x, y, l: texto.length * 6 * escala - escala, a: 7 * escala };
}

// ---------- Code 128 ----------
// Larguras barra/espaço/barra/espaço/barra/espaço (em módulos) dos valores 0..105; 106 = parada.
export const CODE128_PADROES = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
export const CODE128_INICIO_B = 104;
export const CODE128_PARADA = 106;

// Valores do Code 128 B (início, dados, verificador, parada) para um texto ASCII 32..127.
export function code128B(texto) {
  const dados = [];
  for (const ch of texto) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 127) throw new Error("Caractere fora do Code 128 B: " + ch);
    dados.push(c - 32);
  }
  let soma = CODE128_INICIO_B;
  dados.forEach((v, i) => { soma += v * (i + 1); });
  const verificador = soma % 103;
  return { valores: [CODE128_INICIO_B, ...dados, verificador, CODE128_PARADA], verificador };
}

// Sequência de larguras (em módulos), começando por barra.
export function code128Larguras(texto) {
  const larguras = [];
  for (const v of code128B(texto).valores) for (const d of CODE128_PADROES[v]) larguras.push(Number(d));
  return larguras;
}

// Desenha o código (sem zona quieta) em (x, y). Devolve a largura em pontos.
export function desenharCode128(bm, texto, x, y, modulo, altura) {
  let cx = x;
  code128Larguras(texto).forEach((w, i) => {
    if (i % 2 === 0) retangulo(bm, cx, y, w * modulo, altura);
    cx += w * modulo;
  });
  return cx - x;
}

// ---------- Etiqueta ----------
// op.largura / op.altura: troca o tamanho da etiqueta (padrão 100 x 150 mm na resolução dada).
// Os elementos internos continuam nas mesmas posições em mm; a moldura acompanha a borda.
export function etiquetaCalibracao(dpi = 203, op = {}) {
  const mm = v => mmParaPontos(v, dpi);
  const largura = op.largura ?? mm(100);
  const altura = op.altura ?? mm(150);
  const bm = criarBitmap(largura, altura);
  const regioes = { dpi, largura, altura };

  // Moldura de 1 ponto
  retangulo(bm, 0, 0, largura, 1);
  retangulo(bm, 0, altura - 1, largura, 1);
  retangulo(bm, 0, 0, 1, altura);
  retangulo(bm, largura - 1, 0, 1, altura);
  regioes.moldura = { x: 0, y: 0, l: largura, a: altura, espessura: 1 };

  const N = 5; // linhas por grupo

  // Linhas horizontais: x = 5 mm, y a partir de 5 mm, comprimento 40 mm, 3 mm entre grupos
  regioes.horizontais = [];
  let y = mm(5);
  for (const t of [1, 2, 3]) {
    const x = mm(5), l = mm(40);
    const linhas = [];
    for (let i = 0; i < N; i++) {
      retangulo(bm, x, y + i * 2 * t, l, t);
      linhas.push(y + i * 2 * t);
    }
    regioes.horizontais.push({ espessura: t, x, y, l, a: (2 * N - 1) * t, linhas });
    y += (2 * N - 1) * t + mm(3);
  }

  // Linhas verticais: x a partir de 55 mm, y = 5 mm, altura 25 mm, 3 mm entre grupos
  regioes.verticais = [];
  let x = mm(55);
  for (const t of [1, 2, 3]) {
    const yv = mm(5), a = mm(25);
    const colunas = [];
    for (let i = 0; i < N; i++) {
      retangulo(bm, x + i * 2 * t, yv, t, a);
      colunas.push(x + i * 2 * t);
    }
    regioes.verticais.push({ espessura: t, x, y: yv, l: (2 * N - 1) * t, a, colunas });
    x += (2 * N - 1) * t + mm(3);
  }

  // Xadrez de 1 e 2 pontos (20 x 20 mm); a casa do canto superior esquerdo é preta
  regioes.xadrez = [];
  for (const [t, xm] of [[1, 5], [2, 30]]) {
    const xx = mm(xm), yy = mm(35), lado = mm(20);
    for (let j = 0; j < lado; j++)
      for (let i = 0; i < lado; i++)
        if (((Math.floor(i / t) + Math.floor(j / t)) & 1) === 0) bm.px[(yy + j) * largura + xx + i] = 1;
    regioes.xadrez.push({ casa: t, x: xx, y: yy, l: lado, a: lado });
  }

  // Texto pequeno 1x e 2x
  regioes.texto = [
    { escala: 1, texto: TEXTO_CALIBRACAO, ...desenharTexto(bm, TEXTO_CALIBRACAO, mm(5), mm(60), 1) },
    { escala: 2, texto: TEXTO_CALIBRACAO, ...desenharTexto(bm, TEXTO_CALIBRACAO, mm(5), mm(64), 2) },
  ];

  // Code 128 com zona quieta de 10 módulos de cada lado
  const modulo = dpi >= 300 ? 3 : 2;
  const zona = 10 * modulo;
  const xq = mm(5), yb = mm(75), ab = mm(25);
  const lb = desenharCode128(bm, CODIGO_CALIBRACAO, xq + zona, yb, modulo, ab);
  regioes.code128 = {
    texto: CODIGO_CALIBRACAO,
    verificador: code128B(CODIGO_CALIBRACAO).verificador,
    modulo,
    zonaQuieta: zona,
    x: xq + zona, y: yb, l: lb, a: ab,                          // só as barras
    comZonaQuieta: { x: xq, y: yb, l: lb + 2 * zona, a: ab },   // barras + zonas quietas (brancas)
  };
  // Legenda abaixo do código (ajuda a achar na impressão)
  desenharTexto(bm, CODIGO_CALIBRACAO, xq + zona, yb + ab + mm(1), 2);

  // Confere que nada (além da moldura) passou da etiqueta
  for (const r of [...regioes.horizontais, ...regioes.verticais, ...regioes.xadrez, ...regioes.texto, regioes.code128.comZonaQuieta])
    if (r.x + r.l > largura - 1 || r.y + r.a > altura - 1)
      throw new Error("Elemento da calibração não cabe em " + largura + " x " + altura);

  return { bitmap: bm, regioes };
}
