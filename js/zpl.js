// ZPL -> lista de etiquetas (só etiquetas em formato de imagem: ^GF e ~DG/^XG).
// Módulo puro: sem DOM, roda no Node e no navegador.

import { ErroEtiqueta, decodificarImagem } from "./imagem.js";

export { ErroEtiqueta };

export const MAX_ETIQUETAS = 300;
export const MAX_ARQUIVO = 64 * 1024 * 1024;       // caracteres do arquivo
// Soma das imagens decodificadas. 300 etiquetas Shopee a 203 dpi = 36 MiB; a 300 dpi
// (1224 x 1827) = 80 MiB. 96 MiB cobre os dois casos legítimos com folga pequena.
export const MAX_IMAGENS_BYTES = 96 * 1024 * 1024;
export const MAX_PARTES = 64;     // imagens (^GF/^XG) por etiqueta
export const MAX_NOME = 64;       // caracteres do nome de imagem guardada
export const MAX_GUARDADAS = 512; // imagens guardadas (~DG) ao mesmo tempo
// ~DG + ^ID por arquivo. A Shopee usa 2 por etiqueta (600 em 300 etiquetas); o limite
// impede o custo quadrático de milhares de ^ID com curinga sobre milhares de imagens.
export const MAX_COMANDOS_IMAGEM = 4096;
export const CUSTO_MINIMO_IMAGEM = 1024; // bytes contados por imagem, mesmo minúscula

export const MSG_NENHUMA = "Nenhuma etiqueta encontrada. Confira se é o arquivo .txt da etiqueta.";
export const MSG_COMANDOS =
  "Este ZPL é desenhado por comandos (texto/código de barras). Por enquanto o Kairon só abre etiquetas em formato de imagem, como as da Shopee.";
export const MSG_MUITAS = "O arquivo tem mais de " + MAX_ETIQUETAS + " etiquetas. Divida em arquivos menores.";
export const MSG_ARQUIVO_GRANDE = "O arquivo é grande demais para abrir com segurança.";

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
export function casaCuringa(padrao, nome) {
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
export function dpiPorLargura(pontos) {
  if (pontos <= 900) return 203;
  if (pontos <= 1400) return 300;
  return 600;
}

// Larguras típicas de etiqueta 100 mm / 4 pol em cada resolução: fora disso o palpite é incerto.
function larguraTipica(pontos) {
  return (pontos >= 760 && pontos <= 840) || (pontos >= 1150 && pontos <= 1240) || (pontos >= 2300 && pontos <= 2480);
}

export async function lerZpl(texto, { dpi } = {}) {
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
        throw new ErroEtiqueta("Este arquivo usa um formato de fonte ou imagem que o Kairon ainda não abre.");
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
          throw new ErroEtiqueta("Este arquivo usa imagem em formato binário (^GF" + tipo + "), que o Kairon ainda não abre.");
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
          throw new ErroEtiqueta("Esta etiqueta amplia a imagem (^XG com ampliação diferente de 1), o que o Kairon ainda não faz.");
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
