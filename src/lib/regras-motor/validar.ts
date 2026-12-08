// Rodada 17 (Prisma, Frente A): a validação de uma regra proposta, antes de ela chegar ao Bruno em /admin/regras.
// Mede, nesta ordem, e para cedo quando dá (duplicata e conflito já bastam para segurar, sem gastar mais):
//   1. critério da pergunta (sem custo);
//   2. duplicata e conflito com o que o motor já tem (o catálogo da Forja e as regras já guardadas): primeiro por
//      parecença de palavras (sem custo), depois uma chamada ao modelo só com as regras mais parecidas;
//   3. (a pergunta no gabarito das notas e os posts aprovados que ela reprovaria: ver a Fatia B abaixo).
// O parecer é "seguir" ou "segurar" e o `motivo` é para o Bruno ler. Nunca descarta sozinha e nunca lança: o que não
// deu para medir também vira "segurar", com o aviso, para ele olhar com cuidado.
// O src não importa scripts/ (o .vercelignore tira scripts do upload): o gasto entra pelos ganchos `conferirTeto` e
// `aoGastar`, que o script liga ao livro da rodada (scripts/r17-gasto.ts).
import { validacaoSchema, type Proposta, type RegraMotor, type Validacao } from "./contrato";
import { criterioDaRegra } from "@/lib/qualidade/avaliador/regras";
import { MODELO_AVALIADOR } from "@/lib/qualidade/avaliador/chamada";
import { RUBRICA } from "@/lib/qualidade/avaliador/subjetivo";
import { carregarGabarito, type NotaDoGabarito } from "./gabarito";
import { jaccard, maisParecidos, radicais } from "./similaridade";

/** Uma linha do catálogo do que o motor já tem (a Forja monta em catalogo.ts: régua, perguntas, portões, regras ligadas). */
export interface ItemCatalogo {
  id: string;
  /** "regua" | "pergunta" | "portao" | "regra_ligada" (ou "regra_<estado>" para as guardadas). */
  tipo: string;
  texto: string;
}

/**
 * A chamada ao modelo. `fixo` (opcional) vai antes de `usuario` e entra em cache: o que não muda de uma proposta para a
 * outra (os posts do gabarito) fica nele, para uma rajada de propostas pagar a escrita uma vez só.
 */
export type ChamarModelo = (p: { sistema: string; fixo?: string; usuario: string; schema: object; rotulo: string; maxTokens?: number }) => Promise<{ json: unknown; dolares: number }>;

export interface ContextoValidacao {
  catalogo: readonly ItemCatalogo[];
  /** Todas as regras guardadas, em qualquer estado: pega a proposta que o Bruno já recusou e a que reprovou na prova. */
  regras?: readonly RegraMotor[];
  /** A regra que está sendo validada, se já estiver guardada (não conta como duplicata de si mesma). */
  regra_id?: string;
  /** O gabarito das notas (parte de teste e de treino). `null`: sem gabarito (a pergunta não dá para medir). */
  gabarito?: readonly NotaDoGabarito[] | null;
  /** Onde ler o gabarito quando `gabarito` não vem (padrão: data/referencias-bruno/gabarito-notas.json). */
  gabarito_arquivo?: string;
  /** Posts que ficam fora da medida: o post da nota de onde a regra nasceu (ela acertaria de graça). */
  excluir_post_ids?: readonly string[];
  /** A chamada ao modelo. Sem ela, a do avaliador (Sonnet 5.5, o mesmo que fará a pergunta em produção). */
  llm?: ChamarModelo;
  /** Quanto esta validação pode gastar, em dólares (padrão 0,06; com o cache quente, sai por volta de 0,03). */
  teto_usd?: number;
  /** Chamado antes de cada etapa paga com o que ela deve custar: lança se passar do teto do terminal ou da rodada. */
  conferirTeto?: (reserva: number) => void;
  /** Chamado depois de cada chamada paga: o script anota no livro da rodada (tarefa "prisma:validar:..."). */
  aoGastar?: (rotulo: string, dolares: number) => void;
}

