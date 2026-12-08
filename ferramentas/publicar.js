// Monta a pasta do site (dist/ ou _site/) só com os arquivos que vão ao ar (nunca
// testes/, docs/, referencia/, prototipo/, ferramentas/ nem amostras-privadas/).
// Ferramenta de desenvolvimento, sem dependências. Regras em docs/contrato-seo.md.
//
// Uso: node ferramentas/publicar.js [pasta]     (padrão: _site; npm run dist usa dist)
//      INDEXNOW_KEY=<chave> node ferramentas/publicar.js dist   (gera <chave>.txt na raiz)
//
// O endereço do site vem de UM lugar só: ferramentas/site.json. Nas páginas-fonte as
// URLs absolutas do site são escritas com o token __URL_SITE__:
//  - domínio definido: o token vira a URL; gera robots.txt (com Sitemap) e sitemap.xml;
//  - domínio não definido (vazio ou SEU-DOMINIO): remove as tags que têm o token
//    (canonical, og:url, og:image, twitter:image, JSON-LD), robots.txt sem Sitemap e
//    nenhum sitemap.xml.
// Em qualquer caso a saída nunca contém __URL_SITE__ nem SEU-DOMINIO: sobrou, dá erro.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep, extname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const TOKEN = "__URL_SITE__";
export const PROIBIDOS = [TOKEN, "SEU-DOMINIO"];

// Páginas que precisam existir (as demais .html da raiz, como sobre.html, entram se existirem).
const PAGINAS_OBRIGATORIAS = ["index.html", "conversor.html", "ajuda.html", "privacidade.html", "404.html"];
const ARQUIVOS = [
  "css",
  "js/moldura.js", "js/anuncios.js", "js/config.js", "js/conversor.js",
  "img",
];
// Só existem quando o dono criar (ads.txt depende do ID do AdSense).
const OPCIONAIS = ["ads.txt", "favicon.ico", "site.webmanifest", "guias"];
// Arquivos de texto conferidos no fim (token/SEU-DOMINIO não podem sobrar).
const TEXTO = new Set([".html", ".htm", ".css", ".js", ".mjs", ".json", ".txt", ".xml", ".svg", ".webmanifest"]);

// IndexNow aceita chave de 8 a 128 caracteres: letras, números e hífen.
const RE_CHAVE = /^[A-Za-z0-9-]{8,128}$/;

/** URL do site normalizada (https, sem barra no fim) ou null se "não definido". */
export function normalizarUrl(url) {
  if (url === undefined || url === null) return null;
  if (typeof url !== "string") throw new Error("site.json: \"url\" precisa ser texto.");
  const texto = url.trim();
  if (texto === "" || /SEU-DOMINIO/i.test(texto)) return null;
  let u;
  try { u = new URL(texto); } catch { throw new Error(`site.json: endereço inválido: ${texto}`); }
  // Só a raiz de um domínio https: o robots.txt só vale na raiz do endereço.
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== ""))
    throw new Error(`site.json: use só https://dominio, sem caminho, ? ou #: ${texto}`);
  return u.origin;
}

/** Lê o texto do site.json: { nome, url } com url já normalizada (ou null). */
export function lerSite(texto) {
  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error("ferramentas/site.json não é um JSON válido."); }
  if (!dados || typeof dados !== "object") throw new Error("ferramentas/site.json precisa ser um objeto.");
  if (typeof dados.nome !== "string" || !dados.nome.trim()) throw new Error("site.json: falta o \"nome\".");
  return { nome: dados.nome.trim(), url: normalizarUrl(dados.url) };
}

/** Domínio definido: troca o token pela URL. */
export function trocarToken(html, url) {
  return html.split(TOKEN).join(url);
}

/**
 * Domínio não definido: tira cada <link>/<meta> e cada bloco JSON-LD que tem o token
 * (com a linha onde estavam). Sobrar token em outro lugar é erro de quem escreveu a página.
 */
