// Ciclo de aprendizado: os números dos posts publicados (lidos da Zernio ou digitados em "Já postei": alcance, curtidas,
// comentários, salvos, compartilhamentos) e os "Chegou algo" (lead, cliente, convite) viram, sem IA, um resumo do que
// funcionou e do que não funcionou. Quando a maioria dos posts tem salvamentos e compartilhamentos, é essa a métrica
// (por alcance): é o que mais faz um post circular. O "Chegou algo" é o sinal mais forte (um lead vale mais que mil
// curtidas). Nada de benchmark externo: cada grupo é comparado só com a mediana do próprio founder.
import type { CalendarioItem, Formato, PostGerado, Rede } from "@/lib/types";
import { NOMES_FORMATO, ultimaPorPost, type ResultadoPost } from "@/lib/feedback";
import type { Aprendizados, OrigemTema } from "./contrato";
import { referenciaDoPadrao } from "./local-founder";

/** Um post publicado com o que se sabe dele e os números que o founder informou. */
export interface DesempenhoPost {
  post_id: string;
  rede: string;
  formato: Formato;
  gancho: string;
  origem_tema: OrigemTema | "";
  /** Id do padrão (ou o nome, quando o post não trouxe id). */
  padrao: string;
  objetivo: string;
  dia_semana: string;
  horario: string;
  curtidas: number | null;
  comentarios: number | null;
  compartilhamentos: number | null;
  salvamentos: number | null;
  alcance: number | null;
  /** Interações somadas sobre o alcance, em %, com uma casa. null sem alcance informado. */
  engajamento_pct: number | null;
  /** Salvamentos + compartilhamentos sobre o alcance, em %, com duas casas. null sem alcance ou sem nenhum dos dois. */
  salvar_compartilhar_pct?: number | null;
  /** "Chegou algo" ligados ao post: quantos e o peso somado (lead e cliente 3, convite e imprensa 2...). */
  sinais?: { n: number; peso: number };
}

/** Um "Chegou algo" ligado a um post, com o peso do tipo. */
export interface SinalDoPost {
  post_id: string;
  peso: number;
}

export interface GrupoAprendizado {
  chave: string;
  nome: string;
  /** Quantos posts com alcance informado entram no grupo. */
  n: number;
  engajamento_medio_pct: number;
  vs_mediana: "acima" | "abaixo" | "na mediana";
  /** Menos de 3 posts: sinal fraco, só para testar de novo. */
  amostra_pequena: boolean;
  /** "Chegou algo" dos posts do grupo (todos, com ou sem número). */
  sinais?: { n: number; peso: number };
}

export interface AprendizadosCalculados {
  /** Posts com alcance informado (os únicos que entram na conta). */
  n_posts: number;
  /**
   * Métrica comparada: "salvar_compartilhar" (salvamentos + compartilhamentos por alcance) quando a maioria dos posts
   * tem esses números; senão "engajamento" (todas as interações por alcance). engajamento_medio_pct e a mediana são dela.
   */
  metrica?: "engajamento" | "salvar_compartilhar";
  /** Mediana da métrica por post do próprio founder, em %. null sem dado. */
  mediana_engajamento_pct: number | null;
  /** "Chegou algo" ligados a posts, no total. */
  sinais?: { n: number; peso: number };
  por_formato: GrupoAprendizado[];
  por_origem_tema: GrupoAprendizado[];
  por_padrao: GrupoAprendizado[];
  por_rede: GrupoAprendizado[];
}

const pct = (x: number) => Math.round(x * 1000) / 10;
const n0 = (v: number | null | undefined) => (typeof v === "number" && v > 0 ? v : 0);

/**
 * Posts publicados com números (ou com um "Chegou algo"), casados com o post e o slot do calendário da análise de
 * origem.
 */
