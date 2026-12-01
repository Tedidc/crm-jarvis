import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { brl, norm } from "../util.ts";

const ARQUIVO = process.env.BASE_JSON || join(import.meta.dir, "..", "..", "..", "..", "base.json");
// Linhas que você não vende e quer esconder do funil (regex no .env). Ex.: FORA_DO_FUNIL=ultrassom|tomografia
const FORA_DO_FUNIL = process.env.FORA_DO_FUNIL ? new RegExp(process.env.FORA_DO_FUNIL, "i") : /(?!)/;

let cache: { j: any; em: number; mtime: number } | null = null;

function autobot(): any {
  if (!existsSync(ARQUIVO)) throw new Error("O arquivo base.json não foi encontrado. Confira BASE_JSON no .env.");
  if (cache && Date.now() - cache.em < 60_000) return cache.j;
  const j = JSON.parse(readFileSync(ARQUIVO, "utf8"));
  cache = { j, em: Date.now(), mtime: 0 };
  return j;
}

export type Coluna = { k: string; r: string; t: "txt" | "num" | "brl"; f?: boolean };

export type Linha = {
  tipo: string;
  nome: string;
  cidade: string;
  natureza: string;
  acesso: string;
  classe: string;
  score: number | null;
  idade: number | null;
  faixa: string;
  valor: number | null;
  produto: string;
  d: { titulo: string; campos: [string, string][]; mensagem?: string };
};

export type Tabela = {
  fonte: "cidade" | "base" | "parados";
  chave: string;
  resumo: string;
  kpis: [string, string][];
  colunas: Coluna[];
  linhas: Linha[];
  ordem: { k: string; dir: "asc" | "desc" };
  filtros: Record<string, any>;
};

export function faixaIdade(i: number | null | undefined): string {
  if (i == null) return "Sem dado";
  if (i <= 5) return "Até 5 anos";
  if (i <= 10) return "5 a 10 anos";
  return "Mais de 10 anos";
}

const bonito = (s: string | null | undefined) => {
  if (!s) return "";
  const t = norm(s);
  if (t.startsWith("acess")) return "Acessível";
  if (t.startsWith("trav")) return "Travado";
  if (t === "publico") return "Público";
  if (t.startsWith("publico")) return "Público";
  if (t === "privado") return "Privado";
  if (t.startsWith("filan")) return "Filantrópico";
  return s;
};

function titulo(s: string): string {
  if (!s) return s;
  if (s !== s.toUpperCase()) return s;
  return s
    .toLowerCase()
    .replace(/(^|\s)(\S)/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (x) => x.toLowerCase());
}

const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : null);
const mesmaCidade = (a: string, b: string) => norm(a) === norm(b);

function linhaConta(c: any): Linha {
  const nome = titulo(c.fant || c.nome);
  const campos: [string, string][] = [
    ["Razão social", titulo(c.nome)],
    ["Cidade", c.cid],
    ["Telefone", c.tel || "-"],
    ["E-mail", c.mail || "-"],
    ["Classe / pontuação", `${c.cls ?? "-"} / ${c.sc ?? "-"}`],
    ["Raio-X / Mamógrafos", `${c.rx ?? "-"} / ${c.ma ?? "-"}`],
    ["Equipamentos da marca", String(c.kon ?? 0)],
    ["Valor da ação", brl(num(c.vacao))],
    ["Emenda", c.em ? brl(c.em) : "-"],
    ["Potencial", c.pot ? brl(c.pot) : "-"],
    ["Ação sugerida", c.acao || "-"],
    ["Próximo passo", c.ac || "-"],
    ["Motivo", c.mot || "-"],
  ];
  return {
    tipo: "Conta",
    nome,
    cidade: c.cid,
    natureza: bonito(c.nat),
    acesso: c.bloq ? "Travado" : "Acessível",
    classe: c.cls && c.cls !== "BLOQUEADO" ? c.cls : c.cls ? "Bloq." : "-",
    score: num(c.sc),
    idade: num(c.idade),
    faixa: faixaIdade(num(c.idade)),
    valor: num(c.vacao),
    produto: c.acao ? String(c.acao).replace(/^\d+\.\s*/, "") : "",
    d: { titulo: nome, campos, mensagem: c.msg || undefined },
  };
}

