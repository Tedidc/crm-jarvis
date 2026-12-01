import { buscar, historicoDe } from "./sources/crm.ts";
import { listarAgenda, type Periodo } from "./sources/agenda.ts";
import { listarTarefas } from "./sources/ticktick.ts";
import { APP_ESTUDOS, buscarEstudoMultiplo } from "./sources/estudos.ts";
import { tabelaBase, tabelaCidade, tabelaParados } from "./sources/autobot.ts";
import { FonteErro, brl, falaValor, type Resposta } from "./util.ts";

function amigavel(e: unknown): Resposta {
  if (e instanceof FonteErro) return { fala: e.message };
  return { fala: `Não consegui buscar isso agora: ${(e as Error)?.message ?? "erro desconhecido"}.` };
}

export async function ferramentaCrm(args: { cidade?: string; termos?: string[]; cidadeCitada?: string }): Promise<Resposta> {
  try {
    const r = await buscar({ cidade: args.cidade, termos: args.termos, limite: 15 });
    const lugar = args.cidade ?? args.cidadeCitada;
    if (!r.total) {
      if (args.termos?.length) return { fala: `Não achei nenhuma conta com ${args.termos.join(" ")} na base do funil.` };
      return {
        fala: `Não tenho negócios${lugar ? " em " + lugar : ""} na base do funil de raio-X e mamografia.`,
      };
    }
    if (args.termos?.length && r.total === 1) {
      const i = r.itens[0]!;
      const hist = await historicoDe(i.nome);
      const campos: [string, string][] = [
        ["Cidade", i.cidade],
        ["Natureza", i.natureza ?? "-"],
        ["Etapa", i.etapa],
        ["Valor", brl(i.valor)],
        ["Pontuação", i.score != null ? String(i.score) : "-"],
        ["Próxima ação", i.acao ?? "-"],
        ["Raio-X / Mamógrafos", `${i.rx ?? "-"} / ${i.mamo ?? "-"}`],
        ["Telefone", i.tel ?? "-"],
        ["E-mail", i.mail ?? "-"],
      ];
      if (i.motivo) campos.push(["Motivo", i.motivo]);
      const partes = [`${i.nome}, em ${i.cidade}.`];
      if (i.valor) partes.push(`Oportunidade de ${falaValor(i.valor)}${i.bloqueado ? ", mas travada" : ""}.`);
      if (i.acao) partes.push(`Próxima ação: ${i.acao.replace(/^\d+\.\s*/, "")}.`);
      return {
        fala: partes.join(" "),
        painel: {
          tipo: "crm_empresa",
          titulo: i.nome,
          dados: {
            nome: i.nome,
            subtitulo: `${i.cidade} · ${i.etapa}`,
            campos,
            historico: hist.map((h) => `${h.data} · ${h.resultado} · ${h.produto ?? ""} · ${brl(h.valor)}`),
          },
        },
      };
    }
    const livres = r.itens.filter((i) => !i.bloqueado);
    const maior = livres.sort((a, b) => (b.valor ?? 0) - (a.valor ?? 0))[0];
    const titulo = args.termos?.length ? `Contas: ${args.termos.join(" ")}` : lugar ? `Negócios em ${lugar}` : "Melhores oportunidades";
    const fala =
      `Senhor, encontrei ${r.total} ${r.total === 1 ? "negócio" : "negócios"}${lugar ? " em " + lugar : ""}, somando ${falaValor(r.soma)} fora os travados.` +
      (maior ? ` O maior é ${maior.nome}, de ${falaValor(maior.valor ?? 0)}.` : "");
    return {
      fala,
      painel: {
        tipo: "crm_lista",
        titulo,
        dados: {
          resumo: `${r.total} registros · ${brl(r.soma)} em aberto · fonte: ${r.fonte}`,
          colunas: ["Conta", "Cidade", "Etapa", "Valor", "Pont."],
          linhas: r.itens
            .sort((a, b) => Number(a.bloqueado) - Number(b.bloqueado) || (b.score ?? 0) - (a.score ?? 0))
            .map((i) => [i.nome, i.cidade, i.etapa, brl(i.valor), i.score ?? "-"]),
        },
      },
    };
  } catch (e) {
    return amigavel(e);
  }
}

