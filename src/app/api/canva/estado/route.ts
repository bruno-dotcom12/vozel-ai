import { privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { canvaLigado, desconectarCanva, estadoCanva } from "@/lib/canva";

export const runtime = "nodejs";

/** { ligado, conectado }. Desligado (sem CANVA_ENABLED ou sem as chaves): { ligado: false } e o botão fica como antes. */
export async function GET() {
  if (!canvaLigado()) return privateJson({ ligado: false, conectado: false });
  try {
    return privateJson(await estadoCanva(await requireConta()));
  } catch (error) { return privateError(error); }
}

/** Desconecta a conta do Canva deste workspace. */
export async function DELETE(request: Request) {
  if (!canvaLigado()) return privateJson({ codigo: "canva_disabled", erro: "Editar no Canva não está disponível agora." }, 404);
  try {
    requireAppOrigin(request);
    await desconectarCanva(await requireConta());
    return privateJson({ ok: true });
  } catch (error) { return privateError(error); }
}
