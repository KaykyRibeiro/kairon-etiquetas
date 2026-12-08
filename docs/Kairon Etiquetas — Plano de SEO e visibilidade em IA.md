# Etiqueta Térmica Fácil — Plano de SEO e visibilidade em IA

Dec 8, 2026 · @Claudio

## Resumo: o que fazer primeiro

O site já tem uma boa base de SEO: títulos e descrições bem escritos, uma página de ajuda completa e carregamento leve. O que mais trava o alcance hoje são duas coisas. O site está num subendereço do GitHub, sem domínio próprio. E tem só três páginas de conteúdo. As cinco ações abaixo estão em ordem de impacto.

1. **Registrar um domínio próprio** (ex.: um `.com.br`). Sem ele, o `robots.txt`, o `sitemap.xml` e o `ads.txt` não ficam na raiz do endereço, e a marca "Etiqueta Térmica Fácil" não ganha força.
2. **Criar os arquivos técnicos que faltam**: `robots.txt` liberando o Google, o Bing e os robôs de busca das IAs, `sitemap.xml`, link canônico em cada página, imagem de compartilhamento e `noindex` no `conversor.html`.
3. **Cadastrar o site no Google Search Console e no Bing Webmaster Tools**, e ligar o IndexNow. O índice do Bing alimenta o Copilot e é uma fonte importante para o ChatGPT.
4. **Escrever de 6 a 10 guias novos**, cada um resolvendo um problema real de quem imprime etiqueta térmica, com fotos de verdade das suas impressões.
5. **Divulgar onde os vendedores estão**: vídeos curtos, grupos de vendedores e respostas em fóruns. As IAs citam muito o que outras pessoas falam de um site.

## Diagnóstico do projeto atual

A análise cobriu `index.html`, `ajuda.html`, `privacidade.html`, `404.html` e `conversor.html`, além da configuração de publicação (`.github/workflows/publicar.yml` e `ferramentas/publicar.js`). O site é publicado pelo GitHub Pages, sem arquivo `CNAME`. O endereço deve ser algo como `kaykyribeiro.github.io/kairon-etiquetas/`.

| Item | Situação hoje | O que fazer |
| --- | --- | --- |
| Endereço do site | Subpasta do github.io, sem domínio próprio | Domínio próprio + `CNAME` |
| `robots.txt` e `sitemap.xml` | Não existem. Numa subpasta, nem funcionariam: o `robots.txt` só vale na raiz do endereço | Criar depois do domínio |
| Título e descrição | Bons nas 3 páginas, com as palavras certas (Shopee, térmica, 10×15) | Manter |
| Títulos H1/H2/H3 | Bem organizados; a ajuda tem 8 seções e 7 problemas comuns | Manter |
| Link canônico | Ausente em todas as páginas | Adicionar |
| Open Graph (compartilhamento) | Tem título e descrição; falta imagem (`og:image`) e `og:url` | Criar imagem 1200 × 630 |
| Dados estruturados (Schema.org) | Nenhum | Adicionar JSON-LD (seção própria abaixo) |
| `conversor.html` | Pode ser indexado sozinho, sem texto de contexto | `noindex` |
| `404.html` | Já tem `noindex` | Manter |
| Velocidade | Sem framework e sem fonte externa: muito leve | Medir no PageSpeed Insights |
| Celular | Responsivo | Manter |
| Imagens no guia | Só ícones SVG; nenhuma foto de etiqueta ou impressora | Adicionar fotos reais com `alt` |
| Página "Sobre" | Não existe | Criar: quem fez e por quê |
| Alcance da ferramenta | Só lê etiquetas em formato de imagem, como as da Shopee; ZPL desenhado por comandos é recusado | Só criar páginas para plataformas testadas |

O ponto forte é a `ajuda.html`: é exatamente o tipo de conteúdo que o Google e as IAs citam. O ponto fraco é a estrutura técnica em volta dela.

## Público e palavras-chave

