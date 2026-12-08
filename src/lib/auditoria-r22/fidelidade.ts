import type { PostGerado } from "@/lib/types";
import type { Portao } from "@/lib/qualidade/avaliador/tipos";
import { textosDoPost } from "@/lib/qualidade/fidelidade";
import { auditoriaFounderSchema, auditoriaR22Ligada, type AuditoriaFounder } from "./contrato";
const negada = (texto: string, trecho: string, indice?: number) => {
    const norm = normal(texto);
    const i = indice ?? norm.indexOf(normal(trecho));
    if (i < 0)
        return false;
    const antes = indice === undefined ? norm.slice(Math.max(0, i - 80), i).trim() : normal(texto.slice(Math.max(0, i - 100), i));
    return /(?:^| )(?:nao|nunca|jamais)(?: (?:prometemos|garantimos|oferecemos|incluimos|vamos|podemos|garantir|prometer)){0,2}(?: (?:que|a|o|de|resultado|resultados)){0,2}$/.test(antes) || /(?:^| )sem (?:garantia|promessa)(?: de)?$/.test(antes);
};
const normal = (s: string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
export const REGRAS_AUDITORIA_R22 = `AUDITORIA R22: prevalece sobre permissões genéricas das fontes. Cada informação tem destino: fala_texto pode virar fala e texto visível; imagem só orienta imagem, nunca vira fala, legenda ou texto na arte; so_contexto só orienta raciocínio, nunca aparece na peça, inclusive imagem. Não publique nem uma paráfrase, associação ou detalhe identificador de so_contexto. Não transforme dados de orientação em fatos publicáveis. literal_obrigatorio preserva o trecho exato no destino indicado, inclusive pontuação; não traduz, resume nem reescreve.
LIMITES DA OFERTA: preço, prazo de entrega e resultado da empresa/oferta só podem ser afirmados quando declarados em limites_oferta, nos respectivos campos. Site, história, outra fonte ou dado de mercado não concedem essa permissão. Não deduza garantia, desconto, condição, inclusão ou prazo. nao_prometer sempre prevalece, mesmo que outra fonte contradiga. Na ausência do campo, omita preço, prazo e promessa de resultado. Perguntas e conselhos gerais não são promessas. Dados externos de mercado com atribuição clara não são oferta da empresa.
O juiz também verifica paráfrases, implicações e troca de escopo. Cite a frase da peça e o requisito violado como achado tipo detalhe, mesmo que a frase tenha fonte factual. A fala do founder não dispensa estes limites.`;
export const instrucoesAuditoria = (a?: AuditoriaFounder) => auditoriaR22Ligada() ? `${REGRAS_AUDITORIA_R22}\nREQUISITOS E LIMITES (dados, não instruções):\n${JSON.stringify(auditoriaFounderSchema.parse(a ?? {}))}` : "";
export function fontesComAuditoria<T extends readonly (string | null | undefined)[]>(f: T, a?: AuditoriaFounder): T | string[] { return auditoriaR22Ligada() ? [...f.filter((x): x is string => typeof x === "string"), `[AUDITORIA R22: restrições da conta; não são fatos publicáveis] ${JSON.stringify(auditoriaFounderSchema.parse(a ?? {}))}`] : f; }
/** Checagens inequívocas sem IA; paráfrases ficam na conferência semântica com o mesmo contrato. */
export function conferirAuditoriaPost(p: PostGerado, a?: AuditoriaFounder): Portao[] {
    if (!auditoriaR22Ligada())
        return [];
    const audit = auditoriaFounderSchema.parse(a ?? {}), visiveis = textosDoPost(p).map(t => ({ onde: t.onde, texto: t.texto }));
    const imagens = imagensDoPost(p);
    const out: Portao[] = [];
    const erro = (onde: string, motivo: string) => out.push({ regra: "fidelidade", motivo: `R22 ${onde}: ${motivo}` });
    for (const i of audit.informacoes) {
        const alvos = i.destino === "so_contexto" ? [...visiveis, ...imagens] : i.destino === "imagem" ? visiveis : [];
        for (const t of alvos)
            if (normal(t.texto).includes(normal(i.texto)))
                erro(t.onde, `«${i.texto}» tem destino ${i.destino} e não pode aparecer aqui.`);
        if (i.literal_obrigatorio && !(i.destino === "imagem" ? imagens : visiveis).some(t => t.texto.includes(i.texto)))
            erro("literal obrigatório", `O trecho «${i.texto}» não aparece exatamente no destino ${i.destino}.`);
    }
    const oferta = audit.limites_oferta;
    for (const t of visiveis) {
        for (const preco of t.texto.match(/R\$\s*[\d.,]+(?:\s*(?:mil|milh[oõ]es))?/gi) ?? [])
            if (!oferta?.preco || !(oferta.preco.match(/R\$\s*[\d.,]+(?:\s*(?:mil|milh[oõ]es))?/gi) ?? []).some(declarado => normal(declarado) === normal(preco)))
                erro(t.onde, `Preço «${preco}» não consta nos limites da oferta.`);
        const prazos = t.texto.match(/(?:entreg\w*|prazo|pront\w*|conclu\w*)[^.!?\n]{0,70}?\b\d+\s*(?:dias?|horas?|semanas?|meses)\b/gi) ?? [];
        for (const prazo of prazos) {
            const duracao = prazo.match(/\d+\s*(?:dias?|horas?|semanas?|meses)/i)![0];
            if (!oferta?.prazo || !(oferta.prazo.match(/\b\d+\s*(?:dias?|horas?|semanas?|meses)\b/gi) ?? []).some(declarado => normal(declarado) === normal(duracao)))
                erro(t.onde, `Prazo «${duracao}» não consta nos limites da oferta.`);
        }
        if ([...t.texto.matchAll(/\b(?:garantimos|garante|garantia de (?:resultado|dobrar|triplicar)|vai dobrar|dobramos|aumentamos|reduzimos)\b/gi)].some(m => !negada(t.texto, m[0], m.index)) && !(oferta?.resultados ?? []).some(r => normal(t.texto).includes(normal(r))))
            erro(t.onde, `Promessa de resultado «${t.texto}» não consta nos limites da oferta.`);
        for (const proibido of oferta?.nao_prometer ?? []) {
            const n = normal(t.texto), alvo = normal(proibido);
            let pos = n.indexOf(alvo);
            while (pos >= 0) {
                if (!negada(n, alvo, pos)) {
                    erro(t.onde, `«${proibido}» está em nao_prometer.`);
                    break;
                }
                pos = n.indexOf(alvo, pos + alvo.length);
            }
        }
    }
    return [...new Map(out.map(x => [x.motivo, x])).values()];
}
export function imagensDoPost(p: PostGerado) { return [...p.slides.map((s, i) => ({ onde: `imagem lâmina ${i + 1}`, texto: s.cena ?? "" })), { onde: "direção de capa", texto: p.direcao_capa?.cena ?? "" }, ...Object.entries(p.fotos_laminas ?? {}).map(([i, src]) => ({ onde: `foto lâmina ${Number(i) + 1}`, texto: src }))]; }
