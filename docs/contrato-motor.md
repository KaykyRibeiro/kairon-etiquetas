# Contrato do motor (Fase 2)

Módulos ES puros em `js/` (sem DOM, sem canvas, sem `window`). Rodam no Node 22+ e no navegador.
APIs permitidas: `Uint8Array`, `TextEncoder`/`TextDecoder`, `atob`/`btoa`, `CompressionStream`/`DecompressionStream`, `Blob`/`Response` (só para os streams).
`js/` nunca importa de `testes/` nem de `referencia/`.

## Convenções

- **Página 1-bit (saída do motor):** `{ largura, altura, porLinha, linhas: Uint8Array(porLinha*altura), … }`, **empacotada**: 8 pontos por byte, bit mais significativo = ponto mais à esquerda, **1 = preto**, linha a linha, de cima para baixo, `porLinha = ceil(largura / 8)`, bits além da largura em 0. É a mesma ordem de `empacotarLinhas` de `testes/apoio/bitmap.js` e do PDF.
- **`px` é derivado:** `Uint8Array(largura*altura)`, 1 byte por ponto (o formato de `testes/apoio/bitmap.js`), obtido por `pixels(pagina)` ou pela propriedade `pagina.px`. Essa propriedade é **não enumerável e cara**: cada leitura desempacota a página inteira num array novo, e nada fica guardado na página. Leia uma vez e guarde numa variável local. Os testes fixam a cópia no objeto para comparar pixel a pixel.
- **A tela desenha a partir de `linhas`/`porLinha`** (ou de `pixels(p)` de uma página de cada vez, descartando depois). Nunca deve manter `px` de todas as páginas: 300 páginas ocupam 34 MiB empacotadas contra 275 MiB em `px`.
- As funções que **recebem** bitmap (`paraLinhas1bit`) aceitam também `{ largura, altura, px }` puro, para testes.
- **Erros para o usuário:** `class ErroEtiqueta extends Error` (exportada por `js/zpl.js`). A mensagem é em português simples e **nunca vazia**. Qualquer erro interno (zlib, atob…) é convertido em `ErroEtiqueta`.
- **Pontos por mm:** 203 dpi = **8** pontos/mm; 300 dpi = **12** pontos/mm (padrão Zebra); 600 dpi = 24 pontos/mm.

## `js/imagem.js`

```js
export async function decodificarImagem({ total, porLinha, dados })
// → { bytes: Uint8Array(total), porLinha, largura: porLinha*8, altura: total/porLinha }
```

- Aceita hex puro, hex comprimido (G–Y, g–z, `,`, `!`, `:`), `:B64:…:crc` e `:Z64:…:crc`.
- **CRC conferido** em B64/Z64: CRC-16-CCITT XMODEM sobre o texto base64, 4 dígitos hex. Se não bater: `ErroEtiqueta("A imagem da etiqueta está corrompida. Baixe o arquivo novamente.")`.
- Limites: `total` > 0, `total % porLinha === 0`, `porLinha` ≤ 1024, `total` ≤ 8 MiB.
- Mensagens distintas para estes casos: imagem incompleta, caractere inválido e tamanho inválido.

## `js/zpl.js`

```js
export async function lerZpl(texto, { dpi } = {})
// → { etiquetas: Etiqueta[], avisos: string[] }

Etiqueta = {
  dpi,                     // 203 | 300 | 600 (detectado ou forçado)
  larguraPontos,           // ^PW se houver; senão maior x final das imagens
  alturaPontos,            // ^LL se houver; senão maior y final das imagens
  invertida,               // true com ^POI
  partes: [{ img, x, y }], // img = retorno de decodificarImagem; x,y já com ^LH, ^LS, ^LT, ^FO/^FT
}
```

