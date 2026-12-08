// Monta a etiqueta em bitmap 1-bit, na resolução nativa (1 ponto do ZPL = 1 pixel).
// Nunca reamostra: só posiciona, gira 180° (^POI) e, se a tinta não couber, corta.
// Módulo puro: sem DOM, roda no Node e no navegador.
//
// A página é guardada EMPACOTADA (8 pontos por byte, MSB primeiro, 1 = preto) em
// `linhas` / `porLinha`: 300 etiquetas de 800 x 1200 ocupam 36 MiB, e não 288 MiB.
// `px` (1 byte por ponto) continua disponível como propriedade derivada, não
// enumerável e cara: cada leitura desempacota a página inteira e nada fica guardado.

import { ErroEtiqueta } from "./imagem.js";

export const PONTOS_POR_MM = { 203: 8, 300: 12, 600: 24 };
export const MAX_PONTOS = 4096;
export const MAX_PARTES = 64;
// Orçamento de memória das páginas montadas (bytes empacotados) em montarTodas.
// 300 páginas a 300 dpi (1200 x 1800) = 77 MiB cabem; 300 a 600 dpi (311 MiB) não.
export const ORCAMENTO_PAGINAS = 96 * 1024 * 1024;

const MSG_GRANDE = "A etiqueta é grande demais (mais de " + MAX_PONTOS + " pontos).";
const MSG_INTERNO = "Não foi possível montar a etiqueta. Tente de novo ou baixe o arquivo novamente.";

// Byte com os bits na ordem inversa (para o giro de 180°).
const INVERSO = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let r = 0;
  for (let k = 0; k < 8; k++) if (i & (1 << k)) r |= 0x80 >> k;
  INVERSO[i] = r;
}

// Caixa da tinta de uma imagem decodificada (em coordenadas da imagem), ou null se em branco.
// Guardada por objeto: imagens repetidas (^PQ, ^XG) são varridas uma vez só.
const cacheTinta = new WeakMap();
export function tintaDaImagem(img) {
  if (cacheTinta.has(img)) return cacheTinta.get(img);
  const { bytes, porLinha, altura } = img;
  let x0 = Infinity, x1 = -1, y0 = -1, y1 = -1;
  for (let y = 0; y < altura; y++) {
    const ini = y * porLinha;
    let primeiro = -1, ultimo = -1;
    for (let i = 0; i < porLinha; i++) if (bytes[ini + i]) { if (primeiro < 0) primeiro = i; ultimo = i; }
    if (primeiro < 0) continue;
    if (y0 < 0) y0 = y;
    y1 = y;
    const bp = bytes[ini + primeiro], bu = bytes[ini + ultimo];
    x0 = Math.min(x0, primeiro * 8 + Math.clz32(bp) - 24);           // bit mais à esquerda
    x1 = Math.max(x1, ultimo * 8 + 7 - (31 - Math.clz32(bu & -bu)));  // bit mais à direita
  }
  const caixa = y0 < 0 ? null : { x0, y0, x1, y1 };
  cacheTinta.set(img, caixa);
  return caixa;
}

// Desloca o mínimo para a tinta [a, b] entrar em [0, n); se for maior que n, centraliza e corta.
function encaixar(a, b, n) {
  const tamanho = b - a + 1;
  let d = 0;
  if (tamanho > n) d = Math.floor((n - tamanho) / 2) - a;
  else if (a < 0) d = -a;
  else if (b > n - 1) d = n - 1 - b;
  return { d, antes: Math.max(0, -(a + d)), depois: Math.max(0, b + d - (n - 1)) };
}

// Tamanho da página em pontos para um DPI e papel.
export function tamanhoPagina(dpi, { larguraMm = 100, alturaMm = 150 } = {}) {
  const pontosPorMm = PONTOS_POR_MM[dpi];
  if (!pontosPorMm) throw new ErroEtiqueta("Resolução da etiqueta não suportada (" + dpi + " dpi).");
  const largura = Math.round(larguraMm * pontosPorMm);
  const altura = Math.round(alturaMm * pontosPorMm);
  if (!(largura > 0 && altura > 0 && largura <= MAX_PONTOS && altura <= MAX_PONTOS))
    throw new ErroEtiqueta("Tamanho de papel inválido.");
  return { largura, altura, pontosPorMm };
}

