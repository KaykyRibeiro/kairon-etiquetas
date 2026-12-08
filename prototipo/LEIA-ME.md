# Protótipo de design: Kairon Etiquetas (Fase 3)

Protótipo **estático** para o dono aprovar. Não lê arquivo nenhum: os estados são simulados e as etiquetas são desenhos fictícios (sem dado real). Nada aqui vai para o site do jeito que está.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html` | A **moldura** (vira o `index.html` da raiz): cabeçalho, frase de valor, iframe do conversor, conteúdo útil, anúncios e rodapé. |
| `conversor.html` | O **conversor** (vira o `conversor.html` da raiz, dentro do iframe isolado), com os 4 estados. |
| `css/base.css` | Cores, tipografia, botões, foco. Usado pelos dois. |
| `css/moldura.css` | Layout da moldura, anúncios, impressão da moldura. |
| `css/conversor.css` | Estados do conversor, prévia, impressão das etiquetas. |
| `img/logo.svg` | Logotipo (48 × 48, funciona de 16 a 256 px). |
| `img/favicon.svg` | Favicon (mesmo desenho, sem título). |

## Como abrir

Precisa de um servidor local (o iframe com `sandbox` e o `postMessage` de altura não funcionam bem com `file://`):

```
cd prototipo
python -m http.server 5173
```

Abrir `http://localhost:5173/`. Atalhos só do protótipo:

- `index.html#pronto`, `#erro`, `#carregando`: abre a página com o conversor já naquele estado.
- `conversor.html#pronto` etc.: o conversor sozinho.
- Dentro do conversor, a **barra listrada "DEMO (não vai para o site)"** troca de estado. Escolher ou arrastar qualquer arquivo simula a leitura (o arquivo **não** é lido) e cai em "pronto".

## Identidade

**Logotipo:** quadrado verde arredondado com uma etiqueta branca na proporção 10 × 15 (2:3), faixa âmbar no topo (como a fita de uma etiqueta de envio) e um "K" escuro desenhado com uma barra e um "<". Feito do zero com 5 formas, sem texto dentro, por isso continua legível em 24 px e no favicon. Ao lado, o nome: **Kairon** em negrito + Etiquetas em peso normal.

**Tipografia:** só a fonte do sistema (`system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`). Nada é baixado. Corpo 16 px / 1,5; títulos 800/700 com espaçamento levemente fechado; título principal fluido com `clamp(1.5rem … 2.25rem)`.

**Tom:** verde "confiança/pronto para enviar" + âmbar "papel de etiqueta", sobre um fundo de papel claro (não branco puro), para não parecer painel genérico nem cópia das cores da Shopee.

## Paleta e contrastes (WCAG 2.x, medidos por script Node)

Fórmula de luminância relativa do WCAG 2.x. Saída do script:

| Par (texto / fundo) | Cores | Razão | AA texto normal (4,5) |
|---|---|---|---|
| Texto principal / fundo | `#13212B` / `#F6F4EF` | **14,92** | passa |
| Texto principal / branco | `#13212B` / `#FFFFFF` | **16,40** | passa |
| Texto secundário / fundo | `#4F5B66` / `#F6F4EF` | **6,32** | passa |
| Texto secundário / branco | `#4F5B66` / `#FFFFFF` | **6,95** | passa |
| Texto secundário / área de soltar (fim do degradê) | `#4F5B66` / `#F3F9F6` | **6,52** | passa |
| "Publicidade" e "Espaço publicitário" / espaço | `#4F5B66` / `#ECE8DF` | **5,69** | passa |
| Branco / botão principal | `#FFFFFF` / `#0A6B4D` | **6,52** | passa |
| Branco / botão principal (hover) | `#FFFFFF` / `#07533B` | **9,09** | passa |
| Verde (links, botão contorno) / branco | `#0A6B4D` / `#FFFFFF` | **6,52** | passa |
| Verde / fundo | `#0A6B4D` / `#F6F4EF` | **5,93** | passa |
| Verde / selo e área de soltar ativa | `#0A6B4D` / `#E4F2EC` | **5,65** | passa |
| Verde escuro / hover do botão contorno | `#07533B` / `#E4F2EC` | **7,89** | passa |
| Texto principal / âmbar (números dos passos) | `#13212B` / `#F2A900` | **8,16** | passa |
| Texto principal / dica âmbar clara | `#13212B` / `#FFF4D6` | **14,97** | passa |
| Texto principal / listra da barra DEMO | `#13212B` / `#FCEBBE` | **13,88** | passa |
| Vermelho de erro / fundo de erro | `#B42318` / `#FDEDEB` | **5,79** | passa |
| Texto principal / fundo de erro | `#13212B` / `#FDEDEB` | **14,44** | passa |
| "Limpar" no hover / fundo | `#13212B` / `#ECE8DF` | **13,42** | passa |
| Anel de foco / branco (não-texto, mín. 3) | `#13212B` / `#FFFFFF` | **16,40** | passa |
| Borda tracejada da área de soltar / branco (não-texto, mín. 3) | `#0A6B4D` / `#FFFFFF` | **6,52** | passa |

