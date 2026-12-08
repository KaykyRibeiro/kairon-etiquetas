# Kairon Etiquetas

Imprima as etiquetas da Shopee (arquivo `.txt` em ZPL) em impressora térmica **10 × 15 cm**, direto do navegador. Arraste o arquivo, confira e imprima — ou baixe em PDF.

**O arquivo não sai do seu computador:** tudo é lido e desenhado no seu navegador.

> Em construção. A versão original ("Quark Etiquetas") está em `referencia/index.html`.

## Para desenvolvedores
- Testes: `npm test` (Node 22+, sem instalar nada).
- Rodar local: `python -m http.server 8000` e abrir `http://localhost:8000`.
- Regras do projeto: veja [`CLAUDE.md`](CLAUDE.md).

## Anúncios (Google AdSense) — como ligar
Enquanto `js/config.js` estiver com `adsenseCliente: ""`, o site não carrega nada de fora, os espaços mostram "Espaço publicitário" e não aparece aviso de cookies. Quando a conta do AdSense for aprovada:
1. Preencha `adsenseCliente` (`ca-pub-...`) e os IDs dos blocos em `js/config.js` (único lugar do ID no código).
2. Troque a CSP no `<head>` de `index.html`, `ajuda.html` e `privacidade.html` por esta (também em `js/config.js`):
   ```
   default-src 'self'; script-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.gstatic.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; frame-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google; object-src 'none'; base-uri 'none'; form-action 'none'
   ```
   Nunca use `'unsafe-inline'` nem `'unsafe-eval'` em `script-src`. Depois de ligar, abra as 3 páginas no Chrome, no Firefox e no celular e olhe o console por violações de CSP durante alguns dias; domínios regionais (ex.: `google.com.br`) só entram se aparecerem.
3. Verificação do site: cole `<meta name="google-adsense-account" content="ca-pub-...">` no `<head>` do `index.html`, no lugar marcado com o comentário "META DE VERIFICAÇÃO DO ADSENSE".
4. Crie `ads.txt` na **raiz do domínio** com a linha `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0` (trocando pelo seu número). Não criar antes de ter o ID real.
5. No painel do AdSense, deixe **Anúncios automáticos DESLIGADOS**; use só blocos de anúncio.

## Antes de publicar
- `npm test`
- `npm run teste:navegador`
