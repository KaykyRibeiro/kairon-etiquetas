# Diagnóstico — por que o texto pequeno sai ruim (Fase 1)

Os números das hipóteses vêm de testes automatizados (`npm test`, arquivo `testes/diagnostico.test.js`).
Ao rodar, o resumo completo é gravado em `testes/saida/diagnostico.json` (pasta fora do git).
O motor antigo foi copiado sem correção para `referencia/motor-antigo.js`, só para teste.

## O que a amostra real da Shopee mostrou

Medição local avulsa, fora do `npm test`: a imagem foi decodificada só em memória e nada foi gravado nem exibido além destes números. A amostra fica em `amostras-privadas/`, fora do git. Os testes reproduzem estes números na fixture sintética `testes/fixtures/formato-shopee.zpl`.

| Item | Valor |
|---|---|
| Etiquetas no arquivo | 2 |
| Formato | `~DG` (imagem guardada) em Z64 + `^XG`, `^FO0,0`, `^PON`, `^PQ1` |
| Tamanho da imagem | 816 × 1218 pontos = **4 × 6 polegadas** (101,6 × 152,4 mm) a 203 dpi |
| Área com tinta | 812 × 1104 pontos (x 0–811, y 36–1139) |
| Escala usada pelo código antigo | **1 (sem redução)** |

## Resultado por hipótese

| # | Hipótese | Veredito | Prova (números) |
|---|---|---|---|
| 1 | Redução com vizinho mais próximo apaga linhas finas | **Confirmada como defeito do código**, mas **não acontece na amostra real da Shopee** | Etiqueta de 300 dpi: 99,6% do xadrez de 1 ponto destruído, 28 de 28 letras pequenas mutiladas, 32% das colunas e linhas descartadas. Etiqueta só 4% maior que 800 × 1200: some 1 coluna a cada 26 e 5 de 28 letras saem danificadas. Na amostra da Shopee a escala é 1, sem redução. |
| 1b | Corte lateral | **Confirmada na amostra real** | O código centraliza 812 pontos num espaço de 800 e corta as colunas 0–5 e 806–811 (perto de 0,75 mm de cada lado). Fora isso, a imagem fica idêntica pixel a pixel. |
| 2 | Altura de 149,8 mm distorce | **Confirmada** | 8,000 pontos/mm na largura contra 8,011 na altura. Numa térmica de 203,0 dpi a imagem vira 799 × 1197 (**some 1 coluna e 3 linhas**). Na maioria das térmicas "203 dpi", que têm 8 pontos/mm exatos, vira 800 × 1198 (somem 2 linhas). Só com página de **100 × 150 mm exatos** e 8 pontos/mm o resultado é 800 × 1200, sem perda. Numa de 300 dpi a ampliação não é inteira e linhas de 1 ponto saem com 1 ou 2 pontos de espessura. |
| 3 | Reamostragem do navegador e do driver | **Provável, mas não dá para provar sem a impressora** | No modelo geométrico, só com 100% de escala, o estrago é pequeno (o da hipótese 2). Mas qualquer escala abaixo de 100% na janela de impressão multiplica as perdas: com 95%, 20 de 400 linhas de 1 ponto somem e outras 21 se fundem. Suavização seguida de pontilhado do driver (cinza virando pontinhos) não dá para simular no computador. |
| 4 | Comandos de posição ignorados | **Confirmada** | `^FO`, `^FT`, `^LS`/`^LT`, `^PO` (inversão), `^PW`/`^LL` e `^FW` são ignorados: tudo é recortado e centralizado. A amostra da Shopee só usa `^FO0,0` e `^PON` (normal), então isso não afeta o seu caso hoje. |
| 5 | DPI suposto em 203 | **Confirmada** | Uma etiqueta de 300 dpi só sai no tamanho certo por coincidência, porque é reduzida em 0,677 e perde 32% da resolução. O código não lê `^PW`/`^LL`. |
| — | Extras encontrados | Defeitos menores | CRC da imagem nunca é conferido. Um Z64 truncado mostra **mensagem de erro vazia**. |

## Conclusão

1. **Na etiqueta real da Shopee, o nosso código não estraga o bitmap**: ele sai 1:1, só com o corte de 6 pontos em cada lateral.
2. **Hipótese mais provável, ainda não comprovada:** o estrago acontece entre a imagem e o papel. O PNG é esticado para 100 × 149,8 mm (escalas diferentes nos dois eixos), passa pela impressão do navegador (onde `image-rendering: pixelated` não é garantido) e pelo driver da térmica. Cada etapa pode reamostrar, suavizar ou pontilhar. Se a janela de impressão estiver em "Ajustar à página" ou com margens, as perdas aumentam muito. Os testes provam os defeitos do código (hipóteses 1, 1b, 2, 4 e 5), mas, na geometria da amostra real, só com eles a perda é pequena. A confirmação da causa principal depende da Fase 5, imprimindo `calibracao-203.zpl`.
3. A redução do código antigo é um defeito real para etiquetas maiores ou de 300 dpi, e deve ser corrigida mesmo sem afetar a amostra atual.

## Direção para a Fase 2

- Manter o bitmap **1-bit, na resolução original, sem reamostragem**, e posicionar pelo **tamanho físico**: pontos ÷ (dpi ÷ 25,4).
- Gerar **PDF** com a imagem 1-bit (só preto e branco, sem cinza para o driver pontilhar), `/Interpolate false`, página com o tamanho exato. A ordem para o driver passa a ser "imprima este desenho preto e branco em 100 × 150 mm", e não "redimensione esta foto".
- Respeitar `^FO`, `^FT`, `^LH`, `^LS`, `^LT`, `^PO`, `^PW`/`^LL`, e detectar 203 ou 300 dpi.
- **Decisão pendente sobre a borda:** a imagem da Shopee tem 101,5 mm de tinta para uma etiqueta de 100 mm. Uma opção é cortar 0,75 mm de cada lado, como hoje, porque a etiqueta física não comporta mais. A outra é centralizar e deixar a impressora cortar. Nenhuma das duas reduz o desenho. A Fase 5 (impressora real) decide.
- Confirmar na impressora (Fase 5) imprimindo `testes/fixtures/calibracao-203.zpl`:
  - pelo site antigo, com escala 100% e com "Ajustar à página";
  - pelo PDF novo.