export function montarEtiqueta(etiqueta, opcoes = {}) {
  try {
    return montarInterno(etiqueta, opcoes);
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    throw new ErroEtiqueta(MSG_INTERNO); // RangeError de memória etc.
  }
}

function montarInterno(etiqueta, opcoes) {
  const { largura, altura, pontosPorMm } = tamanhoPagina(etiqueta.dpi, opcoes);
  if (etiqueta.larguraPontos > MAX_PONTOS || etiqueta.alturaPontos > MAX_PONTOS) throw new ErroEtiqueta(MSG_GRANDE);
  if (etiqueta.partes.length > MAX_PARTES)
    throw new ErroEtiqueta("A etiqueta tem imagens demais (mais de " + MAX_PARTES + ").");
  const inv = !!etiqueta.invertida;
  // Caixa do giro de 180° (^POI): ^PW x ^LL quando declarados; senão a página em pontos,
  // como a impressora real, que gira na largura física da cabeça.
  const L = etiqueta.pwDeclarado === false ? largura : etiqueta.larguraPontos;
  const A = etiqueta.llDeclarado === false ? altura : etiqueta.alturaPontos;

  // Cada parte já na posição final da etiqueta (com o giro de 180° do ^POI, se houver).
  const partes = [];
  let tx0 = Infinity, ty0 = Infinity, tx1 = -Infinity, ty1 = -Infinity;
  for (const p of etiqueta.partes) {
    const { img } = p;
    const w = img.largura, h = img.altura;
    const x = inv ? L - p.x - w : p.x;
    const y = inv ? A - p.y - h : p.y;
    const c = tintaDaImagem(img);
    if (!c) continue; // imagem em branco não desenha nada
    partes.push({ img, x, y });
    const cx0 = inv ? x + w - 1 - c.x1 : x + c.x0, cx1 = inv ? x + w - 1 - c.x0 : x + c.x1;
    const cy0 = inv ? y + h - 1 - c.y1 : y + c.y0, cy1 = inv ? y + h - 1 - c.y0 : y + c.y1;
    tx0 = Math.min(tx0, cx0); tx1 = Math.max(tx1, cx1);
    ty0 = Math.min(ty0, cy0); ty1 = Math.max(ty1, cy1);
  }
  if (tx1 < tx0) throw new ErroEtiqueta("A etiqueta está em branco.");
  if (tx1 - tx0 + 1 > MAX_PONTOS || ty1 - ty0 + 1 > MAX_PONTOS) throw new ErroEtiqueta(MSG_GRANDE);

  const ex = encaixar(tx0, tx1, largura);
  const ey = encaixar(ty0, ty1, altura);
  const porLinha = Math.ceil(largura / 8);
  const linhas = new Uint8Array(porLinha * altura);

  for (const { img, x, y } of partes) desenhar(linhas, porLinha, largura, altura, img, x + ex.d, y + ey.d, inv);

  return criarPagina({
    largura, altura, porLinha, linhas, dpi: etiqueta.dpi, pontosPorMm,
    deslocamento: { x: ex.d, y: ey.d },
    cortado: { esquerda: ex.antes, direita: ex.depois, cima: ey.antes, baixo: ey.depois },
  });
}

// Objeto da página com `px` derivado: CADA leitura gera um array novo e nada fica
// guardado na página (a tela não retém 1 byte por ponto por acidente). É caro: leia uma
// vez e guarde numa variável, ou use `linhas`/`porLinha`.
function criarPagina(dados) {
  const pagina = { ...dados };
  Object.defineProperty(pagina, "px", {
    configurable: true,
    enumerable: false,
    get() { return pixels(this); },
  });
  return pagina;
}

// Um byte por ponto (1 = preto), a partir das linhas empacotadas.
export function pixels(pagina) {
  const { largura, altura, porLinha, linhas } = pagina;
  const px = new Uint8Array(largura * altura);
  for (let y = 0; y < altura; y++) {
    const o = y * largura, d = y * porLinha;
    for (let i = 0; i < porLinha; i++) {
      const b = linhas[d + i];
      if (!b) continue;
      const x0 = i * 8;
      for (let k = 0; k < 8 && x0 + k < largura; k++) if (b & (0x80 >> k)) px[o + x0 + k] = 1;
    }
  }
  return px;
}

