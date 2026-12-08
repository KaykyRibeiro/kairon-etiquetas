// Avisa os buscadores (Bing, Yandex e outros do IndexNow) que as páginas mudaram.
// Roda SÓ manualmente, pelo dono, no computador dele, DEPOIS de subir o dist/.
// Nunca vai ao ar (ferramentas/ não é publicada) e não tem relação com o conversor:
// só envia a lista de endereços públicos do sitemap, nada de etiqueta.
//
// Passo a passo:
//  1. Gere uma chave (ex.: 32 letras/números) e guarde fora do repositório.
//  2. INDEXNOW_KEY=<chave> npm run dist        (gera dist/<chave>.txt e dist/sitemap.xml)
//  3. Suba o conteúdo de dist/ na raiz do site.
//  4. INDEXNOW_KEY=<chave> node ferramentas/indexnow.js            (só mostra o que enviaria)
//     INDEXNOW_KEY=<chave> node ferramentas/indexnow.js --enviar   (envia de verdade)
//
// Antes de enviar, confere se https://<site>/<chave>.txt já está no ar com a chave.
// Sem dependências (fetch nativo do Node 22+).

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lerSite, validarChaveIndexNow } from "./publicar.js";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const enviar = process.argv.includes("--enviar");
const pasta = process.argv.slice(2).find(a => !a.startsWith("--")) || "dist";
if (!/^[\w-]+$/.test(pasta)) throw new Error("Nome de pasta inválido.");

const chave = validarChaveIndexNow((process.env.INDEXNOW_KEY || "").trim());
const site = lerSite(readFileSync(join(raiz, "ferramentas", "site.json"), "utf8"));
if (!site.url) throw new Error("Domínio não definido em ferramentas/site.json.");

const arquivoSitemap = join(raiz, pasta, "sitemap.xml");
if (!existsSync(arquivoSitemap)) throw new Error(`${pasta}/sitemap.xml não existe. Rode npm run dist antes.`);
const urls = [...readFileSync(arquivoSitemap, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(m => m[1].replace(/&amp;/g, "&"))
  .filter(u => u.startsWith(site.url + "/")); // só endereços do próprio site
if (urls.length === 0) throw new Error("Nenhum endereço do site no sitemap.");

const host = new URL(site.url).host;
const corpo = { host, key: chave, keyLocation: `${site.url}/${chave}.txt`, urlList: urls };

if (!enviar) {
  console.log("Simulação (nada foi enviado). Para enviar, rode de novo com --enviar.");
  console.log(JSON.stringify(corpo, null, 2)); // a chave é pública por natureza (fica no site)
} else {
  const resposta = await fetch(corpo.keyLocation, { cache: "no-store" });
  const publicado = resposta.ok ? (await resposta.text()).trim() : "";
  if (publicado !== chave)
    throw new Error(`O arquivo ${corpo.keyLocation} não está no ar com a chave. Suba o dist/ antes.`);
  const r = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(corpo),
  });
  // 200 = recebido; 202 = recebido, chave ainda em validação.
  console.log(`IndexNow respondeu ${r.status} ${r.statusText} para ${urls.length} endereços.`);
  if (r.status !== 200 && r.status !== 202) process.exitCode = 1;
}
