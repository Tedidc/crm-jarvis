import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import { pensar } from "./src/brain.ts";
import { rotear } from "./src/router.ts";
import { status } from "./src/status.ts";
import type { Resposta } from "./src/util.ts";

const PORTA = Number(process.env.JARVIS_PORT || 3010);
const HOST = process.env.JARVIS_HOST || "127.0.0.1";
const PUBLIC = join(import.meta.dir, "public");

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

async function chat(req: Request): Promise<Response> {
  let corpo: any;
  try {
    corpo = await req.json();
  } catch {
    return Response.json({ fala: "Não entendi o pedido." }, { status: 400, headers: JSON_HEADERS });
  }
  const texto = String(corpo?.texto ?? "").slice(0, 1000);
  const historico = Array.isArray(corpo?.historico) ? corpo.historico.slice(-12) : [];
  const contexto = corpo?.contexto && typeof corpo.contexto === "object" ? corpo.contexto : null;
  let resp: Resposta;
  try {
    resp = (await rotear(texto, contexto)) ?? (await pensar(texto, historico));
  } catch (e) {
    resp = { fala: `Tive um problema aqui: ${(e as Error).message}` };
  }
  return new Response(JSON.stringify(resp), { headers: JSON_HEADERS });
}

Bun.serve({
  port: PORTA,
  hostname: HOST,
  idleTimeout: 120,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/api/chat") {
      if (req.method !== "POST") return Response.json({ erro: "Use POST." }, { status: 405 });
      return chat(req);
    }
    if (url.pathname === "/api/status") {
      try {
        return new Response(JSON.stringify(await status()), { headers: JSON_HEADERS });
      } catch (e) {
        return Response.json({ erro: (e as Error).message }, { status: 500, headers: JSON_HEADERS });
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Método não permitido", { status: 405 });
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const arquivo = normalize(join(PUBLIC, rel));
    if (!arquivo.startsWith(PUBLIC) || !existsSync(arquivo)) return new Response("Não encontrado", { status: 404 });
    return new Response(Bun.file(arquivo), { headers: { "Cache-Control": "no-cache" } });
  },
});

console.log(`Jarvis no ar: http://${HOST === "127.0.0.1" ? "localhost" : HOST}:${PORTA}`);