- Comandos tratados: `^XA`, `^XZ`, `~DG` + `^XG` (nome normalizado; parâmetros de ampliação `,1,1` aceitos, e ampliação diferente de 1 é **recusada** com mensagem), `^GF` (tipo A; B/C recusados com mensagem), `^FO`, `^FT`, `^LH`, `^LS`, `^LT`, `^PW`, `^LL`, `^PO` (N/I), `^PQ`, `^FS`, `^ID`.
  - `^FT`: a origem da imagem é o **canto inferior esquerdo**, ou seja, `y = yFT - altura`.
  - `^LS n`: desloca a etiqueta n pontos para a **esquerda**, `x -= n`.
  - `^LT n`: desloca n pontos para **baixo**, `y += n` (valor positivo afasta do topo).
  - `^FW` não afeta `^GF`/`^XG`: é ignorado sem erro.
  - Os comandos de mídia (`^MM`, `^MN`, `^MT`, `^MD`, `~SD`, `^PR`, `^CI`, `^PM`, `^LR`) são ignorados.
- `^PQ n`: a etiqueta é repetida n vezes, com no máximo 300 etiquetas por arquivo. A repetição pode ser referência ao mesmo objeto.
- Bloco `^XA…^XZ` sem imagem não vira etiqueta.
- **ZPL desenhado por comandos** (`^FD`, `^FV`, `^SN`, `^GB`, `^GC`, `^GD`, `^GE`, `^GS`, `^B*`, `^A*`, `^IM`, `^XF`) é recusado com mensagem clara: "Este ZPL é desenhado por comandos (texto/código de barras). Por enquanto o site só abre etiquetas em formato de imagem, como as da Shopee."
- Arquivo vazio ou sem etiqueta: `ErroEtiqueta("Nenhuma etiqueta encontrada. Confira se é o arquivo .txt da etiqueta.")`.
- **Detecção de DPI** quando `dpi` não é forçado: usa `^PW` se houver, senão a largura da maior imagem. Até 900 pontos é 203; de 901 a 1400 é 300; acima disso é 600. O resultado vai em `avisos` quando é incerto.

## `js/bitmap.js`

```js
export function montarEtiqueta(etiqueta, { larguraMm = 100, alturaMm = 150 } = {})
// → { largura, altura, dpi, pontosPorMm, porLinha, linhas, px, deslocamento: { x, y }, cortado: { esquerda, direita, cima, baixo } }
```

- **Formato guardado:** `linhas` é a página **empacotada** (`Uint8Array(porLinha * altura)`, `porLinha = ceil(largura / 8)`, MSB primeiro, 1 = preto; bits além da largura ficam em 0). `px` (1 byte por ponto) é um getter **não enumerável e sem cache**: cada leitura gera um array novo, igual a `pixels(pagina)`, e nada fica retido (ver Convenções). Motivo: 300 páginas 800 × 1200 ocupam 34 MiB empacotadas contra 275 MiB em `px`.

- Página em **pontos nativos**: `largura = larguraMm * pontosPorMm`, `altura = alturaMm * pontosPorMm`. Em 203 dpi dá 800 × 1200; em 300 dpi, 1200 × 1800.
- **Nunca reamostra.** Cada ponto do ZPL é exatamente 1 pixel do bitmap.
- Posição: as partes são desenhadas nas coordenadas declaradas, com OR de bits (preto vence).
- `^POI`: gira a etiqueta 180° antes de posicionar. O giro é feito dentro de `^PW × ^LL` quando eles foram declarados; quando não foram, dentro do tamanho da página em pontos (800 × 1200 em 203 dpi), como faz a impressora real, que gira na largura física da cabeça. A amostra em `^FO50,50` com tamanho 336 × 80 vai para (414, 1070).
- **Encaixe sem reduzir:** calcula a caixa da tinta. Para cada eixo:
  - se a tinta cabe na página, mas sai dela pela posição declarada, desloca o mínimo para entrar;
  - se a tinta é **maior** que a página, centraliza a tinta e corta igualmente dos dois lados. Na Shopee, 812 pontos de tinta numa página de 800 cortam 6 de cada lado.
  - O que foi cortado é informado em `cortado`, em pontos.
- Etiqueta em branco: `ErroEtiqueta("A etiqueta está em branco.")`. Limite de 4096 × 4096 pontos antes do encaixe.

