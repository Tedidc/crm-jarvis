import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { comTimeout, norm } from "../util.ts";

export type Registro = {
  nome: string;
  cidade: string;
  natureza: string | null;
  score: number | null;
  valor: number | null;
  etapa: string;
  acao: string | null;
  rx: number | null;
  mamo: number | null;
  tel: string | null;
  mail: string | null;
  bloqueado: boolean;
  motivo: string | null;
  origem: "banco" | "arquivo";
};

export type Historico = {
  data: string;
  resultado: string;
  cliente: string;
  cidade: string;
  produto: string | null;
  valor: number | null;
};

const RAIZ = join(import.meta.dir, "..", "..", "..", "..");
// Linhas que você não vende e quer esconder do funil (regex no .env). Ex.: FORA_DO_FUNIL=ultrassom|tomografia
const FORA_DO_FUNIL = process.env.FORA_DO_FUNIL ? new RegExp(process.env.FORA_DO_FUNIL, "i") : /(?!)/;

function lerEnvRaiz(): Record<string, string> {
  const out: Record<string, string> = {};
  const f = join(RAIZ, ".env");
  if (!existsSync(f)) return out;
  for (const linha of readFileSync(f, "utf8").split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
  return out;
}

const ETAPAS: Record<string, string> = {
  DEMO_BOOKED: "Demo marcada",
  QUALIFIED_TO_BUY: "Qualificado",
  UNQUALIFIED_TO_BUY: "Travado (licitação)",
  DECISION_MAKER_BOUGHT_IN: "Decisor engajado",
  CONTRACT_SENT: "Contrato enviado",
  CLOSED_WON: "Ganho",
  CLOSED_LOST: "Perdido",
};

type Dados = {
  registros: Registro[];
  historico: Historico[];
  cidades: string[];
  cidadesBase: number;
  fonte: "banco" | "arquivo";
  em: number;
};

let cacheDados: Dados | null = null;
let bancoForaAte = 0;

async function doBanco() {
  const url = process.env.DATABASE_URL || lerEnvRaiz().DATABASE_URL;
  if (!url) throw new Error("sem DATABASE_URL");
  const sql = new Bun.SQL(url.split("?")[0]!);
  try {
    const linhas: any[] = await comTimeout(
      Promise.resolve(sql`
        select c.name as nome, c.city as cidade, c.phone as tel, c.email as mail,
               d.name as negocio, d.amount::float8 as valor, d.stage::text as etapa,
               d."closedAt" as fechado
        from deal d join company c on c.id = d."companyId"
        where d."archivedAt" is null and c."archivedAt" is null`),
      2500,
      "banco lento",
    );
    const registros: Registro[] = [];
    const historico: Historico[] = [];
    for (const l of linhas) {
      if (l.etapa === "CLOSED_WON" || l.etapa === "CLOSED_LOST") {
        historico.push({
          data: l.fechado ? new Date(l.fechado).toLocaleDateString("pt-BR") : "",
          resultado: ETAPAS[l.etapa]!,
          cliente: l.nome,
          cidade: l.cidade ?? "",
          produto: l.negocio,
          valor: l.valor,
        });
        continue;
      }
      if (FORA_DO_FUNIL.test(`${l.nome} ${l.negocio}`)) continue;
      registros.push({
        nome: l.nome,
        cidade: l.cidade ?? "",
        natureza: null,
        score: null,
        valor: l.valor,
        etapa: ETAPAS[l.etapa] ?? l.etapa,
        acao: l.negocio,
        rx: null,
        mamo: null,
        tel: l.tel,
        mail: l.mail,
        bloqueado: l.etapa === "UNQUALIFIED_TO_BUY",
        motivo: null,
        origem: "banco",
      });
    }
    if (!registros.length) throw new Error("banco sem negócios");
    return { registros, historico };
  } finally {
    try {
      await sql.close();
    } catch {}
  }
}

function titulo(s: string): string {
  if (!s) return s;
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (x) => x.toLowerCase());
}