O público é o vendedor de marketplace que comprou uma impressora térmica e travou no arquivo `.txt`. Ele pesquisa de dois jeitos: pelo nome da tarefa ("imprimir etiqueta Shopee na térmica") e pelo sintoma do problema ("impressora imprimindo letras e números"). As buscas por sintoma têm menos concorrência e são onde a ferramenta mais ajuda.

| Grupo de intenção | Exemplos de busca | Página que deve responder |
| --- | --- | --- |
| Tarefa principal | imprimir etiqueta shopee impressora térmica; etiqueta shopee 10x15; arquivo txt etiqueta shopee | Página inicial |
| Sintoma do erro | impressora térmica imprimindo código/letras; etiqueta shopee saiu cheia de números; perdi etiquetas imprimindo txt | Guia novo de erro |
| Qualidade | etiqueta térmica borrada; texto pequeno falhado; código de barras não lê | `ajuda.html` + guia de qualidade |
| Configuração | configurar impressora térmica 10x15; papel 100x150 mm no Windows; densidade impressora térmica | `ajuda.html` + guia por sistema |
| Celular | imprimir etiqueta shopee pelo celular na térmica | Guia de celular |
| Formato técnico | converter zpl para pdf; visualizar zpl online; o que é zpl | Guia "o que é ZPL" |
| Modelo da impressora | "\[modelo\] etiqueta shopee" (modelos que você ou seus usuários tiverem testado) | Um guia por modelo testado |

Como confirmar o que as pessoas pesquisam, de graça:

- Digite o começo da busca no Google e anote o autocompletar e o bloco "As pessoas também perguntam".
- Use o Planejador de Palavras-chave do Google Ads, que é gratuito com uma conta de anúncios.
- Depois de 4 semanas no ar, o Search Console mostra as buscas reais que trouxeram visitas. A partir daí, esse passa a ser o dado principal.

Para as IAs, pense em perguntas completas, como alguém conversando: "como imprimo a etiqueta .txt da Shopee sem perder papel?". Os guias devem responder essas perguntas logo no primeiro parágrafo.