```js
export function paraLinhas1bit(bitmap) // → { bytes, porLinha }, MSB primeiro, 1 = preto (para o PDF)
```

Página montada devolve as próprias `linhas` (sem cópia); bitmap só com `px` (testes) é empacotado na hora.

## `js/pdf.js`

```js
export async function gerarPdf(bitmaps)
// → Uint8Array (arquivo PDF 1.4 completo)
```

- **Uma página por bitmap**, com `/MediaBox [0 0 L A]` em pontos PDF calculada **do próprio bitmap**: `L = largura / pontosPorMm × 72 / 25,4` (idem `A` com a altura). Para 800 × 1200 a 8 pontos/mm (ou 1200 × 1800 a 12) dá 283.4646 × 425.1969. Não há opção de mm separada: o PDF nunca estica a imagem para um papel diferente do bitmap (para outro papel, passe `larguraMm`/`alturaMm` a `montarEtiqueta`). Bitmap sem `pontosPorMm` é recusado com `ErroEtiqueta`. Páginas do mesmo tamanho compartilham o mesmo objeto de conteúdo.
- Imagem: `/ImageMask true`, `/BitsPerComponent 1`, `/Width` e `/Height` iguais aos do bitmap, `/Interpolate false` e `/Filter /FlateDecode` via `CompressionStream("deflate")`, no formato zlib. Com ImageMask, bit 0 pinta, então `/Decode [1 0]` faz 1 = preto pintar. O desenho é feito em preto (`0 g`).
- A imagem ocupa a página inteira: `q L 0 0 A 0 0 cm /Im0 Do Q`.
- Bitmaps repetidos (mesmo objeto, vindo de `^PQ`) reutilizam o mesmo XObject.
- Tabela `xref` com offsets corretos e `trailer` com `/Root` e `/Size`. Sem fontes, sem JavaScript, sem metadados pessoais. `/Producer (Etiqueta Térmica Fácil)` é opcional.
- Determinístico: as mesmas entradas geram os mesmos bytes (sem data no PDF).

## Acréscimos feitos durante a implementação

- `Etiqueta.pwDeclarado` e `Etiqueta.llDeclarado` (boolean): dizem se `^PW`/`^LL` vieram do arquivo ou foram inferidos. O `^POI` precisa disso.
- `montarTodas(etiquetas, opcoes)` em `js/bitmap.js`: monta uma vez cada etiqueta repetida por `^PQ`, para as cópias compartilharem o bitmap e o XObject do PDF. **A tela deve usar esta função.**
- `ErroEtiqueta` é definida em `js/imagem.js` e reexportada por `js/zpl.js` (mesma classe).
- Um erro interno não previsto vira `ErroEtiqueta("Não foi possível ler o arquivo. Baixe o arquivo novamente.")`.
- `^LH`, `^LS`, `^LT`, `^PW`, `^LL` e `^PO` valem entre blocos `^XA` (como na impressora); posição e `^PQ` voltam ao início a cada `^XA`.
- **Erros convertidos:** qualquer erro interno em `montarEtiqueta`, `montarTodas` e `gerarPdf` (RangeError de memória, falha do `CompressionStream`) vira `ErroEtiqueta` com mensagem simples.
- **Recusas extras:** `~DB`, `~DU`, `~DY` (fonte/objeto baixado) e `^GFB`/`^GFC` (imagem binária) são recusados com mensagem. `^XG` com ampliação diferente de 1 também.
- **`MSG_GRANDE`** ("A imagem da etiqueta é grande demais para abrir com segurança."): imagem com `porLinha` > 512 (mais de 4096 pontos de largura) ou mais de 4096 linhas. A recusa acontece **antes de alocar**.
- **Limites** (constantes exportadas):
  - `MAX_ARQUIVO` = 64 Mi caracteres (zpl).
  - `MAX_IMAGENS_BYTES` = 96 MiB, soma das imagens decodificadas, reservada pelo tamanho declarado **antes** de decodificar (zpl). 300 etiquetas Shopee de 203 dpi usam 36 MiB; a 300 dpi (1224 × 1827) usariam 80 MiB.
  - `MAX_PARTES` = 64 imagens (`^GF`/`^XG`) por etiqueta (zpl e bitmap).
  - `MAX_NOME` = 64 caracteres no nome da imagem guardada.
  - `MAX_GUARDADAS` = 512 imagens guardadas (`~DG`) **ao mesmo tempo**. Regravar um nome já guardado não conta; `^ID` libera espaço. Ao passar: "O arquivo guarda imagens demais ao mesmo tempo (mais de 512)."
  - `MAX_COMANDOS_IMAGEM` = 4096 comandos `~DG` + `^ID` por arquivo. A Shopee usa 2 por etiqueta, 600 em 300 etiquetas. Ao passar: "O arquivo tem comandos de imagem demais (~DG/^ID). Divida em arquivos menores." Junto com `MAX_GUARDADAS`, limita o pior caso de `^ID` com curinga a 4096 × 512 comparações de nomes de até 64 caracteres.
  - `CUSTO_MINIMO_IMAGEM` = 1024 bytes: toda imagem (`~DG` ou `^GF`) reserva pelo menos isso em `MAX_IMAGENS_BYTES`, mesmo com 1 byte.
  - `ORCAMENTO_PAGINAS` = 96 MiB de páginas empacotadas distintas em `montarTodas` (bitmap). 300 páginas de 300 dpi cabem (77 MiB); 300 de 600 dpi (311 MiB) são recusadas com `ErroEtiqueta`.
