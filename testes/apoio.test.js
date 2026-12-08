// Testes das ferramentas de apoio (bitmap, codificadores ZPL, calibração, gerador de fixtures).
import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  criarBitmap, pintar, ponto, retangulo, compararPixels, paraPBM,
  empacotarLinhas, desempacotarLinhas, caixaTinta,
} from "./apoio/bitmap.js";
import { hexPuro, hexComprimido, b64, z64, contagem, crc16, crcHex, campoDados, etiquetaGF, etiquetaDGXG } from "./apoio/codificar.js";
import {
  etiquetaCalibracao, code128B, code128Larguras, CODE128_PADROES, FONTE_5X7, TEXTO_CALIBRACAO,
} from "./apoio/calibracao.js";
import { gerarFixtures, bitmapAmostra, bitmapShopee } from "./gerar-fixtures.js";

const PASTA_FIXTURES = fileURLToPath(new URL("./fixtures/", import.meta.url));

// ---------- Decodificador de referência (escrito aqui, independente do motor) ----------
// Segue a descrição do manual ZPL: G..Y = 1..19, g..z = 20..400 (somam), "," = resto 0,
// "!" = resto F, ":" = repete a linha anterior.
function decodificarHexZpl(texto, total, porLinha) {
  const nib = porLinha * 2;
  const linhas = [];
  let linha = "", rep = 0;
  const fecha = () => { linhas.push(linha); linha = ""; };
  for (const c of texto.replace(/\s+/g, "")) {
    if (c >= "G" && c <= "Y") rep += c.charCodeAt(0) - 0x46;
    else if (c >= "g" && c <= "z") rep += (c.charCodeAt(0) - 0x66) * 20;
    else if (c === ",") { linha = linha.padEnd(nib, "0"); rep = 0; fecha(); }
    else if (c === "!") { linha = linha.padEnd(nib, "F"); rep = 0; fecha(); }
    else if (c === ":") {
      if (linha !== "" || linhas.length === 0) throw new Error("':' fora do início de linha");
      linha = linhas[linhas.length - 1]; rep = 0; fecha();
    } else if (/[0-9A-F]/i.test(c)) {
      const n = rep || 1; rep = 0;
      for (let i = 0; i < n; i++) {
        linha += c.toUpperCase();
        if (linha.length === nib) fecha();
      }
    } else throw new Error("caractere inesperado: " + c);
  }
  if (linha !== "") throw new Error("linha incompleta no fim");
  const hex = linhas.join("");
  assert.equal(hex.length, total * 2, "total de bytes decodificado");
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

function decodificarCampo(dados, total, porLinha) {
  const m = /^:(B64|Z64):([^:]*):([0-9A-F]{4})$/.exec(dados);
  if (!m) return decodificarHexZpl(dados, total, porLinha);
  assert.equal(crcHex(m[2]), m[3], "CRC confere");
  const bruto = Buffer.from(m[2], "base64");
  return new Uint8Array(m[1] === "Z64" ? inflateSync(bruto) : bruto);
}

function bitmapAleatorio(l, a, semente) {
  let s = semente >>> 0;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  const bm = criarBitmap(l, a);
  for (let y = 0; y < a; y++) {
    const tipo = rnd();
    if (tipo < 0.15) continue;                                  // linha vazia
    if (tipo < 0.25) { retangulo(bm, 0, y, l, 1); continue; }   // linha cheia
    if (tipo < 0.45 && y > 0) { bm.px.copyWithin(y * l, (y - 1) * l, y * l); continue; } // repetida
    for (let x = 0; x < l; ) {                                  // sequências de tamanhos variados
      const n = 1 + Math.floor(rnd() * rnd() * 900);
      if (rnd() < 0.5) retangulo(bm, x, y, Math.min(n, l - x), 1);
      x += n;
    }
  }
  return bm;
}

// ---------- bitmap.js ----------
test("bitmap: empacotar é MSB primeiro e completa a linha com zero", () => {
  const bm = criarBitmap(10, 2);
  pintar(bm, 0, 0); pintar(bm, 9, 0); pintar(bm, 7, 1);
  const { bytes, porLinha } = empacotarLinhas(bm);
  assert.equal(porLinha, 2);
  assert.deepEqual([...bytes], [0x80, 0x40, 0x01, 0x00]);
  assert.equal(compararPixels(desempacotarLinhas(bytes, porLinha, 10), bm).iguais, true);
});

test("bitmap: compararPixels conta pixels diferentes; tamanho diferente nunca é igual", () => {
  const a = criarBitmap(5, 5), b = criarBitmap(5, 5);
  retangulo(a, 1, 1, 3, 2);
  assert.deepEqual(compararPixels(a, b), { iguais: false, diferentes: 6, total: 25 });
  retangulo(b, 1, 1, 3, 2);
  assert.deepEqual(compararPixels(a, b), { iguais: true, diferentes: 0, total: 25 });
  assert.equal(compararPixels(a, criarBitmap(5, 6)).iguais, false);
});

test("bitmap: paraPBM gera P1 com uma linha por linha do bitmap", () => {
  const bm = criarBitmap(3, 2);
  pintar(bm, 1, 0); pintar(bm, 2, 1);
  assert.equal(paraPBM(bm), "P1\n3 2\n010\n001\n");
});

// ---------- codificar.js ----------
test("contagem: letras G..Y, g..z e soma acima de 400", () => {
  assert.equal(contagem(1), "");
  assert.equal(contagem(2), "H");
  assert.equal(contagem(19), "Y");
  assert.equal(contagem(20), "g");
  assert.equal(contagem(44), "hJ");
  assert.equal(contagem(399), "yY");
  assert.equal(contagem(400), "z");
  assert.equal(contagem(1022), "zzqH"); // 400 + 400 + 220 (q = 11 x 20) + 2
});

test("hexComprimido: casos escritos à mão", () => {
  const linha = hex => Uint8Array.from(Buffer.from(hex, "hex"));
  assert.equal(hexComprimido(linha("00000000"), 4), ",");
  assert.equal(hexComprimido(linha("FFFFFFFF"), 4), "!");
  assert.equal(hexComprimido(linha("80000001"), 4), "8L01");
  assert.equal(hexComprimido(linha("8000000180000001"), 4), "8L01:");
  assert.equal(hexComprimido(linha("0F000000"), 4), "0F,");
  assert.equal(hexComprimido(linha("A5FFFFFF"), 4), "A5!");
});

test("hexComprimido: ida e volta com decodificador de referência, cobrindo G–Y, g–z, ',', '!', ':'", () => {
  const vistos = new Set();
  for (const [l, a, s] of [[8, 4, 1], [203, 40, 2], [800, 60, 3], [1700, 40, 4], [3300, 12, 5]]) {
    const bm = bitmapAleatorio(l, a, s);
    const { bytes, porLinha } = empacotarLinhas(bm);
    const txt = hexComprimido(bytes, porLinha);
    for (const c of txt) vistos.add(c);
    assert.deepEqual(decodificarHexZpl(txt, bytes.length, porLinha), bytes, `ida e volta ${l}x${a}`);
    assert.ok(txt.length < hexPuro(bytes).length || l === 8, "comprimido menor que hex puro");
  }
  // linha montada à mão com sequências de 1..19 e 20..400 (de 20 em 20) para garantir todas as letras
  let linha = "";
  for (let n = 1; n < 20; n++) linha += "A".repeat(n) + "C";
  for (let n = 20; n <= 400; n += 20) linha += "A".repeat(n) + "C";
  if (linha.length % 2) linha += "C";
  const porLinha = linha.length / 2 + 3;
  const hex = linha.padEnd(porLinha * 2, "0") + linha.padEnd(porLinha * 2, "0") + "F".repeat(porLinha * 2);
  const bytes = Uint8Array.from(Buffer.from(hex, "hex"));
  const txt = hexComprimido(bytes, porLinha);
  for (const c of txt) vistos.add(c);
  assert.deepEqual(decodificarHexZpl(txt, bytes.length, porLinha), bytes, "linha com todas as contagens");
  const faltando = [..."GHIJKLMNOPQRSTUVWXYghijklmnopqrstuvwxyz,!:"].filter(c => !vistos.has(c));
  assert.deepEqual(faltando, [], "todos os códigos de compressão foram exercitados");
});

test("hexPuro: 2 dígitos maiúsculos por byte e ida e volta", () => {
  const bytes = Uint8Array.from([0, 1, 0xab, 0xff]);
  assert.equal(hexPuro(bytes), "0001ABFF");
  assert.deepEqual(decodificarHexZpl(hexPuro(bytes), 4, 2), bytes);
});

test("CRC-16-CCITT (XMODEM): valor de verificação padrão", () => {
  assert.equal(crc16("123456789"), 0x31c3);
  assert.equal(crcHex("123456789"), "31C3");
  assert.equal(crcHex(""), "0000");
});

test("B64 e Z64: ida e volta com node:zlib e CRC correto", () => {
  const bm = bitmapAleatorio(816, 100, 7);
  const { bytes, porLinha } = empacotarLinhas(bm);
  for (const campo of [b64(bytes), z64(bytes)]) {
    assert.match(campo, /^:(B64|Z64):[A-Za-z0-9+/=]+:[0-9A-F]{4}$/);
    assert.deepEqual(decodificarCampo(campo, bytes.length, porLinha), bytes);
  }
  assert.ok(z64(bytes).startsWith(":Z64:eN"), "Z64 usa cabeçalho zlib (78 DA -> 'eN')");
});

test("etiquetaGF e etiquetaDGXG: estrutura e dados decodificáveis", () => {
  const bm = bitmapAmostra();
  for (const formato of ["hexPuro", "hexComprimido", "b64", "z64"]) {
    const zpl = etiquetaGF(bm, { formato, x: 12, y: 34, pq: 2, pw: 800, ll: 1200, po: "N", lh: [1, 2], extras: ["^LS0"] });
    const m = /\^FO12,34\^GFA,(\d+),(\d+),(\d+),([^^]+)\^FS/.exec(zpl);
    assert.ok(m, formato);
    assert.equal(m[1], m[2]);
    const bytes = decodificarCampo(m[4], Number(m[2]), Number(m[3]));
    assert.equal(compararPixels(desempacotarLinhas(bytes, Number(m[3]), bm.largura), bm).iguais, true, formato);
    for (const c of ["^XA", "^PW800", "^LL1200", "^PON", "^LH1,2", "^LS0", "^PQ2", "^XZ"]) assert.ok(zpl.includes(c), c);
  }
  const dg = etiquetaDGXG(bm, { formato: "z64", comando: "FT", x: 5, y: 85, nome: "R:X.GRF" });
  assert.match(dg, /^~DGR:X\.GRF,3360,42,:Z64:/);
  assert.match(dg, /\^FT5,85\^XGR:X\.GRF,1,1\^FS/);
});

// ---------- Code 128 ----------
test("Code 128: tabela tem 107 padrões únicos, 11 módulos (parada 13) e barras somando par", () => {
  assert.equal(CODE128_PADROES.length, 107);
  assert.equal(new Set(CODE128_PADROES).size, 107);
  CODE128_PADROES.forEach((p, v) => {
    const w = [...p].map(Number);
    assert.equal(w.reduce((a, b) => a + b, 0), v === 106 ? 13 : 11, "soma do valor " + v);
    const barras = w.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
    assert.equal(barras % 2, 0, "barras pares no valor " + v);
  });
});

test("Code 128 B: verificador conhecido", () => {
  // KAIRON123: 104 + 43·1 + 33·2 + 41·3 + 50·4 + 47·5 + 46·6 + 17·7 + 18·8 + 19·9 = 1481; 1481 mod 103 = 39
  assert.equal(code128B("KAIRON123").verificador, 39);
  assert.equal(code128B("A").verificador, 34);            // (104 + 33) mod 103
  assert.deepEqual(code128B("KAIRON123").valores, [104, 43, 33, 41, 50, 47, 46, 17, 18, 19, 39, 106]);
  assert.equal(code128Larguras("KAIRON123").reduce((a, b) => a + b, 0), 11 * 11 + 13);
});

// ---------- Calibração ----------
for (const [dpi, l, a, modulo] of [[203, 800, 1200, 2], [300, 1181, 1772, 3]]) {
  test(`calibração ${dpi} dpi: dimensões ${l} x ${a} e moldura de 1 ponto`, () => {
    const { bitmap: bm, regioes } = etiquetaCalibracao(dpi);
    assert.equal(bm.largura, l);
    assert.equal(bm.altura, a);
    assert.equal(regioes.code128.modulo, modulo);
    for (let x = 0; x < l; x++) { assert.equal(ponto(bm, x, 0), 1); assert.equal(ponto(bm, x, a - 1), 1); }
    for (let y = 0; y < a; y++) { assert.equal(ponto(bm, 0, y), 1); assert.equal(ponto(bm, l - 1, y), 1); }
    assert.equal(ponto(bm, 1, 1), 0, "moldura tem só 1 ponto");
  });

  test(`calibração ${dpi} dpi: linhas de 1, 2 e 3 pontos presentes e separadas`, () => {
    const { bitmap: bm, regioes } = etiquetaCalibracao(dpi);
    for (const g of regioes.horizontais) {
      assert.equal(g.linhas.length, 5);
      for (const y0 of g.linhas) {
        for (let y = y0; y < y0 + g.espessura; y++)
          for (let x = g.x; x < g.x + g.l; x++) assert.equal(ponto(bm, x, y), 1, `horizontal t=${g.espessura} (${x},${y})`);
        for (let x = g.x; x < g.x + g.l; x++) assert.equal(ponto(bm, x, y0 - 1), 0, "espaço acima");
        for (let x = g.x; x < g.x + g.l; x++) assert.equal(ponto(bm, x, y0 + g.espessura), 0, "espaço abaixo");
      }
    }
    for (const g of regioes.verticais) {
      assert.equal(g.colunas.length, 5);
      for (const x0 of g.colunas)
        for (let y = g.y; y < g.y + g.a; y++) {
          for (let x = x0; x < x0 + g.espessura; x++) assert.equal(ponto(bm, x, y), 1);
          assert.equal(ponto(bm, x0 - 1, y), 0);
          assert.equal(ponto(bm, x0 + g.espessura, y), 0);
        }
    }
  });

  test(`calibração ${dpi} dpi: xadrez de 1 e 2 pontos`, () => {
    const { bitmap: bm, regioes } = etiquetaCalibracao(dpi);
    for (const z of regioes.xadrez) {
      let pretos = 0;
      for (let j = 0; j < z.a; j++)
        for (let i = 0; i < z.l; i++) {
          const esperado = ((Math.floor(i / z.casa) + Math.floor(j / z.casa)) & 1) === 0 ? 1 : 0;
          assert.equal(ponto(bm, z.x + i, z.y + j), esperado);
          pretos += esperado;
        }
      assert.ok(Math.abs(pretos / (z.l * z.a) - 0.5) < 0.01);
    }
  });

  test(`calibração ${dpi} dpi: texto 5x7 bate com a fonte`, () => {
    const { bitmap: bm, regioes } = etiquetaCalibracao(dpi);
    for (const t of regioes.texto) {
      [...TEXTO_CALIBRACAO].forEach((ch, k) => {
        for (let l = 0; l < 7; l++)
          for (let c = 0; c < 5; c++) {
            const esperado = FONTE_5X7[ch][l][c] === "1" ? 1 : 0;
            assert.equal(ponto(bm, t.x + (k * 6 + c) * t.escala, t.y + l * t.escala), esperado, `${ch} ${t.escala}x`);
          }
      });
    }
  });

  test(`calibração ${dpi} dpi: Code 128 lido de volta do bitmap é KAIRON123 com zona quieta`, () => {
    const { bitmap: bm, regioes } = etiquetaCalibracao(dpi);
    const r = regioes.code128;
    for (const yy of [r.y, r.y + (r.a >> 1), r.y + r.a - 1]) {
      // zona quieta branca
      for (let x = r.comZonaQuieta.x; x < r.x; x++) assert.equal(ponto(bm, x, yy), 0);
      for (let x = r.x + r.l; x < r.comZonaQuieta.x + r.comZonaQuieta.l; x++) assert.equal(ponto(bm, x, yy), 0);
      // mede as larguras na linha
      const larguras = [];
      let x = r.x;
      while (x < r.x + r.l) {
        const cor = ponto(bm, x, yy); let n = 0;
        while (x < r.x + r.l && ponto(bm, x, yy) === cor) { n++; x++; }
        assert.equal(n % r.modulo, 0, "largura múltipla do módulo");
        // barras/espaços vizinhos de mesma cor não existem; mas um elemento pode valer até 4 módulos
        larguras.push(n / r.modulo);
      }
      const valores = [];
      for (let i = 0; i + 6 <= larguras.length; i += 6) {
        const p = larguras.slice(i, i + (larguras.length - i === 7 ? 7 : 6)).join("");
        valores.push(CODE128_PADROES.indexOf(p));
        if (p.length === 7) break;
      }
      assert.equal(valores[0], 104, "início B");
      assert.equal(valores[valores.length - 1], 106, "parada");
      const dados = valores.slice(1, -2);
      let soma = 104; dados.forEach((v, i) => { soma += v * (i + 1); });
      assert.equal(soma % 103, valores[valores.length - 2], "verificador");
      assert.equal(String.fromCharCode(...dados.map(v => v + 32)), "KAIRON123");
    }
  });

  test(`calibração ${dpi} dpi: apagar uma linha de 1 ponto é detectado pela comparação`, () => {
    const { bitmap: original, regioes } = etiquetaCalibracao(dpi);
    const { bitmap: copia } = etiquetaCalibracao(dpi);
    assert.equal(compararPixels(original, copia).iguais, true);
    const g = regioes.horizontais.find(h => h.espessura === 1);
    retangulo(copia, g.x, g.linhas[2], g.l, 1, 0);
    assert.deepEqual(compararPixels(original, copia), { iguais: false, diferentes: g.l, total: l * a });
  });
}

// ---------- Fixtures ----------
test("gerar-fixtures é determinístico e as fixtures do repositório estão atualizadas", () => {
  const p1 = mkdtempSync(join(tmpdir(), "kairon-fx-"));
  const p2 = mkdtempSync(join(tmpdir(), "kairon-fx-"));
  try {
    const n1 = gerarFixtures(p1), n2 = gerarFixtures(p2);
    assert.deepEqual(n1, n2);
    for (const nome of n1) {
      const a = readFileSync(join(p1, nome)), b = readFileSync(join(p2, nome));
      assert.ok(a.equals(b), "idêntico entre execuções: " + nome);
      const noRepo = readFileSync(join(PASTA_FIXTURES, nome));
      assert.ok(a.equals(noRepo), "fixture desatualizada (rode node testes/gerar-fixtures.js): " + nome);
    }
    const esperadas = ["calibracao-203.zpl", "calibracao-300.zpl", "calibracao-203.pbm", "calibracao-300.pbm",
      "hex-comprimido.zpl", "hex-puro.zpl", "b64.zpl", "z64.zpl", "dg-xg.zpl", "pq-3-copias.zpl", "lh-fo.zpl",
      "ft.zpl", "po-invertida.zpl", "ls-lt.zpl", "pw-ll-300dpi.zpl", "fw-rotacao.zpl", "vazio.zpl",
      "corrompido-z64.zpl", "corrompido-hex.zpl", "texto-fd.zpl", "formato-shopee.zpl", "LEIA-ME.md"];
    for (const e of esperadas) assert.ok(n1.includes(e), "falta " + e);
    const leiaMe = readFileSync(join(PASTA_FIXTURES, "LEIA-ME.md"), "utf8");
    for (const nome of readdirSync(PASTA_FIXTURES).filter(n => /\.(zpl|pbm)$/.test(n)))
      assert.ok(leiaMe.includes("`" + nome + "`"), "LEIA-ME não explica " + nome);
  } finally {
    rmSync(p1, { recursive: true, force: true });
    rmSync(p2, { recursive: true, force: true });
  }
});

test("fixtures: hex-comprimido.zpl usa todos os tipos de compressão e decodifica para a amostra", () => {
  const zpl = readFileSync(join(PASTA_FIXTURES, "hex-comprimido.zpl"), "utf8");
  const m = /\^GFA,(\d+),(\d+),(\d+),([^^]+)\^FS/.exec(zpl);
  const dados = m[4];
  for (const c of [",", "!", ":"]) assert.ok(dados.includes(c), "usa " + c);
  assert.match(dados, /[G-Y]/);
  assert.match(dados, /[g-z]/);
  const bytes = decodificarHexZpl(dados, Number(m[2]), Number(m[3]));
  assert.equal(compararPixels(desempacotarLinhas(bytes, Number(m[3]), bitmapAmostra().largura), bitmapAmostra()).iguais, true);
});

test("fixtures: formato-shopee.zpl tem a estrutura da Shopee e tinta em x0–811, y36–1139", () => {
  const zpl = readFileSync(join(PASTA_FIXTURES, "formato-shopee.zpl"), "utf8");
  const blocos = zpl.split(/(?=~DG)/);
  assert.equal(blocos.length, 2);
  for (const b of blocos) {
    const comandos = b.split("\n").filter(Boolean).map(s => s.startsWith("~DG") ? s.slice(0, 26) : s);
    assert.deepEqual(comandos, [
      "~DGR:DEMO.GRF,124236,102,:", "^XA", "^MMT,Y", "^PON", "^MNY", "^FO0,0", "^XGR:DEMO.GRF,1,1", "^FS",
      "^PQ1,0,0,N", "^XZ", "^XA", "^IDR:DEMO.GRF", "^FS", "^XZ",
    ]);
  }
  const campo = /^~DGR:DEMO\.GRF,124236,102,(:Z64:[^\n]+)/.exec(blocos[0])[1];
  const bm = desempacotarLinhas(decodificarCampo(campo, 124236, 102), 102, 816);
  assert.equal(bm.altura, 1218);
  assert.deepEqual(caixaTinta(bm), { x0: 0, y0: 36, x1: 811, y1: 1139 });
  assert.equal(compararPixels(bm, bitmapShopee()).iguais, true);
});

test("fixtures: corrompidos são de fato inválidos para o decodificador de referência", () => {
  const ler = n => readFileSync(join(PASTA_FIXTURES, n), "utf8");
  const gf = n => /\^GFA,(\d+),(\d+),(\d+),([^^]+)\^FS/.exec(ler(n));
  { const m = gf("corrompido-z64.zpl"); assert.throws(() => decodificarCampo(m[4], Number(m[2]), Number(m[3]))); }
  { const m = gf("corrompido-hex.zpl"); assert.throws(() => decodificarHexZpl(m[4], Number(m[2]), Number(m[3]))); }
  { const m = gf("corrompido-crc.zpl"); assert.throws(() => decodificarCampo(m[4], Number(m[2]), Number(m[3])), /CRC/); }
  { const m = gf("corrompido-tamanho.zpl"); assert.notEqual(Number(m[2]) % Number(m[3]), 0); }
  { const m = gf("corrompido-b64.zpl"); assert.ok(m[4].includes("*")); }
  assert.equal(ler("vazio.zpl").length, 0);
  assert.match(ler("texto-fd.zpl"), /\^FD/);
  assert.match(ler("texto-fd.zpl"), /\^BC/);
});

test("fixtures: nenhuma contém padrão de CPF ou telefone", () => {
  for (const nome of readdirSync(PASTA_FIXTURES).filter(n => n.endsWith(".zpl") || n.endsWith(".md"))) {
    const t = readFileSync(join(PASTA_FIXTURES, nome), "utf8");
    assert.doesNotMatch(t, /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, "CPF em " + nome);
    assert.doesNotMatch(t, /\(\d{2}\)\s?9?\d{4}-\d{4}/, "telefone em " + nome);
  }
});
