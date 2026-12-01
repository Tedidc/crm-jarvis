import { cidadesConhecidas } from "./sources/crm.ts";
import {
  ferramentaAgenda,
  ferramentaBase,
  ferramentaCidade,
  ferramentaCrm,
  ferramentaCrmApp,
  ferramentaEstudos,
  ferramentaParados,
  ferramentaTarefas,
} from "./tools.ts";
import { norm, type AcaoPainel, type Resposta } from "./util.ts";

export type Contexto = {
  tipo?: string;
  fonte?: string;
  chave?: string;
  filtros?: Record<string, any>;
  ordem?: { k: string; dir: string };
} | null;

const PALAVRAS_COMANDO = new Set(
  (
    "mostra mostre mostrar abre abra abrir me mim o a os as um uma de do da dos das em no na nos nas por favor pra para quero ver veja " +
    "fala falar sobre busca buscar busque procura procurar traz traga jarvis meu minha meus minhas e tem ha quais qual que " +
    "negocio negocios oportunidade oportunidades funil conta contas cliente clientes empresa empresas lead leads pipeline lista listar " +
    "todos todas cidade ai la melhores maiores principais tudo"
  ).split(" "),
);

const tem = (t: string, ...padroes: RegExp[]) => padroes.some((p) => p.test(t));

const NUMEROS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
  treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20,
};

export function numeroDe(s: string): number | null {
  if (/^\d+$/.test(s)) return Number(s);
  return NUMEROS[s] ?? null;
}

const ANOS = /(?:mais de|acima de|maior que|superior a|mais que|pelo menos|a partir de|passou de|passa de|com|de|acima|\+) (\d+|[a-z]+) anos?/;

function anosDe(t: string): number | null {
  const m = t.match(ANOS);
  if (!m) return null;
  return numeroDe(m[1]!);
}

function periodoDe(t: string): "hoje" | "amanha" | "semana" {
  if (/\bamanha\b/.test(t)) return "amanha";
  if (/\bsemana\b|\bproximos dias\b|\bsemanal\b/.test(t)) return "semana";
  return "hoje";
}

const CHAVES_ORDEM: [RegExp, string, "asc" | "desc"][] = [
  [/\bscore\b|\bpontuacao\b|\bnota\b/, "score", "desc"],
  [/\bvalor\b|\bpreco\b|\bplaca\b|\bpotencial\b/, "valor", "desc"],
  [/\bidade\b|\banos\b|\bantigo|\bvelho|\bparado/, "idade", "desc"],
  [/\bnome\b|\balfabet/, "nome", "asc"],
  [/\bcidade\b/, "cidade", "asc"],
  [/\bclasse\b/, "classe", "asc"],
];

