// Rodada 15B (Ocre): três leituras da marca, puras, para o motor, o portão e o avaliador.
// 1. Regionalismo: a marca fala com sotaque da região ("teu", "bah", "tri", "uai", "oxe")? Só quando ela mesma marcou
//    (ficha da marca, campo fala_regional), quando o contexto confirmado descreve a voz assim ou quando a própria conta
//    escreve assim nas legendas. A fala do founder no áudio não conta: falar com sotaque não é escolher postar com ele.
//    Mesmo configurado, a chamada que fala com gente de fora da região pede voz neutra (regra no portão, portao.ts).
// 2. Objetivo da pessoa: vendas, autoridade ou viralização, pelo que ela escreveu e pelo que marcou; o padrão
//    "visualização > salvar e compartilhar > autoridade" só quando o contexto não diz.
// 3. Caso real: a marca tem história ou número real nas fontes? Reaproveita `dadosDaVaga` (arquetipos.ts), que libera
//    "historia" e "numero" na rotação.
import type { FichaMarca } from "@/lib/brand/ficha";
import { semAcento } from "@/lib/brand/nome";
import type { Material } from "@/lib/contexto/contrato";
import type { ConhecimentoFounder, Preferencias } from "./contrato";
import { dadosDaVaga, type DadosDaVaga } from "./arquetipos";

// ---------- 1. Regionalismo ----------

/** As marcas de fala regional, por jeito. "tu" e "teu" existem em várias regiões: jeito sem região. */
const MARCAS_REGIONAIS: { jeito: string; marcas: string[] }[] = [
  { jeito: "gaúcho", marcas: ["bah", "tri", "tchê", "tche", "guri", "guria", "gurizada", "piá", "barbaridade", "bergamota", "chimarrear"] },
  { jeito: "nordestino", marcas: ["oxe", "oxente", "vixe", "arretado", "arretada", "mainha", "painho", "aperreio", "aperreado", "xêro"] },
  { jeito: "mineiro", marcas: ["uai", "sô", "trem bão"] },
  { jeito: "com tu", marcas: ["tu", "teu", "tua", "teus", "tuas"] },
];

/** Palavras que descrevem um jeito regional de falar, num texto sobre a voz ("fala gaúcha", "sotaque nordestino"). */
const JEITOS_DESCRITOS: { jeito: string; re: RegExp }[] = [
  { jeito: "gaúcho", re: /\b(gauch\w*|sulista\w*)\b/ },
  { jeito: "nordestino", re: /\b(nordestin\w*|baian\w*|pernambucan\w*|cearense\w*|paraiban\w*|potiguar\w*)\b/ },
  { jeito: "mineiro", re: /\b(mineir\w*|mineires)\b/ },
  { jeito: "carioca", re: /\b(carioca\w*)\b/ },
];
// Decisão do Bruno (05/10): só a voz descrita com sotaque, gíria ou expressão regional liga; "somos do sul" ou "clientes
// do sul de Minas" não (o jeito pela própria conta precisa de MIN_LEGENDAS_REGIONAIS legendas).
const FALA = /\b(sotaque|regionalism\w*|regional|girias?|expressoes|linguajar|jeito de falar)\b/;
const NEGA = /\b(sem|evit\w*|nunca|nao usa\w*|nao use|nada de|neutr\w*)\b/;

/** O que o motor sabe sobre como a marca fala. */
export interface FontesDaVoz {
  /** O que o founder marcou na ficha da marca (Sobre você): usa ou não fala regional, e qual. Vence o resto. */
  marcado?: FichaMarca["fala_regional"] | null;
  /** Textos do contexto confirmado que descrevem a voz: o tom da ficha e os fatos de tom e regra dos materiais. */
  descricoes?: (string | null | undefined)[];
  /** Legendas publicadas pela própria conta (Instagram lido, acervo da conta): a voz real da marca. */
  legendas?: (string | null | undefined)[];
}

export type OrigemRegionalismo = "founder" | "contexto" | "conta";

export interface RegionalismoLido {
  /** "gaúcho", "nordestino", "mineiro", "com tu" ou o que o founder escreveu. */
  jeito: string;
  /** As marcas que a conta usa (vazio quando só o founder ou o contexto disseram). */
  marcas: string[];
  origem: OrigemRegionalismo;
}

