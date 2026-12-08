// Teste do conversor no Chrome DE VERDADE, sem dependências.
// Usa o Chrome instalado em modo headless, controlado pelo Chrome DevTools Protocol
// pelo WebSocket nativo do Node (22+), e um servidor http mínimo da pasta do projeto.
//
// Confere:
//  1. a moldura (index.html, ou testes/navegador/moldura-teste.html se ele não existir)
//     abre o conversor em iframe sandbox de origem opaca, e o script e o CSS carregam;
//  2. arquivo injetado no <input type=file> DENTRO do iframe vira etiquetas prontas;
//  3. Baixar PDF faz o download e o PDF é idêntico ao do gerarPdf no Node;
//  4. nenhuma requisição de rede leva bytes do arquivo (todas são GET sem corpo de
//     arquivos estáticos do site);
//  5. zero erros de CSP (e zero erros em geral) no console;
//  6. a única mensagem do conversor para a moldura é { tipo: "altura", valor: inteiro };
//  7. erro com mensagem clara e foco no título; Limpar volta ao início;
//  8. Page.printToPDF do conversor em sandbox: 1 página de 100 x 150 mm por etiqueta,
//     com a imagem na resolução nativa.
//
// Uso: npm run teste:navegador   (CHROME=caminho/do/chrome para outro executável)

import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, extname, normalize, sep } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

import { lerZpl } from "../../js/zpl.js";
import { montarTodas } from "../../js/bitmap.js";
import { gerarPdf } from "../../js/pdf.js";

const RAIZ = fileURLToPath(new URL("../../", import.meta.url));
const FIXTURES = join(RAIZ, "testes", "fixtures");
const SAIDA = join(RAIZ, "testes", "saida");
const SANDBOX = "allow-scripts allow-modals allow-downloads";
// URL_BASE=https://…/ roda contra o site publicado, sem servidor local.
const URL_BASE = process.env.URL_BASE ? new URL(process.env.URL_BASE.endsWith("/") ? process.env.URL_BASE : process.env.URL_BASE + "/") : null;
const usaIndex = () => !!URL_BASE || (existsSync(join(RAIZ, "index.html")) && process.env.MOLDURA !== "teste");

let falhas = 0;
const ok = (cond, texto, detalhe) => {
  if (cond) console.log("  ok   " + texto);
  else { falhas++; console.log("  FALHA " + texto + (detalhe !== undefined ? "\n        " + JSON.stringify(detalhe) : "")); }
};
const esperar = ms => new Promise(r => setTimeout(r, ms));

// ---------------- servidor estático ----------------

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json",
};
const requisicoesServidor = [];

function iniciarServidor() {
  const servidor = createServer((req, res) => {
    const corpo = [];
    req.on("data", c => corpo.push(c));
    req.on("end", () => {
      const bytes = Buffer.concat(corpo);
      const url = new URL(req.url, "http://x");
      const registro = { metodo: req.method, caminho: url.pathname, busca: url.search, corpo: bytes.length, status: 0 };
      requisicoesServidor.push(registro);
      const caminho = normalize(join(RAIZ, decodeURIComponent(url.pathname)));
      if (req.method !== "GET" || !caminho.startsWith(RAIZ) || !existsSync(caminho) || statSync(caminho).isDirectory()) {
        registro.status = 404;
        res.writeHead(404, { "content-type": "text/plain" });
        return res.end("nao encontrado");
      }
      const cab = { "content-type": TIPOS[extname(caminho)] || "application/octet-stream", "cache-control": "no-store" };
      // ?sandbox=1: o conversor aberto direto, mas com o MESMO sandbox do iframe (origem opaca).
      if (url.searchParams.get("sandbox") === "1") cab["content-security-policy"] = "sandbox " + SANDBOX;
      registro.status = 200;
      res.writeHead(200, cab);
      res.end(readFileSync(caminho));
    });
  });
  return new Promise(r => servidor.listen(0, "127.0.0.1", () => r(servidor)));
}

// ---------------- Chrome + CDP ----------------

function acharChrome() {
  const candidatos = [
    process.env.CHROME,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidatos.find(c => existsSync(c));
}

async function abrirChrome(perfil) {
  const exe = acharChrome();
  if (!exe) throw new Error("Chrome não encontrado. Defina CHROME=caminho/do/chrome.");
  const proc = spawn(exe, [
    "--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + perfil,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-gpu",
    "--disable-background-networking", "--disable-component-update", "--disable-sync", "about:blank",
  ], { stdio: "ignore" });
  const arquivo = join(perfil, "DevToolsActivePort");
  for (let i = 0; i < 200 && !existsSync(arquivo); i++) await esperar(50);
  let linhas = [];
  for (let i = 0; i < 100; i++) {
    linhas = existsSync(arquivo) ? readFileSync(arquivo, "utf8").trim().split(/\r?\n/) : [];
    if (linhas.length >= 2) break;
    await esperar(50);
  }
  if (linhas.length < 2) throw new Error("Chrome não abriu a porta de depuração.");
  return { proc, ws: `ws://127.0.0.1:${linhas[0]}${linhas[1]}`, exe };
}

class Cdp {
  constructor(url) {
    this.id = 0;
    this.pendentes = new Map();
    this.ouvintes = [];
    this.ws = new WebSocket(url);
    this.ws.addEventListener("message", ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== undefined) {
        const p = this.pendentes.get(msg.id);
        this.pendentes.delete(msg.id);
        if (msg.error) p.rejeitar(new Error(p.metodo + ": " + msg.error.message));
        else p.resolver(msg.result);
      } else {
        for (const f of this.ouvintes) f(msg.method, msg.params, msg.sessionId);
      }
    });
    this.aberto = new Promise((r, j) => { this.ws.addEventListener("open", r); this.ws.addEventListener("error", j); });
  }
  enviar(metodo, params = {}, sessionId) {
    const id = ++this.id;
    const msg = { id, method: metodo, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((resolver, rejeitar) => {
      this.pendentes.set(id, { resolver, rejeitar, metodo });
      this.ws.send(JSON.stringify(msg));
    });
  }
  ouvir(f) { this.ouvintes.push(f); }
  fechar() { this.ws.close(); }
}

