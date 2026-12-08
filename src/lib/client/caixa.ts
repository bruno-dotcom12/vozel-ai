// Caixa de entrada no navegador (Rodada 8, onda B): comentários e DMs que chegaram pela Zernio, com a classe e o
// rascunho da Lente, e a resposta aprovada em um toque. Contrato da Forja; erros vêm como { codigo, erro } com o
// status. Nesta rodada nada sai sozinho: o modo automático só liga depois da banca cega.
import { ErroConta, pedirConta } from "./conta";
import type { PapelDaConta } from "./publicar";

export type ClasseDaMensagem = "elogio" | "pergunta" | "possivel_cliente" | "critica" | "spam" | "outro";
/** precisa_de_voce: a memória não sabe responder; vem sem rascunho e com uma pergunta para o founder. */
export type EstadoDaMensagem = "nova" | "classificada" | "precisa_de_voce" | "respondida" | "ignorada";
export type EstadoDaResposta = "agendada" | "enviando" | "enviada" | "falhou" | "cancelada" | "desfeita";

export interface RespostaDaCaixa {
  id: string;
  texto: string;
  estado: EstadoDaResposta;
  origem: "aprovada" | "automatica";
  enviar_em: string | null;
  enviada_em: string | null;
  motivo: string | null;
  pode_desfazer: boolean;
}

export interface MensagemDaCaixa {
  id: string;
  rede: "instagram" | "linkedin";
  tipo: "comentario" | "dm";
  texto: string;
  autor: { nome: string | null; usuario: string | null };
  recebida_em: string;
  estado: EstadoDaMensagem;
  /** null: ainda classificando. */
  classe: ClasseDaMensagem | null;
  confianca: number | null;
  rascunho: string | null;
  modo: "automatico" | "aprovar" | "nunca" | null;
  avisos: string[];
  post: { link: string | null; legenda: string | null; publicacao_id: string | null } | null;
  conta: { id: string; papel: PapelDaConta; usuario: string | null } | null;
  resposta: RespostaDaCaixa | null;
  /** Uma linha para ler antes de responder (em DM: sai na hora e não dá para desfazer). */
  aviso_envio?: string | null;
  /**
   * Estado precisa_de_voce: a pergunta curta para o founder ("Você atende online, fora do Brasil?"). A fala dele vira
   * a resposta palavra por palavra e entra na memória.
   */
  pergunta_founder?: string | null;
}

export interface Caixa {
  disponivel: boolean;
  motivo?: string;
  mensagens: MensagemDaCaixa[];
}

/** Como cada classe aparece na tela (o mesmo NOME_DA_CLASSE da Lente, sem importar o servidor). */
export const NOME_DA_CLASSE: Record<ClasseDaMensagem, string> = {
  elogio: "Elogio",
  pergunta: "Pergunta",
  possivel_cliente: "Possível cliente",
  critica: "Crítica",
  spam: "Spam",
  outro: "Outro",
};

/** `abertas`: só o que espera o founder (sem resposta e não ignorada). */
export async function lerCaixa({ abertas = true, limite = 50, antes }: { abertas?: boolean; limite?: number; antes?: string } = {}): Promise<Caixa> {
  const q = new URLSearchParams({ abertas: abertas ? "1" : "0", limite: String(limite), ...(antes ? { antes } : {}) });
  const r = await pedirConta<Partial<Caixa>>(`/api/conta/caixa?${q}`);
  return { disponivel: !!r.disponivel, ...(r.motivo ? { motivo: r.motivo } : {}), mensagens: Array.isArray(r.mensagens) ? r.mensagens : [] };
}

/** Puxa o histórico da rede para a caixa (ao abrir a aba). */
export async function sincronizarCaixa(): Promise<{ lidas: number; novas: number }> {
  const r = await pedirConta<{ lidas?: number; novas?: number }>("/api/conta/caixa/sincronizar", { method: "POST" });
  return { lidas: Number(r.lidas) || 0, novas: Number(r.novas) || 0 };
}

/**
 * Aprova a resposta (o texto da vez, editado ou não) e manda na hora: volta "enviada" ou "falhou" (com o motivo).
 * Comentário enviado ainda pode ser apagado (pode_desfazer); DM não.
 */
export async function responder(id: string, texto: string): Promise<RespostaDaCaixa> {
  return (await pedirConta<{ resposta: RespostaDaCaixa }>(`/api/conta/caixa/${encodeURIComponent(id)}/responder`, { method: "POST", body: JSON.stringify({ texto }) })).resposta;
}

