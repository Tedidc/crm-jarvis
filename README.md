# CRM de vendas B2B + Jarvis (assistente de voz)

Como montei um CRM para representante comercial de equipamentos de imagem médica
rodando **no próprio computador (Windows)**, com uma camada própria por cima:

- **Importação** de uma planilha/JSON de contas para o CRM, com campos sob medida
  (CNES, classe, potencial, base instalada…) e visões salvas.
- **Tradução pt-BR** da interface, feita por um script que extrai e substitui os textos.
- **Jarvis**: assistente de voz em pt-BR que mostra funil, cidades, agenda, tarefas
  e um app de estudos, gastando o mínimo de IA.

> Este repositório traz **só a estrutura e o código**. Nenhum cliente, contato,
> valor ou credencial real. A base em `exemplos/` é inventada.

## Arquitetura

```
                ┌──────────────── seu computador (Windows) ────────────────┐
                │                                                          │
 navegador ───► │  CRM web (Next.js) :3002 ──► API (NestJS) :3001          │
                │                                   │                      │
                │                                   ▼                      │
                │                        Postgres 18 no WSL (Ubuntu)       │
                │                                   ▲                      │
 voz/texto ───► │  Jarvis (Bun) :3010 ──────────────┘  (ou base.json)      │
                │     ├─ router: pedidos diretos, sem IA                   │
                │     ├─ cérebro: Ollama/OpenJarvis local → Claude Haiku   │
                │     ├─ voz local opcional (XTTS-v2) :3011                │
                │     └─ fontes: Google Agenda (iCal), TickTick, estudos   │
                └──────────────────────────────────────────────────────────┘
```

| Pasta | O que tem |
| --- | --- |
| [`jarvis/`](jarvis/README.md) | O assistente de voz (servidor Bun + front em JS puro) |
| [`scripts/`](scripts/) | Importação de contas, visões salvas e o `LIGAR_TUDO.bat` |
| [`traducao-ptbr/`](traducao-ptbr/) | Extrator/aplicador de tradução e o dicionário pt-BR |
| [`exemplos/`](exemplos/) | Base fictícia para testar sem dados reais |

## Instalação passo a passo

### 1. O CRM base

O CRM é o [trycompai/crm](https://github.com/trycompai/crm) (licença MIT), um CRM
open-source em que um agente de IA pesquisa e mantém os registros.

```bash
git clone https://github.com/trycompai/crm.git
cd crm
bun install
cp .env.example .env
```

### 2. Banco: Postgres no WSL em vez de Docker

O projeto sugere Docker, mas no Windows corporativo o Docker Desktop quebrava a cada
reinício. A saída foi rodar o Postgres direto no Ubuntu do WSL:

```bash
# no Ubuntu (WSL)
sudo apt install postgresql
sudo -u postgres createuser -s crm -P
sudo -u postgres createdb crm -O crm
```

No `.env` do CRM: `DATABASE_URL=postgresql://crm:SUA_SENHA@localhost:5432/crm`.
O Ubuntu desliga quando fica ocioso, por isso o `LIGAR_TUDO.bat` deixa um
`wsl -d Ubuntu -- sleep infinity` rodando.

Depois:

```bash
bun run db:migrate
```

### 3. Importar suas contas

Copie `scripts/importar-json.ts` e `scripts/criar-visoes.ts` para `packages/db/` do CRM e rode:

```bash
CRM_DONO_EMAIL=voce@exemplo.com bun packages/db/importar-json.ts caminho/da/base.json
bun packages/db/criar-visoes.ts
```

O formato do JSON está em [`exemplos/base.exemplo.json`](exemplos/base.exemplo.json)
(`contas`, `cid`, `base`, `clientes`, `gp`). `--limpar` apaga empresas, contatos e
negócios antes de importar.

### 4. Traduzir a interface

Copie os arquivos de `traducao-ptbr/` para a raiz do CRM e, de lá:

```bash
node traduzir.js extrair apps/app > novos.json   # lista os textos em inglês ainda sem tradução
node traduzir.js aplicar apps/app                # troca pelos textos do dicionario.json
```

### 5. Jarvis

Coloque a pasta `jarvis/` em `apps/jarvis` do CRM e siga o [README dele](jarvis/README.md).

### 6. Ligar tudo de uma vez

`scripts/LIGAR_TUDO.bat` (na raiz do CRM) sobe o banco, o CRM, o cérebro local,
a voz e o Jarvis, e abre o navegador.

## Decisões que valem contar

- **Nada sobre pessoas é chutado.** Só caixas institucionais viram contato; e-mail e
  telefone ficam na empresa.
- **IA só quando precisa.** Pedidos como "busca a cidade X" são resolvidos por
  palavras-chave, direto dos dados. A IA entra em conversa livre e em perguntas técnicas.
- **Tudo cai com elegância.** Banco fora → lê o `base.json`. Cérebro local fora → Claude.
  Voz local fora → voz do navegador. Integração sem token → o Jarvis avisa e segue.

## Licença

MIT. Veja [LICENSE](LICENSE).
