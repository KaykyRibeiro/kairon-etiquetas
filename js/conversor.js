// ARQUIVO GERADO por ferramentas/montar.js (npm run montar). NÃO EDITE À MÃO:
// edite js/imagem.js, zpl.js, bitmap.js, pdf.js, png.js e tela.js e rode a montagem.
// Script clássico (não-módulo) porque o conversor roda em iframe sandbox de origem opaca.
(function () {
"use strict";
const modulos = {};

// ---- js/imagem.js ----
modulos.imagem = (function () {
// Decodificação das imagens do ZPL (^GF tipo A e ~DG): hex puro, hex comprimido,
// :B64: e :Z64:. Módulo puro: sem DOM, roda no Node e no navegador.

// Erro com mensagem para o usuário (português simples, nunca vazia).
// Fica aqui porque este é o módulo mais baixo; js/zpl.js reexporta.
class ErroEtiqueta extends Error {
  constructor(mensagem) {
    super(mensagem && String(mensagem).trim() ? mensagem : "Não foi possível ler a etiqueta. Baixe o arquivo novamente.");
    this.name = "ErroEtiqueta";
  }
}

const MSG_INCOMPLETA = "Imagem incompleta. Baixe o arquivo novamente.";
const MSG_CORROMPIDA = "A imagem da etiqueta está corrompida. Baixe o arquivo novamente.";
const MSG_CARACTERE = "A imagem da etiqueta tem um caractere inválido. Baixe o arquivo novamente.";
const MSG_TAMANHO = "O tamanho da imagem no arquivo é inválido. Baixe o arquivo novamente.";
const MSG_GRANDE = "A imagem da etiqueta é grande demais para abrir com segurança.";

// Limites defensivos contra arquivo malicioso ou gigante.
// Recusados antes de alocar: 512 bytes = 4096 pontos de largura; 4096 linhas de altura.
const MAX_POR_LINHA = 512;
const MAX_ALTURA = 4096;
const MAX_TOTAL = MAX_POR_LINHA * MAX_ALTURA; // 2 MiB por imagem

// CRC-16-CCITT XMODEM (0x1021, inicial 0), sobre o texto base64 (é o que o manual Zebra pede).
function crc16(texto) {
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
function decodificarHex(texto, total, porLinha) {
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
async function decodificarImagem({ total, porLinha, dados }) {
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
  return { ErroEtiqueta, MSG_INCOMPLETA, MSG_CORROMPIDA, MSG_CARACTERE, MSG_TAMANHO, MSG_GRANDE, MAX_POR_LINHA, MAX_ALTURA, MAX_TOTAL, crc16, decodificarHex, decodificarImagem };
})();

// ---- js/zpl.js ----
modulos.zpl = (function () {
// ZPL -> lista de etiquetas (só etiquetas em formato de imagem: ^GF e ~DG/^XG).
// Módulo puro: sem DOM, roda no Node e no navegador.

const { ErroEtiqueta, decodificarImagem } = modulos.imagem;



const MAX_ETIQUETAS = 300;
const MAX_ARQUIVO = 64 * 1024 * 1024;       // caracteres do arquivo
// Soma das imagens decodificadas. 300 etiquetas Shopee a 203 dpi = 36 MiB; a 300 dpi
// (1224 x 1827) = 80 MiB. 96 MiB cobre os dois casos legítimos com folga pequena.
const MAX_IMAGENS_BYTES = 96 * 1024 * 1024;
const MAX_PARTES = 64;     // imagens (^GF/^XG) por etiqueta
const MAX_NOME = 64;       // caracteres do nome de imagem guardada
const MAX_GUARDADAS = 512; // imagens guardadas (~DG) ao mesmo tempo
// ~DG + ^ID por arquivo. A Shopee usa 2 por etiqueta (600 em 300 etiquetas); o limite
// impede o custo quadrático de milhares de ^ID com curinga sobre milhares de imagens.
const MAX_COMANDOS_IMAGEM = 4096;
const CUSTO_MINIMO_IMAGEM = 1024; // bytes contados por imagem, mesmo minúscula

const MSG_NENHUMA = "Nenhuma etiqueta encontrada. Confira se é o arquivo .txt da etiqueta.";
const MSG_COMANDOS =
  "Este ZPL é desenhado por comandos (texto/código de barras). Por enquanto o site só abre etiquetas em formato de imagem, como as da Shopee.";
const MSG_MUITAS = "O arquivo tem mais de " + MAX_ETIQUETAS + " etiquetas. Divida em arquivos menores.";
const MSG_ARQUIVO_GRANDE = "O arquivo é grande demais para abrir com segurança.";

// Comandos que desenham por conta própria (texto, código de barras, caixas...).
const DESENHO = new Set(["FD", "FV", "SN", "GB", "GC", "GD", "GE", "GS", "IM", "XF"]);
// Comandos de mídia/configuração que não mudam o desenho da imagem.
const IGNORADOS = new Set([
  "MM", "MN", "MT", "MD", "SD", "PR", "CI", "PM", "LR", "FW", "FS", "FX", "FH", "CF",
  "JU", "JZ", "JM", "MF", "PH", "SZ", "XB", "CC", "CT", "CD", "TA", "JS", "PF", "PP",
]);

// "R:DEMO.GRF" -> "DEMO". O dispositivo (R:, E:, B:...) e a extensão .GRF não importam aqui.
// Num padrão do ^ID, ".*" também cai fora: "*.*" e "*.GRF" viram "*" (tudo).
function nomeImagem(s, padrao = false) {
  let n = s.trim().toUpperCase();
  if (n.length > MAX_NOME + 6) throw new ErroEtiqueta("Nome de imagem longo demais no arquivo.");
  n = n.replace(/^[A-Z0-9]:/, "");
  if (n.endsWith(".GRF")) n = n.slice(0, -4);
  else if (padrao && n.endsWith(".*")) n = n.slice(0, -2);
  if (n.length > MAX_NOME) throw new ErroEtiqueta("Nome de imagem longo demais no arquivo.");
  return n;
}

// Curinga do ^ID (* = qualquer sequência, ? = um caractere) sem RegExp:
// varredura gulosa que volta só até o último "*" (tempo linear vezes o tamanho, nunca exponencial).
function casaCuringa(padrao, nome) {
  let p = 0, n = 0, estrela = -1, volta = 0;
  while (n < nome.length) {
    if (p < padrao.length && (padrao[p] === "?" || padrao[p] === nome[n])) { p++; n++; }
    else if (p < padrao.length && padrao[p] === "*") { estrela = p++; volta = n; }
    else if (estrela >= 0) { p = estrela + 1; n = ++volta; }
    else return false;
  }
  while (p < padrao.length && padrao[p] === "*") p++;
  return p === padrao.length;
}

function inteiro(s, padrao = 0) {
  const n = parseInt(String(s ?? "").trim(), 10);
  return Number.isFinite(n) ? n : padrao;
}

// Resolução a partir de uma largura em pontos (^PW ou maior imagem).
function dpiPorLargura(pontos) {
  if (pontos <= 900) return 203;
  if (pontos <= 1400) return 300;
  return 600;
}

// Larguras típicas de etiqueta 100 mm / 4 pol em cada resolução: fora disso o palpite é incerto.
function larguraTipica(pontos) {
  return (pontos >= 760 && pontos <= 840) || (pontos >= 1150 && pontos <= 1240) || (pontos >= 2300 && pontos <= 2480);
}

async function lerZpl(texto, { dpi } = {}) {
  try {
    return await lerZplInterno(texto, dpi);
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    // Qualquer erro interno vira mensagem simples para o usuário.
    throw new ErroEtiqueta("Não foi possível ler o arquivo. Baixe o arquivo novamente.");
  }
}

async function lerZplInterno(texto, dpiForcado) {
  if (dpiForcado != null && ![203, 300, 600].includes(dpiForcado))
    throw new ErroEtiqueta("Resolução inválida. Use 203, 300 ou 600 dpi.");
  texto = String(texto ?? "");
  if (texto.length > MAX_ARQUIVO) throw new ErroEtiqueta(MSG_ARQUIVO_GRANDE);

  const guardadas = new Map();
  const etiquetas = [];
  const avisos = new Set();
  const desconhecidos = new Set();
  let bytesImagens = 0;
  let comandosImagem = 0;
  const contarComandoImagem = () => {
    if (++comandosImagem > MAX_COMANDOS_IMAGEM)
      throw new ErroEtiqueta("O arquivo tem comandos de imagem demais (~DG/^ID). Divida em arquivos menores.");
  };

  // Configurações de formato: como na impressora, valem até serem trocadas (atravessam ^XA).
  const cfg = { lhX: 0, lhY: 0, ls: 0, lt: 0, pw: null, ll: null, invertida: false };
  let atual = null;           // { partes, copias } dentro de ^XA ... ^XZ
  let campo = { x: 0, y: 0, ft: false };

  // Reserva pelo tamanho declarado ANTES de decodificar (e alocar) a imagem.
  const reservar = total => {
    // Custo mínimo por imagem: milhões de imagens minúsculas também gastam memória.
    bytesImagens += Math.max(CUSTO_MINIMO_IMAGEM, Number(total) || 0);
    if (bytesImagens > MAX_IMAGENS_BYTES) throw new ErroEtiqueta(MSG_ARQUIVO_GRANDE);
  };

  const posicionar = img => {
    if (atual.partes.length >= MAX_PARTES)
      throw new ErroEtiqueta("A etiqueta tem imagens demais (mais de " + MAX_PARTES + ").");
    const x = cfg.lhX + campo.x - cfg.ls;
    // ^FT marca o canto inferior esquerdo da imagem.
    const y = cfg.lhY + campo.y + cfg.lt - (campo.ft ? img.altura : 0);
    atual.partes.push({ img, x, y });
  };

  const fechar = () => {
    if (atual && atual.partes.length) {
      const partes = atual.partes;
      let maxX = 1, maxY = 1, maiorImg = 0;
      for (const p of partes) {
        maxX = Math.max(maxX, p.x + p.img.largura);
        maxY = Math.max(maxY, p.y + p.img.altura);
        maiorImg = Math.max(maiorImg, p.img.largura);
      }
      let dpi = dpiForcado;
      if (dpi == null) {
        const ref = cfg.pw ?? maiorImg;
        dpi = dpiPorLargura(ref);
        if (cfg.pw == null && !larguraTipica(ref))
          avisos.add("Não deu para ter certeza da resolução da etiqueta; foi usado " + dpi + " dpi.");
      }
      const etiqueta = {
        dpi,
        larguraPontos: cfg.pw ?? maxX,
        alturaPontos: cfg.ll ?? maxY,
        // Se ^PW/^LL foram declarados, o giro do ^POI usa essa caixa; senão, a página.
        pwDeclarado: cfg.pw != null,
        llDeclarado: cfg.ll != null,
        invertida: cfg.invertida,
        partes,
      };
      const n = Math.max(1, atual.copias);
      if (etiquetas.length + n > MAX_ETIQUETAS) throw new ErroEtiqueta(MSG_MUITAS);
      // As cópias de ^PQ são o mesmo objeto: o PDF reaproveita a imagem.
      for (let i = 0; i < n; i++) etiquetas.push(etiqueta);
    }
    atual = null;
  };

  const re = /[\^~][^\^~]*/g;
  let m;
  while ((m = re.exec(texto))) {
    const bruto = m[0];
    const pre = bruto[0];
    const cod = bruto.slice(1, 3).toUpperCase();
    const resto = bruto.slice(3);

    if (pre === "~") {
      if (cod === "DG") {
        const p = /^([^,]+),\s*(\d+)\s*,\s*(\d+)\s*,([\s\S]*)$/.exec(resto);
        if (!p) throw new ErroEtiqueta("Comando de imagem (~DG) incompleto. Baixe o arquivo novamente.");
        contarComandoImagem();
        const nome = nomeImagem(p[1]);
        if (!guardadas.has(nome) && guardadas.size >= MAX_GUARDADAS)
          throw new ErroEtiqueta("O arquivo guarda imagens demais ao mesmo tempo (mais de " + MAX_GUARDADAS + ").");
        reservar(p[2]);
        guardadas.set(nome, await decodificarImagem({ total: p[2], porLinha: p[3], dados: p[4] }));
      } else if (cod === "DB" || cod === "DU" || cod === "DY") {
        throw new ErroEtiqueta("Este arquivo usa um formato de fonte ou imagem que o site ainda não abre.");
      }
      // demais comandos "~" (~SD, ~JA...) não afetam o desenho
      continue;
    }

    // Recusa ZPL desenhado por comandos (texto, código de barras, caixas).
    if (DESENHO.has(cod) || cod[0] === "A" || cod[0] === "B") throw new ErroEtiqueta(MSG_COMANDOS);

    switch (cod) {
      case "XA":
        // ^XA dentro de etiqueta aberta: a anterior (sem ^XZ) é descartada.
        if (atual && atual.partes.length) avisos.add("Uma etiqueta sem ^XZ foi descartada.");
        atual = { partes: [], copias: 1 };
        campo = { x: 0, y: 0, ft: false };
        break;
      case "XZ":
        fechar();
        break;
      case "FO":
      case "FT": {
        const p = resto.split(",");
        campo = { x: inteiro(p[0]), y: inteiro(p[1]), ft: cod === "FT" };
        break;
      }
      case "LH": {
        const p = resto.split(",");
        cfg.lhX = inteiro(p[0]); cfg.lhY = inteiro(p[1]);
        break;
      }
      case "LS": cfg.ls = inteiro(resto); break;
      case "LT": cfg.lt = inteiro(resto); break;
      case "PW": { const v = inteiro(resto, -1); cfg.pw = v > 0 ? v : null; break; }
      case "LL": { const v = inteiro(resto, -1); cfg.ll = v > 0 ? v : null; break; }
      case "PO": {
        const v = resto.trim().toUpperCase()[0];
        if (v === "I") cfg.invertida = true;
        else if (v === "N") cfg.invertida = false;
        break;
      }
      case "PQ":
        if (atual) atual.copias = Math.max(1, inteiro(resto.split(",")[0], 1));
        break;
      case "GF": {
        const p = /^\s*([A-Za-z])\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,([\s\S]*)$/.exec(resto);
        if (!p) throw new ErroEtiqueta("Comando de imagem (^GF) incompleto. Baixe o arquivo novamente.");
        const tipo = p[1].toUpperCase();
        if (tipo !== "A")
          throw new ErroEtiqueta("Este arquivo usa imagem em formato binário (^GF" + tipo + "), que o site ainda não abre.");
        // Fora de ^XA ... ^XZ a imagem não é impressa: nem decodifica.
        if (!atual) break;
        // c = total de bytes da imagem (largura x altura); b é o que foi transmitido.
        reservar(p[3]);
        posicionar(await decodificarImagem({ total: p[3], porLinha: p[4], dados: p[5] }));
        break;
      }
      case "XG": {
        if (!atual) break; // fora de ^XA ... ^XZ não imprime
        const p = resto.split(",");
        const nome = nomeImagem(p[0]);
        const mx = p[1] == null || p[1].trim() === "" ? 1 : inteiro(p[1], 1);
        const my = p[2] == null || p[2].trim() === "" ? 1 : inteiro(p[2], 1);
        if (mx !== 1 || my !== 1)
          throw new ErroEtiqueta("Esta etiqueta amplia a imagem (^XG com ampliação diferente de 1), o que o site ainda não faz.");
        const img = guardadas.get(nome);
        if (!img) throw new ErroEtiqueta("A etiqueta chama uma imagem que não está no arquivo. Baixe o arquivo novamente.");
        posicionar(img);
        break;
      }
      case "ID": {
        // Apaga imagem guardada (aceita * e ? como curinga, sem RegExp montada com dados do arquivo).
        contarComandoImagem();
        const alvo = nomeImagem(resto.split(",")[0], true);
        if (/[*?]/.test(alvo)) {
          for (const k of [...guardadas.keys()]) if (casaCuringa(alvo, k)) guardadas.delete(k);
        } else guardadas.delete(alvo);
        break;
      }
      default:
        if (!IGNORADOS.has(cod)) desconhecidos.add("^" + cod);
    }
  }

  if (atual && atual.partes.length) {
    avisos.add("O arquivo terminou sem ^XZ; a última etiqueta foi aberta mesmo assim.");
    fechar();
  }
  if (!etiquetas.length) throw new ErroEtiqueta(MSG_NENHUMA);
  if (desconhecidos.size) avisos.add("Comandos ignorados: " + [...desconhecidos].join(", ") + ".");
  return { etiquetas, avisos: [...avisos] };
}
  return { ErroEtiqueta, MAX_ETIQUETAS, MAX_ARQUIVO, MAX_IMAGENS_BYTES, MAX_PARTES, MAX_NOME, MAX_GUARDADAS, MAX_COMANDOS_IMAGEM, CUSTO_MINIMO_IMAGEM, MSG_NENHUMA, MSG_COMANDOS, MSG_MUITAS, MSG_ARQUIVO_GRANDE, casaCuringa, dpiPorLargura, lerZpl };
})();

// ---- js/bitmap.js ----
modulos.bitmap = (function () {
// Monta a etiqueta em bitmap 1-bit, na resolução nativa (1 ponto do ZPL = 1 pixel).
// Nunca reamostra: só posiciona, gira 180° (^POI) e, se a tinta não couber, corta.
// Módulo puro: sem DOM, roda no Node e no navegador.
//
// A página é guardada EMPACOTADA (8 pontos por byte, MSB primeiro, 1 = preto) em
// `linhas` / `porLinha`: 300 etiquetas de 800 x 1200 ocupam 36 MiB, e não 288 MiB.
// `px` (1 byte por ponto) continua disponível como propriedade derivada, não
// enumerável e cara: cada leitura desempacota a página inteira e nada fica guardado.

const { ErroEtiqueta } = modulos.imagem;

const PONTOS_POR_MM = { 203: 8, 300: 12, 600: 24 };
const MAX_PONTOS = 4096;
const MAX_PARTES = 64;
// Orçamento de memória das páginas montadas (bytes empacotados) em montarTodas.
// 300 páginas a 300 dpi (1200 x 1800) = 77 MiB cabem; 300 a 600 dpi (311 MiB) não.
const ORCAMENTO_PAGINAS = 96 * 1024 * 1024;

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
function tintaDaImagem(img) {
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
function tamanhoPagina(dpi, { larguraMm = 100, alturaMm = 150 } = {}) {
  const pontosPorMm = PONTOS_POR_MM[dpi];
  if (!pontosPorMm) throw new ErroEtiqueta("Resolução da etiqueta não suportada (" + dpi + " dpi).");
  const largura = Math.round(larguraMm * pontosPorMm);
  const altura = Math.round(alturaMm * pontosPorMm);
  if (!(largura > 0 && altura > 0 && largura <= MAX_PONTOS && altura <= MAX_PONTOS))
    throw new ErroEtiqueta("Tamanho de papel inválido.");
  return { largura, altura, pontosPorMm };
}

function montarEtiqueta(etiqueta, opcoes = {}) {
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
function pixels(pagina) {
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
function montarTodas(etiquetas, opcoes = {}) {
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
function paraLinhas1bit(bitmap) {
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
  return { PONTOS_POR_MM, MAX_PONTOS, MAX_PARTES, ORCAMENTO_PAGINAS, tintaDaImagem, tamanhoPagina, montarEtiqueta, pixels, montarTodas, paraLinhas1bit };
})();

// ---- js/pdf.js ----
modulos.pdf = (function () {
// PDF 1.4 com uma etiqueta por página, imagem 1-bit sem suavização.
// O tamanho de cada página sai do PRÓPRIO bitmap (pontos ÷ pontos por mm → mm → pontos PDF),
// então a imagem ocupa a página inteira sem esticar: 800 x 1200 a 8 pontos/mm = 100 x 150 mm.
// O driver recebe "preto e branco em 100 x 150 mm", sem cinza para pontilhar.
// Módulo puro: sem DOM, roda no Node e no navegador. Determinístico (sem data).

const { ErroEtiqueta } = modulos.imagem;
const { paraLinhas1bit } = modulos.bitmap;

const codificador = new TextEncoder();
const MSG_INTERNO = "Não foi possível gerar o PDF. Tente de novo.";

// Número em pontos PDF com até 4 casas, sem zeros sobrando ("283.4646", "425.1969").
function num(v) {
  return v.toFixed(4).replace(/\.?0+$/, "");
}

// Tamanho físico da página em pontos PDF (1/72 pol), a partir do bitmap.
function tamanhoPdf(bm) {
  if (!(bm && bm.largura > 0 && bm.altura > 0 && bm.pontosPorMm > 0))
    throw new ErroEtiqueta("Etiqueta sem tamanho físico; não dá para gerar o PDF.");
  return { L: num(bm.largura / bm.pontosPorMm * 72 / 25.4), A: num(bm.altura / bm.pontosPorMm * 72 / 25.4) };
}

// Exportada para o PNG da impressão (js/png.js), que usa o mesmo formato zlib.
async function deflate(bytes) {
  // "deflate" do CompressionStream é o formato zlib, que é o que /FlateDecode espera.
  // Escreve direto no stream (sem Blob, que guardaria uma cópia de cada página).
  const cs = new CompressionStream("deflate");
  const escritor = cs.writable.getWriter();
  escritor.write(bytes).catch(() => {});
  escritor.close().catch(() => {});
  const leitor = cs.readable.getReader();
  const pedacos = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    pedacos.push(value);
    total += value.length;
  }
  const saida = new Uint8Array(total);
  let o = 0;
  for (const p of pedacos) { saida.set(p, o); o += p.length; }
  return saida;
}

async function gerarPdf(bitmaps) {
  try {
    return await gerarInterno(bitmaps);
  } catch (e) {
    if (e instanceof ErroEtiqueta) throw e;
    throw new ErroEtiqueta(MSG_INTERNO);
  }
}

async function gerarInterno(bitmaps) {
  if (!bitmaps || !bitmaps.length) throw new ErroEtiqueta("Nenhuma etiqueta para gerar o PDF.");
  const tamanhos = bitmaps.map(tamanhoPdf);

  // Numeração: 1 catálogo, 2 páginas, depois conteúdos (um por tamanho), imagens e páginas.
  let proximo = 3;
  const conteudos = new Map(); // "L A" -> número do objeto (igual para páginas do mesmo tamanho)
  for (const { L, A } of tamanhos) if (!conteudos.has(L + " " + A)) conteudos.set(L + " " + A, proximo++);
  const imagens = new Map(); // bitmap -> número do objeto (cópias de ^PQ reaproveitam)
  for (const bm of bitmaps) if (!imagens.has(bm)) imagens.set(bm, proximo++);
  const paginas = bitmaps.map(() => proximo++);
  const total = proximo; // /Size = maior número + 1

  const partes = [];
  const offsets = new Array(total).fill(0);
  let pos = 0;
  const escrever = dado => {
    const b = typeof dado === "string" ? codificador.encode(dado) : dado;
    partes.push(b);
    pos += b.length;
  };
  const objeto = (n, corpo) => { offsets[n] = pos; escrever(n + " 0 obj\n" + corpo + "\nendobj\n"); };
  const objetoStream = (n, dicionario, dados) => {
    offsets[n] = pos;
    escrever(n + " 0 obj\n<< " + dicionario + (dicionario ? " " : "") + "/Length " + dados.length + " >>\nstream\n");
    escrever(dados);
    escrever("\nendstream\nendobj\n");
  };

  // Comentário binário logo após o cabeçalho: avisa que o arquivo tem bytes não-texto.
  escrever("%PDF-1.4\n");
  escrever(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  objeto(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objeto(2, "<< /Type /Pages /Kids [" + paginas.map(n => n + " 0 R").join(" ") + "] /Count " + paginas.length + " >>");
  // 0 g = preto; a matriz estica a imagem (1 x 1 unidade) para a página inteira.
  for (const [chave, n] of conteudos) {
    const [L, A] = chave.split(" ");
    objetoStream(n, "", codificador.encode("q 0 g " + L + " 0 0 " + A + " 0 0 cm /Im0 Do Q"));
  }

  for (const [bm, n] of imagens) {
    const { bytes } = paraLinhas1bit(bm);
    // ImageMask: bit pinta com a cor atual; /Decode [1 0] faz o bit 1 (preto) pintar.
    objetoStream(n,
      "/Type /XObject /Subtype /Image /Width " + bm.largura + " /Height " + bm.altura +
      " /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Interpolate false /Filter /FlateDecode",
      await deflate(bytes));
  }

  bitmaps.forEach((bm, i) => {
    const { L, A } = tamanhos[i];
    objeto(paginas[i],
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + L + " " + A + "]" +
      " /Resources << /XObject << /Im0 " + imagens.get(bm) + " 0 R >> >> /Contents " + conteudos.get(L + " " + A) + " 0 R >>");
  });

  const inicioXref = pos;
  let xref = "xref\n0 " + total + "\n0000000000 65535 f \n";
  for (let n = 1; n < total; n++) xref += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
  escrever(xref + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + inicioXref + "\n%%EOF\n");

  const saida = new Uint8Array(pos);
  let o = 0;
  for (const b of partes) { saida.set(b, o); o += b.length; }
  return saida;
}
  return { tamanhoPdf, deflate, gerarPdf };
})();

// ---- js/png.js ----
modulos.png = (function () {
// PNG 1-bit de uma página montada, para a prévia e para a impressão pelo navegador.
// A imagem tem EXATAMENTE os pontos da página (800 x 1200 em 203 dpi, 1200 x 1800 em
// 300 dpi): nada é reamostrado aqui. Quem ajusta ao papel é o CSS de impressão
// (100 x 150 mm), pelo tamanho físico.
//
// Paleta de 2 cores (índice 0 = branco, 1 = preto), então as linhas empacotadas da
// página (MSB primeiro, 1 = preto) entram direto, sem conversão.
// Módulo puro: sem DOM, roda no Node e no navegador. Determinístico.

const { ErroEtiqueta } = modulos.imagem;
const { deflate } = modulos.pdf;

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

function crc32(bytes) {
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

async function gerarPng(pagina) {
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
  return { crc32, gerarPng };
})();

// ---- js/tela.js ----
modulos.tela = (function () {
// Tela do conversor (conversor.html): o ÚNICO módulo que toca DOM.
// Lê os arquivos no próprio navegador, mostra a prévia, imprime e baixa o PDF.
//
// Privacidade: o conteúdo do arquivo nunca sai daqui. Nada de rede (a CSP do
// conversor nem tem connect-src). A única mensagem para a moldura é a ALTURA do
// conversor, um número inteiro, para ela ajustar o iframe.
//
// Este arquivo é módulo ES (como o resto de js/), mas o navegador carrega a versão
// montada em js/conversor.js (script clássico; ver ferramentas/montar.js).

const { lerZpl, ErroEtiqueta, MAX_ETIQUETAS, MAX_ARQUIVO, MSG_MUITAS, MSG_ARQUIVO_GRANDE } = modulos.zpl;
const { montarTodas, ORCAMENTO_PAGINAS } = modulos.bitmap;
const { gerarPdf } = modulos.pdf;
const { gerarPng } = modulos.png;

const MSG_GENERICA = "Não foi possível ler o arquivo. Baixe o arquivo novamente e tente de novo.";
const MSG_NAVEGADOR = "Este navegador é antigo demais para o conversor. Atualize o navegador (Chrome, Edge, Firefox ou Safari) e abra a página de novo.";
const MSG_DIRETO = "Esta parte do site funciona dentro da página inicial do Etiqueta Térmica Fácil.";
const MSG_ARQUIVOS = "Escolha no máximo 50 arquivos de uma vez.";
const MSG_MEMORIA = "Etiquetas demais para abrir de uma vez. Divida em arquivos menores.";
const MAX_ARQUIVOS = 50;
const PREVIA_LOTE = 24;       // prévias por vez: 300 etiquetas no celular não viram 300 imagens de uma vez
const ALTURA_MIN = 300;       // limites que a moldura aceita
const ALTURA_MAX = 20000;
const NOME_PDF = "etiquetas-termica-facil.pdf";

const $ = id => document.getElementById(id);
const corpo = document.body;
const raiz = $("raiz");
const entrada = $("arquivo");
const statusVoz = $("status");

const ETAPAS = {
  vazio: { atual: 1, feitas: 0 },
  carregando: { atual: 1, feitas: 0 },
  erro: { atual: 1, feitas: 0 },
  pronto: { atual: 2, feitas: 1 },
  impresso: { atual: 3, feitas: 2 },
};

let estado = "vazio";
let geracao = 0;      // cada leitura nova invalida a anterior (arquivo trocado no meio)
let sessao = null;    // { paginas, urls: Map(pagina -> blob:), pdf: Promise, mostradas, urlPdf }

function marcarEtapas(chave) {
  const e = ETAPAS[chave];
  for (const li of document.querySelectorAll(".trilha li")) {
    const n = Number(li.getAttribute("data-etapa"));
    li.classList.toggle("feita", n <= e.feitas);
    li.classList.toggle("atual", n === e.atual);
    if (n === e.atual) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  }
}

function ir(novo) {
  estado = novo;
  corpo.setAttribute("data-estado", novo);
  for (const s of document.querySelectorAll("[data-estado-de]")) s.hidden = s.getAttribute("data-estado-de") !== novo;
  marcarEtapas(novo);
}

function falar(texto) {
  statusVoz.textContent = texto;
}

function plural(n, um, varios) {
  return n + " " + (n === 1 ? um : varios);
}

// ---------- Leitura ----------

function progresso(feito, total, texto) {
  const pct = total > 0 ? Math.round((feito / total) * 100) : 0;
  const barra = $("progresso");
  barra.setAttribute("aria-valuenow", String(pct));
  barra.setAttribute("aria-valuetext", texto);
  $("progresso-barra").style.width = pct + "%"; // CSSOM: permitido pela CSP (não é estilo embutido)
  $("progresso-texto").textContent = texto;
}

// Deixa o navegador desenhar a barra entre um passo pesado e outro.
const respirar = () => new Promise(r => setTimeout(r, 0));

async function lerArquivos(lista) {
  const arquivos = Array.from(lista || []);
  if (!arquivos.length || estado === "carregando") return;
  const minha = ++geracao;
  descartarSessao();
  ir("carregando");
  falar("Lendo suas etiquetas.");
  progresso(0, 1, "");
  let atual = arquivos.length === 1 ? arquivos[0].name : "";
  const urls = new Map();
  try {
    if (arquivos.length > MAX_ARQUIVOS) throw new ErroEtiqueta(MSG_ARQUIVOS);
    let tamanho = 0;
    for (const a of arquivos) tamanho += a.size;
    if (tamanho > MAX_ARQUIVO) throw new ErroEtiqueta(MSG_ARQUIVO_GRANDE);

    const paginas = [];
    const avisos = new Set();
    const distintas = new Set();
    let bytes = 0;
    for (let i = 0; i < arquivos.length; i++) {
      const arquivo = arquivos[i];
      atual = arquivo.name;
      if (arquivos.length > 1) progresso(i, arquivos.length, "Arquivo " + (i + 1) + " de " + arquivos.length);
      await respirar();
      const texto = await arquivo.text();
      if (minha !== geracao) return;
      const { etiquetas, avisos: novos } = await lerZpl(texto);
      if (minha !== geracao) return;
      if (paginas.length + etiquetas.length > MAX_ETIQUETAS) throw new ErroEtiqueta(MSG_MUITAS);
      // Monta já: as imagens decodificadas do arquivo podem ser liberadas antes do próximo.
      for (const p of montarTodas(etiquetas)) {
        if (!distintas.has(p)) { distintas.add(p); bytes += p.linhas.length; }
        paginas.push(p);
      }
      if (bytes > ORCAMENTO_PAGINAS) throw new ErroEtiqueta(MSG_MEMORIA);
      for (const a of novos) avisos.add(arquivos.length > 1 ? arquivo.name + ": " + a : a);
    }
    atual = arquivos.length === 1 ? arquivos[0].name : "";

    // Uma imagem PNG 1-bit por página distinta (cópias de ^PQ usam a mesma).
    for (let i = 0; i < paginas.length; i++) {
      progresso(i, paginas.length, (i + 1) + " de " + plural(paginas.length, "etiqueta", "etiquetas"));
      const p = paginas[i];
      if (urls.has(p)) continue;
      const png = await gerarPng(p);
      if (minha !== geracao) { revogar(urls); return; }
      urls.set(p, URL.createObjectURL(new Blob([png], { type: "image/png" })));
      if (i % 8 === 7) await respirar();
    }

    const pdf = gerarPdf(paginas);
    pdf.catch(() => {}); // o erro aparece quando a pessoa clicar em Baixar PDF
    sessao = { paginas, urls, pdf, mostradas: 0, urlPdf: null };
    mostrarPronto(arquivos.map(a => a.name), [...avisos]);
  } catch (e) {
    revogar(urls);
    if (minha !== geracao) return;
    mostrarErro(mensagemDe(e), atual);
  }
}

function mensagemDe(e) {
  return e instanceof ErroEtiqueta && e.message ? e.message : MSG_GENERICA;
}

function revogar(urls) {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}

function descartarSessao() {
  if (sessao) {
    revogar(sessao.urls);
    if (sessao.urlPdf) URL.revokeObjectURL(sessao.urlPdf);
  }
  sessao = null;
  $("grade").replaceChildren();
  $("impressao").replaceChildren();
  $("avisos").replaceChildren();
  $("avisos").hidden = true;
  $("mais-caixa").hidden = true;
  avisoAcao("");
}

// ---------- Estados ----------

function mostrarErro(mensagem, nomeArquivo, comPassos = true) {
  $("erro-mensagem").textContent = mensagem;
  $("erro-nome").textContent = nomeArquivo || "";
  $("erro-arquivo").hidden = !nomeArquivo;
  $("erro-passos").hidden = !comPassos;
  ir("erro");
  falar("");
  $("titulo-erro").focus();
}

function tamanhoCm(p) {
  const cm = v => String(Math.round((v / p.pontosPorMm / 10) * 10) / 10).replace(".", ",");
  return cm(p.largura) + " × " + cm(p.altura) + " cm";
}

function mostrarPronto(nomes, avisos) {
  const n = sessao.paginas.length;
  const texto = plural(n, "etiqueta pronta", "etiquetas prontas");
  $("contagem").textContent = texto;
  $("origem").textContent = nomes.length === 1 ? "do arquivo " : "de " + nomes.length + " arquivos: ";
  const nome = document.createElement("span");
  nome.className = "nome-arquivo";
  nome.textContent = nomes.join(", ");
  $("origem").append(nome);

  const lista = $("avisos");
  for (const a of avisos) {
    const li = document.createElement("li");
    li.textContent = a;
    lista.append(li);
  }
  lista.hidden = avisos.length === 0;

  // Imagens da impressão: todas, na ordem, uma por página. Ficam fora da tela
  // (display: none), então não são desenhadas até a hora de imprimir. Assim o
  // Ctrl+P dentro do conversor também sai certo.
  const imp = $("impressao");
  sessao.paginas.forEach(p => {
    const img = document.createElement("img");
    img.src = sessao.urls.get(p);
    img.alt = "";
    imp.append(img);
  });

  mostrarMaisPrevias();
  ir("pronto");
  falar(texto + ".");
  $("contagem").focus();
}

// Prévia sob demanda: um lote por vez, imagens com carregamento preguiçoso.
// A imagem é o mesmo PNG da impressão, reduzido só pelo CSS da tela.
function mostrarMaisPrevias() {
  const s = sessao;
  const total = s.paginas.length;
  const ate = Math.min(total, s.mostradas + PREVIA_LOTE);
  const grade = $("grade");
  for (let i = s.mostradas; i < ate; i++) {
    const p = s.paginas[i];
    const li = document.createElement("li");
    const fig = document.createElement("figure");
    fig.className = "etiqueta";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.width = p.largura;
    img.height = p.altura;
    img.alt = "Etiqueta " + (i + 1) + " de " + total;
    img.src = s.urls.get(p);
    const leg = document.createElement("figcaption");
    const forte = document.createElement("strong");
    forte.textContent = "Etiqueta " + (i + 1) + " de " + total;
    const medida = document.createElement("span");
    medida.textContent = tamanhoCm(p);
    leg.append(forte, medida);
    fig.append(img, leg);
    li.append(fig);
    grade.append(li);
  }
  s.mostradas = ate;
  const resta = total - ate;
  $("mais-caixa").hidden = resta <= 0;
  if (resta > 0) $("mais").textContent = "Mostrar mais " + plural(Math.min(resta, PREVIA_LOTE), "etiqueta", "etiquetas") + " (" + ate + " de " + total + " na tela)";
}

function avisoAcao(texto, falhou = false) {
  const el = $("aviso-acao");
  el.textContent = texto;
  el.classList.toggle("falhou", falhou);
}

function limpar() {
  geracao++;
  descartarSessao();
  ir("vazio");
  falar("");
  $("escolher").focus();
}

// ---------- Imprimir e baixar ----------

// Impressão pelo navegador: imagens 1-bit nativas em 100 x 150 mm (ver css/conversor.css).
// O Baixar PDF é o caminho de melhor qualidade até a Fase 5 decidir (o PDF leva a imagem
// 1-bit com /Interpolate false; a impressão do navegador depende do driver).
async function imprimir() {
  if (!sessao) return;
  const imagens = Array.from($("impressao").querySelectorAll("img"));
  await Promise.all(imagens.map(img => (img.complete ? null : new Promise(r => {
    img.addEventListener("load", r, { once: true });
    img.addEventListener("error", r, { once: true });
  }))));
  marcarEtapas("impresso");
  window.print();
}

async function baixarPdf() {
  const s = sessao;
  if (!s) return;
  avisoAcao("Preparando o PDF…");
  try {
    const bytes = await s.pdf;
    if (s !== sessao) return;
    if (!s.urlPdf) s.urlPdf = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = s.urlPdf;
    a.download = NOME_PDF;
    a.hidden = true;
    corpo.append(a);
    a.click();
    a.remove();
    // A URL fica viva enquanto as etiquetas estiverem na tela (revogada no Limpar ou
    // na próxima leitura): revogar logo depois do clique pode cortar o download.
    marcarEtapas("impresso");
    avisoAcao("PDF baixado: " + NOME_PDF + ". Imprima em 100 × 150 mm, escala Personalizado: 100%.");
  } catch (e) {
    if (s === sessao) avisoAcao(mensagemDe(e), true);
  }
}

// ---------- Altura para a moldura (único dado que sai do conversor) ----------

// Arredondada para cima em múltiplos de 100 px: a moldura fica sabendo menos sobre o
// conteúdo (canal lateral). Sobra no máximo 99 px de branco no fim do conversor.
let ultimaAltura = 0;
function avisarAltura() {
  if (window.parent === window) return;
  const altura = Math.min(ALTURA_MAX, Math.max(ALTURA_MIN, Math.ceil(raiz.getBoundingClientRect().height / 100) * 100));
  if (altura === ultimaAltura) return;
  ultimaAltura = altura;
  window.parent.postMessage({ tipo: "altura", valor: altura }, "*");
}

// ---------- Eventos ----------

function temArquivos(ev) {
  return !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files");
}

function iniciar() {
  if (typeof ResizeObserver === "function") new ResizeObserver(avisarAltura).observe(raiz);
  window.addEventListener("load", avisarAltura);
  avisarAltura();

  ir("vazio");
  // Fora do iframe sandbox (conversor.html aberto direto) a origem não é opaca e a
  // proteção da moldura não vale: não liga nada e manda para a página inicial.
  if (self.origin !== "null") {
    entrada.remove();
    $("titulo-erro").textContent = "Abra o conversor pela página inicial";
    $("erro-link").hidden = false;
    mostrarErro(MSG_DIRETO, "", false);
    return;
  }
  if (typeof CompressionStream !== "function" || typeof DecompressionStream !== "function" || typeof Blob !== "function" || !URL.createObjectURL) {
    $("titulo-erro").textContent = "Atualize o navegador";
    mostrarErro(MSG_NAVEGADOR, "", false);
    return;
  }

  document.addEventListener("click", ev => {
    if (estado === "carregando") return;
    if (ev.target.closest("[data-abrir-arquivo]") || ev.target.closest("#zona")) entrada.click();
  });
  entrada.addEventListener("change", () => {
    const arquivos = Array.from(entrada.files || []);
    entrada.value = ""; // permite escolher o mesmo arquivo de novo
    lerArquivos(arquivos);
  });
  $("limpar").addEventListener("click", limpar);
  $("imprimir").addEventListener("click", imprimir);
  $("baixar-pdf").addEventListener("click", baixarPdf);
  $("mais").addEventListener("click", mostrarMaisPrevias);

  // Arrastar e soltar em qualquer ponto do conversor.
  let profundidade = 0;
  const parar = () => { profundidade = 0; corpo.classList.remove("arrastando"); };
  document.addEventListener("dragenter", ev => {
    if (!temArquivos(ev)) return;
    ev.preventDefault();
    profundidade++;
    if (estado !== "carregando") corpo.classList.add("arrastando");
  });
  document.addEventListener("dragover", ev => {
    if (!temArquivos(ev)) return;
    ev.preventDefault(); // sem isso o navegador abre o arquivo no lugar da página
    ev.dataTransfer.dropEffect = estado === "carregando" ? "none" : "copy";
  });
  document.addEventListener("dragleave", ev => {
    if (!temArquivos(ev)) return;
    if (--profundidade <= 0) parar();
  });
  document.addEventListener("drop", ev => {
    if (!ev.dataTransfer) return;
    ev.preventDefault();
    parar();
    if (estado !== "carregando" && ev.dataTransfer.files && ev.dataTransfer.files.length) lerArquivos(ev.dataTransfer.files);
  });
}

iniciar();
  return {  };
})();

})();
