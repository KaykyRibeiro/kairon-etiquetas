// Bitmap 1-bit simples para testes (puro, sem dependência).
// Formato: { largura, altura, px: Uint8Array(largura * altura) }, 1 = preto, 0 = branco.
// Índice do ponto (x, y) = y * largura + x.

export function criarBitmap(largura, altura) {
  if (!(Number.isInteger(largura) && Number.isInteger(altura) && largura > 0 && altura > 0))
    throw new Error("Dimensões inválidas: " + largura + " x " + altura);
  return { largura, altura, px: new Uint8Array(largura * altura) };
}

// Pinta um ponto (cor 1 = preto, 0 = branco). Fora da área é ignorado.
export function pintar(bm, x, y, cor = 1) {
  if (x < 0 || y < 0 || x >= bm.largura || y >= bm.altura) return;
  bm.px[y * bm.largura + x] = cor ? 1 : 0;
}

// Lê um ponto (fora da área conta como branco).
export function ponto(bm, x, y) {
  if (x < 0 || y < 0 || x >= bm.largura || y >= bm.altura) return 0;
  return bm.px[y * bm.largura + x];
}

// Retângulo cheio com canto superior esquerdo em (x, y), largura l e altura a.
export function retangulo(bm, x, y, l, a, cor = 1) {
  for (let yy = y; yy < y + a; yy++)
    for (let xx = x; xx < x + l; xx++) pintar(bm, xx, yy, cor);
}

// Copia o bitmap `origem` para dentro de `destino` em (x, y) (só os pontos pretos).
export function colar(destino, origem, x, y) {
  for (let yy = 0; yy < origem.altura; yy++)
    for (let xx = 0; xx < origem.largura; xx++)
      if (origem.px[yy * origem.largura + xx]) pintar(destino, x + xx, y + yy);
}

// Compara pixel a pixel. Tamanhos diferentes: nunca iguais (diferentes = -1).
export function compararPixels(a, b) {
  if (a.largura !== b.largura || a.altura !== b.altura)
    return { iguais: false, diferentes: -1, total: Math.max(a.px.length, b.px.length) };
  let diferentes = 0;
  for (let i = 0; i < a.px.length; i++) if ((a.px[i] ? 1 : 0) !== (b.px[i] ? 1 : 0)) diferentes++;
  return { iguais: diferentes === 0, diferentes, total: a.px.length };
}

// Caixa que contém todos os pontos pretos, ou null se o bitmap está em branco.
export function caixaTinta(bm) {
  let x0 = bm.largura, y0 = bm.altura, x1 = -1, y1 = -1;
  for (let y = 0; y < bm.altura; y++)
    for (let x = 0; x < bm.largura; x++)
      if (bm.px[y * bm.largura + x]) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

// PBM texto (P1), uma linha do arquivo por linha do bitmap. Para abrir em GIMP/IrfanView.
export function paraPBM(bm, comentario = "") {
  const partes = ["P1\n"];
  if (comentario) partes.push("# " + comentario.replace(/\n/g, " ") + "\n");
  partes.push(bm.largura + " " + bm.altura + "\n");
  for (let y = 0; y < bm.altura; y++) {
    let s = "";
    for (let x = 0; x < bm.largura; x++) s += bm.px[y * bm.largura + x] ? "1" : "0";
    partes.push(s + "\n");
  }
  return partes.join("");
}

// Empacota em bytes como o ZPL espera: bit mais significativo primeiro,
// cada linha completada com zero até fechar o byte.
export function empacotarLinhas(bm) {
  const porLinha = Math.ceil(bm.largura / 8);
  const bytes = new Uint8Array(porLinha * bm.altura);
  for (let y = 0; y < bm.altura; y++)
    for (let x = 0; x < bm.largura; x++)
      if (bm.px[y * bm.largura + x]) bytes[y * porLinha + (x >> 3)] |= 0x80 >> (x & 7);
  return { bytes, porLinha };
}

// Inverso de empacotarLinhas. `largura` padrão = porLinha * 8.
export function desempacotarLinhas(bytes, porLinha, largura = porLinha * 8) {
  const altura = bytes.length / porLinha;
  if (!Number.isInteger(altura)) throw new Error("Total de bytes não é múltiplo de bytes por linha.");
  const bm = criarBitmap(largura, altura);
  for (let y = 0; y < altura; y++)
    for (let x = 0; x < largura; x++)
      if (bytes[y * porLinha + (x >> 3)] & (0x80 >> (x & 7))) bm.px[y * largura + x] = 1;
  return bm;
}
