// Rodada 19 (Prisma, item 7 da passagem): o viral não some em silêncio. Seis posts de oito saíram da amostra da R18 "sem
// viral de origem" e o painel nem o log diziam por quê. O pool de virais passa por etapas (ler o radar, ter receita, ser do
// nicho ou de um vizinho do mesmo público, servir de referência, falar como a conta, servir ao material da vaga, não ser de
// outra vaga do lote, o casamento, o estrategista, o formato do post). Cada etapa sabe quantos sobram; a primeira que
// zera é o motivo, dito em português claro para o painel e para a prova. Só tipos, contas e texto: sem IA.

/** As etapas do caminho de um viral até um post, na ordem em que acontecem. */
export const PASSOS_DO_POOL = [
  "radar", // posts lidos do radar (o nicho da conta e o radar inteiro)
  "receita", // com a receita da análise, modelo de verdade (nem curadoria, nem sorteio)
  "nicho_e_vizinhos", // do nicho, mais os de outro nicho que falam com o mesmo público
  "referencia", // servem de referência de texto e estrutura (R1 a R6 da R15C)
  "linguagem", // falam como o tipo de conta da empresa (ficha do acervo)
  "material", // servem à vaga pelo que a conta tem e pelos formatos que o founder liberou
  "lote", // ainda livres: nenhuma outra vaga do lote ficou com eles
  "casamento", // a escolha da IA para a vaga não recusou nem deixou a vaga sem modelo
  "estrategista", // o estrategista seguiu um viral do radar para a vaga
  "formato", // o post saiu no formato do viral
] as const;
export type PassoDoPool = (typeof PASSOS_DO_POOL)[number];

export interface PassoDoFunil {
  passo: PassoDoPool;
  /** Quantos virais de post ainda estão no caminho depois desta etapa. */
  restam: number;
}

/** O que o lote sabe do pool (antes de olhar vaga por vaga). */
export interface FunilDoLote {
  passos: PassoDoFunil[];
  /** Quantos posts do próprio nicho, com receita, entraram no pool. */
  do_nicho: number;
  /** Quantos posts de outro nicho com receita havia para emprestar, antes do filtro de público e de formato. */
  emprestaveis: number;
  /** Rodada 19: quantos virais de outros nichos entraram só pela forma (o nicho tinha poucos modelos próprios). */
  pela_forma?: number;
  /** A leitura do radar falhou (banco fora do ar): o pool vazio é falha, não falta de viral. */
  leitura_falhou?: true;
}

/** Por que um viral não serve a uma vaga pelo material (um motivo por viral, o primeiro que vale). */
export const MOTIVOS_DE_MATERIAL = [
  "recusado_na_vaga", // o casamento recusou este viral para esta vaga
  "falta_prova", // exige foto de cliente, antes e depois, print ou produto que a conta não tem
  "formato_nao_liberado", // o formato do viral não está entre os que o founder liberou
  "formato_recusado", // o founder recusou este formato nos mockups
  "sem_fotos_antes_depois", // antes e depois pede 2 fotos reais
  "sem_numero", // número em destaque pede um número nas fontes
  "sem_bastidor", // bastidor pede história, bastidor ou foto real e o trilho do founder
  "sem_formato", // vídeo ou formato que não vira post
] as const;
export type MotivoDeMaterial = (typeof MOTIVOS_DE_MATERIAL)[number];

/** A razão de um post ter ficado sem viral de origem, guardada no post. */
export interface SemViral {
  /** A primeira etapa que zerou o pool desta vaga. */
  etapa: PassoDoPool;
  /** Em português simples, para o painel e para a prova (sem jargão, sem travessão). */
  porque: string;
  /** O caminho até aqui: quantos sobravam em cada etapa, até a que zerou. */
  funil: PassoDoFunil[];
  /** Na etapa do material: quantos virais caíram em cada motivo. */
  motivos?: Partial<Record<MotivoDeMaterial, number>>;
}