function linhaBase(b: any): Linha {
  const nome = titulo(b.cli);
  return {
    tipo: "Base instalada",
    nome,
    cidade: b.cid,
    natureza: bonito(b.tipo),
    acesso: bonito(b.ac),
    classe: "-",
    score: null,
    idade: num(b.idade),
    faixa: faixaIdade(num(b.idade)),
    valor: num(b.vplaca),
    produto: b.prod || "",
    d: {
      titulo: nome,
      campos: [
        ["Cidade", b.cid],
        ["Produto", b.prod || "-"],
        ["Grupo", b.gr || "-"],
        ["Série", b.serie || "-"],
        ["Ano", b.ano ? String(b.ano) : "-"],
        ["Idade", b.idade != null ? `${b.idade} anos` : "-"],
        ["Upgrade sugerido", b.up || "-"],
        ["Valor da placa", b.placa ? brl(num(b.vplaca)) : "-"],
        ["Acesso", bonito(b.ac) || "-"],
      ],
    },
  };
}

function linhaCliente(c: any): Linha {
  const nome = titulo(c.cli);
  return {
    tipo: "Cliente",
    nome,
    cidade: c.cid,
    natureza: bonito(c.tipo),
    acesso: bonito(c.ac),
    classe: "-",
    score: null,
    idade: num(c.parado),
    faixa: faixaIdade(num(c.parado)),
    valor: null,
    produto: c.gr || "",
    d: {
      titulo: nome,
      campos: [
        ["Cidade", c.cid],
        ["Grupo", c.gr || "-"],
        ["Equipamentos", String(c.eq ?? "-")],
        ["Placa", c.placa ? "Sim" : "Não"],
        ["Anos sem atualizar", c.parado != null ? `${c.parado}` : "-"],
        ["Faixa", c.fx || "-"],
        ["Última compra", c.ult || "-"],
        ["Idade máxima", c.imax != null ? `${c.imax} anos` : "-"],
      ],
    },
  };
}

function linhaNegocio(g: any): Linha {
  const nome = titulo(g.cli);
  return {
    tipo: "Negócio",
    nome,
    cidade: titulo(g.cid),
    natureza: bonito(g.nat),
    acesso: g.res || "",
    classe: "-",
    score: null,
    idade: null,
    faixa: "Sem dado",
    valor: num(g.val),
    produto: g.prod || "",
    d: {
      titulo: nome,
      campos: [
        ["Data", g.data],
        ["Resultado", g.res],
        ["Produto", g.prod || "-"],
        ["Valor", brl(num(g.val))],
        ["Origem", g.orig || "-"],
      ],
    },
  };
}

const COL = (k: string, r: string, t: Coluna["t"] = "txt", f = false): Coluna => ({ k, r, t, f });

