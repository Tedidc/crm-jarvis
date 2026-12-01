# Voz local do Jarvis (opcional)

Servidor de síntese de voz com [XTTS-v2](https://huggingface.co/coqui/XTTS-v2),
rodando no seu computador (placa NVIDIA recomendada). Nada vai para a internet.

> **Licença do modelo:** o XTTS-v2 usa a Coqui Public Model License, que **não permite
> uso comercial**. Só clone vozes que você tem direito de usar.

Este repositório **não traz nenhuma voz**: você coloca as suas referências.

## Instalar

```bash
cd jarvis/voz
py -3.11 -m venv .venv
.venv\Scripts\pip install torch==2.6.0 --index-url https://download.pytorch.org/whl/cu124
.venv\Scripts\pip install -r requirements.txt
```

## Preparar a voz

1. Crie a pasta `referencias/` e coloque 3 a 4 arquivos `.wav` de 6 a 15 segundos,
   só fala (sem música), 24 kHz mono.
2. Ligue com `ligar_voz.bat`. Na primeira vez ele baixa o modelo, calcula
   `latentes.pt` (a "impressão digital" da voz) e guarda.

Teste: http://127.0.0.1:3011/saude. `POST /falar` com `{"texto":"..."}` devolve um WAV.

## Ajustes

No `.env` do Jarvis: `VOZ_TEMPERATURA` (menor = mais calmo, 0.3 a 0.7) e
`VOZ_VELOCIDADE` (0.9 mais pausado). Mudou? Apague `cache/` e reinicie.

Se o servidor de voz estiver desligado, o Jarvis usa a voz do navegador.
