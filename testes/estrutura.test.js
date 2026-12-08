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
    [/\bRTCPeerConnection\b/, "usa RTCPeerConnection"],
    [/\blocation\s*(?:=(?!=)|\.(?:href|assign|replace)\b)/, "navega (location)"],
    [/\bwindow\.open\s*\(/, "usa window.open"],
    [/\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b|\bdocument\.write(?:ln)?\s*\(/, "monta HTML a partir de texto"],
    [/\bdocument\.cookie\b/, "usa document.cookie"],
    [/\bwindow\.name\b/, "usa window.name"],
    [/\bhistory\.(?:push|replace)State\b/, "mexe no histórico"],
    [/\beval\s*\(|\bnew\s+Function\b/, "executa código de texto (eval/new Function)"],
  ];
  const problemas = [];
  // Única exceção: a tela do conversor (e o arquivo montado a partir dela) avisa a
  // moldura da ALTURA, um número, numa única chamada com esta forma exata.
  const ALTURA = 'window.parent.postMessage({ tipo: "altura", valor: altura }, "*");';
  const comAltura = new Set(["tela.js", "conversor.js"]);
  for (const arquivo of arquivos) {
    let codigo = readFileSync(arquivo, "utf8");
    const nome = relative(raiz, arquivo);
    if (comAltura.has(nome)) {
      const vezes = codigo.split(ALTURA).length - 1;
      if (vezes !== 1) problemas.push(`js/${nome} deveria ter exatamente 1 postMessage de altura (tem ${vezes})`);
      codigo = codigo.split(ALTURA).join("");
    }
    // Exceção da MOLDURA (não do conversor): js/anuncios.js lembra o "Entendi" do aviso
    // de cookies. Só essa chave é permitida; nada da etiqueta passa pela moldura.
    const regras = nome === "anuncios.js"
      ? proibidos.filter(([, motivo]) => motivo !== "usa localStorage")
      : proibidos;
    if (nome === "anuncios.js") {
      // Chave fixa, declarada literalmente, e só getItem/setItem com ela.
      if (!codigo.includes('const CHAVE_AVISO = "kairon-aviso-cookies";'))
        problemas.push('js/anuncios.js deveria declarar const CHAVE_AVISO = "kairon-aviso-cookies";');
      if (/localStorage\s*\[/.test(codigo)) problemas.push("js/anuncios.js acessa localStorage com colchetes");
      const permitidos = /\blocalStorage\.(?:getItem\(CHAVE_AVISO\)|setItem\(CHAVE_AVISO,)/g;
      const sobra = codigo.replace(permitidos, "");
      if (/\blocalStorage\b/.test(sobra)) problemas.push("js/anuncios.js usa localStorage fora de getItem(CHAVE_AVISO)/setItem(CHAVE_AVISO, ...)");
    }
    for (const [re, motivo] of regras) if (re.test(codigo)) problemas.push(`js/${nome} ${motivo}`);
  }
  assert.deepEqual(problemas, []);
});

test("conversor: o valor da altura enviado à moldura é só um inteiro limitado", () => {
  const codigo = readFileSync(new URL("../js/tela.js", import.meta.url), "utf8");
  // Múltiplo de 100 px (menos detalhe sobre o conteúdo), limitado entre ALTURA_MIN e ALTURA_MAX
  assert.ok(codigo.includes(
    "const altura = Math.min(ALTURA_MAX, Math.max(ALTURA_MIN, Math.ceil(raiz.getBoundingClientRect().height / 100) * 100));"));
  assert.match(codigo, /const ALTURA_MIN = 300;/);
  assert.match(codigo, /const ALTURA_MAX = 20000;/);
});
