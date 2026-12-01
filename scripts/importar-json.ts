import { readFileSync } from "node:fs";
import { db } from "./src/client";

const LIMPAR = process.argv.includes("--limpar");
const MOEDA = "BRL";
const RAIZ = process.argv.find((a) => a.endsWith(".json")) ?? "./base.json";

type Conta = {
	cnes: number | null;
	nome: string;
	fant: string | null;
	cid: string;
	meso: string | null;
	micro: string | null;
	sc: number | null;
	cls: string | null;
	bal: string | null;
	nat: string | null;
	bloq: boolean;
	acao: string | null;
	vacao: number | null;
	rx: number | null;
	ma: number | null;
	pr: number | null;
	kon: number | null;
	idade: number | null;
	em: number | null;
	pot: number | null;
	tel: string | null;
	mail: string | null;
	mot: string | null;
};

type Gp = {
	data: string;
	res: string;
	cli: string;
	cid: string;
	prod: string | null;
	val: number | null;
	nat: string | null;
	orig: string | null;
};

const D = JSON.parse(readFileSync(RAIZ, "utf8")) as {
	contas: Conta[];
	gp: Gp[];
};

const norm = (s: string) =>
	s
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toUpperCase()
		.replace(/[^A-Z0-9]+/g, " ")
		.trim();