export function removerComToken(html) {
  const semToken = trecho => (trecho.includes(TOKEN) ? "" : trecho);
  return html
    .replace(/^[ \t]*<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script\s*>[ \t]*\r?\n?/gim, semToken)
    .replace(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script\s*>/gi, semToken)
    .replace(/^[ \t]*<(?:link|meta)\b[^>]*>[ \t]*\r?\n?/gim, semToken)
    .replace(/<(?:link|meta)\b[^>]*>/gi, semToken);
}

/** A página pede para não ser indexada (<meta name="robots" content="...noindex...">)? */
export function ehNoindex(html) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const nome = tag.match(/\bname\s*=\s*["']([^"']*)["']/i);
    const conteudo = tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    if (nome && /^(robots|googlebot)$/i.test(nome[1].trim()) && conteudo && /\bnoindex\b/i.test(conteudo[1])) return true;
  }
  return false;
}

/** Caminho público da página: index.html -> "/", guias/x/index.html -> "/guias/x/". */
export function caminhoPublico(rel) {
  const p = rel.split(sep).join("/");
  if (p === "index.html") return "/";
  if (p.endsWith("/index.html")) return "/" + p.slice(0, -"index.html".length);
  return "/" + p;
}

export function escaparXml(texto) {
  return String(texto).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
}

export function gerarRobots(url) {
  const linhas = ["User-agent: *", "Allow: /"];
  if (url) linhas.push("", `Sitemap: ${url}/sitemap.xml`);
  return linhas.join("\n") + "\n";
}

