# Etiqueta Térmica Fácil

Endereço oficial: **https://etiquetatermicafacil.kaironn.com**

Imprima as etiquetas da Shopee (arquivo `.txt` em ZPL) em impressora térmica **10 × 15 cm**, direto do navegador. Arraste o arquivo, confira e imprima — ou baixe em PDF.

**O arquivo não sai do seu computador:** tudo é lido e desenhado no seu navegador.

> A versão original ("Quark Etiquetas") está em `referencia/index.html`.

## Para desenvolvedores
- Testes: `npm test` (Node 22+, sem instalar nada).
- Rodar local: `python -m http.server 8000` e abrir `http://localhost:8000`.
- Regras do projeto: veja [`CLAUDE.md`](CLAUDE.md). Regras de SEO: [`docs/contrato-seo.md`](docs/contrato-seo.md).

## Como publicar
O site é hospedado pelo dono (o GitHub Pages está desligado; o GitHub Actions só roda os testes).
1. `npm run dist`: confere o conversor montado, roda os testes e gera a pasta `dist/` só com os arquivos do site.
2. Suba **o conteúdo** de `dist/` (não a pasta em si) na **raiz** do subdomínio `etiquetatermicafacil.kaironn.com`, substituindo o que estava lá. O `robots.txt` e o `sitemap.xml` só valem na raiz.
3. Confira no ar: `/robots.txt`, `/sitemap.xml` e a página inicial. Opcional: `URL_BASE=https://etiquetatermicafacil.kaironn.com npm run teste:navegador`.

O endereço do site fica num lugar só, `ferramentas/site.json`. As páginas usam o marcador `__URL_SITE__` nos endereços absolutos (canonical, Open Graph, JSON-LD) e o `ferramentas/publicar.js` troca pelo endereço ao gerar o `dist/`, além de criar `robots.txt` e `sitemap.xml` (só com as páginas sem `noindex`; `lastmod` = data do último commit de cada página). Se a URL do `site.json` ficar vazia, as tags com endereço são removidas e não sai sitemap.

### IndexNow (opcional, manual)
Avisa Bing e outros buscadores que as páginas mudaram. Só o dono roda, no computador dele:
1. Crie uma chave (8 a 128 letras, números ou hífen) e guarde fora do repositório.
2. `INDEXNOW_KEY=<chave> npm run dist` (gera `dist/<chave>.txt`) e suba o `dist/`.
3. `INDEXNOW_KEY=<chave> npm run indexnow` mostra o que seria enviado; `INDEXNOW_KEY=<chave> npm run indexnow -- --enviar` envia de verdade (antes confere se `<chave>.txt` já está no ar). No PowerShell: `$env:INDEXNOW_KEY="<chave>"; npm run dist`.

O script só manda a lista de endereços públicos do sitemap. Nunca roda no site e nunca toca em etiqueta.

## Anúncios (Google AdSense) — como ligar
Enquanto `js/config.js` estiver com `adsenseCliente: ""`, o site não carrega nada de fora, os espaços mostram "Espaço publicitário" e não aparece aviso de cookies. Quando a conta do AdSense for aprovada:
1. Preencha `adsenseCliente` (`ca-pub-...`) e os IDs dos blocos em `js/config.js` (único lugar do ID no código).
2. Troque a CSP no `<head>` das páginas que mostram anúncios (`index.html`, `ajuda.html`, `privacidade.html` e as que tiverem espaço de anúncio, como `sobre.html` e os guias; o `404.html` não tem anúncios) por esta (também em `js/config.js`):
   ```
   default-src 'self'; script-src 'self' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.gstatic.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://*.adtrafficquality.google; frame-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google; object-src 'none'; base-uri 'none'; form-action 'none'
   ```
   Nunca use `'unsafe-inline'` nem `'unsafe-eval'` em `script-src`. Depois de ligar, abra as páginas no Chrome, no Firefox e no celular e olhe o console por violações de CSP durante alguns dias; domínios regionais (ex.: `google.com.br`) só entram se aparecerem.
3. Verificação do site: cole `<meta name="google-adsense-account" content="ca-pub-...">` no `<head>` do `index.html`, no lugar marcado com o comentário "META DE VERIFICAÇÃO DO ADSENSE".
4. Crie `ads.txt` na **raiz do domínio** com a linha `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0` (trocando pelo seu número). Não criar antes de ter o ID real.
5. No painel do AdSense, deixe **Anúncios automáticos DESLIGADOS**; use só blocos de anúncio.

## Antes de publicar
- `npm test`
- `npm run teste:navegador`
- `npm run dist`
