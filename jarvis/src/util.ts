export type Painel = { tipo: string; titulo: string; dados: any };
export type AcaoPainel = {
  limpar?: boolean;
  texto?: string;
  filtros?: Record<string, string | number>;
  ordem?: { k: string; dir: "asc" | "desc" };
};
export type Resposta = { fala: string; painel?: Painel; fechar?: boolean; acaoPainel?: AcaoPainel };

export function norm(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function brl(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "-";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
}

export function falaValor(n: number): string {
  if (n >= 1_000_000) {
    const v = (n / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
    return `${v} ${n >= 2_000_000 ? "milhões" : "milhão"} de reais`;
  }
  if (n >= 1000) return `${Math.round(n / 1000)} mil reais`;
  return `${Math.round(n)} reais`;
}

export const SP_OFFSET_MS = -3 * 3600_000;

export function spParts(ms: number) {
  const d = new Date(ms + SP_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours(), min: d.getUTCMinutes() };
}

export function spDayStart(ms: number): number {
  const p = spParts(ms);
  return Date.UTC(p.y, p.m - 1, p.d) - SP_OFFSET_MS;
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function naoConfigurado(fonte: string, como: string): never {
  throw new FonteErro(`${fonte} ainda não está ligado. ${como}`);
}

export class FonteErro extends Error {}

export function comTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(msg)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