/** paginas: [{ caminho: "/ajuda.html", lastmod: "AAAA-MM-DD" }] */
export function gerarSitemap(url, paginas) {
  const itens = paginas.map(p =>
    `  <url>\n    <loc>${escaparXml(url + encodeURI(p.caminho))}</loc>\n    <lastmod>${escaparXml(p.lastmod)}</lastmod>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itens.join("\n")}\n</urlset>\n`;
}

export function validarChaveIndexNow(chave) {
  if (!RE_CHAVE.test(chave)) throw new Error("INDEXNOW_KEY inválida: use de 8 a 128 letras, números ou hífen.");
  return chave;
}

const hoje = () => new Date().toISOString().slice(0, 10);

/** Data do último commit do arquivo (git log -1 --format=%cs) ou hoje, sem git/sem commit. */
export function dataDoGit(raiz, rel) {
  try {
    const data = execFileSync("git", ["log", "-1", "--format=%cs", "--", rel.split(sep).join("/")], {
      cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return data;
  } catch { /* sem git: usa hoje */ }
  return hoje();
}

function listarArquivos(pasta) {
  return readdirSync(pasta, { recursive: true }).map(String)
    .map(n => join(pasta, n))
    .filter(c => statSync(c).isFile());
}

/**
 * Monta a pasta de saída. Devolve um resumo (para log e testes).
 * @param {{ raiz: string, saida: string, site: { nome: string, url: string|null },
 *           chaveIndexNow?: string, dataDe?: (rel: string) => string }} opcoes
 */
export function publicar({ raiz, saida, site, chaveIndexNow, dataDe }) {
  const url = site.url;
  const datar = dataDe || (rel => dataDoGit(raiz, rel));
  if (chaveIndexNow) validarChaveIndexNow(chaveIndexNow);

  rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });

  // Páginas da raiz: as obrigatórias + qualquer outra .html que exista (ex.: sobre.html).
  for (const p of PAGINAS_OBRIGATORIAS)
    if (!existsSync(join(raiz, p))) throw new Error(`Arquivo do site não encontrado: ${p}`);
  const paginasRaiz = readdirSync(raiz).filter(n => n.endsWith(".html") && statSync(join(raiz, n)).isFile());
  for (const p of paginasRaiz) cpSync(join(raiz, p), join(saida, p));
  for (const item of ARQUIVOS) {
    const origem = join(raiz, item);
    if (!existsSync(origem)) throw new Error(`Arquivo do site não encontrado: ${item}`);
    cpSync(origem, join(saida, item), { recursive: true });
  }
  for (const item of OPCIONAIS) {
    if (existsSync(join(raiz, item))) cpSync(join(raiz, item), join(saida, item), { recursive: true });
  }

  // Token em todas as páginas (raiz e guias) + lista do sitemap.
  const paginasSitemap = [];
  for (const arquivo of listarArquivos(saida).filter(c => /\.html?$/i.test(c))) {
    const rel = relative(saida, arquivo);
    let html = readFileSync(arquivo, "utf8");
    html = url ? trocarToken(html, url) : removerComToken(html);
    if (html.includes(TOKEN)) {
      const linha = html.split("\n").find(l => l.includes(TOKEN)).trim();
      throw new Error(`${rel}: __URL_SITE__ fora das tags previstas (canonical, og:url, og:image, twitter:image, JSON-LD): ${linha}`);
    }
    writeFileSync(arquivo, html);
    const ehGuia = rel.split(sep)[0] === "guias";
    const publica = ehGuia ? rel.split(sep).at(-1) === "index.html" : !rel.includes(sep);
    if (publica && !ehNoindex(html)) paginasSitemap.push({ rel, caminho: caminhoPublico(rel) });
  }
  // Página inicial primeiro, o resto em ordem alfabética (saída estável).
  paginasSitemap.sort((a, b) => (a.caminho === "/" ? -1 : b.caminho === "/" ? 1 : a.caminho.localeCompare(b.caminho)));

  writeFileSync(join(saida, "robots.txt"), gerarRobots(url));
  if (url) {
    const itens = paginasSitemap.map(p => ({ caminho: p.caminho, lastmod: datar(p.rel) }));
    writeFileSync(join(saida, "sitemap.xml"), gerarSitemap(url, itens));
  }

  let indexNow = false;
  if (chaveIndexNow) {
    if (url) { writeFileSync(join(saida, `${chaveIndexNow}.txt`), chaveIndexNow); indexNow = true; }
    else console.warn("INDEXNOW_KEY ignorada: o domínio não está definido em ferramentas/site.json.");
  }

  // Trava final: nada de token nem SEU-DOMINIO em nenhum arquivo de texto da saída.
  for (const arquivo of listarArquivos(saida).filter(c => TEXTO.has(extname(c).toLowerCase()))) {
    const texto = readFileSync(arquivo, "utf8");
    for (const proibido of PROIBIDOS)
      if (texto.includes(proibido)) throw new Error(`${relative(saida, arquivo)} ainda contém ${proibido}.`);
  }

  return {
    url,
    paginas: paginasSitemap.map(p => p.caminho),
    arquivos: listarArquivos(saida).map(c => relative(saida, c).split(sep).join("/")).sort(),
    indexNow,
  };
}

// ---------------- linha de comando ----------------

const ehPrincipal = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (ehPrincipal) {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  // Pasta de saída: _site (padrão) ou a passada como argumento, ex.: dist
  const nomeSaida = process.argv[2] || "_site";
  // Só um nome simples de pasta dentro do projeto (evita apagar outro lugar com rmSync).
  if (!/^[\w-]+$/.test(nomeSaida)) throw new Error("Nome de pasta de saída inválido.");
  const site = lerSite(readFileSync(join(raiz, "ferramentas", "site.json"), "utf8"));
  const chave = process.env.INDEXNOW_KEY ? process.env.INDEXNOW_KEY.trim() : "";
  const r = publicar({ raiz, saida: join(raiz, nomeSaida), site, chaveIndexNow: chave || undefined });
  console.log(`${nomeSaida}/ pronto: ${r.arquivos.length} arquivos.`);
  console.log(r.url
    ? `Domínio: ${r.url}. Sitemap com ${r.paginas.length} páginas: ${r.paginas.join(" ")}`
    : "Domínio NÃO definido em ferramentas/site.json: sem sitemap.xml e sem tags com endereço absoluto.");
  if (r.indexNow) console.log("Arquivo-chave do IndexNow gerado na raiz.");
}