- **`^ID`** apaga imagens guardadas. Aceita curinga `*` e `?` com comparação linear (sem RegExp montada com dados do arquivo). O nome é normalizado como no `~DG` (sem dispositivo `X:` e sem `.GRF`); `*.*` e `*.GRF` apagam tudo.
- **`^GF` e `^XG` fora de `^XA … ^XZ`** são ignorados: a imagem nem é decodificada.
- **`^XA` aninhado:** um `^XA` com etiqueta aberta (sem `^XZ`) descarta a anterior e gera o aviso "Uma etiqueta sem ^XZ foi descartada." Arquivo que termina sem `^XZ` abre a última etiqueta com aviso.
- **Aviso de DPI:** só aparece quando não há `^PW` **e** a largura da maior imagem não é típica de 100 mm/4 pol (760–840, 1150–1240 ou 2300–2480 pontos). Texto: "Não deu para ter certeza da resolução da etiqueta; foi usado N dpi."
- **Comandos desconhecidos** geram um aviso único: "Comandos ignorados: ^XX, ^YY."

## `js/png.js` (Fase 3/4, para a tela)

```js
export async function gerarPng(pagina) // → Uint8Array (arquivo PNG)
export function crc32(bytes)           // CRC-32 do PNG
```

- PNG **1-bit com paleta** (índice 0 = branco, 1 = preto), `largura × altura` = os pontos da página (800 × 1200 ou 1200 × 1800). As `linhas` empacotadas entram direto (filtro 0 em toda linha), sem reamostrar e sem `px`.
- Pedaço `pHYs` com `pontosPorMm × 1000` pontos por metro (100 × 150 mm para quem abrir o PNG).
- Compressão: `deflate` de `js/pdf.js` (agora exportada), formato zlib via `CompressionStream`.
- Determinístico. Página inválida ou erro interno vira `ErroEtiqueta`.
- Uso: prévia (reduzida pelo CSS da tela) e impressão pelo navegador (`width: 100mm; height: 150mm`).

## Montagem para o navegador

`js/conversor.js` é **gerado** por `npm run montar` (`ferramentas/montar.js`) a partir de `imagem`, `zpl`, `bitmap`, `pdf`, `png` e `tela`: um script clássico, cada módulo numa função isolada. Motivo: o conversor roda em iframe sandbox de origem opaca, e `<script type="module">` é buscado em modo CORS, o que falha a partir de origem `null` em host estático. O teste `montagem: js/conversor.js está atualizado` falha se alguém editar um módulo e esquecer de rodar a montagem.
