// Gera as fixtures sintéticas em testes/fixtures/ (ou na pasta passada como argumento).
// Uso: node testes/gerar-fixtures.js [pasta]
// Tudo é inventado: nenhum dado de cliente. Rodar duas vezes gera bytes idênticos.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { criarBitmap, retangulo, colar, paraPBM } from "./apoio/bitmap.js";
import { etiquetaGF, etiquetaDGXG, campoDados, crcHex } from "./apoio/codificar.js";
import { etiquetaCalibracao, desenharTexto } from "./apoio/calibracao.js";

// Bitmap pequeno (336 x 80: moldura de 320 x 80 + 16 colunas vazias à direita, para as linhas
// terminarem em zero e usarem ",") usado nos casos simples. É assimétrico (texto) para
// mostrar se a imagem saiu girada ou espelhada, e tem linhas que exercitam todas
// as formas de compressão hex: linhas vazias (","), linhas cheias ("!"),
// linhas repetidas (":"), sequências curtas (G..Y) e longas (g, h...).
export function bitmapAmostra() {
  const bm = criarBitmap(336, 80);
  retangulo(bm, 0, 0, 320, 1);            // moldura
  retangulo(bm, 0, 79, 320, 1);
  retangulo(bm, 0, 0, 1, 80);
  retangulo(bm, 319, 0, 1, 80);
  desenharTexto(bm, "KAIRON 2026", 6, 4, 2); // linhas 4..17
  retangulo(bm, 0, 20, 336, 2);            // duas linhas inteiras pretas (largura toda: "!" e ":")
  for (let j = 0; j < 40; j++)              // xadrez de 2 pontos
    for (let i = 0; i < 40; i++)
      if (((i >> 1) + (j >> 1)) % 2 === 0) bm.px[(26 + j) * bm.largura + 6 + i] = 1;
  let x = 60;                               // verticais de 1, 2 e 3 pontos
  for (const t of [1, 2, 3]) for (let k = 0; k < 3; k++) { retangulo(bm, x, 26, t, 40); x += 2 * t; }
  retangulo(bm, 120, 30, 190, 20);         // bloco largo (sequências longas)
  return bm;
}

export const AMOSTRA = { x: 50, y: 50 };

