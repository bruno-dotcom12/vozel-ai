import { z } from "zod";
import { PrivateHttpError, privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { createSessionClient } from "@/lib/auth/server";
import { ErroDeApagar } from "@/lib/workspace/apagar-conta";
import { apagarMinhaConta } from "@/lib/workspace/apagar-minha-conta";

export const runtime = "nodejs";
// Conta com muitos arquivos e vídeos: o apagar passa de 60 s com folga.
export const maxDuration = 300;

const corpoSchema = z.object({ email: z.string().trim().min(3).max(320) }).strict();

/**
 * Apaga a conta de quem está logado, sem volta: { email } (o da conta, digitado na confirmação) -> { ok: true }. O login, a
 * cascata do banco, as fotos e os vídeos, as pautas e as linhas por e-mail da demonstração. A conta apagada é sempre a da
 * sessão: o corpo não leva workspace nem usuário. 400 confirmacao_invalida (e-mail diferente), 502 apagar_incompleto (parou no
 * meio; chamar de novo continua). Mesma lógica de scripts/r17-apagar-conta.ts (src/lib/workspace/apagar-conta.ts).
 */
export async function DELETE(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    const parsed = corpoSchema.safeParse(await privateBody(request, 1_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_body", erro: "Digite o e-mail da conta para confirmar." }, 400);
    const resposta = await apagarMinhaConta(scope, parsed.data.email);
    // O login já não existe: só tira os cookies deste navegador (escopo local, sem chamar o Auth). Se falhar, a conta já foi apagada.
    await createSessionClient().then((c) => c.auth.signOut({ scope: "local" })).catch(() => undefined);
    return privateJson(resposta);
  } catch (error) {
    if (error instanceof ErroDeApagar) return privateError(new PrivateHttpError(error.status, error.codigo, error.message));
    return privateError(error);
  }
}
