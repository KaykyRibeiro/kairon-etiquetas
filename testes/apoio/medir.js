// Medidas sobre um bitmap de saída comparado com a calibração de origem (puro, sem dependência).
//
// Ideia central: cada eixo tem um "mapa" destino -> origem (Int32Array; -1 = pixel de
// destino que não vem de lugar nenhum, ex.: borda branca). Com o mapa sabemos de que
// linha/coluna da calibração cada pixel de saída veio, e assim contamos, por elemento,
// se ele sobreviveu (algum pixel preto veio dele) e se o espaço entre dois elementos
// sobreviveu (algum pixel branco veio dele). Espaço perdido = duas linhas fundidas.

import { CODE128_PADROES, CODE128_INICIO_B, CODE128_PARADA, FONTE_5X7 } from "./calibracao.js";

// Compõe mapas: destino -> intermediário -> origem.
export function comporMapas(externo, interno) {
  const out = new Int32Array(externo.length);
  for (let p = 0; p < externo.length; p++) out[p] = externo[p] < 0 ? -1 : interno[externo[p]];
  return out;
}

export function mapaIdentidade(n) {
  const m = new Int32Array(n);
  for (let i = 0; i < n; i++) m[i] = i;
  return m;
}

// Mapa do motor antigo (mesma conta de desenharAntigo): pixel do canvas -> pixel da etiqueta.
export function mapaMotorAntigo(tamanhoCanvas, desloc, tamanhoDestino, inicioOrigem, tamanhoOrigem) {
  const m = new Int32Array(tamanhoCanvas).fill(-1);
  for (let P = 0; P < tamanhoCanvas; P++) {
    const i = P - desloc;
    if (i < 0 || i >= tamanhoDestino) continue;
    m[P] = inicioOrigem + Math.min(tamanhoOrigem - 1, Math.floor(((i + 0.5) * tamanhoOrigem) / tamanhoDestino));
  }
  return m;
}

// Quantos índices de origem em [ini, fim) não aparecem em nenhum pixel de destino.
export function naoAmostrados(mapa, ini, fim) {
  const visto = new Uint8Array(fim - ini);
  for (const v of mapa) if (v >= ini && v < fim) visto[v - ini] = 1;
  const faltam = [];
  for (let i = 0; i < visto.length; i++) if (!visto[i]) faltam.push(ini + i);
  return faltam;
}

// Corridas de 1 num vetor: [[ini, fim)].
export function corridas(v, valor = 1) {
  const out = [];
  let ini = -1;
  for (let i = 0; i <= v.length; i++) {
    const igual = i < v.length && v[i] === valor;
    if (igual && ini < 0) ini = i;
    if (!igual && ini >= 0) { out.push([ini, i]); ini = -1; }
  }
  return out;
}

// Primeiro pixel de destino cujo mapa cai em `alvo` (ou no primeiro valor >= alvo).
export function destinoDe(mapa, alvo) {
  for (let p = 0; p < mapa.length; p++) if (mapa[p] >= alvo) return p;
  return -1;
}

function coluna(bm, x) {
  const v = new Uint8Array(bm.altura);
  for (let y = 0; y < bm.altura; y++) v[y] = bm.px[y * bm.largura + x];
  return v;
}
function linha(bm, y) {
  return bm.px.subarray(y * bm.largura, (y + 1) * bm.largura);
}

