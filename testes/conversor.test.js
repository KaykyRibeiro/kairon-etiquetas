// Conversor: PNG 1-bit da impressão, script montado (js/conversor.js) e conversor.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync, crc32 as crc32Node } from "node:zlib";
import { runInThisContext } from "node:vm";
import { fileURLToPath } from "node:url";

import { lerZpl } from "../js/zpl.js";
import { montarTodas, montarEtiqueta } from "../js/bitmap.js";
import { gerarPdf } from "../js/pdf.js";
import { gerarPng, crc32 } from "../js/png.js";
import { ErroEtiqueta } from "../js/imagem.js";
import { montar, MODULOS, SAIDA } from "../ferramentas/montar.js";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const fixture = nome => readFileSync(new URL("./fixtures/" + nome, import.meta.url), "utf8");

// Leitor mínimo de PNG, só para o teste.
function lerPng(bytes) {
  const b = Buffer.from(bytes);
  assert.deepEqual([...b.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "assinatura PNG");
  const pedacos = [];
  let o = 8;
  while (o < b.length) {
    const n = b.readUInt32BE(o);
    const tipo = b.toString("latin1", o + 4, o + 8);
    const dados = b.subarray(o + 8, o + 8 + n);
    const crc = b.readUInt32BE(o + 8 + n);
    assert.equal(crc, crc32Node(b.subarray(o + 4, o + 8 + n)), "CRC do pedaço " + tipo);
    pedacos.push({ tipo, dados });
    o += 12 + n;
  }
  assert.equal(o, b.length, "PNG termina no fim do último pedaço");
  return pedacos;
}

async function paginasDe(...nomes) {
  const paginas = [];
  for (const nome of nomes) paginas.push(...montarTodas((await lerZpl(fixture(nome))).etiquetas));
  return paginas;
}

test("png: crc32 igual ao do zlib", () => {
  for (const t of ["", "IEND", "123456789", "Etiqueta Térmica Fácil"]) {
    const b = new TextEncoder().encode(t);
    assert.equal(crc32(b), crc32Node(b));
  }
});

for (const [nome, l, a, ppm] of [["calibracao-203.zpl", 800, 1200, 8000], ["calibracao-300.zpl", 1200, 1800, 12000]]) {
  test(`png: ${nome} vira PNG 1-bit ${l}x${a} com os MESMOS pontos da página (sem reamostrar)`, async () => {
    const [pagina] = await paginasDe(nome);
    const png = await gerarPng(pagina);
    const pedacos = lerPng(png);
    assert.deepEqual(pedacos.map(p => p.tipo), ["IHDR", "PLTE", "pHYs", "IDAT", "IEND"]);
    const ihdr = pedacos[0].dados;
    assert.equal(ihdr.readUInt32BE(0), l);
    assert.equal(ihdr.readUInt32BE(4), a);
    assert.deepEqual([...ihdr.subarray(8)], [1, 3, 0, 0, 0], "1 bit, paleta, sem entrelaçamento");
    assert.deepEqual([...pedacos[1].dados], [255, 255, 255, 0, 0, 0], "índice 0 = branco, 1 = preto");
    const phys = pedacos[2].dados;
    assert.equal(phys.readUInt32BE(0), ppm);
    assert.equal(phys.readUInt32BE(4), ppm);
    assert.equal(phys[8], 1, "unidade: metro");
    // 100 x 150 mm pelo pHYs
    assert.equal(l / ppm * 1000, 100);
    assert.equal(a / ppm * 1000, 150);
    const cru = inflateSync(pedacos[3].dados);
    const pl = pagina.porLinha;
    assert.equal(cru.length, (pl + 1) * a);
    for (let y = 0; y < a; y++) {
      assert.equal(cru[y * (pl + 1)], 0, "filtro 0");
      const linha = cru.subarray(y * (pl + 1) + 1, (y + 1) * (pl + 1));
      if (Buffer.compare(linha, Buffer.from(pagina.linhas.subarray(y * pl, (y + 1) * pl))) !== 0)
        assert.fail("linha " + y + " diferente da página");
    }
  });
}

test("png: largura que não é múltipla de 8 e determinismo", async () => {
  const etiqueta = (await lerZpl(fixture("hex-puro.zpl"))).etiquetas[0];
  const pagina = montarEtiqueta(etiqueta, { larguraMm: 100.125, alturaMm: 10 }); // 801 pontos
  assert.equal(pagina.largura, 801);
  const a = await gerarPng(pagina), b = await gerarPng(pagina);
  assert.deepEqual(a, b);
  const pedacos = lerPng(a);
  assert.equal(pedacos[0].dados.readUInt32BE(0), 801);
  assert.equal(inflateSync(pedacos.find(p => p.tipo === "IDAT").dados).length, (101 + 1) * pagina.altura);
});

test("png: página inválida vira ErroEtiqueta com mensagem", async () => {
  for (const ruim of [null, {}, { largura: 8, altura: 1, porLinha: 1, linhas: new Uint8Array(0) }]) {
    await assert.rejects(gerarPng(ruim), e => e instanceof ErroEtiqueta && e.message.length > 0);
  }
});

test("montagem: js/conversor.js está atualizado (rode npm run montar)", () => {
  const atual = readFileSync(new URL("../" + SAIDA, import.meta.url), "utf8").replace(/\r\n/g, "\n");
  assert.equal(atual, montar(RAIZ));
});

test("montagem: é script clássico, sem import/export, e tem todos os módulos na ordem", () => {
  const codigo = montar(RAIZ);
  assert.doesNotMatch(codigo, /^\s*(import|export)\b/m);
  let pos = -1;
  for (const m of MODULOS) {
    const i = codigo.indexOf(`modulos.${m} = (function () {`);
    assert.ok(i > pos, `módulo ${m} na ordem`);
    pos = i;
  }
});

test("montagem: o motor dentro de js/conversor.js gera o MESMO PDF e PNG que os módulos", async () => {
  // Monta só o motor (sem a tela, que precisa de DOM) e devolve os módulos.
  const motor = MODULOS.filter(m => m !== "tela");
  const codigo = montar(RAIZ, motor).replace(/\}\)\(\);\n$/, "return modulos;\n})()");
  const modulos = runInThisContext(codigo);
  const nomes = ["formato-shopee.zpl", "calibracao-203.zpl"];
  const deles = [];
  for (const n of nomes) deles.push(...modulos.bitmap.montarTodas((await modulos.zpl.lerZpl(fixture(n))).etiquetas));
  const nossas = await paginasDe(...nomes);
  assert.equal(deles.length, 3);
  assert.deepEqual(await modulos.pdf.gerarPdf(deles), await gerarPdf(nossas));
  assert.deepEqual(await modulos.png.gerarPng(deles[2]), await gerarPng(nossas[2]));
});

