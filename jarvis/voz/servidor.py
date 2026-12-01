"""Servidor de voz do Jarvis: XTTS-v2 com a voz clonada de referencias/*.wav.
Roda so em 127.0.0.1:3011. Uso pessoal e privado, nada sai da maquina."""
import os, sys, io, re, time, json, hashlib, threading, warnings, glob
os.environ.setdefault("COQUI_TOS_AGREED", "1")  # licenca CPML do XTTS: uso nao comercial
warnings.filterwarnings("ignore")
import torch
os.add_dll_directory(os.path.join(os.path.dirname(torch.__file__), "lib"))
import numpy as np, soundfile as sf

AQUI = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(AQUI, "cache"); os.makedirs(CACHE, exist_ok=True)
REFS = sorted(glob.glob(os.path.join(AQUI, "referencias", "*.wav")))
LATENTES = os.path.join(AQUI, "latentes.pt")
SR = 24000
def _ler_env():
    try:
        for l in open(os.path.join(AQUI, "..", ".env"), encoding="utf-8"):
            l = l.strip()
            if l.startswith("VOZ_") and "=" in l:
                k, v = l.split("=", 1); os.environ.setdefault(k.strip(), v.strip())
    except OSError: pass
_ler_env()
def env(k, d): return type(d)(os.environ.get(k, d))
TEMP = env("VOZ_TEMPERATURA", 0.4)      # menor = mais calmo e estavel
VEL = env("VOZ_VELOCIDADE", 1.0)
TOPK = env("VOZ_TOP_K", 30)
TOPP = env("VOZ_TOP_P", 0.8)
REP = env("VOZ_REPETICAO", 5.0)
PORTA = env("VOZ_PORTA", 3011)
FP16 = env("VOZ_FP16", 1) == 1   # meia precisao: bem mais rapido na placa NVIDIA
VERSAO = "v2" if FP16 else "v1"

FIXAS = [
    "Bem-vindo de volta, senhor. Todos os sistemas online. Em que posso ajudar?",
    "Bem-vindo de volta, senhor. Sistemas online, com 1 ressalva. Em que posso ajudar?",
    "Bem-vindo de volta, senhor. Sistemas online, com 2 ressalvas. Em que posso ajudar?",
    "Bem-vindo de volta, senhor. Sistemas online, com 3 ressalvas. Em que posso ajudar?",
    "Entrando em modo de espera.",
    "Pronto, senhor.", "Fechado, senhor.", "Sim, senhor.", "À sua disposição, senhor.",
    "Não ouvi nada, senhor. Pode repetir?",
    "Não consegui falar com a inteligência agora. Os comandos diretos, como agenda, tarefas e funil, continuam funcionando.",
]

print("[voz] carregando XTTS-v2...", flush=True)
from TTS.tts.configs.xtts_config import XttsConfig
from TTS.tts.models.xtts import Xtts
from TTS.utils.manage import ModelManager
pasta = ModelManager().download_model("tts_models/multilingual/multi-dataset/xtts_v2")[0]
cfg = XttsConfig(); cfg.load_json(os.path.join(pasta, "config.json"))
modelo = Xtts.init_from_config(cfg)
modelo.load_checkpoint(cfg, checkpoint_dir=pasta, eval=True, use_deepspeed=False)
modelo.cuda()

def calcular_latentes():
    # Pre-calcula uma vez e guarda em disco; recalcula se as referencias mudarem.
    sig = [(os.path.basename(r), os.path.getsize(r)) for r in REFS]
    if os.path.exists(LATENTES):
        d = torch.load(LATENTES, map_location="cuda")
        if d.get("sig") == sig: return d["gpt"], d["spk"]
    print("[voz] calculando latentes do falante...", flush=True)
    gpt, spk = modelo.get_conditioning_latents(audio_path=REFS, gpt_cond_len=30, gpt_cond_chunk_len=6, max_ref_length=60)
    torch.save({"sig": sig, "gpt": gpt, "spk": spk}, LATENTES)
    return gpt, spk
