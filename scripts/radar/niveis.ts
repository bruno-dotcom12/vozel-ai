// Os três níveis do radar por nicho, nos últimos 90 dias: virais, modelos (replicáveis) e padrões comprovados
// (3+ modelos de 2+ perfis). Só lê.
//
//   npx tsx --env-file=.env.local scripts/radar/niveis.ts
import { catalogoVivoDoNicho, padroesDeVideo } from "../../src/lib/radar/catalogo-vivo";
import { buscarVirais } from "../../src/lib/radar/consultas";
import { IDS_NICHO } from "../../src/lib/types";

async function main() {
  for (const nicho of IDS_NICHO) {
    const virais = (await buscarVirais({ nicho, periodo_dias: 90, fontes: ["meta-business-discovery", "simulada"], limite: 500 })).virais;
    const modelos = virais.filter((v) => v.modelo);
    const posts = modelos.length ? (await catalogoVivoDoNicho(nicho, 100, { vivos: virais, clientes: [] })).filter((r) => r.forca.comprovado) : [];
    const videos = padroesDeVideo(virais).filter((v) => v.forca.comprovado);
    const comprovados = [...posts.map((r) => ({ nome: r.padrao.nome, f: r.forca })), ...videos.map((v) => ({ nome: v.nome, f: v.forca }))];
    const lista = comprovados.map((c) => `${c.nome} (${c.f.virais_90d} modelos, ${c.f.perfis} perfis)`).join("; ");
    console.log(`${nicho}: ${virais.length} virais, ${modelos.length} modelos, ${comprovados.length} comprovados${lista ? `: ${lista}` : ""}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
