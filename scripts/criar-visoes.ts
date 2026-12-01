import { db } from "./src/client";

const DONO = process.env.CRM_DONO_EMAIL || "voce@exemplo.com";

const dono = await db.user.findFirstOrThrow({ where: { email: DONO } });

const campos = await db.fieldDefinition.findMany({
	where: { entity: "COMPANY", showOnFilter: true, archivedAt: null },
	select: { key: true, label: true, options: { select: { id: true, label: true } } },
});

const idsDe = (chave: string, rotulos: (string | RegExp)[]) => {
	const campo = campos.find((c) => c.key === chave);
	if (!campo) throw new Error(`campo ${chave} nao e filtravel`);
	const ids = campo.options
		.filter((o) => rotulos.some((r) => (typeof r === "string" ? o.label === r : r.test(o.label))))
		.map((o) => o.id);
	if (!ids.length) throw new Error(`nenhuma opcao casou em ${chave}: ${rotulos.join(", ")}`);
	return ids;
};

type Visao = { nome: string; filtros: Record<string, string[]>; ordem?: string };

const visoes: Visao[] = [
	{
		nome: "Dinheiro na mesa",
		filtros: { "field:classe": idsDe("classe", ["A", "B", "C", "D"]) },
	},
	{
		nome: "Travado por licitacao",
		filtros: { "field:classe": idsDe("classe", ["BLOQUEADO"]) },
	},
	{
		nome: "Outubro Rosa — conversao mamo",
		filtros: { "field:balde": idsDe("balde", [/^B4/]) },
	},
	{
		nome: "Minha base — refresh",
		filtros: { "field:balde": idsDe("balde", [/^B2/, /^B3/]) },
	},
	{
		nome: "Raio-X — substituicao",
		filtros: { "field:balde": idsDe("balde", [/^B5/]) },
	},
	{
		nome: "Verba carimbada",
		filtros: { "field:balde": idsDe("balde", [/^B1/]) },
	},
	{
		nome: "Zona da Mata",
		filtros: { "field:meso": idsDe("meso", ["Zona da Mata"]) },
	},
	{
		nome: "Vale do Rio Doce",
		filtros: { "field:meso": idsDe("meso", ["Vale do Rio Doce"]) },
	},
	{
		nome: "Filantropicos",
		filtros: { "field:natureza": idsDe("natureza", ["Filantropico"]) },
	},
	{
		nome: "Privados",
		filtros: { "field:natureza": idsDe("natureza", ["Privado"]) },
	},
];

for (const v of visoes) {
	await db.savedView.upsert({
		where: { entity_ownerId_name: { entity: "COMPANY", ownerId: dono.id, name: v.nome } },
		update: { filters: { q: "", sort: v.ordem ?? "name", dir: "asc", archived: false, filters: v.filtros } },
		create: {
			entity: "COMPANY",
			ownerId: dono.id,
			name: v.nome,
			shared: true,
			filters: { q: "", sort: v.ordem ?? "name", dir: "asc", archived: false, filters: v.filtros },
		},
	});
	console.log(`  ${v.nome}`);
}

console.log("");
console.log(`${visoes.length} visoes salvas para ${dono.name}`);
await db.$disconnect();
