# Contrato de SEO (renomeação para "Etiqueta Térmica Fácil")

Base: `docs/Kairon Etiquetas — Plano de SEO e visibilidade em IA.md` (plano do dono).

## Nome
- O nome oficial é **Etiqueta Térmica Fácil**, igual em tudo: título, textos, rodapé, schema, README, CLAUDE.md e agentes.
- Não renomear o repositório no GitHub sem o dono pedir.
- `docs/diagnostico.md`, `docs/prompt-gerente-kairon.md` e `referencia/` são histórico e ficam como estão.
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
- **Páginas públicas** (vão para o sitemap): `index.html`, `ajuda.html`, `privacidade.html`, `sobre.html` e toda pasta de guia `guias/<slug>/index.html` que estiver publicada.
- **Fora do sitemap:** `conversor.html` e `404.html`, que levam `noindex`.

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
- `sobre.html`: página real, com marcadores bem visíveis para a história do dono.

## IndexNow
- Passo opcional no GitHub Actions, **desligado**: só roda se o secret `INDEXNOW_KEY` existir e o domínio estiver definido.
- O arquivo-chave `<chave>.txt` na raiz é gerado pelo `publicar.js` a partir da variável de ambiente.
- O GitHub Pages foi **desligado** pelo dono. O workflow passa a só **testar e montar** (sem deploy).