Não crie uma página para cada variação de palavra. O Google trata páginas em massa feitas só para variações de busca como spam ([guia de IA do Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). A regra é uma página por intenção.

## SEO técnico

O domínio próprio vem primeiro porque quase todo o resto depende dele. O Google só lê o `robots.txt` na raiz do endereço, nunca numa subpasta ([Google: robots.txt](https://developers.google.com/crawling/docs/robots-txt/create-robots-txt)). Nos exemplos abaixo, troque `SEU-DOMINIO.com.br` pelo endereço real.

### 1. Domínio

- Registre um `.com.br` no registro.br. O `docs/adsense.md` do projeto estima cerca de R$ 40 por ano.
- Crie o arquivo `CNAME` na raiz do projeto com o domínio. O `publicar.js` já copia esse arquivo quando ele existe.
- No GitHub, ative "Enforce HTTPS". O GitHub Pages redireciona o endereço antigo do github.io para o domínio novo.
- Faça isso o quanto antes: cada semana no endereço antigo é reputação acumulada no lugar errado.

### 2. `robots.txt` (na raiz)

```
User-agent: *
Allow: /

Sitemap: https://SEU-DOMINIO.com.br/sitemap.xml
```

Isso libera todos os robôs, inclusive os das IAs (detalhes na seção de IA). Não bloqueie nada: o site não tem área privada, e o arquivo das etiquetas nunca chega ao servidor.

### 3. `sitemap.xml` (na raiz)

Um arquivo listando as páginas públicas, com a data da última mudança (`lastmod`). Ficam de fora `conversor.html` e `404.html`. O ideal é o `ferramentas/publicar.js` gerar esse arquivo automaticamente a cada publicação.

### 4. No `<head>` de cada página

```html
<link rel="canonical" href="https://SEU-DOMINIO.com.br/ajuda.html">
<meta property="og:url" content="https://SEU-DOMINIO.com.br/ajuda.html">
<meta property="og:image" content="https://SEU-DOMINIO.com.br/img/compartilhar.png">
<meta name="twitter:card" content="summary_large_image">
```

- `og:image`: um PNG de 1200 × 630 com o logo, o nome e uma etiqueta ilustrativa (sem dados reais de cliente). É o que aparece quando alguém cola o link no WhatsApp.
- `conversor.html`: adicionar `<meta name="robots" content="noindex">`. Ele não tem texto que responda buscas; quem precisa aparecer é a página inicial.
- Na troca de CSP para os anúncios, confira se as tags acima continuam intactas.

### 5. Endereços das páginas novas

Use nomes descritivos, em minúsculas e com hífens, por exemplo `/impressora-termica-imprimindo-letras/`. Defina o padrão antes de publicar as páginas novas: o GitHub Pages não faz redirecionamento 301, então trocar um endereço depois custa posição no Google.

### 6. Experiência da página

- Rode o PageSpeed Insights no celular depois de ligar os anúncios. Anúncio é a causa mais comum de página lenta e de conteúdo "pulando" (CLS). Os espaços com tamanho reservado que o projeto já tem evitam o pulo.
- Mantenha o texto principal em HTML puro, como está hoje. Texto que só aparece via JavaScript é lido com atraso ou nem é lido por alguns robôs.

## Conteúdo que traz visitas

Com três páginas, o site só aparece para um punhado de buscas. Cada guia novo é mais uma porta de entrada. O Google pede conteúdo original, de primeira mão e com ponto de vista próprio, em vez de resumos do que já existe ([guia de IA do Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). A sua vantagem é justamente essa: você é vendedor, perdeu 10 etiquetas e resolveu o problema.

| Prioridade | Página | Busca que atende | O que precisa ter |
| --- | --- | --- | --- |
| 1 | Impressora térmica imprimindo letras e números no lugar da etiqueta | Sintoma do erro | A sua história, foto do papel perdido, por que acontece, como resolver em 3 passos |
| 2 | Sobre o Etiqueta Térmica Fácil | Confiança e marca | Quem fez, por que fez, como o arquivo fica no computador, contato |
| 3 | O que é ZPL e por que a Shopee manda um .txt | Formato técnico | Explicação simples com antes/depois (código → etiqueta) |
| 4 | Etiqueta térmica borrada ou com texto falhado: como resolver | Qualidade | Fotos reais de ruim vs. bom; densidade, velocidade, cabeçote, papel |
| 5 | Como imprimir etiqueta da Shopee pelo celular na impressora térmica | Celular | Passo a passo com capturas de tela do Android |
| 6 | Configurar papel 100 × 150 mm no Windows | Configuração | Capturas de tela do driver, passo a passo |
| 7 | Guia por modelo de impressora | Modelo | Um guia por modelo que você testou de verdade, nunca por modelo que não testou |
| 8 | Código de barras da etiqueta não lê na coleta | Qualidade | Causas e checagem com o leitor do celular |

Regras de escrita que valem para o Google e para as IAs:

- **Responda no primeiro parágrafo.** Ex.: "Isso acontece porque o Windows manda o arquivo como texto. Para resolver, abra o .txt no Etiqueta Térmica Fácil e imprima de lá." Depois venham os detalhes.
- **Um tópico por seção**, com título (H2) que diz o assunto. Assim um trecho pode ser citado sozinho.
- **Números concretos**: 100 × 150 mm, escala 100%, margens zero. IAs e leitores confiam em dados específicos.
- **Fotos e vídeos próprios**, com `alt` descrevendo a imagem. Nada de dado real de cliente: use etiquetas de teste.
- **Data de atualização** visível no topo de cada guia. Revise quando a Shopee mudar o fluxo.
- **Link interno**: cada guia aponta para a ferramenta, e a página inicial aponta para os guias.
- **Cuidado com IA para escrever**: pode usar como rascunho, mas o texto final precisa ter a sua experiência e ser revisado. Páginas geradas em massa são tratadas como spam.
- **Nunca prometa o que a ferramenta não faz.** Antes de escrever "funciona com Mercado Livre" ou outra plataforma, teste com um arquivo real dela.

## Dados estruturados (Schema.org)

Dados estruturados são um bloco invisível que diz aos robôs, de forma organizada, o que é o site. O Google diz que eles não são obrigatórios para aparecer nos recursos de IA, mas continuam úteis para o SEO em geral ([guia de IA do Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). A Microsoft já disse publicamente que usa schema para ajudar seus modelos a entender páginas ([Search Engine Land](https://searchengineland.com/library/bing/bing-seo)).

Na página inicial, dentro do `<head>`. Como é JSON, não é script executável e não conflita com a CSP:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://SEU-DOMINIO.com.br/#site",
      "name": "Etiqueta Térmica Fácil",
      "url": "https://SEU-DOMINIO.com.br/",
      "inLanguage": "pt-BR"
    },
    {
      "@type": "WebApplication",
      "name": "Etiqueta Térmica Fácil",
      "url": "https://SEU-DOMINIO.com.br/",
      "description": "Converte o arquivo .txt (ZPL) da etiqueta da Shopee e imprime em 10 x 15 cm na impressora térmica, ou baixa em PDF. O arquivo é lido no navegador e não é enviado.",
      "applicationCategory": "BusinessApplication",
      "operatingSystem": "Qualquer navegador moderno",
      "inLanguage": "pt-BR",
      "isAccessibleForFree": true,
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "BRL" },
      "featureList": ["Imprimir etiqueta ZPL em 10 x 15 cm", "Baixar etiqueta em PDF", "Funciona no celular", "Arquivo não sai do computador"]
    }
  ]
}
</script>
```

Nos guias (`ajuda.html` e os novos), use `Article` com `headline`, `datePublished`, `dateModified` e `author`, mais um `BreadcrumbList` (Início › Ajuda › nome do guia).

O que não fazer:

- **Não invente avaliações** (`aggregateRating`) sem avaliações reais no site. É violação das regras do Google.
- **Não conte com FAQ nem HowTo para ganhar destaque.** O Google já não mostra resultados enriquecidos de FAQ nem de HowTo ([Search Engine Journal](https://www.searchenginejournal.com/google-drops-faq-rich-results-from-search/574429/)). O texto de perguntas e respostas continua valendo na página; o selo especial é que acabou.
- **O schema precisa bater com o texto visível.** Nada no JSON que não esteja escrito na página.

Depois de publicar, valide no Teste de Resultados Avançados do Google e no validador do schema.org.

## Otimização para IA (ChatGPT, Gemini, Claude, Perplexity, Copilot)

Não existe truque separado para IA: as IAs de busca leem o mesmo site que o Google lê. O Google afirma que não há requisito adicional nem otimização especial para aparecer nas Visões Gerais de IA e no Modo IA ([Google: recursos de IA](https://developers.google.com/search/docs/appearance/ai-features)). O trabalho é garantir três coisas: que os robôs de cada IA possam entrar, que o site esteja nos índices que elas consultam e que o texto seja fácil de citar.

### De onde cada IA tira os sites

| IA | Fonte principal | Robô que precisa estar liberado |
| --- | --- | --- |
| Google (Visões Gerais de IA, Modo IA, Gemini) | Índice do Google | `Googlebot` |
| ChatGPT | Robô próprio + índice do Bing (apontado por fontes do mercado) | `OAI-SearchBot` (busca); `ChatGPT-User` (quando o usuário pede para abrir uma página) |
| Claude | Robô próprio | `Claude-SearchBot` (busca); `Claude-User` (pedido do usuário) |
| Perplexity | Robô próprio | `PerplexityBot`; `Perplexity-User` |
| Copilot (Microsoft) | Índice do Bing | `Bingbot` |

O `robots.txt` da seção técnica (`User-agent: *` com `Allow: /`) já libera todos eles. Se um dia quiser bloquear algum, bloqueie só os robôs de **treinamento** (`GPTBot`, `ClaudeBot`) e nunca os de **busca**. A OpenAI diz que sites que bloqueiam o `OAI-SearchBot` não aparecem nas respostas de busca do ChatGPT ([OpenAI: robôs](https://developers.openai.com/api/docs/bots)). A Anthropic avisa que bloquear o `Claude-SearchBot` pode reduzir a visibilidade nos resultados do Claude ([Anthropic: robôs](https://support.claude.com/en/articles/8896518)).

### Garantir presença nos índices

- **Google Search Console**: cadastre o site e confira a opção que define se ele pode aparecer nos recursos de IA. Desde 2026 existe um controle no Search Console para isso ([blog do Google](https://blog.google/products-and-platforms/products/search/new-controls-website-owners/)). Deixe ligado.
- **Bing Webmaster Tools**: cadastre o site (dá para importar do Search Console) e envie o sitemap. O Copilot depende do índice do Bing.
- **IndexNow**: protocolo que avisa o Bing, na hora, que uma página foi criada ou mudou. Dá para chamar no fim do GitHub Actions a cada publicação.

### Escrever para ser citado

- Frases que respondem sozinhas, com o nome da marca junto: "O Etiqueta Térmica Fácil converte o arquivo .txt da Shopee e imprime em 10 × 15 cm na térmica, sem enviar o arquivo para nenhum servidor." Uma IA consegue copiar essa frase como resposta.
- Use sempre o mesmo nome, "Etiqueta Térmica Fácil", no título, no texto, no schema e nas redes. Nome inconsistente faz a IA não ligar as menções ao mesmo site.
- As IAs fazem várias buscas menores por trás de uma pergunta (o Google chama isso de *query fan-out*). Guias que cobrem bem um sintoma específico entram nessas buscas menores.
- Menções fora do site contam: vídeo, fórum e grupo de vendedores falando do Etiqueta Térmica Fácil (seção de divulgação).

### E o `llms.txt`?

É um arquivo proposto para resumir o site para IAs. Prioridade baixa: o Google diz que a Busca não usa `llms.txt` e que ele não ajuda nem atrapalha ([guia de IA do Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)). Um estudo da Ahrefs com 137 mil sites encontrou que 97% desses arquivos nunca são lidos ([Ahrefs](https://www.ahrefs.com/blog/llmstxt-study/)). Se quiser, crie um de 10 linhas no fim do plano. Custa pouco, mas não espere resultado.

### Teste mensal

Uma vez por mês, faça as mesmas 5 perguntas no ChatGPT, Gemini, Claude, Perplexity e Copilot e anote se o site aparece. Exemplos: "como imprimir etiqueta da Shopee em impressora térmica", "minha impressora térmica está imprimindo letras em vez da etiqueta", "site para converter ZPL em PDF".

## Divulgação e autoridade

Um site novo só ganha posição quando outras pessoas falam dele e linkam para ele. As IAs pesam muito o que aparece fora do próprio site. O caminho mais forte é resolver o problema das pessoas onde elas já estão perguntando.

| Canal | O que fazer | Por que funciona |
| --- | --- | --- |
| YouTube (vídeo + Shorts) | Tutorial de 1 a 3 min: do .txt da Shopee à etiqueta impressa, com link na descrição | Vendedor procura vídeo; o Google mostra vídeos nas buscas de "como fazer" |
| TikTok / Reels | O erro das letras impressas em 15 s, depois a solução | O problema é visual e muito comum |
| Grupos de vendedores (Facebook, WhatsApp, Telegram) | Responder quem pergunta sobre impressora térmica, com o link quando ajudar | Gera visitas diretas e boca a boca |
| Reddit e fóruns | Respostas úteis e completas; link só quando resolver a dúvida | Conversas de fórum são fonte frequente de citação das IAs |
| Repositório no GitHub | README com o link do site e uma descrição clara (se o repositório for público) | Link de um site forte |
| Canais e blogs de e-commerce | Oferecer a ferramenta gratuita para quem faz tutorial de Shopee | Link de site relevante do mesmo assunto |
| Diretórios de ferramentas gratuitas | Cadastrar em listas de ferramentas para vendedores | Links iniciais e descoberta |

Regras:

- **Não compre links** e não faça spam de link em grupos. O Google penaliza, e grupos banem.
- **Use sempre o mesmo nome e o mesmo endereço.** Divulgue só depois de ter o domínio próprio, para os links não apontarem para o github.io.
- **Não use o logo da Shopee.** Citar o nome para explicar o uso é normal; o logo pode dar problema de marca. O rodapé já diz que o site não tem ligação com a Shopee, e isso deve continuar.

## Medição

Sem medir, não dá para saber quais guias funcionam. As duas ferramentas gratuitas dos buscadores são obrigatórias. Um contador de visitas é opcional e precisa respeitar a promessa de privacidade.

- **Google Search Console**: cadastre como "propriedade de domínio" (verificação pelo DNS do registro.br) e envie o sitemap. Mostra buscas, cliques, posição e páginas indexadas. Também tem relatório de desempenho nos recursos de IA do Google ([guia de IA do Google](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)).
- **Bing Webmaster Tools**: importe do Search Console. Tem um relatório de desempenho em IA que mostra quando o site é citado no Copilot ([blog do Bing](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview)).
- **Contador de visitas (opcional)**: se quiser, escolha um sem cookies e sem dados pessoais. Ele roda na moldura, nunca no `conversor.html`. Qualquer contador novo precisa entrar na `privacidade.html` e na CSP, e o guardião deve revisar.

| Indicador | Onde ver | Meta realista em 90 dias |
| --- | --- | --- |
| Páginas indexadas | Search Console › Páginas | Todas as páginas públicas |
| Impressões e cliques | Search Console › Desempenho | Crescimento mês a mês |
| Buscas que trazem visitas | Search Console › Consultas | Usar para escolher os próximos guias |
| Citações em IA | Bing › Desempenho em IA + teste mensal | Aparecer em pelo menos 1 das 5 IAs |

A meta de 90 dias é uma estimativa. Site novo costuma levar de alguns meses a mais para ganhar posição, então compare cada mês com o anterior, não com sites grandes.

## Plano de 90 dias

A ordem importa: primeiro a base técnica no endereço definitivo, depois o conteúdo, e só então a divulgação. Marque cada item conforme terminar.

### Semana 1: base

- [ ] Registrar o domínio e criar o `CNAME`; ativar HTTPS no GitHub Pages
- [ ] Criar `robots.txt` e `sitemap.xml` (gerado pelo `publicar.js`)
- [ ] Adicionar canonical, `og:url`, `og:image` e `twitter:card` nas páginas
- [ ] `noindex` no `conversor.html`
- [ ] JSON-LD na página inicial e na `ajuda.html`
- [ ] Cadastrar no Google Search Console (domínio) e no Bing Webmaster Tools; enviar o sitemap
- [ ] Conferir no Search Console a opção de aparecer nos recursos de IA
- [ ] IndexNow no GitHub Actions

### Semanas 2 a 4: conteúdo essencial

- [ ] Página "Sobre" com a sua história
- [ ] Guia: impressora térmica imprimindo letras e números
- [ ] Guia: o que é ZPL e por que a Shopee manda .txt
- [ ] Guia: etiqueta borrada ou com texto falhado (com fotos reais)
- [ ] Fotos e capturas de tela na `ajuda.html`
- [ ] Links entre a página inicial e os guias

### Meses 2 e 3: crescer e divulgar

- [ ] Guias de celular, papel 100 × 150 no Windows e código de barras
- [ ] Guias por modelo de impressora testado
- [ ] Vídeo tutorial no YouTube + 2 ou 3 Shorts/Reels
- [ ] Responder dúvidas em grupos e fóruns de vendedores
- [ ] Primeiro teste mensal nas 5 IAs; anotar resultado
- [ ] Ler as consultas no Search Console e escolher os próximos guias
- [ ] (Opcional) `llms.txt` simples

## Prompt para o gerente no Claude Code

Cole o texto abaixo no terminal, na pasta do projeto, para a equipe executar a parte técnica da Semana 1. Escrever os guias continua sendo trabalho seu: a equipe monta a estrutura e você traz a experiência, as fotos e a revisão.

```text
Gerente, nova frente: SEO e visibilidade em IA do Etiqueta Térmica Fácil (novo nome do site, antes Kairon Etiquetas). Use a equipe (programador, designer, testador, guardiao) e siga o CLAUDE.md.

Decisão pendente comigo: o domínio. Enquanto eu não passar, use a constante DOMINIO = "https://SEU-DOMINIO.com.br" num único lugar (js/config.js ou ferramentas/), e todos os arquivos abaixo devem ler dela. Quando eu passar o domínio, crie o CNAME.

Tarefas:
0. Renomear "Kairon Etiquetas" para "Etiqueta Térmica Fácil" em tudo: title, metas, Open Graph, textos, rodapé, privacidade.html, ajuda.html, 404.html, README, CLAUDE.md, package.json e JSON-LD. Designer refaz logo e favicon (o atual forma a letra K). Não renomeie o repositório no GitHub nem faça push sem me perguntar.
1. ferramentas/publicar.js passa a gerar, a cada publicação:
   - robots.txt: "User-agent: *" + "Allow: /" + linha Sitemap com URL absoluta;
   - sitemap.xml: todas as páginas públicas com lastmod (fora: conversor.html, 404.html).
2. Em cada página pública: link canonical absoluto, og:url, og:image, twitter:card summary_large_image. Designer cria img/compartilhar.png 1200x630 (logo + nome + etiqueta ilustrativa, sem dado real).
3. conversor.html: <meta name="robots" content="noindex">.
4. JSON-LD (script type="application/ld+json"):
   - index.html: @graph com WebSite + WebApplication (gratuito, pt-BR, featureList). Sem aggregateRating.
   - ajuda.html: Article (headline, datePublished, dateModified, author) + BreadcrumbList.
   O JSON só pode dizer o que está escrito na página.
5. Modelo de guia: crie um template HTML para guias novos (pasta por guia, ex.: /impressora-termica-imprimindo-letras/index.html) com H1, parágrafo de resposta direta, seções H2, data de atualização visível, espaço para fotos com alt, link para a ferramenta, Article + BreadcrumbList, e entrada automática no sitemap. Inclua uma página sobre.html com placeholders para eu escrever minha história.
6. IndexNow: passo opcional no GitHub Actions que envia as URLs alteradas ao endpoint do IndexNow, com o arquivo-chave na raiz. Fica desligado até eu ter domínio.
7. Testador: testes que garantem que toda página pública tem title, description, canonical, og:image, um único H1 e JSON-LD válido; que conversor.html tem noindex; que sitemap.xml e robots.txt são gerados e válidos.
8. Guardião: revisar se JSON-LD e metatags não quebram a CSP nem a privacidade, e se nada novo carrega recurso externo.

Não escreva o texto dos guias por mim; deixe placeholders. Pare e me pergunte antes de qualquer push. No fim, me mande o relatório de sempre e a lista do que eu preciso fazer fora do código (registro.br, Search Console, Bing Webmaster).
```

## Fontes

- [Google: otimizar para recursos de IA generativa na Busca](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) (atualizado em 02/12/2026)
- [Google: recursos de IA e o seu site](https://developers.google.com/search/docs/appearance/ai-features)
- [Google: novo controle no Search Console para recursos de IA](https://blog.google/products-and-platforms/products/search/new-controls-website-owners/)
- [Google: como criar o robots.txt](https://developers.google.com/crawling/docs/robots-txt/create-robots-txt)
- [OpenAI: visão geral dos robôs](https://developers.openai.com/api/docs/bots)
- [Anthropic: robôs do Claude](https://support.claude.com/en/articles/8896518)
- [Bing: relatório de desempenho em IA no Webmaster Tools](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview)
- [Search Engine Journal: Google remove resultados de FAQ](https://www.searchenginejournal.com/google-drops-faq-rich-results-from-search/574429/)
- [Ahrefs: estudo sobre llms.txt](https://www.ahrefs.com/blog/llmstxt-study/)
- Arquivos do projeto: `index.html`, `ajuda.html`, `privacidade.html`, `404.html`, `conversor.html`, `ferramentas/publicar.js`, `docs/adsense.md`
