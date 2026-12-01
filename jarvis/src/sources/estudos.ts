import vm from "node:vm";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { FonteErro, norm } from "../util.ts";

export const APP_ESTUDOS = process.env.ESTUDOS_URL || "";
const PASTA = process.env.ESTUDOS_DIR || "./dados-estudo";

const ARQUIVOS: [string, string][] = [
  ["dados_produtos.js", "PRODUTOS"],
  ["dados_objecoes.js", "OBJECOES"],
  ["dados_questoes.js", "QUESTOES"],
  ["dados_aulas.js", "AULAS"],
  ["dados_rx.js", "RXM"],
  ["dados_vendas.js", "VENDAS"],
];

type Doc = { fonte: string; titulo: string; texto: string; tn: string; xn: string };

let cache: { docs: Doc[]; chave: string } | null = null;

function limpar(h: unknown): string {
  return String(h ?? "")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function achatar(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return limpar(v);
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(achatar).filter(Boolean).join("; ");
  if (typeof v === "object") return Object.values(v as object).map(achatar).filter(Boolean).join(". ");
  return "";
}

function lerArquivo(arquivo: string, variavel: string): any[] {
  const f = join(PASTA, arquivo);
  if (!existsSync(f)) return [];
  const v = vm.runInNewContext(readFileSync(f, "utf8") + `\n;${variavel}`, Object.create(null), { timeout: 3000 });
  return Array.isArray(v) ? v : [];
}

function carregar(): Doc[] {
  if (!existsSync(PASTA)) {
    throw new FonteErro("Não achei a pasta dos dados do estudo. Confira o caminho em ESTUDOS_DIR no .env.");
  }
  const chave = ARQUIVOS.map(([a]) => {
    try {
      return statSync(join(PASTA, a)).mtimeMs;
    } catch {
      return 0;
    }
  }).join("|");
  if (cache && cache.chave === chave) return cache.docs;
  const docs: Doc[] = [];
  const add = (fonte: string, titulo: string, texto: string) =>
    docs.push({ fonte, titulo, texto, tn: norm(titulo), xn: norm(texto) });
  for (const p of lerArquivo("dados_produtos.js", "PRODUTOS")) {
    const specs = Array.isArray(p.specs) ? p.specs.map((s: any) => (Array.isArray(s) ? `${s[0]}: ${s[1]}` : achatar(s))).join("; ") : achatar(p.specs);
    add(
      "Produto",
      p.nome,
      `${limpar(p.oneliner)} ${limpar(p.oque)} Especificações: ${specs}. Diferenciais: ${achatar(p.dif)}. Infraestrutura: ${achatar(p.infra)}. Inclusos: ${achatar(p.inclusos)}. Atenção: ${achatar(p.atencao)}. Concorrentes: ${achatar(p.concorrentes)}.`,
    );
  }
  for (const o of lerArquivo("dados_objecoes.js", "OBJECOES")) {
    add("Objeção", `${o.cat}: ${o.obj}`, `${achatar(o.significa)} Resposta: ${achatar(o.resposta)} Erro comum: ${achatar(o.erro)} Retomada: ${achatar(o.retomada)}`);
  }
  for (const q of lerArquivo("dados_questoes.js", "QUESTOES")) {
    const certa = Array.isArray(q.a) ? q.a[q.c] : "";
    add("Questão", `${q.t}: ${limpar(q.e)}`, `Resposta certa: ${limpar(certa)}. ${achatar(q.cm?.[q.c])} ${achatar(q.m)}`);
  }
  for (const a of lerArquivo("dados_aulas.js", "AULAS")) {
    add("Aula", a.t, `${achatar(a.obj)} ${achatar(a.zero)} ${achatar(a.prof)} ${achatar(a.dif)} ${achatar(a.erros)} ${achatar(a.r30)}`);
  }
  for (const a of lerArquivo("dados_vendas.js", "VENDAS")) {
    add("Vendas", a.t, `${achatar(a.sub)} ${achatar(a.obj)} ${achatar(a.zero)} ${achatar(a.prof)} ${achatar(a.dif)} ${achatar(a.erros)} ${achatar(a.r30)}`);
  }
  for (const r of lerArquivo("dados_rx.js", "RXM")) add("RX móvel", r.t, limpar(r.html));
  cache = { docs, chave };
  return docs;
}

const PARADAS = new Set(
  "a o as os um uma de do da dos das em no na nos nas por para pra com sem que qual quais quem como e ou se eh e diferenca diferencas entre pro pros ao aos sobre fala explica explique me mim jarvis quanto quantos quando onde porque tem ter ser tudo isso esse essa".split(" "),
);

export function termosDe(consulta: string): string[] {
  return [...new Set(norm(consulta).split(" ").filter((w) => w.length > 1 && !PARADAS.has(w)))];
}

export type Achado = { fonte: string; titulo: string; trecho: string; pontos: number };

function trecho(d: Doc, termos: string[], max: number): string {
  const orig = d.texto;
  const o = norm(orig);
  const pos = termos.map((t) => o.indexOf(t)).filter((p) => p >= 0);
  if (!pos.length || d.fonte === "Produto") return orig.slice(0, max);
  const ini = Math.max(0, Math.min(...pos) - 100);
  return (ini ? "..." : "") + orig.slice(ini, ini + max);
}

export function buscarEstudo(consulta: string, limite = 4, max = 700): Achado[] {
  const docs = carregar();
  const termos = termosDe(consulta);
  if (!termos.length) return [];
  const nomes = termos.map((t) => t.replace(/s$/, ""));
  const pontuados = docs.map((d) => {
    let pts = 0;
    for (const t of termos) {
      if (d.tn.includes(t)) pts += 8;
      const n = d.xn.split(t).length - 1;
      pts += Math.min(n, 5);
    }
    if (d.fonte === "Produto") pts += 2;
    if (nomes.length > 1 && nomes.every((t) => d.xn.includes(t))) pts += 4;
    return { d, pts };
  });
  return pontuados
    .filter((x) => x.pts >= 3)
    .sort((a, b) => b.pts - a.pts)
    .slice(0, limite)
    .map(({ d, pts }) => ({ fonte: d.fonte, titulo: d.titulo, trecho: trecho(d, termos, max), pontos: pts }));
}

export function buscarEstudoMultiplo(consulta: string): Achado[] {
  const t = termosDe(consulta);
  const vistos = new Set<string>();
  const out: Achado[] = [];
  const grupos = [t.join(" "), ...t.filter((x) => x.length > 3)];
  for (const g of grupos) {
    for (const a of buscarEstudo(g, 2, 900)) {
      const k = a.fonte + a.titulo;
      if (!vistos.has(k)) {
        vistos.add(k);
        out.push(a);
      }
    }
    if (out.length >= 5) break;
  }
  return out.slice(0, 5);
}

export function pastaEstudos() {
  return PASTA;
}
