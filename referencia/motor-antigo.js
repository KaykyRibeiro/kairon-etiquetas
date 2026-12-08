// Motor do index.html ORIGINAL ("Quark Etiquetas"), extraído SEM correções.
// Serve só para diagnóstico: os testes usam isto para reproduzir o defeito
// exatamente como ele acontece hoje. Não usar no site.
// Origem: referencia/index.html (linhas 72-240). Lógica, limites e mensagens iguais.

// Etiqueta 100 x 150 mm a 203 dpi (8 pontos por mm)
export const LARG = 800, ALT = 1200;
const MAX_BYTES = 4 * 1024 * 1024;   // por imagem
const MAX_ETIQUETAS = 300;

export function base64ParaBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function inflar(bytes, limite) {
  const leitor = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
  const out = new Uint8Array(limite);
  let n = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    if (n + value.length > limite) throw new Error("Imagem maior do que o arquivo declara.");
    out.set(value, n);
    n += value.length;
  }
  if (n !== limite) throw new Error("Imagem incompleta. Baixe o arquivo novamente.");
  return out;
}

// Hexadecimal com a compressão do ZPL (G-Y, g-z, vírgula, ! e :)
export function hexZpl(texto, total, porLinha) {
  const nib = porLinha * 2;
  const out = new Uint8Array(total);
  let linha = "", anterior = "0".repeat(nib), pos = 0, rep = 0;
  const fecha = () => {
    for (let i = 0; i < porLinha && pos < total; i++) out[pos++] = parseInt(linha.substr(i * 2, 2), 16);
    anterior = linha;
    linha = "";
  };
  for (const c of texto) {
    if (pos >= total) break;
    if (/\s/.test(c)) continue;
    if (c >= "G" && c <= "Y") rep += c.charCodeAt(0) - 70;
    else if (c >= "g" && c <= "z") rep += (c.charCodeAt(0) - 102) * 20;
    else if (c === "," || c === "!") { linha = linha.padEnd(nib, c === "," ? "0" : "F"); rep = 0; fecha(); }
    else if (c === ":") { linha = anterior; rep = 0; fecha(); }
    else if (/[0-9A-Fa-f]/.test(c)) {
      let n = Math.min(rep || 1, total * 2);
      rep = 0;
      while (n > 0 && pos < total) {
        const cabe = Math.min(n, nib - linha.length);
        linha += c.repeat(cabe);
        n -= cabe;
        if (linha.length === nib) fecha();
      }
    } else throw new Error("Formato de imagem não reconhecido.");
  }
  if (pos < total) throw new Error("Imagem incompleta. Baixe o arquivo novamente.");
  return out;
}

export async function lerImagem(total, porLinha, dados) {
  total = Number(total); porLinha = Number(porLinha);
  if (!(total > 0 && porLinha > 0 && total <= MAX_BYTES && porLinha <= 512 && total % porLinha === 0))
    throw new Error("Tamanho de imagem inválido no arquivo.");
  dados = dados.trim();
  const m = /^:(Z64|B64):([A-Za-z0-9+/=\s]+):[0-9A-Fa-f]{1,4}$/.exec(dados);
  let bytes;
  if (m) {
    bytes = base64ParaBytes(m[2].replace(/\s/g, ""));
    if (m[1] === "Z64") bytes = await inflar(bytes, total);
    else if (bytes.length !== total) throw new Error("Imagem incompleta. Baixe o arquivo novamente.");
  } else if (/^:(Z64|B64):/.test(dados)) throw new Error("Imagem incompleta. Baixe o arquivo novamente.");
  else bytes = hexZpl(dados, total, porLinha);
  return { bytes, porLinha, altura: total / porLinha };
}

