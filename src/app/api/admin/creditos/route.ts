import { z } from "zod";
import { adminOk, erro, json, lerJson, MSG_SENHA, options } from "@/lib/http";
import { adminCreditos, CreditosIndisponiveis } from "@/lib/creditos/admin";

export const runtime = "nodejs";
export const OPTIONS = options;

// Rodada 11: créditos do piloto no /admin. Lista as contas (saldo, mensal, uso do mês, quem está acabando) e edita
// saldo, mensal, extra, preço de cada ação e o mensal padrão. Atrás da senha do admin, como os outros /admin.

const MSG_SEM_BANCO = "Não deu para falar com o banco agora. Confira se a migração 202610020120 (créditos) foi aplicada e tente de novo.";

export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  try {
    return json(await adminCreditos.painel());
  } catch (e) {
    if (!(e instanceof CreditosIndisponiveis)) console.error("[admin/creditos]", e);
    return erro(MSG_SEM_BANCO, 503);
  }
}

const quem = z.string().trim().min(1).max(60).default("Bruno");
const creditos = (max: number) => z.number().int().min(0).max(max);
const Pedido = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("ajustar"), workspace_id: z.uuid(), saldo: creditos(100_000).nullable().optional(), mensal: creditos(100_000).nullable().optional(), motivo: z.string().trim().max(300).optional(), quem })
    .refine((p) => p.saldo != null || p.mensal != null, "Diga o novo saldo ou o novo valor mensal."),
  z.object({ acao: z.literal("extra"), workspace_id: z.uuid(), creditos: z.number().int().min(1).max(100_000), motivo: z.string().trim().min(1).max(300), quem }),
  z.object({ acao: z.literal("preco"), acao_preco: z.string().regex(/^[a-z][a-z_]{2,39}$/), creditos: creditos(10_000), quem }),
  z.object({ acao: z.literal("padrao"), mensal: creditos(100_000), quem }),
]);

export async function POST(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const r = Pedido.safeParse(await lerJson(req));
  if (!r.success) {
    const motivo = r.error.issues[0]?.message;
    return erro(motivo && /[ãçé]/.test(motivo) ? motivo : "Pedido incompleto. Confira os créditos (número inteiro, extra a partir de 1) e o motivo.", 400);
  }
  const p = r.data;
  try {
    if (p.acao === "ajustar") return json({ ok: true, ...(await adminCreditos.ajustar(p.workspace_id, { saldo: p.saldo, mensal: p.mensal, motivo: p.motivo || null }, p.quem)) });
    if (p.acao === "extra") return json({ ok: true, saldo: await adminCreditos.extra(p.workspace_id, p.creditos, p.motivo, p.quem) });
    if (p.acao === "preco") {
      const ok = await adminCreditos.preco(p.acao_preco, p.creditos, p.quem);
      return ok ? json({ ok: true }) : erro("Essa ação não está na tabela de preços.", 404);
    }
    return json({ ok: true, mensal_padrao: await adminCreditos.padrao(p.mensal, p.quem) });
  } catch (e) {
    if (!(e instanceof CreditosIndisponiveis)) console.error("[admin/creditos]", e);
    return erro(MSG_SEM_BANCO, 503);
  }
}
