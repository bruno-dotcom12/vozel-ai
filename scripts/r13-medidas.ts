// Medidas da auditoria da cadeia de virais (Rodada 13, Prisma). Puras e sem IA: cada uma decide um "passa" ou
// "falha" do relatório (scripts/r13-auditoria-cadeia.ts e scripts/r13-amostra.ts --comparar). Escritas à parte do
// motor e do portão de propósito: a auditoria confere o que o motor promete com uma régua própria (tests/r13-medidas).
import type { FormatoMotor } from "@/lib/motor/constantes";
import type { FormatoAnalise, LayoutCapa, ReceitaViral } from "@/lib/radar/analise-contrato";
import type { MoldeCapa } from "@/lib/render/capa-viral";
import { dentroDaFaixa, faixaDeLaminas, receitaCurta } from "@/lib/motor/laminas";
import type { PostGerado, TemplateId } from "@/lib/types";

/** Palavras de um texto (só as que têm letra ou número). */
export const palavras = (t: string | null | undefined) => (t ?? "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** O formato do motor de cada formato da análise (o mesmo mapa do app; vídeo não vira post). */
const DO_VIRAL: Record<Exclude<FormatoAnalise, "video">, FormatoMotor> = {
  carrossel: "carrossel",
  "imagem-unica": "estatico",
  lista: "estatico",
  "antes-depois": "estatico",
  "print-tweet": "print_de_tweet",
  citacao: "citacao",
  "dado-impacto": "dado_de_impacto",
  "bastidor-founder": "bastidor",
};
const IMAGEM_UNICA: FormatoMotor[] = ["estatico", "citacao", "dado_de_impacto"];

/** Lista com tantas lâminas ou mais na receita é carrossel (o motor segue assim; com 1 ou 2, imagem única). */
const LISTA_CARROSSEL = 3;
const listaLonga = (viral: FormatoAnalise, laminas?: number) => viral === "lista" && (laminas ?? 0) >= LISTA_CARROSSEL;

/**
 * O post seguiu o formato do viral de origem (imagem única do viral aceita citação e número em destaque; a lista com 3
 * lâminas ou mais na receita pede carrossel).
 */
export function formatoBate(viral: FormatoAnalise, doPost: FormatoMotor | undefined, laminas?: number): boolean {
  if (!doPost || viral === "video") return false;
  const alvo = listaLonga(viral, laminas) ? "carrossel" : DO_VIRAL[viral];
  return alvo === doPost || (alvo === "estatico" && IMAGEM_UNICA.includes(doPost));
}

const UNICA_NO_APP = ["imagem-unica", "lista", "citacao", "dado-impacto", "antes-depois"];
/** Os formatos do app (post.formato) que cada formato de viral aceita: carrossel só carrossel, print só print. */
export function formatoDoAppBate(viral: FormatoAnalise, doApp: string, laminas?: number): boolean {
  if (viral === "video") return false;
  if (listaLonga(viral, laminas)) return doApp === "carrossel";
  if (viral === "carrossel" || viral === "print-tweet" || viral === "bastidor-founder") return doApp === viral;
  return UNICA_NO_APP.includes(doApp);
}

/** Slides do post dentro da faixa-alvo da receita: a mesma régua do pedido e do portão (src/lib/motor/laminas.ts). */
export function laminasBatem(slides: number, laminas: number): boolean {
  return dentroDaFaixa(slides, faixaDeLaminas(laminas));
}

/** Templates cuja capa segue o viral (lista, checklist e antes e depois têm desenho próprio). */
const COM_CAPA_VIRAL: TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "bastidor", "print-x"];

/**
 * O molde que a capa do viral pede na arte, pela régua do plano (docs/rodada-13): foto cheia e objeto pedem foto
 * cheia; foto metade e colagem, foto metade; pessoa falando, rosto (sem rosto, foto cheia); número gigante, um número
 * no título; sem foto, só texto. Template sem capa do viral: null.
 */
export function moldeEsperado(layout: LayoutCapa, o: { template: TemplateId; foto: boolean; rosto: boolean; numero: boolean }): MoldeCapa | null {
  if (!COM_CAPA_VIRAL.includes(o.template)) return null;
  if (o.template === "print-x" || layout === "print") return "print";
  let m: MoldeCapa;
  if (layout === "foto-cheia" || layout === "objeto") m = o.foto ? "foto-cheia" : "so-tipografia";
  else if (layout === "foto-metade" || layout === "colagem") m = o.foto ? "foto-metade" : "so-tipografia";
  else if (layout === "pessoa-falando") m = !o.foto ? "so-tipografia" : o.rosto ? "pessoa-falando" : "foto-cheia";
  else if (layout === "numero-gigante") m = o.numero ? "numero-gigante" : "so-tipografia";
  else m = "so-tipografia";
  return o.template === "dado-impacto" && m === "so-tipografia" ? "numero-gigante" : m;
}

