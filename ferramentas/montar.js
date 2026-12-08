// Monta js/conversor.js: os módulos do conversor num único script CLÁSSICO.
// Ferramenta só de desenvolvimento (não vai ao ar), sem dependências.
//
// Por quê: o conversor roda num iframe sandbox SEM allow-same-origin, ou seja, com
// origem opaca ("null"). Um <script type="module"> é buscado em modo CORS, e a partir
// de origem "null" a busca falha em host estático sem Access-Control-Allow-Origin.
// Script clássico é buscado sem CORS e funciona. Os módulos continuam sendo a fonte
// (testados no Node); este arquivo só os embrulha.
//
// Cada módulo vira uma função isolada (os nomes internos não colidem: MAX_PARTES,
// MSG_INTERNO etc. existem em mais de um módulo) que devolve o que ele exporta.
// Só aceita as formas usadas no projeto; qualquer outra forma de import/export para
// a montagem com erro, em vez de gerar um arquivo quebrado.
//
// Uso: npm run montar          (grava js/conversor.js)
//      node ferramentas/montar.js --conferir   (sai com erro se o arquivo estiver velho)

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Ordem de dependência: cada módulo só importa dos anteriores.
export const MODULOS = ["imagem", "zpl", "bitmap", "pdf", "png", "tela"];
export const SAIDA = "js/conversor.js";

const NOME = "[A-Za-z_$][\\w$]*";

function embrulhar(nome, codigo, prontos) {
  const exportados = [];
  let corpo = codigo.replace(/\r\n/g, "\n");

  // import { a, b as c } from "./x.js";
  corpo = corpo.replace(/^import\s*\{([^}]*)\}\s*from\s*["']\.\/([\w-]+)\.js["'];?[ \t]*$/gm, (_, lista, origem) => {
    if (!prontos.has(origem)) throw new Error(`${nome}.js importa de ${origem}.js, que não vem antes na montagem`);
    const nomes = lista.split(",").map(s => s.trim()).filter(Boolean).map(s => {
      const m = s.match(new RegExp(`^(${NOME})(?:\\s+as\\s+(${NOME}))?$`));
      if (!m) throw new Error(`${nome}.js: import não suportado: ${s}`);
      return m[2] ? `${m[1]}: ${m[2]}` : m[1];
    });
    return `const { ${nomes.join(", ")} } = modulos.${origem};`;
  });

  // export { a, b };  (reexportação de nomes já importados)
  corpo = corpo.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_, lista) => {
    for (const s of lista.split(",").map(s => s.trim()).filter(Boolean)) {
      if (!new RegExp(`^${NOME}$`).test(s)) throw new Error(`${nome}.js: export não suportado: ${s}`);
      exportados.push(s);
    }
    return "";
  });

  // export const|let|function|async function|class NOME
  corpo = corpo.replace(new RegExp(`^export\\s+((?:async\\s+)?function\\*?|class|const|let)\\s+(${NOME})`, "gm"), (_, tipo, id) => {
    exportados.push(id);
    return `${tipo} ${id}`;
  });

  const sobra = corpo.match(/^\s*(import|export)\b.*$/m);
  if (sobra) throw new Error(`${nome}.js: forma de import/export não suportada: ${sobra[0].trim()}`);
  if (/\bimport\s*\(|\bimport\.meta\b/.test(corpo)) throw new Error(`${nome}.js: import dinâmico/import.meta não suportado`);

  // Sem recuo: recuar mudaria o conteúdo de strings de várias linhas (template literals).
  return `// ---- js/${nome}.js ----\nmodulos.${nome} = (function () {\n${corpo.trimEnd()}\n  return { ${exportados.join(", ")} };\n})();\n`;
}

export function montar(raiz = fileURLToPath(new URL("..", import.meta.url)), modulos = MODULOS) {
  const prontos = new Set();
  let saida =
    "// ARQUIVO GERADO por ferramentas/montar.js (npm run montar). NÃO EDITE À MÃO:\n" +
    "// edite js/imagem.js, zpl.js, bitmap.js, pdf.js, png.js e tela.js e rode a montagem.\n" +
    "// Script clássico (não-módulo) porque o conversor roda em iframe sandbox de origem opaca.\n" +
    "(function () {\n\"use strict\";\nconst modulos = {};\n\n";
  for (const nome of modulos) {
    const codigo = readFileSync(join(raiz, "js", nome + ".js"), "utf8");
    saida += embrulhar(nome, codigo, prontos) + "\n";
    prontos.add(nome);
  }
  return saida + "})();\n";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const raiz = fileURLToPath(new URL("..", import.meta.url));
  const novo = montar(raiz);
  const caminho = join(raiz, SAIDA);
  if (process.argv.includes("--conferir")) {
    let atual = "";
    try { atual = readFileSync(caminho, "utf8").replace(/\r\n/g, "\n"); } catch {}
    if (atual !== novo) { console.error(`${SAIDA} está desatualizado. Rode: npm run montar`); process.exit(1); }
    console.log(`${SAIDA} está atualizado.`);
  } else {
    writeFileSync(caminho, novo);
    console.log(`${SAIDA} gravado (${novo.length} caracteres).`);
  }
}
