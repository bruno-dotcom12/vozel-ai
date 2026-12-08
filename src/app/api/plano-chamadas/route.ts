import { z } from "zod";
import { erro, json, lerJson, options } from "@/lib/http";
import { OBJETIVOS, type ObjetivoId } from "@/lib/motor/constantes";
import { recomendarPlanoDoAcervo } from "@/lib/motor/plano-chamadas";

// Rodada 15 (plano de chamadas, docs/rodada-15/plano-de-chamadas.md): a recomendação que a tela mostra antes de gerar
// ("Como você quer que o seu público responda?"). Sem IA e sem custo: recomendarPlanoDoAcervo, determinístico, a partir
// do acervo pré-computado (data/acervo/chamadas.json), do nicho, do tipo de conta, dos objetivos e, se houver, do @ da
// conta (os posts dela e os dos concorrentes dela no acervo).
export const maxDuration = 10;

const arroba = z
  .string()
  .trim()
  .max(60)
  .transform((s) => s.replace(/^@+/, "").toLowerCase())
  .refine((s) => !s || /^[a-z0-9._-]{1,60}$/.test(s), { message: "use só o @ da conta" });
const IDS_OBJETIVO = OBJETIVOS.map((o) => o.id) as string[];

const Entrada = z.object({
  nicho: z.string().trim().max(60).default("outro"),
  tipo_de_conta: z.string().trim().max(40).optional(),
  objetivos: z
    .array(z.string())
    .max(6)
    .default([])
    .transform((xs) => xs.filter((x): x is ObjetivoId => IDS_OBJETIVO.includes(x))),
  quantidade: z.coerce.number().int().min(1).max(12),
  /** O @ do Instagram da empresa: os posts dela e, sem `concorrentes`, a chave dos concorrentes no acervo. */
  conta: arroba.optional(),
  concorrentes: arroba.optional(),
});

export const OPTIONS = options;

export async function POST(req: Request) {
  const body = Entrada.safeParse(await lerJson(req));
  if (!body.success) {
    return erro("Entrada inválida. Envie { nicho, objetivos, quantidade } e, se tiver, { conta } com o @ do Instagram.", 400, {
      detalhes: body.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`),
    });
  }
  const d = body.data;
  const chave = d.concorrentes || d.conta || null;
  const plano = await recomendarPlanoDoAcervo({
    nicho: d.nicho || "outro",
    tipo_de_conta: d.tipo_de_conta || null,
    objetivos: d.objetivos,
    quantidade: d.quantidade,
    ...(d.conta ? { conta: { usuario: d.conta } } : {}),
    ...(chave ? { concorrentes: { chave } } : {}),
  });
  return json(plano);
}