/** Teto de palavras do gancho: as da capa do viral (sem texto na capa, as do gancho dele) + 2, entre 4 e 12. */
export function tetoDoGancho(palavrasCapa: number, textoGanchoViral: string): number {
  const base = palavrasCapa || palavras(textoGanchoViral);
  return Math.min(12, Math.max(4, base + 2));
}

export function ganchoNoTeto(gancho: string, palavrasCapa: number, textoGanchoViral: string): boolean {
  return palavras(gancho) <= tetoDoGancho(palavrasCapa, textoGanchoViral);
}

// ---------- Dinheiro sem R$ ----------

const NUM = "\\d{1,3}(?:\\.\\d{3})*(?:,\\d{1,2})?|\\d+(?:,\\d{1,2})?";
const MULT = "mil|milh(?:ão|ao|ões|oes)|bilh(?:ão|ao|ões|oes)";
/** Palavra de dinheiro na frase. */
const DINHEIRO = /(?:^|[^\p{L}])(dinheiro|fatur\p{L}*|cust\p{L}*|gast\p{L}*|perd\p{L}*|pag\p{L}*|economi\p{L}*|lucr\p{L}*|pre[cç]o|preju[ií]zo|cobr\p{L}*|invest\p{L}*|sal[aá]rio|ticket|caixa|boleto\p{L}*|multa|vend\p{L}*|receita)(?=[^\p{L}]|$)/iu;
/** Palavras que podem vir depois do valor sem dizer o que ele conta ("11 mil em 3 meses"). */
const DEPOIS_OK = /^(em|no|na|nos|nas|por|de|do|da|ao|à|todo|toda|num|numa|só|e|com|sem|para|pra|até|antes|depois|a|este|esse|neste|nesse)$/i;
const VERBO_SO_DINHEIRO = /^(custa|custam|custou|custava|pagou|paguei|pagamos|pagava|cobra|cobrou|cobrava|faturou|faturei|faturamos|gastou|gastei|gastamos|economizou|economizei)$/i;

/**
 * O primeiro valor em dinheiro sem R$ ("11 mil" em "perdeu 11 mil em 3 meses", "300 reais", "150" em "custa 150"),
 * ou null. "11 mil clientes" (o valor conta coisa) e valor com R$ passam.
 */
export function dinheiroSemRS(texto: string): string | null {
  for (const frase of (texto ?? "").split(/(?<=[.!?\n])\s*/)) {
    // "300 reais", "11 mil reais".
    const reais = new RegExp(`(?<![\\p{N},.])\\b(${NUM})(\\s+(?:${MULT}))?\\s+reais\\b`, "iu").exec(frase);
    if (reais && !/R\$\s*$/.test(frase.slice(0, reais.index))) return reais[0].trim();
    // "11 mil" numa frase de dinheiro, sem R$ antes e sem palavra que conta coisa depois.
    for (const m of frase.matchAll(new RegExp(`(${NUM})\\s+(${MULT})(?![\\p{L}])`, "giu"))) {
      if (/R\$\s*$/.test(frase.slice(0, m.index))) continue;
      const depois = frase.slice((m.index ?? 0) + m[0].length).trim().split(/\s+/)[0]?.replace(/[^\p{L}]/gu, "") ?? "";
      if (depois && !DEPOIS_OK.test(depois)) continue;
      if (DINHEIRO.test(frase)) return m[0];
    }
    // "custa 150", "pagou 1.200": verbo que só se usa com dinheiro e valor de 100 para cima ou com centavos.
    for (const m of frase.matchAll(/(?<![\p{L}])(\p{L}+)\s+((?:[1-9]\d{2,}|\d{1,3}\.\d{3})(?:,\d{2})?|\d+,\d{2})(?![\p{N}%])/gu)) {
      if (!VERBO_SO_DINHEIRO.test(m[1])) continue;
      const depois = frase.slice((m.index ?? 0) + m[0].length).trim().split(/\s+/)[0]?.replace(/[^\p{L}]/gu, "") ?? "";
      if (depois && !DEPOIS_OK.test(depois)) continue;
      return m[2];
    }
  }
  return null;
}

// ---------- Rótulo, lista, "salve e mande" ----------

const comparavel = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Índice do slide de número em destaque cujo título repete o número ("O mês fechava em 8 dias úteis" sobre "8 dias úteis"); -1 se nenhum. */
export function rotuloRepeteDestaque(slides: { titulo?: string; texto?: string; visual?: { tipo: string; destaque?: string } | null }[]): number {
  return slides.findIndex((s) => {
    if (s.visual?.tipo !== "numero" || !s.visual.destaque?.trim() || !s.titulo?.trim()) return false;
    const t = comparavel(s.titulo);
    const d = comparavel(s.visual.destaque);
    return !!d && t !== d && ` ${t} `.includes(` ${d} `);
  });
}