// Devolve uma lista de etiquetas; cada etiqueta é uma lista de {img, x, y}
export async function lerZpl(texto) {
  const guardadas = new Map();
  const etiquetas = [];
  const nome = s => s.trim().toUpperCase().replace(/^[A-Z]:/, "").replace(/\.GRF$/, "");
  let atual = null, x = 0, y = 0, copias = 1, casaX = 0, casaY = 0;

  // cada comando começa com ^ ou ~
  for (const bruto of texto.split(/(?=[\^~])/)) {
    const cod = bruto.slice(0, 3).toUpperCase();
    const resto = bruto.slice(3);

    if (cod === "~DG") {
      const p = /^([^,]+),(\d+),(\d+),([\s\S]*)$/.exec(resto);
      if (!p) throw new Error("Comando de imagem (~DG) incompleto.");
      guardadas.set(nome(p[1]), await lerImagem(p[2], p[3], p[4]));
    } else if (cod === "^XA") {
      atual = []; x = y = 0; copias = 1;
    } else if (cod === "^XZ") {
      if (atual && atual.length) {
        for (let i = 0; i < copias; i++) {
          etiquetas.push(atual);
          if (etiquetas.length > MAX_ETIQUETAS) throw new Error("Máximo de " + MAX_ETIQUETAS + " etiquetas por vez.");
        }
      }
      atual = null;
    } else if (cod === "^LH") {
      const p = resto.split(","); casaX = parseInt(p[0], 10) || 0; casaY = parseInt(p[1], 10) || 0;
    } else if (cod === "^FO") {
      const p = resto.split(","); x = parseInt(p[0], 10) || 0; y = parseInt(p[1], 10) || 0;
    } else if (cod === "^PQ") {
      copias = Math.max(1, parseInt(resto, 10) || 1);
    } else if (cod === "^XG") {
      const img = guardadas.get(nome(resto.split(",")[0]));
      if (!img) throw new Error("O arquivo chama uma imagem que não está nele.");
      if (atual) atual.push({ img, x: x + casaX, y: y + casaY });
    } else if (cod === "^GF") {
      const p = /^A,\d+,(\d+),(\d+),([\s\S]*)$/i.exec(resto);
      if (!p) throw new Error("Tipo de imagem ^GF ainda não suportado.");
      const img = await lerImagem(p[1], p[2], p[3]);
      if (atual) atual.push({ img, x: x + casaX, y: y + casaY });
    } else if (/^\^(FD|FV|SN|GB|GC|GD|GE|GS|IM|XF)/.test(cod)) {
      // texto, código de barras ou desenho por comando: melhor recusar do que imprimir pela metade
      throw new Error("Este ZPL é desenhado por comandos (texto/código de barras), e esta versão só abre etiquetas em formato de imagem, como a da Shopee.");
    }
  }
  return etiquetas;
}

// Primeira metade de desenhar(): monta o bitmap 1-bit e acha o retângulo com tinta.
export function montarPixels(partes) {
  const w = Math.max(LARG, ...partes.map(p => p.x + p.img.porLinha * 8));
  const h = Math.max(ALT, ...partes.map(p => p.y + p.img.altura));
  if (w > 4096 || h > 4096) throw new Error("Etiqueta grande demais.");

  const px = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (const { img, x, y } of partes) {
    if (x < 0 || y < 0) throw new Error("Posição inválida na etiqueta.");
    for (let l = 0; l < img.altura; l++)
      for (let c = 0; c < img.porLinha * 8; c++)
        if (img.bytes[l * img.porLinha + (c >> 3)] & (128 >> (c & 7))) {
          const cx = x + c, cy = y + l;
          px[cy * w + cx] = 1;
          if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
          if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
        }
  }
  if (x1 < 0) throw new Error("A etiqueta está em branco.");
  return { w, h, px, x0, y0, x1, y1 };
}

// Segunda metade de desenhar(): recorte + drawImage num canvas 800x1200.
//
// SIMULAÇÃO (aproximação do Skia/Chrome, não é o canvas real):
// drawImage com imageSmoothingEnabled=false vira vizinho mais próximo. Para cada
// pixel de destino com centro em (i+0.5, j+0.5) relativo ao retângulo de destino,
// a origem é x0 + floor((i+0.5)*bw/dw), y0 + floor((j+0.5)*bh/dh), presa à borda
// do recorte. Pixels de destino fora do canvas (dx/dy negativos quando escala=1 e
// o recorte passa de 800x1200) são simplesmente cortados, como o canvas faz.
export function desenharAntigo(partes) {
  const { w, px: origem, x0, y0, x1, y1 } = montarPixels(partes);

  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const px = new Uint8Array(LARG * ALT); // 0 = branco (fillRect #fff)

  // Sobra de até 2 mm é aparada nas bordas para manter 1:1 (código de barras intacto).
  // Acima disso, reduz para caber.
  const escala = (bw <= LARG + 16 && bh <= ALT + 16) ? 1 : Math.min(LARG / bw, ALT / bh);
  const dw = Math.round(bw * escala), dh = Math.round(bh * escala);
  const dx = Math.floor((LARG - dw) / 2), dy = Math.floor((ALT - dh) / 2);

  // só os pixels do retângulo de destino que caem dentro do canvas
  const iIni = Math.max(0, -dx), iFim = Math.min(dw, LARG - dx);
  const jIni = Math.max(0, -dy), jFim = Math.min(dh, ALT - dy);
  const colOrigem = new Int32Array(Math.max(0, iFim - iIni));
  for (let i = iIni; i < iFim; i++)
    colOrigem[i - iIni] = x0 + Math.min(bw - 1, Math.floor((i + 0.5) * bw / dw));
  for (let j = jIni; j < jFim; j++) {
    const sy = y0 + Math.min(bh - 1, Math.floor((j + 0.5) * bh / dh));
    const linhaOrigem = sy * w;
    const linhaDestino = (dy + j) * LARG + dx;
    for (let i = iIni; i < iFim; i++)
      if (origem[linhaOrigem + colOrigem[i - iIni]]) px[linhaDestino + i] = 1;
  }
  return { largura: LARG, altura: ALT, px, escala, dw, dh, dx, dy };
}

// Constantes do CSS de impressão original (#etiquetas img em @media print).
export function pngTamanhoImpresso() {
  return { larguraMm: 100, alturaMm: 149.8, pontosLargura: LARG, pontosAltura: ALT };
}
