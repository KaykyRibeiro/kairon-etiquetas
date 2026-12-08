// Codificadores de imagem ZPL para gerar fixtures sintéticas (puro; só usa node:zlib).
//
// Formatos do campo de dados (o que vem depois de "^GFA,t,t,w," ou "~DGnome,t,w,"):
//   hexPuro        2 dígitos hex por byte, sem compressão.
//   hexComprimido  compressão ASCII do ZPL:
//                    G..Y  = repete o próximo dígito 1..19 vezes
//                    g..z  = repete 20, 40, ..., 400 vezes (somam com G..Y, ex.: "hJ" = 44)
//                    ,     = completa o resto da linha com 0
//                    !     = completa o resto da linha com F (tudo preto)
//                    :     = repete a linha anterior inteira
//   b64            ":B64:<base64 dos bytes>:<crc>"
//   z64            ":Z64:<base64 do zlib/deflate dos bytes>:<crc>"
// CRC: CRC-16-CCITT (polinômio 0x1021, valor inicial 0x0000, sem reflexão — a variante
// "XMODEM"), calculado sobre o TEXTO base64, escrito com 4 dígitos hex maiúsculos.
// É o que o manual da Zebra descreve para B64/Z64. O motor antigo não confere o CRC.

import { deflateSync } from "node:zlib";
import { empacotarLinhas } from "./bitmap.js";

export const FORMATOS = ["hexPuro", "hexComprimido", "b64", "z64"];

const HEX = "0123456789ABCDEF";

function bytesParaHex(bytes, inicio = 0, fim = bytes.length) {
  let s = "";
  for (let i = inicio; i < fim; i++) s += HEX[bytes[i] >> 4] + HEX[bytes[i] & 15];
  return s;
}

// CRC-16-CCITT (0x1021, inicial 0) sobre os códigos dos caracteres (ASCII) ou bytes.
export function crc16(dados) {
  let crc = 0;
  for (let i = 0; i < dados.length; i++) {
    const b = typeof dados === "string" ? dados.charCodeAt(i) & 0xff : dados[i];
    crc ^= b << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function crcHex(texto) {
  return crc16(texto).toString(16).toUpperCase().padStart(4, "0");
}

// Letras de contagem para n repetições (n >= 1). n = 1 não leva prefixo.
export function contagem(n) {
  if (!(Number.isInteger(n) && n >= 1)) throw new Error("Contagem inválida: " + n);
  if (n === 1) return "";
  let s = "";
  while (n > 400) { s += "z"; n -= 400; }
  if (n >= 20) { s += String.fromCharCode(0x66 + Math.floor(n / 20)); n %= 20; } // g = 20
  if (n > 0) s += String.fromCharCode(0x46 + n); // G = 1
  return s;
}

// Comprime uma linha em hex (string de dígitos) com contagens e , / !.
function comprimirLinha(hex) {
  let fimUtil = hex.length;
  let final = "";
  // resto da linha só com 0 -> ","; só com F -> "!"
  const ultimo = hex[hex.length - 1];
  if (ultimo === "0" || ultimo === "F") {
    while (fimUtil > 0 && hex[fimUtil - 1] === ultimo) fimUtil--;
    final = ultimo === "0" ? "," : "!";
  }
  let s = "";
  for (let i = 0; i < fimUtil; ) {
    let j = i;
    while (j < fimUtil && hex[j] === hex[i]) j++;
    s += contagem(j - i) + hex[i];
    i = j;
  }
  return s + final;
}

export function hexPuro(bytes) {
  return bytesParaHex(bytes);
}

export function hexComprimido(bytes, porLinha) {
  const linhas = bytes.length / porLinha;
  let s = "", anterior = null;
  for (let y = 0; y < linhas; y++) {
    const hex = bytesParaHex(bytes, y * porLinha, (y + 1) * porLinha);
    // ":" só a partir da segunda linha (na primeira não existe "linha anterior")
    s += hex === anterior ? ":" : comprimirLinha(hex);
    anterior = hex;
  }
  return s;
}

export function b64(bytes) {
  const texto = Buffer.from(bytes).toString("base64");
  return ":B64:" + texto + ":" + crcHex(texto);
}

export function z64(bytes) {
  const texto = deflateSync(Buffer.from(bytes), { level: 9 }).toString("base64");
  return ":Z64:" + texto + ":" + crcHex(texto);
}

// Campo de dados de um bitmap no formato pedido.
export function campoDados(bm, formato = "hexComprimido") {
  const { bytes, porLinha } = empacotarLinhas(bm);
  let dados;
  if (formato === "hexPuro") dados = hexPuro(bytes);
  else if (formato === "hexComprimido") dados = hexComprimido(bytes, porLinha);
  else if (formato === "b64") dados = b64(bytes);
  else if (formato === "z64") dados = z64(bytes);
  else throw new Error("Formato desconhecido: " + formato);
  return { total: bytes.length, porLinha, dados };
}

// Cabeçalho da etiqueta (^XA + comandos de formato) e rodapé (^PQ + ^XZ).
function abrir(op) {
  const c = ["^XA"];
  if (op.pw != null) c.push("^PW" + op.pw);
  if (op.ll != null) c.push("^LL" + op.ll);
  if (op.po != null) c.push("^PO" + op.po);
  if (op.lh != null) c.push("^LH" + op.lh[0] + "," + op.lh[1]);
  for (const e of op.extras || []) c.push(e);
  return c;
}

function fechar(c, op) {
  if (op.pq != null) c.push("^PQ" + op.pq);
  c.push("^XZ");
  return c.join("\n") + "\n";
}

function posicao(op) {
  const cmd = op.comando || "FO";
  if (cmd !== "FO" && cmd !== "FT") throw new Error("Comando de posição deve ser FO ou FT.");
  return "^" + cmd + (op.x ?? 0) + "," + (op.y ?? 0);
}

// Etiqueta completa com a imagem em ^GFA.
// op: { formato, x, y, comando: "FO"|"FT", lh: [x, y], pq, pw, ll, po: "N"|"I", extras: ["^LS10", ...] }
export function etiquetaGF(bm, op = {}) {
  const { total, porLinha, dados } = campoDados(bm, op.formato);
  const c = abrir(op);
  c.push(posicao(op) + "^GFA," + total + "," + total + "," + porLinha + "," + dados + "^FS");
  return fechar(c, op);
}

// Imagem guardada com ~DG e chamada com ^XG (como a Shopee faz).
// op: as mesmas de etiquetaGF + nome (padrão "R:AMOSTRA.GRF").
export function etiquetaDGXG(bm, op = {}) {
  const nome = op.nome || "R:AMOSTRA.GRF";
  const { total, porLinha, dados } = campoDados(bm, op.formato);
  const dg = "~DG" + nome + "," + total + "," + porLinha + "," + dados + "\n";
  const c = abrir(op);
  c.push(posicao(op) + "^XG" + nome + ",1,1^FS");
  return dg + fechar(c, op);
}
