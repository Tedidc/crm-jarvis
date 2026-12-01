import { existsSync } from "node:fs";
import { resumoTerritorio } from "./sources/crm.ts";
import { cerebroLocalStatus } from "./brain.ts";
import { pastaEstudos } from "./sources/estudos.ts";

async function crmNoAr(): Promise<boolean> {
  const url = process.env.CRM_APP_URL || "http://localhost:3002";
  try {
    await fetch(url, { signal: AbortSignal.timeout(1500), redirect: "manual" });
    return true;
  } catch {
    return false;
  }
}

export async function status() {
  const [crm, terr, cerebroLocal] = await Promise.all([crmNoAr(), resumoTerritorio().catch(() => null), cerebroLocalStatus()]);
  return {
    crm: { ok: crm, detalhe: crm ? "porta 3002" : "fora do ar" },
    banco: { ok: terr?.fonte === "banco", modo: terr ? terr.fonte : "fora" },
    ticktick: { ok: !!process.env.TICKTICK_TOKEN },
    agenda: { ok: !!process.env.GOOGLE_CALENDAR_ICS_URL },
    cerebroLocal,
    estudos: { ok: existsSync(pastaEstudos()) },
    kpis: terr ? { contas: terr.contas, funil: terr.funil, travadas: terr.travadas, cidades: terr.cidades } : null,
    em: Date.now(),
  };
}
