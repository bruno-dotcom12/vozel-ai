// Ponte entre o catálogo vivo e o motor de posts (Rodada 6): a ordem dos padrões antes de escrever (força no nicho,
// desempenho do próprio founder e escolhas dos mockups), a lista curta de padrões fortes que vai no CONTEXTO e o
// "Por que este post" de cada post, com a prova montada aqui (número real, nunca escrito pela IA).
import { MOTOR_DO_FORMATO } from "@/lib/motor/mapa";
import type { FormatoMotor } from "@/lib/motor/constantes";
import { ordenarPelasEscolhas } from "@/lib/mockups/escolhas";
import type { EscolhasMockups } from "@/lib/mockups/contrato";
import type { Nicho, PostGerado } from "@/lib/types";
import { GATILHOS_COMPARTILHAR, GATILHOS_SALVAR, ROTULO_GATILHO_COMPARTILHAR, ROTULO_GATILHO_SALVAR } from "./analise-contrato";
import { notaDaProva, provaDoPadrao, provaDoVideo, type PadraoVideo, type SinalClientes } from "./catalogo-vivo";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { GatilhoCompartilhar, GatilhoSalvar, ReferenciaNicho } from "./contrato";
import { provaDaOrigem } from "./origem";
import { cabeNoPost } from "@/lib/motor/coerencia";

/**
 * Ordem dos padrões para o lote: a do catálogo vivo (força no nicho), ajustada pelo que funcionou com o founder e,
 * por cima, pelas escolhas dos mockups ("gostei" sobe, "não quero" sai). Sem nota do founder nem escolhas, a ordem
 * do catálogo vivo.
 */
export function ordenarParaOLote(
  refs: ReferenciaNicho[],
  op: { escolhas?: EscolhasMockups | null; notaFounder?: (p: { formato: string; padrao_inspirador: string }) => number } = {},
): ReferenciaNicho[] {
  const nota = op.notaFounder;
  // O que funcionou com o founder sobe e o que ficou abaixo desce; empate mantém a ordem (e a variedade) do catálogo.
  const combinados = nota
    ? refs
        .map((r, i) => ({ r, i, n: nota({ formato: r.padrao.formato, padrao_inspirador: r.padrao.id }) }))
        .sort((a, b) => b.n - a.n || a.i - b.i)
        .map((x) => x.r)
    : refs;
  return ordenarPelasEscolhas(combinados, (r) => r.padrao, op.escolhas);
}

/** Um padrão forte como vai no CONTEXTO: nome, formato do motor, gatilhos e a prova (a nota nunca vai). */
export interface PadraoForte {
  id: string;
  nome: string;
  formato: FormatoMotor;
  /** Nível 3 no nicho. Sem nenhum comprovado, a lista traz a base curada e os modelos, marcados false. */
  comprovado: boolean;
  gatilho_salvar: GatilhoSalvar | null;
  gatilho_compartilhar: GatilhoCompartilhar | null;
  prova: string | null;
  /** Um exemplo do padrão (modelo do radar, senão da base do nicho): gancho, estrutura e por que funcionou. */
  exemplo?: { gancho: string; estrutura: string[]; por_que: string } | null;
}

/**
 * Os padrões que guiam o motor. Com padrão comprovado no nicho, só os comprovados; sem nenhum, a base curada e os
 * modelos (marcados como não comprovados, e o "Por que este post" diz isso).
 */
export function padroesFortes(refs: ReferenciaNicho[], nicho: Nicho, max = 8): PadraoForte[] {
  const comprovados = refs.filter((r) => r.forca?.comprovado);
  return (comprovados.length ? comprovados : refs).slice(0, max).map((r) => ({
    id: r.padrao.id,
    nome: r.padrao.nome,
    formato: MOTOR_DO_FORMATO[r.padrao.formato],
    comprovado: !!r.forca?.comprovado,
    gatilho_salvar: r.forca?.gatilho_salvar ?? null,
    gatilho_compartilhar: r.forca?.gatilho_compartilhar ?? null,
    prova: r.forca ? (provaDoPadrao(r, nicho) ?? null) : null,
    exemplo: exemploDoPadrao(r, nicho),
  }));
}

