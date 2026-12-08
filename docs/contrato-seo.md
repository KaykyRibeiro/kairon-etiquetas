# Contrato de SEO (renomeação para "Etiqueta Térmica Fácil")

Base: `docs/Kairon Etiquetas — Plano de SEO e visibilidade em IA.md` (plano do dono).

## Nome
- O nome oficial é **Etiqueta Térmica Fácil**, igual em tudo: título, textos, rodapé, schema, README, CLAUDE.md e agentes.
- Não renomear o repositório no GitHub sem o dono pedir.
- `docs/diagnostico.md`, `docs/prompt-gerente-kairon.md`, `referencia/` e `prototipo/` são histórico e ficam como estão (nenhum vai ao ar).
- A chave interna `kairon-aviso-cookies` (localStorage) fica igual, para não apagar a escolha de quem já visitou.

## Endereço do site: uma fonte só
- O arquivo `ferramentas/site.json` guarda `{ "nome": "Etiqueta Térmica Fácil", "url": "https://etiquetatermicafacil.kaironn.com" }` (endereço passado pelo dono em 08/12/2026; hospedagem própria dele, via `npm run dist`).
- Se a URL estiver vazia ou contiver `SEU-DOMINIO`, o domínio é tratado como "não definido" (proteção).
- Nas páginas-fonte (HTML do repositório), toda URL absoluta do próprio site é escrita com o token **`__URL_SITE__`**, sem barra no fim. Exemplos: `__URL_SITE__/ajuda.html` e `__URL_SITE__/img/compartilhar.png`.
- `ferramentas/publicar.js` (para `_site/` e `dist/`) faz o seguinte:
  - **Domínio definido:**
    - troca `__URL_SITE__` pela URL;
    - gera `robots.txt` com `User-agent: *`, `Allow: /` e a linha `Sitemap: <url>/sitemap.xml`;
    - gera `sitemap.xml` com as páginas públicas e `lastmod` igual à data do último commit do arquivo (`git log -1 --format=%cs -- arquivo`) ou, sem git, a data de hoje.
  - **Domínio não definido:**
    - **remove** da saída cada elemento que contém o token: `<link rel="canonical">`, `<meta property="og:url">`, `<meta property="og:image">`, `<meta name="twitter:image">` e o bloco `<script type="application/ld+json">` inteiro;
    - gera `robots.txt` sem a linha `Sitemap`;
    - **não** gera `sitemap.xml`.
  - Em qualquer caso, a saída nunca contém o texto `__URL_SITE__` nem `SEU-DOMINIO`. Um teste garante isso.
  - **Trava final (erro, com arquivo e linha):** nenhum arquivo de texto da saída pode conter `__URL_SITE__`, `SEU-DOMINIO` nem os marcadores do modelo de guia `[SLUG]`, `[TÍTULO]`, `[DESCRIÇÃO]`, `[DATA-ISO]` e `[DATA]` (guia copiado e não preenchido não vai ao ar).
  - **Aviso (`console.warn`, sem erro):** página que vai para o sitemap e ainda tem `class="pendente"` (texto que o dono vai escrever). Hoje: `privacidade.html` (e-mail de contato).
- **Páginas da raiz em lista explícita** (`publicar.js`):
  - obrigatórias (erro se faltar): `index.html`, `conversor.html`, `ajuda.html`, `privacidade.html`, `404.html`;
  - opcionais conhecidas (entram se existirem): `sobre.html`;
  - qualquer outro `.html` solto na raiz **não vai ao ar** e gera aviso no console. Página nova na raiz precisa entrar na lista.