const LEIA_ME = `# Fixtures sintéticas de ZPL

Todas as fixtures desta pasta são **inventadas** e geradas por \`node testes/gerar-fixtures.js\`.
Nenhuma contém dado real (nome, endereço, CPF, telefone). Etiquetas reais ficam só em \`amostras-privadas/\`.
Rodar o gerador duas vezes produz bytes idênticos (há teste para isso). Quebra de linha: LF.

"Amostra" = bitmap 336 x 80 pontos (moldura de 320 x 80 e 16 colunas vazias à direita) (\`amostra.pbm\`): moldura, texto "KAIRON 2026" 2x, duas linhas
inteiras pretas, xadrez de 2 pontos, verticais de 1/2/3 pontos e um bloco largo.

| Arquivo | O que é / o que se espera |
|---|---|
| \`amostra.pbm\` | Bitmap esperado da amostra (P1, abre no GIMP/IrfanView). |
| \`calibracao-203.zpl\` | Calibração 800 x 1200 (203 dpi) em \`^GFA\` Z64 em \`^FO0,0\`, com \`^PW800^LL1200\`. |
| \`calibracao-203.pbm\` | Bitmap esperado da calibração 203 dpi. |
| \`calibracao-203-832x1210.zpl\` | Calibração 203 dpi um pouco maior que 100 x 150 mm (832 x 1210, moldura encostando nas bordas), em \`^GFA\` Z64. Passa da folga de 16 pontos do motor antigo e aciona a redução (escala 800/832). Só diagnóstico. |
| \`calibracao-300.zpl\` | Calibração 1181 x 1772 (300 dpi) em \`^GFA\` Z64, com \`^PW1181^LL1772\`. |
| \`calibracao-300.pbm\` | Bitmap esperado da calibração 300 dpi. |
| \`hex-comprimido.zpl\` | Amostra em \`^GFA\` hex comprimido (G–Y, g–z, \`,\`, \`!\`, \`:\`) em \`^FO50,50\`. |
| \`hex-puro.zpl\` | Mesma amostra em hex sem compressão. |
| \`b64.zpl\` | Mesma amostra em \`:B64:\` com CRC-16 correto. |
| \`z64.zpl\` | Mesma amostra em \`:Z64:\` (zlib) com CRC-16 correto. |
| \`dg-xg.zpl\` | Amostra guardada com \`~DGR:AMOSTRA.GRF\` (hex comprimido) e chamada com \`^XG\` em \`^FO50,50\`. |
| \`pq-3-copias.zpl\` | Amostra com \`^PQ3\`: deve sair 3 etiquetas iguais. |
| \`lh-fo.zpl\` | \`^LH30,40\` + \`^FO20,10\`: a amostra deve ficar em (50, 50). |
| \`ft.zpl\` | \`^FT50,130\`: no ZPL o \`^FT\` marca o canto inferior esquerdo; o topo da amostra deve ficar em (50, 50). O motor antigo ignora \`^FT\` (põe em 0,0). |
| \`po-invertida.zpl\` | \`^POI\`: a impressora gira a etiqueta 180°. O motor antigo ignora. |
| \`ls-lt.zpl\` | \`^LS20\` (desloca 20 pontos para a esquerda) e \`^LT15\` (desloca 15 para baixo; pelo manual Zebra, valor positivo afasta do topo). O motor antigo ignora. |
| \`pw-ll-300dpi.zpl\` | \`^PW1181^LL1772\` (etiqueta de 300 dpi) com a amostra em \`^FO840,1660\`, fora da área 800 x 1200. |
| \`fw-rotacao.zpl\` | \`^FWR\` antes do \`^GFA\`. Pelo manual da Zebra, \`^FW\` vale para texto/código de barras, não para \`^GF\`: a amostra deve sair sem giro em (50, 50). |
| \`vazio.zpl\` | Arquivo vazio (0 bytes): deve dar mensagem "nenhuma etiqueta". |
| \`corrompido-z64.zpl\` | \`:Z64:\` com o base64 cortado pela metade: deve dar erro claro, não etiqueta pela metade. |
| \`corrompido-hex.zpl\` | Hex comprimido com só metade das linhas da imagem declarada: erro "imagem incompleta". |
| \`corrompido-crc.zpl\` | \`:Z64:\` com dados certos e CRC errado (o motor antigo não confere CRC e aceita). |
| \`corrompido-tamanho.zpl\` | \`^GFA\` com total de bytes que não é múltiplo dos bytes por linha: erro de tamanho. |
| \`corrompido-b64.zpl\` | \`:B64:\` com caractere inválido (\`*\`) no meio do base64: erro claro. |
| \`texto-fd.zpl\` | Etiqueta desenhada por comandos (\`^A0\`, \`^FD\`, \`^BC\`): deve ser recusada com mensagem clara. |
| \`formato-shopee.zpl\` | Mesma estrutura do arquivo da Shopee: \`~DGR:DEMO.GRF,124236,102,:Z64:…\` (imagem 816 x 1218, 203 dpi), \`^XA^MMT,Y^PON^MNY^FO0,0^XGR:DEMO.GRF,1,1^FS^PQ1,0,0,N^XZ\`, depois \`^XA^IDR:DEMO.GRF^FS^XZ\`; o bloco inteiro 2 vezes (2 etiquetas). Dentro: calibração 203 dpi redimensionada para 812 x 1104, colada em (0, 36), então a tinta fica em x 0–811, y 36–1139, encostando nas bordas laterais (mostra o corte de 6 pontos de cada lado do motor antigo). |
| \`formato-shopee.pbm\` | Bitmap esperado da imagem 816 x 1218 do \`formato-shopee.zpl\`. |
`;

export function bitmapShopee() {
  const { bitmap: cal } = etiquetaCalibracao(203, { largura: 812, altura: 1104 });
  const bm = criarBitmap(816, 1218);
  colar(bm, cal, 0, 36);
  return bm;
}

