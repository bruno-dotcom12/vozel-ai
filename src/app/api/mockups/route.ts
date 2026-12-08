import { z } from "zod";
import { erro, json, lerJson, options } from "@/lib/http";
import { montarMockups, MAX_MOCKUPS, MIN_MOCKUPS, nichoDosMockups } from "@/lib/mockups";
import { nomeDoPerfil } from "@/lib/brand/nome";
import { provasDosMockups, videoDosMockups, type ReferenciaParaProva } from "@/lib/mockups/provas";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";
import { contextoViralDoNicho, todosOsVirais } from "@/lib/virais";
import { buscarVirais } from "@/lib/radar/consultas";
import { marcarCusto } from "@/lib/llm/medidor";

// Mockups do fim do onboarding: nenhuma chamada de IA nem de imagem (padrões do catálogo vivo do nicho, frases-modelo
// com o que o onboarding extraiu e a cena com a marca). Cada um leva a prova: um post real do nicho com o mesmo padrão
// (radar, senão base curada). R10: os moldes novos e o vídeo curto pelo padrão de vídeo mais forte do nicho no radar.
// Vale com e sem conta: não custa IA; reutiliza as leituras dentro deste pedido.
export const runtime = "nodejs";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** O mínimo do brand que o desenho usa (o mesmo que /api/analyze confere); o resto vai como veio. */
const brandMinimo = z.object({
  url: z.string().url(),
  dominio: z.string().min(3),
  nome: z.string().min(1).max(120),
  headings: z.object({ h1: z.array(z.string()), h2: z.array(z.string()) }),
  paragrafos: z.array(z.string()),
  handles: z.record(z.string(), z.string().optional()),
  paleta: z.object({ primaria: hex, secundaria: hex, destaque: hex, fundo: hex, texto: hex }),
  fontes: z.object({ titulo: z.string(), corpo: z.string() }),
}).passthrough();

const pedidoSchema = z.object({
  brand: brandMinimo,
  preferencias: z.unknown().optional(),
  quantidade: z.number().int().min(MIN_MOCKUPS).max(MAX_MOCKUPS).optional(),
});

export const OPTIONS = options;

/** { brand, preferencias?, quantidade? } → { mockups } (contrato em src/lib/mockups/contrato.ts). */
export async function POST(req: Request) {
  marcarCusto({ rota: "mockups" });
  const corpo = pedidoSchema.safeParse(await lerJson(req));
  if (!corpo.success) return erro("Envie { brand, preferencias } como na geração.", 400);
  const brand = corpo.data.brand as unknown as BrandProfile;
  // Preferências que não passam no schema não travam os mockups: seguem só com o site.
  const pref = corpo.data.preferencias === undefined ? null : preferenciasSchema.safeParse(corpo.data.preferencias).data ?? null;
  try {
    const nicho = nichoDosMockups(brand, pref);
    const agora = Date.now();
    // Promessas locais: catálogo e provas usam a mesma fotografia, sem cache entre pedidos.
    // O vídeo mantém sua consulta própria: filtrar os primeiros 100 perderia modelos.
    const curadoria = todosOsVirais().catch(() => []);
    const radar = buscarVirais({ nicho, fontes: ["meta-business-discovery", "simulada"], periodo_dias: 90, limite: 100 }, { agora })
      .then((r) => r.virais).catch(() => []);
    const videos = buscarVirais({ nicho, periodo_dias: 90, formato: ["video"], fontes: ["meta-business-discovery", "simulada"], limite: 200 }, { agora })
      .then((r) => r.virais).catch(() => []);
    const referencias: Promise<ReferenciaParaProva[]> = Promise.all([curadoria, radar])
      .then(([itens, vivos]) => contextoViralDoNicho(nicho, 20, { itens, vivos, agora }));
    const marca = { nomes: [brand.nome, nomeDoPerfil(brand), brand.dominio.replace(/^www\./, "").split(".")[0]].filter(Boolean), handles: Object.values(brand.handles ?? {}).filter((h): h is string => !!h) };
    const [refs, provas, video] = await Promise.all([
      referencias,
      Promise.all([referencias, curadoria, radar]).then(([refs, itens, vivos]) => provasDosMockups(refs, nicho, { marca, curadoria: itens, radar: vivos })),
      videos.then((vivos) => videoDosMockups(nicho, { marca, vivos })),
    ]);
    return json({ mockups: montarMockups(brand, pref, refs.map((r) => r.padrao), corpo.data.quantidade, provas, video) });
  } catch (e) {
    console.error("[mockups]", e instanceof Error ? e.message : "erro");
    return erro("Não deu para montar os exemplos agora. Você pode pular esta etapa.", 500);
  }
}