function refinar(t: string, ctx: NonNullable<Contexto>, cidades: string[]): Resposta | null {
  const gatilho = /\b(filtra|filtre|filtrar|so|somente|apenas|ordena|ordene|ordenar|classifica|limpa|limpe|tira|remove|remova|sem filtro|mostra so|mostre so|acessiveis|travados|privados|publicos|mais de|acima de|classe [bcd])\b/;
  if (!gatilho.test(t)) return null;
  const acao: AcaoPainel = {};
  const partes: string[] = [];
  const filtros: Record<string, string | number> = {};

  if (/\b(limpa|limpe|limpar|tira|remove|remova|sem)\b.*\bfiltros?\b|\bmostra tudo\b|\btira (os )?filtros\b|\bvolta ao\b/.test(t)) {
    return { fala: "Filtros limpos. {n} linhas.", acaoPainel: { limpar: true } };
  }

  if (/\bprivad[oa]s?\b|\bparticular(es)?\b/.test(t)) (filtros.natureza = "privad"), partes.push("privados");
  else if (/\bpublic[oa]s?\b/.test(t)) (filtros.natureza = "public"), partes.push("públicos");
  else if (/\bfilantropic[oa]s?\b/.test(t)) (filtros.natureza = "filantrop"), partes.push("filantrópicos");

  if (/\bacessive(l|is)\b/.test(t)) (filtros.acesso = "acessivel"), partes.push("acessíveis");
  else if (/\btravad[oa]s?\b|\bbloquead[oa]s?\b/.test(t)) (filtros.acesso = "travado"), partes.push("travados");

  const cl = t.match(/\bclasse ([bcd])\b/);
  if (cl) (filtros.classe = cl[1]!.toUpperCase()), partes.push(`classe ${cl[1]!.toUpperCase()}`);

  if (/\bso (as |os )?contas\b|\bsomente (as )?contas\b/.test(t)) (filtros.tipo = "conta"), partes.push("contas");
  else if (/\bbase instalada\b/.test(t) && ctx.fonte === "cidade") (filtros.tipo = "base"), partes.push("base instalada");
  else if (/\b(so|somente|apenas) (os )?clientes\b/.test(t)) (filtros.tipo = "cliente"), partes.push("clientes");
  else if (/\b(so|somente|apenas) (os )?negocios\b/.test(t)) (filtros.tipo = "negocio"), partes.push("negócios");

  const anos = anosDe(t);
  if (anos != null && /\bmais de|acima de|maior|superior|passou|pelo menos|a partir/.test(t)) {
    filtros.idadeMin = anos;
    partes.push(`mais de ${anos} anos`);
  }

  if (ctx.fonte !== "cidade") {
    const cheio = ` ${t} `;
    const c = cidades.filter((x) => cheio.includes(` ${norm(x)} `)).sort((a, b) => b.length - a.length)[0];
    if (c) (filtros.cidade = norm(c)), partes.push(`de ${c}`);
  }

  if (Object.keys(filtros).length) acao.filtros = filtros;

  if (/\bordena|\bordene|\bclassifica|\bpor ordem|\bde ordem/.test(t)) {
    for (const [re, k, padrao] of CHAVES_ORDEM) {
      if (re.test(t.replace(/^.*\b(ordena|ordene|ordenar|classifica|ordem)\b/, ""))) {
        let dir = padrao;
        if (/\bcrescente\b|\bmenor\b|\bmais novo|\bmais baixo|\bde a a z\b/.test(t)) dir = "asc";
        if (/\bdecrescente\b|\bmaior\b|\bmais velho|\bmais antigo|\bmais alto/.test(t)) dir = "desc";
        acao.ordem = { k, dir };
        partes.push(`ordenado por ${k === "idade" ? "idade" : k}`);
        break;
      }
    }
  }

  if (!acao.filtros && !acao.ordem) {
    const m = t.match(/\b(?:filtra|filtre|filtrar|procura|procure|busca)\b (?:por |pelo |pela |isso |aqui )?(.+)$/);
    if (m && m[1] && !/^(os|as|so)\b/.test(m[1])) {
      acao.texto = m[1];
      partes.push(`texto "${m[1]}"`);
    }
  }

  if (!acao.filtros && !acao.ordem && acao.texto == null) return null;
  return { fala: `Pronto, ${partes.join(", ")}. {n} linhas.`, acaoPainel: acao };
}

