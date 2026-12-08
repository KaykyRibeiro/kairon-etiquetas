# AdSense: o que as páginas oficiais dizem (lido em 08/12/2026)

Fontes: Central de Ajuda do AdSense (support.google.com/adsense). "Não confirmado" quer dizer que a página oficial lida não trata do assunto.

| Tema | O que vale | Fonte |
|---|---|---|
| Acesso ao site | É preciso ter acesso ao HTML e poder colocar código no `<head>`. | answer/91205 |
| Subdomínio gratuito (`usuario.github.io`, `*.pages.dev`) | **Não confirmado** se é aceito. A verificação exige provar que você é dono do site. | answer/12169212, answer/91205 |
| Verificação do site | Por snippet no `<head>`, por linha no `ads.txt` ou pela meta `<meta name="google-adsense-account" content="ca-pub-…">`. Costuma levar alguns dias e pode chegar a 2–4 semanas. | answer/12169212 |
| `ads.txt` | Não é obrigatório, mas é muito recomendado. Fica na **raiz do domínio** (`exemplo.com.br/ads.txt`), com a linha `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0`. | answer/7532444 |
| Rótulo dos anúncios | Só "Advertisements" ou "Sponsored Links". No site em português usamos "Anúncios". | answer/1346295 |
| Posição | Anúncios não podem ficar ao lado de botões ou controles de ação (risco de clique sem querer), nem pode haver setas ou incentivo ao clique. | answer/1346295, answer/10502938 |
| Esconder anúncio | **Proibido** esconder bloco de anúncio (ex.: `display:none`), exceto bloco responsivo. O site só cria blocos nos espaços visíveis. | answer/1354736 |
| Tamanho fixo | Permitido: o próprio exemplo oficial usa `style="display:inline-block;width:728px;height:90px"`. | answer/1354736 |
| Conteúdo | Não pode haver anúncio em tela sem conteúdo do editor, com conteúdo de baixo valor ou com mais anúncio do que conteúdo. Por isso existem `ajuda.html` e o conteúdo abaixo do conversor. | answer/10502938 |
| Política de privacidade | Obrigatória. Precisa dizer que terceiros podem colocar e ler cookies. A recomendação é linkar "Como o Google usa informações de sites parceiros". | answer/10502938, answer/9928203 |
| LGPD (Brasil) | Vale para usuários no Brasil. O Google oferece anúncios não personalizados como opção e recomenda consultar um advogado. **CMP certificada não é exigida no Brasil**: é obrigatória só para EEE, Reino Unido e Suíça. | answer/9928203, answer/13554116 |
| CSP para `adsbygoogle.js` | **Não confirmado**: não há orientação oficial de CSP para o AdSense. A orientação do GPT (Ad Manager) é CSP estrita com nonce. | developers.google.com/publisher-tag/guides/content-security-policy |

## Consequências para o projeto

- **Domínio próprio é o caminho seguro.** Ele garante o `ads.txt` na raiz e evita a dúvida sobre subdomínio gratuito. Um `.com.br` custa cerca de R$ 40 por ano no registro.br. A decisão é do dono, na Fase 6.
- Os anúncios ficam numa moldura separada. O conversor fica num iframe isolado, então a CSP da moldura pode ser mais aberta sem expor as etiquetas.
