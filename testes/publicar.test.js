// ferramentas/publicar.js: token __URL_SITE__, robots.txt, sitemap.xml e IndexNow
// (regras em docs/contrato-seo.md), mais a configuração do site e do workflow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import {
  TOKEN, normalizarUrl, lerSite, removerComToken, ehNoindex, caminhoPublico, escaparXml,
  gerarRobots, gerarSitemap, validarChaveIndexNow, dataDoGit, publicar,
} from "../ferramentas/publicar.js";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));
const URL_SITE = "https://etiquetatermicafacil.kaironn.com";
const DATA = "2026-01-02";

// ---------------- projeto sintético ----------------

const cabeca = (pagina, extra = "") => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
${extra}<title>Teste</title>
<meta property="og:title" content="Teste">
<link rel="canonical" href="${TOKEN}/${pagina}">
<meta property="og:url" content="${TOKEN}/${pagina}">
<meta property="og:image" content="${TOKEN}/img/compartilhar.png">
<meta property="og:image:width" content="1200">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${TOKEN}/img/compartilhar.png">
<link rel="stylesheet" href="css/estilo.css">
<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "WebSite", "url": "${TOKEN}/" }
</script>
</head>
<body><a href="ajuda.html">Ajuda</a></body>
</html>
`;

function criarProjeto(extras = {}) {
  const raiz = mkdtempSync(join(tmpdir(), "etf-publicar-"));
  const arquivos = {
    "index.html": cabeca(""),
    "ajuda.html": cabeca("ajuda.html"),
    "privacidade.html": cabeca("privacidade.html"),
    "sobre.html": cabeca("sobre.html"),
    "404.html": `<!doctype html><html><head><meta name="robots" content="noindex"><title>404</title></head><body></body></html>\n`,
    "conversor.html": `<!doctype html><html><head><meta name="robots" content="noindex"><title>Conversor</title></head><body></body></html>\n`,
    "guias/impressora-imprimindo-letras/index.html": cabeca("guias/impressora-imprimindo-letras/"),
    "css/estilo.css": "body{}", "css/conversor.css": "body{}",
    "js/moldura.js": "", "js/anuncios.js": "", "js/config.js": "", "js/conversor.js": "",
    "img/logo.svg": "<svg/>",
    "docs/segredo.md": "não publicar", "testes/x.test.js": "", "ferramentas/modelo-guia.html": cabeca("x"),
    ...extras,
  };
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true });
    writeFileSync(join(raiz, nome), conteudo);
  }
  return raiz;
}

function rodar(url, opcoes = {}, extras) {
  const raiz = criarProjeto(extras);
  const saida = join(raiz, "dist");
  try {
    const r = publicar({ raiz, saida, site: { nome: "Etiqueta Térmica Fácil", url }, dataDe: () => DATA, ...opcoes });
    const ler = n => readFileSync(join(saida, n), "utf8");
    const existe = n => existsSync(join(saida, n));
    return { r, ler, existe, saida, limpar: () => rmSync(raiz, { recursive: true, force: true }) };
  } catch (e) {
    rmSync(raiz, { recursive: true, force: true });
    throw e;
  }
}

function todosOsTextos(pasta) {
  return readdirSync(pasta, { recursive: true }).map(String).map(n => join(pasta, n))
    .filter(c => statSync(c).isFile() && /\.(html|css|js|json|txt|xml|svg)$/.test(c))
    .map(c => [c, readFileSync(c, "utf8")]);
}

// ---------------- funções ----------------

test("site: URL normalizada; vazia ou SEU-DOMINIO = não definida; formatos ruins dão erro", () => {
  assert.equal(normalizarUrl("https://etiquetatermicafacil.kaironn.com/"), URL_SITE);
  assert.equal(normalizarUrl(" https://etiquetatermicafacil.kaironn.com "), URL_SITE);
  assert.equal(normalizarUrl(""), null);
  assert.equal(normalizarUrl(undefined), null);
  assert.equal(normalizarUrl("https://SEU-DOMINIO.com.br"), null);
  assert.equal(normalizarUrl("https://seu-dominio.com.br"), null);
  for (const ruim of ["http://exemplo.com", "https://exemplo.com/pasta", "https://exemplo.com/?a=1", "https://exemplo.com/#x", "exemplo.com", "javascript:alert(1)"])
    assert.throws(() => normalizarUrl(ruim), /site\.json/, ruim);
  assert.throws(() => lerSite("{"), /JSON/);
  assert.throws(() => lerSite('{"url":"https://a.com"}'), /nome/);
});

test("site.json: nome e endereço oficiais (uma fonte só)", () => {
  const site = lerSite(readFileSync(join(RAIZ, "ferramentas", "site.json"), "utf8"));
  assert.deepEqual(site, { nome: "Etiqueta Térmica Fácil", url: URL_SITE });
});

test("removerComToken tira só as tags com o token, inclusive o JSON-LD inteiro", () => {
  const html = cabeca("ajuda.html");
  const limpo = removerComToken(html);
  assert.ok(!limpo.includes(TOKEN));
  assert.ok(!/canonical|og:url|og:image"|twitter:image|ld\+json|schema\.org/.test(limpo), limpo);
  // O resto fica igual, sem linhas em branco sobrando no lugar das tags.
  for (const fica of ['<meta property="og:title" content="Teste">', '<meta property="og:image:width" content="1200">',
    '<meta name="twitter:card" content="summary_large_image">', '<link rel="stylesheet" href="css/estilo.css">', '<a href="ajuda.html">'])
    assert.ok(limpo.includes(fica), fica);
  assert.ok(!/\n\s*\n/.test(limpo.split("</head>")[0]), "linha em branco sobrando no <head>");
  // JSON-LD sem token não é mexido.
  const semToken = '<script type="application/ld+json">{"@type":"Thing"}</script>';
  assert.equal(removerComToken(semToken), semToken);
});

test("ehNoindex reconhece a meta robots em qualquer ordem de atributos", () => {
  assert.ok(ehNoindex('<meta name="robots" content="noindex">'));
  assert.ok(ehNoindex("<meta content='noindex, follow' name='robots'>"));
  assert.ok(ehNoindex('<META NAME="ROBOTS" CONTENT="NOINDEX">'));
  assert.ok(!ehNoindex('<meta name="description" content="noindex aqui é só texto">'));
  assert.ok(!ehNoindex('<meta name="robots" content="index, follow">'));
});

test("caminhoPublico, robots, sitemap e escape de XML", () => {
  assert.equal(caminhoPublico("index.html"), "/");
  assert.equal(caminhoPublico("ajuda.html"), "/ajuda.html");
  assert.equal(caminhoPublico(join("guias", "como-imprimir", "index.html")), "/guias/como-imprimir/");
  assert.equal(escaparXml(`a&b<c>"d'`), "a&amp;b&lt;c&gt;&quot;d&apos;");
  assert.equal(gerarRobots(URL_SITE), `User-agent: *\nAllow: /\n\nSitemap: ${URL_SITE}/sitemap.xml\n`);
  assert.equal(gerarRobots(null), "User-agent: *\nAllow: /\n");
  const xml = gerarSitemap(URL_SITE, [{ caminho: "/a&b.html", lastmod: DATA }]);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.ok(xml.includes(`<loc>${URL_SITE}/a&amp;b.html</loc>`));
  assert.ok(xml.includes(`<lastmod>${DATA}</lastmod>`));
});

