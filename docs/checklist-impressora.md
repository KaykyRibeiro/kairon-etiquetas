# Checklist da impressora térmica (Fase 5)

Este roteiro é para você, dono, fazer com calma na impressora de verdade. Não precisa saber programar.
A ideia é simples: imprimir **a mesma etiqueta de teste** pelo site **antigo** e pelo **PDF novo**, olhar as duas lado a lado e anotar o que viu.
Leva uns 20 a 30 minutos.

> A etiqueta de teste (chamada de **calibração**) é inventada: não tem nome, endereço nem dado de cliente. Pode imprimir à vontade.

---

## O que você vai precisar

- A impressora térmica ligada no computador, com o rolo de etiquetas **100 × 150 mm** (10 × 15 cm).
- O arquivo de teste: `testes/fixtures/calibracao-203.zpl` (fica dentro da pasta do projeto).
- O celular com um aplicativo que lê código de barras (qualquer leitor de "código de barras" ou "QR e código de barras" da loja de apps serve), ou o leitor de código de barras da loja, se você tiver um.
- Uma caneta e este papel (ou a tabela no fim deste arquivo) para anotar.
- Se tiver, uma **lupa** ajuda a ver as linhas finas (não é obrigatória).

---

## Passo 1 — Preparar a impressora (faça uma vez só)

1. **Papel:** confira se o rolo é de 100 × 150 mm e se está bem encaixado, com a etiqueta saindo reta.
2. **Calibrar o sensor de papel:** muitas térmicas têm um botão (geralmente "FEED") que, segurado por alguns segundos, faz a impressora "aprender" o tamanho da etiqueta. Veja no manual da sua. Depois disso, um aperto curto no FEED deve avançar **exatamente uma** etiqueta.
   - **Cuidado:** faça isso com a impressora **já ligada**. **Não** segure o FEED **enquanto liga** a impressora: em várias marcas isso apaga as configurações e volta tudo ao padrão de fábrica.
3. **Configuração do driver no Windows** (Configurações → Bluetooth e dispositivos → Impressoras e scanners → clique na impressora → **Preferências de impressão**):
   - **Tamanho do papel:** exatamente **100 × 150 mm** (pode aparecer como "10 × 15 cm" ou "100 x 150 mm"). Se não existir, crie um **tamanho personalizado** com **largura 100 mm** e **altura 150 mm**.
   - **Não use "4 × 6 pol" (4 × 6 polegadas):** parece igual, mas mede 101,6 × 152,4 mm. A impressora avança 2,4 mm a mais a cada etiqueta e o desenho vai "escorregando" de uma etiqueta para a outra.
   - **Orientação:** retrato (em pé).
   - **Densidade / escuridão / "darkness":** deixe no **meio** (o valor padrão). Anote qual é: ____
   - **Velocidade:** deixe no **padrão** ou um pouco mais devagar. Anote qual é: ____
   - Se existir opção de **"pontilhado"**, "dithering", "meio-tom" ou "foto": desligue, ou escolha "nenhum" / "texto" / "linha".
4. **Na janela de impressão (a que abre quando você manda imprimir):** sempre confira estes itens. Eles mudam de lugar conforme o programa:
   - **Escala: 100%.** O nome muda conforme o programa:
     - no **Chrome** ou no **Edge** (em "Mais configurações"): escolha **"Personalizado"** com o valor **100** (é o mais seguro: você vê o número na tela);
     - em leitores de PDF (Adobe e outros): escolha **"Tamanho real"**.
   - **Nunca** escolha "Ajustar à área de impressão", "Ajustar à página", "Ajustar" ou "Reduzir páginas grandes": essas opções encolhem o desenho e apagam as linhas finas.
   - **Margens: nenhuma** (ou "0").
   - **Cabeçalhos e rodapés: desligados** (senão sai data e endereço do site na etiqueta).
   - **Tamanho do papel:** 100 × 150 mm.

> Se você mudar qualquer configuração do passo 3 no meio do teste, anote. O teste só vale para comparar se o **antigo** e o **novo** forem impressos com as **mesmas** configurações.

---

## Passo 2 — Imprimir pelo site ANTIGO