// Avalia um grupo de linhas paralelas num perfil 1D.
// inicios: posição de origem de cada linha; t: espessura (espaço entre linhas = t).
export function avaliarPerfil(perfil, mapa, inicios, t) {
  const n = inicios.length;
  const presente = new Array(n).fill(false);
  const espaco = new Array(n - 1).fill(false);
  const ini = inicios[0], fim = inicios[n - 1] + t;
  let pMin = Infinity, pMax = -1;
  for (let p = 0; p < perfil.length; p++) {
    const s = mapa[p];
    if (s < ini || s >= fim) continue;
    if (p < pMin) pMin = p; if (p > pMax) pMax = p;
    const k = Math.floor((s - ini) / t); // par = linha, ímpar = espaço
    if (k % 2 === 0) { if (perfil[p]) presente[k / 2] = true; }
    else if (!perfil[p]) espaco[(k - 1) / 2] = true;
  }
  const janela = pMax < 0 ? [] : perfil.slice(pMin, pMax + 1);
  const larguras = corridas(janela).map(([a, b]) => b - a);
  return {
    perdidas: presente.filter(x => !x).length,
    fundidas: espaco.filter(x => !x).length,
    corridasPretas: larguras.length,
    larguras: [...new Set(larguras)].sort((a, b) => a - b),
  };
}

// Grupo de linhas horizontais (perfil = coluna no meio do grupo) ou verticais (perfil = linha).
export function avaliarGrupo(bm, mapaX, mapaY, grupo, orientacao) {
  if (orientacao === "horizontal") {
    const p = destinoDe(mapaX, grupo.x + Math.floor(grupo.l / 2));
    return avaliarPerfil(coluna(bm, p), mapaY, grupo.linhas, grupo.espessura);
  }
  const q = destinoDe(mapaY, grupo.y + Math.floor(grupo.a / 2));
  return avaliarPerfil(linha(bm, q), mapaX, grupo.colunas, grupo.espessura);
}

// Xadrez: % de pixels "errados" = pixels que estão numa corrida (horizontal ou vertical)
// de comprimento fora do esperado. Esperado para casa t na escala s: floor(t*s)..ceil(t*s)
// (mínimo 1). Escala 1: só corridas de exatamente t são certas. As corridas que tocam
// a borda da região não são julgadas (podem estar cortadas pela janela).
export function avaliarXadrez(bm, mapaX, mapaY, reg) {
  const cols = [], lins = [];
  for (let p = 0; p < mapaX.length; p++) if (mapaX[p] >= reg.x && mapaX[p] < reg.x + reg.l) cols.push(p);
  for (let q = 0; q < mapaY.length; q++) if (mapaY[q] >= reg.y && mapaY[q] < reg.y + reg.a) lins.push(q);
  const sx = cols.length / reg.l, sy = lins.length / reg.a;
  const faixa = s => [Math.max(1, Math.floor(reg.casa * s)), Math.max(1, Math.ceil(reg.casa * s))];
  const [hMin, hMax] = faixa(sx), [vMin, vMax] = faixa(sy);
  const L = cols.length, A = lins.length;
  const errado = new Uint8Array(L * A);
  const marcar = (vals, idx, min, max) => {
    for (const valor of [0, 1])
      for (const [a, b] of corridas(vals, valor)) {
        if (a === 0 || b === vals.length) continue;
        if (b - a < min || b - a > max) for (let k = a; k < b; k++) errado[idx(k)] = 1;
      }
  };
  for (let j = 0; j < A; j++) {
    const v = Uint8Array.from(cols, p => bm.px[lins[j] * bm.largura + p]);
    marcar(v, k => j * L + k, hMin, hMax);
  }
  for (let i = 0; i < L; i++) {
    const v = Uint8Array.from(lins, q => bm.px[q * bm.largura + cols[i]]);
    marcar(v, k => k * L + i, vMin, vMax);
  }
  const n = errado.reduce((a, b) => a + b, 0);
  return { casa: reg.casa, pixels: L * A, errados: n, percentual: arred((100 * n) / (L * A), 2) };
}