test("dataDoGit: data AAAA-MM-DD (do git ou, sem commit/git, de hoje)", () => {
  assert.match(dataDoGit(RAIZ, "package.json"), /^\d{4}-\d{2}-\d{2}$/);
  const semGit = mkdtempSync(join(tmpdir(), "etf-semgit-"));
  try {
    assert.equal(dataDoGit(semGit, "index.html"), new Date().toISOString().slice(0, 10));
  } finally { rmSync(semGit, { recursive: true, force: true }); }
});

test("IndexNow: formato da chave validado (8 a 128 letras, números ou hífen)", () => {
  for (const boa of ["abcd1234", "a".repeat(128), "0f1e2d3c-4b5a"]) assert.equal(validarChaveIndexNow(boa), boa);
  for (const ruim of ["", "abc1234", "a".repeat(129), "abcd1234/../x", "abcd 1234", "chave.txt1"])
    assert.throws(() => validarChaveIndexNow(ruim), /INDEXNOW_KEY/, ruim);
});

// ---------------- montagem completa (projeto sintético) ----------------

test("domínio definido: troca o token, robots com Sitemap, sitemap só com páginas públicas", () => {
  const { r, ler, existe, saida, limpar } = rodar(URL_SITE);
  try {
    assert.ok(ler("ajuda.html").includes(`<link rel="canonical" href="${URL_SITE}/ajuda.html">`));
    assert.ok(ler("index.html").includes(`<link rel="canonical" href="${URL_SITE}/">`));
    assert.ok(ler("index.html").includes(`"url": "${URL_SITE}/"`));
    assert.ok(ler("guias/impressora-imprimindo-letras/index.html").includes(`href="${URL_SITE}/guias/impressora-imprimindo-letras/"`));
    assert.equal(ler("robots.txt"), gerarRobots(URL_SITE));
    assert.deepEqual(r.paginas, ["/", "/ajuda.html", "/guias/impressora-imprimindo-letras/", "/privacidade.html", "/sobre.html"]);
    const locs = [...ler("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    assert.deepEqual(locs, r.paginas.map(p => URL_SITE + p));
    assert.equal((ler("sitemap.xml").match(new RegExp(`<lastmod>${DATA}</lastmod>`, "g")) || []).length, 5);
    assert.ok(!/conversor|404/.test(ler("sitemap.xml")), "noindex no sitemap");
    // Só arquivos do site.
    for (const fora of ["docs", "testes", "ferramentas", "ferramentas/modelo-guia.html"]) assert.ok(!existe(fora), fora);
    assert.ok(existe("sobre.html") && existe("conversor.html") && existe("404.html") && existe("img/logo.svg"));
    for (const [arquivo, texto] of todosOsTextos(saida)) {
      assert.ok(!texto.includes(TOKEN), arquivo);
      assert.ok(!texto.includes("SEU-DOMINIO"), arquivo);
    }
  } finally { limpar(); }
});

test("domínio não definido: tags com endereço removidas, robots sem Sitemap, sem sitemap.xml", () => {
  for (const url of [null, normalizarUrl("https://SEU-DOMINIO.com.br")]) {
    const { ler, existe, saida, limpar } = rodar(url);
    try {
      assert.ok(!existe("sitemap.xml"));
      assert.equal(ler("robots.txt"), "User-agent: *\nAllow: /\n");
      for (const p of ["index.html", "ajuda.html", "sobre.html", "guias/impressora-imprimindo-letras/index.html"]) {
        const html = ler(p);
        assert.ok(!/rel="canonical"|og:url|og:image"|twitter:image"|ld\+json/.test(html), p);
        assert.ok(html.includes('<meta property="og:title" content="Teste">'), p);
      }
      for (const [arquivo, texto] of todosOsTextos(saida)) {
        assert.ok(!texto.includes(TOKEN), arquivo);
        assert.ok(!texto.includes("SEU-DOMINIO"), arquivo);
      }
    } finally { limpar(); }
  }
});

test("token fora das tags previstas, sem domínio, dá erro (não publica link quebrado)", () => {
  const extras = { "sobre.html": `<html><head></head><body><a href="${TOKEN}/ajuda.html">x</a></body></html>` };
  assert.throws(() => rodar(null, {}, extras), /sobre\.html: __URL_SITE__ fora das tags previstas/);
  // Com domínio, o mesmo link vira endereço real.
  const { ler, limpar } = rodar(URL_SITE, {}, extras);
  try { assert.ok(ler("sobre.html").includes(`href="${URL_SITE}/ajuda.html"`)); } finally { limpar(); }
});

test("SEU-DOMINIO esquecido em qualquer arquivo do site dá erro", () => {
  assert.throws(() => rodar(URL_SITE, {}, { "js/config.js": "const u = 'https://SEU-DOMINIO.com.br';" }), /js[\\/]config\.js, linha 1: ainda contém SEU-DOMINIO/);
});

test("marcadores do modelo de guia esquecidos dão erro com arquivo e linha", () => {
  const casos = [
    ["guias/novo/index.html", "<html><head><title>[TÍTULO] | x</title></head></html>", /guias[\\/]novo[\\/]index\.html, linha 1: ainda contém \[TÍTULO\]/],
    ["guias/novo/index.html", "<html>\n<head></head>\n<body><a href=\"../../guias/[SLUG]/\">x</a></body></html>", /guias[\\/]novo[\\/]index\.html, linha 3: ainda contém \[SLUG\]/],
    ["ajuda.html", "<html>\n<meta name=\"description\" content=\"[DESCRIÇÃO]\">\n</html>", /ajuda\.html, linha 2: ainda contém \[DESCRIÇÃO\]/],
    ["sobre.html", "<html>\n\n\n<time datetime=\"[DATA-ISO]\">x</time></html>", /sobre\.html, linha 4: ainda contém \[DATA-ISO\]/],
    ["sobre.html", "<html><p>Atualizado em [DATA].</p></html>", /sobre\.html, linha 1: ainda contém \[DATA\]/],
  ];
  for (const [arquivo, conteudo, erro] of casos) {
    assert.throws(() => rodar(URL_SITE, { avisar: () => {} }, { [arquivo]: conteudo }), erro, arquivo);
    assert.throws(() => rodar(null, { avisar: () => {} }, { [arquivo]: conteudo }), erro, `${arquivo} sem domínio`);
  }
  // Outros colchetes (ex.: marcadores do dono) não travam: são do aviso de "pendente".
  const { limpar } = rodar(URL_SITE, { avisar: () => {} }, { "sobre.html": cabeca("sobre.html") + "<p>[DATAS] [SLUGS]</p>" });
  limpar();
});

test("página no sitemap com class=\"pendente\" gera aviso (sem erro); com noindex, não", () => {
  const pendente = cabeca("privacidade.html").replace("<body>", '<body>\n<p class="pendente pendente--bloco">[E-MAIL]</p>\n<span class="pendente">x</span>');
  const avisos = [];
  const { r, limpar } = rodar(URL_SITE, { avisar: m => avisos.push(m) }, {
    "privacidade.html": pendente,
    // noindex: fora do sitemap, então não avisa.
    "sobre.html": pendente.replace("<head>", '<head><meta name="robots" content="noindex">'),
    // classe parecida não conta.
    "ajuda.html": cabeca("ajuda.html").replace("<body>", '<body class="nao-pendente pendente-x">'),
  });
  try {
    assert.ok(r.paginas.includes("/privacidade.html") && !r.paginas.includes("/sobre.html"));
    assert.equal(r.avisos.length, 1, r.avisos.join("\n"));
    assert.match(r.avisos[0], /^privacidade\.html vai para o sitemap com class="pendente" \(linha 19, 20\)/);
    assert.deepEqual(avisos, r.avisos.map(a => `Aviso: ${a}`));
  } finally { limpar(); }
});

test("só as páginas da lista vão ao ar; .html solto na raiz fica fora, com aviso", () => {
  const avisos = [];
  const { r, existe, limpar } = rodar(URL_SITE, { avisar: m => avisos.push(m) }, {
    "rascunho.html": cabeca("rascunho.html"), "copia de index.html": cabeca(""),
  });
  try {
    for (const fora of ["rascunho.html", "copia de index.html"]) {
      assert.ok(!existe(fora), fora);
      assert.ok(r.avisos.some(a => a.startsWith(`${fora} está na raiz`) && a.includes("NÃO vai ao ar")), fora);
    }
    assert.equal(r.avisos.length, 2, r.avisos.join("\n"));
    assert.ok(!r.paginas.includes("/rascunho.html"));
    for (const p of ["index.html", "conversor.html", "ajuda.html", "privacidade.html", "404.html", "sobre.html"]) assert.ok(existe(p), p);
  } finally { limpar(); }
  // sobre.html é opcional: sem ele, publica normalmente e sem aviso.
  const raiz = criarProjeto();
  try {
    rmSync(join(raiz, "sobre.html"));
    const r2 = publicar({ raiz, saida: join(raiz, "dist"), site: { nome: "x", url: URL_SITE }, dataDe: () => DATA, avisar: () => {} });
    assert.ok(!r2.paginas.includes("/sobre.html"));
    assert.deepEqual(r2.avisos, []);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test("página obrigatória faltando dá erro", () => {
  const raiz = criarProjeto();
  try {
    rmSync(join(raiz, "ajuda.html"));
    assert.throws(() => publicar({ raiz, saida: join(raiz, "dist"), site: { nome: "x", url: URL_SITE }, dataDe: () => DATA }), /ajuda\.html/);
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

test("IndexNow: <chave>.txt na raiz só com chave válida e domínio definido", () => {
  const chave = "0123456789abcdef0123456789abcdef";
  const com = rodar(URL_SITE, { chaveIndexNow: chave });
  try {
    assert.equal(com.ler(`${chave}.txt`), chave);
    assert.equal(com.r.indexNow, true);
  } finally { com.limpar(); }
  const semDominio = rodar(null, { chaveIndexNow: chave, avisar: () => {} });
  try {
    assert.ok(!semDominio.existe(`${chave}.txt`));
    assert.equal(semDominio.r.indexNow, false);
    assert.ok(semDominio.r.avisos.some(a => a.startsWith("INDEXNOW_KEY ignorada")), semDominio.r.avisos.join(" | "));
  } finally { semDominio.limpar(); }
  const semChave = rodar(URL_SITE);
  try { assert.ok(!semChave.r.arquivos.some(a => /^[A-Za-z0-9-]{8,128}\.txt$/.test(a) && a !== "robots.txt")); } finally { semChave.limpar(); }
  assert.throws(() => rodar(URL_SITE, { chaveIndexNow: "../../x" }), /INDEXNOW_KEY/);
});

// ---------------- o repositório de verdade ----------------

test("repositório: publicar gera saída sem token, com conversor/404 fora do sitemap (com e sem domínio)", () => {
  const site = lerSite(readFileSync(join(RAIZ, "ferramentas", "site.json"), "utf8"));
  for (const url of [site.url, null]) {
    const saida = mkdtempSync(join(tmpdir(), "etf-dist-"));
    try {
      const r = publicar({ raiz: RAIZ, saida, site: { ...site, url }, dataDe: () => DATA, avisar: () => {} });
      // Aviso só de texto pendente em página do sitemap (nenhum .html solto na raiz).
      for (const a of r.avisos) assert.match(a, /vai para o sitemap com class="pendente"/, a);
      // sobre.html vai ao ar; enquanto tiver marcadores do dono (class="pendente"),
      // precisa de noindex e fica fora do sitemap.
      const sobre = readFileSync(join(saida, "sobre.html"), "utf8");
      if (/class="[^"]*\bpendente\b/.test(sobre)) {
        assert.ok(ehNoindex(sobre), "sobre.html com marcadores e sem noindex");
        assert.ok(!r.paginas.includes("/sobre.html"), "sobre.html no sitemap");
      }
      for (const [arquivo, texto] of todosOsTextos(saida)) {
        assert.ok(!texto.includes(TOKEN), `${arquivo} contém ${TOKEN}`);
        assert.ok(!texto.includes("SEU-DOMINIO"), `${arquivo} contém SEU-DOMINIO`);
      }
      assert.ok(ehNoindex(readFileSync(join(saida, "conversor.html"), "utf8")), "conversor.html sem noindex");
      // Apache da hospedagem: 404 do próprio site e https sempre.
      const htaccess = readFileSync(join(saida, ".htaccess"), "utf8");
      assert.match(htaccess, /^ErrorDocument 404 \/404\.html$/m);
      assert.match(htaccess, /RewriteRule \^ https:\/\/%\{HTTP_HOST\}%\{REQUEST_URI\} \[L,R=301\]/);
      for (const fora of ["testes", "docs", "referencia", "prototipo", "ferramentas", "amostras-privadas", "js/tela.js", "js/zpl.js", "package.json", "img/compartilhar.svg"])
        assert.ok(!existsSync(join(saida, fora)), `${fora} não pode ir ao ar`);
      if (url) {
        assert.ok(r.paginas.includes("/") && r.paginas.includes("/ajuda.html") && r.paginas.includes("/privacidade.html"), r.paginas.join(" "));
        assert.ok(!r.paginas.some(p => /conversor|404/.test(p)), r.paginas.join(" "));
        assert.match(readFileSync(join(saida, "robots.txt"), "utf8"), new RegExp(`Sitemap: ${url}/sitemap\\.xml`));
      } else {
        assert.ok(!existsSync(join(saida, "sitemap.xml")));
      }
    } finally { rmSync(saida, { recursive: true, force: true }); }
  }
});

test("conversor.html: noindex e CSP rígida de sempre", () => {
  const html = readFileSync(join(RAIZ, "conversor.html"), "utf8");
  assert.ok(ehNoindex(html));
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; form-action 'none'; base-uri 'none'">`));
  assert.match(html, /<title>[^<]*Etiqueta Térmica Fácil<\/title>/);
});

test("404.html: caminhos a partir da raiz (aparece em URLs fundas) e noindex", () => {
  const html = readFileSync(join(RAIZ, "404.html"), "utf8");
  assert.ok(ehNoindex(html));
  const caminhos = [...html.matchAll(/\b(?:href|src)\s*=\s*"([^"]*)"/g)].map(m => m[1]);
  assert.ok(caminhos.length >= 5, caminhos.join(" "));
  for (const c of caminhos)
    assert.ok(c.startsWith("#") || (c.startsWith("/") && !c.startsWith("//")), `caminho relativo ou externo no 404.html: ${c}`);
  for (const c of caminhos.filter(c => c.startsWith("/") && c !== "/"))
    assert.ok(existsSync(join(RAIZ, c.slice(1))), `404.html aponta para arquivo que não existe: ${c}`);
  for (const esperado of ["/css/estilo.css", "/img/favicon.svg", "/", "/ajuda.html"]) assert.ok(caminhos.includes(esperado), esperado);
});

test("nome do PDF baixado é etiquetas-termica-facil.pdf", () => {
  assert.ok(readFileSync(join(RAIZ, "js", "tela.js"), "utf8").includes('const NOME_PDF = "etiquetas-termica-facil.pdf";'));
});

test("workflow só testa e monta: sem deploy nem permissão do GitHub Pages", () => {
  const pasta = join(RAIZ, ".github", "workflows");
  assert.ok(!existsSync(join(pasta, "publicar.yml")), "publicar.yml (deploy no Pages) deveria ter saído");
  const yml = readFileSync(join(pasta, "testes.yml"), "utf8");
  const ativo = yml.split("\n").filter(l => !/^\s*#/.test(l)).join("\n");
  for (const proibido of ["deploy-pages", "configure-pages", "upload-pages-artifact", "pages: write", "id-token", "indexnow"])
    assert.ok(!ativo.toLowerCase().includes(proibido), proibido);
  for (const passo of ["npm test", "node ferramentas/montar.js --conferir", "node ferramentas/publicar.js dist"])
    assert.ok(ativo.includes(passo), passo);
  assert.match(ativo, /permissions:\s*\n\s*contents: read\s*$/m);
});
