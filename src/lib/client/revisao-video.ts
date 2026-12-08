// Revisão do vídeo gravado no navegador (Rodada 12): GET /api/conta/videos/[id]/revisao -> { revisao: RevisaoVideo }.
// Contrato combinado com a Lente, que mantém os tipos em src/lib/video/revisao.ts (só os tipos vêm de lá).
import type { AchadoVideo, GravidadeAchado, RevisaoVideo } from "@/lib/video/revisao";
import { ErroConta, pedirConta } from "./conta";

export type { AchadoVideo, GravidadeAchado, RevisaoVideo };

/** A revisão do vídeo, ou null quando ela não existe aqui (vídeo desligado ou rota ainda ausente: 404). */
export async function lerRevisaoVideo(videoId: string): Promise<RevisaoVideo | null> {
  try {
    const r = await pedirConta<{ revisao?: RevisaoVideo }>(`/api/conta/videos/${encodeURIComponent(videoId)}/revisao`);
    return r.revisao && Array.isArray(r.revisao.achados) ? r.revisao : null;
  } catch (e) {
    if (e instanceof ErroConta && e.status === 404) return null;
    throw e;
  }
}

/** 14,4 s vira "0:14". */
export function minutoSegundo(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