export async function ferramentaTarefas(args: { ate?: "hoje" | "semana"; estudos?: boolean } = {}): Promise<Resposta> {
  try {
    const t = await listarTarefas(args);
    if (!t.length) return { fala: "O senhor não tem tarefas abertas nesses projetos. Dia livre." };
    const atrasadas = t.filter((x) => x.atrasada).length;
    const fala =
      `Você tem ${t.length} ${t.length === 1 ? "tarefa aberta" : "tarefas abertas"}` +
      (atrasadas ? `, ${atrasadas} atrasada${atrasadas > 1 ? "s" : ""}` : "") +
      `. A primeira é: ${t[0]!.titulo}.`;
    return {
      fala,
      painel: {
        tipo: "tarefas",
        titulo: args.ate === "hoje" ? "Tarefas de hoje" : "Tarefas",
        dados: {
          itens: t.slice(0, 20).map((x) => ({
            titulo: x.titulo,
            projeto: x.projeto,
            prazo: x.prazo ? x.prazo.split("-").reverse().slice(0, 2).join("/") : null,
            prioridade: x.prioridade,
            atrasada: x.atrasada,
          })),
          total: t.length,
        },
      },
    };
  } catch (e) {
    return amigavel(e);
  }
}

const NOME_PERIODO: Record<Periodo, string> = { hoje: "hoje", amanha: "amanhã", semana: "nesta semana" };

export async function ferramentaAgenda(args: { periodo?: Periodo } = {}): Promise<Resposta> {
  const periodo = args.periodo ?? "hoje";
  try {
    const ev = await listarAgenda(periodo);
    if (!ev.length) return { fala: `Sua agenda está livre ${NOME_PERIODO[periodo]}.` };
    const primeiro = ev[0]!;
    const quando = primeiro.diaInteiro ? "o dia todo" : `às ${primeiro.inicio.replace(":00", "")}${primeiro.inicio.endsWith(":00") ? " horas" : ""}`;
    return {
      fala:
        `Você tem ${ev.length} ${ev.length === 1 ? "compromisso" : "compromissos"} ${NOME_PERIODO[periodo]}. ` +
        `O primeiro é ${primeiro.titulo}, ${periodo === "semana" ? `dia ${primeiro.data}, ` : ""}${quando}.`,
      painel: {
        tipo: "agenda",
        titulo: `Agenda ${NOME_PERIODO[periodo]}`,
        dados: {
          periodo: NOME_PERIODO[periodo],
          eventos: ev.map((e) => ({
            titulo: e.titulo,
            local: e.local,
            data: e.data,
            inicio: e.inicio,
            fim: e.fim,
            diaInteiro: e.diaInteiro,
          })),
        },
      },
    };
  } catch (e) {
    return amigavel(e);
  }
}

async function bloqueioIframe(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { method: "GET", signal: AbortSignal.timeout(4000) });
    const xfo = r.headers.get("x-frame-options");
    const csp = r.headers.get("content-security-policy") ?? "";
    return !!xfo || /frame-ancestors/i.test(csp);
  } catch {
    return false;
  }
}

export async function ferramentaEstudos(): Promise<Resposta> {
  const bloqueado = await bloqueioIframe(APP_ESTUDOS);
  return {
    fala: "Abrindo os estudos, senhor. Pode me perguntar sobre qualquer produto ou objeção.",
    painel: {
      tipo: "app",
      titulo: "Estudos",
      dados: { url: APP_ESTUDOS, bloqueado, nota: "Se a tela não carregar, use o botão para abrir em nova aba." },
    },
  };
}

export async function ferramentaBuscarEstudo(args: { termo?: string }): Promise<Resposta & { contexto?: string }> {
  try {
    const achados = buscarEstudoMultiplo(String(args.termo ?? ""));
    if (!achados.length) return { fala: "Não encontrei isso nos estudos, senhor.", contexto: "nenhum resultado" };
    return {
      fala: `Achei ${achados.length} trechos nos estudos: ${achados.map((a) => a.titulo).join("; ")}.`,
      contexto: achados.map((a) => `[${a.fonte}] ${a.titulo}: ${a.trecho}`).join("\n\n"),
      painel: {
        tipo: "texto",
        titulo: `Estudos: ${args.termo}`,
        dados: { blocos: achados.map((a) => ({ titulo: `${a.titulo} (${a.fonte})`, texto: a.trecho })) },
      },
    };
  } catch (e) {
    return amigavel(e);
  }
}