const semTracoCurto = (s: string, n: number) => s.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, n);

/** O exemplo que vai no pedido do post: o modelo vivo do radar ou, sem ele, o item da base do mesmo nicho. */
function exemploDoPadrao(r: ReferenciaNicho, nicho: Nicho): PadraoForte["exemplo"] {
  const v = r.vivos[0];
  if (v) return { gancho: semTracoCurto(v.texto_gancho, 200), estrutura: v.estrutura.slice(0, 5).map((e) => semTracoCurto(e, 120)), por_que: semTracoCurto(v.porque ?? "", 200) };
  const e = r.exemplos.find((x) => x.nicho === nicho) ?? r.exemplos[0];
  if (!e) return null;
  return { gancho: semTracoCurto(e.texto_gancho, 200), estrutura: e.estrutura.slice(0, 5).map((x) => semTracoCurto(x, 120)), por_que: semTracoCurto(e.por_que_funciona, 200) };
}

/**
 * Padrão de cada post da pauta, em ordem de força: o mais forte que casa com o formato do post e ainda não foi usado;
 * no máximo 2 posts por padrão no lote. null quando nenhum casa (o modelo escolhe, como antes).
 */
export function padraoDeCadaPost(fortes: PadraoForte[], formatos: FormatoMotor[]): (PadraoForte | null)[] {
  const usos = new Map<string, number>();
  return formatos.map((f) => {
    const livre = (limite: number) => fortes.find((p) => p.formato === f && (usos.get(p.id) ?? 0) < limite);
    const escolhido = livre(1) ?? livre(2) ?? null;
    if (escolhido) usos.set(escolhido.id, (usos.get(escolhido.id) ?? 0) + 1);
    return escolhido;
  });
}

export const rotuloSalvar = (g: GatilhoSalvar | null | undefined) => (g && g !== "nenhum" ? ROTULO_GATILHO_SALVAR[g] : "");
export const rotuloCompartilhar = (g: GatilhoCompartilhar | null | undefined) => (g && g !== "nenhum" ? ROTULO_GATILHO_COMPARTILHAR[g] : "");

export function gatilhoSalvarValido(v: unknown): GatilhoSalvar | undefined {
  return typeof v === "string" && (GATILHOS_SALVAR as readonly string[]).includes(v) ? (v as GatilhoSalvar) : undefined;
}
export function gatilhoCompartilharValido(v: unknown): GatilhoCompartilhar | undefined {
  return typeof v === "string" && (GATILHOS_COMPARTILHAR as readonly string[]).includes(v) ? (v as GatilhoCompartilhar) : undefined;
}

const LIMITE_FRASE = 140;

/** Frase que o founder não deve ler: promessa de viral, instrução interna ou nome técnico de padrão. */
const FRASE_PROIBIDA = /\b(viral|virais|viraliz\w*|promet\w*|garant\w*|algoritmo|gancho|padr[aã]o|print de opini[aã]o|bastidor de confian[cç]a|engajamento)\b/i;

/** Tira da frase do modelo os trechos com promessa ou jargão; o que sobrar precisa ser uma frase inteira. */
export function fraseLimpa(frase: string): string {
  // Trecho com porcentagem é promessa ("80% de chance"): sai inteiro, como o que tem promessa ou jargão.
  const partes = frase
    .split(/(?<=[.!?])\s+|\s*[;:]\s*|,\s+(?=sem\b)/)
    .map((s) => s.trim())
    .filter((s) => s && !FRASE_PROIBIDA.test(s) && !/\d\s*%/.test(s));
  const junta = partes.join(" ").replace(/[,;:\s]+$/, "").trim();
  if (junta.length < 25) return "";
  // Frase que já termina em reticências não ganha ponto ("manda direto…", nunca "manda direto….").
  const pontuada = /[.!?…]$/.test(junta) ? junta : `${junta}.`;
  const cheia = pontuada.charAt(0).toUpperCase() + pontuada.slice(1);
  if (cheia.length <= LIMITE_FRASE) return cheia;
  // Longa demais: corta na última palavra inteira e fecha com reticências, sem pontuação antes delas.
  const corte = cheia.slice(0, LIMITE_FRASE - 1);
  return `${corte.slice(0, corte.lastIndexOf(" ") > 60 ? corte.lastIndexOf(" ") : corte.length).replace(/[\s.,;:!?…]+$/u, "")}…`;
}

