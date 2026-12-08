/** Dados autenticados da conta; nunca inferir consentimento de uma foto pública ou de texto do post. */
export interface PessoasContaR21 {
 contaId: string;
 pessoa?: { id: string; papel: "founder" | "cliente" | "terceiro"; origem: "rosto_redes" | "arroba_founder"; referenciaIndividual: string };
 consentimento?: { explicito: boolean; contaId: string; pessoaId: string; revogado?: boolean };
}
export function politicaPessoasR21(contexto?: PessoasContaR21) {
 const p = contexto?.pessoa, c = contexto?.consentimento;
 const consentida = !!(p?.papel === "founder" && p.id.trim() && contexto?.contaId.trim() && (p.origem === "rosto_redes" || p.origem === "arroba_founder") && p.referenciaIndividual && c?.explicito === true && !c.revogado && c.contaId === contexto?.contaId && c.pessoaId === p.id);
 return { modo: consentida ? "semelhanca_consentida" as const : "sem_rosto" as const, pessoaId: consentida ? p!.id : null, referencia: consentida ? p!.referenciaIndividual : null };
}
export const SEM_ROSTO_R21 = "People are optional: hands holding objects, body with head outside the frame, or a person strictly from behind. Never show any human face, even partial, distant, in reflections or posters. Never imitate a real person. Objects, category products and environments are also allowed. Fictional illustration, never evidence of the actual company product, premises, team or customer.";
export function regraPessoasR21(contexto?: PessoasContaR21, referenciaVerificada = false): string {
 return politicaPessoasR21(contexto).modo === "semelhanca_consentida" && referenciaVerificada ? "Only the consenting adult founder in the attached isolated reference may be depicted with likeness. No customers, third parties or additional faces. Never transfer identity from public photos. Fictional generated illustration, not documentary evidence. No children, text or logos." : SEM_ROSTO_R21;
}
