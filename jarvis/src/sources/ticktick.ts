import { FonteErro, comTimeout, norm, spDayStart } from "../util.ts";

const BASE = "https://api.ticktick.com/open/v1";

export type Tarefa = {
  titulo: string;
  projeto: string;
  prazo: string | null;
  prazoMs: number | null;
  prioridade: number;
  atrasada: boolean;
};

// Quais listas do TickTick entram em cada painel. Configure no .env:
//   TICKTICK_PROJETOS=trabalho,follow-up        (vazio = todas)
//   TICKTICK_PROJETOS_ESTUDO=faculdade,cursos   (listas do painel de estudos)
const lista = (v?: string) => (v || "").split(",").map((s) => norm(s)).filter(Boolean);
function permitido(nome: string, estudos: boolean): boolean {
  const n = norm(nome);
  const deEstudo = lista(process.env.TICKTICK_PROJETOS_ESTUDO);
  const ehEstudo = deEstudo.some((x) => n.includes(x));
  if (estudos) return ehEstudo;
  if (ehEstudo) return false;
  const trabalho = lista(process.env.TICKTICK_PROJETOS);
  return !trabalho.length || trabalho.some((x) => n.includes(x));
}

async function api(caminho: string, token: string): Promise<any> {
  const r = await comTimeout(
    fetch(BASE + caminho, { headers: { Authorization: `Bearer ${token}` } }),
    10_000,
    "O TickTick demorou demais para responder.",
  );
  if (r.status === 401 || r.status === 403) throw new FonteErro("O token do TickTick foi recusado. Gere um novo e coloque em TICKTICK_TOKEN.");
  if (!r.ok) throw new FonteErro(`O TickTick respondeu com erro ${r.status}.`);
  return r.json();
}

function parseData(s: string | undefined): number | null {
  if (!s) return null;
  const ms = Date.parse(s.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
  return Number.isNaN(ms) ? null : ms;
}

export async function listarTarefas(opts: { estudos?: boolean; ate?: "hoje" | "semana" } = {}): Promise<Tarefa[]> {
  const token = process.env.TICKTICK_TOKEN;
  if (!token) throw new FonteErro("O TickTick ainda não está ligado. Coloque o token em TICKTICK_TOKEN no arquivo .env.");
  const projetos: { id: string; name: string }[] = await api("/project", token);
  const alvo = projetos.filter((p) => permitido(p.name, !!opts.estudos));
  const inbox = process.env.TICKTICK_INBOX_ID;
  if (inbox && !opts.estudos && !alvo.some((p) => p.id === inbox)) alvo.push({ id: inbox, name: "Inbox" });
  const dados = await Promise.all(
    alvo.map((p) => api(`/project/${p.id}/data`, token).then((d) => ({ p, d })).catch(() => ({ p, d: { tasks: [] } }))),
  );
  const hoje = spDayStart(Date.now());
  const limite = opts.ate === "hoje" ? hoje + 86_400_000 : opts.ate === "semana" ? hoje + 7 * 86_400_000 : Infinity;
  const out: Tarefa[] = [];
  for (const { p, d } of dados) {
    for (const t of d.tasks ?? []) {
      if (t.status && t.status !== 0) continue;
      const ms = parseData(t.dueDate);
      if (ms != null && ms >= limite) continue;
      if (ms == null && limite !== Infinity) continue;
      out.push({
        titulo: t.title,
        projeto: p.name,
        prazo: ms == null ? null : new Date(ms - 3 * 3600_000).toISOString().slice(0, 10),
        prazoMs: ms,
        prioridade: t.priority ?? 0,
        atrasada: ms != null && ms < hoje,
      });
    }
  }
  out.sort((a, b) => (a.prazoMs ?? 9e15) - (b.prazoMs ?? 9e15) || b.prioridade - a.prioridade);
  return out;
}
