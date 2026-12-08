# Etiqueta Térmica Fácil — regras do projeto

## Objetivo
Site oficial: **https://etiquetatermicafacil.kaironn.com** (hospedagem própria do dono).

Página única que lê etiquetas **ZPL** (arquivo `.txt` da Shopee) **no navegador**, desenha as etiquetas e imprime (ou baixa em PDF) em **10 × 15 cm (100 × 150 mm)**, uma por página, em impressora térmica. Prioridade nº 1: **qualidade de impressão** (texto pequeno nítido e código de barras legível).

## Promessa de privacidade (sagrada)
**O arquivo nunca sai do computador do usuário.** Isso vale também com os anúncios ativos:
- O conversor roda em `conversor.html`, dentro de `<iframe sandbox="allow-scripts allow-modals allow-downloads">` **sem** `allow-same-origin`.
- `conversor.html` tem CSP rígida (`default-src 'none'`, sem `connect-src`).
- Nenhum `fetch`/XHR/`sendBeacon`/WebSocket/`postMessage` com conteúdo da etiqueta.
- Qualquer mudança que enfraqueça isso precisa de aprovação explícita do dono.

## Regras de código
- **JavaScript puro**, sem framework, **sem dependência em tempo de execução**. Dependência de desenvolvimento só com justificativa e aprovação.
- Módulos ES (`export`/`import`).
- Lógica de ZPL, imagem, bitmap e PDF em **funções puras** (sem DOM/canvas), testáveis no Node. Só `js/tela.js` toca DOM/canvas.
- **Nunca** reamostrar o bitmap com vizinho mais próximo em escala não inteira.
- Toda mudança no motor vem com teste.
- `js/` nunca importa de `testes/` nem de `referencia/`.
- Publicação: só os arquivos do site vão ao ar (nunca `referencia/`, `testes/`, `docs/`, `ferramentas/`, `prototipo/`).
- SEO: regras em `docs/contrato-seo.md`. O endereço do site fica **só** em `ferramentas/site.json`; nas páginas, URLs absolutas do próprio site usam o token `__URL_SITE__` (sem barra no fim), trocado pelo `ferramentas/publicar.js`. Páginas que não devem aparecer no Google levam `<meta name="robots" content="noindex">` e ficam fora do sitemap.
- O ID do AdSense fica em `js/config.js`; as únicas exceções inevitáveis são a meta de verificação no `<head>` do `index.html` e o `ads.txt` na raiz. Nunca colocar ID, domínio ou dado pessoal do dono sem ele passar.
- Os anúncios ficam só na moldura. O conversor (`conversor.html` + `js/conversor.js`, montado por `npm run montar`) nunca carrega nada de terceiros.
- **Nunca** versionar etiqueta real: amostras reais só em `amostras-privadas/` (ignorada pelo git).

## Estrutura de pastas
```
index.html            moldura: layout, textos e anúncios
conversor.html        conversor isolado (iframe sandbox)
privacidade.html      política de privacidade
ajuda.html            guia da impressora + perguntas frequentes
sobre.html            quem fez e por quê (texto do dono)
404.html              página não encontrada (noindex)
guias/<slug>/index.html  guias publicados (texto do dono; modelo em ferramentas/modelo-guia.html)
ads.txt               só quando o dono passar o ID do AdSense
css/estilo.css         estilo da moldura
css/conversor.css      estilo do conversor
js/zpl.js             ZPL → lista de etiquetas (puro)
js/imagem.js          decodificação hex/Z64/B64 (puro)
js/bitmap.js          montagem da etiqueta em bitmap 1-bit (puro)
js/pdf.js             PDF a partir dos bitmaps (puro)
js/tela.js            canvas/prévia/impressão (navegador)
js/config.js          ID do AdSense, slots, textos
js/conversor.js       montado a partir de js/*.js por `npm run montar` (não editar à mão)
ferramentas/site.json nome e endereço oficial do site (fonte única)
ferramentas/compartilhar.svg  fonte da img/compartilhar.png (não vai ao ar)
ferramentas/publicar.js  gera dist/: troca __URL_SITE__, robots.txt, sitemap.xml
ferramentas/montar.js monta js/conversor.js
ferramentas/indexnow.js  aviso manual ao IndexNow (só o dono roda, depois de subir o dist/)
testes/               *.test.js (node:test)
testes/fixtures/      ZPL sintéticos + bitmaps esperados
testes/apoio/         utilitários de teste: bitmap, codificadores, calibração, medidas
testes/saida/         resultados gerados pelos testes (fora do git)
amostras-privadas/    etiquetas reais — NO .gitignore, nunca sobem
referencia/           versão original ("Quark Etiquetas") + motor-antigo.js, SÓ para teste
docs/                 briefing e diagnóstico (diagnostico.md)
.claude/agents/       equipe: programador, designer, testador, guardiao
```

## Como rodar
- **Testes:** `npm test` (usa `node --test`, Node 22+; sem instalar nada). No navegador: `npm run teste:navegador`.
- **Site local:** `npx serve .` ou `python -m http.server 8000` e abrir `http://localhost:8000`. (Módulos ES não funcionam abrindo o arquivo direto com `file://`.)
- **Publicar:** `npm run dist` (confere o conversor, roda os testes e gera `dist/`); o dono sobe o **conteúdo** de `dist/` na raiz do subdomínio. O GitHub Pages está desligado; o GitHub Actions (`.github/workflows/testes.yml`) só testa e monta, sem deploy.

## Equipe e fluxo
O agente principal é o **gerente**: distribui o trabalho, revisa, integra e faz os commits.
- `programador` — motor ZPL, bitmap, PDF, impressão.
- `designer` — UI/UX, responsivo, anúncios (entrega protótipo antes).
- `testador` — fixtures, testes, calibração, checklist da impressora.
- `guardiao` — revisa toda entrega (segurança, privacidade, AdSense, padrões). Só lê.

Cada fase termina com: entrega + revisão do `guardiao` + testes passando (saída mostrada) + relatório ao dono.

**Parar e perguntar ao dono** antes de: criar repositório no GitHub ou fazer push; escolher hospedagem/domínio; implementar design sem protótipo aprovado; qualquer coisa que enfraqueça a privacidade, mude o escopo ou exija biblioteca em tempo de execução.

## Idioma e commits
- Tudo em **português do Brasil**: código, interface, documentação, commits.
- Commits pequenos e claros, ex.: `corrige reamostragem que apagava texto pequeno`.
- Nada de "acho que funciona": "pronto" só com teste rodado e resultado mostrado.