export function tabelaCidade(nome: string): Tabela | null {
  const j = autobot();
  const cid = (j.cid as any[]).find((c) => mesmaCidade(c.nome, nome));
  if (!cid) return null;
  const linhas: Linha[] = [
    ...(j.contas as any[]).filter((c) => mesmaCidade(c.cid, cid.nome)).filter((c) => !FORA_DO_FUNIL.test(`${c.nome} ${c.fant ?? ""}`)).map(linhaConta),
    ...(j.base as any[]).filter((c) => mesmaCidade(c.cid, cid.nome)).map(linhaBase),
    ...(j.clientes as any[]).filter((c) => mesmaCidade(c.cid, cid.nome)).map(linhaCliente),
    ...(j.gp as any[]).filter((g) => mesmaCidade(g.cid, cid.nome) && !FORA_DO_FUNIL.test(`${g.cli} ${g.prod ?? ""}`)).map(linhaNegocio),
  ];
  const kpis: [string, string][] = [
    ["Habitantes", Number(cid.pop ?? 0).toLocaleString("pt-BR")],
    ["Estabelecimentos", String(cid.estab ?? 0)],
    ["Raio-X", String(cid.rx ?? 0)],
    ["Mamógrafos", String(cid.mamo ?? 0)],
    ["Da marca", String(cid.kon ?? 0)],
    ["Clientes", String(cid.cli ?? 0)],
    ["Potencial", brl(num(cid.pot))],
    ["Funil", brl(num(cid.funil))],
  ];
  return {
    fonte: "cidade",
    chave: cid.nome,
    resumo: `${cid.nome} · ${cid.meso ?? ""}${cid.polo ? " · cidade-polo" : ""} · ${linhas.length} registros`,
    kpis,
    colunas: [
      COL("tipo", "Tipo", "txt", true),
      COL("nome", "Nome"),
      COL("natureza", "Natureza", "txt", true),
      COL("acesso", "Acesso", "txt", true),
      COL("classe", "Classe", "txt", true),
      COL("score", "Score", "num"),
      COL("faixa", "Idade", "txt", true),
      COL("valor", "Valor", "brl"),
      COL("produto", "Produto / ação"),
    ],
    linhas,
    ordem: { k: "score", dir: "desc" },
    filtros: {},
  };
}

export function tabelaBase(): Tabela {
  const j = autobot();
  const linhas = (j.base as any[]).map(linhaBase);
  const total = linhas.reduce((s, l) => s + (l.valor ?? 0), 0);
  return {
    fonte: "base",
    chave: "base",
    resumo: `${linhas.length} equipamentos instalados · ${brl(total)} em troca de placa`,
    kpis: [
      ["Equipamentos", String(linhas.length)],
      ["Valor em placas", brl(total)],
      ["Mais de 10 anos", String(linhas.filter((l) => (l.idade ?? 0) > 10).length)],
    ],
    colunas: [
      COL("nome", "Cliente"),
      COL("cidade", "Cidade", "txt", true),
      COL("produto", "Produto", "txt", true),
      COL("natureza", "Natureza", "txt", true),
      COL("acesso", "Acesso", "txt", true),
      COL("faixa", "Idade", "txt", true),
      COL("idade", "Anos", "num"),
      COL("valor", "Placa", "brl"),
    ],
    linhas,
    ordem: { k: "idade", dir: "desc" },
    filtros: {},
  };
}

export function tabelaParados(anos: number): { tabela: Tabela; distintos: number; cli: number; base: number; valor: number } {
  const j = autobot();
  const clientes = (j.clientes as any[]).filter((c) => (c.parado ?? 0) > anos).map(linhaCliente);
  const base = (j.base as any[]).filter((b) => (b.idade ?? 0) > anos).map(linhaBase);
  const linhas = [...clientes, ...base].sort((a, b) => (b.idade ?? 0) - (a.idade ?? 0));
  const distintos = new Set(linhas.map((l) => norm(l.nome))).size;
  const valor = base.reduce((s, l) => s + (l.valor ?? 0), 0);
  return {
    distintos,
    cli: clientes.length,
    base: base.length,
    valor,
    tabela: {
      fonte: "parados",
      chave: String(anos),
      resumo: `Mais de ${anos} anos sem atualização · ${distintos} estabelecimentos · ${brl(valor)} em placas`,
      kpis: [
        ["Estabelecimentos", String(distintos)],
        ["Clientes parados", String(clientes.length)],
        ["Equipamentos na base", String(base.length)],
        ["Valor em placas", brl(valor)],
      ],
      colunas: [
        COL("tipo", "Origem", "txt", true),
        COL("nome", "Cliente"),
        COL("cidade", "Cidade", "txt", true),
        COL("natureza", "Natureza", "txt", true),
        COL("acesso", "Acesso", "txt", true),
        COL("idade", "Anos parado", "num"),
        COL("valor", "Placa", "brl"),
        COL("produto", "Produto"),
      ],
      linhas,
      ordem: { k: "idade", dir: "desc" },
      filtros: {},
    },
  };
}

export function nomesDeCidades(): string[] {
  return (autobot().cid as any[]).map((c) => c.nome);
}
