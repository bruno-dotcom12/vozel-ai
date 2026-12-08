// Rodada 17 (Frente A): as regras do motor que o Bruno aprovou e a prova curta ligou (src/lib/regras-motor/contrato.ts)
// entram no avaliador como perguntas de sim, não ou não sei, ao lado das de perguntas.ts. Cada uma tem id RM-<8 primeiros
// do uuid> e o critério que a regra deu. Elas só tiram ponto: nunca abrem portão (a mesma decisão do Bruno sobre K4 e K5).
// O avaliador não lê o banco: quem chama passa a lista (EntradaAvaliacao.regras); sem regra ligada, nada muda.
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import type { Pergunta } from "./perguntas";
import { PESOS, type Criterio } from "./tipos";
import { notasR19Ligada } from "@/lib/motor/notas-r19";

/** Teto de perguntas das regras por peça: mais que isso pesa no prompt e dilui a atenção do modelo nas outras. */
export const MAX_PERGUNTAS_RM = 12;

const CRITERIOS = Object.keys(PESOS) as Criterio[];

/** Minúsculas e sem acento: "História" e "historia" são o mesmo critério. */
const chave = (t: string) => (t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export const criterioDaRegra = (criterio: string): Criterio | null => CRITERIOS.find((c) => c === chave(criterio)) ?? null;

/** O id da pergunta: RM- e os 8 primeiros caracteres do uuid da regra. */
export const idDaPerguntaRM = (uuid: string) => `RM-${uuid.slice(0, 8)}`;

export const ehPerguntaRM = (id: string) => /^RM-[0-9a-f]{8}$/i.test(id);

/**
 * As perguntas das regras ligadas para esta peça. `formato` é o da peça: o de `Formato` em lib/types, ou "roteiro";
 * sem ele (desconhecido), vale só a regra de todos os formatos. Critério que não é da régua é ignorado, sem lançar:
 * o motor nunca cai por causa de uma regra. Ordem por id (o prompt fica igual entre chamadas); acima do teto, ficam as
 * ligadas mais recentemente.
 */
/**
 * Rodada 19, Onda 5 (NOTAS_R19=1, T2): a pergunta do avaliador do post sobre o gancho. É da régua, não de uma regra do banco: entra ao lado das
 * perguntas das regras ligadas, só tira ponto e nunca abre portão. O id tem o formato RM-<8 hex> que o avaliador já sabe ler.
 */
export const PERGUNTA_DO_GANCHO_PAGO: Pergunta = {
  id: "RM-19a0c0de",
  regra: "gancho pago (R19)",
  criterio: "gancho",
  texto: "O post entrega o que o gancho promete (o desfecho, o motivo, o que aconteceu depois), sem deixar a capa sem resposta nas lâminas?",
};

export function perguntasDasRegras(regras: readonly RegraMotor[] | undefined, formato?: string): Pergunta[] {
  const elegiveis = (regras ?? [])
    .filter((r) => r.estado === "ligada" && r.pergunta && criterioDaRegra(r.pergunta.criterio) && (r.alcance.formatos.length === 0 || (formato !== undefined && r.alcance.formatos.includes(formato))))
    .sort((a, b) => (b.ligada_em ?? "").localeCompare(a.ligada_em ?? ""))
    .slice(0, MAX_PERGUNTAS_RM);
  return elegiveis
    .map((r): Pergunta => ({
      id: idDaPerguntaRM(r.id),
      regra: `regra do motor ${r.id.slice(0, 8)}`,
      criterio: criterioDaRegra(r.pergunta!.criterio)!,
      texto: r.pergunta!.texto,
      ...(r.pergunta!.ruim_se_sim ? { ruim_se_sim: true as const } : {}),
    }))
    .concat(notasR19Ligada() ? [PERGUNTA_DO_GANCHO_PAGO] : [])
    .sort((a, b) => a.id.localeCompare(b.id));
}
