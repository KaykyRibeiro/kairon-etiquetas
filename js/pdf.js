// PDF 1.4 com uma etiqueta por página, imagem 1-bit sem suavização.
// O tamanho de cada página sai do PRÓPRIO bitmap (pontos ÷ pontos por mm → mm → pontos PDF),
// então a imagem ocupa a página inteira sem esticar: 800 x 1200 a 8 pontos/mm = 100 x 150 mm.
// O driver recebe "preto e branco em 100 x 150 mm", sem cinza para pontilhar.
// Módulo puro: sem DOM, roda no Node e no navegador. Determinístico (sem data).

import { ErroEtiqueta } from "./imagem.js";
import { paraLinhas1bit } from "./bitmap.js";

const codificador = new TextEncoder();
const MSG_INTERNO = "Não foi possível gerar o PDF. Tente de novo.";

// Número em pontos PDF com até 4 casas, sem zeros sobrando ("283.4646", "425.1969").
function num(v) {
  return v.toFixed(4).replace(/\.?0+$/, "");
}

// Tamanho físico da página em pontos PDF (1/72 pol), a partir do bitmap.
export function tamanhoPdf(bm) {
  if (!(bm && bm.largura > 0 && bm.altura > 0 && bm.pontosPorMm > 0))
    throw new ErroEtiqueta("Etiqueta sem tamanho físico; não dá para gerar o PDF.");
  return { L: num(bm.largura / bm.pontosPorMm * 72 / 25.4), A: num(bm.altura / bm.pontosPorMm * 72 / 25.4) };
}

// Exportada para o PNG da impressão (js/png.js), que usa o mesmo formato zlib.
export async function deflate(bytes) {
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

export async function gerarPdf(bitmaps) {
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
