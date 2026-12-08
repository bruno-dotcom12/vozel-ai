// Créditos do piloto na tela (Rodada 11): saldo discreto no menu, custo antes de ação cara e a mensagem de sem crédito
// (402 das rotas cobradas, com o contato) no lugar do erro genérico. Contrato do servidor em src/lib/creditos/contrato.ts.
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS, textoDoCusto, textoDoCustoDasImagens, type AcaoCreditada, type RespostaCreditos } from "@/lib/creditos/contrato";

export { textoDoCusto, textoDoCustoDasImagens };

/** Evento que o menu ouve para buscar o saldo de novo depois de uma ação cobrada. */
export const OUVIR_CREDITOS = "vozel:creditos";
/** Evento de falta de crédito: a tela mostra o aviso uma vez, mesmo onde o erro da ação é engolido (capa automática). */
export const OUVIR_SEM_CREDITOS = "vozel:sem-creditos";

/** "38 créditos este mês". */
export function textoDoSaldo(saldo: number): string {
  return `${saldo} ${saldo === 1 ? "crédito" : "créditos"} este mês`;
}

/** "Renova em 31/10." (vazio se a data não vale). */
export function detalheDaRenovacao(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `Renova em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })}.`;
}

/** Saldo que não cobre a ação, antes de começar (auditoria da noite, A5): "A primeira pauta usa 15 créditos e você tem 12." */
export function textoDoSaldoCurto(oQue: string, creditos: number, saldo: number): string {
  return `${oQue} ${textoDoCusto(creditos)} e você tem ${saldo}.`;
}

/** A frase de sem crédito com o contato. */
export const FRASE_SEM_CREDITOS = `${MSG_SEM_CREDITOS} ${CONTATO_CREDITOS}`;

/**
 * A resposta (ou o evento do stream) é de falta de crédito? Devolve a frase para a tela, ou null. Vale o 402 das rotas
 * e o evento {tipo: "erro", status: 402} do stream da capa.
 */
export function erroDeCredito(status: number, corpo: unknown): string | null {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  if (status !== 402 && c.codigo !== "sem_creditos" && c.status !== 402) return null;
  const texto = typeof c.erro === "string" ? c.erro : typeof c.mensagem === "string" ? c.mensagem : "";
  return texto.includes(MSG_SEM_CREDITOS) && texto.includes(CONTATO_CREDITOS) ? texto : FRASE_SEM_CREDITOS;
}

/** A mensagem para a tela: a de crédito primeiro, depois a do servidor, depois a padrão. */
export function mensagemDeErro(status: number, corpo: unknown, padrao: string): string {
  const credito = erroDeCredito(status, corpo);
  if (credito) return credito;
  const erro = corpo && typeof corpo === "object" ? (corpo as { erro?: unknown }).erro : null;
  return typeof erro === "string" && erro.trim() ? erro : padrao;
}

/** Saldo e preços (com ?acao=, o custo dela e se cabe). Sem conta, créditos fora do ar ou rede caída: null. */
export async function buscarCreditos(acao?: AcaoCreditada): Promise<RespostaCreditos | null> {
  try {
    const r = await fetch(`/api/conta/creditos${acao ? `?acao=${acao}` : ""}`, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as RespostaCreditos;
  } catch {
    return null;
  }
}

/** Uma busca do saldo dividida por todos os componentes da tela (menu, cards, botões), por alguns segundos. */
let emVoo: { em: number; promessa: Promise<RespostaCreditos | null> } | null = null;
const VALIDADE_MS = 5000;

/** Saldo e preços da conta, numa busca só para a tela toda. avisarCreditosMudaram() força buscar de novo. */
export function creditosDaConta(): Promise<RespostaCreditos | null> {
  if (!emVoo || Date.now() - emVoo.em > VALIDADE_MS) emVoo = { em: Date.now(), promessa: buscarCreditos() };
  return emVoo.promessa;
}

/** Avisa o menu e os botões que o saldo mudou (depois de uma ação cobrada, deu certo ou não). */
export function avisarCreditosMudaram(): void {
  emVoo = null;
  try {
    window.dispatchEvent(new Event(OUVIR_CREDITOS));
  } catch {
    /* fora do navegador */
  }
}

/** Avisa a tela que faltou crédito (o aviso com o contato aparece) e que o saldo mudou. */
export function avisarSemCreditos(): void {
  try {
    window.dispatchEvent(new Event(OUVIR_SEM_CREDITOS));
  } catch {
    /* fora do navegador */
  }
  avisarCreditosMudaram();
}

/**
 * O erro de um cliente (ErroConta das rotas /api/conta, ou Error com a frase do servidor) é de falta de crédito?
 * Devolve a frase com o contato, ou null.
 */
export function creditoDoErro(e: unknown): string | null {
  if (!(e instanceof Error)) return null;
  const x = e as Error & { status?: unknown; codigo?: unknown };
  if (x.status === 402 || x.codigo === "sem_creditos") return e.message.includes(CONTATO_CREDITOS) ? e.message : FRASE_SEM_CREDITOS;
  return e.message.includes(MSG_SEM_CREDITOS) ? (e.message.includes(CONTATO_CREDITOS) ? e.message : FRASE_SEM_CREDITOS) : null;
}
