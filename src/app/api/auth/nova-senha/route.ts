import { z } from "zod";
import { identidadeLigada } from "@/lib/auth/conta";
import { privateBody, privateError, privateJson, requireAppOrigin, PrivateHttpError } from "@/lib/auth/http";
import { limiteDoProvedor, MSG_SENHA_FRACA, senhaSchema } from "@/lib/auth/senha";
import { createSessionClient } from "@/lib/auth/server";

const schema = z.object({ senha: senhaSchema }).strict();

/** Define a senha nova de quem chegou pelo link de "Esqueci a senha" (a sessão veio do /auth/confirmar). */
export async function POST(request: Request): Promise<Response> {
  try {
    requireAppOrigin(request);
    if (!identidadeLigada()) throw new PrivateHttpError(503, "conta_disabled", "Entrar ainda não está disponível.");
    const parsed = schema.safeParse(await privateBody(request));
    if (!parsed.success) throw new PrivateHttpError(400, "senha_curta", "A senha precisa ter pelo menos 8 caracteres.");
    const client = await createSessionClient();
    const { data, error: semSessao } = await client.auth.getUser();
    if (semSessao || !data.user) throw new PrivateHttpError(401, "unauthorized", "O link venceu. Peça outro em \"Esqueci a senha\".");
    const { error } = await client.auth.updateUser({ password: parsed.data.senha });
    limiteDoProvedor(error);
    if (error?.code === "same_password") throw new PrivateHttpError(400, "mesma_senha", "Essa já é a sua senha. Escolha uma diferente.");
    if (error?.code === "weak_password") throw new PrivateHttpError(400, "senha_fraca", MSG_SENHA_FRACA);
    if (error?.code === "reauthentication_needed") throw new PrivateHttpError(401, "unauthorized", "O link venceu. Peça outro em \"Esqueci a senha\".");
    if (error) throw new PrivateHttpError(503, "dependency_unavailable", "Não deu para trocar a senha agora. Tente de novo em instantes.");
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