Regras: o âmbar `#F2A900` **nunca** é cor de texto (só fundo com texto escuro, ou decoração). As bordas cinza `#DDD7CB` são só decorativas (cartões); todo controle interativo tem borda ou fundo com contraste ≥ 3:1.

Variáveis em `css/base.css`: `--tinta #13212B`, `--suave #4F5B66`, `--fundo #F6F4EF`, `--superficie #FFFFFF`, `--primaria #0A6B4D`, `--primaria-escura #07533B`, `--primaria-clara #E4F2EC`, `--destaque #F2A900`, `--destaque-claro #FFF4D6`, `--erro #B42318`, `--erro-claro #FDEDEB`, `--borda #DDD7CB`, `--anuncio #ECE8DF`.

## Layout por largura

Ordem do conteúdo (todas as larguras): cabeçalho → título + frase → **conversor** → Como funciona (3 passos) → [faixa do meio] → Configure a impressora → Perguntas rápidas → faixa inferior → rodapé (Ajuda · Privacidade + aviso "ferramenta independente, sem ligação com a Shopee").

| Largura | Anúncios | Conteúdo |
|---|---|---|
| **≥ 1600 px** | Laterais **300 × 600** fixas ao rolar (`sticky`), faixa inferior 728 × 90 | Coluna central até 880 px |
| **1200–1599 px** | Laterais **160 × 600** (`sticky`), faixa inferior 728 × 90. Faixa do meio **escondida** | Coluna central 768–880 px |
| **768–1199 px** (tablet) | Sem laterais. **Faixa do meio** (altura 90 px) entre "Como funciona" e "Configure a impressora", e **faixa inferior** (90 px) | Passos em 3 colunas, prévia em grade |
| **< 768 px** (celular) | Sem laterais. Faixa do meio e inferior com **altura 100 px** (320 × 100) | Passos empilhados, prévia em **1 coluna** (até 340 px), botões empilhados abaixo de 460 px |

**Anúncios, regras aplicadas:**
- Altura **fixa** reservada (`height`), largura fluida até 728 px, `overflow: hidden`: a página não pula quando o anúncio carrega. Na implementação, o `<ins class="adsbygoogle">` deve receber o mesmo tamanho fixo (sem `data-ad-format="auto"` livre), senão o AdSense pode crescer o bloco e empurrar o conteúdo.
- Rótulo visível **"Publicidade"** acima de cada espaço; dentro, **"Espaço publicitário"** enquanto `js/config.js` não tiver ID.
- **Longe dos botões**: nenhum anúncio encosta no conversor. A faixa do meio fica depois do "Como funciona" (com a prévia das etiquetas e um bloco inteiro de conteúdo entre ela e os botões); as laterais ficam a 32 px da coluna central e o conversor tem borda própria.
- **Impressão:** `@media print { .anuncio { display: none !important } }` na moldura (e cabeçalho, textos e rodapé também somem). O conversor imprime só as etiquetas.

**360 px sem rolagem horizontal:** conferido no Chrome com emulação de 360 px: `scrollWidth = clientWidth = 360` na moldura e `328 = 328` no conversor (largura do iframe em 360 px), em todos os estados. Por CSS: nenhuma largura fixa acima de 328 px abaixo de 1200 px (laterais com `display:none`; faixas com `width:100%`; prévia com `max-width:340px; width:100%`; grade dos botões vira 1 coluna < 460 px; etapas com `flex-wrap`; nomes de arquivo com `overflow-wrap:anywhere`).

## Estados do conversor

Sempre visíveis no topo do conversor: a trilha **1 Arraste → 2 Confira → 3 Imprima** (a etapa atual em âmbar, a feita em verde com ✓) e o selo **"O arquivo não sai do seu computador"** (escudo verde).