export async function ferramentaCrmApp(): Promise<Resposta> {
  const url = process.env.CRM_APP_URL || "http://localhost:3002";
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "manual" });
    void r;
  } catch {
    return {
      fala: "O CRM não está no ar na porta 3002, senhor. Ligue o CRM e peça de novo.",
      painel: {
        tipo: "texto",
        titulo: "CRM fora do ar",
        dados: { texto: `Não consegui falar com ${url}. Suba o app do CRM (porta 3002) e peça "abre o CRM" outra vez.` },
      },
    };
  }
  return {
    fala: "Abrindo o CRM, senhor.",
    painel: { tipo: "app", titulo: "CRM", dados: { url, bloqueado: false, nota: "Se a tela não carregar, use o botão para abrir em nova aba." } },
  };
}

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;

export async function ferramentaCidade(nome: string): Promise<Resposta> {
  try {
    const t = tabelaCidade(nome);
    if (!t) return { fala: `Não achei ${nome} na base do território.` };
    const por = (tipo: string) => t.linhas.filter((l) => l.tipo === tipo).length;
    const contas = t.linhas.filter((l) => l.tipo === "Conta" && l.acesso === "Acessível");
    const valor = contas.reduce((s, l) => s + (l.valor ?? 0), 0);
    return {
      fala:
        `${t.chave} tem ${plural(por("Conta"), "estabelecimento mapeado", "estabelecimentos mapeados")}, ` +
        `${plural(por("Base instalada"), "equipamento na base instalada", "equipamentos na base instalada")} e ${plural(por("Cliente"), "cliente", "clientes")}.` +
        (valor ? ` Há ${falaValor(valor)} em oportunidades acessíveis.` : ""),
      painel: { tipo: "tabela", titulo: t.chave, dados: t },
    };
  } catch (e) {
    return amigavel(e);
  }
}

export async function ferramentaBase(): Promise<Resposta> {
  try {
    const t = tabelaBase();
    return {
      fala: `Sua base instalada tem ${t.linhas.length} equipamentos. ${t.kpis[2]![1]} deles com mais de dez anos. Posso filtrar por cidade ou idade.`,
      painel: { tipo: "tabela", titulo: "Base instalada", dados: t },
    };
  } catch (e) {
    return amigavel(e);
  }
}

export async function ferramentaParados(anos: number): Promise<Resposta> {
  try {
    const r = tabelaParados(anos);
    if (!r.tabela.linhas.length) return { fala: `Não achei ninguém com mais de ${anos} anos sem atualização.` };
    return {
      fala:
        `Achei ${plural(r.distintos, "estabelecimento", "estabelecimentos")} com mais de ${anos} anos sem atualização: ` +
        `${plural(r.cli, "cliente parado", "clientes parados")} e ${plural(r.base, "equipamento", "equipamentos")} da base instalada. ` +
        (r.valor ? `O potencial em troca de placa é de ${falaValor(r.valor)}.` : ""),
      painel: { tipo: "tabela", titulo: `Mais de ${anos} anos sem atualizar`, dados: r.tabela },
    };
  } catch (e) {
    return amigavel(e);
  }
}

export async function executarFerramenta(nome: string, args: any): Promise<Resposta & { contexto?: string }> {
  switch (nome) {
    case "buscar_crm":
      if (args?.cidade && !args?.nome) return ferramentaCidade(String(args.cidade));
      return ferramentaCrm({ cidade: args?.cidade, termos: args?.nome ? String(args.nome).toLowerCase().split(/\s+/).filter(Boolean) : undefined });
    case "tarefas":
      return ferramentaTarefas({ ate: args?.ate });
    case "agenda":
      return ferramentaAgenda({ periodo: args?.periodo });
    case "estudos":
      return ferramentaEstudos();
    case "buscar_estudo":
      return ferramentaBuscarEstudo({ termo: args?.termo });
    default:
      return { fala: "Ferramenta desconhecida." };
  }
}
