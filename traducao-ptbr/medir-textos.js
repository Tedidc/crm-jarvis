const fs = require('fs');
const path = require('path');

const RAIZ = 'apps/app';
const IGNORAR = /node_modules|\.next|test|\.spec\./;

function arquivos(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (IGNORAR.test(p)) continue;
    if (e.isDirectory()) arquivos(p, out);
    else if (p.endsWith('.tsx') || p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const ATRIBUTOS = /(?:placeholder|title|label|aria-label|description|emptyMessage|tooltip)=\{?"([^"]{2,})"/g;
const JSXTEXTO = />\s*([A-Z][A-Za-z0-9 ,.'’\-—:/()&?!]{3,80})\s*</g;
const TOASTS = /toast\.(?:success|error|info|warning|message)\(\s*"([^"]{3,})"/g;

const achados = new Map();
const porArquivo = [];

for (const f of arquivos(RAIZ)) {
  const s = fs.readFileSync(f, 'utf8');
  let n = 0;
  for (const re of [ATRIBUTOS, JSXTEXTO, TOASTS]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      const t = m[1].trim();
      if (!/[a-z]/.test(t)) continue;
      if (/^[a-z-]+$/.test(t)) continue;
      achados.set(t, (achados.get(t) ?? 0) + 1);
      n++;
    }
  }
  if (n) porArquivo.push([f, n]);
}

porArquivo.sort((a, b) => b[1] - a[1]);

console.log(`arquivos com texto visivel: ${porArquivo.length}`);
console.log(`frases distintas: ${achados.size}`);
console.log('');
console.log('OS 15 ARQUIVOS COM MAIS TEXTO');
for (const [f, n] of porArquivo.slice(0, 15)) console.log(`  ${String(n).padStart(3)}  ${f}`);
console.log('');
console.log('AMOSTRA DE FRASES');
for (const t of [...achados.keys()].slice(0, 25)) console.log(`  ${t}`);