/** Como o post abre, em português de gente (sem o nome técnico do tipo de gancho). */
const ABERTURA: Record<string, string> = {
  numero: "abre com um número que chama atenção",
  contraintuitivo: "abre contrariando o que todo mundo acha",
  pergunta: "abre com uma pergunta que o seu público vive",
  "historia-pessoal": "abre com uma história sua",
  "erro-comum": "abre com um erro que o seu público comete",
  promessa: "abre com o resultado que a pessoa quer",
  polemica: "abre com uma opinião forte",
  "prova-social": "abre com o resultado de um cliente",
  curiosidade: "abre com algo que pouca gente sabe",
};
const FORMATO_SIMPLES: Record<string, string> = {
  carrossel: "Carrossel",
  "imagem-unica": "Post de imagem",
  "print-tweet": "Opinião curta",
  citacao: "Frase em destaque",
  lista: "Lista",
  "antes-depois": "Antes e depois",
  "dado-impacto": "Número em destaque",
  "bastidor-founder": "Bastidores",
};
const PARA_SALVAR: Partial<Record<GatilhoSalvar, string>> = {
  checklist: "com um checklist que dá vontade de salvar",
  passo_a_passo: "com um passo a passo para seguir depois",
  dado_surpreendente: "com um dado que a pessoa quer guardar",
  modelo_para_copiar: "com um modelo pronto para copiar",
  referencia: "para consultar de novo depois",
};

/** Frase de reserva do "Por que este post" quando a do modelo não serve: o formato e como ele abre, sem jargão. */
export function fraseDeReserva(ref: ReferenciaNicho, salvar?: GatilhoSalvar | null): string {
  const formato = FORMATO_SIMPLES[ref.padrao.formato] ?? "Post";
  const abertura = ABERTURA[ref.padrao.tipo_gancho] ?? "abre direto no assunto";
  const extra = salvar ? PARA_SALVAR[salvar] : undefined;
  return `${formato} que ${abertura}${extra ? `, ${extra}` : ""}.`.slice(0, LIMITE_FRASE);
}

/**
 * Frase de reserva do post com viral de origem, quando a do modelo não serve e o padrão não está nas referências. O
 * viral emprestado veio de outro nicho: a frase diz isso, nunca "no seu nicho".
 */
export const fraseDaOrigem = (emprestado: boolean) =>
  `Segue o molde de um post que muita gente salvou e mandou para alguém ${emprestado ? "num negócio parecido com o seu" : "no seu nicho"}.`;

/**
 * A prova do post pelo padrão dele. "Um post assim" só com modelo do mesmo formato e do mesmo tipo de gancho do post
 * (reauditoria N1: um post de viagem servia de prova para um passo a passo).
 */
function provaDoPost(p: Pick<PostGerado, "formato">, ref: ReferenciaNicho, nicho: Nicho, cli: SinalClientes | null = null): string | undefined {
  const vivosIguais = ref.vivos.filter((v) => v.formato === p.formato && v.tipo_gancho === ref.padrao.tipo_gancho);
  return ref.forca ? provaDoPadrao({ ...ref, vivos: vivosIguais }, nicho, cli) : undefined;
}

/**
 * Completa o post com o que o radar sabe do padrão dele: prova com número real, gatilhos (o do modelo, senão o mais
 * comum entre os virais do padrão), os virais de referência e a frase (a do modelo, sem porcentagem, ou uma de
 * reserva). Post sem padrão conhecido fica como está, só com a frase do modelo.
 */