1. **Vazio:** área de soltar enorme (340 px de altura, borda tracejada verde), ícone de arquivo com seta, título **"Arraste o arquivo .txt da Shopee aqui"**, "ou", botão **"Escolher arquivo"** e "Pode escolher vários arquivos de uma vez". Clicar em qualquer lugar da área também abre o seletor. Ao arrastar por cima: fundo verde claro, borda sólida, seta pulando e texto **"Pode soltar!"**. Em tela de toque (celular/tablet) o título vira **"Escolha o arquivo .txt da Shopee"** e o "ou" some, porque lá não se arrasta.
2. **Carregando:** mesmo tamanho da área (a tela não pula), círculo girando, **"Lendo suas etiquetas…"**, "Leva só alguns segundos" e barra de progresso "1 de 2 etiquetas".
3. **Erro:** caixa vermelha clara com `role="alert"`: **"Não conseguimos ler este arquivo"**, qual arquivo, e **"O que fazer"** em 3 passos (baixar de novo no formato de impressora térmica; conferir se é o .txt e não o PDF/foto; salvar antes se veio por WhatsApp/e-mail). Botão **"Escolher outro arquivo"**.
4. **Pronto:** ✓ **"2 etiquetas prontas"** + nome do arquivo, "Limpar" (link discreto à direita), botões grandes (56 px) **Imprimir** (verde cheio) e **Baixar PDF** (contorno verde), a dica âmbar **"Na janela de impressão use papel 100 × 150 mm, escala 100% e margens 0."**, e "Confira antes de imprimir" com a grade de prévias (cada uma "Etiqueta 1 de 2 · 10 × 15 cm"). No protótipo, "Imprimir" abre a janela de impressão com as etiquetas fictícias em 100 × 150 mm; "Baixar PDF" só mostra um aviso.

## Acessibilidade

- **Teclado:** tudo é botão ou link de verdade; ordem de tabulação = ordem visual. Link "Pular para o conversor" aparece no primeiro Tab.
- **Foco visível:** anel de 3 px `#13212B` com afastamento de 3 px em qualquer elemento (`:focus-visible`).
- **Foco guiado:** ao terminar a leitura, o foco vai para "2 etiquetas prontas"; no erro, para o título do erro; no "Limpar", volta para "Escolher arquivo".
- **Leitor de tela:** região `aria-live="polite"` sempre presente anuncia "Lendo suas etiquetas" e "2 etiquetas prontas"; erro com `role="alert"`; trilha com `aria-current="step"`; barra de progresso com `role="progressbar"` e `aria-valuetext`; prévias com `role="img"` e `aria-label` ("Prévia da etiqueta 1 de 2"); ícones decorativos com `aria-hidden`; anúncios em `<aside aria-label="Publicidade">`; iframe com `title`.
- **Alvos de toque:** botões principais 56 px, demais ≥ 44 px (botões DEMO, Limpar, links do cabeçalho/rodapé, perguntas).
- **Movimento:** animações desligadas com `prefers-reduced-motion`.
- `lang="pt-BR"`, zoom liberado (sem `maximum-scale`).

## Pontos para o programador/guardião decidirem na implementação

1. **Altura do iframe:** o protótipo faz o conversor mandar à moldura **só um número** (`{tipo:"altura", valor}`), e a moldura confere `e.source`, tipo e limites (420 a 20 000 px). Sem isso, a prévia em 1 coluna no celular ficaria com rolagem dentro de rolagem. O campo `demo` da mensagem existe só no protótipo. Como o `CLAUDE.md` proíbe `postMessage` **com conteúdo da etiqueta**, e aqui não vai conteúdo, o guardião precisa aprovar. Alternativa sem mensagem: altura fixa grande com rolagem interna (pior no celular).
2. **CSS dentro do iframe sandbox:** com `default-src 'none'` e origem opaca, `<link rel="stylesheet">` pode ser bloqueado; pode ser preciso `style-src` com o arquivo liberado ou CSS embutido no `conversor.html`.
3. **Link para ajuda dentro do conversor:** o iframe não tem `allow-popups` nem `allow-top-navigation`, então a dica de impressão do conversor é só texto; o link "guia completo" fica na moldura.
4. Os links "Ajuda" e "Privacidade" apontam para âncoras da própria página no protótipo; no site, `ajuda.html` e `privacidade.html`.
