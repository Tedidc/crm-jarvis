# Jarvis — assistente de voz para o CRM

Você fala, ele responde em voz alta e mostra os dados na tela: funil, contas por
cidade, base instalada, agenda, tarefas e um app de estudos. Roda no seu
computador, com [Bun](https://bun.sh), sem framework no front-end.

## Como ligar

```bash
cd jarvis
cp .env.example .env      # preencha só o que quiser usar
bun server.ts             # abre em http://localhost:3010
```

1. Abra http://localhost:3010 no **Chrome** ou no **Edge** (os outros navegadores não têm reconhecimento de voz).
2. A tela abre em **modo espera**. Clique em "Clique para armar" (o navegador exige um clique para liberar microfone e áudio) e permita o microfone.
3. Diga **"Jarvis, ligar"**, aperte **J** ou clique na tela. Toca a abertura (~9 s) e ele já fica ouvindo.
4. Fale os pedidos, ou segure Espaço e digite no campo de baixo.
5. **"Jarvis, desligar"** ou **"modo espera"** encerra.

Para testar sem banco nem dados seus, aponte `BASE_JSON` para `../exemplos/base.exemplo.json`.

## O que dá para pedir

- "Abre minha agenda" / "agenda de amanhã" / "agenda da semana"
- "Minhas tarefas" / "tarefas de hoje"
- "Busca a cidade Vale Verde" (contas, base instalada, clientes e negócios da cidade)
- "Minha base instalada"
- "Clínicas com mais de dez anos sem atualização"
- "Abre o CRM" (precisa do CRM ligado na porta 3002)
- "Abre os estudos" e perguntas técnicas, respondidas com base nos arquivos do estudo
- Com uma tabela aberta: "filtra só os privados", "classe B", "mais de 8 anos", "ordena por valor", "limpa os filtros"
- "Fecha isso" fecha o painel

## Como funciona por dentro

```
navegador (public/)                       servidor Bun (server.ts)
 ├─ app.js     reconhecimento de voz  ──►  /api/chat
 ├─ orb.js     reator animado               ├─ router.ts  pedidos diretos, sem IA (rápido e de graça)
 ├─ hud.js     status e indicadores          └─ brain.ts   conversa livre: modelo local → Claude → reserva
 ├─ panels.js  tabelas com filtro/ordem          └─ tools.ts  ferramentas que a IA pode chamar
 ├─ boot.js    checklist de abertura        src/sources/
 └─ audio.js   trilha gerada no navegador    ├─ crm.ts       Postgres do CRM, ou base.json se o banco cair
                                              ├─ autobot.ts   tabelas por cidade a partir do base.json
                                              ├─ agenda.ts    Google Agenda (iCal secreto)
                                              ├─ ticktick.ts  TickTick Open API
                                              └─ estudos.ts   busca nos dados_*.js do app de estudos
```

**Regra principal: gastar pouco.** O `router.ts` entende os pedidos comuns por
palavras-chave e responde direto dos dados. A IA só entra em conversa livre ou em
perguntas sobre o estudo, e responde um JSON curto `{fala, painel?}`.

**Cadeia de cérebros:** [OpenJarvis](https://github.com/open-jarvis/OpenJarvis) com
`qwen2.5:7b-instruct` no Ollama (local, sem custo) → Claude Haiku pela CLI
(`claude -p --model haiku`) → um gateway compatível com OpenAI como reserva.
Se um cair, passa para o próximo.

## Configuração (`.env`)

| Variável | Para quê |
| --- | --- |
| `JARVIS_PORT` | Porta (padrão 3010) |
| `JARVIS_CEREBRO` | `openjarvis` (local) ou `claude` |
| `JARVIS_MODEL` | Modelo do Claude (padrão `haiku`) |
| `OPENJARVIS_URL` / `OLLAMA_URL` / `OPENJARVIS_MODEL` | Cérebro local |
| `FREELLMAPI_URL` / `FREELLMAPI_KEY` | Gateway de reserva |
| `TICKTICK_TOKEN`, `TICKTICK_PROJETOS`, `TICKTICK_PROJETOS_ESTUDO` | Tarefas e quais listas aparecem |
| `GOOGLE_CALENDAR_ICS_URL` | Agenda (endereço secreto iCal do Google Agenda) |
| `DATABASE_URL` | Banco do CRM (se vazio, usa o `.env` do CRM) |
| `BASE_JSON` | Arquivo de reserva com contas, cidades e negócios |
| `FORA_DO_FUNIL` | Regex de linhas que você quer esconder do funil |
| `ESTUDOS_URL` / `ESTUDOS_DIR` | App de estudos publicado e pasta com os `dados_*.js` |

O que não estiver configurado, o Jarvis avisa e continua funcionando.

## Voz

Por padrão ele fala com a voz do navegador. Há um servidor opcional de voz local
(XTTS-v2) em [`voz/`](voz/README.md).

## Música de abertura

Se existir `public/audio/abertura.mp3`, ele toca esse arquivo. Se não existir,
gera uma trilha original no próprio navegador.
