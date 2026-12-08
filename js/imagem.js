// Decodificação das imagens do ZPL (^GF tipo A e ~DG): hex puro, hex comprimido,
// :B64: e :Z64:. Módulo puro: sem DOM, roda no Node e no navegador.

// Erro com mensagem para o usuário (português simples, nunca vazia).
// Fica aqui porque este é o módulo mais baixo; js/zpl.js reexporta.
export class ErroEtiqueta extends Error {
  constructor(mensagem) {
    super(mensagem && String(mensagem).trim() ? mensagem : "Não foi possível ler a etiqueta. Baixe o arquivo novamente.");
    this.name = "ErroEtiqueta";
  }
}

export const MSG_INCOMPLETA = "Imagem incompleta. Baixe o arquivo novamente.";
export const MSG_CORROMPIDA = "A imagem da etiqueta está corrompida. Baixe o arquivo novamente.";
export const MSG_CARACTERE = "A imagem da etiqueta tem um caractere inválido. Baixe o arquivo novamente.";
export const MSG_TAMANHO = "O tamanho da imagem no arquivo é inválido. Baixe o arquivo novamente.";
export const MSG_GRANDE = "A imagem da etiqueta é grande demais para abrir com segurança.";

// Limites defensivos contra arquivo malicioso ou gigante.
// Recusados antes de alocar: 512 bytes = 4096 pontos de largura; 4096 linhas de altura.
export const MAX_POR_LINHA = 512;
export const MAX_ALTURA = 4096;
export const MAX_TOTAL = MAX_POR_LINHA * MAX_ALTURA; // 2 MiB por imagem

// CRC-16-CCITT XMODEM (0x1021, inicial 0), sobre o texto base64 (é o que o manual Zebra pede).
export function crc16(texto) {
  let crc = 0;
  for (let i = 0; i < texto.length; i++) {
    crc ^= (texto.charCodeAt(i) & 0xff) << 8;
    for (let k = 0; k < 8; k++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

// Valor do nibble para um código de caractere hex, ou -1.
function nibble(c) {
  if (c >= 48 && c <= 57) return c - 48;        // 0-9
  if (c >= 65 && c <= 70) return c - 55;        // A-F
  if (c >= 97 && c <= 102) return c - 87;       // a-f
  return -1;
}

function ehEspaco(c) {
  return c === 32 || c === 9 || c === 10 || c === 13;
}

// Hex com a compressão ASCII do ZPL:
//   G..Y = repete 1..19; g..z = repete 20..400 (as letras somam, ex.: "zzhJ" = 844)
//   ","  = resto da linha com 0; "!" = resto da linha com F; ":" = repete a linha anterior.
// Linhas que enchem passam sozinhas para a próxima (hex puro funciona igual).
export function decodificarHex(texto, total, porLinha) {
  const out = new Uint8Array(total);
  const nib = porLinha * 2;
  const linhas = total / porLinha;
  let linha = 0, pos = 0, rep = 0;

  // Escreve um nibble na posição atual. Byte começa zerado; nibble alto sobrescreve, baixo soma.
  const escrever = v => {
    const i = linha * porLinha + (pos >> 1);
    if (pos & 1) out[i] |= v; else out[i] = v << 4;
    if (++pos === nib) { pos = 0; linha++; }
  };

  for (let k = 0; k < texto.length && linha < linhas; k++) {
    const c = texto.charCodeAt(k);
    if (ehEspaco(c)) continue;
    if (c >= 71 && c <= 89) { rep += c - 70; continue; }          // G..Y
    if (c >= 103 && c <= 122) { rep += (c - 102) * 20; continue; } // g..z
    const v = nibble(c);
    if (v >= 0) {
      // Contagem maior que o que falta é cortada (a impressora ignora o excesso).
      let n = Math.min(rep || 1, (linhas - linha) * nib - pos);
      rep = 0;
      while (n-- > 0) escrever(v);
    } else if (c === 44 || c === 33) {                               // "," ou "!"
      rep = 0;
      if (c === 33) {
        do escrever(15); while (pos !== 0);  // completa a linha atual (ou uma linha inteira) com F
      } else {
        pos = 0; linha++;                    // os bytes que faltam já são zero
      }
    } else if (c === 58) {                                           // ":"
      rep = 0;
      // Na primeira linha não há anterior: conta como linha em branco.
      if (linha === 0) { pos = 0; linha++; continue; }
      const ant = (linha - 1) * porLinha;
      while (true) {
        const b = out[ant + (pos >> 1)];
        escrever(pos & 1 ? b & 15 : b >> 4);
        if (pos === 0) break;
      }
    } else {
      throw new ErroEtiqueta(MSG_CARACTERE);
    }
  }
  if (linha < linhas) throw new ErroEtiqueta(MSG_INCOMPLETA);
  return out;
}

async function inflar(bytes, total) {
  const leitor = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const out = new Uint8Array(total);
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      // Mais bytes do que o declarado: para logo (protege contra "bomba" de compressão).
      if (n + value.length > total) { leitor.cancel().catch(() => {}); throw new ErroEtiqueta(MSG_TAMANHO); }
      out.set(value, n);
      n += value.length;
    }
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    // Dados zlib truncados ou inválidos
    throw new ErroEtiqueta(n < total ? MSG_INCOMPLETA : MSG_CORROMPIDA);
  }
  if (n < total) throw new ErroEtiqueta(MSG_INCOMPLETA);
  return out;
}

function base64ParaBytes(b64) {
  let bin;
  try { bin = atob(b64); } catch { throw new ErroEtiqueta(MSG_CARACTERE); }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// { total, porLinha, dados } -> { bytes, porLinha, largura, altura }
export async function decodificarImagem({ total, porLinha, dados }) {
  total = Number(total);
  porLinha = Number(porLinha);
  if (!(Number.isInteger(total) && Number.isInteger(porLinha) && total > 0 && porLinha > 0))
    throw new ErroEtiqueta(MSG_TAMANHO);
  if (porLinha > MAX_POR_LINHA || total > MAX_TOTAL || total / porLinha > MAX_ALTURA) throw new ErroEtiqueta(MSG_GRANDE);
  if (total % porLinha !== 0) throw new ErroEtiqueta(MSG_TAMANHO);

  const texto = String(dados ?? "").replace(/\s+/g, "");
  let bytes;
  const cab = texto.slice(0, 5).toUpperCase();
  if (cab === ":B64:" || cab === ":Z64:") {
    const resto = texto.slice(5);
    const fim = resto.lastIndexOf(":");
    // Sem o ":crc" final o arquivo foi cortado no meio.
    if (fim < 0) throw new ErroEtiqueta(MSG_INCOMPLETA);
    const corpo = resto.slice(0, fim);
    const crc = resto.slice(fim + 1);
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(corpo)) throw new ErroEtiqueta(MSG_CARACTERE);
    if (!/^[0-9A-Fa-f]{4}$/.test(crc) || parseInt(crc, 16) !== crc16(corpo)) throw new ErroEtiqueta(MSG_CORROMPIDA);
    const brutos = base64ParaBytes(corpo);
    if (cab === ":Z64:") bytes = await inflar(brutos, total);
    else if (brutos.length < total) throw new ErroEtiqueta(MSG_INCOMPLETA);
    else if (brutos.length > total) throw new ErroEtiqueta(MSG_TAMANHO);
    else bytes = brutos;
  } else {
    bytes = decodificarHex(texto, total, porLinha);
  }
  return { bytes, porLinha, largura: porLinha * 8, altura: total / porLinha };
}