export const LIMITES = {
  /** Posts de teste (ouro, postaria e jogaria) para a medida valer; e quantos de cada lado, no mínimo. */
  TESTE_MINIMO: 6,
  TESTE_POR_BALDE_MINIMO: 2,
  TESTE_MAXIMO: 24,
  /** Aprovados (postaria) testados no máximo, contando os do teste. */
  APROVADOS_MAXIMO: 16,
  /** Posts por chamada: cada um é julgado sozinho, mas a conversa é uma só (custa menos). */
  POSTS_POR_CHAMADA: 8,
  /**
   * Acurácia balanceada (acerto em jogaria e em postaria, igual peso; 0,5 é cara ou coroa). Abaixo de ACURACIA_MINIMA a
   * pergunta marca como ruim mais o que ele aprova do que o que joga fora: segura. Entre ela e ACURACIA_BOA, só avisa que
   * separa pouco. Calibrado em 06/10 com o gabarito do Ocre (24 posts de teste, 6 de postaria, erro de ±0,1): as perguntas C2 e
   * H1, que o avaliador já usa em produção, deram 0,64 e 0,53; duas propostas novas, 0,61 e 0,69. Limite mais alto seguraria
   * tudo, inclusive o que já está no ar.
   */
  ACURACIA_MINIMA: 0.5,
  ACURACIA_BOA: 0.6,
  /**
   * Fração dos aprovados que a pergunta reprova acima da qual ela machuca o que o Bruno gosta (com pelo menos
   * APROVADOS_MINIMO testados): a maioria. As perguntas que o avaliador já usa reprovam de 38% a 50% deles (C2, H1).
   */
  APROVADOS_REPROVADOS_MAXIMO: 0.6,
  APROVADOS_MINIMO: 4,
  /** Parecença (radicais em comum) a partir da qual a proposta é a mesma regra, sem perguntar ao modelo. */
  DUPLICATA_LEXICAL: 0.8,
  /** Quantas regras parecidas vão ao modelo na conferência de duplicata e conflito. */
  CANDIDATOS: 10,
} as const;
export const TETO_PADRAO_USD = 0.06;
const RESERVA_DUPLICATA = 0.01;
/** O que um lote de 8 posts custa até haver um custo medido (com o cache ainda frio: ~US$ 0,02 em 06/10). Depois, vale o do último lote. */
const RESERVA_LOTE = 0.025;
const MAX_MOTIVO = 800;

const CRITERIOS_NA_TELA = "gancho, compartilhável, utilidade, história, imagem, voz, chamada";

const ROTULO_DO_TIPO: Record<string, string> = {
  regua: "regra de escrita do motor",
  pergunta: "pergunta do avaliador",
  portao: "portão em código",
  regra_ligada: "regra aprovada por você",
};

const curto = (t: string, n = 160) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

// ---------- 2. Duplicata e conflito ----------

const SCHEMA_DUPLICATA = {
  type: "object",
  properties: {
    duplicata_de: { type: "string" },
    motivo_duplicata: { type: "string" },
    conflitos: { type: "array", items: { type: "object", properties: { regra: { type: "string" }, porque: { type: "string" } }, required: ["regra", "porque"], additionalProperties: false } },
  },
  required: ["duplicata_de", "motivo_duplicata", "conflitos"],
  additionalProperties: false,
};

const SISTEMA_DUPLICATA = `Você confere uma regra nova do motor de um produto que escreve posts de Instagram para pequenos negócios brasileiros contra as regras que o motor já tem. Responda em português claro, sem jargão.

Duplicata: a regra nova pede ao motor, no fundo, a mesma coisa que uma das existentes; palavras diferentes não mudam isso. Se ela só se parece, mas cobre um caso que a existente não cobre, ou é mais específica de um jeito que muda o resultado, não é duplicata. Na dúvida, não é.
Conflito: cumprir a regra nova torna impossível cumprir uma existente, ou ela manda o contrário. Se as duas só se somam, não é conflito.

Só cite ids que estão na lista. Em "duplicata_de" vai um id ou texto vazio; em "motivo_duplicata", uma frase sobre por que repete (vazio se não repete); em "conflitos", cada um com o id e uma frase do porquê (lista vazia se nenhum).`;