export async function rotear(texto: string, contexto: Contexto = null): Promise<Resposta | null> {
  const t = norm(texto);
  if (!t) return { fala: "Não ouvi nada, senhor. Pode repetir?" };

  if (tem(t, /^(jarvis )?(fecha|fechar|feche|esconde|esconder|some|limpa)( isso| esse| o| a| tudo| painel| aqui)*( painel| card| janela)?$/, /\bfecha (isso|o painel|o card|a janela)\b/)) {
    return { fala: "Fechado, senhor.", fechar: true };
  }

  if (tem(t, /^(oi|ola|e ai|bom dia|boa tarde|boa noite)( jarvis)?$/, /^jarvis$/)) {
    const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hourCycle: "h23", timeZone: "America/Sao_Paulo" }).format(new Date()));
    const saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
    return { fala: `${saud}, senhor. Posso mostrar a agenda, as tarefas, o funil, o CRM ou os estudos.` };
  }

  const anos = anosDe(t);
  if (anos != null && (tem(t, /\bsem atualiz/, /\bparad[oa]s?\b/, /\bdefasad/, /\bdesatualizad/, /\bsem trocar\b/, /\bsem renovar\b/) || (!contexto && tem(t, /\b(clinicas?|hospitais|hospital|clientes?|equipamentos?)\b/) && /\bmais de|acima de|maior que|superior|passou/.test(t)))) {
    return ferramentaParados(anos);
  }

  const cidades = await cidadesConhecidas();

  if (contexto?.tipo === "tabela") {
    const r = refinar(t, contexto, cidades);
    if (r) return r;
  }

  if (tem(t, /\bbase instalada\b/, /\bminha base\b/, /\bequipamentos instalados\b/, /\bparque instalado\b/)) {
    return ferramentaBase();
  }

  if (tem(t, /\bcrm\b/) && t.split(" ").length <= 6) return ferramentaCrmApp();

  if (tem(t, /\bagenda\b/, /\bcompromissos?\b/, /\breunio(es|)\b/, /\bcalendario\b/) && !tem(t, /\bestud/)) {
    return ferramentaAgenda({ periodo: periodoDe(t) });
  }

  if (tem(t, /\bestud(o|os|ar|ei)\b/, /\bmaterias?\b/) && t.split(" ").length <= 5) {
    return ferramentaEstudos();
  }

  if (tem(t, /\btarefas?\b/, /\bticktick\b/, /\bpendencias?\b/, /\bto ?do\b/, /\bo que (eu )?(tenho|preciso|falta) (fazer|pra fazer|para fazer)\b/, /\bafazeres\b/)) {
    return ferramentaTarefas({ ate: /\bhoje\b/.test(t) ? "hoje" : /\bsemana\b/.test(t) ? "semana" : undefined });
  }

  const crmPalavras =
    /\b(negocios?|oportunidades?|funil|pipeline|hospital|hospitais|clinicas?|clientes?|contas?|empresas?|leads?|mamografo|mamografos|mamografia|raio ?x|radiologia|santa casa|cidade)\b/;
  const cheio = ` ${t} `;
  const cidade = cidades.filter((c) => cheio.includes(` ${norm(c)} `)).sort((a, b) => b.length - a.length)[0];

  if (cidade || tem(t, crmPalavras)) {
    const livres = t.split(" ").filter((w) => !PALAVRAS_COMANDO.has(w));
    let restante = livres;
    if (cidade) {
      const nc = new Set(norm(cidade).split(" "));
      restante = livres.filter((w) => !nc.has(w));
    }
    const tipo = ["hospital", "hospitais", "clinica", "clinicas", "santa", "casa"].filter((w) => t.split(" ").includes(w));
    const sobra = restante.filter((w) => !["raio", "x", "rx", "mamografia", "mamografo", "mamografos", "radiologia", "aberto", "abertos", "travados", "tem"].includes(w));

    if (cidade) {
      const util = sobra.filter((w) => !["hospital", "hospitais", "clinica", "clinicas"].includes(w));
      return util.length ? ferramentaCrm({ cidade, termos: util }) : ferramentaCidade(cidade);
    }

    const lugar = t.match(/\b(?:em|de|do|da|para|na|no|cidade) ((?:[a-z]+ ?){1,4})$/)?.[1]?.trim();
    const ehLugar =
      lugar &&
      !/^(hospital|clinica|santa|casa)/.test(lugar) &&
      /\b(negocios?|oportunidades?|funil|leads?|clientes?|contas?|cidade)\b/.test(t) &&
      sobra.length === lugar.split(" ").length;
    if (ehLugar) {
      const bonito = lugar!.replace(/\b\w/g, (c) => c.toUpperCase());
      return { fala: `Não tenho ${bonito} na base do território, então não há negócios lá. Deseja que eu mostre outra cidade, senhor?` };
    }

    const base = tipo.includes("santa") ? ["santa", "casa", ...sobra] : tipo.length ? [tipo[0]!.replace("hospitais", "hospital").replace(/s$/, ""), ...sobra] : sobra;
    return ferramentaCrm({ termos: base.length ? base : undefined });
  }

  return null;
}