1. Abra o site antigo (`referencia/index.html`). Se o programador já deixou um servidor rodando, ele vai te passar o endereço (algo como `http://localhost:8000/referencia/`).
2. Arraste o arquivo `calibracao-203.zpl` para a página.
3. Clique em **Imprimir**. Na janela de impressão, confira os itens do passo 1.4 (escala 100%, margens 0, sem cabeçalho).
4. Imprima **uma** etiqueta.
5. Escreva atrás dela, de caneta: **"ANTIGO"**.

## Passo 3 — Imprimir pelo PDF NOVO

1. Abra o site novo, arraste o mesmo `calibracao-203.zpl` e clique em **Baixar PDF** (ou o botão equivalente).
2. Abra o PDF baixado (no navegador ou no leitor de PDF).
3. Mande imprimir. Na janela de impressão, confira de novo: **margens 0**, papel **100 × 150 mm** e **escala 100%**:
   - se você abriu o PDF no **Chrome** ou no **Edge**, em "Mais configurações", escolha a escala **"Personalizado"** e digite **100** (prefira isso a "Padrão", que nem sempre garante 100%);
   - se abriu num **leitor de PDF**, escolha **"Tamanho real"**;
   - **não** use "Ajustar à área de impressão", "Ajustar à página", "Ajustar" nem "Reduzir páginas grandes".
4. Imprima **uma** etiqueta.
5. Escreva atrás dela: **"NOVO"**.

---

## Passo 4 — O que observar (nas duas etiquetas)

Coloque as duas etiquetas lado a lado, num lugar bem iluminado. Olhe cada item abaixo e marque na tabela.

### A. Moldura
Uma linha fina contorna a etiqueta toda.
- Aparecem os **4 lados**? Algum lado está cortado ou faltando?
- A moldura fica **encostada na borda** da etiqueta, então é normal ela sair um pouquinho torta ou mais perto de um lado: **até cerca de 1 mm** de diferença de posição é normal (o papel nunca para exatamente no mesmo lugar). Anote como "ruim" só se faltar um lado inteiro ou se a diferença passar de 1 mm.

### B. Linhas horizontais (canto de cima, à esquerda)
São 3 grupos de **5 linhas** deitadas: o 1º grupo com linhas de **1 ponto** (bem finas), o 2º com **2 pontos** e o 3º com **3 pontos**.
- Em cada grupo, você consegue contar **5 linhas separadas**?
- Alguma linha **sumiu** (só dá para contar 4 ou menos)?
- Alguma linha **grudou** na vizinha (virou uma faixa mais grossa)?
- Todas as linhas do mesmo grupo têm **a mesma grossura**?

### C. Linhas verticais (canto de cima, à direita)
Mesma coisa, mas em pé: 3 grupos de 5 linhas (1, 2 e 3 pontos).
- Conte 5 em cada grupo. Alguma sumiu? Alguma grudou? Mesma grossura?

### D. Xadrez (dois quadrados no meio)
O da esquerda é um xadrez de casinhas de **1 ponto**; o da direita, de **2 pontos**.
- O de 1 ponto deve parecer um **cinza liso e uniforme**. Se aparecerem **listras, faixas, ondas ou manchas** (padrão "moiré"), anote "listras".
- O de 2 pontos deve parecer um cinza um pouco mais "granulado", também uniforme. Com lupa, dá para ver as casinhas.

### E. Texto pequeno
Logo abaixo do xadrez há a frase **"KAIRON 0123456789 CEP 00000-000"** em letra **minúscula (1×)** e, embaixo, a mesma frase em tamanho **2×**.
- No texto 1× (o menor): dá para **ler todas as letras e números**? Algum número parece outro (ex.: 8 parece 0, 5 parece 6, 1 some)?
- Anote quais caracteres ficaram ruins.

### F. Código de barras (Code 128)
Na parte de baixo, um código de barras com o texto **KAIRON123** escrito embaixo dele.
- Abra o leitor de código de barras do celular e aponte para o código.
- Ele lê **"KAIRON123"**? Leu na **primeira** tentativa, depois de **várias**, ou **não leu**?
- Tente também com o leitor da loja, se tiver.

### G. Tamanho e posição
- Com uma régua: a moldura mede **100 mm de largura** e **150 mm de altura**? Anote a medida.
- A etiqueta saiu **centralizada** no papel, ou deslocada para algum lado?
- Saiu em **uma** etiqueta só, ou "vazou" para a próxima / gastou uma em branco?

---

