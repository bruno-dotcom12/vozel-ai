// O motor da prova curta (Rodada 17, Frente A; Forja, pedido da Prisma): escreve UM post, só o texto, a partir do briefing
// que a amostra guardou (assunto, gancho, fio, termos, personagens, dor, chamada, arquétipo, memória), com exatamente a
// lista de regras dada e nada mais. A prova pede duas vezes a mesma pauta, com e sem a regra: a pauta e o contexto do
// founder são iguais, e o pedido muda só pelo bloco "Princípios aprovados". Sem imagem, e sem o que roda depois da escrita
// (portão, ciclo, cirurgia): as duas versões passam pelo mesmo caminho, e o juiz compara o texto que o escritor devolve.
//
// A lista é usada como está (sem ler o banco) e passa pelo mesmo filtro das ligadas (regrasParaEtapa); por isso quem prova
// passa a regra com estado "ligada". Prova que não mediria nada (nenhuma regra da lista entra no pedido desta pauta: regra
// só do estrategista, de outro formato ou ainda não ligada) é recusada com ProvaSemEfeito, para nunca virar um empate falso.
// O estrategista não roda em rodarMotorComRegras: a regra dele só se prova rodando a cadeia inteira (rodarCadeiaComRegras,
// mais abaixo: o estrategista e a escrita da mesma vaga, ~US$ 0,30 a cadeia).
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ehNichoDeSaude, ehNichoJuridico } from "@/lib/aprendizado/tiques";
import { brandSemSite } from "@/lib/brand/sem-site";
import { extrairJson } from "@/lib/engine/schema";
import { provedorConfigurado, type LLM } from "@/lib/llm";
import { medirCusto } from "@/lib/llm/medidor";
import { montarPromptMotor, SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import type { TipoChamada } from "@/lib/motor/constantes";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto, redesDoMotor } from "@/lib/motor/contexto";
import { pedidoDoEstrategista, pedirEstrategia, roteirosComEstrategia, type EntradaEstrategista, type EstrategiaVaga } from "@/lib/motor/estrategista";
import { lembretesDoPedido, pautaDoLote, pautaDosRoteiros, pedidoDoPost, pedidoDoRoteiro, type PautaPost, type PautaRoteiro } from "@/lib/motor/paralelo";
import type { Leitor } from "@/lib/motor/leitor";
import type { RedeVideo } from "@/lib/motor/roteiros-locais";
import { comMemoriaDoRoteiro } from "@/lib/motor/roteiro-regras";
import { contextoDosPosts, postDoMotor, postMotorSchema, roteiroMotorSchema } from "@/lib/motor/saida";
import { postDoRoteiro } from "@/lib/qualidade/avaliador";
import type { Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import type { PostGerado } from "@/lib/types";
import type { RegraMotor } from "./contrato";
import type { PautaDaProva } from "./prova";
import { CABECALHO_DA_SECAO, formatoDaRegra, linhasDosPrincipiosDaPeca, type FormatoDaPeca } from "./principios";
import { CABECALHO_DO_REPERTORIO } from "./repertorio";

/**
 * O que um post da prova custa, medido em 07/10 (Sonnet 5.5, sem raciocínio, pauta de carrossel): ~US$ 0,045 com o cache do
 * sistema quente (8 mil tokens de entrada, 2 mil de saída) e ~US$ 0,17 na primeira chamada da hora, que escreve o cache de
 * 1 hora do sistema (30 mil tokens). Com raciocínio (pensar: true) uma chamada levou 80 s e US$ 0,26. Uma prova de quatro
 * chamadas custa, só de motor, ~US$ 0,17 + 3 x 0,045. O cache tem uma chave por modo de raciocínio: trocar de modo no meio
 * paga a escrita de novo.
 */
export const ESTIMATIVA_DO_MOTOR_USD = 0.05;
export const ESTIMATIVA_DO_MOTOR_FRIO_USD = 0.17;

/**
 * O que uma cadeia custa (o estrategista Opus e a escrita Sonnet de uma vaga), medido em 07/10 com a pauta r16-pets (38 s):
 * US$ 0,28 na primeira chamada da hora, que escreve o cache de 1 hora do sistema da escrita (30 mil tokens, ~US$ 0,17 só
 * nisso), e ~US$ 0,16 com o cache quente (o estrategista ~0,11 e a escrita ~0,045). A estimativa é a do pior caso, a fria:
 * um par (com x sem) fica em ~US$ 0,44 de verdade e em 0,56 pela estimativa, dentro do teto de ~US$ 0,70 combinado com a Prisma.
 */
export const ESTIMATIVA_DA_CADEIA_USD = 0.28;
export const ESTIMATIVA_DA_CADEIA_QUENTE_USD = 0.16;

/** A pauta da prova, como o banco de pautas da Prisma a guarda (pautaDaProvaSchema, em prova.ts). */
export type { PautaDaProva };

/** O founder fictício (data/qualidade/founders-ficticios/<nicho>.json), só o que o contexto usa. */
export interface FounderDaProva {
  nicho: string;
  empresa: { nome: string; cidade: string; titulo_site: string; descricao_site: string; secoes_site: string[]; paragrafos_site: string[]; paleta: string[] };
  founder: { nome: string; fala_onboarding: string };
  publico_alvo: string;
  objetivos: string[];
  perfil_alvo: "founder" | "empresa" | "ambos";
  tom_de_voz: { formal_descontraido: number; tecnico_simples: number; serio_humor: number; cauteloso_provocador: number };
  conhecimento: Record<string, string | undefined>;
  entendimento: { negocio: string; segmento: string; publico: string };
  pilares: string[];
  memoria: { tipo: string; texto: string }[];
  estilo: { tom?: string; palavras_que_usa?: string[]; palavras_proibidas?: string[]; tamanho_frase?: "curta" | "media" | "longa"; emojis?: boolean };
}

/** O kit da r10 (número e caso reais do founder), quando o nicho tem. */
export interface KitDaProva {
  numero: { texto: string };
  caso: { texto: string };
}

export interface DepsDoMotorDaProva {
  /** Padrão: provedorConfigurado("posts") (Sonnet 5.5). null: sem chave. */
  llm?: LLM | null;
  founder?: (nicho: string) => FounderDaProva | null;
  kit?: (nicho: string) => KitDaProva | null;
  medir?: <T>(fn: () => Promise<T>) => Promise<{ valor: T; dolares: number }>;
  /**
   * Raciocínio do escritor (como o motor de produção, que pensa antes de escrever). Padrão false: no teste real, UMA chamada
   * pensando levou 80 s e US$ 0,26 (10,7 mil tokens de saída), e uma prova de 4 chamadas passaria do teto de US$ 0,45. Sem
   * raciocínio, os dois lados da prova correm no mesmo regime e o custo cabe. Só vale quando o modelo não é dado.
   */
  pensar?: boolean;
}

export interface DepsDaCadeia extends DepsDoMotorDaProva {
  /** Padrão: provedorConfigurado("estrategista") (Opus 5.5, como em produção). null: sem chave. */
  estrategista?: LLM | null;
  /**
   * Rodada 19, Onda 2 (regras como repertório): o estrategista escolhe, por vaga, as regras da lista que entram (como em produção com
   * ALTERNANCIA=1), o escritor só recebe as escolhidas e a cadeia devolve `escolhidas`. Sem isso, a lista vale para a vaga inteira.
   */
  repertorio?: boolean;
}

/** O que a cadeia devolve: o post, o custo e, no modo repertório, os ids das regras que o estrategista escolheu para a vaga. */
export interface ResultadoDaCadeia {
  /** Nulo só no modo repertório, quando o estrategista não escolheu nenhuma regra da lista: a escrita nem roda (não há o que medir). */
  post: PostGerado | null;
  dolares: number;
  escolhidas?: string[];
}

export class ProvaSemEfeito extends Error {
  constructor() {
    super("Nenhuma regra da lista entra no pedido desta pauta (outra etapa, outro formato ou regra não ligada): a prova não mediria nada.");
  }
}

/**
 * O provedor do escritor ("posts") sem raciocínio na escrita, quando não se quer pensar: o adaptador lê
 * ANTHROPIC_PENSAR_ESCRITA ao criar o provedor, então o ambiente muda só durante a criação (síncrona) e volta como estava.
 */
function provedorDaProva(pensar: boolean): LLM | null {
  const antes = process.env.ANTHROPIC_PENSAR_ESCRITA;
  if (!pensar) process.env.ANTHROPIC_PENSAR_ESCRITA = "0";
  try {
    return provedorConfigurado("posts");
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_PENSAR_ESCRITA;
    else process.env.ANTHROPIC_PENSAR_ESCRITA = antes;
  }
}

/** O custo de um post da prova com o cache quente (a assinatura é a combinada com a Prisma; o custo só mudaria com raciocínio). */
export function custoEstimadoDaProva(pauta: PautaDaProva, regras: readonly RegraMotor[]): number {
  void pauta;
  void regras;
  return ESTIMATIVA_DO_MOTOR_USD;
}

/** O custo de uma cadeia da prova (o estrategista e a escrita): a Prisma usa o dobro para o teto de um par. */
export function custoEstimadoDaCadeia(pauta: PautaDaProva, regras: readonly RegraMotor[]): number {
  void pauta;
  void regras;
  return ESTIMATIVA_DA_CADEIA_USD;
}

// ---------- O founder e o contexto ----------

const lerJson = <T>(arquivo: string): T | null => (existsSync(arquivo) ? (JSON.parse(readFileSync(arquivo, "utf8")) as T) : null);
const founderDoDisco = (nicho: string) => lerJson<FounderDaProva>(path.join(process.cwd(), "data/qualidade/founders-ficticios", `${nicho}.json`));
const kitDoDisco = (nicho: string) => lerJson<KitDaProva>(path.join(process.cwd(), "data/qualidade/r10/kit", nicho, "kit.json"));

const caber = (t: string, max: number) => {
  if (t.length <= max) return t;
  let out = "";
  for (const fr of t.split(/(?<=[.!?])\s+/)) {
    if ((out ? `${out} ${fr}` : fr).length > max) break;
    out = out ? `${out} ${fr}` : fr;
  }
  return out || t.slice(0, max);
};
const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** A memória do founder como a amostra a montou (os mesmos ids: <nicho>-m1..., <nicho>-kit-numero e -kit-caso). */
function memoriaDe(f: FounderDaProva, kit: KitDaProva | null) {
  const base = f.memoria.map((m, i) => ({ id: `${f.nicho}-m${i + 1}`, perfil: "founder" as const, tipo: m.tipo, texto: m.texto, fonte: "onboarding" as const, usado_em_posts: 0, similaridade: null }));
  const doKit = kit
    ? [
        { id: `${f.nicho}-kit-numero`, perfil: "founder" as const, tipo: "dado", texto: kit.numero.texto, fonte: "manual" as const, usado_em_posts: 0, similaridade: null },
        { id: `${f.nicho}-kit-caso`, perfil: "founder" as const, tipo: "cliente", texto: kit.caso.texto, fonte: "manual" as const, usado_em_posts: 0, similaridade: null },
      ]
    : [];
  const e = f.estilo;
  return {
    itens: [...doKit, ...base],
    estilo: { founder: { tom: e.tom ?? null, palavras_que_usa: (e.palavras_que_usa ?? []).slice(0, 15), palavras_proibidas: (e.palavras_proibidas ?? []).slice(0, 15), ganchos_preferidos: [], tamanho_frase: e.tamanho_frase ?? null, emojis: e.emojis ?? null } },
  };
}

function contextoDoFounder(f: FounderDaProva, kit: KitDaProva | null) {
  const base = brandSemSite({ nome: f.empresa.nome, descricao: f.empresa.descricao_site, publico: f.publico_alvo, paleta: f.empresa.paleta });
  const brand = { ...base, title: f.empresa.titulo_site, og: { ...base.og, title: f.empresa.titulo_site }, headings: { h1: [f.empresa.titulo_site], h2: f.empresa.secoes_site.slice(0, 8) }, paragrafos: f.empresa.paragrafos_site.slice(0, 12), avisos: [] };
  const pref = preferenciasSchema.parse({
    contexto_empresa: {
      versao: 1, empresa: base.dominio, revisao: 0, materiais: [],
      entendimento: { ...f.entendimento, nicho: f.nicho, evidencias: [], duvidas: [], fonte: "ia" },
      ...(f.empresa.paleta.length >= 3 ? { paleta: { primaria: f.empresa.paleta[0], secundaria: f.empresa.paleta[1], destaque: f.empresa.paleta[2] } } : {}),
    },
    perfil_alvo: f.perfil_alvo,
    publico_alvo: f.publico_alvo.slice(0, 300),
    founder: { nome: f.founder.nome, transcricao_audio: f.founder.fala_onboarding.slice(0, 6000) },
    objetivos: f.objetivos.slice(0, 2),
    tom_de_voz: f.tom_de_voz,
    conhecimento_founder: Object.fromEntries(Object.entries(f.conhecimento).map(([k, v]) => [k, caber(String(v ?? ""), 600)])),
    perfis: { founder: { nome: f.founder.nome, tom: f.tom_de_voz, pilares: f.pilares.slice(0, 8) }, empresa: { nome: f.empresa.nome, tom: f.tom_de_voz, pilares: f.pilares.slice(0, 8), marca: { cores: f.empresa.paleta.slice(0, 8), fontes: [] } } },
  });
  const memoria = memoriaDe(f, kit);
  const ctx = montarContexto(brand as never, pref, { quantidade: 1, redes: redesDoMotor(brand as never, pref), referencias: [], memoria: memoria as never });
  return { brand, pref, ctx, itens: memoria.itens };
}

// ---------- O briefing guardado vira a pauta e a estratégia da vaga ----------

type Bruto = Record<string, unknown>;
const txt = (v: unknown) => (typeof v === "string" ? v : "");
const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** A estratégia da vaga que dá para refazer do que o post guardou; o resto (ganchos avaliados, o que fica fora, a venda) fica vazio. */
function estrategiaDoBriefing(o: Bruto, formato: EstrategiaVaga["formato"], memoriaUsada: string[]): EstrategiaVaga {
  const dor = (o.dor ?? undefined) as EstrategiaVaga["dor"];
  return {
    objetivo: txt(o.objetivo) || txt((o.enderecamento as Bruto | undefined)?.objetivo),
    leitor: txt((o.enderecamento as Bruto | undefined)?.publico),
    sente: txt(dor?.pensa),
    teste_do_leitor: "",
    assunto: txt(o.estrategia_assunto) || txt(o.assunto),
    fatos: [],
    memoria_usada: memoriaUsada,
    viral: { tipo: "nenhum", id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 },
    formato,
    arquetipo: (txt(o.arquetipo) || undefined) as Arquetipo | undefined,
    forma: txt(o.forma) || undefined,
    chamada: (txt(o.chamada_tipo) || undefined) as TipoChamada | undefined,
    caso_memoria: txt((o.origem_caso as Bruto | undefined)?.memoria_id) || undefined,
    fio: txt(o.fio_da_historia) || undefined,
    termos: lista<{ termo: string; explicacao: string }>(o.termos),
    dor,
    personagens: lista<{ quem: string; papel: string }>(o.personagens),
    outra_historia: txt(o.outra_historia) || undefined,
    ganchos: [],
    gancho: txt(o.gancho),
    por_que_gancho: "",
    fora: [],
    pensa_da_marca: "",
    venda: "",
  };
}

/** O formato do motor da pauta guardada: o da amostra, ou o que o formato do banco da Prisma diz. */
function formatoMotorDaPauta(pauta: PautaDaProva): PautaPost["formato_preferido"] {
  const o = (pauta.post_original && typeof pauta.post_original === "object" ? pauta.post_original : {}) as Bruto;
  return (txt(o.formato_motor) || (pauta.fio ? "print_de_tweet" : pauta.formato === "imagem-unica" ? "estatico" : "carrossel")) as PautaPost["formato_preferido"];
}

function pautaDoBriefing(pauta: PautaDaProva, ctx: ReturnType<typeof contextoDoFounder>["ctx"], itens: { id: string; texto: string }[]) {
  const o = (pauta.post_original && typeof pauta.post_original === "object" ? pauta.post_original : {}) as Bruto;
  const memoriaUsada = lista<string>(o.memoria_usada);
  const memoria = memoriaUsada.flatMap((id) => {
    const item = itens.find((i) => i.id === id);
    return item ? [{ id, texto: corte(item.texto, 400) }] : [];
  });
  const base = pautaDoLote(ctx, 1)[0];
  const comum = { leitor: (txt(o.leitor) || base.leitor) as Leitor | undefined, arquetipo: (txt(o.arquetipo) || base.arquetipo) as Arquetipo | undefined, chamada: (txt(o.chamada_tipo) || undefined) as TipoChamada | undefined };
  if (pauta.formato === "roteiro") {
    const posts: PautaPost[] = [{ ...base, memoria: [] }];
    const r = pautaDosRoteiros(ctx, posts, 1)[0];
    const redeGuardada = (["instagram", "linkedin", "tiktok", "youtube"] as const).find((x): x is RedeVideo => x === txt(o.rede));
    const rot: PautaRoteiro = { ...r, ...comum, rede: redeGuardada ?? r.rede, memoria, estrategia: estrategiaDoBriefing(o, "roteiro", memoriaUsada), principios: undefined, origem: undefined };
    return { tipo: "roteiro" as const, posts, roteiro: rot };
  }
  const formatoMotor = formatoMotorDaPauta(pauta);
  const post: PautaPost = {
    ...base,
    ...comum,
    objetivo: txt(o.objetivo) || base.objetivo,
    formato_preferido: formatoMotor,
    fio: pauta.fio,
    memoria,
    midia: null,
    sem_foto_real: true,
    principios: undefined,
    origem: null,
    padrao: null,
    foco: undefined,
    caso_com_numero: undefined,
    tipo_pauta: undefined,
    pedir_kit: undefined,
    pedir_ficha: undefined,
    evitar: undefined,
    estrategia: estrategiaDoBriefing(o, pauta.fio ? "fio" : formatoMotor, memoriaUsada),
  };
  return { tipo: "post" as const, posts: [post], roteiro: undefined };
}

// ---------- Rodar ----------

const comErro = (pedido: string, erro: string) => (erro ? `${pedido}\n\nA resposta anterior veio inválida (${erro}). Corrija e devolva só o JSON.` : pedido);

export async function rodarMotorComRegras(pauta: PautaDaProva, regras: readonly RegraMotor[], deps: DepsDoMotorDaProva = {}): Promise<{ post: PostGerado; dolares: number }> {
  const llm = deps.llm !== undefined ? deps.llm : provedorDaProva(deps.pensar === true);
  if (!llm) throw new Error("Sem chave de IA: a prova não pode escrever o post.");
  const f = (deps.founder ?? founderDoDisco)(pauta.nicho);
  if (!f) throw new Error(`Não achei o founder fictício do nicho ${pauta.nicho} (data/qualidade/founders-ficticios/${pauta.nicho}.json).`);
  const { brand, ctx, itens } = contextoDoFounder(f, (deps.kit ?? kitDoDisco)(pauta.nicho));
  const briefing = pautaDoBriefing(pauta, ctx, itens);
  const formatoDaPeca: FormatoDaPeca = pauta.formato === "roteiro" ? "roteiro" : pauta.fio ? "fio" : briefing.posts[0].formato_preferido;

  // A prova que não mediria nada é recusada antes de gastar: nenhuma regra da lista entra no pedido desta pauta.
  if (regras.length && !linhasDosPrincipiosDaPeca(regras, briefing.tipo, formatoDaRegra(formatoDaPeca)).length) throw new ProvaSemEfeito();

  const pedido =
    briefing.tipo === "roteiro"
      ? pedidoDoRoteiro(briefing.posts, [briefing.roteiro], 0, null, { regras })
      : `${pedidoDoPost(briefing.posts, 0, { regras })}\n\n${lembretesDoPedido({ saude: ehNichoDeSaude(pauta.nicho), juridico: ehNichoJuridico(pauta.nicho), conselho: ctx.conselho })}`;
  return escreverDaProva(llm, ctx, brand, briefing, pauta, pedido, deps.medir ?? medirCusto);
}

/** A chamada do escritor, com uma segunda tentativa se a resposta vier inválida; devolve o post e o custo das chamadas. */
async function escreverDaProva(
  llm: LLM,
  ctx: ReturnType<typeof contextoDoFounder>["ctx"],
  brand: ReturnType<typeof contextoDoFounder>["brand"],
  briefing: ReturnType<typeof pautaDoBriefing>,
  pauta: PautaDaProva,
  pedido: string,
  medir: NonNullable<DepsDoMotorDaProva["medir"]>,
): Promise<{ post: PostGerado; dolares: number }> {
  const prefixo = montarPromptMotor(ctx);
  let dolares = 0;
  let erro = "";
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const { valor, dolares: usd } = await medir(() =>
      llm.gerarComPrefixo ? llm.gerarComPrefixo(SISTEMA_MOTOR, prefixo, comErro(pedido, erro), { rotulo: `prova-${pauta.id}` }) : llm.gerar(SISTEMA_MOTOR, `${prefixo}\n\n${comErro(pedido, erro)}`),
    );
    dolares += usd;
    const lido = lerSaida(valor, briefing, pauta, brand);
    if ("post" in lido) return { post: lido.post, dolares };
    erro = lido.erro;
  }
  throw new Error(`O motor não devolveu um post válido para a prova (${erro}).`);
}