export function desempenhoDosPosts(resultados: ResultadoPost[], posts: PostGerado[] = [], calendario: CalendarioItem[] = [], sinais: SinalDoPost[] = []): DesempenhoPost[] {
  const porId = new Map(posts.map((p) => [p.id, p]));
  const slot = new Map(calendario.map((c) => [c.post_id, c]));
  const sinaisDo = new Map<string, { n: number; peso: number }>();
  for (const s of sinais) {
    const a = sinaisDo.get(s.post_id) ?? { n: 0, peso: 0 };
    sinaisDo.set(s.post_id, { n: a.n + 1, peso: a.peso + s.peso });
  }
  const linha = (r: ResultadoPost): DesempenhoPost => {
    const p = porId.get(r.post_id);
    const c = slot.get(r.post_id);
    const interacoes = n0(r.curtidas) + n0(r.comentarios) + n0(r.salvamentos) + n0(r.compartilhamentos);
    const temSC = typeof r.salvamentos === "number" || typeof r.compartilhamentos === "number";
    const s = sinaisDo.get(r.post_id);
    return {
      post_id: r.post_id,
      rede: p?.rede_principal ?? "",
      formato: r.formato,
      gancho: p?.gancho ?? "",
      origem_tema: p ? (p.origem_tema ?? "site") : "",
      padrao: p?.padrao_inspirador || p?.padrao_referencia?.nome || "",
      objetivo: p?.enderecamento?.objetivo ?? p?.objetivo ?? "",
      dia_semana: c?.dia_semana ?? "",
      horario: c?.horario ?? "",
      curtidas: r.curtidas ?? null,
      comentarios: r.comentarios ?? null,
      compartilhamentos: r.compartilhamentos ?? null,
      salvamentos: r.salvamentos ?? null,
      alcance: r.alcance ?? null,
      engajamento_pct: r.alcance && r.alcance > 0 ? pct(interacoes / r.alcance) : null,
      ...(temSC && r.alcance && r.alcance > 0 ? { salvar_compartilhar_pct: Math.round(((n0(r.salvamentos) + n0(r.compartilhamentos)) / r.alcance) * 10000) / 100 } : {}),
      ...(s ? { sinais: s } : {}),
    };
  };
  const ultimos = ultimaPorPost(resultados);
  const comNumero = ultimos.filter((r) => [r.curtidas, r.comentarios, r.salvamentos, r.alcance, r.compartilhamentos].some((v) => typeof v === "number"));
  // Post com "Chegou algo" e sem número (publicado por fora, sem "Já postei" com números) também ensina.
  const vistos = new Set(comNumero.map((r) => r.post_id));
  const soSinal = ultimos.filter((r) => !vistos.has(r.post_id) && sinaisDo.has(r.post_id));
  for (const [postId] of sinaisDo) {
    const p = porId.get(postId);
    if (!vistos.has(postId) && !soSinal.some((r) => r.post_id === postId) && p) {
      soSinal.push({ analise_id: "", post_id: postId, dominio: "", formato: p.formato, curtidas: null, comentarios: null, salvamentos: null, alcance: null });
    }
  }
  return [...comNumero, ...soSinal].map(linha);
}

function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round(((s[m - 1] + s[m]) / 2) * 10) / 10;
}

/** Até 10% de diferença da mediana conta como "na mediana". */
function comparar(media: number, med: number): GrupoAprendizado["vs_mediana"] {
  const folga = Math.max(0.1, med * 0.1);
  if (media > med + folga) return "acima";
  if (media < med - folga) return "abaixo";
  return "na mediana";
}

const NOMES_ORIGEM: Record<OrigemTema, string> = {
  founder: "Posts do que você contou",
  site: "Posts tirados do site",
  noticia: "Notícias comentadas",
  nicho: "Posts do padrão do nicho",
};
const NOMES_REDE: Record<Rede, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };

type Valor = (d: DesempenhoPost) => number | null;

function agrupar(ds: DesempenhoPost[], chave: (d: DesempenhoPost) => string, nome: (k: string) => string, med: number | null, valor: Valor): GrupoAprendizado[] {
  const grupos = new Map<string, { xs: number[]; sinais: { n: number; peso: number } }>();
  for (const d of ds) {
    const k = chave(d);
    if (!k) continue;
    const g = grupos.get(k) ?? { xs: [], sinais: { n: 0, peso: 0 } };
    const v = valor(d);
    if (v !== null) g.xs.push(v);
    if (d.sinais) g.sinais = { n: g.sinais.n + d.sinais.n, peso: g.sinais.peso + d.sinais.peso };
    grupos.set(k, g);
  }
  return [...grupos.entries()]
    .filter(([, g]) => g.xs.length || g.sinais.n)
    .map(([k, { xs, sinais }]) => {
      const media = xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : 0;
      return {
        chave: k,
        nome: nome(k),
        n: xs.length,
        engajamento_medio_pct: Math.round(media * 10) / 10 === media ? media : Math.round(media * 100) / 100,
        vs_mediana: xs.length && med !== null ? comparar(media, med) : ("na mediana" as const),
        amostra_pequena: xs.length < 3,
        ...(sinais.n ? { sinais } : {}),
      };
    })
    .sort((a, b) => b.engajamento_medio_pct - a.engajamento_medio_pct || b.n - a.n || a.chave.localeCompare(b.chave));
}

/**
 * Médias por formato, origem do tema, padrão e rede, cada uma comparada com a mediana do founder. A métrica é a de
 * salvamentos e compartilhamentos por alcance quando a maioria dos posts tem esses números e 3 ou mais têm algum;
 * senão, o engajamento. Determinístico.
 */