export function comPorQueEste(p: PostGerado, refs: ReferenciaNicho[], nicho: Nicho, clientes: SinalClientes[] = []): PostGerado {
  const ref = refs.find((r) => r.padrao.id === p.padrao_inspirador);
  const fraseModelo = fraseLimpa(p.por_que_este?.frase ?? "");
  // Rodada 13: o post que nasceu de um viral mostra o número e a nota de emprestado num lugar só, ao lado da miniatura
  // (origemDoPost, na tela); aqui fica a frase. O viral de origem nunca vai para os de referência: "Ver virais
  // parecidos" mostra o @ e o link, e o founder não vê o perfil do viral de origem (decisão do Bruno).
  if (p.viral_origem) {
    const o = p.viral_origem;
    const salvar = gatilhoSalvarValido(p.gatilho_salvar) ?? undefined;
    const frase = fraseModelo || (ref ? fraseDeReserva(ref, salvar) : fraseDaOrigem(o.emprestado));
    const virais = (ref ? [...ref.vivos.map((v) => v.id), ...ref.exemplos.map((e) => e.id)] : []).filter((id) => id !== o.id).slice(0, 6);
    const { virais_ref: _antigos, ...semRefs } = p;
    void _antigos;
    return { ...semRefs, por_que_este: { frase }, ...(virais.length ? { virais_ref: virais } : {}) };
  }
  if (!ref) return fraseModelo ? { ...p, por_que_este: { frase: fraseModelo } } : p;
  const cli = clientes.find((c) => c.padrao_id === ref.padrao.id) ?? null;
  const prova = provaDoPost(p, ref, nicho, cli);
  const salvar = gatilhoSalvarValido(p.gatilho_salvar) ?? ref.forca?.gatilho_salvar ?? undefined;
  const compartilhar = gatilhoCompartilharValido(p.gatilho_compartilhar) ?? ref.forca?.gatilho_compartilhar ?? undefined;
  const virais = [...ref.vivos.map((v) => v.id), ...ref.exemplos.map((e) => e.id)].slice(0, 6);
  return {
    ...p,
    por_que_este: {
      frase: fraseModelo || fraseDeReserva(ref, salvar),
      ...(prova ? { prova } : {}),
      ...((n) => (prova && n ? { nota_prova: n } : {}))(ref.forca ? notaDaProva(ref) : undefined),
    },
    ...(salvar ? { gatilho_salvar: salvar } : {}),
    ...(compartilhar ? { gatilho_compartilhar: compartilhar } : {}),
    ...(virais.length ? { virais_ref: virais } : {}),
  };
}

/**
 * Rodada 13 (pauta de verificação): o que o founder lê sobre o post descreve o post FINAL, depois de todas as
 * reescritas. A frase do "Por que este post" (escrita junto com o post; a reescrita devolve a nova) que cita número ou
 * nome que o post final não tem, ou que fica sem nada depois de tirar o jargão, sai e entra a de reserva (a do padrão
 * ou a do viral de origem, que sabe se ele é emprestado). O por_que que não bate mais vira a frase final. Sem mudança,
 * o mesmo objeto. Sem IA.
 */
export function comPorQueDoPostFinal(p: PostGerado, refs: ReferenciaNicho[]): PostGerado {
  const frase = p.por_que_este?.frase ?? "";
  const limpa = frase ? fraseLimpa(frase) : "";
  const fraseOk = !frase || (!!limpa && cabeNoPost(limpa, p));
  const porQueOk = !p.por_que || cabeNoPost(p.por_que, p);
  if (fraseOk && porQueOk && limpa === frase) return p;
  const ref = refs.find((r) => r.padrao.id === p.padrao_inspirador);
  const reserva = ref ? fraseDeReserva(ref, gatilhoSalvarValido(p.gatilho_salvar)) : p.viral_origem ? fraseDaOrigem(p.viral_origem.emprestado) : "";
  const final = fraseOk ? limpa : reserva;
  const { por_que_este, ...resto } = p;
  const out: PostGerado = final && por_que_este ? { ...resto, por_que_este: { ...por_que_este, frase: final } } : resto;
  if (!fraseOk) console.info(`[analyze] porquê: ${p.id} frase trocada pela de reserva (não descrevia o post final)`);
  return porQueOk ? out : { ...out, por_que: final };
}

