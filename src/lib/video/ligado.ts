// Vídeo ligado ou não (deploy da Rodada 7 sai com o envio de vídeo ESCONDIDO; decisão do Bruno). Só no servidor:
// VIDEO_ENABLED=1 (ou "true") liga as rotas /api/conta/videos/**; qualquer outro valor, ou ausente, desliga, e elas
// respondem 404 como se não existissem. A tela tem a sua: NEXT_PUBLIC_VIDEO_ENABLED (videoNaTela, src/lib/client/video.ts).
import { PrivateHttpError } from "@/lib/auth/http";

export function videoLigado(env: Record<string, string | undefined> = process.env): boolean {
  const v = env.VIDEO_ENABLED?.trim().toLowerCase();
  return v === "1" || v === "true";
}

/** Primeira linha de cada rota de vídeo: desligado, 404 video_desligado (nada é lido nem gravado). */
export function exigirVideo(): void {
  if (!videoLigado()) throw new PrivateHttpError(404, "video_desligado", "O envio de vídeo ainda não está disponível.");
}
