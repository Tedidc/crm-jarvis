import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { executarFerramenta } from "./tools.ts";
import { comTimeout, type Resposta } from "./util.ts";

const TIMEOUT_MS = 60_000;

const SISTEMA =
  "Você é o Jarvis, assistente de voz de um representante comercial de equipamentos de imagem médica. " +
  "Fale português do Brasil, natural, curto: 1 a 3 frases, escritas para serem ouvidas (sem listas, sem markdown, sem emojis). " +
  "Nunca invente dados de pessoas, números ou contatos. " +
  "Responda SOMENTE um JSON em uma linha: {\"fala\":\"...\"}. " +
  "Se precisar de dados, responda no lugar disso {\"ferramenta\":{\"nome\":\"...\",\"args\":{...}}} e espere o resultado. " +
  "Ferramentas: buscar_crm {cidade?, nome?} (contas e negócios do funil); tarefas {ate?:\"hoje\"|\"semana\"}; " +
  "agenda {periodo:\"hoje\"|\"amanha\"|\"semana\"}; buscar_estudo {termo} (produtos, objeções, questões e aulas do estudo; use para perguntas técnicas ou de vendas e responda só com o que vier dele); " +
  "estudos {} (abre o app de estudos). Use no máximo uma ferramenta.";

type Msg = { role: "user" | "assistant"; content: string };

function montarPrompt(historico: Msg[], pergunta: string, extra?: string): string {
  const h = historico
    .slice(-12)
    .map((m) => `${m.role === "user" ? "Usuário" : "Jarvis"}: ${m.content}`)
    .join("\n");
  return `${h ? h + "\n" : ""}Usuário: ${pergunta}${extra ? "\n\n" + extra : ""}\nJarvis (JSON):`;
}

async function viaClaude(prompt: string): Promise<string> {
  const exe = Bun.which("claude") ?? join(homedir(), ".local", "bin", "claude.exe");
  const modelo = process.env.JARVIS_MODEL && !/opus/i.test(process.env.JARVIS_MODEL) ? process.env.JARVIS_MODEL : "haiku";
  const proc = Bun.spawn(
    [exe, "-p", "--model", modelo, "--output-format", "json", "--system-prompt", SISTEMA, "--tools", "", "--disable-slash-commands", "--no-session-persistence", "--setting-sources", ""],
    { stdin: new TextEncoder().encode(prompt), stdout: "pipe", stderr: "pipe", cwd: tmpdir() },
  );
  const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);
  try {
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    await proc.exited;
    if (proc.exitCode !== 0 && !out.trim()) throw new Error(`claude saiu com erro: ${err.slice(0, 200)}`);
    const j = JSON.parse(out);
    if (j.is_error) throw new Error(String(j.result ?? "erro do claude").slice(0, 200));
    return String(j.result ?? "");
  } finally {
    clearTimeout(timer);
  }
}

function chaveReserva(): string | null {
  if (process.env.FREELLMAPI_KEY) return process.env.FREELLMAPI_KEY;
  const f = join(process.env.USERPROFILE || homedir(), ".freellmapi-key");
  return existsSync(f) ? readFileSync(f, "utf8").trim() : null;
}

async function viaReserva(prompt: string): Promise<string> {
  const base = (process.env.FREELLMAPI_URL || "http://localhost:3001/v1").replace(/\/$/, "");
  const chave = chaveReserva();
  const r = await comTimeout(
    fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : {}) },
      body: JSON.stringify({
        model: process.env.FREELLMAPI_MODEL || "auto",
        messages: [
          { role: "system", content: SISTEMA },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
      }),
    }),
    TIMEOUT_MS,
    "A reserva gratuita demorou demais.",
  );
  if (!r.ok) throw new Error(`reserva respondeu ${r.status}`);
  const j: any = await r.json();
  return String(j.choices?.[0]?.message?.content ?? "");
}

function urlOpenJarvis(): string {
  return (process.env.OPENJARVIS_URL || "http://127.0.0.1:8000/v1").replace(/\/+$/, "");
}
function urlOllama(): string {
  return (process.env.OLLAMA_URL || "http://127.0.0.1:11434/v1").replace(/\/+$/, "");
}
function modeloLocal(): string {
  return process.env.OPENJARVIS_MODEL || "qwen2.5:7b-instruct";
}

async function postarChat(base: string, prompt: string, ms: number, rotulo: string): Promise<string> {
  const r = await comTimeout(
    fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modeloLocal(),
        messages: [
          { role: "system", content: SISTEMA },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 400,
        stream: false,
      }),
    }),
    ms,
    `${rotulo} demorou demais.`,
  );
  if (!r.ok) throw new Error(`${rotulo} respondeu ${r.status}`);
  const j: any = await r.json();
  const txt = String(j.choices?.[0]?.message?.content ?? "").trim();
  if (!txt) throw new Error(`${rotulo} respondeu vazio`);
  return txt;
}

