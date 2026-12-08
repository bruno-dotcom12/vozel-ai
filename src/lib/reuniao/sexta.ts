// Reunião de sexta (Rodada 8, onda D): três frases em português simples sobre a semana (o que funcionou, por que e o
// que muda na próxima pauta) e o que espera a aprovação do founder. Puro e sem IA: cada frase traz o número que a
// sustenta, e "o que muda" sai da mesma regra que o motor usa para escolher a próxima pauta (rumoDoLote), então diz o
// que muda de verdade. Com pouco dado, a frase diz que ainda é cedo, nunca inventa um motivo. Curtida não entra.
import type { AjusteFrequencia } from "./frequencia";
import { notaParcial } from "./nota";
import { rumoDoLote, type AprendizadosCalculados, type GrupoAprendizado } from "@/lib/motor/aprendizados";
import { ROTULO_FORMATO } from "@/lib/radar/analise-contrato";
import { aCada100, descreverSinais, sinaisPorPost } from "@/lib/resultados/ranking";
import type { PostResultado, SinalNegocio } from "@/lib/resultados/contrato";

/** O que a Forja lê a mais de cada post publicado (Rodada 8), por "analise|post". */
export interface ExtrasPost {
  /** Quem pulou nos 3 primeiros segundos, de 0 a 1 (Reels). */
  skip_rate: number | null;
  /** Tempo médio assistido dividido pela duração, de 0 a 1. */
  retencao_aprox: number | null;
  /** Leitura de 24 h do Instagram: ainda vai mudar. */
  parcial: boolean;
}

export interface PendentesReuniao {
  /** Posts da pauta aberta sem decisão. */
  posts: number;
  /** Comentários e mensagens esperando o founder (classificados ou à espera de uma resposta dele, fora o spam). */
  mensagens: number;
}

export interface EntradaReuniao {
  agora: Date;
  /** Todos os posts publicados da conta, com os números (montarResultados). */
  posts: PostResultado[];
  sinais: SinalNegocio[];
  extras?: Map<string, ExtrasPost>;
  /** O cálculo do motor (calcularAprendizados) sobre os mesmos posts. */
  aprendizado: AprendizadosCalculados | null;
  pendentes: PendentesReuniao;
  /** Rodada 9: a sugestão de frequência do bloco de 4 semanas (ajusteDeFrequencia), ou null. */
  ajuste?: AjusteFrequencia | null;
}

export interface ItemAprovar {
  texto: string;
  /**
   * Onde a tela leva: a pauta aberta, a caixa de entrada ou (Rodada 9) os ajustes da conta, para aprovar a frequência
   * sugerida pelo bloco de 4 semanas.
   */
  aba: "pauta" | "caixa" | "ajustes";
  quantos: number;
  /** Só no item de ajustes: o que aprovar (subir, descer, trocar Reel...) e o degrau sugerido. */
  ajuste?: AjusteFrequencia;
}

/**
 * O que sai na sexta (decisão do Bruno em 01/10): "reuniao" quando houve post publicado na semana; "empurrao" quando não
 * houve, mas há peças prontas esperando aprovação (uma frase sem cobrança e o link para aprovar, em vez do placar vazio);
 * "nada" quando não houve post nem há peça pronta (nenhum e-mail).
 */
export type TipoReuniao = "reuniao" | "empurrao" | "nada";

export interface ReuniaoSexta {
  /** "reuniao" (as 3 frases e os números) ou "empurrao" (só funcionou e aprovar; porque e muda vazios). */
  tipo: Exclude<TipoReuniao, "nada">;
  /** Segunda-feira da semana contada (AAAA-MM-DD, Brasília). */
  semana: string;
  funcionou: string;
  porque: string;
  muda: string;
  aprovar: ItemAprovar[];
  numeros: { publicados: number; medidos: number; alcance: number | null; comentarios: number | null; negocio: number };
  /** Algum número da semana é a leitura de 24 h do Instagram, que ainda sobe. */
  parcial: boolean;
}