export function calcularAprendizados(ds: DesempenhoPost[]): AprendizadosCalculados {
  const comEng = ds.filter((d) => d.engajamento_pct !== null);
  const comSC = comEng.filter((d) => typeof d.salvar_compartilhar_pct === "number");
  // Com salvamentos e compartilhamentos de verdade (3 posts ou mais com algum, e a maioria com o número), é a métrica.
  const positivos = comSC.filter((d) => (d.salvar_compartilhar_pct ?? 0) > 0).length;
  const metrica: "engajamento" | "salvar_compartilhar" = positivos >= 3 && comSC.length * 2 >= comEng.length ? "salvar_compartilhar" : "engajamento";
  const valor: Valor = metrica === "salvar_compartilhar" ? (d) => (typeof d.salvar_compartilhar_pct === "number" ? d.salvar_compartilhar_pct : null) : (d) => d.engajamento_pct;
  const comDado = ds.filter((d) => valor(d) !== null);
  const med = mediana(comDado.map((d) => valor(d)!));
  const sinais = ds.reduce((s, d) => (d.sinais ? { n: s.n + d.sinais.n, peso: s.peso + d.sinais.peso } : s), { n: 0, peso: 0 });
  const comSinal = sinais.n ? { sinais } : {};
  if (med === null && !sinais.n) return { n_posts: 0, mediana_engajamento_pct: null, por_formato: [], por_origem_tema: [], por_padrao: [], por_rede: [] };
  const base = comDado.length ? ds.filter((d) => valor(d) !== null || d.sinais) : ds.filter((d) => d.sinais);
  return {
    n_posts: comDado.length,
    ...(metrica === "salvar_compartilhar" ? { metrica } : {}),
    mediana_engajamento_pct: med,
    ...comSinal,
    por_formato: agrupar(base, (d) => d.formato, (k) => NOMES_FORMATO[k as Formato] ?? k, med, valor),
    por_origem_tema: agrupar(base, (d) => d.origem_tema, (k) => NOMES_ORIGEM[k as OrigemTema] ?? k, med, valor),
    por_padrao: agrupar(base, (d) => d.padrao, (k) => referenciaDoPadrao(k)?.nome ?? k, med, valor),
    por_rede: agrupar(base, (d) => d.rede, (k) => NOMES_REDE[k as Rede] ?? k, med, valor),
  };
}

export const temAprendizado = (c: AprendizadosCalculados | null | undefined): c is AprendizadosCalculados => !!c && (c.n_posts > 0 || !!c.sinais?.n);

const num = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const posts = (n: number) => (n === 1 ? "1 post" : `${n} posts`);

const decimal2 = (x: number) => x.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 });

function frase(g: GrupoAprendizado, med: number, metrica: AprendizadosCalculados["metrica"]): string {
  const lado = g.vs_mediana === "acima" ? "acima" : "abaixo";
  const incerto = g.amostra_pequena ? " Amostra pequena: vale testar de novo antes de concluir." : "";
  if (metrica === "salvar_compartilhar")
    return `${g.nome} teve ${decimal2(g.engajamento_medio_pct)} salvamentos e compartilhamentos a cada 100 pessoas alcançadas em ${posts(g.n)}, ${lado} da sua mediana (${decimal2(med)}).${incerto}`;
  return `${g.nome} teve ${num(g.engajamento_medio_pct)}% de engajamento médio em ${posts(g.n)}, ${lado} da sua mediana (${num(med)}%).${incerto}`;
}

const contatos = (n: number) => (n === 1 ? "1 contato de negócio" : `${n} contatos de negócio`);

/**
 * O que o próximo lote favorece e evita pelo que funcionou (nomes em minúsculas, até 2 de cada lado): o que trouxe
 * "Chegou algo" e o que ficou acima da mediana; o que ficou abaixo. É a mesma regra da ordem dos candidatos
 * (pontuacaoAprendida) e a que a reunião de sexta conta ao founder.
 */
export function rumoDoLote(c: AprendizadosCalculados | null | undefined): { mais: string[]; menos: string[] } {
  if (!temAprendizado(c)) return { mais: [], menos: [] };
  const med = c.mediana_engajamento_pct;
  const grupos = [...c.por_formato, ...c.por_origem_tema, ...c.por_padrao, ...(c.por_rede.length > 1 ? c.por_rede : [])];
  const comSinal = c.por_formato.filter((g) => g.sinais?.n).sort((a, b) => (b.sinais?.peso ?? 0) - (a.sinais?.peso ?? 0));
  const acima = med === null ? [] : grupos.filter((g) => g.n && g.vs_mediana === "acima").sort((a, b) => Number(a.amostra_pequena) - Number(b.amostra_pequena) || b.engajamento_medio_pct - a.engajamento_medio_pct);
  const abaixo = med === null ? [] : grupos.filter((g) => g.n && g.vs_mediana === "abaixo").sort((a, b) => Number(a.amostra_pequena) - Number(b.amostra_pequena) || a.engajamento_medio_pct - b.engajamento_medio_pct);
  return {
    mais: [...new Set([...comSinal.slice(0, 1), ...acima].slice(0, 2).map((g) => g.nome.toLowerCase()))],
    menos: abaixo.slice(0, 2).map((g) => g.nome.toLowerCase()),
  };
}