/** O funil com mais uma etapa (a engine e o estrategista contam a sua depois de viraisParaOLote). */
export function comPasso(funil: FunilDoLote | undefined, passo: PassoDoPool, restam: number): FunilDoLote | undefined {
  if (!funil) return funil;
  return { ...funil, passos: [...funil.passos.filter((p) => p.passo !== passo), { passo, restam }] };
}

const ORDEM = new Map(PASSOS_DO_POOL.map((p, i) => [p, i] as const));

/** O caminho em ordem, até a primeira etapa que zerou (as de depois dela não contam: já não havia o que passar). */
export function caminhoAteZerar(funil: FunilDoLote | undefined): PassoDoFunil[] {
  const ordenados = [...(funil?.passos ?? [])].sort((a, b) => (ORDEM.get(a.passo) ?? 0) - (ORDEM.get(b.passo) ?? 0));
  const k = ordenados.findIndex((p) => p.restam === 0);
  return k < 0 ? ordenados : ordenados.slice(0, k + 1);
}

// ---------- O motivo, em português claro ----------

const virais = (n: number) => `${n} ${n === 1 ? "viral" : "virais"}`;
const Virais = (n: number) => virais(n).replace(/^./, (c) => c.toUpperCase());

const TEXTO_DO_MOTIVO: Record<MotivoDeMaterial, string> = {
  recusado_na_vaga: "recusado para o assunto deste post",
  falta_prova: "com prova que a conta não tem (foto de cliente, antes e depois, print ou produto)",
  formato_nao_liberado: "com formato que você não liberou",
  formato_recusado: "com formato que você recusou nos exemplos",
  sem_fotos_antes_depois: "com pedido de duas fotos de antes e depois",
  sem_numero: "com pedido de um número que a conta não tem nas fontes",
  sem_bastidor: "com pedido de um bastidor que a conta não tem",
  sem_formato: "em vídeo ou em formato que não vira post",
};

