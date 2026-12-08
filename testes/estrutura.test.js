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
