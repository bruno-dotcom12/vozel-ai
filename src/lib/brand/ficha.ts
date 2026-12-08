// Ficha da marca (Rodada 10, Forja C1): o que a marca é e o que ela nunca faria, tirado do site (home e páginas
// internas), do Instagram público e do que o founder contou, na mesma chamada do entendimento (contexto/entender.ts).
// Vai no contexto confirmado da conta (entendimento.ficha), no CONTEXTO do motor (fichaMarcaParaContexto), na guarda
// de concorrente (qualidade/guarda-marca.ts) e na checagem por IA da Lente ("a marca postaria isso?").
// Caso que motivou: apple.com gerou posts comparando Apple x Samsung; o entendimento não sabia o porte nem o que a
// marca nunca faria, e a objeção do founder ("se é melhor que a Samsung") virou tema.
import { z } from "zod";
import { semAcento } from "./nome";

export interface FichaMarca {
  /** O lugar da marca em uma frase (premium, popular, especialista local...). */
  posicionamento?: string;
  /** Texto livre: "grande marca", "média empresa", "pequena empresa", "profissional autônomo". */
  porte?: string;
  /** Como a marca fala, pelo site e pelos posts reais. */
  tom?: string;
  /** Idioma em que a marca publica ("pt-BR", "en"). */
  idioma?: string;
  /** O que a marca nunca faria num post (até 6). */
  nunca_faria?: string[];
  /** true só quando o founder pediu por escrito a comparação com concorrente pelo nome (founderPediuComparacao). */
  cita_concorrente?: boolean;
  /** Concorrentes e os produtos mais conhecidos deles ("Samsung", "Galaxy"), que o post nunca cita (até 12): servem à guarda. */
  concorrentes?: string[];
  /** Rodada 11: o founder editou a ficha em Sobre você. O entendimento de novo não apaga o que ele escreveu (juntarFichas). */
  editada_pelo_founder?: boolean;
  /**
   * Rodada 15B: o founder marcou se a marca fala com regionalismo ("teu", "bah", "uai") e qual ("gaúcho"). Vence a
   * leitura das legendas (motor/marca-voz.ts). Ausente: o motor lê da própria conta e do contexto.
   */
  fala_regional?: { usa: boolean; jeito?: string };
}

const LIMITES = { posicionamento: 300, porte: 60, tom: 200, idioma: 20 } as const;
const MAX_NUNCA = 6;
const MAX_CONCORRENTES = 12;

const texto = (max: number) => z.string().trim().min(1).max(max).optional();
export const fichaMarcaSchema = z.object({
  posicionamento: texto(LIMITES.posicionamento),
  porte: texto(LIMITES.porte),
  tom: texto(LIMITES.tom),
  idioma: texto(LIMITES.idioma),
  nunca_faria: z.array(z.string().trim().min(1).max(160)).max(MAX_NUNCA).optional(),
  cita_concorrente: z.boolean().optional(),
  concorrentes: z.array(z.string().trim().min(1).max(80)).max(MAX_CONCORRENTES).optional(),
  editada_pelo_founder: z.boolean().optional(),
  fala_regional: z.object({ usa: z.boolean(), jeito: z.string().trim().min(1).max(60).optional() }).optional(),
});

const corteTexto = (v: unknown, max: number) => {
  if (typeof v !== "string") return undefined;
  const t = v.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return t || undefined;
};
const corteLista = (v: unknown, maxItens: number, maxTexto: number) => {
  if (!Array.isArray(v)) return undefined;
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const x of v) {
    const t = corteTexto(x, maxTexto);
    if (!t || vistos.has(t.toLowerCase())) continue;
    vistos.add(t.toLowerCase());
    out.push(t);
    if (out.length >= maxItens) break;
  }
  return out.length ? out : undefined;
};

/** A ficha que o modelo devolveu dentro dos limites; o que não é ficha vira undefined (o entendimento segue sem ela). */
export function cortarFicha(bruto: unknown): FichaMarca | undefined {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return undefined;
  const b = bruto as Record<string, unknown>;
  const f: FichaMarca = {
    posicionamento: corteTexto(b.posicionamento, LIMITES.posicionamento),
    porte: corteTexto(b.porte, LIMITES.porte),
    tom: corteTexto(b.tom, LIMITES.tom),
    idioma: corteTexto(b.idioma, LIMITES.idioma),
    nunca_faria: corteLista(b.nunca_faria, MAX_NUNCA, 160),
    cita_concorrente: typeof b.cita_concorrente === "boolean" ? b.cita_concorrente : undefined,
    concorrentes: corteLista(b.concorrentes, MAX_CONCORRENTES, 80),
    editada_pelo_founder: b.editada_pelo_founder === true ? true : undefined,
    fala_regional: falaRegional(b.fala_regional),
  };
  const limpa = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)) as FichaMarca;
  return Object.keys(limpa).length ? limpa : undefined;
}

