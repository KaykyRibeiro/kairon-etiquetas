// Validador e leitor mínimo de PDF, só para os testes (puro; usa apenas node:zlib).
//
// lerPdf(bytes) confere a estrutura e LANÇA um Error com mensagem clara se algo estiver
// errado. Confere:
//   - cabeçalho "%PDF-x.y" e "%%EOF" no fim (só espaço em branco depois);
//   - "startxref N" aponta exatamente para a palavra "xref";
//   - cada entrada da xref tem 20 bytes e cada offset em uso aponta para "n g obj";
//   - trailer com /Size (= nº de entradas) e /Root (catálogo /Type /Catalog);
//   - árvore de páginas (/Pages -> /Kids), herdando /MediaBox e /Resources.
// Devolve as páginas (MediaBox, operadores do conteúdo, imagens desenhadas com a
// matriz cm em vigor no "Do") e as imagens (dicionário + bytes inflados).

import { inflateSync } from "node:zlib";

export class Nome {
  constructor(nome) { this.nome = nome; }
  toString() { return "/" + this.nome; }
}
export class Ref {
  constructor(num, ger) { this.num = num; this.ger = ger; }
  toString() { return `${this.num} ${this.ger} R`; }
}
class Operador {
  constructor(op) { this.op = op; }
}

const BRANCO = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([..."()<>[]{}/%"].map(c => c.charCodeAt(0)));
const ehBranco = c => BRANCO.has(c);
const ehRegular = c => !BRANCO.has(c) && !DELIM.has(c);

// ---------------------------------------------------------------- analisador léxico
// Trabalha sobre os bytes; `s` é a mesma coisa em latin1 (1 char = 1 byte).
class Leitor {
  constructor(bytes, pos = 0) {
    this.b = bytes;
    this.s = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
    this.pos = pos;
  }
  pularBranco() {
    const b = this.b;
    for (;;) {
      while (this.pos < b.length && ehBranco(b[this.pos])) this.pos++;
      if (b[this.pos] === 0x25 /* % */) {
        while (this.pos < b.length && b[this.pos] !== 0x0a && b[this.pos] !== 0x0d) this.pos++;
        continue;
      }
      return;
    }
  }
  palavra() {
    const ini = this.pos;
    while (this.pos < this.b.length && ehRegular(this.b[this.pos])) this.pos++;
    return this.s.slice(ini, this.pos);
  }
  // Lê um valor. Em conteúdo de página (permitirOperador), palavras soltas viram Operador.
  valor(permitirOperador = false) {
    this.pularBranco();
    const s = this.s, c = s[this.pos];
    if (this.pos >= s.length) throw new Error("PDF terminou no meio de um valor");
    if (c === "<" && s[this.pos + 1] === "<") {
      this.pos += 2;
      const d = {};
      for (;;) {
        this.pularBranco();
        if (s.startsWith(">>", this.pos)) { this.pos += 2; return d; }
        const k = this.valor();
        if (!(k instanceof Nome)) throw new Error("Chave de dicionário não é nome na posição " + this.pos);
        d[k.nome] = this.valor();
      }
    }
    if (c === "[") {
      this.pos++;
      const a = [];
      for (;;) {
        this.pularBranco();
        if (s[this.pos] === "]") { this.pos++; return a; }
        a.push(this.valor(permitirOperador));
      }
    }
    if (c === "/") {
      this.pos++;
      return new Nome(this.palavra().replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === "(") {
      let nivel = 0, out = "";
      this.pos++;
      for (;;) {
        const ch = s[this.pos++];
        if (ch === undefined) throw new Error("String literal sem fim");
        if (ch === "\\") { out += s[this.pos++]; continue; }
        if (ch === "(") nivel++;
        if (ch === ")") { if (nivel === 0) return { texto: out }; nivel--; }
        out += ch;
      }
    }
    if (c === "<") {
      const fim = s.indexOf(">", this.pos);
      const hex = s.slice(this.pos + 1, fim).replace(/\s/g, "");
      this.pos = fim + 1;
      return { hex };
    }
    const w = this.palavra();
    if (w === "") throw new Error(`Caractere inesperado "${c}" na posição ${this.pos}`);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      const n = Number(w);
      // "n g R" = referência indireta
      if (/^\d+$/.test(w)) {
        const m = /^\s+(\d+)\s+R(?![^\s\/\[\]<>()%])/.exec(s.slice(this.pos, this.pos + 24));
        if (m) { this.pos += m[0].length; return new Ref(n, Number(m[1])); }
      }
      return n;
    }
    if (w === "true") return true;
    if (w === "false") return false;
    if (w === "null") return null;
    if (permitirOperador) return new Operador(w);
    throw new Error(`Palavra inesperada "${w}" na posição ${this.pos}`);
  }
}