/** Os motivos do material, do que mais pesou ao que menos, com a contagem antes de cada um, para a frase do painel. */
function listaDeMotivos(motivos: Partial<Record<MotivoDeMaterial, number>>): string {
  return (Object.entries(motivos) as [MotivoDeMaterial, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([m, n]) => `${n} ${TEXTO_DO_MOTIVO[m]}`)
    .join("; ");
}

/** O texto de uma resposta do modelo para o painel: sem travessão, numa linha, curto. */
export function textoLimpo(t: string, max = 160): string {
  const s = t.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "");
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Quantos virais chegaram à etapa (os que sobraram da anterior), ou 0 sem etapa anterior. */
function antesDe(caminho: PassoDoFunil[], passo: PassoDoPool): number {
  const k = caminho.findIndex((p) => p.passo === passo);
  return k > 0 ? caminho[k - 1].restam : 0;
}

/** O que o lote sabe de uma vaga que ficou sem viral: para onde foram os virais do pool. */
export interface ContagemDaVaga {
  /** Quantos virais de post chegaram a esta vaga (o pool do lote, antes de olhar o material). */
  total: number;
  /** Quantos desses serviam à vaga, mas ficaram com outra vaga do lote. */
  usadosPorOutraVaga: number;
  /** Quantos não servem à vaga pelo material, por motivo. */
  motivos: Partial<Record<MotivoDeMaterial, number>>;
  /** O casamento deixou a vaga sem modelo de propósito ("nenhum cabe"). */
  semModelo?: boolean;
}

/** O texto da etapa do funil que zerou (o pool já chegou vazio à vaga). */
function textoDaEtapaZerada(etapa: PassoDoPool, caminho: PassoDoFunil[], falhou: boolean): string {
  const antes = antesDe(caminho, etapa);
  switch (etapa) {
    case "radar":
      return falhou ? "Não deu para ler o radar de virais agora." : "O radar ainda não tem nenhum post viral lido para este lote.";
    case "receita":
      return `O radar tem ${antes} ${antes === 1 ? "post viral" : "posts virais"}, mas nenhum passou na análise que mostra como seguir o jeito dele.`;
    case "nicho_e_vizinhos":
      return `Nenhum dos ${antes} posts virais analisados é do seu nicho ou fala com o mesmo público do seu.`;
    case "referencia":
      return `${Virais(antes)} que ${antes === 1 ? "sobrava vive" : "sobravam vivem"} de quem postou ou de um assunto passageiro, e não ${antes === 1 ? "serve" : "servem"} de modelo para a sua conta.`;
    case "linguagem":
      return `${Virais(antes)} que ${antes === 1 ? "sobrava é" : "sobravam são"} de outro${antes === 1 ? "" : "s"} nicho${antes === 1 ? "" : "s"} e ${antes === 1 ? "fala" : "falam"} de um jeito diferente do seu tipo de conta.`;
    default:
      return "Nenhum viral do radar chegou até este post.";
  }
}

/**
 * Por que uma vaga ficou sem viral, a partir do funil do lote e do que aconteceu com os virais nesta vaga: a primeira
 * etapa que zerou o pool é a causa. Puro: o mesmo funil e a mesma contagem dão o mesmo motivo.
 */
export function semViralDaVaga(funil: FunilDoLote | undefined, c: ContagemDaVaga): SemViral {
  const caminho = caminhoAteZerar(funil);
  const somaMotivos = Object.values(c.motivos).reduce((s, n) => s + (n ?? 0), 0);
  const serviam = Math.max(0, c.total - somaMotivos);
  if (c.total > 0) {
    if (c.semModelo && serviam > 0) {
      return { etapa: "casamento", porque: serviam === 1 ? "O único viral que servia não combinava com o assunto deste post." : `Nenhum dos ${virais(serviam)} que serviam combinava com o assunto deste post.`, funil: caminho };
    }
    if (c.motivos.recusado_na_vaga === c.total) {
      return { etapa: "casamento", porque: `A escolha por assunto recusou ${c.total === 1 ? "o único viral" : `os ${virais(c.total)}`} que ${c.total === 1 ? "sobrava" : "sobravam"}: nenhum combinava com este post.`, funil: caminho };
    }
    if (serviam > 0) {
      return { etapa: "lote", porque: `${Virais(serviam)} que ${serviam === 1 ? "serviu já foi para outro post" : "serviam já foram para outros posts"} deste lote.`, funil: caminho };
    }
    return {
      etapa: "material",
      porque: `${Virais(c.total)} que ${c.total === 1 ? "sobrava não serve" : "sobravam não servem"} a este post: ${listaDeMotivos(c.motivos)}.`,
      funil: caminho,
      motivos: c.motivos,
    };
  }
  const ultimo = caminho.at(-1);
  const etapa: PassoDoPool = ultimo ? ultimo.passo : "radar";
  return { etapa, porque: textoDaEtapaZerada(etapa, caminho, !!funil?.leitura_falhou), funil: caminho };
}

/** O funil de um lote cujos virais nem chegaram (a leitura do radar nem voltou): o motivo é o radar. */
export const FUNIL_SEM_LEITURA: FunilDoLote = { passos: [{ passo: "radar", restam: 0 }], do_nicho: 0, emprestaveis: 0, leitura_falhou: true };

/**
 * A estratégia do lote (o estrategista) tinha viral para a vaga e seguiu sem ele: sem modelo ("nenhum", com o porquê que
 * ela deu) ou com a forma de um post de concorrente. `candidatos` é quantos virais do radar ela viu.
 */
export function semViralDaEstrategia(funil: FunilDoLote | undefined, e: { tipo: "nenhum" | "concorrente"; porque: string; candidatos: number }): SemViral {
  const caminho = caminhoAteZerar(funil);
  if (e.tipo === "concorrente") return { etapa: "estrategista", porque: "A estratégia deste post seguiu a forma de um post de concorrente, não a de um viral do radar.", funil: caminho };
  const motivo = textoLimpo(e.porque);
  return { etapa: "estrategista", porque: `A estratégia deste post olhou ${virais(e.candidatos)} do radar e seguiu sem modelo${motivo ? `: ${motivo}` : ""}.`, funil: caminho };
}