const LINHA_NUMERADA = /^\s*(\d{1,2}\s*[.)º°-]\s+\S|\d️?⃣\s*\S)/u;

/** A legenda tem lista numerada (2 linhas numeradas ou mais). */
export function terminaEmLista(legenda: string): boolean {
  return (legenda ?? "").split("\n").filter((l) => LINHA_NUMERADA.test(l)).length >= 2;
}

/** O fim pede salvar e mandar (o mesmo "salve e mande" de 8 em 11 peças da r10). */
export function salveEMande(texto: string): boolean {
  const t = comparavel(texto ?? "");
  return /\b(salve|salva|salvar|salvem)\b/.test(t) && /\b(mande|manda|mandar|mandem|envie|envia|enviar|compartilhe|compartilha|encaminhe)\b/.test(t);
}

// ---------- Repetição ----------

/** Termo (nome, cenário) -> em quantas marcas aparece, só os que aparecem em 2 ou mais. */
export function repetidosEntreMarcas(itens: { marca: string; termos: string[] }[]): Record<string, number> {
  const m = new Map<string, Set<string>>();
  for (const it of itens) for (const t of it.termos) (m.get(t) ?? m.set(t, new Set()).get(t)!).add(it.marca);
  return Object.fromEntries([...m].filter(([, s]) => s.size >= 2).map(([t, s]) => [t, s.size]));
}

/** Os valores que aparecem mais de uma vez, na ordem da primeira repetição. */
export function repetidos(xs: string[]): string[] {
  const vistos = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    if (vistos.has(x) && !out.includes(x)) out.push(x);
    vistos.add(x);
  }
  return out;
}

// ---------- A linha de um post ----------

/** O viral de origem como o banco devolve hoje (null: não está no banco). */
export interface ViralAuditado {
  id: string;
  nicho: string;
  formato: FormatoAnalise | null;
  /** Modelo do radar (nível 2) com a receita válida: serveDeOrigem. */
  modelo: boolean;
  receita: ReceitaViral | null;
  texto_gancho: string;
}

export interface LinhaPost {
  id: string;
  tem_origem: boolean;
  emprestado: boolean | null;
  viral_id: string | null;
  /** Medidas que dependem do viral: null quando o post não tem viral_origem (ou a medida não se aplica). */
  viral_no_banco: boolean | null;
  receita_e_modelo: boolean | null;
  formato_bate: boolean | null;
  laminas: { post: number; receita: number } | null;
  laminas_bate: boolean | null;
  molde: { layout: LayoutCapa; esperado: MoldeCapa | null; arte: MoldeCapa | null } | null;
  molde_bate: boolean | null;
  /**
   * Revisão da R13: o viral tem capa que a arte sabe seguir, mas o post saiu num template sem ela (lista, checklist,
   * antes e depois): a capa do viral se perdeu (conta como falha do molde). null sem viral de origem.
   */
  capa_perdida: boolean | null;
  gancho: { palavras: number; teto: number } | null;
  gancho_bate: boolean | null;
  /** O viral veio do casamento empresa x viral (tem o motivo); null sem viral de origem. */
  casado: boolean | null;
  /** Medidas da régua do Bruno, valem com ou sem viral. */
  gancho_ate_12: boolean;
  dinheiro: string | null;
  rotulo: number;
  lista: boolean;
  salve_mande: boolean;
}

type PostAuditado = Pick<PostGerado, "id" | "formato" | "template" | "gancho" | "slides" | "legendas" | "rede_principal"> &
  Partial<Pick<PostGerado, "formato_motor" | "viral_origem" | "chamada_final" | "destaque">>;

/**
 * A linha da auditoria de um post: o viral de origem (existe, é modelo com receita, mesmo formato, mesmas lâminas ±1,
 * a capa dele chega à arte, gancho no teto) e a régua do Bruno (R$, rótulo, lista, "salve e mande"). `arte.molde` é o
 * molde que o plano da capa da Vitral escolheu (null: a arte desenha a capa de sempre).
 */
