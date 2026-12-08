import { z } from "zod";
import { adminOk, erro, json, lerJson, MSG_SENHA, options } from "@/lib/http";
import { contasSemConvite, convidar, ConvitesIndisponiveis, emailSchema, listarConvites, revogar, separarEmails } from "@/lib/auth/convites";
import { adminCreditos } from "@/lib/creditos/admin";

export const runtime = "nodejs";
export const OPTIONS = options;

const MSG_SEM_BANCO = "Não deu para falar com o banco agora. Confira se a migração 202610010091 (convites) foi aplicada e tente de novo.";
const LIMITE = 200;

/** Convites (ativos e revogados) e as contas que já existem no Supabase Auth sem convite ativo. */
export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  try {
    const [convites, semConvite] = await Promise.all([listarConvites(), contasSemConvite()]);
    // Rodada 11: o mensal padrão dos créditos, para o campo do convite (créditos fora do ar: null, o campo fica vazio).
    const mensal_padrao = await adminCreditos.mensalPadrao().catch(() => null);
    return json({ convites, semConvite, ativos: convites.filter((c) => !c.revogado_em).length, mensal_padrao });
  } catch (e) {
    if (!(e instanceof ConvitesIndisponiveis)) console.error("[admin/convites]", e);
    return erro(MSG_SEM_BANCO, 503);
  }
}

const Pedido = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("convidar"), texto: z.string().max(40_000), quem: z.string().trim().min(1).max(60).default("Bruno"),
    // Rodada 11: créditos por mês dos convidados (ausente: o padrão da tabela).
    creditos_mensais: z.number().int().min(0).max(100_000).nullable().optional(),
  }),
  z.object({ acao: z.literal("revogar"), email: emailSchema, quem: z.string().trim().min(1).max(60).default("Bruno") }),
]);

/** Convidar (e-mails colados, um por linha) ou revogar um convite. */
export async function POST(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const r = Pedido.safeParse(await lerJson(req));
  if (!r.success) return erro("Pedido incompleto. Cole os e-mails, um por linha.", 400);
  const p = r.data;
  try {
    if (p.acao === "revogar") return json({ ok: true, revogado: await revogar(p.email, p.quem) });
    const { validos, invalidos } = separarEmails(p.texto);
    if (!validos.length) return erro(invalidos.length ? `Nenhum e-mail válido. Confira: ${invalidos.slice(0, 5).join(", ")}` : "Cole pelo menos um e-mail.", 400, { invalidos });
    if (validos.length > LIMITE) return erro(`São ${validos.length} e-mails. Mande até ${LIMITE} por vez.`, 400);
    const novos = await convidar(validos, p.quem);
    let creditos: number | null = null;
    if (p.creditos_mensais != null) {
      creditos = await adminCreditos.convites(validos, p.creditos_mensais).then(() => p.creditos_mensais!).catch((e: unknown) => {
        console.error("[admin/convites] créditos do convite não gravados", e instanceof Error ? e.message : e);
        return null;
      });
    }
    return json({ ok: true, recebidos: validos.length, novos, invalidos, creditos_mensais: creditos });
  } catch (e) {
    if (!(e instanceof ConvitesIndisponiveis)) console.error("[admin/convites]", e);
    return erro(MSG_SEM_BANCO, 503);
  }
}