/**
 * A prova pela cadeia inteira (Rodada 17, decisão do Bruno via Maestro, porta combinada com a Prisma): o estrategista (Opus)
 * decide a vaga e a escrita (só texto, uma vaga) parte da estratégia dessa MESMA cadeia, os dois com a lista de regras dada
 * (lista vazia = a cadeia de hoje). A pauta dá o founder, o kit, o nicho e o formato; o assunto o estrategista escolhe de novo
 * em cada lado, então os dois posts de um par podem contar histórias diferentes (o juiz compara a vaga, não a história).
 * O formato é fixado nos dois lados (o estrategista só vê o da pauta). Recusa com ProvaSemEfeito, antes de gastar, a lista
 * que não entra em nenhum dos dois pedidos. O estrategista que não devolve estratégia derruba a prova sem gastar a escrita.
 * Rodada 18 (Fase 2): o roteiro de vídeo também passa pela cadeia: o estrategista decide a vaga de vídeo (v1) e a escrita do
 * roteiro parte da estratégia dessa mesma cadeia; a assinatura e o retorno são os mesmos (o roteiro volta pelo postDoRoteiro).
 */
export async function rodarCadeiaComRegras(pauta: PautaDaProva, regras: readonly RegraMotor[], deps?: DepsDaCadeia & { repertorio?: false }): Promise<ResultadoDaCadeia & { post: PostGerado }>;
export async function rodarCadeiaComRegras(pauta: PautaDaProva, regras: readonly RegraMotor[], deps: DepsDaCadeia): Promise<ResultadoDaCadeia>;
export async function rodarCadeiaComRegras(pauta: PautaDaProva, regras: readonly RegraMotor[], deps: DepsDaCadeia = {}): Promise<ResultadoDaCadeia> {
  const escritor = deps.llm !== undefined ? deps.llm : provedorDaProva(deps.pensar === true);
  const estrategista = deps.estrategista !== undefined ? deps.estrategista : provedorConfigurado("estrategista");
  if (!escritor || !estrategista) throw new Error("Sem chave de IA: a prova pela cadeia não pode rodar o estrategista e a escrita.");
  const f = (deps.founder ?? founderDoDisco)(pauta.nicho);
  if (!f) throw new Error(`Não achei o founder fictício do nicho ${pauta.nicho} (data/qualidade/founders-ficticios/${pauta.nicho}.json).`);
  const { brand, ctx: ctxBase } = contextoDoFounder(f, (deps.kit ?? kitDoDisco)(pauta.nicho));
  if (pauta.formato === "roteiro") return cadeiaDoRoteiro(pauta, regras, deps, { escritor, estrategista, brand, ctx: ctxBase });
  // O formato da vaga é o da pauta, dos dois lados: o estrategista só enxerga esse formato.
  const formatoMotor = formatoMotorDaPauta(pauta);
  const ctx = { ...ctxBase, formatos_permitidos: [formatoMotor] };
  const vaga: PautaPost = { ...pautaDoLote(ctx, 1)[0], formato_preferido: formatoMotor, fio: pauta.fio, midia: null, sem_foto_real: true };
  const entrada: EntradaEstrategista = { ctx, pauta: [vaga], candidatos: [], servem: [[]], concorrentes: [], regras, ...(deps.repertorio ? { repertorio: { descansando: [] } } : {}) };

  // A prova que não mediria nada é recusada antes de gastar: a lista não entra no pedido do estrategista nem no da escrita.
  const formatoDaPeca: FormatoDaPeca = pauta.fio ? "fio" : formatoMotor;
  if (regras.length && !entraNoPedido(pedidoDoEstrategista(entrada)) && !linhasDosPrincipiosDaPeca(regras, "post", formatoDaRegra(formatoDaPeca)).length) throw new ProvaSemEfeito();

  const medir = deps.medir ?? medirCusto;
  const decidida = await medir(() => pedirEstrategia(estrategista, entrada));
  if (!decidida.valor.estrategia) throw new Error(`O estrategista não devolveu uma estratégia para a prova (${decidida.valor.erro ?? "sem motivo"}).`);
  const posts = decidida.valor.pauta;
  // Repertório: a regra que o estrategista não escolheu não entra na vaga; sem escolha nenhuma, a escrita (a parte cara) nem roda.
  if (deps.repertorio && regras.length && !regras.some((r) => (posts[0]?.regras_escolhidas ?? []).includes(r.id))) return { post: null, dolares: decidida.dolares, escolhidas: [] };
  const pedido = `${pedidoDoPost(posts, 0, { regras })}\n\n${lembretesDoPedido({ saude: ehNichoDeSaude(pauta.nicho), juridico: ehNichoJuridico(pauta.nicho), conselho: ctx.conselho })}`;
  const escrita = await escreverDaProva(escritor, ctx, brand, { tipo: "post", posts, roteiro: undefined }, pauta, pedido, medir);
  return { post: escrita.post, dolares: decidida.dolares + escrita.dolares, ...(deps.repertorio ? { escolhidas: posts[0]?.regras_escolhidas ?? [] } : {}) };
}