// ---------------------------------------------------------------- utilitários

const nomeDe = v => (v instanceof Nome ? v.nome : undefined);
const multiplicar = (a, b) => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];

function aplicarFiltros(dados, filtro) {
  const filtros = filtro == null ? [] : Array.isArray(filtro) ? filtro : [filtro];
  let out = dados;
  for (const f of filtros) {
    const n = nomeDe(f);
    if (n !== "FlateDecode") throw new Error("Filtro não suportado pelo leitor de teste: " + f);
    if (out.length < 2 || (out[0] & 0x0f) !== 8 || ((out[0] << 8) | out[1]) % 31 !== 0)
      throw new Error("FlateDecode sem cabeçalho zlib válido");
    out = new Uint8Array(inflateSync(out)); // lança se o zlib estiver corrompido (inclui Adler-32)
  }
  return out;
}

// ---------------------------------------------------------------- leitura principal

export function lerPdf(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error("lerPdf espera Uint8Array, recebeu " + Object.prototype.toString.call(bytes));
  const L = new Leitor(bytes);
  const s = L.s;

  // Cabeçalho e fim
  const cab = /^%PDF-(\d\.\d)/.exec(s);
  if (!cab) throw new Error('PDF não começa com "%PDF-x.y"');
  const versao = cab[1];
  if (!/%%EOF\s*$/.test(s)) throw new Error('PDF não termina com "%%EOF"');

  // startxref
  const iSx = s.lastIndexOf("startxref");
  if (iSx < 0) throw new Error('Sem "startxref"');
  const mSx = /^startxref\s+(\d+)\s+%%EOF\s*$/.exec(s.slice(iSx));
  if (!mSx) throw new Error('"startxref" não é seguido de número e "%%EOF"');
  const posXref = Number(mSx[1]);
  if (!s.startsWith("xref", posXref)) throw new Error(`startxref (${posXref}) não aponta para "xref"`);

  // Tabela xref
  let p = posXref + 4;
  const pularEol = () => { while (s[p] === "\r" || s[p] === "\n" || s[p] === " ") p++; };
  pularEol();
  const offsets = new Map(); // num -> { offset, ger }
  let totalEntradas = 0;
  while (!s.startsWith("trailer", p)) {
    const m = /^(\d+) (\d+)[ ]?(\r\n|\n|\r)/.exec(s.slice(p, p + 40));
    if (!m) throw new Error("Subseção da xref malformada na posição " + p);
    const inicio = Number(m[1]), qtd = Number(m[2]);
    p += m[0].length;
    for (let k = 0; k < qtd; k++) {
      const ent = s.slice(p, p + 20);
      const e = /^(\d{10}) (\d{5}) ([nf])( \r| \n|\r\n)$/.exec(ent);
      if (!e) throw new Error(`Entrada ${inicio + k} da xref não tem 20 bytes no formato certo: ${JSON.stringify(ent)}`);
      if (e[3] === "n") offsets.set(inicio + k, { offset: Number(e[1]), ger: Number(e[2]) });
      else if (inicio + k === 0 && (e[1] !== "0000000000" || e[2] !== "65535"))
        throw new Error("Entrada 0 da xref deveria ser 0000000000 65535 f");
      totalEntradas = Math.max(totalEntradas, inicio + k + 1);
      p += 20;
    }
    pularEol();
  }
  if (offsets.size === 0) throw new Error("xref sem objetos em uso");

  // Trailer
  L.pos = p + "trailer".length;
  const trailer = L.valor();
  if (typeof trailer !== "object" || trailer === null || Array.isArray(trailer)) throw new Error("trailer não é dicionário");
  if (trailer.Size !== totalEntradas) throw new Error(`/Size do trailer (${trailer.Size}) diferente do nº de entradas da xref (${totalEntradas})`);
  if (!(trailer.Root instanceof Ref)) throw new Error("trailer sem /Root");

  // Objetos (cada offset tem que apontar para "num ger obj")
  const objetos = new Map();
  const lerObjeto = num => {
    if (objetos.has(num)) return objetos.get(num);
    const ent = offsets.get(num);
    if (!ent) throw new Error(`Objeto ${num} referenciado mas ausente da xref`);
    const cabObj = `${num} ${ent.ger} obj`;
    if (!s.startsWith(cabObj, ent.offset) || !(ehBranco(bytes[ent.offset + cabObj.length]) || DELIM.has(bytes[ent.offset + cabObj.length])))
      throw new Error(`Offset da xref do objeto ${num} (${ent.offset}) não aponta para "${cabObj}": encontrado ${JSON.stringify(s.slice(ent.offset, ent.offset + 16))}`);
    const R = new Leitor(bytes, ent.offset + cabObj.length);
    const valor = R.valor();
    R.pularBranco();
    const obj = { num, valor, stream: null };
    objetos.set(num, obj); // antes de resolver /Length (pode ser indireto)
    if (s.startsWith("stream", R.pos)) {
      let q = R.pos + 6;
      if (s[q] === "\r" && s[q + 1] === "\n") q += 2;
      else if (s[q] === "\n") q += 1;
      else throw new Error(`Objeto ${num}: "stream" não é seguido de fim de linha`);
      let comp = valor.Length;
      if (comp instanceof Ref) comp = lerObjeto(comp.num).valor;
      if (!Number.isInteger(comp) || comp < 0) throw new Error(`Objeto ${num}: /Length inválido`);
      obj.stream = bytes.subarray(q, q + comp);
      R.pos = q + comp;
      R.pularBranco();
      if (!s.startsWith("endstream", R.pos)) throw new Error(`Objeto ${num}: /Length (${comp}) não termina em "endstream"`);
      R.pos += 9;
      R.pularBranco();
    }
    if (!s.startsWith("endobj", R.pos)) throw new Error(`Objeto ${num}: sem "endobj"`);
    return obj;
  };
  for (const num of offsets.keys()) lerObjeto(num);
  const resolver = v => (v instanceof Ref ? lerObjeto(v.num).valor : v);

  // Catálogo e páginas
  const catalogo = resolver(trailer.Root);
  if (nomeDe(catalogo?.Type) !== "Catalog") throw new Error("/Root não é /Type /Catalog");
  const paginas = [];
  const visitar = (ref, herdado, profundidade = 0) => {
    if (profundidade > 32) throw new Error("Árvore de páginas profunda demais (ciclo?)");
    const no = resolver(ref);
    const tipo = nomeDe(no?.Type);
    const h = {
      MediaBox: no.MediaBox ?? herdado.MediaBox,
      Resources: no.Resources ?? herdado.Resources,
    };
    if (tipo === "Pages") {
      const kids = resolver(no.Kids);
      if (!Array.isArray(kids)) throw new Error("/Pages sem /Kids");
      if (no.Count !== undefined && resolver(no.Count) < 0) throw new Error("/Count negativo");
      for (const k of kids) visitar(k, h, profundidade + 1);
      return;
    }
    if (tipo !== "Page") throw new Error("Nó da árvore de páginas com /Type inesperado: " + no?.Type);
    paginas.push(lerPagina(ref instanceof Ref ? ref.num : null, no, h));
  };

  const lerPagina = (num, no, h) => {
    const mediaBox = resolver(h.MediaBox)?.map(resolver);
    if (!Array.isArray(mediaBox) || mediaBox.length !== 4) throw new Error(`Página ${num} sem /MediaBox válido`);
    const recursos = resolver(h.Resources) ?? {};
    const xobjs = resolver(recursos.XObject) ?? {};
    let conteudos = no.Contents === undefined ? [] : resolver(no.Contents);
    if (!Array.isArray(conteudos)) conteudos = [no.Contents];
    const partes = conteudos.map(c => {
      const o = c instanceof Ref ? lerObjeto(c.num) : null;
      if (!o?.stream) throw new Error(`Página ${num}: /Contents não é stream`);
      return aplicarFiltros(o.stream, resolver(o.valor.Filter));
    });
    const total = partes.reduce((a, b) => a + b.length, 0);
    const conteudo = new Uint8Array(total + partes.length);
    let off = 0;
    for (const pt of partes) { conteudo.set(pt, off); off += pt.length; conteudo[off++] = 0x0a; }

    // Interpreta só o necessário: q/Q/cm/Do/g
    const C = new Leitor(conteudo);
    const operadores = [], desenhos = [];
    let pilha = [], ctm = [1, 0, 0, 1, 0, 0], cinza = null;
    const pilhaEstado = [];
    for (;;) {
      C.pularBranco();
      if (C.pos >= conteudo.length) break;
      const v = C.valor(true);
      if (!(v instanceof Operador)) { pilha.push(v); continue; }
      operadores.push({ op: v.op, args: pilha });
      if (v.op === "q") pilhaEstado.push({ ctm, cinza });
      else if (v.op === "Q") {
        const e = pilhaEstado.pop();
        if (!e) throw new Error(`Página ${num}: "Q" sem "q" correspondente`);
        ({ ctm, cinza } = e);
      } else if (v.op === "cm") {
        if (pilha.length !== 6 || pilha.some(x => typeof x !== "number")) throw new Error(`Página ${num}: "cm" com operandos inválidos`);
        ctm = multiplicar(pilha, ctm);
      } else if (v.op === "g") cinza = pilha[0];
      else if (v.op === "Do") {
        const nome = nomeDe(pilha[0]);
        const ref = xobjs[nome];
        if (!(ref instanceof Ref)) throw new Error(`Página ${num}: "Do /${nome}" sem XObject nos recursos`);
        desenhos.push({ nome, imagem: ref.num, cm: ctm.slice(), cinza });
      }
      pilha = [];
    }
    if (pilhaEstado.length) throw new Error(`Página ${num}: "q" sem "Q"`);
    return {
      num, mediaBox, largura: mediaBox[2] - mediaBox[0], altura: mediaBox[3] - mediaBox[1],
      operadores, desenhos, conteudo: Buffer.from(conteudo).toString("latin1"),
    };
  };

  visitar(catalogo.Pages, {});
  const raizPaginas = resolver(catalogo.Pages);
  if (raizPaginas.Count !== undefined && resolver(raizPaginas.Count) !== paginas.length)
    throw new Error(`/Count (${resolver(raizPaginas.Count)}) diferente do nº de páginas (${paginas.length})`);

  // Imagens
  const imagens = new Map();
  for (const [num, o] of objetos) {
    const d = o.valor;
    if (!d || typeof d !== "object" || nomeDe(d.Subtype) !== "Image") continue;
    if (!o.stream) throw new Error(`Imagem ${num} sem stream`);
    const filtro = resolver(d.Filter);
    imagens.set(num, {
      num,
      Width: resolver(d.Width), Height: resolver(d.Height),
      BitsPerComponent: resolver(d.BitsPerComponent),
      ImageMask: resolver(d.ImageMask),
      Decode: resolver(d.Decode)?.map(resolver),
      Interpolate: resolver(d.Interpolate),
      Filter: filtro == null ? [] : (Array.isArray(filtro) ? filtro : [filtro]).map(nomeDe),
      ColorSpace: d.ColorSpace instanceof Nome ? d.ColorSpace.nome : d.ColorSpace,
      bytes: aplicarFiltros(o.stream, filtro),
      comprimidos: o.stream.length,
    });
  }
  for (const pg of paginas)
    for (const d of pg.desenhos)
      if (!imagens.has(d.imagem)) throw new Error(`Página ${pg.num} desenha /${d.nome}, que não é imagem`);

  return { versao, trailer, catalogo, objetos, paginas, imagens, texto: s };
}
