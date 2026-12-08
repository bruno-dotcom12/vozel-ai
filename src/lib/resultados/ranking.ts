// Ordem dos posts e "o que funcionou" em português simples. Puro (sem servidor): roda na rota da conta e na tela sem
// conta, com os números informados em "Já postei". Nunca inventa: cada frase traz o número que a sustenta, e com
// pouco dado a resposta é dizer que ainda é cedo.
import { ROTULO_FORMATO } from "@/lib/radar/analise-contrato";
import { PESO_SINAL, ROTULO_SINAL, type SinalNegocio, type TipoSinal } from "./contrato";
import type { NumerosPost, PostResultado } from "./contrato";

/** Posts medidos (com alcance e salvamento ou compartilhamento) para começar a comparar. */
export const MINIMO_PARA_COMPARAR = 3;
/** Posts por formato para o formato entrar na comparação. */
const MINIMO_POR_FORMATO = 2;

/** (salvamentos + compartilhamentos) / alcance. null sem alcance, ou sem nenhum dos dois números. */
export function taxaGuardar(n: Pick<NumerosPost, "alcance" | "salvamentos" | "compartilhamentos">): number | null {
  if (!n.alcance || n.alcance <= 0) return null;
  if (n.salvamentos == null && n.compartilhamentos == null) return null;
  return ((n.salvamentos ?? 0) + (n.compartilhamentos ?? 0)) / n.alcance;
}

/** Interações sobre o alcance, para desempatar quem não tem salvamento nem compartilhamento. */
function taxaInteracao(n: NumerosPost): number | null {
  if (!n.alcance || n.alcance <= 0) return null;
  const soma = (n.curtidas ?? 0) + (n.comentarios ?? 0) + (n.salvamentos ?? 0) + (n.compartilhamentos ?? 0);
  return soma / n.alcance;
}

const chavePost = (analiseId: string | null, postId: string | null) => `${analiseId}|${postId}`;

/** Quantos sinais cada post trouxe e o peso deles no aprendizado. */
export function sinaisPorPost(sinais: SinalNegocio[]): Map<string, { total: number; peso: number; tipos: TipoSinal[] }> {
  const m = new Map<string, { total: number; peso: number; tipos: TipoSinal[] }>();
  for (const s of sinais) {
    if (!s.post_id) continue;
    const k = chavePost(s.analise_id, s.post_id);
    const atual = m.get(k) ?? { total: 0, peso: 0, tipos: [] };
    atual.total++;
    atual.peso += PESO_SINAL[s.tipo];
    atual.tipos.push(s.tipo);
    m.set(k, atual);
  }
  return m;
}

/**
 * A ordem da lista: salvamentos e compartilhamentos por alcance, maior primeiro. Empate (ou sem esses números): o que
 * trouxe sinal de negócio, depois interações por alcance, depois o mais recente. Post sem número nenhum vai para o fim.
 */
export function ordenarPosts(posts: PostResultado[], sinais: SinalNegocio[] = []): PostResultado[] {
  const peso = sinaisPorPost(sinais);
  const pesoDe = (p: PostResultado) => peso.get(chavePost(p.analise_id, p.post_id))?.peso ?? 0;
  const tempo = (p: PostResultado) => (p.publicado_em ? Date.parse(p.publicado_em) || 0 : 0);
  return [...posts].sort((a, b) => {
    const ta = a.taxa_guardar;
    const tb = b.taxa_guardar;
    if (ta !== null || tb !== null) {
      if (ta === null) return 1;
      if (tb === null) return -1;
      if (tb !== ta) return tb - ta;
    }
    const s = pesoDe(b) - pesoDe(a);
    if (s) return s;
    const ia = taxaInteracao(a.numeros);
    const ib = taxaInteracao(b.numeros);
    if (ia !== ib) return (ib ?? -1) - (ia ?? -1);
    return tempo(b) - tempo(a);
  });
}

/** "4,2 a cada 100": a taxa em pessoas, que se lê sem conta de porcentagem. */
export function aCada100(taxa: number): string {
  const x = taxa * 100;
  const casas = x >= 10 ? 0 : 1;
  return x.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });
}

