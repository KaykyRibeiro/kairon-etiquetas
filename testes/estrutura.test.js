// Proteções básicas do repositório (privacidade das amostras reais).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

test(".gitignore ignora a pasta amostras-privadas", () => {
  const gitignore = readFileSync(new URL("../.gitignore", import.meta.url), "utf8");
  assert.match(gitignore, /^amostras-privadas\/$/m);
});

test("git realmente ignora arquivos em amostras-privadas", () => {
  // check-ignore sai com código 0 quando o caminho é ignorado
  const saida = execFileSync("git", ["check-ignore", "amostras-privadas/etiqueta-real.txt"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
  });
  assert.match(saida, /amostras-privadas/);
});

test("js/ (recursivo) não importa de testes/ nem de referencia/, não usa rede nem guarda dados", async () => {
  const { readdirSync } = await import("node:fs");
  const { join, relative } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const raiz = fileURLToPath(new URL("../js/", import.meta.url));
  const arquivos = readdirSync(raiz, { recursive: true })
    .map(String)
    .filter(n => /\.(m?js|cjs)$/.test(n))
    .map(n => join(raiz, n));
  assert.ok(arquivos.length > 0, "js/ sem arquivos .js");
  const proibidos = [
    [/(?:from|import)\s*\(?\s*["'][^"']*(?:testes|referencia)[\/]/, "importa de testes/ ou referencia/"],
    [/\bfetch\s*\(/, "usa fetch"],
    [/\bXMLHttpRequest\b/, "usa XMLHttpRequest"],
    [/\bsendBeacon\b/, "usa sendBeacon"],
    [/\bWebSocket\b/, "usa WebSocket"],
    [/\bEventSource\b/, "usa EventSource"],
    [/\bpostMessage\b/, "usa postMessage"],
    [/\blocalStorage\b/, "usa localStorage"],
    [/\bsessionStorage\b/, "usa sessionStorage"],
    [/\bindexedDB\b/, "usa indexedDB"],
    [/\bconsole\s*\./, "usa console."],
    [/\bnew\s+Image\b/, "usa new Image"],
    [/\b(?:Shared)?Worker\s*\(/, "usa Worker"],
    [/\bimportScripts\b/, "usa importScripts"],
    [/\bnavigator\b/, "usa navigator"],
  ];
  const problemas = [];
  for (const arquivo of arquivos) {
    const codigo = readFileSync(arquivo, "utf8");
    for (const [re, motivo] of proibidos) if (re.test(codigo)) problemas.push(`js/${relative(raiz, arquivo)} ${motivo}`);
  }
  assert.deepEqual(problemas, []);
});
