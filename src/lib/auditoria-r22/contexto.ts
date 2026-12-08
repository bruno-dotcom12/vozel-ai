import type { Preferencias } from "@/lib/motor/contrato";
import { auditoriaFounderSchema, auditoriaR22Ligada, type AuditoriaFounder, type InformacaoFounder } from "./contrato";
export interface EntradaInformacao {
    id: string;
    campo: string;
    texto: string;
    origem: string;
    fontes_ids?: string[];
    destino?: InformacaoFounder["destino"];
    literal_obrigatorio?: boolean;
}
/** Não pergunta o que o tipo do campo já resolve. Na dúvida, não publica. Nunca infere obrigação literal. */
export function inferirInformacoes(entradas: EntradaInformacao[]): InformacaoFounder[] {
    return entradas.filter(i => i.texto.trim()).map(i => ({ id: i.id, texto: i.texto, destino: i.destino ?? (/s[oó] contexto|confidencial|privad[oa]|n[aã]o (?:publique|publicar|divulgue)/i.test(i.texto) ? "so_contexto" : /referencia_visual|tipografia|imagem|foto|cena/.test(i.campo) ? "imagem" : /^(problema_cliente|objecao_cliente|diferencial|crenca_contraria|historia|caso_com_numero|negocio|oferta|transcricao_audio)$/.test(i.campo) ? "fala_texto" : "so_contexto"), literal_obrigatorio: i.literal_obrigatorio ?? false, origem: i.origem, fontes_ids: i.fontes_ids ?? [i.id] }));
}
export function auditoriaDasPreferencias(p?: Preferencias | null): AuditoriaFounder | undefined {
    if (!auditoriaR22Ligada())
        return undefined;
    const entradas: EntradaInformacao[] = [];
    for (const [campo, texto] of Object.entries(p?.conhecimento_founder ?? {}))
        if (typeof texto === "string" && texto.trim())
            entradas.push({ id: `founder:${campo}`, campo, texto, origem: "founder" });
    if (p?.founder?.transcricao_audio?.trim())
        entradas.push({ id: "founder:transcricao_audio", campo: "transcricao_audio", texto: p.founder.transcricao_audio, origem: "founder" });
    for (const m of p?.contexto_empresa?.materiais ?? [])
        m.fatos.forEach((f, i) => entradas.push({ id: `material:${m.id}:${i}`, campo: f.campo, texto: f.texto, origem: `material:${m.origem}`, fontes_ids: [m.id], destino: f.destino, literal_obrigatorio: f.literal_obrigatorio }));
    const explicitas = p?.auditoria_founder?.informacoes ?? [];
    // O destino escolhido pelo founder vence a inferência, inclusive se a origem ainda tem outra chave.
    const escolhidas = new Map(explicitas.map(i => [i.id, i]));
    const inferidas = inferirInformacoes(entradas).filter(i => !escolhidas.has(i.id) && !explicitas.some(e => e.texto === i.texto));
    return auditoriaFounderSchema.parse({ informacoes: [...explicitas, ...inferidas], limites_oferta: p?.auditoria_founder?.limites_oferta });
}
/** Tira duplicatas publicáveis; os dados classificados ficam só no bloco com destino explícito. */
export function aplicarAuditoriaNoContexto<T extends object>(ctx: T, a?: AuditoriaFounder): T & {
    auditoria_r22: AuditoriaFounder;
} {
    if (!auditoriaR22Ligada())
        return ctx as T & {
            auditoria_r22: AuditoriaFounder;
        };
    const audit = auditoriaFounderSchema.parse(a ?? {}), restritas = audit.informacoes.filter(i => i.destino !== "fala_texto");
    const limpar = (v: unknown): unknown => typeof v === "string" ? restritas.reduce((s, i) => s.split(i.texto).join(`[informação ${i.id}: ${i.destino}]`), v) : Array.isArray(v) ? v.map(limpar) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpar(x)])) : v;
    return { ...limpar(ctx) as T, auditoria_r22: audit };
}