## Passo 5 — Tabela para anotar

Marque **OK**, **ruim** (e escreva o que viu) ou **não deu para ver**.

Impressora (marca e modelo): ______________________   Data: ___/___/______
Densidade: ______   Velocidade: ______   Escala usada: ______   Margens: ______

| # | Item | ANTIGO | NOVO |
|---|---|---|---|
| A | Moldura: os 4 lados aparecem | | |
| B1 | Horizontais de 1 ponto: 5 linhas separadas | | |
| B2 | Horizontais de 2 pontos: 5 linhas separadas | | |
| B3 | Horizontais de 3 pontos: 5 linhas separadas | | |
| B4 | Mesma grossura dentro de cada grupo | | |
| C1 | Verticais de 1 ponto: 5 linhas separadas | | |
| C2 | Verticais de 2 pontos: 5 linhas separadas | | |
| C3 | Verticais de 3 pontos: 5 linhas separadas | | |
| C4 | Mesma grossura dentro de cada grupo | | |
| D1 | Xadrez 1 ponto: cinza liso, sem listras | | |
| D2 | Xadrez 2 pontos: uniforme | | |
| E1 | Texto 1×: todas as letras/números legíveis (quais falharam?) | | |
| E2 | Texto 2×: legível | | |
| F1 | Celular lê "KAIRON123" (1ª tentativa / várias / não lê) | | |
| F2 | Leitor da loja lê (se tiver) | | |
| G1 | Largura da moldura (mm) | | |
| G2 | Altura da moldura (mm) | | |
| G3 | Centralizada, numa etiqueta só | | |

**Resumo em uma frase** (ex.: "no antigo as linhas de 1 ponto somem e o xadrez fica listrado; no novo está tudo certo"):

________________________________________________________________

Tire uma **foto bem de perto** das duas etiquetas lado a lado (com boa luz) e mande junto com a tabela.

---

## Passo 6 — Se algo saiu ruim no NOVO

Antes de concluir que o problema é do site, tente nesta ordem e anote o resultado de cada tentativa:

1. Confira de novo a janela de impressão: **escala 100% / tamanho real** e **margens 0**. Essa é a causa mais comum.
2. Imprima o PDF por **outro programa** (ex.: se usou o navegador, tente o leitor de PDF, ou o contrário).
3. Se as linhas finas sumiram, suba a **densidade** **aos poucos**, **um nível por vez**, imprimindo de novo a cada mudança. **Não chegue ao máximo**: densidade muito alta desgasta a cabeça de impressão. Se as linhas grudaram, desça um nível. Anote cada valor que testou.
4. Diminua a **velocidade** um nível.

---

## Passo 7 — A etiqueta real

Só depois que a calibração do **NOVO** estiver boa:

1. Pegue um arquivo `.txt` de etiqueta da Shopee de verdade. **Não coloque esse arquivo na pasta do projeto**, a não ser dentro de `amostras-privadas/` (essa pasta nunca vai para a internet).
2. Abra no site novo, baixe o PDF e imprima com **as mesmas configurações** da calibração.
3. Confira:
   - O **código de barras grande** lê no celular e no leitor da loja?
   - O **QR code** (se houver) lê no celular?
   - O **texto pequeno** (endereço, número do pedido) dá para ler sem esforço?
   - As **bordas laterais**: olhe com atenção as duas beiradas (esquerda e direita). **Sumiu alguma letra, número ou pedaço de texto** encostado na borda? Algum código de barras ficou cortado? (A imagem da Shopee é um pouquinho mais larga que 100 mm, por isso o site corta menos de 1 mm de cada lado. Se nessa faixa havia texto, anote o que sumiu.)
4. Se puder, imprima a mesma etiqueta real também pelo site antigo e compare como na tabela acima.
5. **Não fotografe** a etiqueta real mostrando nome, endereço ou telefone do cliente. Se precisar mandar foto, cubra esses dados com um papel antes.

| Item da etiqueta real | ANTIGO | NOVO |
|---|---|---|
| Código de barras grande lê | | |
| QR code lê | | |
| Texto pequeno legível | | |
| Nenhum texto ou código sumiu nas beiradas | | |
| Saiu numa etiqueta só, no tamanho certo | | |

Pronto! Mande a tabela preenchida (e as fotos da calibração) para o gerente do projeto.