/**
 * Responde a pergunta que a memória não sabia. `enviar`: manda na hora; sem ele, a fala vira o rascunho (classificada)
 * para o toque de sempre. Os avisos são das guardas, só para mostrar (nada é cortado).
 */
export async function responderPergunta(id: string, resposta: string, enviar: boolean): Promise<{ mensagem: MensagemDaCaixa; resposta: RespostaDaCaixa | null; avisos: string[] }> {
  const r = await pedirConta<{ mensagem: MensagemDaCaixa; resposta?: RespostaDaCaixa | null; avisos?: string[] }>(`/api/conta/caixa/${encodeURIComponent(id)}/pergunta`, {
    method: "POST",
    body: JSON.stringify({ resposta, ...(enviar ? { enviar: true } : {}) }),
  });
  return { mensagem: r.mensagem, resposta: r.resposta ?? null, avisos: Array.isArray(r.avisos) ? r.avisos : [] };
}

/** Ignorar, trazer de volta ou guardar o rascunho editado. */
export async function decidirMensagem(id: string, acao: "ignorar" | "reabrir" | "rascunho", rascunho?: string): Promise<MensagemDaCaixa> {
  return (await pedirConta<{ mensagem: MensagemDaCaixa }>(`/api/conta/caixa/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ acao, ...(rascunho !== undefined ? { rascunho } : {}) }) })).mensagem;
}

/** Desfaz a resposta: agendada é cancelada; comentário já enviado é apagado na rede. */
export async function desfazerResposta(id: string): Promise<RespostaDaCaixa> {
  return (await pedirConta<{ resposta: RespostaDaCaixa }>(`/api/conta/caixa/respostas/${encodeURIComponent(id)}`, { method: "DELETE" })).resposta;
}

/** Erro da caixa para a tela, sem jargão. */
export function mensagemDaCaixa(e: unknown): string {
  if (!(e instanceof ErroConta)) return "Não deu certo agora. Tente de novo.";
  if (e.codigo === "sem_rede") return e.message;
  if (e.status === 401) return "Sua sessão acabou. Entre de novo para responder.";
  switch (e.codigo) {
    case "repetido":
      return "Você já mandou essa mesma resposta para outra pessoa. Mude uma palavra para não parecer automático.";
    case "ja_respondida":
      return "Essa mensagem já foi respondida.";
    case "ignorada":
      return "Essa mensagem foi dispensada. Traga de volta para responder.";
    case "rede_sem_resposta":
      return "Por aqui não dá para responder nessa rede. Abra o post e responda no app.";
    case "limite_hora":
      return "Você respondeu muitas mensagens na última hora. A rede pode achar que é robô: espere um pouco.";
    case "limite_dia":
      return "Chegou ao limite de respostas de hoje. Amanhã libera de novo.";
    case "dm_nao_apaga":
      return "O Instagram não deixa apagar mensagem direta depois que ela sai.";
    case "enviando":
      return "A resposta está saindo agora. Espere um instante.";
    case "nao_enviada":
      return "Essa resposta não chegou a sair.";
    case "sem_pergunta":
      return "Essa mensagem já não espera uma resposta sua. Atualize a página.";
    case "resposta_invalida":
      return "Escreva a resposta antes de mandar (até 2.200 caracteres).";
  }
  if (e.status === 503 || e.status === 404) return "A caixa de entrada ainda não está ligada aqui.";
  if (e.status === 429) return "Muitos pedidos seguidos. Espere um minuto.";
  return "Não deu certo agora. Tente de novo em instantes.";
}

/** Espera a decisão do founder: sem resposta ativa e não dispensada. */
export function esperaVoce(m: Pick<MensagemDaCaixa, "estado" | "resposta" | "classe">): boolean {
  if (m.estado === "ignorada" || m.estado === "respondida" || m.classe === "spam") return false;
  const r = m.resposta?.estado;
  return !r || r === "falhou" || r === "cancelada" || r === "desfeita";
}

/** "agora", "há 5 min", "há 2 h", "ontem", "há 3 dias". */
export function haQuanto(iso: string, agora = Date.now()): string {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((agora - t) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

/** Ordem da fila: possível cliente e pergunta primeiro (é onde a primeira hora pesa), depois a mais antiga. */
const PESO: Record<ClasseDaMensagem, number> = { possivel_cliente: 0, pergunta: 1, critica: 2, outro: 3, elogio: 4, spam: 5 };
export function ordenarFila<T extends Pick<MensagemDaCaixa, "classe" | "recebida_em">>(l: T[]): T[] {
  return [...l].sort((a, b) => (a.classe ? PESO[a.classe] : 3) - (b.classe ? PESO[b.classe] : 3) || a.recebida_em.localeCompare(b.recebida_em));
}