GPT, SPK = calcular_latentes()
trava = threading.Lock()
print(f"[voz] pronto ({len(REFS)} referencias)", flush=True)

def dividir(texto):
    t = re.sub(r"\s+", " ", texto).strip()
    partes = re.split(r"(?<=[.!?;:])\s+", t)
    out, atual = [], ""
    for p in partes:
        if len(atual) + len(p) < 40 or (atual and len(atual) < 25):
            atual = (atual + " " + p).strip()
        else:
            if atual: out.append(atual)
            atual = p
    if atual: out.append(atual)
    final = []
    for p in out:  # XTTS-pt degrada acima de ~200 caracteres
        while len(p) > 200:
            c = p.rfind(",", 0, 200); c = c if c > 60 else p.rfind(" ", 0, 200)
            final.append(p[:c + 1].strip()); p = p[c + 1:].strip()
        if p: final.append(p)
    return final

def limpar(t):
    t = t.replace("&", " e ").replace("%", " por cento").replace("R$", "reais ")
    t = re.sub(r"[*_`#>|]", "", t)
    t = re.sub(r"\s*[-–—]\s*", ", ", t) if " - " in t or " — " in t else t
    return t

def trecho(texto, vel):
    h = hashlib.sha1(f"{VERSAO}|{TEMP}|{TOPK}|{TOPP}|{REP}|{vel}|{texto}".encode()).hexdigest()[:20]
    arq = os.path.join(CACHE, h + ".npy")
    if os.path.exists(arq): return np.load(arq)
    with trava, torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16, enabled=FP16):
        out = modelo.inference(limpar(texto), "pt", GPT, SPK, temperature=TEMP, top_k=TOPK, top_p=TOPP,
                               repetition_penalty=REP, length_penalty=1.0, speed=vel, enable_text_splitting=False)
    torch.cuda.empty_cache()  # devolve memoria da GPU (o Ollama divide a placa)
    w = np.asarray(out["wav"], dtype=np.float32)
    # corta silencio das pontas, deixa 60 ms
    ab = np.abs(w); idx = np.where(ab > 0.012)[0]
    if len(idx): w = w[max(0, idx[0] - int(.06 * SR)): idx[-1] + int(.12 * SR)]
    pico = float(np.max(np.abs(w))) or 1.0
    w = w * min(1.0, 0.89 / pico) if pico > 0.89 else w * (0.89 / pico if pico < 0.5 else 1.0)
    f = int(.015 * SR); w[:f] *= np.linspace(0, 1, f); w[-f:] *= np.linspace(1, 0, f)
    np.save(arq, w)
    return w

def sintetizar(texto, vel=None):
    vel = vel or VEL
    pausa = np.zeros(int(.12 * SR), dtype=np.float32)
    ws = []
    for p in dividir(texto):
        ws += [trecho(p, vel), pausa]
    return np.concatenate(ws[:-1]) if ws else np.zeros(SR // 10, dtype=np.float32)

def wav_bytes(w):
    b = io.BytesIO(); sf.write(b, w, SR, format="WAV", subtype="PCM_16"); return b.getvalue()

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3010", "http://127.0.0.1:3010"],
                   allow_methods=["*"], allow_headers=["*"])
class Pedido(BaseModel):
    texto: str
    velocidade: float | None = None

@app.get("/saude")
def saude():
    return {"ok": True, "motor": "xtts-v2", "gpu": torch.cuda.get_device_name(0), "referencias": len(REFS)}

@app.post("/falar")
def falar(p: Pedido):
    t0 = time.time()
    w = sintetizar(p.texto[:1500], p.velocidade)
    print(f"[voz] {len(p.texto)} car -> {len(w)/SR:.1f}s de audio em {time.time()-t0:.2f}s", flush=True)
    return Response(wav_bytes(w), media_type="audio/wav")

def pregerar():
    for f in FIXAS:
        try: sintetizar(f)
        except Exception as e: print("[voz] falha pre-gerar:", e, flush=True)
    print("[voz] falas fixas em cache", flush=True)
threading.Thread(target=pregerar, daemon=True).start()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=PORTA, log_level="warning")