function falaRegional(v: unknown): FichaMarca["fala_regional"] {
  if (!v || typeof v !== "object" || typeof (v as { usa?: unknown }).usa !== "boolean") return undefined;
  const { usa, jeito } = v as { usa: boolean; jeito?: unknown };
  const j = usa ? corteTexto(jeito, 60) : undefined;
  return j ? { usa, jeito: j } : { usa };
}

const PEDIDO = /\b(pode|podem|quero|queremos|queria|gostaria|prefiro|vale)\b[^.!?;]{0,50}\b(citar|cite|mencionar|mencione|nomear|comparar|compare|comparando|comparacao|comparativo)/;
const NEGACAO = /\b(nao|nunca|jamais|sem)\b[^.!?;]{0,40}\b(cit|mencion|nome|compar)/;
const ALVO = /concorr|\bnomes?\b|\bmarcas?\b/;

/**
 * O founder pediu, por escrito, para comparar com concorrente pelo nome? Citar o concorrente numa dúvida do cliente
 * ("se é melhor que a Samsung") não é pedido. Decisão do Bruno (01/10): concorrente pelo nome nunca, salvo pedido.
 */
export function founderPediuComparacao(texto: string | null | undefined): boolean {
  for (const frase of (texto ?? "").split(/[.!?;\n]+/)) {
    const n = semAcento(frase).toLowerCase();
    if (!PEDIDO.test(n) || NEGACAO.test(n)) continue;
    if (ALVO.test(n) || /\bcom (a |o |os |as )?\p{Lu}/u.test(frase)) return true;
  }
  return false;
}

export interface FichaMarcaContexto {
  posicionamento?: string;
  porte?: string;
  tom?: string;
  idioma?: string;
  nunca_faria?: string[];
  /** Nomes que o post nunca cita (a guarda em código bloqueia de qualquer jeito). */
  nunca_citar?: string[];
}

/** A ficha como vai no CONTEXTO do motor. Sem nada para dizer, null. */
export function fichaMarcaParaContexto(f: FichaMarca | null | undefined): FichaMarcaContexto | null {
  if (!f) return null;
  const c: FichaMarcaContexto = {
    ...(f.posicionamento ? { posicionamento: f.posicionamento } : {}),
    ...(f.porte ? { porte: f.porte } : {}),
    ...(f.tom ? { tom: f.tom } : {}),
    ...(f.idioma ? { idioma: f.idioma } : {}),
    ...(f.nunca_faria?.length ? { nunca_faria: f.nunca_faria } : {}),
    ...(f.concorrentes?.length && f.cita_concorrente !== true ? { nunca_citar: f.concorrentes } : {}),
  };
  return Object.keys(c).length ? c : null;
}

/** O que o founder edita em Sobre você: com a ficha editada, esses campos ficam como ele escreveu. */
const EDITAVEIS = ["posicionamento", "tom", "nunca_faria", "cita_concorrente", "fala_regional"] as const;

/**
 * Ficha nova (entendimento de novo, founder refez o onboarding) junto da salva. Se o founder editou a salva, os campos
 * que ele edita ficam como estão (e o interruptor de citar concorrente não liga sozinho); porte e idioma vêm da nova;
 * os concorrentes somam as duas listas (para a guarda, nome a mais só protege). Sem edição, vale a nova.
 */
export function juntarFichas(nova: FichaMarca | null | undefined, salva: FichaMarca | null | undefined): FichaMarca | undefined {
  if (!salva?.editada_pelo_founder) return nova ?? undefined;
  const base: FichaMarca = { ...(nova ?? {}) };
  for (const c of EDITAVEIS) delete base[c];
  const doFounder = Object.fromEntries(EDITAVEIS.filter((c) => salva[c] !== undefined).map((c) => [c, salva[c]]));
  const concorrentes = [...new Set([...(salva.concorrentes ?? []), ...(nova?.concorrentes ?? [])])].slice(0, MAX_CONCORRENTES);
  return {
    ...base,
    ...doFounder,
    ...(concorrentes.length ? { concorrentes } : {}),
    ...(nova ? {} : { ...salva }),
    editada_pelo_founder: true,
  };
}
