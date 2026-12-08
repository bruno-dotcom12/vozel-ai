import { adminOk, erro, json, MSG_SENHA, options } from "@/lib/http";
import { ErroContexto } from "@/lib/contexto/erros";
import { lerCorpoLimitado } from "@/lib/contexto/requisicao";
import { formatoDoAudio } from "@/lib/gravacoes";
import { marcarCusto } from "@/lib/llm/medidor";
import { ErroTranscricao, transcrever, transcricaoDisponivel } from "@/lib/transcricao";

export const runtime = "nodejs";
export const OPTIONS = options;

/** Até 2 minutos por gravação (a tela para sozinha no limite). Em 64 kbps, ~1 MB; a folga cobre o m4a do iPhone. */
const MAX_BYTES_FALA_NOTAS = 3 * 1024 * 1024;

/**
 * POST (corpo: o áudio, com o tipo no content-type) -> { texto }. Fala do avaliador no campo "O que mudaria" da tela
 * de notas, transcrita como no onboarding (gpt-transcribe). Atrás da senha do admin, sem sessão de cliente; o custo vai
 * para o livro como tarefa "notas". O áudio não fica guardado.
 */
export async function POST(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  marcarCusto({ rota: "admin/notas/transcrever", tarefa: "notas" });
  if (!transcricaoDisponivel()) return erro("A transcrição não está ligada neste ambiente. Escreva no campo.", 503, { codigo: "sem_transcricao" });

  let audio: Uint8Array;
  try {
    audio = await lerCorpoLimitado(req, MAX_BYTES_FALA_NOTAS);
  } catch (e) {
    if (e instanceof ErroContexto && e.status === 413) return erro("A gravação passou de 2 minutos. Grave em partes.", 413, { codigo: "longa" });
    return erro("Não chegou nenhum áudio.", 400, { codigo: "sem_audio" });
  }
  const formato = formatoDoAudio(audio);
  if (!formato) return erro("Este áudio não é de um formato que a gente lê. Grave de novo.", 415, { codigo: "formato" });

  try {
    const r = await transcrever({
      audio,
      mime: formato.mime,
      nomeArquivo: `fala.${formato.ext}`,
      contexto: "Comentário curto de quem avalia um post de rede social: o que mudaria no post.",
      idioma: "pt",
    });
    return json({ texto: r.texto });
  } catch (e) {
    if (e instanceof ErroTranscricao && e.codigo === "vazia") return erro("Não deu para ouvir nada nesse áudio. Grave de novo, mais perto do microfone.", 422, { codigo: "vazia" });
    if (e instanceof ErroTranscricao && e.codigo === "sem_chave") return erro("A transcrição não está ligada neste ambiente. Escreva no campo.", 503, { codigo: "sem_transcricao" });
    return erro("A transcrição falhou agora. Tente de novo em instantes.", 502, { codigo: "falhou" });
  }
}
