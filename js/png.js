// PNG 1-bit de uma página montada, para a prévia e para a impressão pelo navegador.
// A imagem tem EXATAMENTE os pontos da página (800 x 1200 em 203 dpi, 1200 x 1800 em
// 300 dpi): nada é reamostrado aqui. Quem ajusta ao papel é o CSS de impressão
// (100 x 150 mm), pelo tamanho físico.
//
// Paleta de 2 cores (índice 0 = branco, 1 = preto), então as linhas empacotadas da
// página (MSB primeiro, 1 = preto) entram direto, sem conversão.
// Módulo puro: sem DOM, roda no Node e no navegador. Determinístico.

import { ErroEtiqueta } from "./imagem.js";
import { deflate } from "./pdf.js";

const MSG_INTERNO = "Não foi possível preparar a imagem da etiqueta. Tente de novo.";
const ASSINATURA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const codificador = new TextEncoder();

// Tabela do CRC-32 do PNG (polinômio 0xEDB88320).
const TABELA_CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  TABELA_CRC[n] = c >>> 0;
}

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32(v) {
  return [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
}

// Pedaço do PNG: tamanho, tipo, dados, CRC(tipo + dados).
function pedaco(tipo, dados) {
  const t = codificador.encode(tipo);
  const saida = new Uint8Array(12 + dados.length);
  saida.set(u32(dados.length), 0);
  saida.set(t, 4);
  saida.set(dados, 8);
  saida.set(u32(crc32(saida.subarray(4, 8 + dados.length))), 8 + dados.length); // CRC de tipo + dados
  return saida;
}

export async function gerarPng(pagina) {
  try {
    return await gerarInterno(pagina);
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    throw new ErroEtiqueta(MSG_INTERNO);
  }
}

async function gerarInterno(pagina) {
  const { largura, altura, porLinha, linhas, pontosPorMm } = pagina || {};
  if (!(largura > 0 && altura > 0 && porLinha === Math.ceil(largura / 8) && linhas && linhas.length === porLinha * altura))
    throw new ErroEtiqueta(MSG_INTERNO);

  // Cada linha do PNG: 1 byte de filtro (0 = nenhum) + os bytes da linha.
  const cru = new Uint8Array((porLinha + 1) * altura);
  for (let y = 0; y < altura; y++) cru.set(linhas.subarray(y * porLinha, (y + 1) * porLinha), y * (porLinha + 1) + 1);

  // IHDR: largura, altura, 1 bit, tipo 3 (paleta), compressão 0, filtro 0, sem entrelaçamento.
  const ihdr = new Uint8Array([...u32(largura), ...u32(altura), 1, 3, 0, 0, 0]);
  const plte = new Uint8Array([0xff, 0xff, 0xff, 0x00, 0x00, 0x00]);
  const partes = [new Uint8Array(ASSINATURA), pedaco("IHDR", ihdr), pedaco("PLTE", plte)];
  // pHYs: pontos por metro, para quem abrir o PNG saber o tamanho físico (100 x 150 mm).
  if (pontosPorMm > 0) {
    const ppm = Math.round(pontosPorMm * 1000);
    partes.push(pedaco("pHYs", new Uint8Array([...u32(ppm), ...u32(ppm), 1])));
  }
  partes.push(pedaco("IDAT", await deflate(cru)));
  partes.push(pedaco("IEND", new Uint8Array(0)));

  let total = 0;
  for (const p of partes) total += p.length;
  const saida = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { saida.set(p, o); o += p.length; }
  return saida;
}