export function gerarFixtures(pasta) {
  mkdirSync(pasta, { recursive: true });
  const arquivos = {};
  const grava = (nome, conteudo) => { arquivos[nome] = conteudo; };

  const amostra = bitmapAmostra();
  const pos = { x: AMOSTRA.x, y: AMOSTRA.y };
  grava("amostra.pbm", paraPBM(amostra, "amostra sintetica 336x80 (Kairon Etiquetas)"));

  for (const dpi of [203, 300]) {
    const { bitmap } = etiquetaCalibracao(dpi);
    grava(`calibracao-${dpi}.zpl`, etiquetaGF(bitmap, { formato: "z64", x: 0, y: 0, pw: bitmap.largura, ll: bitmap.altura }));
    grava(`calibracao-${dpi}.pbm`, paraPBM(bitmap, `calibracao ${dpi} dpi ${bitmap.largura}x${bitmap.altura} (Kairon Etiquetas)`));
  }

  {
    // Levemente maior que 800 x 1200: a largura passa da folga de 16 pontos e o motor antigo reduz.
    const { bitmap } = etiquetaCalibracao(203, { largura: 832, altura: 1210 });
    grava("calibracao-203-832x1210.zpl", etiquetaGF(bitmap, { formato: "z64", x: 0, y: 0, pw: bitmap.largura, ll: bitmap.altura }));
  }

  grava("hex-comprimido.zpl", etiquetaGF(amostra, { formato: "hexComprimido", ...pos }));
  grava("hex-puro.zpl", etiquetaGF(amostra, { formato: "hexPuro", ...pos }));
  grava("b64.zpl", etiquetaGF(amostra, { formato: "b64", ...pos }));
  grava("z64.zpl", etiquetaGF(amostra, { formato: "z64", ...pos }));
  grava("dg-xg.zpl", etiquetaDGXG(amostra, { formato: "hexComprimido", ...pos }));
  grava("pq-3-copias.zpl", etiquetaGF(amostra, { formato: "hexComprimido", ...pos, pq: 3 }));
  grava("lh-fo.zpl", etiquetaGF(amostra, { formato: "hexComprimido", x: 20, y: 10, lh: [30, 40] }));
  grava("ft.zpl", etiquetaGF(amostra, { formato: "hexComprimido", comando: "FT", x: 50, y: 50 + amostra.altura }));
  grava("po-invertida.zpl", etiquetaGF(amostra, { formato: "hexComprimido", ...pos, po: "I" }));
  grava("ls-lt.zpl", etiquetaGF(amostra, { formato: "hexComprimido", ...pos, extras: ["^LS20", "^LT15"] }));
  grava("pw-ll-300dpi.zpl", etiquetaGF(amostra, { formato: "hexComprimido", x: 840, y: 1660, pw: 1181, ll: 1772 }));
  grava("fw-rotacao.zpl", etiquetaGF(amostra, { formato: "hexComprimido", ...pos, extras: ["^FWR"] }));
  grava("vazio.zpl", "");

  // Corrompidos
  {
    const { total, porLinha, dados } = campoDados(amostra, "z64");
    const [, , b, crc] = dados.split(":");
    const corte = Math.floor(b.length / 8) * 4; // metade, ainda múltiplo de 4 (base64 "bem formado", porém truncado)
    grava("corrompido-z64.zpl", `^XA\n^FO50,50^GFA,${total},${total},${porLinha},:Z64:${b.slice(0, corte)}:${crc}^FS\n^XZ\n`);
    const errado = (parseInt(crc, 16) ^ 0xffff).toString(16).toUpperCase().padStart(4, "0");
    grava("corrompido-crc.zpl", `^XA\n^FO50,50^GFA,${total},${total},${porLinha},:Z64:${b}:${errado}^FS\n^XZ\n`);
  }
  {
    const metade = criarBitmap(amostra.largura, amostra.altura / 2);
    metade.px.set(amostra.px.subarray(0, metade.px.length));
    const { porLinha, dados } = campoDados(metade, "hexComprimido");
    const total = porLinha * amostra.altura; // declara a imagem inteira, manda só metade
    grava("corrompido-hex.zpl", `^XA\n^FO50,50^GFA,${total},${total},${porLinha},${dados}^FS\n^XZ\n`);
  }
  {
    const { total, porLinha, dados } = campoDados(amostra, "hexComprimido");
    grava("corrompido-tamanho.zpl", `^XA\n^FO50,50^GFA,${total + 1},${total + 1},${porLinha},${dados}^FS\n^XZ\n`);
  }
  {
    const { total, porLinha, dados } = campoDados(amostra, "b64");
    const [, , b] = dados.split(":");
    const meio = Math.floor(b.length / 2);
    const ruim = b.slice(0, meio) + "*" + b.slice(meio + 1);
    grava("corrompido-b64.zpl", `^XA\n^FO50,50^GFA,${total},${total},${porLinha},:B64:${ruim}:${crcHex(ruim)}^FS\n^XZ\n`);
  }

  grava("texto-fd.zpl", [
    "^XA",
    "^PW800",
    "^LL1200",
    "^FO50,50^A0N,30,30^FDETIQUETA DE TESTE KAIRON^FS",
    "^FO50,100^A0N,20,20^FDRUA FICTICIA 123 - CIDADE EXEMPLO^FS",
    "^BY2,3,100",
    "^FO50,160^BCN,100,Y,N,N^FDKAIRON123^FS",
    "^XZ",
    "",
  ].join("\n"));

  {
    const bm = bitmapShopee();
    const { total, porLinha, dados } = campoDados(bm, "z64");
    const bloco = [
      `~DGR:DEMO.GRF,${total},${porLinha},${dados}`,
      "^XA", "^MMT,Y", "^PON", "^MNY", "^FO0,0", "^XGR:DEMO.GRF,1,1", "^FS", "^PQ1,0,0,N", "^XZ",
      "^XA", "^IDR:DEMO.GRF", "^FS", "^XZ",
    ].join("\n") + "\n";
    grava("formato-shopee.zpl", bloco + bloco);
    grava("formato-shopee.pbm", paraPBM(bm, "formato-shopee 816x1218, tinta x0-811 y36-1139 (Kairon Etiquetas)"));
  }

  grava("LEIA-ME.md", LEIA_ME);

  for (const [nome, conteudo] of Object.entries(arquivos)) writeFileSync(join(pasta, nome), conteudo, "utf8");
  return Object.keys(arquivos);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pasta = process.argv[2] || fileURLToPath(new URL("./fixtures/", import.meta.url));
  const nomes = gerarFixtures(pasta);
  console.log(`${nomes.length} arquivos gravados em ${pasta}`);
}
