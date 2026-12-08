// Etiqueta Térmica Fácil — moldura (index.html, ajuda.html, privacidade.html, sobre.html, guias).
// Script CLÁSSICO e SÍNCRONO no <head>: tem que ser o PRIMEIRO script da página,
// antes de js/anuncios.js e do AdSense.
//
// 1. Arquivo solto FORA do quadro do conversor: a moldura cancela o evento antes de
//    qualquer outro script (fase de captura) e NÃO lê o arquivo (não toca em
//    dataTransfer.files). Assim o navegador não abre o arquivo e nenhum script da
//    página de fora (nem de anúncio) recebe o conteúdo.
// 2. Altura do iframe: o conversor (iframe isolado) só pode avisar UMA coisa, a altura
//    dele, como { tipo: "altura", valor: inteiro }. Qualquer outra mensagem é ignorada.
//    A moldura nunca manda mensagens para o conversor.

(function () {
  "use strict";

  // ---------- 1. Proteção contra soltar o arquivo fora do conversor ----------
  function bloquear(evento) {
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }

  var temporizador = 0;
  function avisarSoltarNoQuadro() {
    var aviso = document.getElementById("aviso-soltar");
    if (!aviso) return;
    aviso.textContent = "Solte o arquivo dentro do quadro do conversor.";
    window.clearTimeout(temporizador);
    temporizador = window.setTimeout(function () { aviso.textContent = ""; }, 4000);
  }

  window.addEventListener("dragover", bloquear, true);
  window.addEventListener("drop", function (evento) {
    bloquear(evento);
    avisarSoltarNoQuadro();
  }, true);

  // ---------- 2. Altura do iframe do conversor ----------
  var ALTURA_MIN = 300;
  var ALTURA_MAX = 20000;

  window.addEventListener("message", function (evento) {
    var quadro = document.getElementById("conversor");
    if (!quadro || evento.source !== quadro.contentWindow) return;
    var dados = evento.data;
    if (dados === null || typeof dados !== "object") return;
    if (dados.tipo !== "altura") return;
    var valor = dados.valor;
    if (!Number.isInteger(valor) || valor < ALTURA_MIN || valor > ALTURA_MAX) return;
    quadro.style.height = valor + "px";
  });
})();