function doArquivo() {
  const f = process.env.BASE_JSON || join(RAIZ, "base.json");
  if (!existsSync(f)) throw new Error("base.json não encontrado");
  const j = JSON.parse(readFileSync(f, "utf8"));
  const registros: Registro[] = [];
  for (const c of j.contas ?? []) {
    const nome = c.fant || c.nome;
    if (FORA_DO_FUNIL.test(`${c.nome} ${c.fant ?? ""}`)) continue;
    registros.push({
      nome: titulo(nome),
      cidade: c.cid,
      natureza: c.nat,
      score: c.sc,
      valor: c.vacao,
      etapa: c.bloq ? "Travado (ente público)" : c.cls ? `Classe ${c.cls}` : "Prospecção",
      acao: c.acao,
      rx: c.rx,
      mamo: c.ma,
      tel: c.tel,
      mail: c.mail,
      bloqueado: !!c.bloq,
      motivo: c.mot,
      origem: "arquivo",
    });
  }
  const historico: Historico[] = (j.gp ?? [])
    .filter((g: any) => !FORA_DO_FUNIL.test(`${g.cli} ${g.prod ?? ""}`))
    .map((g: any) => ({
      data: g.data,
      resultado: g.res,
      cliente: titulo(g.cli),
      cidade: titulo(g.cid),
      produto: g.prod,
      valor: g.val,
    }));
  const cidades = new Set<string>();
  for (const c of j.cid ?? []) cidades.add(c.nome);
  return { registros, historico, cidades: [...cidades] };
}

async function carregar(): Promise<Dados> {
  if (cacheDados && Date.now() - cacheDados.em < 60_000) return cacheDados;
  let r: { registros: Registro[]; historico: Historico[] } | null = null;
  let fonte: "banco" | "arquivo" = "arquivo";
  if (Date.now() > bancoForaAte) {
    try {
      r = await doBanco();
      fonte = "banco";
    } catch {
      bancoForaAte = Date.now() + 30_000;
    }
  }
  const arq = doArquivo();
  const base = r ?? arq;
  const cidades = new Set<string>(arq.cidades);
  for (const x of base.registros) if (x.cidade) cidades.add(x.cidade);
  for (const h of base.historico) if (h.cidade) cidades.add(h.cidade);
  cacheDados = { registros: base.registros, historico: base.historico, cidades: [...cidades], cidadesBase: arq.cidades.length, fonte, em: Date.now() };
  return cacheDados;
}

export async function cidadesConhecidas(): Promise<string[]> {
  return (await carregar()).cidades;
}

export type Busca = { cidade?: string; termos?: string[]; limite?: number };

export async function buscar(b: Busca) {
  const d = await carregar();
  const cid = b.cidade ? norm(b.cidade) : null;
  let itens = d.registros.filter((r) => {
    if (cid && norm(r.cidade) !== cid) return false;
    if (b.termos?.length) {
      const alvo = norm(r.nome);
      if (!b.termos.every((t) => alvo.includes(t))) return false;
    }
    return true;
  });
  itens = itens.sort(
    (a, c) =>
      Number(a.bloqueado) - Number(c.bloqueado) ||
      (c.score ?? 0) - (a.score ?? 0) ||
      (c.valor ?? 0) - (a.valor ?? 0),
  );
  const soma = itens.filter((i) => !i.bloqueado).reduce((s, i) => s + (i.valor ?? 0), 0);
  return {
    total: itens.length,
    soma,
    itens: itens.slice(0, b.limite ?? 12),
    fonte: d.fonte === "banco" ? "banco do CRM" : "arquivo da base",
  };
}

export async function historicoDe(nome: string): Promise<Historico[]> {
  const d = await carregar();
  const n = norm(nome);
  return d.historico
    .filter((h) => norm(h.cliente).includes(n) || n.includes(norm(h.cliente)))
    .slice(0, 5);
}

export async function resumoTerritorio() {
  const d = await carregar();
  const abertos = d.registros.filter((r) => !r.bloqueado);
  return {
    fonte: d.fonte,
    contas: d.registros.length,
    funil: abertos.reduce((s, r) => s + (r.valor ?? 0), 0),
    travadas: d.registros.length - abertos.length,
    cidades: d.cidadesBase,
  };
}