/** O pedido do estrategista leva a lista: na seção de princípios para todas as vagas ou no repertório que ele escolhe por vaga. */
const entraNoPedido = (pedido: string) => pedido.includes(CABECALHO_DA_SECAO) || pedido.includes(CABECALHO_DO_REPERTORIO);

/**
 * A cadeia do roteiro (Rodada 18): a vaga de vídeo v1 vai ao estrategista sozinha (sem vaga de post) e a escrita do roteiro, uma
 * chamada, parte da estratégia que ele devolveu. A memória e a rede da vaga seguem a pauta guardada (a rede, quando a amostra a
 * guardou), como na prova só pela escrita; o assunto, o gancho, a chamada e o fio o estrategista decide de novo em cada lado.
 */
async function cadeiaDoRoteiro(
  pauta: PautaDaProva,
  regras: readonly RegraMotor[],
  deps: DepsDaCadeia,
  base: { escritor: LLM; estrategista: LLM; brand: ReturnType<typeof contextoDoFounder>["brand"]; ctx: ReturnType<typeof contextoDoFounder>["ctx"] },
): Promise<ResultadoDaCadeia> {
  const { escritor, estrategista, brand, ctx } = base;
  const o = (pauta.post_original && typeof pauta.post_original === "object" ? pauta.post_original : {}) as Bruto;
  // O post de base só serve de contexto do pedido ("os posts do lote"); a memória dele fica livre para o vídeo.
  const posts: PautaPost[] = [{ ...pautaDoLote(ctx, 1)[0], memoria: [] }];
  const redeGuardada = (["instagram", "linkedin", "tiktok", "youtube"] as const).find((x): x is RedeVideo => x === txt(o.rede));
  const vaga: PautaRoteiro = { ...pautaDosRoteiros(ctx, posts, 1)[0], principios: undefined, origem: undefined, ...(redeGuardada ? { rede: redeGuardada } : {}) };
  const entrada: EntradaEstrategista = { ctx, pauta: [], candidatos: [], servem: [], concorrentes: [], roteiros: [vaga], candidatosVideo: [], regras, ...(deps.repertorio ? { repertorio: { descansando: [] } } : {}) };

  // A prova que não mediria nada é recusada antes de gastar: a lista não entra no pedido do estrategista nem no da escrita.
  if (regras.length && !entraNoPedido(pedidoDoEstrategista(entrada)) && !linhasDosPrincipiosDaPeca(regras, "roteiro", formatoDaRegra("roteiro")).length) throw new ProvaSemEfeito();

  const medir = deps.medir ?? medirCusto;
  const decidida = await medir(() => pedirEstrategia(estrategista, entrada));
  if (!decidida.valor.estrategia) throw new Error(`O estrategista não devolveu uma estratégia para a prova (${decidida.valor.erro ?? "sem motivo"}).`);
  const [roteiro] = roteirosComEstrategia(ctx, [vaga], decidida.valor.estrategia, []);
  if (!roteiro.estrategia) throw new Error("O estrategista não devolveu uma estratégia para a vaga de vídeo da prova.");
  if (deps.repertorio && regras.length && !regras.some((r) => (roteiro.regras_escolhidas ?? []).includes(r.id))) return { post: null, dolares: decidida.dolares, escolhidas: [] };
  const pedido = pedidoDoRoteiro(posts, [roteiro], 0, null, { regras });
  const escrita = await escreverDaProva(escritor, ctx, brand, { tipo: "roteiro", posts, roteiro }, pauta, pedido, medir);
  return { post: escrita.post, dolares: decidida.dolares + escrita.dolares, ...(deps.repertorio ? { escolhidas: roteiro.regras_escolhidas ?? [] } : {}) };
}

