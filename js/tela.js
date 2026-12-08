// Tela do conversor (conversor.html): o ÚNICO módulo que toca DOM.
// Lê os arquivos no próprio navegador, mostra a prévia, imprime e baixa o PDF.
//
// Privacidade: o conteúdo do arquivo nunca sai daqui. Nada de rede (a CSP do
// conversor nem tem connect-src). A única mensagem para a moldura é a ALTURA do
// conversor, um número inteiro, para ela ajustar o iframe.
//
// Este arquivo é módulo ES (como o resto de js/), mas o navegador carrega a versão
// montada em js/conversor.js (script clássico; ver ferramentas/montar.js).

import { lerZpl, ErroEtiqueta, MAX_ETIQUETAS, MAX_ARQUIVO, MSG_MUITAS, MSG_ARQUIVO_GRANDE } from "./zpl.js";
import { montarTodas, ORCAMENTO_PAGINAS } from "./bitmap.js";
import { gerarPdf } from "./pdf.js";
import { gerarPng } from "./png.js";

const MSG_GENERICA = "Não foi possível ler o arquivo. Baixe o arquivo novamente e tente de novo.";
const MSG_NAVEGADOR = "Este navegador é antigo demais para o conversor. Atualize o navegador (Chrome, Edge, Firefox ou Safari) e abra a página de novo.";
const MSG_DIRETO = "Esta parte do site funciona dentro da página inicial do Etiqueta Térmica Fácil.";
const MSG_ARQUIVOS = "Escolha no máximo 50 arquivos de uma vez.";
const MSG_MEMORIA = "Etiquetas demais para abrir de uma vez. Divida em arquivos menores.";
const MAX_ARQUIVOS = 50;
const PREVIA_LOTE = 24;       // prévias por vez: 300 etiquetas no celular não viram 300 imagens de uma vez
const ALTURA_MIN = 300;       // limites que a moldura aceita
const ALTURA_MAX = 20000;
const NOME_PDF = "etiquetas-termica-facil.pdf";

const $ = id => document.getElementById(id);
const corpo = document.body;
const raiz = $("raiz");
const entrada = $("arquivo");
const statusVoz = $("status");

const ETAPAS = {
  vazio: { atual: 1, feitas: 0 },
  carregando: { atual: 1, feitas: 0 },
  erro: { atual: 1, feitas: 0 },
  pronto: { atual: 2, feitas: 1 },
  impresso: { atual: 3, feitas: 2 },
};

let estado = "vazio";
let geracao = 0;      // cada leitura nova invalida a anterior (arquivo trocado no meio)
let sessao = null;    // { paginas, urls: Map(pagina -> blob:), pdf: Promise, mostradas, urlPdf }

function marcarEtapas(chave) {
  const e = ETAPAS[chave];
  for (const li of document.querySelectorAll(".trilha li")) {
    const n = Number(li.getAttribute("data-etapa"));
    li.classList.toggle("feita", n <= e.feitas);
    li.classList.toggle("atual", n === e.atual);
    if (n === e.atual) li.setAttribute("aria-current", "step");
    else li.removeAttribute("aria-current");
  }
}

function ir(novo) {
  estado = novo;
  corpo.setAttribute("data-estado", novo);
  for (const s of document.querySelectorAll("[data-estado-de]")) s.hidden = s.getAttribute("data-estado-de") !== novo;
  marcarEtapas(novo);
}

function falar(texto) {
  statusVoz.textContent = texto;
}

function plural(n, um, varios) {
  return n + " " + (n === 1 ? um : varios);
}

// ---------- Leitura ----------

function progresso(feito, total, texto) {
  const pct = total > 0 ? Math.round((feito / total) * 100) : 0;
  const barra = $("progresso");
  barra.setAttribute("aria-valuenow", String(pct));
  barra.setAttribute("aria-valuetext", texto);
  $("progresso-barra").style.width = pct + "%"; // CSSOM: permitido pela CSP (não é estilo embutido)
  $("progresso-texto").textContent = texto;
}

// Deixa o navegador desenhar a barra entre um passo pesado e outro.
const respirar = () => new Promise(r => setTimeout(r, 0));

