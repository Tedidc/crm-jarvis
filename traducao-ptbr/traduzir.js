const fs = require('fs');
const path = require('path');

const ALVOS = process.argv.slice(3);
const MODO = process.argv[2];
const DIC = 'dicionario.json';

const IGNORAR = /node_modules|\.next|test|\.spec\./;

function arquivos(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const st = fs.statSync(dir);
  if (st.isFile()) { out.push(dir); return out; }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (IGNORAR.test(p)) continue;
    if (e.isDirectory()) arquivos(p, out);
    else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

const REGRAS = [
  { re: /((?:placeholder|title|label|aria-label|description|emptyMessage|tooltip|alt)=")([^"]{2,})(")/g, g: 2 },
  { re: /(>\s*)([A-Z][A-Za-z0-9 ,.'’\-—:/()&?!]{3,90}?)(\s*<)/g, g: 2 },
  { re: /(toast\.(?:success|error|info|warning|message)\(\s*")([^"]{3,})(")/g, g: 2 },
];

function util(t) {
  if (!/[a-z]/.test(t)) return false;
  if (/^[a-z-]+$/.test(t)) return false;
  if (/^\d/.test(t)) return false;
  return true;
}

if (MODO === 'extrair') {
  const set = new Set();
  for (const f of ALVOS.flatMap((a) => arquivos(a))) {
    const s = fs.readFileSync(f, 'utf8');
    for (const { re, g } of REGRAS) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(s))) {
        const t = m[g].trim();
        if (util(t)) set.add(t);
      }
    }
  }
  const lista = [...set].sort();
  console.log(JSON.stringify(Object.fromEntries(lista.map((t) => [t, ''])), null, 1));
  process.exit(0);
}

if (MODO === 'aplicar') {
  const dic = JSON.parse(fs.readFileSync(DIC, 'utf8'));
  let trocas = 0;
  const tocados = [];
  for (const f of ALVOS.flatMap((a) => arquivos(a))) {
    const antes = fs.readFileSync(f, 'utf8');
    let s = antes;
    for (const { re, g } of REGRAS) {
      s = s.replace(re, (todo, ...cap) => {
        const bruto = cap[g - 1];
        const t = bruto.trim();
        const pt = dic[t];
        if (!pt) return todo;
        trocas++;
        const partes = [...cap.slice(0, cap.length - 2)];
        partes[g - 1] = bruto.replace(t, pt);
        return partes.join('');
      });
    }
    if (s !== antes) { fs.writeFileSync(f, s); tocados.push(f); }
  }
  console.log(`${trocas} trocas em ${tocados.length} arquivos`);
  process.exit(0);
}

console.log('uso: node traduzir.js extrair|aplicar <caminhos...>');
