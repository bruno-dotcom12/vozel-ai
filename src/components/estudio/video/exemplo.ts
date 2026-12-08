// Vídeo de exemplo para a tela do vídeo antes do servidor: uma fala de 40 s com tempo por palavra, o "oi, pessoal"
// e um "éé" que a edição automática cortou, e duas palavras que a transcrição errou (para corrigir na tela).
import {
  DURACAO_ALVO_PADRAO_S,
  ESTILO_LEGENDA_PADRAO,
  type EdicaoVideo,
  type Palavra,
  type Transcricao,
  type VideoDetalhe,
} from "@/lib/video/contrato";

/** `|` é uma pausa curta, `||` uma pausa longa; `palavra~` saiu com pouca confiança. */
const FALA = [
  "Oi, pessoal, tudo bem? ||",
  "Seu paciente não some por acaso. |",
  "Ele some porque ninguém ligou depois da primeira consulta. ||",
  "Na odonto~ vida~ a gente perdia quase um terço dos pacientes no retorno. |",
  "Éé, | é... ||",
  "Aí criamos uma regra simples: | mensagem no dia seguinte, ligação em sete dias. |",
  "Em três meses o retorno subiu de 58 para 81 por cento. |",
  "Não foi tecnologia, foi rotina. ||",
  "Se você tem clínica, testa isso essa semana. |",
  "Comenta RETORNO que eu te mando a mensagem pronta.",
].join(" ");

function transcricaoDeExemplo(): Transcricao {
  const palavras: Palavra[] = [];
  let t = 400;
  for (const bruto of FALA.split(/\s+/)) {
    if (bruto === "||") {
      t += 1100;
      continue;
    }
    if (bruto === "|") {
      t += 280;
      continue;
    }
    const duvida = bruto.endsWith("~");
    const texto = bruto.replace(/~$/, "");
    const dura = 150 + texto.length * 42;
    palavras.push({ texto, ini_ms: t, fim_ms: t + dura, confianca: duvida ? 0.41 : 0.97 });
    t += dura + 70;
  }
  return { provedor: "whisper-1", idioma: "pt", palavras, texto: palavras.map((p) => p.texto).join(" ") };
}

export const TRANSCRICAO_EXEMPLO = transcricaoDeExemplo();

/** Índice da primeira palavra que começa com o texto (para montar os cortes do exemplo). */
function onde(texto: string, depois = 0) {
  const i = TRANSCRICAO_EXEMPLO.palavras.findIndex((p, k) => k >= depois && p.texto.startsWith(texto));
  return i < 0 ? 0 : i;
}

function edicaoDeExemplo(): EdicaoVideo {
  const p = TRANSCRICAO_EXEMPLO.palavras;
  const seu = onde("Seu");
  const ee = onde("Éé");
  const ai = onde("Aí");
  const fim = p.at(-1)!.fim_ms + 350;
  return {
    versao: 1,
    // Começa no gancho (sem o "oi, pessoal") e tira o "éé, é..." do meio.
    trechos: [
      { ini_ms: p[seu].ini_ms - 120, fim_ms: p[ee].ini_ms - 80 },
      { ini_ms: p[ai].ini_ms - 120, fim_ms: fim },
    ],
    gancho_tela: { texto: "Seu paciente não some por acaso", ini_ms: 0, fim_ms: 3000 },
    legenda: { estilo: ESTILO_LEGENDA_PADRAO, cor_destaque: "#d7f25c", fonte: "Bricolage Grotesque", palavras_por_bloco: 3, correcoes: [] },
    duracao_alvo_s: DURACAO_ALVO_PADRAO_S.max,
    capa: { quadro_ms: p[onde("58")].ini_ms, texto: "De 58% para 81% de retorno" },
    aparar: { inicio_ms: 0, fim_ms: fim },
  };
}

export const EDICAO_EXEMPLO = edicaoDeExemplo();

export const VIDEO_EXEMPLO: VideoDetalhe = {
  video: {
    id: "exemplo",
    conta_id: "exemplo",
    r2_key: "",
    nome: "IMG_4821.MOV",
    bytes: 184 * 1024 * 1024,
    duracao_s: Math.ceil(EDICAO_EXEMPLO.aparar.fim_ms / 1000),
    largura: 1080,
    altura: 1920,
    estado: "pronto",
    criado_em: "2026-09-30T12:00:00.000Z",
    atualizado_em: "2026-09-30T12:00:00.000Z",
  },
  // Sem arquivo: a prévia desenha um quadro de câmera e toca pelo relógio.
  original_url: null,
  mp4_url: null,
  edicao: EDICAO_EXEMPLO,
  transcricao: TRANSCRICAO_EXEMPLO,
};