async function lerArquivos(lista) {
  const arquivos = Array.from(lista || []);
  if (!arquivos.length || estado === "carregando") return;
  const minha = ++geracao;
  descartarSessao();
  ir("carregando");
  falar("Lendo suas etiquetas.");
  progresso(0, 1, "");
  let atual = arquivos.length === 1 ? arquivos[0].name : "";
  const urls = new Map();
  try {
    if (arquivos.length > MAX_ARQUIVOS) throw new ErroEtiqueta(MSG_ARQUIVOS);
    let tamanho = 0;
    for (const a of arquivos) tamanho += a.size;
    if (tamanho > MAX_ARQUIVO) throw new ErroEtiqueta(MSG_ARQUIVO_GRANDE);

    const paginas = [];
    const avisos = new Set();
    const distintas = new Set();
    let bytes = 0;
    for (let i = 0; i < arquivos.length; i++) {
      const arquivo = arquivos[i];
      atual = arquivo.name;
      if (arquivos.length > 1) progresso(i, arquivos.length, "Arquivo " + (i + 1) + " de " + arquivos.length);
      await respirar();
      const texto = await arquivo.text();
      if (minha !== geracao) return;
      const { etiquetas, avisos: novos } = await lerZpl(texto);
      if (minha !== geracao) return;
      if (paginas.length + etiquetas.length > MAX_ETIQUETAS) throw new ErroEtiqueta(MSG_MUITAS);
      // Monta já: as imagens decodificadas do arquivo podem ser liberadas antes do próximo.
      for (const p of montarTodas(etiquetas)) {
        if (!distintas.has(p)) { distintas.add(p); bytes += p.linhas.length; }
        paginas.push(p);
      }
      if (bytes > ORCAMENTO_PAGINAS) throw new ErroEtiqueta(MSG_MEMORIA);
      for (const a of novos) avisos.add(arquivos.length > 1 ? arquivo.name + ": " + a : a);
    }
    atual = arquivos.length === 1 ? arquivos[0].name : "";

    // Uma imagem PNG 1-bit por página distinta (cópias de ^PQ usam a mesma).
    for (let i = 0; i < paginas.length; i++) {
      progresso(i, paginas.length, (i + 1) + " de " + plural(paginas.length, "etiqueta", "etiquetas"));
      const p = paginas[i];
      if (urls.has(p)) continue;
      const png = await gerarPng(p);
      if (minha !== geracao) { revogar(urls); return; }
      urls.set(p, URL.createObjectURL(new Blob([png], { type: "image/png" })));
      if (i % 8 === 7) await respirar();
    }

    const pdf = gerarPdf(paginas);
    pdf.catch(() => {}); // o erro aparece quando a pessoa clicar em Baixar PDF
    sessao = { paginas, urls, pdf, mostradas: 0, urlPdf: null };
    mostrarPronto(arquivos.map(a => a.name), [...avisos]);
  } catch (e) {
    revogar(urls);
    if (minha !== geracao) return;
    mostrarErro(mensagemDe(e), atual);
  }
}

function mensagemDe(e) {
  return e instanceof ErroEtiqueta && e.message ? e.message : MSG_GENERICA;
}

function revogar(urls) {
  for (const u of urls.values()) URL.revokeObjectURL(u);
  urls.clear();
}

function descartarSessao() {
  if (sessao) {
    revogar(sessao.urls);
    if (sessao.urlPdf) URL.revokeObjectURL(sessao.urlPdf);
  }
  sessao = null;
  $("grade").replaceChildren();
  $("impressao").replaceChildren();
  $("avisos").replaceChildren();
  $("avisos").hidden = true;
  $("mais-caixa").hidden = true;
  avisoAcao("");
}

// ---------- Estados ----------

function mostrarErro(mensagem, nomeArquivo, comPassos = true) {
  $("erro-mensagem").textContent = mensagem;
  $("erro-nome").textContent = nomeArquivo || "";
  $("erro-arquivo").hidden = !nomeArquivo;
  $("erro-passos").hidden = !comPassos;
  ir("erro");
  falar("");
  $("titulo-erro").focus();
}