function pedidoDuplicata(p: Proposta, candidatos: readonly ItemCatalogo[]): string {
  return [
    "## Regra nova",
    `Princípio: ${p.principio}`,
    `Pergunta do avaliador: ${p.pergunta ? p.pergunta.texto : "nenhuma"}`,
    `Alcance: ${p.alcance.etapas.join(", ")}${p.alcance.formatos.length ? `; formatos: ${p.alcance.formatos.join(", ")}` : "; todos os formatos"}`,
    "",
    "## Regras que o motor já tem (as mais parecidas com ela)",
    ...candidatos.map((c) => `- [${c.id}] (${ROTULO_DO_TIPO[c.tipo] ?? c.tipo.replace(/_/g, " ")}) ${curto(c.texto, 320)}`),
    "",
    'Responda com o JSON: {"duplicata_de": "id ou vazio", "motivo_duplicata": "uma frase ou vazio", "conflitos": [{"regra": "id", "porque": "uma frase"}]}',
  ].join("\n");
}

/** O que o motor já tem: o catálogo e as regras guardadas (que trazem o estado), sem repetir id e sem a própria regra. */
function itensDoMotor(ctx: ContextoValidacao): ItemCatalogo[] {
  const guardadas = (ctx.regras ?? []).filter((r) => r.id !== ctx.regra_id).map((r): ItemCatalogo => ({ id: r.id, tipo: `regra_${r.estado}`, texto: `${r.principio}${r.pergunta ? ` Pergunta: ${r.pergunta.texto}` : ""}` }));
  const ids = new Set(guardadas.map((g) => g.id));
  return [...ctx.catalogo.filter((c) => c.id !== ctx.regra_id && !ids.has(c.id)), ...guardadas];
}

/** Quanto a proposta (princípio ou pergunta) se parece com um item, de 0 a 1. */
const parecenca = (p: Proposta, item: ItemCatalogo) => Math.max(jaccard(radicais(p.principio), radicais(item.texto)), p.pergunta ? jaccard(radicais(p.pergunta.texto), radicais(item.texto)) : 0);

/** "Já existe", com o que o Bruno decidiu quando a regra igual é uma que ele já viu. */
function fraseDaDuplicata(item: ItemCatalogo, regra: RegraMotor | undefined, motivoDoModelo = ""): string {
  const quem = `"${curto(item.texto)}"`;
  const extra = motivoDoModelo.trim() ? ` ${motivoDoModelo.trim()}` : "";
  if (regra?.estado === "recusada") return `Você já recusou uma regra igual: ${quem}.${regra.comentario_bruno ? ` Você escreveu: "${curto(regra.comentario_bruno, 200)}".` : ""}`;
  if (regra?.estado === "reprovada_na_prova") return `Uma regra igual já foi proposta e reprovou na prova curta: ${quem}.`;
  if (regra) return `Já existe uma regra igual (${regra.estado.replace(/_/g, " ")}): ${quem}.${extra}`;
  return `Já existe no motor uma regra que diz o mesmo (${item.id}): ${quem}.${extra}`;
}

// ---------- 3. A pergunta no gabarito ----------

const SISTEMA_PERGUNTA = `${RUBRICA.split("## Perguntas")[0].trimEnd()}

## Esta tarefa
Você vai responder UMA pergunta de sim, nao ou nao_sei sobre cada post de uma lista. Cada post é independente: julgue um por vez, sem comparar com os outros. Leia só o texto (as lâminas ou falas e a legenda); a arte não está aqui, então não julgue a arte. Use nao_sei só quando o texto não deixa saber. Na dúvida entre sim e não, pense no que o Bruno diria rolando o feed: "mais ou menos" é nao.`;

const SCHEMA_LOTE = {
  type: "object",
  properties: { respostas: { type: "array", items: { type: "object", properties: { k: { type: "integer" }, r: { type: "string", enum: ["sim", "nao", "nao_sei"] }, motivo: { type: "string" } }, required: ["k", "r", "motivo"], additionalProperties: false } } },
  required: ["respostas"],
  additionalProperties: false,
};

type Resp = "sim" | "nao" | "nao_sei";

/** Os posts do lote: o bloco que não muda entre propostas (vai em cache, antes da pergunta). */
function postsDoLote(lote: readonly NotaDoGabarito[]): string {
  return ["## Os posts", ...lote.flatMap((n, i) => [`### Post ${i + 1} (${n.formato})`, n.texto.trim(), ""])].join("\n").trimEnd();
}

