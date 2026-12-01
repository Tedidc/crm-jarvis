import { FonteErro, SP_OFFSET_MS, comTimeout, pad, spDayStart, spParts } from "../util.ts";

export type Evento = {
  titulo: string;
  local: string | null;
  inicioMs: number;
  fimMs: number;
  diaInteiro: boolean;
  data: string;
  inicio: string;
  fim: string;
};

type Bruto = {
  titulo: string;
  local: string | null;
  ini: number;
  fim: number;
  diaInteiro: boolean;
  rrule: Record<string, string> | null;
  exdates: number[];
};

const DIA = 86_400_000;

function desdobrar(texto: string): string[] {
  return texto.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function desescapar(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

function offsetDoFuso(tz: string, utcMs: number): number {
  if (tz === "America/Sao_Paulo") return SP_OFFSET_MS;
  try {
    const f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const p: Record<string, number> = {};
    for (const x of f.formatToParts(new Date(utcMs))) if (x.type !== "literal") p[x.type] = Number(x.value);
    return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - utcMs;
  } catch {
    return SP_OFFSET_MS;
  }
}

function lerData(params: string, valor: string): { ms: number; diaInteiro: boolean } | null {
  const m = valor.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  const inteiro = !h || /VALUE=DATE(?!-)/.test(params);
  if (inteiro) return { ms: Date.UTC(+y!, +mo! - 1, +d!) - SP_OFFSET_MS, diaInteiro: true };
  const local = Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +(s ?? 0));
  if (z) return { ms: local, diaInteiro: false };
  const tz = params.match(/TZID=([^;:]+)/)?.[1] ?? "America/Sao_Paulo";
  const off = offsetDoFuso(tz, local);
  return { ms: local - off, diaInteiro: false };
}

export function parseIcs(texto: string): Bruto[] {
  const linhas = desdobrar(texto);
  const out: Bruto[] = [];
  let cur: Record<string, { p: string; v: string }[]> | null = null;
  for (const linha of linhas) {
    if (linha === "BEGIN:VEVENT") cur = {};
    else if (linha === "END:VEVENT" && cur) {
      const get = (k: string) => cur![k]?.[0];
      const s = get("DTSTART");
      if (s && !get("RECURRENCE-ID")) {
        const ini = lerData(s.p, s.v);
        if (ini) {
          const e = get("DTEND");
          const fimLido = e ? lerData(e.p, e.v) : null;
          const fim = fimLido?.ms ?? ini.ms + (ini.diaInteiro ? DIA : 0);
          const rr = get("RRULE");
          out.push({
            titulo: desescapar(get("SUMMARY")?.v ?? "(sem título)"),
            local: get("LOCATION") ? desescapar(get("LOCATION")!.v) || null : null,
            ini: ini.ms,
            fim,
            diaInteiro: ini.diaInteiro,
            rrule: rr ? Object.fromEntries(rr.v.split(";").map((x) => x.split("=") as [string, string])) : null,
            exdates: (cur["EXDATE"] ?? []).flatMap((x) => x.v.split(",")).map((v) => lerData("", v)?.ms ?? 0),
          });
        }
      }
      cur = null;
    } else if (cur) {
      const i = linha.indexOf(":");
      if (i < 0) continue;
      const cab = linha.slice(0, i);
      const nome = cab.split(";")[0]!.toUpperCase();
      (cur[nome] ??= []).push({ p: cab, v: linha.slice(i + 1) });
    }
  }
  return out;
}

const DIAS_SEMANA = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function ocorreNoDia(ev: Bruto, diaMs: number): boolean {
  const r = ev.rrule;
  if (!r) return false;
  const iniDia = spDayStart(ev.ini);
  if (diaMs < iniDia) return false;
  if (r.UNTIL) {
    const u = lerData("", r.UNTIL.replace(/Z$/, "Z"));
    if (u && diaMs > u.ms) return false;
  }
  const passo = Math.max(1, Number(r.INTERVAL ?? 1));
  const dias = Math.round((diaMs - iniDia) / DIA);
  const a = spParts(ev.ini);
  const b = spParts(diaMs + 12 * 3600_000);
  switch (r.FREQ) {
    case "DAILY":
      return dias % passo === 0;
    case "WEEKLY": {
      const alvo = r.BYDAY ? r.BYDAY.split(",").map((x) => x.replace(/[-+\d]/g, "")) : [DIAS_SEMANA[a.wd]!];
      return alvo.includes(DIAS_SEMANA[b.wd]!) && Math.floor(dias / 7) % passo === 0;
    }
    case "MONTHLY":
      return a.d === b.d && ((b.y - a.y) * 12 + b.m - a.m) % passo === 0;
    case "YEARLY":
      return a.d === b.d && a.m === b.m && (b.y - a.y) % passo === 0;
    default:
      return false;
  }
}

function hhmm(ms: number): string {
  const p = spParts(ms);
  return `${pad(p.h)}:${pad(p.min)}`;
}

function dataBr(ms: number): string {
  const p = spParts(ms);
  return `${pad(p.d)}/${pad(p.m)}`;
}

export function eventosNaJanela(brutos: Bruto[], de: number, ate: number): Evento[] {
  const out: Evento[] = [];
  const montar = (ev: Bruto, ini: number, fim: number) =>
    out.push({
      titulo: ev.titulo,
      local: ev.local,
      inicioMs: ini,
      fimMs: fim,
      diaInteiro: ev.diaInteiro,
      data: dataBr(ini),
      inicio: ev.diaInteiro ? "dia todo" : hhmm(ini),
      fim: ev.diaInteiro ? "" : hhmm(fim),
    });
  for (const ev of brutos) {
    if (ev.rrule) {
      const dur = ev.fim - ev.ini;
      const pIni = spParts(ev.ini);
      const msDoDia = ev.diaInteiro ? 0 : (pIni.h * 60 + pIni.min) * 60_000;
      for (let dia = spDayStart(de); dia < ate; dia += DIA) {
        if (!ocorreNoDia(ev, dia)) continue;
        const ini = dia + msDoDia;
        if (ev.exdates.some((x) => Math.abs(x - ini) < 60_000 || (ev.diaInteiro && x === dia))) continue;
        montar(ev, ini, ini + dur);
      }
    } else if (ev.ini < ate && Math.max(ev.fim, ev.ini + 1) > de) {
      montar(ev, ev.ini, ev.fim);
    }
  }
  return out.sort((a, b) => a.inicioMs - b.inicioMs);
}

export type Periodo = "hoje" | "amanha" | "semana";

export async function listarAgenda(periodo: Periodo): Promise<Evento[]> {
  const url = process.env.GOOGLE_CALENDAR_ICS_URL;
  if (!url) {
    throw new FonteErro(
      "A agenda ainda não está ligada. Coloque o endereço secreto iCal do Google Agenda em GOOGLE_CALENDAR_ICS_URL no arquivo .env.",
    );
  }
  const r = await comTimeout(fetch(url), 12_000, "O Google Agenda demorou demais para responder.");
  if (!r.ok) throw new FonteErro(`O Google Agenda respondeu com erro ${r.status}. Confira o endereço iCal.`);
  const brutos = parseIcs(await r.text());
  const hoje = spDayStart(Date.now());
  const de = periodo === "amanha" ? hoje + DIA : hoje;
  const ate = periodo === "hoje" ? hoje + DIA : periodo === "amanha" ? hoje + 2 * DIA : hoje + 7 * DIA;
  return eventosNaJanela(brutos, de, ate);
}