export function checarPost(p: PostAuditado, viral: ViralAuditado | null, arte: { molde: MoldeCapa | null; foto: boolean; rosto: boolean }): LinhaPost {
  const o = p.viral_origem;
  const legenda = p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {}).find(Boolean) ?? "";
  const textos = [p.gancho, ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto]), legenda, p.chamada_final ?? ""].join("\n");
  const fim = `${legenda.slice(-400)}\n${p.chamada_final ?? ""}`;
  const base = {
    id: p.id,
    gancho_ate_12: palavras(p.gancho) <= 12,
    dinheiro: dinheiroSemRS(textos),
    rotulo: rotuloRepeteDestaque(p.slides ?? []),
    lista: terminaEmLista(legenda),
    salve_mande: salveEMande(fim),
  };
  if (!o)
    return { ...base, tem_origem: false, emprestado: null, viral_id: null, viral_no_banco: null, receita_e_modelo: null, formato_bate: null, laminas: null, laminas_bate: null, molde: null, molde_bate: null, capa_perdida: null, gancho: null, gancho_bate: null, casado: null };
  const r = viral?.receita ?? null;
  const carrossel = p.formato === "carrossel" && !!r && !receitaCurta(r.laminas.length);
  const titulo = p.slides?.[0]?.titulo || p.gancho;
  const esperado = moldeEsperado(o.capa.layout, { template: p.template, foto: arte.foto, rosto: arte.rosto, numero: p.template === "dado-impacto" || /\d/.test(titulo) });
  // A capa do viral só não se aplica ao antes e depois e à lista curta (desenho próprio, como o pedido indica).
  const capaSeAplica = o.formato !== "antes-depois" && !(o.formato === "lista" && !listaLonga(o.formato, r?.laminas.length));
  const capaPerdida = esperado === null && capaSeAplica;
  const palavrasCapa = r?.capa.palavras ?? o.capa.palavras;
  const teto = tetoDoGancho(palavrasCapa, viral?.texto_gancho ?? "");
  return {
    ...base,
    tem_origem: true,
    emprestado: o.emprestado,
    viral_id: o.id,
    viral_no_banco: !!viral,
    receita_e_modelo: viral ? viral.modelo && !!viral.receita : null,
    // O formato do motor e o do app: o antes e depois sem as fotos sai carrossel de contraste com formato_motor estático.
    formato_bate: formatoBate(o.formato, p.formato_motor, r?.laminas.length) && formatoDoAppBate(o.formato, p.formato, r?.laminas.length),
    laminas: r ? { post: p.slides?.length ?? 0, receita: r.laminas.length } : null,
    laminas_bate: carrossel ? laminasBatem(p.slides?.length ?? 0, r!.laminas.length) : null,
    molde: { layout: o.capa.layout, esperado, arte: arte.molde },
    molde_bate: capaPerdida ? false : esperado === null ? null : esperado === arte.molde,
    capa_perdida: capaPerdida,
    gancho: { palavras: palavras(p.gancho), teto },
    gancho_bate: palavras(p.gancho) <= teto,
    casado: !!o.motivo?.trim(),
  };
}

/** "casamento: N de M vagas pela IA" no log do motor (src/lib/motor/casamento.ts); null quando o casamento não rodou. */
export function casamentoDoLog(log: string[]): { pela_ia: number; vagas: number } | null {
  for (const l of [...log].reverse()) {
    const m = /casamento: (\d+) de (\d+) vagas pela IA/.exec(l);
    if (m) return { pela_ia: Number(m[1]), vagas: Number(m[2]) };
  }
  return null;
}

export interface LinhaRoteiro {
  id: string;
  tem_origem: boolean;
  emprestado: boolean | null;
  viral_id: string | null;
  viral_no_banco: boolean | null;
  receita_e_modelo: boolean | null;
  /** O viral de origem de um roteiro é um Reels. */
  formato_bate: boolean | null;
  gancho_ate_12: boolean;
  dinheiro: string | null;
}

/** A linha da auditoria de um roteiro: o Reels de origem existe, é modelo com receita e é vídeo. */
export function checarRoteiro(
  r: { id: string; gancho: string; cenas?: { fala: string; tela?: string }[]; legenda?: string; chamada_final?: string; viral_origem?: { id: string; emprestado: boolean } },
  viral: ViralAuditado | null,
): LinhaRoteiro {
  const o = r.viral_origem;
  const textos = [r.gancho, ...(r.cenas ?? []).flatMap((c) => [c.fala, c.tela ?? ""]), r.legenda ?? "", r.chamada_final ?? ""].join("\n");
  const base = { id: r.id, gancho_ate_12: palavras(r.gancho) <= 12, dinheiro: dinheiroSemRS(textos) };
  if (!o) return { ...base, tem_origem: false, emprestado: null, viral_id: null, viral_no_banco: null, receita_e_modelo: null, formato_bate: null };
  return {
    ...base,
    tem_origem: true,
    emprestado: o.emprestado,
    viral_id: o.id,
    viral_no_banco: !!viral,
    receita_e_modelo: viral ? viral.modelo && !!viral.receita : null,
    formato_bate: viral ? viral.formato === "video" : null,
  };
}

/** Passa com a fração de acertos na meta (padrão 100%); nada medido é "sem dados". */
export function veredito(ok: number, total: number, meta = 1): "passa" | "falha" | "sem dados" {
  if (!total) return "sem dados";
  return ok / total >= meta - 1e-9 ? "passa" : "falha";
}