function tamanhoCm(p) {
  const cm = v => String(Math.round((v / p.pontosPorMm / 10) * 10) / 10).replace(".", ",");
  return cm(p.largura) + " × " + cm(p.altura) + " cm";
}

function mostrarPronto(nomes, avisos) {
  const n = sessao.paginas.length;
  const texto = plural(n, "etiqueta pronta", "etiquetas prontas");
  $("contagem").textContent = texto;
  $("origem").textContent = nomes.length === 1 ? "do arquivo " : "de " + nomes.length + " arquivos: ";
  const nome = document.createElement("span");
  nome.className = "nome-arquivo";
  nome.textContent = nomes.join(", ");
  $("origem").append(nome);

  const lista = $("avisos");
  for (const a of avisos) {
    const li = document.createElement("li");
    li.textContent = a;
    lista.append(li);
  }
  lista.hidden = avisos.length === 0;

  // Imagens da impressão: todas, na ordem, uma por página. Ficam fora da tela
  // (display: none), então não são desenhadas até a hora de imprimir. Assim o
  // Ctrl+P dentro do conversor também sai certo.
  const imp = $("impressao");
  sessao.paginas.forEach(p => {
    const img = document.createElement("img");
    img.src = sessao.urls.get(p);
    img.alt = "";
    imp.append(img);
  });

  mostrarMaisPrevias();
  ir("pronto");
  falar(texto + ".");
  $("contagem").focus();
}

// Prévia sob demanda: um lote por vez, imagens com carregamento preguiçoso.
// A imagem é o mesmo PNG da impressão, reduzido só pelo CSS da tela.
function mostrarMaisPrevias() {
  const s = sessao;
  const total = s.paginas.length;
  const ate = Math.min(total, s.mostradas + PREVIA_LOTE);
  const grade = $("grade");
  for (let i = s.mostradas; i < ate; i++) {
    const p = s.paginas[i];
    const li = document.createElement("li");
    const fig = document.createElement("figure");
    fig.className = "etiqueta";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.width = p.largura;
    img.height = p.altura;
    img.alt = "Etiqueta " + (i + 1) + " de " + total;
    img.src = s.urls.get(p);
    const leg = document.createElement("figcaption");
    const forte = document.createElement("strong");
    forte.textContent = "Etiqueta " + (i + 1) + " de " + total;
    const medida = document.createElement("span");
    medida.textContent = tamanhoCm(p);
    leg.append(forte, medida);
    fig.append(img, leg);
    li.append(fig);
    grade.append(li);
  }
  s.mostradas = ate;
  const resta = total - ate;
  $("mais-caixa").hidden = resta <= 0;
  if (resta > 0) $("mais").textContent = "Mostrar mais " + plural(Math.min(resta, PREVIA_LOTE), "etiqueta", "etiquetas") + " (" + ate + " de " + total + " na tela)";
}

function avisoAcao(texto, falhou = false) {
  const el = $("aviso-acao");
  el.textContent = texto;
  el.classList.toggle("falhou", falhou);
}

function limpar() {
  geracao++;
  descartarSessao();
  ir("vazio");
  falar("");
  $("escolher").focus();
}

// ---------- Imprimir e baixar ----------

// Impressão pelo navegador: imagens 1-bit nativas em 100 x 150 mm (ver css/conversor.css).
// O Baixar PDF é o caminho de melhor qualidade até a Fase 5 decidir (o PDF leva a imagem
// 1-bit com /Interpolate false; a impressão do navegador depende do driver).
async function imprimir() {
  if (!sessao) return;
  const imagens = Array.from($("impressao").querySelectorAll("img"));
  await Promise.all(imagens.map(img => (img.complete ? null : new Promise(r => {
    img.addEventListener("load", r, { once: true });
    img.addEventListener("error", r, { once: true });
  }))));
  marcarEtapas("impresso");
  window.print();
}

