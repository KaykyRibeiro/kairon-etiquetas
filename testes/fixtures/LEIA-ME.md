# Fixtures sintéticas de ZPL

Todas as fixtures desta pasta são **inventadas** e geradas por `node testes/gerar-fixtures.js`.
Nenhuma contém dado real (nome, endereço, CPF, telefone). Etiquetas reais ficam só em `amostras-privadas/`.
Rodar o gerador duas vezes produz bytes idênticos (há teste para isso). Quebra de linha: LF.

"Amostra" = bitmap 336 x 80 pontos (moldura de 320 x 80 e 16 colunas vazias à direita) (`amostra.pbm`): moldura, texto "KAIRON 2026" 2x, duas linhas
inteiras pretas, xadrez de 2 pontos, verticais de 1/2/3 pontos e um bloco largo.

| Arquivo | O que é / o que se espera |
|---|---|
| `amostra.pbm` | Bitmap esperado da amostra (P1, abre no GIMP/IrfanView). |
| `calibracao-203.zpl` | Calibração 800 x 1200 (203 dpi) em `^GFA` Z64 em `^FO0,0`, com `^PW800^LL1200`. |
| `calibracao-203.pbm` | Bitmap esperado da calibração 203 dpi. |
| `calibracao-203-832x1210.zpl` | Calibração 203 dpi um pouco maior que 100 x 150 mm (832 x 1210, moldura encostando nas bordas), em `^GFA` Z64. Passa da folga de 16 pontos do motor antigo e aciona a redução (escala 800/832). Só diagnóstico. |
| `calibracao-300.zpl` | Calibração 1181 x 1772 (300 dpi) em `^GFA` Z64, com `^PW1181^LL1772`. |
| `calibracao-300.pbm` | Bitmap esperado da calibração 300 dpi. |
| `hex-comprimido.zpl` | Amostra em `^GFA` hex comprimido (G–Y, g–z, `,`, `!`, `:`) em `^FO50,50`. |
| `hex-puro.zpl` | Mesma amostra em hex sem compressão. |
| `b64.zpl` | Mesma amostra em `:B64:` com CRC-16 correto. |
| `z64.zpl` | Mesma amostra em `:Z64:` (zlib) com CRC-16 correto. |
| `dg-xg.zpl` | Amostra guardada com `~DGR:AMOSTRA.GRF` (hex comprimido) e chamada com `^XG` em `^FO50,50`. |
| `pq-3-copias.zpl` | Amostra com `^PQ3`: deve sair 3 etiquetas iguais. |
| `lh-fo.zpl` | `^LH30,40` + `^FO20,10`: a amostra deve ficar em (50, 50). |
| `ft.zpl` | `^FT50,130`: no ZPL o `^FT` marca o canto inferior esquerdo; o topo da amostra deve ficar em (50, 50). O motor antigo ignora `^FT` (põe em 0,0). |
| `po-invertida.zpl` | `^POI`: a impressora gira a etiqueta 180°. O motor antigo ignora. |
| `ls-lt.zpl` | `^LS20` (desloca 20 pontos para a esquerda) e `^LT15` (desloca 15 para baixo; pelo manual Zebra, valor positivo afasta do topo). O motor antigo ignora. |
| `pw-ll-300dpi.zpl` | `^PW1181^LL1772` (etiqueta de 300 dpi) com a amostra em `^FO840,1660`, fora da área 800 x 1200. |
| `fw-rotacao.zpl` | `^FWR` antes do `^GFA`. Pelo manual da Zebra, `^FW` vale para texto/código de barras, não para `^GF`: a amostra deve sair sem giro em (50, 50). |
| `vazio.zpl` | Arquivo vazio (0 bytes): deve dar mensagem "nenhuma etiqueta". |
| `corrompido-z64.zpl` | `:Z64:` com o base64 cortado pela metade: deve dar erro claro, não etiqueta pela metade. |
| `corrompido-hex.zpl` | Hex comprimido com só metade das linhas da imagem declarada: erro "imagem incompleta". |
| `corrompido-crc.zpl` | `:Z64:` com dados certos e CRC errado (o motor antigo não confere CRC e aceita). |
| `corrompido-tamanho.zpl` | `^GFA` com total de bytes que não é múltiplo dos bytes por linha: erro de tamanho. |
| `corrompido-b64.zpl` | `:B64:` com caractere inválido (`*`) no meio do base64: erro claro. |
| `texto-fd.zpl` | Etiqueta desenhada por comandos (`^A0`, `^FD`, `^BC`): deve ser recusada com mensagem clara. |
| `formato-shopee.zpl` | Mesma estrutura do arquivo da Shopee: `~DGR:DEMO.GRF,124236,102,:Z64:…` (imagem 816 x 1218, 203 dpi), `^XA^MMT,Y^PON^MNY^FO0,0^XGR:DEMO.GRF,1,1^FS^PQ1,0,0,N^XZ`, depois `^XA^IDR:DEMO.GRF^FS^XZ`; o bloco inteiro 2 vezes (2 etiquetas). Dentro: calibração 203 dpi redimensionada para 812 x 1104, colada em (0, 36), então a tinta fica em x 0–811, y 36–1139, encostando nas bordas laterais (mostra o corte de 6 pontos de cada lado do motor antigo). |
| `formato-shopee.pbm` | Bitmap esperado da imagem 816 x 1218 do `formato-shopee.zpl`. |
