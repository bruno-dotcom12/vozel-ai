import { z } from "zod";
import { CORS_HEADERS, erro, options } from "@/lib/http";
import { cenaSchema, type Cena } from "@/lib/editor/cena";
import { imagensExternas, pngDaLamina, problemaNasFontes } from "@/lib/editor/desenhar";
import { reservarDesenhoCena } from "@/lib/editor/limite";

export const runtime = "nodejs";
export const maxDuration = 30;
export const OPTIONS = options;

/** Até 200 KB de corpo: a cena de um post com 10 lâminas cabe com folga. */
const MAX_CORPO = 200_000;
/** Imagens de fora (https) por lâmina nesta rota: cada uma é uma busca na rede. */
export const MAX_IMAGENS_EXTERNAS = 4;

const marcaSchema = z.object({
  nome: z.string().max(80).default(""),
  handle: z.string().max(120).default(""),
  // Logo pública (https ou public/); data URI não, para o corpo não crescer.
  logo: z.string().max(2000).regex(/^(https:\/\/|\/[\w./-]+$)/).nullable().default(null),
  dominio: z.string().max(120).optional(),
}).strip();

const corpoSchema = z.object({
  cena: cenaSchema,
  lamina: z.number().int().min(0).max(9).default(0),
  largura: z.number().int().min(120).max(1600).optional(),
  marca: marcaSchema.default({ nome: "", handle: "", logo: null }),
}).strict();

/** Sem conta a cena não pode apontar para a biblioteca de mídias. */
function temMidia(c: Cena): boolean {
  return c.laminas.some((l) => (l.fundo.tipo === "imagem" && l.fundo.src.startsWith("midia:")) || l.camadas.some((x) => x.tipo === "imagem" && x.src.startsWith("midia:")));
}

/**
 * Sem conta (demo): desenha a lâmina da cena que veio no corpo. { cena, lamina, largura?, marca? } -> PNG.
 * Pública: limite por IP, no máximo 4 imagens de fora na lâmina e fontes só da lista (titulo, corpo, as do editor).
 */
export async function POST(req: Request) {
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const tamanho = Number(req.headers.get("content-length") ?? 0);
  if (tamanho > MAX_CORPO) return erro("Arte grande demais.", 413);
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return erro("Dados inválidos.", 400);
  }
  if (texto.length > MAX_CORPO) return erro("Arte grande demais.", 413);
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return erro("Dados inválidos.", 400);
  }
  const parsed = corpoSchema.safeParse(bruto);
  if (!parsed.success) return erro("Arte inválida.", 400, { detalhes: parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`) });
  if (temMidia(parsed.data.cena)) return erro("Fotos da sua biblioteca só aparecem com a conta.", 400);
  const fontes = problemaNasFontes(parsed.data.cena);
  if (fontes) return erro(fontes, 400);
  const lamina = Math.min(parsed.data.lamina, parsed.data.cena.laminas.length - 1);
  if (imagensExternas(parsed.data.cena, lamina).length > MAX_IMAGENS_EXTERNAS) return erro(`Use no máximo ${MAX_IMAGENS_EXTERNAS} imagens de fora por lâmina.`, 400);
  // Conta depois de validar: pedido inválido não gasta o limite de quem errou.
  if (!reservarDesenhoCena(ip)) return erro("Muitas artes desenhadas em pouco tempo. Espere alguns minutos e tente de novo.", 429);
  try {
    const { cena, largura, marca } = parsed.data;
    const png = await pngDaLamina(cena, lamina, marca, { largura });
    return new Response(png, { headers: { ...CORS_HEADERS, "content-type": "image/png", "cache-control": "no-store" } });
  } catch (e) {
    console.error("[render] cena", (e as Error).message);
    return erro("Falha ao desenhar a arte.", 500);
  }
}
