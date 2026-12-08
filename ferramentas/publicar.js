// Monta a pasta _site/ só com os arquivos do site (nunca testes/, docs/,
// referencia/, prototipo/ nem amostras-privadas/). Usado pelo GitHub Actions.
// Sem dependências: node ferramentas/publicar.js
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
// Pasta de saída: _site (padrão, GitHub Actions) ou a passada como argumento, ex.: dist
const nomeSaida = process.argv[2] || "_site";
// Só um nome simples de pasta dentro do projeto (evita apagar outro lugar com rmSync).
if (!/^[\w-]+$/.test(nomeSaida)) throw new Error("Nome de pasta de saída inválido.");
const saida = join(raiz, nomeSaida);

const ARQUIVOS = [
  "index.html", "conversor.html", "ajuda.html", "privacidade.html", "404.html",
  "css/estilo.css", "css/conversor.css",
  "js/moldura.js", "js/anuncios.js", "js/config.js", "js/conversor.js",
  "img",
];
const OPCIONAIS = ["ads.txt", "CNAME"]; // só existem depois que o dono passar ID/domínio

rmSync(saida, { recursive: true, force: true });
mkdirSync(saida, { recursive: true });
for (const item of ARQUIVOS) {
  const origem = join(raiz, item);
  if (!existsSync(origem)) throw new Error(`Arquivo do site não encontrado: ${item}`);
  cpSync(origem, join(saida, item), { recursive: true });
}
for (const item of OPCIONAIS) {
  if (existsSync(join(raiz, item))) cpSync(join(raiz, item), join(saida, item));
}
writeFileSync(join(saida, ".nojekyll"), "");
console.log(`${nomeSaida}/ pronto com`, ARQUIVOS.length, "itens do site.");
