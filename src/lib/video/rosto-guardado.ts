// Rodada 22: o rosto por quadro medido no VPS. As amostras (centenas de caixas) ficam no R2, em videos/<conta>/<video>/rostos.json; a coluna de custos do vídeo guarda só o registro pequeno
// (custos.rostos_video). Regra única: quem consome só recebe rosto de uma medição que deu certo e passou na validação; pendente, falha, arquivo ausente ou torto = null, e o consumidor cai do lado
// seguro (tela cheia, posição de sempre, elemento descartado). Nunca se adivinha rosto.
import type { Trecho } from "./contrato";
import { lerRostosMedidos, lerRostosResumo, type RostosMedidos, type RostosResumo } from "./tarefa-midia";
import { rostosNoRelogioFinal, type RostosNoFinal } from "./rosto-quadros";

/** Quadros por segundo pedidos ao servidor (o mesmo das bancas). */
export const QUADROS_POR_SEGUNDO_ROSTO = 5;
/** Depois disso sem resposta, a medição conta como perdida (o VPS reiniciou, a tarefa sumiu). */
export const PRAZO_ROSTO_PENDENTE_MS = 10 * 60_000;

export const chaveRostos = (workspaceId: string, id: string) => `videos/${workspaceId}/${id}/rostos.json`;

export type RostosDoVideo =
  | { estado: "pendente"; tarefa_id: string; em: string }
  | { estado: "falhou"; tarefa_id: string; em: string }
  | ({ estado: "ok"; tarefa_id: string; em: string; chave: string } & RostosResumo);

export const rostosPendentes = (tarefa_id: string, agora: Date): RostosDoVideo => ({ estado: "pendente", tarefa_id, em: agora.toISOString() });

/** O que gravar quando o retorno do servidor traz (ou não) o resumo do rosto. */
export function rostosDoRetorno(tarefa_id: string, chave: string, agora: Date, audio: { rostos?: unknown; rosto_falhou?: true } | undefined): RostosDoVideo {
  const resumo = audio?.rostos && !audio.rosto_falhou ? lerRostosResumo(audio.rostos) : null;
  return resumo ? { estado: "ok", tarefa_id, em: agora.toISOString(), chave, ...resumo } : { estado: "falhou", tarefa_id, em: agora.toISOString() };
}

function registro(custos: Record<string, unknown>): RostosDoVideo | null {
  const r = custos.rostos_video as Partial<RostosDoVideo> | undefined;
  return r && typeof r === "object" && typeof r.estado === "string" && typeof r.tarefa_id === "string" ? (r as RostosDoVideo) : null;
}

/** Ainda esperando o servidor? (Quem prefere esperar um pouco antes de montar o plano olha isto; passou do prazo, segue sem rosto.) */
export function rostoPendente(custos: Record<string, unknown>, agora: Date): boolean {
  const r = registro(custos);
  return !!r && r.estado === "pendente" && agora.getTime() - Date.parse(r.em) < PRAZO_ROSTO_PENDENTE_MS;
}

/** O id da tarefa de áudio que espera a medição (para aceitar o retorno tardio, depois que a tarefa atual do vídeo já mudou). */
export const tarefaDoRosto = (custos: Record<string, unknown>): string | null => {
  const r = registro(custos);
  return r?.estado === "pendente" ? r.tarefa_id : null;
};

/** A medição deu certo e o arquivo existe? Devolve a chave no R2. */
export function chaveDoRosto(custos: Record<string, unknown>): string | null {
  const r = registro(custos);
  return r?.estado === "ok" && typeof r.chave === "string" ? r.chave : null;
}

/** Baixa e valida as amostras. Qualquer problema (sem registro, arquivo ausente, JSON torto, fora dos limites): null. */
export async function carregarRostos(custos: Record<string, unknown>, baixar: (chave: string) => Promise<Uint8Array>): Promise<RostosMedidos | null> {
  const chave = chaveDoRosto(custos);
  if (!chave) return null;
  try {
    return lerRostosMedidos(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await baixar(chave))));
  } catch {
    return null;
  }
}

/**
 * O rosto por quadro no relógio e na tela do vídeo FINAL (o que plano, legenda, gancho e elementos esperam). O tamanho do original vem da própria medição (com a rotação do celular já aplicada).
 */
export function rostosParaOFinal(m: RostosMedidos, trechos: readonly Trecho[], zoomEm: (t_final_ms: number) => number = () => 1): RostosNoFinal[] {
  return rostosNoRelogioFinal(m.amostras, trechos, m.origem, zoomEm);
}