// Cérebro local: OpenJarvis (jarvis serve, OpenAI-compatível); se o serve estiver fora, tenta o Ollama direto.
async function viaOpenJarvis(prompt: string): Promise<string> {
  const ms = Number(process.env.OPENJARVIS_TIMEOUT_MS) || 45_000;
  try {
    return await postarChat(urlOpenJarvis(), prompt, ms, "OpenJarvis");
  } catch (e1) {
    try {
      return await postarChat(urlOllama(), prompt, ms, "Ollama");
    } catch (e2) {
      throw new Error(`${(e1 as Error).message} / ${(e2 as Error).message}`);
    }
  }
}

export let ultimoCerebro = "";

function ordemCerebros(): [string, (p: string) => Promise<string>][] {
  const claude: [string, (p: string) => Promise<string>] = ["claude", viaClaude];
  const reserva: [string, (p: string) => Promise<string>] = ["freellmapi", viaReserva];
  const local: [string, (p: string) => Promise<string>] = ["openjarvis", viaOpenJarvis];
  return (process.env.JARVIS_CEREBRO || "claude").toLowerCase() === "openjarvis" ? [local, claude, reserva] : [claude, reserva];
}

async function chamar(prompt: string): Promise<string> {
  const erros: string[] = [];
  for (const [nome, fn] of ordemCerebros()) {
    const t0 = Date.now();
    try {
      const out = await fn(prompt);
      ultimoCerebro = nome;
      console.log(`[cerebro] ${nome} ok em ${Date.now() - t0}ms`);
      return out;
    } catch (e) {
      erros.push(`${nome}: ${(e as Error).message}`);
      console.log(`[cerebro] ${nome} falhou em ${Date.now() - t0}ms: ${(e as Error).message.slice(0, 160)}`);
    }
  }
  throw new Error(erros.join(". "));
}

export async function cerebroLocalStatus(): Promise<{ ok: boolean; detalhe: string; ativo: boolean }> {
  const ativo = (process.env.JARVIS_CEREBRO || "claude").toLowerCase() === "openjarvis";
  for (const [rotulo, base] of [["OpenJarvis", urlOpenJarvis()], ["Ollama direto", urlOllama()]] as const) {
    try {
      const r = await fetch(`${base}/models`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) return { ok: true, ativo, detalhe: `${rotulo} · ${modeloLocal()}${ativo ? "" : " (reserva, Claude é o padrão)"}` };
    } catch {}
  }
  return { ok: false, ativo, detalhe: "fora do ar (cai para o Claude)" };
}

function extrairJson(txt: string): any | null {
  const limpo = txt.replace(/```(?:json)?/g, "").trim();
  for (let ini = limpo.indexOf("{"); ini >= 0; ini = limpo.indexOf("{", ini + 1)) {
    let prof = 0;
    let str = false;
    for (let i = ini; i < limpo.length; i++) {
      const c = limpo[i];
      if (str) {
        if (c === "\\") i++;
        else if (c === '"') str = false;
      } else if (c === '"') str = true;
      else if (c === "{") prof++;
      else if (c === "}" && --prof === 0) {
        try {
          return JSON.parse(limpo.slice(ini, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  return null;
}

function falaDe(txt: string): string {
  const j = extrairJson(txt);
  if (j?.fala) return String(j.fala);
  if (j?.ferramenta) return "";
  return txt.replace(/[{}"]/g, "").replace(/^\s*fala\s*:\s*/i, "").trim().slice(0, 400);
}

export async function pensar(texto: string, historico: Msg[] = []): Promise<Resposta> {
  try {
    const bruto = await chamar(montarPrompt(historico, texto));
    if (process.env.JARVIS_DEBUG) console.error("BRUTO1", bruto);
    const j = extrairJson(bruto);
    if (j?.ferramenta?.nome) {
      const r = await executarFerramenta(String(j.ferramenta.nome), j.ferramenta.args ?? {});
      const dados = r.contexto ?? r.fala;
      const segunda = await chamar(
        montarPrompt(historico, texto, `RESULTADO_DA_FERRAMENTA (use só isto, responda {"fala":"..."} sem pedir outra ferramenta):\n${String(dados).slice(0, 5000)}`),
      );
      const painel = j.ferramenta.nome === "buscar_estudo" ? undefined : r.painel;
      if (process.env.JARVIS_DEBUG) console.error("BRUTO2", segunda);
      return { fala: falaDe(segunda) || r.fala, painel, acaoPainel: undefined };
    }
    return { fala: falaDe(bruto) || "Não consegui formular uma resposta." };
  } catch (e) {
    return {
      fala: "Não consegui falar com a inteligência agora. Os comandos diretos, como agenda, tarefas e funil, continuam funcionando.",
      painel: { tipo: "texto", titulo: "IA indisponível", dados: { texto: (e as Error).message } },
    };
  }
}