// OR da imagem na página empacotada, recortando o que cair fora.
// Só percorre os bytes da imagem cujas colunas caem dentro da página.
function desenhar(linhas, porLinha, largura, altura, img, ox, oy, inv) {
  const { bytes } = img;
  const pl = img.porLinha, w = img.largura, h = img.altura;
  // Coluna de destino do bit mais à esquerda do byte i (no giro, o byte vira INVERSO e anda para trás).
  const inicio = i => (inv ? ox + w - 8 - i * 8 : ox + i * 8);
  // Bytes cujas 8 colunas tocam [0, largura)
  let iMin, iMax;
  if (!inv) { iMin = Math.max(0, Math.ceil((-ox - 7) / 8)); iMax = Math.min(pl - 1, Math.floor((largura - 1 - ox) / 8)); }
  else { iMin = Math.max(0, Math.ceil((ox + w - 8 - (largura - 1)) / 8)); iMax = Math.min(pl - 1, Math.floor((ox + w - 1) / 8)); }
  if (iMin > iMax) return;
  const ultimoByte = porLinha - 1;
  // Bits válidos no último byte da linha (largura que não é múltipla de 8)
  const mascaraFinal = largura % 8 === 0 ? 0xff : (0xff << (8 - (largura % 8))) & 0xff;

  for (let j = 0; j < h; j++) {
    const yy = inv ? oy + h - 1 - j : oy + j;
    if (yy < 0 || yy >= altura) continue;
    const linha = yy * porLinha;
    const ini = j * pl;
    for (let i = iMin; i <= iMax; i++) {
      let b = bytes[ini + i];
      if (!b) continue;
      if (inv) b = INVERSO[b];
      const X = inicio(i);
      // X pode ser negativo (corte à esquerda): descarta os bits que caem antes da coluna 0
      if (X < 0) { b = (b << -X) & 0xff; if (b) linhas[linha] |= ultimoByte === 0 ? b & mascaraFinal : b; continue; }
      const d = X >> 3, s = X & 7;
      if (s === 0) {
        linhas[linha + d] |= d === ultimoByte ? b & mascaraFinal : b;
      } else {
        const alto = b >> s, baixo = (b << (8 - s)) & 0xff;
        if (d <= ultimoByte) linhas[linha + d] |= d === ultimoByte ? alto & mascaraFinal : alto;
        if (baixo && d + 1 <= ultimoByte) linhas[linha + d + 1] |= d + 1 === ultimoByte ? baixo & mascaraFinal : baixo;
      }
    }
  }
}

// Monta todas, mantendo o mesmo bitmap para a mesma etiqueta (cópias de ^PQ):
// economiza memória e o PDF reaproveita a imagem. Confere o orçamento de memória antes.
export function montarTodas(etiquetas, opcoes = {}) {
  try {
    let total = 0;
    for (const e of new Set(etiquetas)) {
      const { largura, altura } = tamanhoPagina(e.dpi, opcoes);
      total += Math.ceil(largura / 8) * altura;
    }
    if (total > ORCAMENTO_PAGINAS)
      throw new ErroEtiqueta("Etiquetas demais para esta resolução. Divida o arquivo em partes menores.");
    const feitos = new Map();
    return etiquetas.map(e => {
      if (!feitos.has(e)) feitos.set(e, montarInterno(e, opcoes));
      return feitos.get(e);
    });
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    throw new ErroEtiqueta(MSG_INTERNO);
  }
}

// Linhas empacotadas para o PDF: bit mais significativo primeiro, 1 = preto.
// Página montada aqui já vem empacotada; bitmap só com `px` (testes) é empacotado agora.
export function paraLinhas1bit(bitmap) {
  if (bitmap.linhas && bitmap.porLinha) return { bytes: bitmap.linhas, porLinha: bitmap.porLinha };
  const { largura, altura, px } = bitmap;
  const porLinha = Math.ceil(largura / 8);
  const bytes = new Uint8Array(porLinha * altura);
  for (let y = 0; y < altura; y++) {
    const o = y * largura, d = y * porLinha;
    for (let x = 0; x < largura; x++) if (px[o + x]) bytes[d + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return { bytes, porLinha };
}