// Texto 1x: cada letra (5 x 7) é recortada da saída pelos pixels cujo mapa cai na caixa
// da letra; "diferente" = recorte não é idêntico ao desenho da fonte (tamanho ou pixel).
// "comTracoNaoAmostrado" = a letra tem coluna/linha com tinta que nenhum pixel de saída
// representa (o traço foi descartado pela reamostragem).
export function avaliarTexto(bm, mapaX, mapaY, reg) {
  const resultado = { letras: 0, diferentes: 0, comTracoNaoAmostrado: 0, quais: [] };
  const lins = [];
  for (let q = 0; q < mapaY.length; q++) if (mapaY[q] >= reg.y && mapaY[q] < reg.y + 7) lins.push(q);
  const linhasFaltando = naoAmostrados(mapaY, reg.y, reg.y + 7).map(v => v - reg.y);
  [...reg.texto].forEach((ch, k) => {
    if (ch === " ") return;
    resultado.letras++;
    const g = FONTE_5X7[ch], gx = reg.x + 6 * k;
    const cols = [];
    for (let p = 0; p < mapaX.length; p++) if (mapaX[p] >= gx && mapaX[p] < gx + 5) cols.push(p);
    let igual = cols.length === 5 && lins.length === 7;
    if (igual)
      for (let l = 0; l < 7 && igual; l++)
        for (let c = 0; c < 5 && igual; c++)
          if (bm.px[lins[l] * bm.largura + cols[c]] !== (g[l][c] === "1" ? 1 : 0)) igual = false;
    // Vizinhos da caixa também precisam ficar brancos (tinta vazando = letra borrada)
    if (igual) {
      for (const q of lins) for (const p of [cols[0] - 1, cols[4] + 1])
        if (p >= 0 && p < bm.largura && bm.px[q * bm.largura + p]) igual = false;
    }
    const colsFaltando = naoAmostrados(mapaX, gx, gx + 5).map(v => v - gx);
    const tinta = (l, c) => g[l][c] === "1";
    const perdeu =
      colsFaltando.some(c => g.some((_, l) => tinta(l, c))) ||
      linhasFaltando.some(l => g[l].includes("1"));
    if (!igual) { resultado.diferentes++; resultado.quais.push(ch); }
    if (perdeu) resultado.comTracoNaoAmostrado++;
  });
  resultado.quais = resultado.quais.join("");
  return resultado;
}

// ---------- Code 128 ----------
// Decodificador simples: lê as corridas de uma linha horizontal (da primeira à última
// barra), divide em símbolos de 6 elementos (parada: 7), normaliza cada símbolo pela
// soma (11 módulos; parada 13) e arredonda cada largura para o módulo inteiro mais
// próximo. Tolerância = ±0,5 módulo por elemento (o arredondamento); o desvio máximo
// encontrado é devolvido. Confere início B, dígito verificador e parada.
export function decodificarCode128(v) {
  const runs = [];
  let i = 0;
  while (i < v.length && !v[i]) i++;
  let fimTinta = v.length - 1;
  while (fimTinta >= 0 && !v[fimTinta]) fimTinta--;
  if (i > fimTinta) return { ok: false, motivo: "sem barras" };
  while (i <= fimTinta) {
    const cor = v[i];
    let j = i;
    while (j <= fimTinta && v[j] === cor) j++;
    runs.push(j - i);
    i = j;
  }
  if (runs.length < 7 + 6 * 2 || (runs.length - 7) % 6 !== 0)
    return { ok: false, motivo: "número de barras/espaços errado: " + runs.length };
  const valores = [];
  let desvioMax = 0;
  for (let s = 0; s < runs.length; s += 6) {
    const parada = s === runs.length - 7;
    const el = runs.slice(s, s + (parada ? 7 : 6));
    const soma = el.reduce((a, b) => a + b, 0), unidade = soma / (parada ? 13 : 11);
    const mods = el.map(r => {
      const m = r / unidade;
      desvioMax = Math.max(desvioMax, Math.abs(m - Math.round(m)));
      return Math.min(4, Math.max(1, Math.round(m)));
    });
    const idx = CODE128_PADROES.indexOf(mods.join(""));
    if (idx < 0) return { ok: false, motivo: "símbolo ilegível na posição " + valores.length, desvioMax: arred(desvioMax, 3) };
    valores.push(idx);
    if (parada) break;
  }
  if (valores[0] !== CODE128_INICIO_B) return { ok: false, motivo: "início não é B" };
  if (valores[valores.length - 1] !== CODE128_PARADA) return { ok: false, motivo: "sem parada" };
  const dados = valores.slice(1, -2);
  let soma = CODE128_INICIO_B;
  dados.forEach((x, k) => { soma += x * (k + 1); });
  if (soma % 103 !== valores[valores.length - 2]) return { ok: false, motivo: "dígito verificador errado" };
  return { ok: true, texto: String.fromCharCode(...dados.map(x => x + 32)), desvioMax: arred(desvioMax, 3) };
}