function lerSaida(texto: string, briefing: ReturnType<typeof pautaDoBriefing>, pauta: PautaDaProva, brand: ReturnType<typeof contextoDoFounder>["brand"]): { post: PostGerado } | { erro: string } {
  let bruto: Bruto | null;
  try {
    bruto = extrairJson(texto) as Bruto | null;
  } catch {
    return { erro: "sem JSON" };
  }
  if (briefing.tipo === "roteiro") {
    const primeiro = lista<Bruto>(bruto?.roteiros)[0];
    if (!primeiro) return { erro: "sem roteiro" };
    const lido = roteiroMotorSchema.safeParse(comMemoriaDoRoteiro(primeiro, { memoria: briefing.roteiro.memoria }));
    if (!lido.success) return { erro: lido.error.issues[0]?.message ?? "roteiro fora do formato" };
    return { post: postDoRoteiro({ id: pauta.id, ...lido.data, rede: briefing.roteiro.rede === "linkedin" ? "linkedin" : "instagram" } as never) };
  }
  const p = briefing.posts[0];
  const primeiro = lista<Bruto>(bruto?.posts)[0];
  if (!primeiro) return { erro: "sem post" };
  const lido = postMotorSchema.safeParse({ ...primeiro, post_id: p.post_id, trilho: p.trilho, rede: p.rede });
  if (!lido.success) return { erro: lido.error.issues[0]?.message ?? "post fora do formato" };
  const c = contextoDosPosts({ brand: brand as never, palpite: pauta.nicho as never, quantidade: 1, redes: [p.rede as never], pautaPorPostId: new Map([[p.post_id, { rede: p.rede, leitor: p.leitor }]]) } as never);
  const { post } = postDoMotor(lido.data, 0, [], c);
  return { post: { ...post, id: pauta.id } as unknown as PostGerado };
}
