// Etiqueta Térmica Fácil — anúncios e aviso de cookies da MOLDURA.
// Roda só na página de fora (index, ajuda, privacidade, sobre e guias). Não tem acesso ao conversor,
// que fica num iframe isolado: nenhum dado de etiqueta passa por aqui.
//
// Sem ID em js/config.js: não carrega nada externo e não mostra aviso de cookies.
// Com ID:
//   - carrega o script oficial do AdSense;
//   - cria blocos RESPONSIVOS com tamanho exato por largura de tela (o tamanho vem do
//     CSS: classe .anuncio__ins em css/estilo.css, igual ao espaço reservado, então a
//     página não pula). É o formato que o AdSense permite esconder por media query
//     quando a tela muda de largura (tablet girando, janela redimensionada);
//   - só preenche os espaços VISÍVEIS no carregamento (os outros ficam sem <ins>);
//   - mostra o aviso de cookies no fluxo da página (logo abaixo do cabeçalho).
// Anúncios automáticos devem ficar DESLIGADOS no painel do AdSense (só blocos).

import { CONFIG_SITE } from "./config.js";

const FORMATO_CLIENTE = /^ca-pub-\d{10,20}$/;
const FORMATO_BLOCO = /^\d{5,20}$/;

// ---------- Escolha do usuário sobre cookies (só na moldura) ----------
// Valores: "entendi" | "nao-personalizados". Nada da etiqueta é guardado.
// A chave mantém o nome antigo de propósito: trocar apagaria a escolha de quem já visitou.
const CHAVE_AVISO = "kairon-aviso-cookies";
const ESCOLHAS = ["entendi", "nao-personalizados"];

function lerEscolha() {
  try { return window.localStorage.getItem(CHAVE_AVISO); } catch { return null; }
}
function gravarEscolha(valor) {
  try { window.localStorage.setItem(CHAVE_AVISO, valor); } catch { /* armazenamento bloqueado: tudo bem */ }
}

// ---------- Anúncios ----------
function visivel(el) {
  return el.offsetParent !== null && el.clientWidth > 0 && el.clientHeight > 0;
}

function carregarScriptAdsense(cliente) {
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(cliente);
  s.crossOrigin = "anonymous";
  document.head.appendChild(s);
}

function preencherEspacos(cliente, blocos, fila) {
  for (const espaco of document.querySelectorAll(".anuncio__espaco[data-bloco]")) {
    const bloco = blocos[espaco.dataset.bloco];
    if (typeof bloco !== "string" || !FORMATO_BLOCO.test(bloco)) continue;   // sem ID: fica o "Espaço publicitário"
    if (!visivel(espaco)) continue;                                          // escondido nesta largura: sem <ins>

    const ins = document.createElement("ins");
    ins.className = "adsbygoogle anuncio__ins";   // largura/altura exatas por largura de tela: css/estilo.css
    ins.dataset.adClient = cliente;
    ins.dataset.adSlot = bloco;
    espaco.replaceChildren(ins);
    fila.push({});
  }
}

// ---------- Aviso de cookies (LGPD), no fluxo da página ----------
function mostrarAvisoCookies() {
  if (document.querySelector(".aviso-cookies")) return;
  const caixa = document.createElement("section");
  caixa.className = "aviso-cookies";
  caixa.setAttribute("aria-label", "Aviso sobre cookies");

  const texto = document.createElement("p");
  texto.append("Este site mostra anúncios do Google, que usam cookies. O arquivo da sua etiqueta continua só no seu computador. ");
  const link = document.createElement("a");
  // Relativo a este arquivo (js/), e não à página: funciona também nos guias (guias/<slug>/).
  link.href = new URL("../privacidade.html#anuncios", import.meta.url).href;
  link.textContent = "Saiba mais";
  texto.append(link, ".");

  const botoes = document.createElement("div");
  botoes.className = "aviso-cookies__botoes";

  const entendi = document.createElement("button");
  entendi.type = "button";
  entendi.className = "botao botao--principal";
  entendi.textContent = "Entendi";
  entendi.addEventListener("click", () => { gravarEscolha("entendi"); caixa.remove(); });

  const naoPersonalizados = document.createElement("button");
  naoPersonalizados.type = "button";
  naoPersonalizados.className = "botao";
  naoPersonalizados.textContent = "Só anúncios não personalizados";
  naoPersonalizados.addEventListener("click", () => {
    gravarEscolha("nao-personalizados");
    (window.adsbygoogle = window.adsbygoogle || []).requestNonPersonalizedAds = 1;   // vale para os próximos anúncios
    caixa.remove();
  });

  botoes.append(entendi, naoPersonalizados);
  caixa.append(texto, botoes);

  const topo = document.querySelector(".topo");
  if (topo) topo.after(caixa); else document.body.prepend(caixa);
}

// Botão "Rever minha escolha sobre cookies" (privacidade.html), só com anúncios ligados.
function ligarBotaoRever() {
  const area = document.getElementById("rever-cookies");
  if (!area) return;
  area.hidden = false;
  const botao = area.querySelector("button");
  if (botao) botao.addEventListener("click", () => {
    gravarEscolha("rever");
    mostrarAvisoCookies();
    const aviso = document.querySelector(".aviso-cookies button");
    if (aviso) aviso.focus();
  });
}

// ---------- Início ----------
const cliente = CONFIG_SITE.adsenseCliente;
if (typeof cliente === "string" && FORMATO_CLIENTE.test(cliente)) {
  const escolha = lerEscolha();
  const fila = (window.adsbygoogle = window.adsbygoogle || []);
  if (escolha === "nao-personalizados") fila.requestNonPersonalizedAds = 1;   // antes de qualquer push

  carregarScriptAdsense(cliente);
  preencherEspacos(cliente, CONFIG_SITE.blocos || {}, fila);
  if (!ESCOLHAS.includes(escolha)) mostrarAvisoCookies();
  ligarBotaoRever();
}