// Lê o código em `linhas` linhas horizontais espalhadas na altura das barras.
export function avaliarCode128(bm, mapaX, mapaY, reg, linhas = 5) {
  const cols = [];
  const z = reg.comZonaQuieta;
  for (let p = 0; p < mapaX.length; p++) if (mapaX[p] >= z.x && mapaX[p] < z.x + z.l) cols.push(p);
  const leituras = [];
  for (let k = 0; k < linhas; k++) {
    const yOrig = reg.y + Math.floor(((k + 0.5) * reg.a) / linhas);
    const q = destinoDe(mapaY, yOrig);
    const v = Uint8Array.from(cols, p => bm.px[q * bm.largura + p]);
    leituras.push(decodificarCode128(v));
  }
  const certas = leituras.filter(r => r.ok && r.texto === reg.texto).length;
  // larguras de barra (em pixels de saída) na linha do meio, por largura nominal em módulos
  const q = destinoDe(mapaY, reg.y + Math.floor(reg.a / 2));
  const v = Uint8Array.from(cols, p => bm.px[q * bm.largura + p]);
  return {
    leiturasCertas: certas, leituras: linhas,
    desvioMaxModulo: Math.max(0, ...leituras.map(r => r.desvioMax ?? 0)),
    motivoFalha: leituras.find(r => !r.ok)?.motivo ?? null,
    largurasBarras: [...new Set(corridas(v).map(([a, b]) => b - a))].sort((a, b) => a - b),
  };
}

// Avaliação completa de uma calibração renderizada.
export function avaliarCalibracao(bm, mapaX, mapaY, regioes) {
  const porEsp = (grupos, ori) => Object.fromEntries(grupos.map(g => [g.espessura, avaliarGrupo(bm, mapaX, mapaY, g, ori)]));
  const h = porEsp(regioes.horizontais, "horizontal"), v = porEsp(regioes.verticais, "vertical");
  const soma = (o, k) => Object.values(o).reduce((a, r) => a + r[k], 0);
  return {
    horizontais: h,
    verticais: v,
    linhasPerdidas: soma(h, "perdidas") + soma(v, "perdidas"),
    linhasFundidas: soma(h, "fundidas") + soma(v, "fundidas"),
    linhasTotal: 30,
    xadrez: Object.fromEntries(regioes.xadrez.map(r => [r.casa, avaliarXadrez(bm, mapaX, mapaY, r)])),
    texto1x: avaliarTexto(bm, mapaX, mapaY, regioes.texto.find(t => t.escala === 1)),
    code128: avaliarCode128(bm, mapaX, mapaY, regioes.code128),
    colunasNaoAmostradas: naoAmostrados(mapaX, 0, regioes.largura).length,
    linhasNaoAmostradas: naoAmostrados(mapaY, 0, regioes.altura).length,
  };
}

// Estatística independente de posição: um eixo inteiro (n pontos) preenchido com linhas
// de espessura t e espaço t, reamostrado para m. Quantas linhas somem / se fundem.
export function gradeDeLinhas(n, t) {
  const sinal = new Uint8Array(n), inicios = [];
  for (let x = 0; x + t <= n; x += 2 * t) {
    inicios.push(x);
    for (let k = 0; k < t; k++) sinal[x + k] = 1;
  }
  // a última linha precisa de espaço depois dela para fechar o grupo
  while (inicios[inicios.length - 1] + t > n) inicios.pop();
  return { sinal, inicios };
}

export function arred(x, casas = 4) {
  const f = 10 ** casas;
  return Math.round(x * f) / f;
}