test("conversor.html: CSP rígida, sem nada embutido, só arquivos do próprio site", () => {
  const html = readFileSync(new URL("../conversor.html", import.meta.url), "utf8");
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/);
  assert.ok(csp, "CSP em <meta>");
  assert.equal(csp[1], "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; form-action 'none'; base-uri 'none'");
  assert.doesNotMatch(csp[1], /connect-src|unsafe-inline|unsafe-eval|data:/);
  // A CSP vem antes de qualquer script ou estilo
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
  // Scripts: só o montado, clássico (módulo falharia em origem opaca)
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  assert.match(scripts[0][1], /src="js\/conversor\.js"/);
  assert.doesNotMatch(scripts[0][1], /type="module"/);
  assert.equal(scripts[0][2].trim(), "", "sem código embutido");
  const estilos = [...html.matchAll(/<link\b[^>]*>/g)].map(m => m[0]);
  assert.deepEqual(estilos, ['<link rel="stylesheet" href="css/conversor.css">']);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle="/);
  assert.doesNotMatch(html, /\son[a-z]+="/i, "sem onclick etc.");
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//, "sem endereço externo");
  assert.doesNotMatch(html, /<form\b/);
});

test("css/conversor.css: impressão em 100 x 150 mm, uma por página, sem página em branco no fim", () => {
  const css = readFileSync(new URL("../css/conversor.css", import.meta.url), "utf8");
  assert.match(css, /@page \{ size: 100mm 150mm; margin: 0; \}/);
  const print = css.slice(css.indexOf("@media print"));
  assert.match(print, /width: 100mm; height: 150mm;/);
  assert.match(print, /image-rendering: pixelated;/);
  assert.match(print, /break-after: page;/);
  assert.match(print, /\.impressao img:last-child \{ break-after: auto; \}/);
  assert.doesNotMatch(css, /@import|url\(\s*["']?(?:https?:)?\/\//, "sem recurso externo");
});