// Uma aba com tudo registrado: contextos JS de todos os frames (inclusive iframe em
// outro processo), requisições de rede, console e erros.
async function abrirAba(cdp, rotulo) {
  const { targetId } = await cdp.enviar("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp.enviar("Target.attachToTarget", { targetId, flatten: true });
  const aba = { targetId, sessao: sessionId, sessoes: new Set([sessionId]), contextos: [], rede: [], console: [], navegacoes: [], rotulo };
  cdp.ouvir((metodo, p, sid) => {
    if (sid === sessionId && metodo === "Page.frameNavigated" && !p.frame.parentId) aba.navegacoes.push(p.frame.url);
  });

  cdp.ouvir((metodo, p, sid) => {
    if (!sid || !aba.sessoes.has(sid)) return;
    if (metodo === "Runtime.executionContextCreated") aba.contextos.push({ sid, ...p.context });
    else if (metodo === "Runtime.executionContextDestroyed") aba.contextos = aba.contextos.filter(c => !(c.sid === sid && c.id === p.executionContextId));
    else if (metodo === "Runtime.executionContextsCleared") aba.contextos = aba.contextos.filter(c => c.sid !== sid);
    else if (metodo === "Network.requestWillBeSent") aba.rede.push({ url: p.request.url, metodo: p.request.method, corpo: !!p.request.hasPostData || !!p.request.postData, tipo: p.type });
    else if (metodo === "Log.entryAdded") aba.console.push({ nivel: p.entry.level, origem: p.entry.source, texto: p.entry.text, url: p.entry.url });
    else if (metodo === "Runtime.consoleAPICalled") aba.console.push({ nivel: p.type, origem: "console", texto: p.args.map(a => a.value ?? a.description).join(" ") });
    else if (metodo === "Runtime.exceptionThrown") aba.console.push({ nivel: "error", origem: "exception", texto: p.exceptionDetails.exception?.description || p.exceptionDetails.text });
    else if (metodo === "Target.attachedToTarget") prepararSessao(p.sessionId, true);
  });

  async function prepararSessao(sid, filha) {
    aba.sessoes.add(sid);
    await Promise.all([
      cdp.enviar("Runtime.enable", {}, sid), cdp.enviar("Network.enable", {}, sid), cdp.enviar("Log.enable", {}, sid),
      cdp.enviar("Page.enable", {}, sid).catch(() => {}),
    ]);
    await cdp.enviar("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, sid);
    if (filha) await cdp.enviar("Runtime.runIfWaitingForDebugger", {}, sid);
  }
  await prepararSessao(sessionId, false);

  // Registra, na página de fora, toda mensagem recebida (para conferir que só chega a altura).
  await cdp.enviar("Page.addScriptToEvaluateOnNewDocument", {
    source: `if (window === window.top) { window.__mensagens = []; addEventListener("message", e => {
      const q = document.getElementById("conversor");
      let dados; try { dados = JSON.parse(JSON.stringify(e.data)); } catch { dados = String(e.data); }
      window.__mensagens.push({ dados, doConversor: !!q && e.source === q.contentWindow, origem: e.origin });
    }, true); }`,
  }, sessionId);
  return aba;
}

async function avaliar(cdp, ctx, expressao, { gesto = false, objeto = false } = {}) {
  const r = await cdp.enviar("Runtime.evaluate", {
    expression: expressao, contextId: ctx.id, awaitPromise: true, returnByValue: !objeto, userGesture: gesto,
  }, ctx.sid);
  if (r.exceptionDetails) throw new Error("erro no navegador: " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return objeto ? r.result : r.result.value;
}

async function esperarAte(descricao, f, limite = 15000) {
  const fim = Date.now() + limite;
  let ultimo;
  while (Date.now() < fim) {
    try { ultimo = await f(); if (ultimo) return ultimo; } catch (e) { ultimo = e.message; }
    await esperar(100);
  }
  throw new Error("tempo esgotado esperando: " + descricao + " (último: " + JSON.stringify(ultimo) + ")");
}

// Contexto JS (padrão) do documento conversor.html, esteja ele no processo da moldura ou não.
async function contextoConversor(cdp, aba) {
  return esperarAte("contexto do conversor", async () => {
    for (const c of aba.contextos.filter(c => c.auxData?.isDefault)) {
      try {
        const v = await avaliar(cdp, c, `location.pathname.endsWith("/conversor.html") && document.readyState === "complete" && document.body.dataset.estado`);
        if (v) return c;
      } catch { /* contexto sumiu */ }
    }
    return null;
  });
}

// Contexto JS da página de fora (a moldura).
async function contextoMoldura(cdp, aba) {
  return esperarAte("contexto da moldura", async () => {
    for (const c of aba.contextos.filter(c => c.sid === aba.sessao && c.auxData?.isDefault)) {
      try { if (await avaliar(cdp, c, `window === window.top && Array.isArray(window.__mensagens) && !!document.getElementById("conversor")`)) return c; } catch {}
    }
    return null;
  });
}

async function injetarArquivos(cdp, ctx, nomes) {
  const obj = await avaliar(cdp, ctx, `document.getElementById("arquivo")`, { objeto: true });
  await cdp.enviar("DOM.enable", {}, ctx.sid);
  await cdp.enviar("DOM.setFileInputFiles", { files: nomes.map(n => join(FIXTURES, n)), objectId: obj.objectId }, ctx.sid);
}

async function pdfNoNode(nomes) {
  const paginas = [];
  for (const n of nomes) paginas.push(...montarTodas((await lerZpl(readFileSync(join(FIXTURES, n), "utf8"))).etiquetas));
  return Buffer.from(await gerarPdf(paginas));
}

// Páginas e tamanhos de um PDF gerado pelo Chrome (texto dos dicionários).
function paginasPdf(buf) {
  const texto = buf.toString("latin1");
  const caixas = [...texto.matchAll(/\/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s*\]/g)]
    .map(m => [Number(m[3]) - Number(m[1]), Number(m[4]) - Number(m[2])]);
  const paginas = (texto.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  const imagens = [...texto.matchAll(/\/Subtype\s*\/Image[\s\S]{0,400}?>>/g)].map(m => {
    const w = m[0].match(/\/Width\s+(\d+)/), h = m[0].match(/\/Height\s+(\d+)/);
    return w && h ? Number(w[1]) + "x" + Number(h[1]) : "?";
  });
  return { paginas, caixas, imagens };
}

const ehErroCsp = l => /Content Security Policy|Refused to (load|execute|apply|connect|frame)|violates/i.test(l.texto);

// ---------------- cenários ----------------

async function baixar(cdp, ctx, pastaDownload, eventos, nomesFixture, rotulo) {
  const antes = eventos.length;
  await avaliar(cdp, ctx, `document.getElementById("baixar-pdf").click()`, { gesto: true });
  const fim = await esperarAte("download completo", () => eventos.slice(antes).find(e => e.metodo === "Browser.downloadProgress" && e.p.state === "completed")
    || eventos.slice(antes).find(e => e.metodo === "Browser.downloadProgress" && e.p.state === "canceled"), 15000);
  ok(fim.p.state === "completed", `${rotulo}: download do PDF terminou`, fim.p.state);
  const comeco = eventos.slice(antes).find(e => e.metodo === "Browser.downloadWillBegin");
  ok(comeco && comeco.p.suggestedFilename === "etiquetas-termica-facil.pdf", `${rotulo}: nome sugerido etiquetas-termica-facil.pdf`, comeco?.p.suggestedFilename);
  ok(comeco && comeco.p.url.startsWith("blob:"), `${rotulo}: o PDF vem de uma URL blob: local (não da rede)`, comeco?.p.url);
  const caminho = join(pastaDownload, fim.p.guid);
  const baixado = await esperarAte("arquivo baixado no disco", () => existsSync(caminho) && readFileSync(caminho));
  const esperado = await pdfNoNode(nomesFixture);
  ok(Buffer.compare(baixado, esperado) === 0, `${rotulo}: PDF baixado (${baixado.length} bytes) é idêntico ao gerarPdf do Node`, { baixado: baixado.length, esperado: esperado.length });
  const aviso = await avaliar(cdp, ctx, `document.getElementById("aviso-acao").textContent`);
  ok(/PDF baixado/.test(aviso), `${rotulo}: aviso "PDF baixado" na tela`, aviso);
  return baixado;
}

async function cenarioMoldura(cdp, base, pastaDownload, eventosBrowser) {
  const pagina = usaIndex() ? "/index.html" : "/testes/navegador/moldura-teste.html";
  console.log(`\n# Moldura: ${pagina}${usaIndex() ? "" : " (index.html não existe)"}`);
  const aba = await abrirAba(cdp, "moldura");
  await cdp.enviar("Page.navigate", { url: base + pagina }, aba.sessao);
  const ctx = await contextoConversor(cdp, aba);

  const ctxMoldura = await contextoMoldura(cdp, aba);
  const quadro = await avaliar(cdp, ctxMoldura, `(() => { const q = document.getElementById("conversor"); return { sandbox: q.getAttribute("sandbox"), src: q.getAttribute("src"), title: q.getAttribute("title") }; })()`);
  ok(quadro.sandbox === SANDBOX, `iframe com sandbox="${SANDBOX}"`, quadro);

  const ambiente = await avaliar(cdp, ctx, `({
    origem: self.origin, estado: document.body.dataset.estado,
    cssAplicado: getComputedStyle(document.querySelector(".zona")).borderTopStyle,
    escolher: !!document.getElementById("escolher"),
    compressao: typeof CompressionStream === "function" && typeof DecompressionStream === "function",
  })`);
  ok(ambiente.origem === "null", "conversor tem origem opaca (self.origin === \"null\")", ambiente.origem);
  ok(ambiente.estado === "vazio", "script clássico carregou e a tela começou em \"vazio\"", ambiente.estado);
  ok(ambiente.cssAplicado === "dashed", "CSS do conversor aplicado (style-src 'self' funciona em origem opaca)", ambiente.cssAplicado);

  // 1) formato-shopee: 2 etiquetas
  await injetarArquivos(cdp, ctx, ["formato-shopee.zpl"]);
  await esperarAte("estado pronto", () => avaliar(cdp, ctx, `document.body.dataset.estado === "pronto"`));
  const pronto = await avaliar(cdp, ctx, `({
    contagem: document.getElementById("contagem").textContent,
    origem: document.getElementById("origem").textContent,
    previas: [...document.querySelectorAll("#grade img")].map(i => i.alt),
    legendas: [...document.querySelectorAll("#grade figcaption")].map(f => f.textContent),
    impressao: [...document.querySelectorAll("#impressao img")].map(i => i.src.slice(0, 5)),
    foco: document.activeElement && document.activeElement.id,
    voz: document.getElementById("status").textContent,
    etapa: document.querySelector(".trilha li[aria-current=step]").dataset.etapa,
  })`);
  ok(pronto.contagem === "2 etiquetas prontas", "aparecem \"2 etiquetas prontas\"", pronto.contagem);
  ok(pronto.origem === "do arquivo formato-shopee.zpl", "nome do arquivo na tela", pronto.origem);
  ok(JSON.stringify(pronto.previas) === JSON.stringify(["Etiqueta 1 de 2", "Etiqueta 2 de 2"]), "2 prévias com alt \"Etiqueta N de M\"", pronto.previas);
  ok(pronto.legendas.every(l => l.endsWith("10 × 15 cm")), "legendas com 10 × 15 cm", pronto.legendas);
  ok(pronto.impressao.length === 2 && pronto.impressao.every(s => s === "blob:"), "2 imagens de impressão em blob:", pronto.impressao);
  ok(pronto.foco === "contagem", "foco vai para a contagem (no Chrome, iframe de outra origem precisa de allow=\"focus-without-user-activation\" na moldura)", pronto.foco);
  ok(pronto.voz === "2 etiquetas prontas.", "aria-live anuncia a contagem", pronto.voz);
  ok(pronto.etapa === "2", "trilha na etapa 2 (Confira)", pronto.etapa);
  const nativo = await esperarAte("prévias carregadas", () => avaliar(cdp, ctx,
    `(() => { const i = [...document.querySelectorAll("#impressao img")]; return i.every(x => x.complete && x.naturalWidth) && i.map(x => x.naturalWidth + "x" + x.naturalHeight); })()`));
  ok(nativo.every(t => t === "800x1200"), "imagens de impressão na resolução nativa 800x1200", nativo);

  await baixar(cdp, ctx, pastaDownload, eventosBrowser, ["formato-shopee.zpl"], "shopee");

  // Imprimir: window.print() dentro do iframe sandbox (allow-modals). No headless não abre janela.
  await avaliar(cdp, ctx, `document.getElementById("imprimir").click()`, { gesto: true });
  await esperar(500);
  const etapa3 = await avaliar(cdp, ctx, `document.querySelector(".trilha li[aria-current=step]").dataset.etapa`);
  ok(etapa3 === "3", "depois de imprimir, trilha na etapa 3", etapa3);

  // 2) Limpar, depois dois arquivos de uma vez: 3 etiquetas
  await avaliar(cdp, ctx, `document.getElementById("limpar").click()`, { gesto: true });
  const limpo = await avaliar(cdp, ctx, `({ estado: document.body.dataset.estado, foco: document.activeElement.id, imgs: document.querySelectorAll("img").length })`);
  ok(limpo.estado === "vazio" && limpo.foco === "escolher" && limpo.imgs === 0, "Limpar volta ao início, foco em Escolher arquivo, sem imagens", limpo);

  await injetarArquivos(cdp, ctx, ["formato-shopee.zpl", "calibracao-203.zpl"]);
  await esperarAte("estado pronto (2 arquivos)", () => avaliar(cdp, ctx, `document.body.dataset.estado === "pronto"`));
  const dois = await avaliar(cdp, ctx, `({ contagem: document.getElementById("contagem").textContent, origem: document.getElementById("origem").textContent, n: document.querySelectorAll("#impressao img").length })`);
  ok(dois.contagem === "3 etiquetas prontas" && dois.n === 3, "dois arquivos de uma vez: 3 etiquetas prontas", dois);
  ok(dois.origem === "de 2 arquivos: formato-shopee.zpl, calibracao-203.zpl", "nomes dos dois arquivos", dois.origem);
  await baixar(cdp, ctx, pastaDownload, eventosBrowser, ["formato-shopee.zpl", "calibracao-203.zpl"], "2 arquivos");

  // 3) Erro: ZPL desenhado por comandos
  await avaliar(cdp, ctx, `document.getElementById("limpar").click()`, { gesto: true });
  await injetarArquivos(cdp, ctx, ["texto-fd.zpl"]);
  await esperarAte("estado erro", () => avaliar(cdp, ctx, `document.body.dataset.estado === "erro"`));
  const erro = await avaliar(cdp, ctx, `({ msg: document.getElementById("erro-mensagem").textContent, nome: document.getElementById("erro-nome").textContent, foco: document.activeElement.id, alerta: !!document.querySelector("[role=alert]:not([hidden])") })`);
  ok(/desenhado por comandos/.test(erro.msg), "erro: mensagem clara para ZPL desenhado por comandos", erro.msg);
  ok(erro.nome === "texto-fd.zpl" && erro.foco === "titulo-erro" && erro.alerta, "erro: nome do arquivo, foco no título, role=alert", erro);

  // 4) Arquivo vazio
  await injetarArquivos(cdp, ctx, ["vazio.zpl"]);
  await esperarAte("erro do arquivo vazio", () => avaliar(cdp, ctx, `document.body.dataset.estado === "erro" && document.getElementById("erro-nome").textContent === "vazio.zpl"`));
  const vazio = await avaliar(cdp, ctx, `document.getElementById("erro-mensagem").textContent`);
  ok(/Nenhuma etiqueta encontrada/.test(vazio), "erro: arquivo vazio", vazio);

  // Mensagens para a moldura. Espera a última altura (ResizeObserver + postMessage são
  // assíncronos) bater com o conteúdo arredondado para cima em múltiplos de 100.
  let conteudo = 0, esperada = 0;
  const assentou = await esperarAte("altura assentar", async () => {
    conteudo = await avaliar(cdp, ctx, `document.getElementById("raiz").getBoundingClientRect().height`);
    esperada = Math.min(20000, Math.max(300, Math.ceil(conteudo / 100) * 100));
    const ms = (await avaliar(cdp, ctxMoldura, `window.__mensagens`)).filter(m => m.doConversor);
    return ms.at(-1)?.dados.valor === esperada;
  }, 5000).catch(() => false);
  ok(assentou, `altura arredondada: conteúdo ${conteudo}px -> ${esperada}px`);
  const mensagens = await avaliar(cdp, ctxMoldura, `window.__mensagens`);
  const doConversor = mensagens.filter(m => m.doConversor);
  ok(doConversor.length > 0, `conversor mandou ${doConversor.length} mensagem(ns) de altura`);
  const formaCerta = m => m.dados && typeof m.dados === "object" && JSON.stringify(Object.keys(m.dados).sort()) === '["tipo","valor"]'
    && m.dados.tipo === "altura" && Number.isInteger(m.dados.valor) && m.dados.valor >= 300 && m.dados.valor <= 20000 && m.dados.valor % 100 === 0;
  ok(doConversor.every(formaCerta), "toda mensagem do conversor é só { tipo: \"altura\", valor: múltiplo de 100 entre 300 e 20000 }", doConversor.map(m => m.dados));
  ok(mensagens.every(m => m.doConversor), "nenhuma outra mensagem chegou à moldura", mensagens.filter(m => !m.doConversor));
  const altura = await avaliar(cdp, ctxMoldura, `document.getElementById("conversor").clientHeight`);
  const ultima = doConversor.at(-1)?.dados.valor;
  ok(Math.abs(altura - ultima) <= 1, `moldura ajustou o iframe para a altura recebida (${ultima}px)`, { altura, ultima });

  return aba;
}

// I7: conversor.html aberto direto (sem sandbox) não liga nada e manda para a página inicial.
async function cenarioDireto(cdp, base) {
  console.log("\n# conversor.html aberto direto (fora do iframe sandbox)");
  const aba = await abrirAba(cdp, "direto");
  await cdp.enviar("Page.navigate", { url: base + "/conversor.html" }, aba.sessao);
  const ctx = await contextoConversor(cdp, aba);
  const r = await avaliar(cdp, ctx, `({
    origem: self.origin, estado: document.body.dataset.estado,
    titulo: document.getElementById("titulo-erro").textContent,
    link: (() => { const a = document.querySelector("#erro-link:not([hidden]) a"); return a && { href: a.getAttribute("href"), alvo: a.target }; })(),
    entradas: document.querySelectorAll("input[type=file]").length,
    passos: !document.getElementById("erro-passos").hidden,
  })`);
  ok(r.origem !== "null" && r.estado === "erro", "aberto direto: origem não opaca, tela de aviso", r);
  ok(r.titulo === "Abra o conversor pela página inicial", "mensagem \"Abra o conversor pela página inicial\"", r.titulo);
  ok(r.link && r.link.href === "./" && r.link.alvo === "_top", "link para a página inicial (./, target=_top)", r.link);
  ok(r.entradas === 0 && !r.passos, "nenhum input de arquivo ativo nem botão de escolher", r);
  return aba;
}

// I2: soltar um arquivo sobre a MOLDURA (fora do iframe) não navega e não chega ao conversor.
async function cenarioSoltarNaMoldura(cdp, base) {
  if (!usaIndex()) { console.log("\n# (pulado) soltar na moldura: só com index.html"); return null; }
  console.log("\n# Soltar arquivo sobre o título da moldura (index.html)");
  const aba = await abrirAba(cdp, "soltar-moldura");
  await cdp.enviar("Page.navigate", { url: base + "/index.html" }, aba.sessao);
  const ctxConv = await contextoConversor(cdp, aba);
  const ctx = await contextoMoldura(cdp, aba);
  const antes = aba.navegacoes.length;
  const { x, y } = await avaliar(cdp, ctx, `(() => { const r = document.querySelector("h1").getBoundingClientRect(); return { x: r.x + 10, y: r.y + r.height / 2 }; })()`);
  const dados = { items: [], files: [join(FIXTURES, "formato-shopee.zpl")], dragOperationsMask: 1 };
  for (const type of ["dragEnter", "dragOver", "drop"]) await cdp.enviar("Input.dispatchDragEvent", { type, x, y, data: dados }, aba.sessao);
  await esperar(1500);
  const href = await avaliar(cdp, ctx, "location.href").catch(e => "contexto perdido: " + e.message);
  ok(aba.navegacoes.length === antes && href === base + "/index.html", "soltar na moldura não navega para o arquivo", { href, navegacoes: aba.navegacoes.slice(antes) });
  const estado = await avaliar(cdp, ctxConv, `document.body.dataset.estado`).catch(e => "contexto perdido: " + e.message);
  ok(estado === "vazio", "o arquivo solto na moldura não chega ao conversor", estado);
  return aba;
}

// I3: a impressão da moldura não leva anúncio.
async function cenarioImpressaoMoldura(cdp, base) {
  if (!usaIndex()) { console.log("\n# (pulado) impressão da moldura: só com index.html"); return null; }
  console.log("\n# Impressão da moldura (index.html) sem anúncios");
  const aba = await abrirAba(cdp, "imprimir-moldura");
  await cdp.enviar("Page.navigate", { url: base + "/index.html" }, aba.sessao);
  await contextoConversor(cdp, aba);
  const ctx = await contextoMoldura(cdp, aba);
  const { data } = await cdp.enviar("Page.printToPDF", { preferCSSPageSize: true }, aba.sessao);
  const pdf = Buffer.from(data, "base64");
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(join(SAIDA, "navegador-moldura.pdf"), pdf);
  // O texto no PDF do Chrome vem em fontes subconjunto (códigos de glifo), então a
  // busca literal no PDF só pega texto não codificado; a prova principal é o texto
  // renderizado com a mídia "print" emulada (innerText respeita display:none).
  const textoPdf = pdf.toString("latin1");
  ok(!/An[uú]ncios|Espa[cç]o publicit[aá]rio/.test(textoPdf), "PDF da moldura: sem \"Anúncios\"/\"Espaço publicitário\" em texto literal");
  await cdp.enviar("Emulation.setEmulatedMedia", { media: "print" }, aba.sessao);
  const r = await avaliar(cdp, ctx, `({
    texto: document.body.innerText,
    anunciosVisiveis: [...document.querySelectorAll(".anuncio, ins.adsbygoogle, [aria-label=Publicidade]")].filter(e => e.getClientRects().length > 0).length,
  })`);
  await cdp.enviar("Emulation.setEmulatedMedia", { media: "" }, aba.sessao);
  ok(!/Anúncios|Espaço publicitário|Publicidade/.test(r.texto), "mídia print: nenhum texto de anúncio visível", r.texto.match(/.{0,30}(Anúncios|Espaço publicitário|Publicidade).{0,30}/)?.[0]);
  ok(r.anunciosVisiveis === 0, "mídia print: nenhum espaço de anúncio desenhado", r.anunciosVisiveis);
  console.log(`        (info) PDF da moldura: ${paginasPdf(pdf).paginas} página(s), salvo em testes/saida/navegador-moldura.pdf`);
  return aba;
}

// Abre conversor.html como página principal com o MESMO sandbox do iframe (origem opaca).
// Local: o servidor de teste põe o cabeçalho CSP "sandbox". Site publicado: o cabeçalho
// é acrescentado na resposta pelo próprio Chrome (Fetch), sem mudar o conteúdo.
async function abrirConversorSandbox(cdp, aba, base) {
  if (URL_BASE) {
    cdp.ouvir(async (metodo, p, sid) => {
      if (sid !== aba.sessao || metodo !== "Fetch.requestPaused") return;
      try {
        const { body, base64Encoded } = await cdp.enviar("Fetch.getResponseBody", { requestId: p.requestId }, sid);
        const cab = (p.responseHeaders || []).filter(h => h.name.toLowerCase() !== "content-length");
        cab.push({ name: "Content-Security-Policy", value: "sandbox " + SANDBOX });
        await cdp.enviar("Fetch.fulfillRequest", {
          requestId: p.requestId, responseCode: p.responseStatusCode || 200, responseHeaders: cab,
          body: base64Encoded ? body : Buffer.from(body).toString("base64"),
        }, sid);
      } catch (e) { console.log("        (Fetch) " + e.message); }
    });
    await cdp.enviar("Fetch.enable", { patterns: [{ urlPattern: "*conversor.html?sandbox=1*", requestStage: "Response" }] }, aba.sessao);
  }
  await cdp.enviar("Page.navigate", { url: base + "/conversor.html?sandbox=1" }, aba.sessao);
}

async function cenarioImpressao(cdp, base) {
  console.log("\n# Impressão: conversor.html em sandbox (mesmas flags do iframe), Page.printToPDF");
  const aba = await abrirAba(cdp, "impressao");
  await abrirConversorSandbox(cdp, aba, base);
  const ctx = await contextoConversor(cdp, aba);
  ok((await avaliar(cdp, ctx, "self.origin")) === "null", "aba de impressão também tem origem opaca");
  const nomes = ["formato-shopee.zpl", "calibracao-203.zpl", "calibracao-300.zpl"];
  await injetarArquivos(cdp, ctx, nomes);
  await esperarAte("estado pronto", () => avaliar(cdp, ctx, `document.body.dataset.estado === "pronto"`), 30000);
  await esperarAte("imagens carregadas", () => avaliar(cdp, ctx, `[...document.querySelectorAll("#impressao img")].every(i => i.complete && i.naturalWidth > 0)`));
  const { data } = await cdp.enviar("Page.printToPDF", { preferCSSPageSize: true, printBackground: true }, aba.sessao);
  const pdf = Buffer.from(data, "base64");
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(join(SAIDA, "navegador-impressao.pdf"), pdf);
  const { paginas, caixas, imagens } = paginasPdf(pdf);
  const extra = Buffer.from((await cdp.enviar("Page.printToPDF", { paperWidth: 100 / 25.4, paperHeight: 150 / 25.4, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 }, aba.sessao)).data, "base64");
  console.log("        (info) printToPDF com papel 100x150 pedido pela API: " + JSON.stringify(paginasPdf(extra).caixas[0]));
  ok(paginas === 4, `printToPDF: 4 páginas para 4 etiquetas (sem página em branco no fim)`, paginas);
  const mm = v => Math.round(v / 72 * 25.4 * 100) / 100;
  const tamanhos = caixas.map(([l, a]) => mm(l) + "x" + mm(a));
  ok(caixas.length >= 4 && caixas.every(([l, a]) => Math.abs(mm(l) - 100) < 0.25 && Math.abs(mm(a) - 150) < 0.25), "printToPDF: todas as páginas com 100 x 150 mm (o Chrome arredonda a página do PDF: " + tamanhos[0] + " mm)", tamanhos);
  console.log("        imagens no PDF do Chrome: " + JSON.stringify(imagens));
  ok(imagens.includes("800x1200") && imagens.includes("1200x1800"), "printToPDF: imagens embutidas na resolução nativa (800x1200 e 1200x1800)", imagens);
  return aba;
}

// 300 etiquetas soltas por arrastar e soltar (arquivo temporário, gerado aqui).
async function cenarioVolume(cdp, base, pastaTemp) {
  console.log("\n# Volume: 300 etiquetas por arrastar e soltar (conversor em sandbox)");
  const um = readFileSync(join(FIXTURES, "formato-shopee.zpl"), "utf8"); // 2 etiquetas
  const caminho = join(pastaTemp, "trezentas.txt");
  writeFileSync(caminho, um.repeat(150));
  const aba = await abrirAba(cdp, "volume");
  await abrirConversorSandbox(cdp, aba, base);
  const ctx = await contextoConversor(cdp, aba);
  const { x, y } = await avaliar(cdp, ctx, `(() => { const r = document.getElementById("zona").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 20 }; })()`);
  const dados = { items: [], files: [caminho], dragOperationsMask: 1 };
  const inicio = Date.now();
  for (const type of ["dragEnter", "dragOver"]) await cdp.enviar("Input.dispatchDragEvent", { type, x, y, data: dados }, aba.sessao);
  const arrastando = await avaliar(cdp, ctx, `document.body.classList.contains("arrastando")`);
  ok(arrastando, "arrastar por cima marca a área (\"Pode soltar!\")");
  await cdp.enviar("Input.dispatchDragEvent", { type: "drop", x, y, data: dados }, aba.sessao);
  await esperarAte("300 prontas", () => avaliar(cdp, ctx, `document.body.dataset.estado === "pronto"`), 60000);
  const tempo = Date.now() - inicio;
  const r = await avaliar(cdp, ctx, `({ contagem: document.getElementById("contagem").textContent, previas: document.querySelectorAll("#grade img").length, impressao: document.querySelectorAll("#impressao img").length, mais: document.getElementById("mais-caixa").hidden ? "" : document.getElementById("mais").textContent, arrastando: document.body.classList.contains("arrastando") })`);
  ok(r.contagem === "300 etiquetas prontas" && r.impressao === 300, `300 etiquetas prontas por arrastar e soltar em ${tempo} ms`, r);
  ok(r.previas === 24 && /Mostrar mais 24 etiquetas \(24 de 300/.test(r.mais), "prévia sob demanda: 24 na tela e botão \"Mostrar mais\"", r);
  ok(!r.arrastando, "marca de arrastar some depois de soltar");
  await avaliar(cdp, ctx, `document.getElementById("mais").click()`, { gesto: true });
  const depois = await avaliar(cdp, ctx, `document.querySelectorAll("#grade img").length`);
  ok(depois === 48, "\"Mostrar mais\" acrescenta 24 prévias", depois);
  return aba;
}

function conferirRede(abas, base) {
  console.log("\n# Rede e console");
  const todas = abas.flatMap(a => a.rede);
  const estranhas = todas.filter(r => {
    if (URL_BASE) {
      // Site publicado: só blob: locais ou o próprio host, sempre GET sem corpo.
      if (r.url.startsWith("blob:")) return false;
      let host = "";
      try { host = new URL(r.url).host; } catch {}
      return host !== URL_BASE.host || r.metodo !== "GET" || r.corpo;
    }
    if (r.url.startsWith("blob:") || r.url.startsWith("data:")) return false;
    if (!r.url.startsWith(base + "/")) return true;
    return r.metodo !== "GET" || r.corpo;
  });
  const blobs = todas.filter(r => r.url.startsWith("blob:"));
  console.log(`        requisições vistas pelo Chrome: ${todas.length} (${blobs.length} a URLs blob: locais, todas blob:null/…: ${blobs.every(r => r.url.startsWith("blob:null/"))})`);
  console.log("        fora as blob:, só: " + JSON.stringify([...new Set(todas.filter(r => !r.url.startsWith("blob:")).map(r => r.url.replace(base, "")))]));
  ok(estranhas.length === 0, URL_BASE
    ? `Chrome: toda requisição é GET sem corpo para ${URL_BASE.host} (ou blob: locais)`
    : "Chrome: toda requisição é GET sem corpo ao próprio site (ou blob:/data: locais)", estranhas);
  if (URL_BASE) console.log("        (pulado) log do servidor: sem servidor local contra o site publicado");
  else {
    const doServidor = requisicoesServidor;
    const caminhos = [...new Set(doServidor.map(r => r.caminho))];
    const permitidos = c => !c.startsWith("/testes/") || c === "/testes/navegador/moldura-teste.html";
    ok(doServidor.every(r => r.metodo === "GET" && r.corpo === 0), "servidor: nenhuma requisição com corpo (nenhum byte de arquivo enviado)", doServidor.filter(r => r.metodo !== "GET" || r.corpo));
    ok(caminhos.every(permitidos), "servidor: só arquivos estáticos do site (nada de testes/fixtures)", caminhos);
    const conteudo = readFileSync(join(FIXTURES, "formato-shopee.zpl"), "utf8").slice(0, 40);
    ok(!doServidor.some(r => (r.caminho + r.busca).includes("DEMO") || (r.caminho + r.busca).includes(conteudo)), "servidor: nenhum trecho do arquivo em URL");
    console.log("        arquivos pedidos ao servidor: " + JSON.stringify(caminhos));
  }

  const logs = abas.flatMap(a => a.console.map(l => ({ aba: a.rotulo, ...l })));
  ok(!logs.some(ehErroCsp), "zero erros de CSP no console", logs.filter(ehErroCsp));
  const erros = logs.filter(l => l.nivel === "error" && !/favicon\.ico/.test(l.url || "") && !/favicon\.ico/.test(l.texto));
  ok(erros.length === 0, "zero erros no console", erros);
  const print = logs.filter(l => /print\(\)/.test(l.texto));
  ok(print.length === 0, "window.print() não foi bloqueado pelo sandbox", print);
  if (logs.length) console.log("        console (outros): " + JSON.stringify(logs.slice(0, 10)));
}

async function principal() {
  const servidor = URL_BASE ? null : await iniciarServidor();
  const base = URL_BASE ? URL_BASE.href.slice(0, -1) : "http://127.0.0.1:" + servidor.address().port;
  const perfil = mkdtempSync(join(tmpdir(), "etf-chrome-"));
  const pastaDownload = mkdtempSync(join(tmpdir(), "etf-download-"));
  let chrome, cdp;
  try {
    chrome = await abrirChrome(perfil);
    cdp = new Cdp(chrome.ws);
    await cdp.aberto;
    const versao = await cdp.enviar("Browser.getVersion");
    console.log(`Chrome: ${versao.product} (${chrome.exe})\n${URL_BASE ? "Site publicado" : "Servidor"}: ${base}`);
    const eventosBrowser = [];
    cdp.ouvir((metodo, p, sid) => { if (!sid && metodo.startsWith("Browser.download")) eventosBrowser.push({ metodo, p }); });
    await cdp.enviar("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: pastaDownload, eventsEnabled: true });

    const abas = [];
    abas.push(await cenarioMoldura(cdp, base, pastaDownload, eventosBrowser));
    abas.push(await cenarioImpressao(cdp, base));
    abas.push(await cenarioVolume(cdp, base, pastaDownload));
    abas.push(await cenarioDireto(cdp, base));
    abas.push(await cenarioImpressaoMoldura(cdp, base));
    abas.push(await cenarioSoltarNaMoldura(cdp, base));
    conferirRede(abas.filter(Boolean), base);
  } catch (e) {
    falhas++;
    console.log("  FALHA " + (e.stack || e.message));
  } finally {
    try { cdp && (await cdp.enviar("Browser.close").catch(() => {})); } catch {}
    cdp && cdp.fechar();
    if (servidor) servidor.close();
    await esperar(500);
    if (chrome) try { chrome.proc.kill(); } catch {}
    for (const p of [perfil, pastaDownload]) try { rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  console.log(falhas ? `\n${falhas} FALHA(S)` : "\nTudo certo no navegador.");
  process.exit(falhas ? 1 : 0);
}

principal();
