// Etiqueta Térmica Fácil — configuração dos anúncios (Google AdSense).
//
// ESTE É O ÚNICO ARQUIVO ONDE FICA O ID DO ADSENSE (além da meta de verificação,
// veja o passo 3 abaixo). Enquanto `adsenseCliente` estiver vazio:
//   - nenhum script externo é carregado (nem do Google, nem de ninguém);
//   - os espaços mostram só "Espaço publicitário";
//   - não aparece aviso de cookies (não há cookies de terceiros).
//
// COMO LIGAR OS ANÚNCIOS (quando o dono tiver a conta aprovada):
//   1. Preencha abaixo:
//        adsenseCliente: "ca-pub-0000000000000000"   (o seu, do painel do AdSense)
//        blocos: IDs numéricos dos blocos de anúncio ("data-ad-slot"), ex.: "1234567890".
//      Bloco vazio = aquele espaço continua como "Espaço publicitário".
//   2. Troque a CSP no <head> de index.html, ajuda.html, privacidade.html, sobre.html
//      e de cada guia (guias/<slug>/index.html; e também em ferramentas/modelo-guia.html)
//      pela "CSP COM ANÚNCIOS" abaixo (a atual bloqueia tudo que não é do próprio site).
//      O 404.html não tem anúncios e fica como está.
//   3. Cole no <head> do index.html, no lugar marcado com o comentário
//      "META DE VERIFICAÇÃO DO ADSENSE", a linha:
//        <meta name="google-adsense-account" content="ca-pub-0000000000000000">
//   4. Crie o arquivo ads.txt na RAIZ do domínio com a linha (troque pelo seu número):
//        google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0
//
// CSP SEM ANÚNCIOS (a que está em uso; só o próprio site):
//   default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self';
//   font-src 'none'; connect-src 'none'; frame-src 'self'; worker-src 'none';
//   object-src 'none'; base-uri 'none'; form-action 'none'
//
// CSP COM ANÚNCIOS (revisada pelo guardião). Cole EXATAMENTE esta linha no content da meta CSP:
//
//   default-src 'self'; script-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.gstatic.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; frame-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google; object-src 'none'; base-uri 'none'; form-action 'none'
//
// Observações:
//   - o AdSense injeta estilos inline, por isso 'unsafe-inline' só em style-src;
//   - NUNCA use 'unsafe-inline' nem 'unsafe-eval' em script-src;
//   - o conversor (iframe) tem CSP própria rígida e NÃO é afetado por esta.
// Procedimento ao ligar: abra as páginas no Chrome, no Firefox e no celular e olhe o
// console (F12) por avisos de violação de CSP durante alguns dias. Domínios regionais
// (ex.: google.com.br) só entram na lista se aparecerem nesses avisos.
//
// No painel do AdSense, deixe os ANÚNCIOS AUTOMÁTICOS DESLIGADOS: use só blocos de
// anúncio. Os anúncios automáticos podem aparecer perto dos botões e da área de soltar.
//
// NUNCA coloque aqui ID inventado ou de outra pessoa.

export const CONFIG_SITE = Object.freeze({
  adsenseCliente: "",
  blocos: Object.freeze({
    esquerda: "",   // lateral esquerda (só em telas ≥ 1200 px): 160×600 ou 300×600
    direita: "",    // lateral direita  (só em telas ≥ 1200 px): 160×600 ou 300×600
    meio: "",       // faixa do meio da página inicial (tablet e celular)
    rodape: "",     // faixa de baixo, antes do rodapé (todas as telas)
  }),
});