const DIA_MS = 86_400_000;
const chave = (p: Pick<PostResultado, "analise_id" | "post_id">) => `${p.analise_id}|${p.post_id}`;
const aspas = (t: string) => `“${t.trim().replace(/[.!?…:;,\s]+$/u, "")}”`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const numero = (x: number) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Segunda-feira (AAAA-MM-DD) da semana de `agora`, no horário de Brasília. */
export function semanaDaReuniao(agora: Date): string {
  const d = new Date(agora.getTime() - 3 * 3600e3);
  const dia = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia)).toISOString().slice(0, 10);
}

function mediana(xs: number[]): number | null {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

const nomeFormato = (f: string | null) => (f ? (ROTULO_FORMATO[f as keyof typeof ROTULO_FORMATO] ?? f) : "");

/** A unidade da métrica do motor, para a frase do porquê. */
function unidade(c: AprendizadosCalculados, v: number): string {
  return c.metrica === "salvar_compartilhar" ? `${numero(v)} salvamentos e envios a cada 100 pessoas` : `${numero(v)}% de interação`;
}

/** O grupo do motor em que o post cai, se está claramente acima da mediana (3 posts ou mais). */
function grupoAcima(grupos: GrupoAprendizado[], k: string | null | undefined): GrupoAprendizado | null {
  if (!k) return null;
  const g = grupos.find((x) => x.chave === k);
  return g && g.vs_mediana === "acima" && !g.amostra_pequena ? g : null;
}

/**
 * O que espera o founder, com a contagem de agora (a tela recalcula na leitura: a auditoria da Rodada 8 viu "5 posts
 * esperam" guardado na reunião enquanto o Hoje mostrava 6).
 */
export function aprovarDe(pendentes: PendentesReuniao, ajuste?: AjusteFrequencia | null): ItemAprovar[] {
  const aprovar: ItemAprovar[] = [];
  if (pendentes.posts > 0) aprovar.push({ aba: "pauta", quantos: pendentes.posts, texto: `${plural(pendentes.posts, "post da pauta espera", "posts da pauta esperam")} o seu sim ou não.` });
  if (pendentes.mensagens > 0) aprovar.push({ aba: "caixa", quantos: pendentes.mensagens, texto: `${plural(pendentes.mensagens, "comentário ou mensagem espera", "comentários e mensagens esperam")} a sua resposta.` });
  if (ajuste) aprovar.push({ aba: "ajustes", quantos: 1, texto: ajuste.texto, ajuste });
  return aprovar;
}

/** Os posts publicados nos 7 dias até `agora`. */
function publicadosNaSemana(e: Pick<EntradaReuniao, "agora" | "posts">): PostResultado[] {
  const desde = e.agora.getTime() - 7 * DIA_MS;
  return e.posts.filter((p) => p.publicado_em && Date.parse(p.publicado_em) >= desde && Date.parse(p.publicado_em) <= e.agora.getTime());
}

/** Reunião, empurrão ou nada (ver TipoReuniao). */
export function tipoDaReuniao(e: Pick<EntradaReuniao, "agora" | "posts" | "pendentes">): TipoReuniao {
  if (publicadosNaSemana(e).length) return "reuniao";
  return e.pendentes.posts > 0 ? "empurrao" : "nada";
}

/**
 * Empurrão da semana sem post (decisão do Bruno): quantas peças estão prontas, uma frase sem cobrança e o caminho
 * para aprovar. Sem IA: a frase é fixa. null quando não há peça pronta (não sai nada).
 */
export function montarEmpurrao(e: Pick<EntradaReuniao, "agora" | "pendentes" | "ajuste">): ReuniaoSexta | null {
  const n = e.pendentes.posts;
  if (n < 1) return null;
  return {
    tipo: "empurrao",
    semana: semanaDaReuniao(e.agora),
    funcionou: `${n === 1 ? "1 post da sua pauta está pronto" : `${n} posts da sua pauta estão prontos`}, com capa e legenda. Quando der, é só revisar e aprovar: leva poucos minutos.`,
    porque: "",
    muda: "",
    aprovar: [{ aba: "pauta", quantos: n, texto: `${plural(n, "post pronto espera", "posts prontos esperam")} o seu sim ou não.` }, ...(e.ajuste ? [{ aba: "ajustes" as const, quantos: 1, texto: e.ajuste.texto, ajuste: e.ajuste }] : [])],
    numeros: { publicados: 0, medidos: 0, alcance: null, comentarios: null, negocio: 0 },
    parcial: false,
  };
}

export function montarReuniao(e: EntradaReuniao): ReuniaoSexta {
  const daSemana = publicadosNaSemana(e);
  const desde = e.agora.getTime() - 7 * DIA_MS;
  const sinaisSemana = e.sinais.filter((s) => Date.parse(s.criado_em) >= desde);
  const porPost = sinaisPorPost(e.sinais);
  const medidos = daSemana.filter((p) => p.taxa_guardar !== null);
  const extra = (p: PostResultado) => e.extras?.get(chave(p));
  // "Ainda sobe" só faz sentido com número medido: sem nenhum, a reunião diz que os números não chegaram (a auditoria
  // da Rodada 8 viu as duas frases juntas).
  const parcial = daSemana.some((p) => p.taxa_guardar !== null && extra(p)?.parcial);
  const soma = (f: (p: PostResultado) => number | null) => {
    const xs = daSemana.map(f).filter((x): x is number => typeof x === "number");
    return xs.length ? xs.reduce((a, b) => a + b, 0) : null;
  };
  const negocio = sinaisSemana.filter((s) => s.tipo === "lead" || s.tipo === "cliente").length;

  // 1. O que funcionou: negócio primeiro, depois o mais salvo e enviado por alcance.
  let destaque: PostResultado | null = null;
  let funcionou: string;
  const comSinal = daSemana
    .map((p) => ({ p, s: porPost.get(chave(p)) }))
    .filter((x) => x.s)
    .sort((a, b) => b.s!.peso - a.s!.peso)[0];
  if (comSinal) {
    destaque = comSinal.p;
    funcionou = `${aspas(comSinal.p.gancho)} trouxe ${descreverSinais(comSinal.s!.tipos)} nesta semana.`;
  } else if (medidos.length) {
    destaque = medidos.reduce((a, b) => (b.taxa_guardar! > a.taxa_guardar! ? b : a));
    funcionou = destaque.taxa_guardar! > 0
      ? `${aspas(destaque.gancho)} foi o seu melhor post da semana: ${aCada100(destaque.taxa_guardar!)} salvamentos e envios a cada 100 pessoas que viram${extra(destaque)?.parcial ? " (leitura de 24 h, ainda pode subir)" : ""}.`
      : `Os ${plural(medidos.length, "post medido", "posts medidos")} desta semana ainda não tiveram salvamento nem envio.`;
  } else if (daSemana.length) {
    funcionou = `Saíram ${plural(daSemana.length, "post", "posts")} nesta semana, mas os números ainda não chegaram (o Instagram leva até 48 h para fechar a leitura).`;
  } else {
    funcionou = "Nenhum post seu foi publicado nesta semana, então não há número novo para olhar.";
  }

  // 2. Por quê: só com uma diferença que o número sustenta. Formato, depois padrão, depois o começo do vídeo.
  let porque = "";
  const c = e.aprendizado;
  if (destaque && c && c.mediana_engajamento_pct !== null) {
    const g = grupoAcima(c.por_formato, destaque.formato);
    const gp = grupoAcima(c.por_padrao, destaque.padrao_id);
    if (g) porque = `${nomeFormato(destaque.formato) || g.nome} é o formato que mais rende para você: ${unidade(c, g.engajamento_medio_pct)} em ${plural(g.n, "post", "posts")}, contra ${numero(c.mediana_engajamento_pct)} na sua média.`;
    else if (gp) porque = `Ele seguiu o padrão “${gp.nome}”, que fica acima da sua média: ${unidade(c, gp.engajamento_medio_pct)} em ${plural(gp.n, "post", "posts")}, contra ${numero(c.mediana_engajamento_pct)}.`;
  }
  if (!porque && destaque) {
    const skip = extra(destaque)?.skip_rate;
    const outros = e.posts.filter((p) => chave(p) !== chave(destaque!)).map((p) => extra(p)?.skip_rate).filter((x): x is number => typeof x === "number");
    const med = mediana(outros);
    if (typeof skip === "number" && med !== null && outros.length >= 2 && med - skip >= 0.05) {
      porque = `O começo do vídeo segurou: ${pct(skip)} pularam nos 3 primeiros segundos, contra ${pct(med)} nos seus outros vídeos.`;
    }
  }
  if (!porque) {
    const n = c?.n_posts ?? 0;
    porque = !destaque
      ? "Sem post medido na semana, não dá para dizer por que algo funcionou."
      : n < 3
        ? `Ainda é cedo para dizer por quê: com ${plural(n, "post medido", "posts medidos")} na conta, a diferença pode ser acaso. Mais 2 ou 3 semanas e dá para separar o que é padrão.`
        : "Nenhum formato ou padrão se destacou com folga na sua conta, então o motivo ainda não está claro. A gente segue medindo.";
  }

  // 3. O que muda: a mesma regra que reordena os candidatos da próxima pauta.
  const { mais, menos } = rumoDoLote(c);
  const lista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} e ${xs.at(-1)}` : xs[0]);
  const muda = mais.length || menos.length
    ? `Na próxima pauta: ${[mais.length ? `mais espaço para ${lista(mais)}` : "", menos.length ? `menos para ${lista(menos)}` : ""].filter(Boolean).join(", ")}.`
    : c && c.n_posts
      ? "A próxima pauta mantém a variedade de formatos, porque nenhum se destacou ainda."
      : "A próxima pauta segue o que você contou e o que está rendendo no seu nicho. Quando os números chegarem, ela passa a pesar o que funcionou com o seu público.";

  // 4. O que espera o founder.
  const aprovar = aprovarDe(e.pendentes, e.ajuste);

  return {
    tipo: "reuniao",
    semana: semanaDaReuniao(e.agora),
    funcionou,
    porque,
    muda,
    aprovar,
    numeros: { publicados: daSemana.length, medidos: medidos.length, alcance: soma((p) => p.numeros.alcance), comentarios: soma((p) => p.numeros.comentarios), negocio },
    parcial,
  };
}

export { NOTA_PARCIAL, notaParcial } from "./nota";

/**
 * A reunião guardada como a tela mostra (Rodada 8.2): sem tipo (guardada antes do empurrão) é reunião; o empurrão é
 * refeito com a contagem de agora (sem peça pronta, null); o "precisa de você" é o de agora, não o do envio; o
 * `parcial` só vale com número medido. O texto das 3 frases é o mesmo que foi no e-mail.
 */
export function reuniaoParaMostrar(guardada: Omit<ReuniaoSexta, "tipo"> & { tipo?: ReuniaoSexta["tipo"] }, pendentes: PendentesReuniao, agora: Date): ReuniaoSexta | null {
  if (guardada.tipo === "empurrao") {
    const e = montarEmpurrao({ agora, pendentes, ajuste: guardada.aprovar?.find((a) => a.aba === "ajustes")?.ajuste ?? null });
    return e ? { ...e, semana: guardada.semana } : null;
  }
  // A sugestão de frequência é a do envio (calculada no fim do bloco); o resto é de agora.
  const r: ReuniaoSexta = { ...guardada, tipo: "reuniao", aprovar: aprovarDe(pendentes, guardada.aprovar?.find((a) => a.aba === "ajustes")?.ajuste ?? null) };
  return { ...r, parcial: notaParcial(r) !== null };
}