- Além das páginas: `css/`, `img/`, `js/moldura.js`, `js/anuncios.js`, `js/config.js`, `js/conversor.js` e, se existirem, `ads.txt`, `favicon.ico`, `site.webmanifest` e `guias/`. A fonte da imagem de compartilhamento (`ferramentas/compartilhar.svg`) não vai ao ar; só o `img/compartilhar.png`.
- **Páginas públicas** (vão para o sitemap): toda página publicada **sem** `noindex`. Hoje: `index.html`, `ajuda.html`, `privacidade.html` e toda pasta de guia `guias/<slug>/index.html` publicada.
- **Fora do sitemap:** `conversor.html`, `404.html` e, por enquanto, `sobre.html`, que levam `noindex`.
- `sobre.html` vai ao ar com `noindex` (mantém canonical e og) enquanto tiver os marcadores da história e do e-mail do dono. Quando o dono escrever, tira-se o `noindex` (há um comentário ao lado) e ela volta ao sitemap sozinha.
- `404.html` usa caminhos a partir da raiz (`/css/estilo.css`, `/img/favicon.svg`, `/`, `/ajuda.html`...), porque o servidor a mostra em qualquer URL, inclusive funda (ex.: `/guias/x/y`). Um teste confere.

## `<head>` de cada página pública (escrito pelo designer)
```html
<link rel="canonical" href="__URL_SITE__/ajuda.html">
<meta property="og:url" content="__URL_SITE__/ajuda.html">
<meta property="og:image" content="__URL_SITE__/img/compartilhar.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="__URL_SITE__/img/compartilhar.png">
```
- A página inicial usa `__URL_SITE__/` como canonical.
- **JSON-LD:** `<script type="application/ld+json">` (não é executável; a CSP com `script-src 'self'` não bloqueia blocos de dados).
  - `index.html`: `@graph` com `WebSite` e `WebApplication` (gratuito, pt-BR, `featureList`). Sem `aggregateRating`.
  - `ajuda.html`, `sobre.html` e os guias: `Article` (`headline`, `datePublished`, `dateModified`, `author` = Organization "Etiqueta Térmica Fácil") e `BreadcrumbList`.
  - O JSON só diz o que está escrito na página.

## Guias
- Modelo: `ferramentas/modelo-guia.html`. Não é publicado; serve de base para copiar.
- Cada guia novo fica em `guias/<slug-com-hifens>/index.html`, com:
  - H1 e um parágrafo de resposta direta;
  - seções H2 e data de atualização visível;
  - fotos com `alt`, link para a ferramenta, `Article` e `BreadcrumbList`.
- Os links relativos de um guia sobem dois níveis (`../../`).
- `publicar.js` copia toda a pasta `guias/` e inclui cada `index.html` dela no sitemap.
- **Nenhum guia de verdade é escrito pela equipe:** só o modelo, com marcadores. O texto é do dono.
- `sobre.html`: página real, com marcadores bem visíveis para a história do dono (e `noindex` até ele escrever).
- Esqueceu `[SLUG]`, `[TÍTULO]`, `[DESCRIÇÃO]`, `[DATA-ISO]` ou `[DATA]` num guia: o `publicar.js` recusa, dizendo arquivo e linha.

## IndexNow
- **Manual**, só o dono roda, no computador dele, **depois** de subir o `dist/`. Não há passo no GitHub Actions.
- Passo a passo (detalhes no topo de `ferramentas/indexnow.js`):
  1. gerar uma chave (8 a 128 letras, números ou hífen) e guardá-la fora do repositório;
  2. `INDEXNOW_KEY=<chave> npm run dist`: o `publicar.js` gera `dist/<chave>.txt` na raiz (só com domínio definido) e o `dist/sitemap.xml`;
  3. subir o conteúdo de `dist/` na raiz do subdomínio;
  4. `INDEXNOW_KEY=<chave> npm run indexnow` mostra o que seria enviado; `INDEXNOW_KEY=<chave> npm run indexnow -- --enviar` envia de verdade.
- O `ferramentas/indexnow.js` só envia os endereços públicos do sitemap (nada de etiqueta) e confere antes se `<site>/<chave>.txt` já está no ar.
- O GitHub Pages foi **desligado** pelo dono. O workflow só **testa e monta** (sem deploy e sem IndexNow).