/** Legendas com regionalismo para a conta contar como quem fala assim (uma só pode ser fala de alguém citado). */
export const MIN_LEGENDAS_REGIONAIS = 2;

const normal = (s: string) => semAcento(s).toLowerCase();
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const REGEX_MARCA = new Map(MARCAS_REGIONAIS.flatMap((g) => g.marcas.map((m) => [m, new RegExp(`(?<![\\p{L}])${escapar(m)}(?![\\p{L}])`, "iu")] as const)));

/** As marcas regionais de uma legenda, sem hashtag, @ e link (onde "tri" e "tu" aparecem por acaso). */
export function marcasRegionaisDoTexto(texto: string): string[] {
  const limpo = texto.replace(/(^|\s)[#@][\p{L}\p{N}_.]+/gu, " ").replace(/https?:\/\/\S+/g, " ");
  return [...REGEX_MARCA].filter(([, re]) => re.test(limpo)).map(([m]) => m);
}

/** O jeito descrito num texto sobre a voz ("sotaque gaúcho"), ou null; "sem regionalismo" e "voz neutra" não contam. */
function jeitoDescrito(texto: string): string | null {
  for (const frase of normal(texto).split(/[.!?;\n]+/)) {
    if (!FALA.test(frase) || NEGA.test(frase)) continue;
    const achado = JEITOS_DESCRITOS.find((j) => j.re.test(frase));
    if (achado) return achado.jeito;
    if (/\bregionalism|\bsotaque\b/.test(frase)) return "regional";
  }
  return null;
}

/**
 * Como a marca fala, ou null quando ela não fala com regionalismo. Ordem: o que o founder marcou; o contexto confirmado
 * que descreve a voz; as legendas da própria conta (o regionalismo em pelo menos MIN_LEGENDAS_REGIONAIS legendas).
 */
export function lerRegionalismo(f: FontesDaVoz): RegionalismoLido | null {
  if (f.marcado) return f.marcado.usa ? { jeito: f.marcado.jeito?.trim() || "regional", marcas: [], origem: "founder" } : null;
  const descrito = (f.descricoes ?? []).map((d) => (d ? jeitoDescrito(d) : null)).find(Boolean);
  const porLegenda = (f.legendas ?? []).map((l) => (l ? marcasRegionaisDoTexto(l) : [])).filter((m) => m.length);
  const marcas = [...new Set(porLegenda.flat())];
  if (descrito) return { jeito: descrito, marcas, origem: "contexto" };
  if (porLegenda.length < MIN_LEGENDAS_REGIONAIS) return null;
  // O jeito com mais marcas na conta; "com tu" só quando não há marca de região.
  const conta = (g: (typeof MARCAS_REGIONAIS)[number]) => g.marcas.filter((m) => marcas.includes(m)).length;
  const grupo = [...MARCAS_REGIONAIS].sort((a, b) => conta(b) - conta(a) || (a.jeito === "com tu" ? 1 : b.jeito === "com tu" ? -1 : 0))[0];
  return { jeito: grupo.jeito, marcas, origem: "conta" };
}

/**
 * O regionalismo da marca para o portão (`ContextoPortao.regionalismo`) e o avaliador (`EntradaAvaliacao.regionalismo`):
 * o jeito ("gaúcho", ...) ou null quando a marca não fala assim. Com ele, a regra do portão ainda pede voz neutra
 * quando a chamada fala com gente de fora da região.
 */
export function regionalismoDaMarca(f: FontesDaVoz): string | null {
  return lerRegionalismo(f)?.jeito ?? null;
}

/** A frase do CONTEXTO (escritor e estrategista): como falar, com a regra de quem é de fora. */
export function vozRegionalParaOMotor(r: RegionalismoLido | null): string {
  if (!r) return "neutra: a marca não fala com regionalismo; escreva no português que qualquer brasileiro lê (você, seu), sem teu, tu, bah, tri, uai, oxe";
  const de = r.origem === "founder" ? "o founder marcou" : r.origem === "contexto" ? "o contexto da marca diz" : `a própria conta escreve assim${r.marcas.length ? ` (${r.marcas.slice(0, 5).join(", ")})` : ""}`;
  return `${r.jeito} (${de}): pode usar esse jeito; quando a chamada fala com gente de fora da região, a voz fica neutra no post inteiro`;
}

/** As fontes da voz a partir da marca e das preferências (as mesmas para o CONTEXTO e o portão). */
export function fontesDaVoz(
  p: Pick<Preferencias, "contexto_empresa" | "perfil_alvo"> | null | undefined,
  contas: { empresa?: { posts: { legenda: string }[] } | null; founder?: { posts: { legenda: string }[] } | null; extras?: (string | null | undefined)[] },
): FontesDaVoz {
  const ent = p?.contexto_empresa?.entendimento;
  const fatos = (p?.contexto_empresa?.materiais ?? []).flatMap((m: Material) => m.fatos.filter((x) => x.campo === "tom" || x.campo === "regra").map((x) => x.texto));
  // A conta do founder só fala pela marca quando é ele quem assina os posts.
  const doFounder = p?.perfil_alvo && p.perfil_alvo !== "empresa" ? contas.founder?.posts ?? [] : [];
  return {
    marcado: ent?.ficha?.fala_regional ?? null,
    descricoes: [ent?.ficha?.tom, ...fatos],
    legendas: [...(contas.empresa?.posts ?? []), ...doFounder].map((x): string | null | undefined => x.legenda).concat(contas.extras ?? []),
  };
}

// ---------- 2. Objetivo da pessoa ----------

/** O que o post busca, nos termos do Bruno e do avaliador (`EntradaAvaliacao.objetivo`). */
export type FocoObjetivo = "vendas" | "autoridade" | "viralizacao";

/** O que cada objetivo do onboarding (OBJETIVOS, constantes.ts) busca. */
export const FOCO_DO_OBJETIVO: Record<string, FocoObjetivo> = {
  gerar_clientes: "vendas",
  lancar_produto: "vendas",
  autoridade_founder: "autoridade",
  contratar: "autoridade",
  atrair_investidor: "autoridade",
  comunidade: "viralizacao",
};

const FOCO_ESCRITO: { foco: FocoObjetivo; re: RegExp }[] = [
  { foco: "vendas", re: /\b(vend\w*|client\w*|compr\w*|fatur\w*|agend\w*|orcament\w*|pedidos?|leads?|convers\w*|matricul\w*|lanc\w*)\b/ },
  { foco: "viralizacao", re: /\b(viraliz\w*|viral|alcance|visualiza\w*|seguidor\w*|engaj\w*|ser vist\w*|aparecer|conhecid\w*|comunidade|crescer)\b/ },
  { foco: "autoridade", re: /\b(autoridade|referencia|especialista|credibilidade|confian\w*|reconhec\w*|respeit\w*|posicionamento)\b/ },
];

/** A ordem do que o post busca, por foco. A de viralização é o padrão do Bruno quando o contexto não diz. */
export const PRIORIDADES: Record<FocoObjetivo, string> = {
  viralizacao: "visualização primeiro, depois salvar e compartilhar, depois autoridade",
  vendas: "a pessoa certa pedir ou comprar (direct ou link, quando o plano de chamadas pede) primeiro, depois salvar e compartilhar, depois visualização; sem virar anúncio",
  autoridade: "mostrar o jeito de pensar de quem sabe primeiro, depois salvar e compartilhar, depois visualização",
};

export interface ObjetivoDaPessoa {
  foco: FocoObjetivo;
  /** "escrito": nas palavras do founder; "marcado": nos botões de objetivo; "padrao": o contexto não diz. */
  origem: "escrito" | "marcado" | "padrao";
  /** O outro foco que a pessoa marcou ou escreveu, quando há. */
  segundo?: FocoObjetivo;
  prioridade: string;
}

/** Os focos de um texto livre, na ordem em que aparecem; "não quero vender" não conta. */
function focosEscritos(texto: string): FocoObjetivo[] {
  const t = normal(texto);
  return FOCO_ESCRITO.flatMap(({ foco, re }) => {
    const g = new RegExp(re.source, "g");
    for (let m = g.exec(t); m; m = g.exec(t)) if (!/\b(nao|sem|nunca|nada de)\b[^.,;]{0,20}$/.test(t.slice(Math.max(0, m.index - 30), m.index))) return [{ foco, em: m.index }];
    return [];
  })
    .sort((a, b) => a.em - b.em)
    .map((x) => x.foco);
}

/**
 * O objetivo da pessoa pelo contexto: o que ela escreveu vence o que marcou (é mais específico); sem nenhum dos dois,
 * o padrão do Bruno (viralização: visualização > salvar e compartilhar > autoridade).
 */
export function objetivoDaPessoa(c: { objetivos?: readonly string[] | null; objetivo_livre?: string | null }): ObjetivoDaPessoa {
  const escritos = focosEscritos(c.objetivo_livre ?? "");
  const marcados = (c.objetivos ?? []).map((o) => FOCO_DO_OBJETIVO[o]).filter((f): f is FocoObjetivo => !!f);
  const todos = [...new Set([...escritos, ...marcados])];
  if (!todos.length) return { foco: "viralizacao", origem: "padrao", prioridade: PRIORIDADES.viralizacao };
  const foco = todos[0];
  return { foco, origem: escritos.length ? "escrito" : "marcado", ...(todos[1] ? { segundo: todos[1] } : {}), prioridade: PRIORIDADES[foco] };
}

/** A frase do CONTEXTO (escritor e estrategista). */
export function objetivoParaOMotor(o: ObjetivoDaPessoa): string {
  const nome: Record<FocoObjetivo, string> = { vendas: "vendas", autoridade: "autoridade", viralizacao: "viralização" };
  const de = o.origem === "escrito" ? "nas palavras do founder" : o.origem === "marcado" ? "marcado pelo founder" : "o contexto não diz; o padrão";
  return `${nome[o.foco]} (${de})${o.segundo ? `, depois ${nome[o.segundo]}` : ""}: ${o.prioridade}`;
}

// ---------- 3. Caso real nas fontes ----------

export interface CasoRealDaMarca extends DadosDaVaga {
  /** De onde veio cada coisa, para auditoria ("memoria:historia", "respostas:caso_com_numero", "site:provas"...). */
  de_onde: string[];
}

/** O que basta para uma resposta do founder contar como caso (uma frase solta não é história). */
const MIN_PALAVRAS_CASO = 8;
const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/**
 * A marca tem caso ou número real nas fontes? Pelos itens da memória, pelas respostas do founder (história e caso com
 * número), pelas provas do site e pelos fatos dos materiais. Usa `dadosDaVaga` (arquetipos.ts) para o que é caso e o
 * que é número real, sem regra nova. É da marca inteira: a vaga ainda precisa do item reservado a ela para a história.
 */
export function casoRealDaMarca(c: {
  memoria?: readonly { tipo?: string; texto: string }[] | null;
  conhecimento?: ConhecimentoFounder | null;
  provasDoSite?: readonly string[] | null;
  materiais?: readonly Pick<Material, "fatos">[] | null;
}): CasoRealDaMarca {
  const k = c.conhecimento ?? {};
  const fontes: { de: string; tipo?: string; texto: string }[] = [
    ...(c.memoria ?? []).map((m) => ({ de: `memoria:${m.tipo ?? "item"}`, tipo: m.tipo, texto: m.texto })),
    ...(k.historia && palavras(k.historia) >= MIN_PALAVRAS_CASO ? [{ de: "respostas:historia", tipo: "historia", texto: k.historia }] : []),
    ...(k.caso_com_numero && palavras(k.caso_com_numero) >= MIN_PALAVRAS_CASO ? [{ de: "respostas:caso_com_numero", tipo: "cliente", texto: k.caso_com_numero }] : []),
    ...(k.caso_com_numero && palavras(k.caso_com_numero) < MIN_PALAVRAS_CASO ? [{ de: "respostas:caso_com_numero", texto: k.caso_com_numero }] : []),
    ...(c.provasDoSite ?? []).map((t) => ({ de: "site:provas", texto: t })),
    ...(c.materiais ?? []).flatMap((m) => m.fatos.filter((f) => f.campo !== "proibicao").map((f) => ({ de: `materiais:${f.campo}`, texto: f.texto }))),
  ];
  const caso = fontes.filter((f) => dadosDaVaga([f], false).caso);
  const numero = fontes.filter((f) => dadosDaVaga([{ texto: f.texto }], false).numero);
  return {
    caso: caso.length > 0,
    numero: numero.length > 0,
    de_onde: [...new Set([...caso.map((f) => f.de), ...numero.map((f) => `${f.de}:numero`)])],
  };
}
