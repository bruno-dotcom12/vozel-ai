import { z } from "zod";
import { adminOk, erro, json, lerJson, MSG_SENHA } from "@/lib/http";
import { emailSemanalDisponivel, processarContaDomingo } from "@/lib/semanal";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 300;

const Entrada = z.object({ workspace_id: z.uuid() });

/**
 * Disparo manual da pauta de domingo para uma conta (teste do time): gera e manda agora, fora do domingo e sem a
 * trava da semana. Exige a senha do admin.
 */
export async function POST(req: Request) {
  marcarCusto({ rota: "admin/pauta-domingo" });
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const d = emailSemanalDisponivel();
  if (!d.disponivel) return erro(d.motivo ?? "E-mail de domingo indisponível.", 503);
  const body = Entrada.safeParse(await lerJson(req));
  if (!body.success) return erro("Envie { workspace_id }.", 400);
  return json(await processarContaDomingo(body.data.workspace_id, { forcar: true }));
}