async function baixarPdf() {
  const s = sessao;
  if (!s) return;
  avisoAcao("Preparando o PDF…");
  try {
    const bytes = await s.pdf;
    if (s !== sessao) return;
    if (!s.urlPdf) s.urlPdf = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = document.createElement("a");
    a.href = s.urlPdf;
    a.download = NOME_PDF;
    a.hidden = true;
    corpo.append(a);
    a.click();
    a.remove();
    // A URL fica viva enquanto as etiquetas estiverem na tela (revogada no Limpar ou
    // na próxima leitura): revogar logo depois do clique pode cortar o download.
    marcarEtapas("impresso");
    avisoAcao("PDF baixado: " + NOME_PDF + ". Imprima em 100 × 150 mm, escala Personalizado: 100%.");
  } catch (e) {
    if (s === sessao) avisoAcao(mensagemDe(e), true);
  }
}

// ---------- Altura para a moldura (único dado que sai do conversor) ----------

// Arredondada para cima em múltiplos de 100 px: a moldura fica sabendo menos sobre o
// conteúdo (canal lateral). Sobra no máximo 99 px de branco no fim do conversor.
let ultimaAltura = 0;
function avisarAltura() {
  if (window.parent === window) return;
  const altura = Math.min(ALTURA_MAX, Math.max(ALTURA_MIN, Math.ceil(raiz.getBoundingClientRect().height / 100) * 100));
  if (altura === ultimaAltura) return;
  ultimaAltura = altura;
  window.parent.postMessage({ tipo: "altura", valor: altura }, "*");
}

// ---------- Eventos ----------

function temArquivos(ev) {
  return !!ev.dataTransfer && Array.from(ev.dataTransfer.types || []).includes("Files");
}

function iniciar() {
  if (typeof ResizeObserver === "function") new ResizeObserver(avisarAltura).observe(raiz);
  window.addEventListener("load", avisarAltura);
  avisarAltura();

  ir("vazio");
  // Fora do iframe sandbox (conversor.html aberto direto) a origem não é opaca e a
  // proteção da moldura não vale: não liga nada e manda para a página inicial.
  if (self.origin !== "null") {
    entrada.remove();
    $("titulo-erro").textContent = "Abra o conversor pela página inicial";
    $("erro-link").hidden = false;
    mostrarErro(MSG_DIRETO, "", false);
    return;
  }
  if (typeof CompressionStream !== "function" || typeof DecompressionStream !== "function" || typeof Blob !== "function" || !URL.createObjectURL) {
    $("titulo-erro").textContent = "Atualize o navegador";
    mostrarErro(MSG_NAVEGADOR, "", false);
    return;
  }

  document.addEventListener("click", ev => {
    if (estado === "carregando") return;
    if (ev.target.closest("[data-abrir-arquivo]") || ev.target.closest("#zona")) entrada.click();
  });
  entrada.addEventListener("change", () => {
    const arquivos = Array.from(entrada.files || []);
    entrada.value = ""; // permite escolher o mesmo arquivo de novo
    lerArquivos(arquivos);
  });
  $("limpar").addEventListener("click", limpar);
  $("imprimir").addEventListener("click", imprimir);
  $("baixar-pdf").addEventListener("click", baixarPdf);
  $("mais").addEventListener("click", mostrarMaisPrevias);

  // Arrastar e soltar em qualquer ponto do conversor.
  let profundidade = 0;
  const parar = () => { profundidade = 0; corpo.classList.remove("arrastando"); };
  document.addEventListener("dragenter", ev => {
    if (!temArquivos(ev)) return;
    ev.preventDefault();
    profundidade++;
    if (estado !== "carregando") corpo.classList.add("arrastando");
  });
  document.addEventListener("dragover", ev => {
    if (!temArquivos(ev)) return;
    ev.preventDefault(); // sem isso o navegador abre o arquivo no lugar da página
    ev.dataTransfer.dropEffect = estado === "carregando" ? "none" : "copy";
  });
  document.addEventListener("dragleave", ev => {
    if (!temArquivos(ev)) return;
    if (--profundidade <= 0) parar();
  });
  document.addEventListener("drop", ev => {
    if (!ev.dataTransfer) return;
    ev.preventDefault();
    parar();
    if (estado !== "carregando" && ev.dataTransfer.files && ev.dataTransfer.files.length) lerArquivos(ev.dataTransfer.files);
  });
}

iniciar();
