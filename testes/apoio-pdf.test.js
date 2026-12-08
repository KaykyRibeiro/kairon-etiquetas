// Sanidade do validador de PDF (testes/apoio/pdf.js): ele aceita um PDF mínimo correto,
// devolve os bytes da imagem e a matriz cm, e RECUSA cada defeito estrutural.
// Não depende do motor: o PDF é montado à mão aqui.

import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { lerPdf } from "./apoio/pdf.js";

// PDF mínimo: 1 página 100 x 150 mm com uma máscara 16 x 2 cobrindo a página.
function montarPdf(op = {}) {
  const img = Uint8Array.from([0xff, 0x00, 0x80, 0x01]);
  const z = deflateSync(img);
  const conteudo = op.conteudo ?? "q 0 g 283.4646 0 0 425.1969 0 0 cm /Im0 Do Q\n";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 283.4646 425.1969] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>",
    [`<< /Type /XObject /Subtype /Image /Width 16 /Height 2 /ImageMask true /BitsPerComponent 1 /Decode [1 0] /Interpolate ${op.interpolate ?? "false"} /Filter /FlateDecode /Length ${z.length} >>`, z],
    [`<< /Length ${conteudo.length} >>`, Buffer.from(conteudo, "latin1")],
  ];
  const partes = [];
  let off = 0;
  const put = x => { const b = typeof x === "string" ? Buffer.from(x, "latin1") : Buffer.from(x); partes.push(b); off += b.length; };
  put("%PDF-1.4\n");
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(off);
    if (Array.isArray(o)) { put(`${i + 1} 0 obj\n${o[0]}\nstream\n`); put(o[1]); put("\nendstream\nendobj\n"); }
    else put(`${i + 1} 0 obj\n${o}\nendobj\n`);
  });
  if (op.offsetErrado) offs[2] += 1;
  const xref = off + (op.startxrefErrado ? 3 : 0);
  put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
  put(`trailer\n<< /Size ${op.size ?? objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n${op.semEof ? "" : "%%EOF\n"}`);
  return new Uint8Array(Buffer.concat(partes));
}

test("validador PDF: aceita PDF mínimo e extrai página, imagem e cm", () => {
  const pdf = lerPdf(montarPdf());
  assert.equal(pdf.versao, "1.4");
  assert.equal(pdf.paginas.length, 1);
  const pg = pdf.paginas[0];
  assert.deepEqual(pg.mediaBox, [0, 0, 283.4646, 425.1969]);
  assert.deepEqual(pg.desenhos, [{ nome: "Im0", imagem: 4, cm: [283.4646, 0, 0, 425.1969, 0, 0], cinza: 0 }]);
  const img = pdf.imagens.get(4);
  assert.deepEqual([img.Width, img.Height, img.BitsPerComponent, img.ImageMask, img.Interpolate], [16, 2, 1, true, false]);
  assert.deepEqual(img.Decode, [1, 0]);
  assert.deepEqual(img.Filter, ["FlateDecode"]);
  assert.deepEqual([...img.bytes], [0xff, 0x00, 0x80, 0x01]);
});

test("validador PDF: compõe cm aninhados e lê Interpolate true", () => {
  const pdf = lerPdf(montarPdf({ conteudo: "q 2 0 0 2 0 0 cm q 0 g 10 0 0 20 5 7 cm /Im0 Do Q Q\n", interpolate: "true" }));
  assert.deepEqual(pdf.paginas[0].desenhos[0].cm, [20, 0, 0, 40, 10, 14]);
  assert.equal(pdf.imagens.get(4).Interpolate, true);
});

test("validador PDF: recusa offset da xref errado, startxref errado, /Size errado, sem %%EOF, q sem Q", () => {
  assert.throws(() => lerPdf(montarPdf({ offsetErrado: true })), /Offset da xref do objeto 3/);
  assert.throws(() => lerPdf(montarPdf({ startxrefErrado: true })), /startxref .* não aponta para "xref"/);
  assert.throws(() => lerPdf(montarPdf({ size: 9 })), /\/Size do trailer/);
  assert.throws(() => lerPdf(montarPdf({ semEof: true })), /%%EOF/);
  assert.throws(() => lerPdf(montarPdf({ conteudo: "q 0 g 1 0 0 1 0 0 cm /Im0 Do\n" })), /"q" sem "Q"/);
  assert.throws(() => lerPdf(new TextEncoder().encode("não é pdf")), /%PDF-/);
});