/**
 * Versão sem IA do "o que aprendi": os "Chegou algo" primeiro (o sinal mais forte), depois o que ficou acima e abaixo
 * da mediana do founder, com a métrica e o tamanho da amostra. null sem nenhum post com alcance nem "Chegou algo".
 */
export function aprendizadosLocais(c: AprendizadosCalculados | null | undefined): Aprendizados | null {
  if (!temAprendizado(c)) return null;
  const med = c.mediana_engajamento_pct;
  // Formato e origem primeiro (dizem o que fazer), depois padrão; rede só quando há mais de uma.
  const grupos = [...c.por_formato, ...c.por_origem_tema, ...c.por_padrao, ...(c.por_rede.length > 1 ? c.por_rede : [])];
  const comSinal = c.por_formato.filter((g) => g.sinais?.n).sort((a, b) => (b.sinais?.peso ?? 0) - (a.sinais?.peso ?? 0));
  const deSinal = comSinal.slice(0, 2).map((g) => `Seus posts de ${g.nome.toLowerCase()} trouxeram ${contatos(g.sinais!.n)} (o que você marcou em "Chegou algo").`);
  const acima = med === null ? [] : grupos.filter((g) => g.n && g.vs_mediana === "acima").sort((a, b) => Number(a.amostra_pequena) - Number(b.amostra_pequena) || b.engajamento_medio_pct - a.engajamento_medio_pct);
  const abaixo = med === null ? [] : grupos.filter((g) => g.n && g.vs_mediana === "abaixo").sort((a, b) => Number(a.amostra_pequena) - Number(b.amostra_pequena) || a.engajamento_medio_pct - b.engajamento_medio_pct);
  const funcionou = [...deSinal, ...acima.slice(0, 4 - deSinal.length).map((g) => frase(g, med!, c.metrica))];
  const nao_funcionou = abaixo.slice(0, 4).map((g) => frase(g, med!, c.metrica));
  const { mais, menos } = rumoDoLote(c);
  const base = c.n_posts ? `${posts(c.n_posts)} com alcance informado${c.n_posts < 3 ? ", ainda pouco para ter certeza" : ""}` : `${contatos(c.sinais?.n ?? 0)} marcados em "Chegou algo"`;
  const ajuste =
    mais.length || menos.length
      ? [mais.length ? `Neste lote, mais espaço para ${mais.join(" e ")}` : "", menos.length ? `menos para ${menos.join(" e ")}` : ""].filter(Boolean).join(", ") + `. Base: ${base}.`
      : `Os ${posts(c.n_posts)} com alcance informado ficaram parecidos entre si. O lote mantém a variedade até aparecer uma diferença clara.`;
  return { funcionou, nao_funcionou, ajuste };
}

/**
 * Peso de um grupo para reordenar candidatos: +1 acima, -1 abaixo, metade quando a amostra é pequena; "Chegou algo"
 * soma até +1,5 (um lead ou cliente vale 1).
 */
function peso(grupos: GrupoAprendizado[], chave: string | undefined): number {
  if (!chave) return 0;
  const g = grupos.find((x) => x.chave === chave);
  if (!g) return 0;
  const sinal = Math.min(1.5, (g.sinais?.peso ?? 0) / 3);
  if (!g.n || g.vs_mediana === "na mediana") return sinal;
  return (g.vs_mediana === "acima" ? 1 : -1) * (g.amostra_pequena ? 0.5 : 1) + sinal;
}

/** Nota de um candidato pelo que funcionou com o founder. Sem dado, sempre 0 (a ordem não muda). */
export function pontuacaoAprendida(
  c: AprendizadosCalculados | null | undefined,
): (p: { formato: string; padrao_inspirador?: string; origem_tema?: string; rede_principal?: string }) => number {
  if (!temAprendizado(c)) return () => 0;
  return (p) =>
    peso(c.por_formato, p.formato) + peso(c.por_padrao, p.padrao_inspirador) + peso(c.por_origem_tema, p.origem_tema ?? "site") + peso(c.por_rede, p.rede_principal) * 0.5;
}

/** Ordena de forma estável pela nota: o que funcionou sobe, o que ficou abaixo desce, empate mantém a ordem. */
export function ordenarPorAprendizado<T>(itens: T[], nota: (x: T) => number): T[] {
  return itens
    .map((x, i) => ({ x, i, n: nota(x) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((e) => e.x);
}