const titulo = (s: string) =>
	s
		.toLocaleLowerCase("pt-BR")
		.replace(/(^|[\s('/-])([a-zà-ÿ])/g, (_m, a, b) => a + b.toLocaleUpperCase("pt-BR"))
		.replace(/\b(De|Da|Do|Das|Dos|E)\b/g, (m) => m.toLocaleLowerCase("pt-BR"));

const brl = (n: number) =>
	n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });


async function limparDemo() {
	const demo = await db.user.findMany({
		where: { email: { endsWith: "@trycomp.ai" } },
		select: { id: true },
	});
	const ids = demo.map((u) => u.id);

	const [d, c, e] = await db.$transaction([
		db.deal.deleteMany({}),
		db.contact.deleteMany({}),
		db.company.deleteMany({}),
	]);
	console.log(`  apagados: ${d.count} deals, ${c.count} contatos, ${e.count} empresas`);

	if (ids.length) {
		await db.user.deleteMany({ where: { id: { in: ids } } });
		console.log(`  apagados: ${ids.length} usuarios de demonstracao`);
	}
}


async function donoDaCarteira() {
	const email = process.env.CRM_DONO_EMAIL || "voce@exemplo.com";
	const achado = await db.user.findFirst({ where: { email } });
	if (achado) return achado;

	console.log(`  criando usuario ${email} (o login Google vai se ligar a ele)`);
	return db.user.create({
		data: { id: "dono", name: process.env.CRM_DONO_NOME || "Dono do CRM", email, emailVerified: true },
	});
}


type DefCampo = {
	key: string;
	label: string;
	type: "TEXT" | "NUMBER" | "SELECT" | "CHECKBOX";
	opcoes?: string[];
	tabela?: boolean;
	filtro?: boolean;
	brief?: string;
};

function definicoes(contas: Conta[]): DefCampo[] {
	const distintos = (f: (c: Conta) => string | null | undefined) =>
		[...new Set(contas.map(f).filter((v): v is string => Boolean(v)))].sort();

	return [
		{ key: "cnes", label: "CNES", type: "TEXT", brief: "Codigo do estabelecimento no CNES." },
		{
			key: "classe",
			label: "Classe",
			type: "SELECT",
			opcoes: distintos((c) => c.cls),
			tabela: true,
			filtro: true,
		},
		{ key: "balde", label: "Balde", type: "SELECT", opcoes: distintos((c) => c.bal), filtro: true },
		{
			key: "natureza",
			label: "Natureza",
			type: "SELECT",
			opcoes: distintos((c) => c.nat),
			filtro: true,
		},
		{ key: "meso", label: "Mesorregiao", type: "SELECT", opcoes: distintos((c) => c.meso), filtro: true },
		{ key: "micro", label: "Microrregiao", type: "SELECT", opcoes: distintos((c) => c.micro), filtro: true },
		{ key: "score", label: "Score", type: "NUMBER", tabela: true, filtro: true },
		{ key: "rx", label: "Raio-X instalados", type: "NUMBER", tabela: true },
		{ key: "mamografos", label: "Mamografos", type: "NUMBER" },
		{ key: "processadoras", label: "Processadoras de filme", type: "NUMBER" },
		{ key: "marca", label: "Equipamentos da marca", type: "NUMBER", tabela: true },
		{ key: "idade_parque", label: "Idade do parque (anos)", type: "NUMBER" },
		{ key: "potencial", label: "Potencial (R$)", type: "NUMBER", tabela: true, filtro: true },
		{ key: "emenda", label: "Emenda parlamentar (R$)", type: "NUMBER" },
		{ key: "bloqueado", label: "Bloqueado por licitacao", type: "CHECKBOX", filtro: true },
	];
}

async function criarCampos(defs: DefCampo[]) {
	const mapa = new Map<string, { id: string; opcoes: Map<string, string> }>();

	for (const [i, def] of defs.entries()) {
		const campo = await db.fieldDefinition.upsert({
			where: { entity_key: { entity: "COMPANY", key: def.key } },
			update: { label: def.label, type: def.type, agentBrief: def.brief ?? null },
			create: {
				entity: "COMPANY",
				key: def.key,
				label: def.label,
				type: def.type,
				agentFilled: false,
				agentBrief: def.brief ?? null,
				showOnSheet: true,
				showOnTable: def.tabela ?? false,
				showOnFilter: def.filtro ?? false,
				position: 100 + i,
			},
		});

		const opcoes = new Map<string, string>();
		for (const [j, rotulo] of (def.opcoes ?? []).entries()) {
			const existe = await db.fieldOption.findFirst({
				where: { fieldId: campo.id, label: rotulo },
			});
			const op =
				existe ??
				(await db.fieldOption.create({
					data: { fieldId: campo.id, label: rotulo, position: j },
				}));
			opcoes.set(rotulo, op.id);
		}

		mapa.set(def.key, { id: campo.id, opcoes });
	}

	return mapa;
}


async function importarContas(
	contas: Conta[],
	campos: Awaited<ReturnType<typeof criarCampos>>,
	donoId: string,
) {
	const porNome = new Map<string, string>();
	let novas = 0;
	let negocios = 0;
	let valorFunil = 0;

	for (const c of contas) {
		const nome = titulo(c.fant?.trim() || c.nome.trim());
		const chave = norm(nome) + "|" + norm(c.cid);

		const existente = await db.company.findFirst({
			where: { name: nome, city: c.cid, archivedAt: null },
			select: { id: true },
		});

		const empresa =
			existente ??
			(await db.company.create({
				data: {
					name: nome,
					city: c.cid,
					stateCode: "MG",
					country: "Brasil",
					countryCode: "BR",
					industry: "Saude",
					subIndustry: "Diagnostico por imagem",
					phone: c.tel?.trim() || null,
					email: c.mail?.trim().toLowerCase() || null,
					description: c.mot?.trim() || null,
					ownerId: donoId,
					source: "IMPORT",
					enrichmentStatus: "PENDING",
				},
				select: { id: true },
			}));

		if (!existente) novas++;
		porNome.set(chave, empresa.id);
		porNome.set(norm(nome), empresa.id);
		if (c.fant) porNome.set(norm(c.nome), empresa.id);

		const valores: {
			key: string;
			text?: string;
			number?: number;
			bool?: boolean;
			rotulo?: string;
		}[] = [
			{ key: "cnes", text: c.cnes ? String(c.cnes) : undefined },
			{ key: "classe", rotulo: c.cls ?? undefined },
			{ key: "balde", rotulo: c.bal ?? undefined },
			{ key: "natureza", rotulo: c.nat ?? undefined },
			{ key: "meso", rotulo: c.meso ?? undefined },
			{ key: "micro", rotulo: c.micro ?? undefined },
			{ key: "score", number: c.sc ?? undefined },
			{ key: "rx", number: c.rx ?? undefined },
			{ key: "mamografos", number: c.ma ?? undefined },
			{ key: "processadoras", number: c.pr ?? undefined },
			{ key: "marca", number: c.kon ?? undefined },
			{ key: "idade_parque", number: c.idade ?? undefined },
			{ key: "potencial", number: c.pot ?? undefined },
			{ key: "emenda", number: c.em ?? undefined },
			{ key: "bloqueado", bool: c.bloq },
		];

		for (const v of valores) {
			const campo = campos.get(v.key);
			if (!campo) continue;
			const optionId = v.rotulo ? (campo.opcoes.get(v.rotulo) ?? null) : null;
			if (
				v.text === undefined &&
				v.number === undefined &&
				v.bool === undefined &&
				!optionId
			) {
				continue;
			}

			await db.fieldValue.upsert({
				where: { fieldId_companyId: { fieldId: campo.id, companyId: empresa.id } },
				update: {
					text: v.text ?? null,
					number: v.number ?? null,
					bool: v.bool ?? null,
					optionId,
				},
				create: {
					fieldId: campo.id,
					companyId: empresa.id,
					text: v.text ?? null,
					number: v.number ?? null,
					bool: v.bool ?? null,
					optionId,
				},
			});
		}

		if (c.vacao && c.vacao > 0 && c.acao) {
			const nomeNegocio = c.acao.replace(/^\d+\.\s*/, "");
			const jaTem = await db.deal.findFirst({
				where: { companyId: empresa.id, name: nomeNegocio, archivedAt: null },
				select: { id: true },
			});
			if (!jaTem) {
				await db.deal.create({
					data: {
						name: nomeNegocio,
						description: c.mot?.trim() || null,
						companyId: empresa.id,
						ownerId: donoId,
						stage: c.bloq ? "UNQUALIFIED_TO_BUY" : "QUALIFIED_TO_BUY",
						amount: c.vacao,
						currency: MOEDA,
					},
				});
				negocios++;
				valorFunil += c.vacao;
			}
		}
	}

	return { novas, negocios, valorFunil, porNome };
}


async function importarGp(gp: Gp[], porNome: Map<string, string>, donoId: string) {
	let criados = 0;
	let semEmpresa = 0;

	for (const g of gp) {
		const chave = norm(g.cli);
		let empresaId = porNome.get(chave) ?? porNome.get(chave + "|" + norm(g.cid));

		if (!empresaId) {
			for (const [k, v] of porNome) {
				if (k.startsWith(chave) || chave.startsWith(k)) {
					empresaId = v;
					break;
				}
			}
		}

		if (!empresaId) {
			const nova = await db.company.create({
				data: {
					name: titulo(g.cli),
					city: titulo(g.cid),
					stateCode: "MG",
					country: "Brasil",
					countryCode: "BR",
					industry: "Saude",
					subIndustry: "Diagnostico por imagem",
					ownerId: donoId,
					source: "IMPORT",
				},
				select: { id: true },
			});
			empresaId = nova.id;
			porNome.set(chave, nova.id);
			semEmpresa++;
		}

		const [dia, mes, ano] = g.data.split("/").map(Number);
		const fechado = new Date(Date.UTC(ano, mes - 1, dia));
		const ganho = g.res === "Ganho";
		const nome = g.prod?.trim() || (ganho ? "Venda" : "Oportunidade");

		const jaTem = await db.deal.findFirst({
			where: { companyId: empresaId, name: nome, closedAt: fechado },
			select: { id: true },
		});
		if (jaTem) continue;

		await db.deal.create({
			data: {
				name: nome,
				description: `${g.res} — origem ${g.orig ?? "nao informada"}`,
				companyId: empresaId,
				ownerId: donoId,
				stage: ganho ? "CLOSED_WON" : "CLOSED_LOST",
				stageChangedAt: fechado,
				closedAt: fechado,
				closedReason: g.res,
				amount: g.val ?? null,
				currency: MOEDA,
			},
		});
		criados++;
	}

	return { criados, semEmpresa };
}


console.log("");
console.log("AUTOBOT -> CRM");
console.log("==============");

if (LIMPAR) {
	console.log("");
	console.log("Limpando a base de demonstracao...");
	await limparDemo();
}

const dono = await donoDaCarteira();
console.log("");
console.log(`Dono da carteira: ${dono.name} <${dono.email}>`);

console.log("");
console.log("Criando campos personalizados...");
const defs = definicoes(D.contas);
const campos = await criarCampos(defs);
console.log(`  ${campos.size} campos prontos`);

console.log("");
console.log(`Importando ${D.contas.length} estabelecimentos...`);
const r = await importarContas(D.contas, campos, dono.id);
console.log(`  ${r.novas} empresas novas`);
console.log(`  ${r.negocios} negocios abertos — ${brl(r.valorFunil)}`);

console.log("");
console.log(`Importando ${D.gp.length} ganhos e perdas...`);
const g = await importarGp(D.gp, r.porNome, dono.id);
console.log(`  ${g.criados} negocios fechados (${g.semEmpresa} empresas criadas do zero)`);

const total = {
	empresas: await db.company.count({ where: { archivedAt: null } }),
	negocios: await db.deal.count({ where: { archivedAt: null } }),
	abertos: await db.deal.count({
		where: { archivedAt: null, stage: { notIn: ["CLOSED_WON", "CLOSED_LOST"] } },
	}),
};

console.log("");
console.log("Fim.");
console.log(`  ${total.empresas} empresas · ${total.negocios} negocios (${total.abertos} abertos)`);
console.log("");

await db.$disconnect();
