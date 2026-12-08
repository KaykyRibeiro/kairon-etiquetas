// MODELO da etapa de impressão (puro, sem dependência). Só para diagnóstico.
//
// ATENÇÃO: isto é um MODELO, não o driver real. Não sabemos exatamente o que o
// Chrome/Skia e o driver da térmica fazem por dentro. O que sabemos é a geometria:
// o site antigo põe um PNG de 800 x 1200 pixels numa caixa CSS de 100 x 149,8 mm,
// e a impressora tem uma grade física de pontos (203 ou 300 dpi). Se o número de
// pixels da imagem não bate com o número de pontos da caixa na impressora, ALGUÉM
// (navegador, PDF intermediário ou driver) precisa reamostrar. Os modelos abaixo
// representam as três famílias mais comuns de reamostragem:
//
//   "vizinho"  : vizinho mais próximo (image-rendering: pixelated / drivers simples);
//   "bilinear" : interpolação bilinear (padrão do Skia ao desenhar imagem) + limiar 50 %
//                (o driver térmico binariza: ponto queima ou não);
//   "area"     : média por área (caixa) + limiar 50 % — aproximação de "suavizar e
//                binarizar" feita por drivers que reduzem com filtro de área.
//
// Observação provada em teste: em sinal 1-bit e UMA dimensão, bilinear + limiar 50 %
// dá exatamente o mesmo resultado do vizinho mais próximo (o valor interpolado só
// passa de 0,5 quando a amostra mais próxima é preta). As diferenças aparecem em 2D
// (cantos/diagonais) e com o filtro de área.

export const MM_POR_POLEGADA = 25.4;
export const MODELOS = ["vizinho", "bilinear", "area"];

// Pontos (fracionários) que `mm` milímetros ocupam numa impressora de `dpi` pontos por polegada.
export function pontosNoDispositivo(mm, dpi) {
  return (mm * dpi) / MM_POR_POLEGADA;
}

// Grade do dispositivo para uma caixa física (mm) a `dpi`: arredonda para pontos inteiros.
export function gradeDispositivo(larguraMm, alturaMm, dpi) {
  const exataL = pontosNoDispositivo(larguraMm, dpi), exataA = pontosNoDispositivo(alturaMm, dpi);
  return { dpi, larguraMm, alturaMm, exataL, exataA, largura: Math.round(exataL), altura: Math.round(exataA) };
}

// Índice de origem que cada pixel de destino "representa" (o pixel de origem que contém
// o centro do pixel de destino). Igual ao drawImage com vizinho mais próximo.
export function mapaVizinho(n, m) {
  const mapa = new Int32Array(m);
  for (let p = 0; p < m; p++) mapa[p] = Math.min(n - 1, Math.floor(((p + 0.5) * n) / m));
  return mapa;
}

// Pesos 1D de cada pixel de destino: lista de [índiceOrigem, peso] (soma 1).
function pesos1D(n, m, modelo) {
  const lista = new Array(m);
  const r = n / m;
  for (let p = 0; p < m; p++) {
    if (modelo === "vizinho") {
      lista[p] = [[Math.min(n - 1, Math.floor((p + 0.5) * r)), 1]];
    } else if (modelo === "bilinear") {
      let s = (p + 0.5) * r - 0.5;
      if (s < 0) s = 0;
      if (s > n - 1) s = n - 1;
      const i0 = Math.floor(s), f = s - i0;
      lista[p] = f === 0 || i0 + 1 > n - 1 ? [[i0, 1]] : [[i0, 1 - f], [i0 + 1, f]];
    } else if (modelo === "area") {
      const a = p * r, b = (p + 1) * r, w = [];
      for (let i = Math.floor(a); i < Math.ceil(b) && i < n; i++) {
        const cobre = Math.min(b, i + 1) - Math.max(a, i);
        if (cobre > 0) w.push([i, cobre / r]);
      }
      lista[p] = w;
    } else throw new Error("Modelo desconhecido: " + modelo);
  }
  return lista;
}

// Reamostra um sinal 1D (0/1 ou 0..1) para m amostras; devolve valores 0..1 (Float64Array).
export function reamostrar1D(sinal, m, modelo) {
  const w = pesos1D(sinal.length, m, modelo);
  const out = new Float64Array(m);
  for (let p = 0; p < m; p++) {
    let v = 0;
    for (const [i, k] of w[p]) v += sinal[i] * k;
    out[p] = v;
  }
  return out;
}

// Limiar: preto se valor >= limiar. Empate exato (0,5) vai para preto; a folga 1e-9
// só absorve erro de arredondamento do ponto flutuante.
export function binarizar(valores, limiar = 0.5) {
  const out = new Uint8Array(valores.length);
  for (let i = 0; i < valores.length; i++) out[i] = valores[i] >= limiar - 1e-9 ? 1 : 0;
  return out;
}

// Reamostra o bitmap 1-bit {largura, altura, px} para dw x dh com o modelo dado e
// binariza com `limiar`. Os três modelos são separáveis (linhas, depois colunas).
export function reamostrar(bm, dw, dh, modelo, limiar = 0.5) {
  const { largura: w, altura: h, px } = bm;
  const wx = pesos1D(w, dw, modelo), wy = pesos1D(h, dh, modelo);
  // 1) horizontal: h linhas x dw colunas
  const meio = new Float64Array(h * dw);
  for (let y = 0; y < h; y++) {
    const base = y * w, saida = y * dw;
    for (let p = 0; p < dw; p++) {
      let v = 0;
      for (const [i, k] of wx[p]) if (px[base + i]) v += k;
      meio[saida + p] = v;
    }
  }
  // 2) vertical + limiar
  const out = new Uint8Array(dw * dh);
  for (let q = 0; q < dh; q++) {
    const saida = q * dw;
    for (let p = 0; p < dw; p++) {
      let v = 0;
      for (const [j, k] of wy[q]) v += meio[j * dw + p] * k;
      out[saida + p] = v >= limiar - 1e-9 ? 1 : 0;
    }
  }
  return { largura: dw, altura: dh, px: out };
}

// Simula a impressão do site antigo: bitmap do canvas (800 x 1200) colocado numa
// caixa física de larguraMm x alturaMm e rasterizado na grade da impressora (dpi).
// Devolve o bitmap no dispositivo + os mapas destino -> canvas de cada eixo.
export function imprimirModelo(bm, { larguraMm, alturaMm, dpi, modelo }) {
  const g = gradeDispositivo(larguraMm, alturaMm, dpi);
  const saida = reamostrar(bm, g.largura, g.altura, modelo);
  return {
    ...g, modelo,
    fatorX: g.largura / bm.largura,
    fatorY: g.altura / bm.altura,
    bitmap: saida,
    mapaX: mapaVizinho(bm.largura, g.largura),
    mapaY: mapaVizinho(bm.altura, g.altura),
  };
}