function mediana(xs: number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

const aspas = (t: string) => `“${t.trim().replace(/[.!?…:;,\s]+$/u, "")}”`;
const inteiro = new Intl.NumberFormat("pt-BR");

/** Plural simples em português: 1 lead, 2 leads; 1 convite, 2 convites. */
function contar(n: number, tipo: TipoSinal): string {
  const nomes: Record<TipoSinal, [string, string]> = {
    lead: ["lead", "leads"],
    cliente: ["cliente", "clientes"],
    convite: ["convite", "convites"],
    imprensa: ["contato da imprensa", "contatos da imprensa"],
    mensagem: ["mensagem", "mensagens"],
    outro: ["coisa boa", "coisas boas"],
  };
  return `${n} ${nomes[tipo][n === 1 ? 0 : 1]}`;
}

/** "1 lead e 2 convites": os sinais de um post, do que mais pesa para o que menos. */
export function descreverSinais(tipos: TipoSinal[]): string {
  const contagem = new Map<TipoSinal, number>();
  for (const t of tipos) contagem.set(t, (contagem.get(t) ?? 0) + 1);
  const partes = [...contagem.entries()].sort((a, b) => PESO_SINAL[b[0]] - PESO_SINAL[a[0]]).map(([t, n]) => contar(n, t));
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : (partes[0] ?? "");
}

export interface OQueFuncionou {
  frases: string[];
  /** Por que ainda não há frase; null quando há. */
  falta: string | null;
}

/**
 * Até 3 frases curtas sobre o que funcionou, cada uma com o número. Ordem: o post que trouxe negócio, o post mais
 * salvo e compartilhado, o formato que mais rende, e se o público salva ou manda para os outros.
 */
export function oQueFuncionou(posts: PostResultado[], sinais: SinalNegocio[] = []): OQueFuncionou {
  const frases: string[] = [];
  const porPost = sinaisPorPost(sinais);

  // 1. Negócio primeiro: um lead vale mais que mil curtidas.
  let melhorSinal: { post: PostResultado; peso: number; tipos: TipoSinal[] } | null = null;
  for (const p of posts) {
    const s = porPost.get(chavePost(p.analise_id, p.post_id));
    if (s && (!melhorSinal || s.peso > melhorSinal.peso)) melhorSinal = { post: p, peso: s.peso, tipos: s.tipos };
  }
  if (melhorSinal) frases.push(`${aspas(melhorSinal.post.gancho)} trouxe ${descreverSinais(melhorSinal.tipos)}. É o post que mais rendeu para o negócio.`);

  const medidos = posts.filter((p) => p.taxa_guardar !== null);
  if (medidos.length < MINIMO_PARA_COMPARAR) {
    const falta =
      medidos.length === 0
        ? posts.length
          ? "Os posts publicados ainda não têm salvamentos e compartilhamentos medidos. Quando tiverem, a gente mostra aqui o que funcionou."
          : "Assim que você publicar e os números chegarem, a gente mostra aqui o que funcionou."
        : `Com ${medidos.length} ${medidos.length === 1 ? "post medido" : "posts medidos"}, ainda é cedo para comparar. A partir de ${MINIMO_PARA_COMPARAR}, a gente mostra o que funciona para você.`;
    return { frases, falta: frases.length ? null : falta };
  }

  // 2. O post que mais salvaram e compartilharam.
  const melhor = medidos.reduce((a, b) => (b.taxa_guardar! > a.taxa_guardar! ? b : a));
  if (melhor.taxa_guardar! > 0) {
    frases.push(`${aspas(melhor.gancho)} foi o mais salvo e compartilhado: ${aCada100(melhor.taxa_guardar!)} a cada 100 pessoas que viram.`);
  }

  // 3. O formato que mais rende, comparado com o resto (mediana, com pelo menos 2 posts de cada lado).
  const porFormato = new Map<string, number[]>();
  for (const p of medidos) if (p.formato) porFormato.set(p.formato, [...(porFormato.get(p.formato) ?? []), p.taxa_guardar!]);
  const formatos = [...porFormato.entries()].filter(([, xs]) => xs.length >= MINIMO_POR_FORMATO);
  if (formatos.length >= 1 && porFormato.size >= 2) {
    const [fmt, xs] = formatos.reduce((a, b) => (mediana(b[1]) > mediana(a[1]) ? b : a));
    const outros = medidos.filter((p) => p.formato !== fmt).map((p) => p.taxa_guardar!);
    const m = mediana(xs);
    const mo = outros.length >= MINIMO_POR_FORMATO ? mediana(outros) : null;
    if (mo !== null && m > 0 && m >= mo * 1.3) {
      const nome = ROTULO_FORMATO[fmt as keyof typeof ROTULO_FORMATO] ?? fmt;
      frases.push(`${nome} é o que mais rende para você: ${aCada100(m)} salvamentos e envios a cada 100 pessoas, contra ${aCada100(mo)} nos outros formatos.`);
    }
  }

  // 4. O público salva ou manda para os outros? Só com diferença clara (o dobro) e números que valem a frase.
  const salvos = medidos.reduce((n, p) => n + (p.numeros.salvamentos ?? 0), 0);
  const enviados = medidos.reduce((n, p) => n + (p.numeros.compartilhamentos ?? 0), 0);
  if (frases.length < 3 && salvos + enviados >= 20) {
    if (enviados >= salvos * 2)
      frases.push(`Seu público manda mais para os outros do que salva: ${inteiro.format(enviados)} envios contra ${inteiro.format(salvos)} salvamentos.`);
    else if (salvos >= enviados * 2)
      frases.push(`Seu público guarda para consultar depois: ${inteiro.format(salvos)} salvamentos contra ${inteiro.format(enviados)} envios.`);
  }

  return { frases: frases.slice(0, 3), falta: null };
}

/** A frase curta de um sinal na linha do tempo ("Chegou um lead"). */
export const fraseDoSinal = (tipo: TipoSinal) => ROTULO_SINAL[tipo].frase;