function perguntaDoLote(pergunta: NonNullable<Proposta["pergunta"]>, n: number): string {
  return [
    "## A pergunta",
    pergunta.texto,
    ...(pergunta.ruim_se_sim ? ["(Nesta pergunta o sim é o defeito: responda sim quando o defeito aparece no post.)"] : []),
    "",
    `Responda a pergunta para cada um dos ${n} posts acima, um por vez.`,
    'Responda com o JSON: {"respostas": [{"k": 1, "r": "sim" | "nao" | "nao_sei", "motivo": "até 15 palavras se a resposta for ruim; vazio se for boa"}, ...]}, uma para cada post.',
  ].join("\n");
}

/** Número fixo por texto: embaralha sem sorteio, para o mesmo gabarito render sempre a mesma amostra. */
function mistura(t: string): number {
  let h = 2166136261;
  for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Normaliza o formato da nota para o do alcance da regra (a nota diz "imagem"; lib/types, "imagem-unica"). */
const formatoDaNota = (f: string) => (f === "imagem" ? "imagem-unica" : f);

const suficiente = (xs: readonly NotaDoGabarito[]) =>
  xs.length >= LIMITES.TESTE_MINIMO && xs.filter((n) => n.balde === "postaria").length >= LIMITES.TESTE_POR_BALDE_MINIMO && xs.filter((n) => n.balde === "jogaria").length >= LIMITES.TESTE_POR_BALDE_MINIMO;

/** Alterna postaria e jogaria até `max`, na ordem misturada: o corte mantém o equilíbrio. */
function equilibrar(xs: readonly NotaDoGabarito[], max: number): NotaDoGabarito[] {
  const por = (b: NotaDoGabarito["balde"]) => xs.filter((n) => n.balde === b).sort((a, b2) => mistura(a.id) - mistura(b2.id));
  const [p, j] = [por("postaria"), por("jogaria")];
  const saida: NotaDoGabarito[] = [];
  for (let i = 0; saida.length < max && (i < p.length || i < j.length); i++) {
    if (i < p.length && saida.length < max) saida.push(p[i]);
    if (i < j.length && saida.length < max) saida.push(j[i]);
  }
  return saida;
}

/**
 * Os posts da medida. Teste: só ouro (balde que ele marcou ou aprovou), da parte de teste, postaria e jogaria; de
 * preferência as peças do motor (no radar o balde mede se serve de referência, não só o texto); no formato do alcance
 * quando sobram posts dele. Aprovados: o ouro postaria de qualquer parte, para ver o que a pergunta reprovaria.
 */
function escolherAmostra(gabarito: readonly NotaDoGabarito[], proposta: Proposta, excluir: ReadonlySet<string>, extra: Record<string, unknown>): { teste: NotaDoGabarito[]; aprovados: NotaDoGabarito[] } {
  const ouro = gabarito.filter((n) => n.ouro && !excluir.has(n.post_id) && (n.balde === "postaria" || n.balde === "jogaria"));
  const formatos = proposta.alcance.formatos;
  const doFormato = (xs: NotaDoGabarito[]) => (formatos.length ? xs.filter((n) => formatos.includes(formatoDaNota(n.formato))) : xs);
  let teste = ouro.filter((n) => n.parte === "teste");
  if (formatos.length) {
    const f = doFormato(teste);
    if (suficiente(f)) teste = f;
    else extra.alcance_ignorado_no_teste = true;
  }
  const motor = teste.filter((n) => n.origem_post === "motor");
  const base = suficiente(motor) ? motor : teste;
  extra.origem_do_teste = base === motor ? "motor" : "todas";
  const equilibrado = base.filter((n) => n.teste_equilibrado);
  const escolhido = suficiente(equilibrado) ? equilibrado : base;
  const noTeste = suficiente(escolhido) ? equilibrar(escolhido, LIMITES.TESTE_MAXIMO) : [];
  const vistos = new Set(noTeste.map((n) => n.id));
  const aprovados = doFormato(ouro.filter((n) => n.balde === "postaria")).length >= LIMITES.APROVADOS_MINIMO ? doFormato(ouro.filter((n) => n.balde === "postaria")) : ouro.filter((n) => n.balde === "postaria");
  const restantes = aprovados.filter((n) => !vistos.has(n.id)).sort((a, b) => mistura(a.id) - mistura(b.id));
  const nosAprovados = [...aprovados.filter((n) => vistos.has(n.id)), ...restantes].slice(0, LIMITES.APROVADOS_MAXIMO);
  return { teste: noTeste, aprovados: nosAprovados };
}

const pct = (x: number, de: number) => Math.round((x / de) * 100);

// ---------- A validação ----------

export async function validarProposta(proposta: Proposta, ctx: ContextoValidacao): Promise<Validacao> {
  let custo = 0;
  const teto = ctx.teto_usd ?? TETO_PADRAO_USD;
  const extra: Record<string, unknown> = {};
  let duplicata_de: string | null = null;
  const conflitos: Validacao["conflitos"] = [];
  const motivos: string[] = [];
  const naoMedido: string[] = [];
  let pergunta_no_gabarito: Validacao["pergunta_no_gabarito"] = null;
  let quebra_aprovados: string[] = [];
  let falso_positivo_acervo: Validacao["falso_positivo_acervo"] = null;

  const finalizar = (parecer: Validacao["parecer"]): Validacao => {
    const motivo = motivos.join(" ").replace(/\s+/g, " ").trim();
    const cortado = motivo.length > MAX_MOTIVO ? `${motivo.slice(0, MAX_MOTIVO - 1).trimEnd()}…` : motivo;
    if (naoMedido.length) extra.nao_medido = naoMedido;
    return validacaoSchema.parse({
      duplicata_de,
      conflitos,
      pergunta_no_gabarito,
      quebra_aprovados,
      falso_positivo_acervo,
      parecer,
      motivo: cortado,
      custo_usd: +custo.toFixed(5),
      extra,
    });
  };

  const chamar = async (rotulo: string, reserva: number, p: { sistema: string; fixo?: string; usuario: string; schema: object; maxTokens?: number }): Promise<unknown> => {
    ctx.conferirTeto?.(reserva);
    const llm = ctx.llm ?? (await modeloPadrao());
    const r = await llm({ ...p, rotulo });
    custo += r.dolares;
    ctx.aoGastar?.(rotulo, r.dolares);
    return r.json;
  };

  try {
    // 1. O critério da pergunta é um dos sete da régua (sem isso o avaliador não sabe onde pôr o ponto).
    if (proposta.pergunta && !criterioDaRegra(proposta.pergunta.criterio)) {
      motivos.push(`O critério "${proposta.pergunta.criterio}" da pergunta não existe na régua do avaliador; use um destes: ${CRITERIOS_NA_TELA}.`);
      return finalizar("segurar");
    }

    // 2. Duplicata e conflito.
    const itens = itensDoMotor(ctx);
    const porId = new Map(itens.map((i) => [i.id, i]));
    const regraPorId = new Map((ctx.regras ?? []).map((r) => [r.id, r]));
    const lexical = itens.map((item) => ({ item, nota: parecenca(proposta, item) })).sort((a, b) => b.nota - a.nota)[0];
    if (lexical && lexical.nota >= LIMITES.DUPLICATA_LEXICAL) {
      duplicata_de = lexical.item.id;
      motivos.push(fraseDaDuplicata(lexical.item, regraPorId.get(lexical.item.id)));
      return finalizar("segurar");
    }
    const jaCobertas = proposta.ja_coberto_por.map((id) => porId.get(id)).filter((i): i is ItemCatalogo => !!i);
    const candidatos = [...new Map([...jaCobertas, ...maisParecidos(`${proposta.principio} ${proposta.pergunta?.texto ?? ""}`, itens, LIMITES.CANDIDATOS).map((x) => x.item)].map((i) => [i.id, i])).values()].slice(0, LIMITES.CANDIDATOS + jaCobertas.length);
    extra.candidatos = candidatos.map((c) => c.id);
    if (candidatos.length) {
      const bruto = (await chamar("validar-duplicata", RESERVA_DUPLICATA, { sistema: SISTEMA_DUPLICATA, usuario: pedidoDuplicata(proposta, candidatos), schema: SCHEMA_DUPLICATA, maxTokens: 1500 })) as { duplicata_de?: unknown; motivo_duplicata?: unknown; conflitos?: { regra?: unknown; porque?: unknown }[] } | null;
      const valido = new Set(candidatos.map((c) => c.id));
      const dup = typeof bruto?.duplicata_de === "string" && valido.has(bruto.duplicata_de) ? bruto.duplicata_de : null;
      for (const c of Array.isArray(bruto?.conflitos) ? bruto.conflitos : []) {
        if (typeof c?.regra === "string" && valido.has(c.regra) && typeof c.porque === "string" && c.porque.trim()) conflitos.push({ regra: c.regra, porque: c.porque.trim() });
      }
      if (dup) {
        duplicata_de = dup;
        motivos.push(fraseDaDuplicata(porId.get(dup)!, regraPorId.get(dup), typeof bruto?.motivo_duplicata === "string" ? bruto.motivo_duplicata : ""));
      }
      for (const c of conflitos) motivos.push(`Contradiz uma regra que o motor já tem (${c.regra}): "${curto(porId.get(c.regra)?.texto ?? "")}". ${c.porque}`);
      if (dup || conflitos.length) return finalizar("segurar");
      motivos.push(`Comparei com as ${candidatos.length} regras mais parecidas do motor: nenhuma diz o mesmo nem contradiz.`);
    } else {
      motivos.push("Nenhuma regra parecida no motor.");
    }

    // 3. A pergunta no gabarito das notas e os posts aprovados que ela reprovaria.
    const problemas: string[] = [];
    const boas: string[] = [];
    if (proposta.pergunta) {
      const gabarito = ctx.gabarito === undefined ? carregarGabarito(ctx.gabarito_arquivo) : ctx.gabarito;
      if (!gabarito || !gabarito.length) {
        naoMedido.push("pergunta no gabarito");
        problemas.push("Não deu para medir a pergunta: o gabarito das notas não foi encontrado.");
      } else {
        const { teste, aprovados } = escolherAmostra(gabarito, proposta, new Set(ctx.excluir_post_ids ?? []), extra);
        if (!teste.length) {
          naoMedido.push("pergunta no gabarito");
          problemas.push("Não deu para medir a pergunta: há poucos posts de teste do seu gosto (postaria e jogaria) para testar.");
        } else {
          const ordem = [...teste, ...aprovados.filter((n) => !teste.some((t) => t.id === n.id))];
          const respostas = new Map<string, { r: Resp; motivo: string }>();
          let reduzida = false;
          let reserva = RESERVA_LOTE;
          for (let i = 0; i < ordem.length; i += LIMITES.POSTS_POR_CHAMADA) {
            if (custo + reserva > teto) {
              reduzida = true;
              break;
            }
            const lote = ordem.slice(i, i + LIMITES.POSTS_POR_CHAMADA);
            const antes = custo;
            const bruto = (await chamar(`validar-pergunta-${i / LIMITES.POSTS_POR_CHAMADA + 1}`, reserva, { sistema: SISTEMA_PERGUNTA, fixo: postsDoLote(lote), usuario: perguntaDoLote(proposta.pergunta, lote.length), schema: SCHEMA_LOTE, maxTokens: 2000 })) as { respostas?: { k?: unknown; r?: unknown; motivo?: unknown }[] } | null;
            reserva = custo - antes;
            const dadas = new Map((Array.isArray(bruto?.respostas) ? bruto.respostas : []).map((x) => [Number(x.k), x]));
            lote.forEach((n, j) => {
              const x = dadas.get(j + 1);
              respostas.set(n.id, { r: x?.r === "sim" || x?.r === "nao" ? x.r : "nao_sei", motivo: typeof x?.motivo === "string" ? x.motivo.trim() : "" });
            });
          }
          const ruim = (id: string) => (respostas.get(id)?.r === (proposta.pergunta!.ruim_se_sim ? "sim" : "nao"));
          const respondida = (id: string) => respostas.get(id)?.r === "sim" || respostas.get(id)?.r === "nao";
          const feitos = (xs: readonly NotaDoGabarito[]) => xs.filter((n) => respondida(n.id));
          const pT = feitos(teste.filter((n) => n.balde === "postaria"));
          const jT = feitos(teste.filter((n) => n.balde === "jogaria"));
          const total = pT.length + jT.length;
          const acertos = jT.filter((n) => ruim(n.id)).length + pT.filter((n) => !ruim(n.id)).length;
          extra.modelo = MODELO_AVALIADOR;
          extra.teste = { postaria: { bom: pT.filter((n) => !ruim(n.id)).length, ruim: pT.filter((n) => ruim(n.id)).length }, jogaria: { bom: jT.filter((n) => !ruim(n.id)).length, ruim: jT.filter((n) => ruim(n.id)).length } };
          extra.respostas_ruins = ordem.filter((n) => ruim(n.id)).slice(0, 20).map((n) => ({ post_id: n.post_id, balde: n.balde, motivo: respostas.get(n.id)?.motivo ?? "" }));
          if (reduzida) {
            extra.amostra_reduzida = true;
            boas.push("Para ficar dentro do custo, testei só parte dos posts.");
          }
          if (total < LIMITES.TESTE_MINIMO) {
            naoMedido.push("pergunta no gabarito");
            problemas.push(`Não deu para medir a pergunta: só ${total} posts de teste foram respondidos (o modelo disse "não sei" ou o custo cortou a amostra).`);
          } else {
            pergunta_no_gabarito = { acertos, total };
            const tpr = jT.length ? jT.filter((n) => ruim(n.id)).length / jT.length : null;
            const tnr = pT.length ? pT.filter((n) => !ruim(n.id)).length / pT.length : null;
            const balanceada = tpr !== null && tnr !== null ? (tpr + tnr) / 2 : acertos / total;
            extra.acuracia_balanceada = +balanceada.toFixed(3);
            const lado = `acertou o seu lado em ${acertos} de ${total} posts de teste (${pct(acertos, total)}%)`;
            if (balanceada < LIMITES.ACURACIA_MINIMA) problemas.push(`A pergunta marca como ruim mais o que você aprova do que o que você joga fora (${lado.replace("acertou o seu lado em", "acertou só")}).`);
            else if (balanceada < LIMITES.ACURACIA_BOA) boas.push(`A pergunta ${lado}: separa pouco o que você postaria do que jogaria fora (perto de cara ou coroa).`);
            else boas.push(`A pergunta ${lado}.`);
          }
          // Os aprovados: o que a pergunta reprovaria entre os posts que ele marcou como postaria.
          const aprov = feitos(aprovados);
          extra.aprovados_testados = aprov.length;
          if (aprov.length) {
            quebra_aprovados = aprov.filter((n) => ruim(n.id)).map((n) => n.post_id);
            const carrosseis = aprov.filter((n) => n.formato === "carrossel");
            falso_positivo_acervo = { reprovados: carrosseis.filter((n) => ruim(n.id)).length, total: carrosseis.length };
            const frase = `reprovaria ${quebra_aprovados.length} dos ${aprov.length} posts que você aprovou`;
            if (aprov.length >= LIMITES.APROVADOS_MINIMO && quebra_aprovados.length / aprov.length > LIMITES.APROVADOS_REPROVADOS_MAXIMO) problemas.push(`A pergunta ${frase} (${pct(quebra_aprovados.length, aprov.length)}%): reprova a maioria do que você gosta.`);
            else boas.push(`Ela ${frase}.`);
          }
          if (extra.origem_do_teste === "todas" && teste.some((n) => n.origem_post === "instagram")) boas.push("O teste inclui posts reais do Instagram, em que a sua nota mede se serve de referência e não só o texto.");
        }
      }
    } else if (!proposta.portao_em_codigo) {
      boas.push("Só o princípio: não há pergunta nem portão para medir; a prova curta decide.");
    }
    if (proposta.portao_em_codigo) boas.push("O portão em código proposto só está descrito, então não foi medido; se você aprovar a regra, ele vira pedido à Forja numa rodada.");
    motivos.push(...problemas, ...boas);
    return finalizar(problemas.length ? "segurar" : "seguir");
  } catch (erro) {
    motivos.push(`Não deu para medir: ${erro instanceof Error ? erro.message : "erro desconhecido"}.`);
    return finalizar("segurar");
  }
}

/** O modelo de verdade: a chamada do avaliador (Sonnet 5.5, esforço do avaliador), sem as âncoras. */
async function modeloPadrao(): Promise<ChamarModelo> {
  const { chamarAvaliador } = await import("@/lib/qualidade/avaliador/chamada");
  return (p) => chamarAvaliador(p.sistema, p.fixo ? [{ type: "text", text: p.fixo }] : [], [{ type: "text", text: p.usuario }], p.schema, p.rotulo, p.maxTokens ?? 2000);
}