/**
 * O roteiro que seguiu um padrão de vídeo do nicho (pelo nome em padrao_referencia) ganha a prova com número real.
 * Roteiro sem padrão conhecido fica como está.
 */
export function comProvaDoRoteiro(r: RoteiroVideo, padroes: PadraoVideo[], nicho: Nicho): RoteiroVideo {
  // Rodada 13: o roteiro que nasceu de um Reels do radar mostra a prova dele (número e idade, sem o @).
  if (r.viral_origem) {
    const prova = provaDaOrigem(r.viral_origem, "video");
    return prova ? { ...r, prova } : r;
  }
  const nome = r.padrao_referencia?.nome?.trim().toLowerCase();
  const p = nome ? padroes.find((x) => x.nome.toLowerCase() === nome || x.id === nome) : undefined;
  const prova = p ? provaDoVideo(p, nicho) : undefined;
  return prova ? { ...r, prova } : r;
}

/** A nota da prova ("ainda estamos juntando casos") aparece no máximo uma vez por pauta: no primeiro post que a tem. */
export function umaNotaPorPauta<P extends PostGerado>(posts: P[]): P[] {
  let vista = false;
  return posts.map((p) => {
    if (!p.por_que_este?.nota_prova) return p;
    if (!vista) {
      vista = true;
      return p;
    }
    const { nota_prova, ...resto } = p.por_que_este;
    void nota_prova;
    return { ...p, por_que_este: resto };
  });
}

/** A prova que cita um modelo do radar ("Um post assim teve 13,6x...", e a de antes com o @): o modelo pode deixar de ser modelo. */
export const provaDeModelo = (prova?: string | null) => !!prova && /^Um post assim\b/.test(prova);

/**
 * Pauta guardada, na hora de servir: a prova que cita um modelo do radar é refeita pelo radar de hoje (reauditoria
 * final, F1: o cartão guardava "Um post assim de @vera.iaconelli teve 13,6x" depois que o post deixou de ser modelo).
 * Com prova válida hoje, fica a de hoje (e os virais de referência de hoje); sem nenhuma, sai a prova e fica só a
 * frase. As outras provas (padrão comprovado, clientes, base curada) ficam como estão. Radar fora do ar: a pauta segue
 * como estava. Nunca lança erro.
 */
export async function revalidarProvas<A extends { nicho: Nicho; posts: PostGerado[] }>(
  a: A,
  op: { refs?: ReferenciaNicho[] } = {},
): Promise<A> {
  if (!a.posts.some((p) => provaDeModelo(p.por_que_este?.prova))) return a;
  try {
    // Pelo cache por nicho (catalogo-cache.ts): abrir a pauta não monta o catálogo inteiro toda vez.
    const refs = op.refs ?? (await (await import("./catalogo-cache")).catalogoDoNichoEmCache(a.nicho));
    const posts = a.posts.map((p) => {
      // Rodada 13: a prova do viral de origem é um fato do dia em que o post nasceu; ela fica.
      if (!p.por_que_este || !provaDeModelo(p.por_que_este.prova) || p.viral_origem) return p;
      const ref = refs.find((r) => r.padrao.id === p.padrao_inspirador);
      const prova = ref ? provaDoPost(p, ref, a.nicho) : undefined;
      const nota = prova && ref?.forca ? notaDaProva(ref) : undefined;
      const { prova: _antiga, nota_prova: _nota, ...resto } = p.por_que_este;
      void _antiga;
      void _nota;
      const virais = ref ? [...ref.vivos.map((v) => v.id), ...ref.exemplos.map((e) => e.id)].slice(0, 6) : [];
      const { virais_ref: _refs, ...semRefs } = p;
      void _refs;
      return {
        ...semRefs,
        por_que_este: { ...resto, ...(prova ? { prova } : {}), ...(nota ? { nota_prova: nota } : {}) },
        ...(virais.length ? { virais_ref: virais } : {}),
      } as typeof p;
    });
    return { ...a, posts: umaNotaPorPauta(posts) };
  } catch (e) {
    console.error(`[radar] prova da pauta não revalidada: ${e instanceof Error ? e.message.slice(0, 60) : "erro"}`);
    return a;
  }
}
