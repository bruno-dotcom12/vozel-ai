// Rodada 15 (Forja, F2/F3 e item 6 do pedido): o acervo de escrita humana, a própria conta (F1b) e os concorrentes no
// Instagram (F1c) dentro do motor. O acervo vem de data/acervo/motor.json (scripts/r15-acervo-motor.ts, compacto, só o
// que serve de referência). A conta e os concorrentes vêm da tabela acervo_instagram (migração 202610040210, escrita e
// não aplicada) e, sem ela, dos arquivos do repo (data/acervo/contas e data/acervo/concorrentes, as contas de teste e
// os founders fictícios da amostra). Tudo aqui é leitura: a análise da conta é feita fora do caminho da pauta
// (scripts/r15-acervo.ts --conta e --concorrentes). Nunca lança: sem acervo, o motor segue como antes.
import type { FichaDeEscrita, Nivel, Objetivo, TextoDoCorpus, TipoConta } from "./contrato";
import { buscarReferencias, VIZINHOS, type Acervo, type PerfilDeEscrita, type PedidoReferencias } from "./referencias";
import { NICHOS } from "@/lib/types";

/** A ficha resumida de um texto do radar: a linguagem dele (o casamento acha o viral de linguagem igual por aqui). */
export interface LinguagemDoTexto {
  tipo_de_conta: TipoConta;
  objetivo: Objetivo;
  emocao: string;
  registro: Nivel;
  serve: boolean;
}

/**
 * Rodada 16, texto claro: um texto de gente do acervo do Ocre (data/referencias-bruno/r16/textos-humanos.json: relatos
 * do Reddit, reclamações, newsletters, fios do X e os posts do radar que o Bruno aprovou), com o assunto e o tipo.
 */
export interface TextoHumanoDoMotor {
  id: string;
  plataforma: string;
  assunto: string;
  /** "historia", "dor", "historia_e_dor" ou "outro". */
  tipo: string;
  texto: string;
}

/** O arquivo data/acervo/motor.json. */
export interface AcervoDoMotor extends Acervo {
  gerado_em: string;
  textos: TextoDoCorpus[];
  fichas: FichaDeEscrita[];
  perfis: PerfilDeEscrita[];
  linguagem: Record<string, LinguagemDoTexto>;
  /** Rodada 16, texto claro: os textos de gente (como gente conta), buscados por assunto e por tipo. */
  humanos?: TextoHumanoDoMotor[];
}

let carregado: Promise<AcervoDoMotor | null> | null = null;

/** O acervo do motor (uma leitura por processo). null sem o arquivo. */
export function carregarAcervo(): Promise<AcervoDoMotor | null> {
  carregado ??= import("../../../data/acervo/motor.json")
    .then((m) => (m.default ?? m) as unknown as AcervoDoMotor)
    .catch((e: unknown) => {
      console.error(`[acervo] motor.json indisponível: ${e instanceof Error ? e.name : "erro"}`);
      return null;
    });
  return carregado;
}

// ---------- Que tipo de conta é a empresa e o que o post quer ----------

const GRUPO = new Map(NICHOS.map((n) => [n.id as string, n.grupo as string]));
const PLATAFORMA = new Set(["saas-b2b", "fintech", "ia-dev", "edtech", "healthtech", "ti-servicos", "marketing-agencias"]);
const PRODUTO = new Set(["ecommerce-dtc", "alimentacao", "moda", "beleza", "artesanato", "farmacia", "agro"]);

/**
 * O tipo de conta da empresa (o acervo ensina a escrever com quem é do mesmo tipo: marca de erva aprende com marca de
 * consumo, não com plataforma de e-commerce). No trilho do founder, quem escreve é a pessoa.
 */
export function tipoDeContaDaEmpresa(nicho: string, trilho: "founder" | "empresa"): TipoConta {
  if (trilho === "founder") return "founder_pessoal";
  if (PLATAFORMA.has(nicho)) return "plataforma_saas";
  if (PRODUTO.has(nicho)) return "marca_produto";
  const g = GRUPO.get(nicho);
  if (g === "profissionais-liberais" || g === "saude-bem-estar") return "criador_especialista";
  if (g === "varejo-consumo") return "marca_produto";
  if (g === "industria-b2b") return "plataforma_saas";
  return "servico_local";
}

/** Os tipos de conta que escrevem na mesma linguagem da empresa: o dela e os vizinhos (referencias.ts). */
export function tiposDaMesmaLinguagem(nicho: string, trilho: "founder" | "empresa"): TipoConta[] {
  const t = tipoDeContaDaEmpresa(nicho, trilho);
  return [t, ...(VIZINHOS[t] ?? [])];
}

/** O objetivo do acervo mais perto dos objetivos que o founder marcou. */
export function objetivoDoAcervo(objetivos: string[]): Objetivo {
  if (objetivos.includes("lancar_produto")) return "desejo_produto";
  if (objetivos.includes("gerar_clientes")) return "desejo_produto";
  if (objetivos.includes("comunidade")) return "comunidade";
  if (objetivos.includes("autoridade_founder")) return "educar";
  return "historia";
}

// ---------- Rodada 16, texto claro: como gente conta ----------

/**
 * O assunto do acervo humano mais perto de cada nicho, em ordem (tabela de busca, como os vizinhos do radar; nunca vai
 * ao prompt). Nicho fora da tabela: negócio próprio e trabalho.
 */
const ASSUNTOS_DO_NICHO: Readonly<Record<string, readonly string[]>> = {
  "saas-b2b": ["contabilidade", "negocio_proprio", "financas"],
  fintech: ["financas", "negocio_proprio"],
  contabilidade: ["contabilidade", "negocio_proprio", "financas"],
  "financas-pessoais": ["financas"],
  seguros: ["financas", "consumo"],
  advocacia: ["direito"],
  imobiliario: ["imovel"],
  arquitetura: ["imovel"],
  pets: ["pets"],
  fitness: ["academia", "saude"],
  healthtech: ["saude"],
  medicina: ["saude"],
  odontologia: ["saude"],
  fisioterapia: ["saude"],
  psicologia: ["saude", "familia"],
  nutricao: ["saude", "comida"],
  farmacia: ["saude", "consumo"],
  estetica: ["saude", "consumo"],
  alimentacao: ["comida", "consumo", "negocio_proprio"],
  "ecommerce-dtc": ["consumo", "negocio_proprio"],
  moda: ["consumo"],
  beleza: ["consumo"],
  artesanato: ["negocio_proprio", "consumo"],
  edtech: ["educacao", "trabalho"],
  escolas: ["educacao", "familia"],
  autoescola: ["educacao"],
  "maternidade-infantil": ["familia"],
  "rh-carreira": ["trabalho"],
  "ia-dev": ["tecnologia", "trabalho"],
  "ti-servicos": ["tecnologia", "negocio_proprio"],
};
const ASSUNTOS_DE_RESERVA = ["negocio_proprio", "trabalho"];
const TRECHO_HUMANO = 420;

/** O começo do texto (onde gente abre a história), cortado no fim de uma frase. */
function trechoHumano(t: string): string {
  const limpo = t.replace(/\s*\n+\s*/g, " / ").trim();
  if (limpo.length <= TRECHO_HUMANO) return limpo;
  const corte = limpo.slice(0, TRECHO_HUMANO);
  const fim = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "));
  return fim > TRECHO_HUMANO / 2 ? corte.slice(0, fim + 1) : `${corte.trimEnd()}…`;
}

/**
 * Rodada 16, texto claro (decisão do Bruno: "treine o nosso modelo com texto humanizado"): textos de gente do assunto
 * do nicho, um que conta uma história e um que diz uma dor (e um terceiro, quando houver), como referência de COMO gente
 * conta: a abertura com sujeito e verbo, o "mas" da virada, o termo explicado, a dor dita. Nunca frase para copiar.
 */
export function comoGenteConta(humanos: readonly TextoHumanoDoMotor[] | null | undefined, p: { nicho: string; max?: number; teto?: number }): { bloco: string; ids: string[] } | null {
  if (!humanos?.length) return null;
  const max = p.max ?? 3;
  const teto = p.teto ?? 1800;
  const assuntos = [...(ASSUNTOS_DO_NICHO[p.nicho] ?? []), ...ASSUNTOS_DE_RESERVA];
  const doAssunto = assuntos.map((a) => humanos.filter((h) => h.assunto === a && h.tipo !== "outro"));
  const primeiro = (ok: (h: TextoHumanoDoMotor) => boolean, fora: Set<string>) => doAssunto.flat().find((h) => ok(h) && !fora.has(h.id));
  const escolhidos: TextoHumanoDoMotor[] = [];
  const vistos = new Set<string>();
  for (const ok of [(h: TextoHumanoDoMotor) => h.tipo === "historia" || h.tipo === "historia_e_dor", (h: TextoHumanoDoMotor) => h.tipo === "dor" || h.tipo === "historia_e_dor", () => true]) {
    if (escolhidos.length >= max) break;
    const h = primeiro(ok, vistos);
    if (h) {
      escolhidos.push(h);
      vistos.add(h.id);
    }
  }
  if (!escolhidos.length) return null;
  const cabeca = "Como gente conta (textos reais de pessoas, só para aprender o jeito: a abertura com quem fez e o que fez, o \"mas\" da virada, o termo explicado, a dor dita com as palavras de quem sente; nunca copie frase, caso nem assunto):";
  const linhas: string[] = [cabeca];
  const ids: string[] = [];
  for (const h of escolhidos) {
    const linha = `- [${h.tipo === "dor" ? "dor" : h.tipo === "historia" ? "história" : "história e dor"}] ${trechoHumano(h.texto)}`;
    if ([...linhas, linha].join("\n").length > teto) break;
    linhas.push(linha);
    ids.push(h.id);
  }
  return ids.length ? { bloco: linhas.join("\n"), ids } : null;
}

export interface EscritaHumana {
  /** 3 a 5 textos humanos que funcionaram, com o porquê (referencias.ts). */
  referencias: string;
  /** O perfil de escrita do nicho, do tipo de conta ou do objetivo. */
  perfil: string;
  ids: string[];
}

/**
 * As referências de escrita do lote: uma busca pelo tipo de conta e o objetivo principal, e uma de história (o que
 * puxa leitura), sem repetir texto nem conta. Bloco de até ~3.000 caracteres.
 */
export function escritaHumanaDoLote(acervo: (Acervo & { humanos?: TextoHumanoDoMotor[] }) | null, p: { nicho: string; objetivos: string[]; trilho: "founder" | "empresa"; formato?: PedidoReferencias["formato"] }): EscritaHumana | null {
  if (!acervo?.textos.length) return null;
  // Rodada 16, texto claro: os textos de gente entram ao lado das referências do radar.
  const gente = comoGenteConta(acervo.humanos, { nicho: p.nicho });
  const base = { nicho: p.nicho, tipo_de_conta: tipoDeContaDaEmpresa(p.nicho, p.trilho), formato: p.formato ?? "carrossel" } as const;
  const a = buscarReferencias(acervo, { ...base, objetivo: objetivoDoAcervo(p.objetivos) }, { max: 4, teto: 2000 });
  const vistos = new Set(a.referencias.map((r) => r.usuario));
  const b = buscarReferencias({ ...acervo, fichas: acervo.fichas.filter((f) => !a.referencias.some((r) => r.id === f.id)) }, { ...base, objetivo: "historia" }, { max: 3, teto: 1200 });
  const extra = b.referencias.filter((r) => !vistos.has(r.usuario));
  const blocoB = extra.length ? b.bloco.split(/\n\n/).filter((parte) => extra.some((r) => parte.includes(`@${r.usuario} `))).join("\n\n") : "";
  const referencias = [a.bloco, blocoB, gente?.bloco ?? ""].filter(Boolean).join("\n\n");
  if (!referencias) return null;
  return { referencias, perfil: (a.perfil ?? b.perfil)?.resumo ?? "", ids: [...[...a.referencias, ...extra].map((r) => r.id), ...(gente?.ids ?? [])] };
}

// ---------- A própria conta e os concorrentes (F1b e F1c) ----------

/** Um post da conta acima ou abaixo da média DELA (o múltiplo é do código). */
export interface PostAnalisado {
  url?: string;
  multiplo: number | null;
  formato: string;
  assunto: string;
  gancho: string;
  por_que: string;
}

/** O que o motor usa da análise de uma conta (perfil-da-conta.ts). */
export interface ContaAnalisada {
  usuario: string;
  nome?: string;
  seguidores?: number | null;
  voz: string | Record<string, unknown>;
  acima_da_media: PostAnalisado[];
  abaixo_da_media?: PostAnalisado[];
  assuntos_cobertos?: string[];
  para_a_escrita?: string;
  /** Volta final: a abertura (ou a legenda) dos posts lidos da conta, para o portão contra cópia. */
  textos?: string[];
}

/** Os concorrentes de uma conta no Instagram, com o resumo do que funciona neles. */
export interface ConcorrentesAnalisados {
  funciona?: string;
  nao_funciona?: string;
  lacuna?: string;
  resumo?: string;
  concorrentes: ContaAnalisada[];
}

export interface AcervoDaConta {
  conta?: ContaAnalisada | null;
  founder?: ContaAnalisada | null;
  concorrentes?: ConcorrentesAnalisados | null;
  /** A chave com que o acervo foi lido (o @ da empresa ou a chave da amostra): o plano de chamadas a usa no pré-computado. */
  chave?: string | null;
}

const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const texto = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) ? v.map(texto).filter(Boolean).join("; ") : v && typeof v === "object" ? Object.entries(v).filter(([, x]) => typeof x === "string" || Array.isArray(x)).map(([k, x]) => `${k.replace(/_/g, " ")}: ${texto(x)}`).join("\n") : "");
const vezes = (m: number | null) => (m === null ? "?" : String(Math.round(m * 10) / 10).replace(".", ","));

/** A conta (empresa ou founder) para o prompt: a voz, o que já funcionou e o que não, e o que já foi dito. */
export function blocoDaConta(c: ContaAnalisada | null | undefined, papel: string, teto = 1800): string {
  if (!c) return "";
  const linhas = [
    `@${c.usuario} (${papel}${c.seguidores ? `, ${c.seguidores} seguidores` : ""})`,
    `Voz: ${corte(texto(c.voz).replace(/\s*\n\s*/g, "; "), 700)}`,
    ...(c.acima_da_media.length ? [`Acima da média da própria conta: ${c.acima_da_media.slice(0, 4).map((p) => `[${vezes(p.multiplo)}x, ${p.formato}] ${corte(p.assunto, 90)}; gancho "${corte(p.gancho, 120)}"; ${corte(p.por_que, 120)}`).join(" | ")}`] : ["Acima da média da própria conta: nenhum post com número bastante (indício fraco)."]),
    ...(c.abaixo_da_media?.length ? [`Abaixo da média: ${c.abaixo_da_media.slice(0, 3).map((p) => `${corte(p.assunto, 80)} (${corte(p.por_que, 90)})`).join(" | ")}`] : []),
    ...(c.assuntos_cobertos?.length ? [`Já falou de: ${c.assuntos_cobertos.slice(0, 8).join("; ")}`] : []),
    ...(c.para_a_escrita ? [`Para a escrita: ${corte(texto(c.para_a_escrita).replace(/\s*\n\s*/g, "; "), 400)}`] : []),
  ];
  return corte(linhas.join("\n"), teto);
}

/** Um post de concorrente que pode servir de forma (o estrategista escolhe pelo id "conc:<usuario>:<n>"). */
export interface PostDeConcorrente extends PostAnalisado {
  id: string;
  usuario: string;
}

/** Os posts dos concorrentes acima da média DA CONTA DELES, o mais forte primeiro (indício: 6 posts por conta). */
export function postsDosConcorrentes(c: ConcorrentesAnalisados | null | undefined, max = 6): PostDeConcorrente[] {
  if (!Array.isArray(c?.concorrentes)) return [];
  return c.concorrentes
    .flatMap((k) => (k.acima_da_media ?? []).map((p, i) => ({ ...p, id: `conc:${k.usuario}:${i + 1}`, usuario: k.usuario })))
    .filter((p) => (p.multiplo ?? 0) >= 1.2)
    .sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0))
    .slice(0, max);
}

/**
 * Volta final (decisão do Bruno: o post de concorrente é forma, nunca cópia): todo texto conhecido dos concorrentes (os
 * ganchos dos posts medidos e a abertura dos posts lidos), para o portão contra cópia.
 */
export function textosDosConcorrentes(c: ConcorrentesAnalisados | null | undefined): string[] {
  if (!Array.isArray(c?.concorrentes)) return [];
  return c.concorrentes.flatMap((k) => [
    ...[...(k.acima_da_media ?? []), ...(k.abaixo_da_media ?? [])].map((p) => p.gancho),
    ...(k.textos ?? []),
  ]).filter((t): t is string => typeof t === "string" && t.trim().split(/\s+/).length >= 6);
}

/** Os concorrentes para o prompt: o que funciona, o que não, a lacuna, a voz de cada um e os posts acima da média. */
export function blocoDosConcorrentes(c: ConcorrentesAnalisados | null | undefined, teto = 2600): string {
  if (!Array.isArray(c?.concorrentes) || !c.concorrentes.length) return "";
  const posts = postsDosConcorrentes(c, 8);
  const linhas = [
    ...(c.funciona ? [`O que funciona neles: ${corte(texto(c.funciona), 400)}`] : []),
    ...(c.nao_funciona ? [`O que não funciona: ${corte(texto(c.nao_funciona), 300)}`] : []),
    ...(c.lacuna ? [`A lacuna que ninguém ocupa: ${corte(c.lacuna, 300)}`] : []),
    ...c.concorrentes.map((k) => `@${k.usuario}${k.seguidores ? ` (${k.seguidores} seguidores)` : ""}: ${corte(texto(k.voz).replace(/\s*\n\s*/g, "; "), 300)}`),
    ...(posts.length
      ? ["Posts acima da média da conta deles (id para escolher como forma):", ...posts.map((p) => `- ${p.id} [${vezes(p.multiplo)}x a média da conta, ${p.formato}] ${corte(p.assunto, 100)}; gancho "${corte(p.gancho, 140)}"; por que: ${corte(p.por_que, 140)}`)]
      : []),
  ];
  return corte(linhas.join("\n"), teto);
}

/** Lê a análise salva de uma conta (do arquivo do repo); null sem arquivo. */
function contaDoArquivo(dados: unknown): ContaAnalisada | null {
  const d = dados as Partial<ContaAnalisada> | null;
  if (!d?.usuario || !Array.isArray(d.acima_da_media)) return null;
  const posts = (d as { posts?: { abertura?: string; legenda?: string }[] }).posts;
  const textos = Array.isArray(posts) ? posts.map((x) => x.legenda ?? x.abertura ?? "").filter((x) => typeof x === "string" && x.trim()) : d.textos;
  return { usuario: d.usuario, nome: d.nome, seguidores: d.seguidores ?? null, voz: d.voz ?? "", acima_da_media: d.acima_da_media, abaixo_da_media: d.abaixo_da_media ?? [], assuntos_cobertos: d.assuntos_cobertos ?? [], para_a_escrita: d.para_a_escrita, ...(textos?.length ? { textos } : {}) };
}

const limpo = (u: string | null | undefined) => (u ?? "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "").toLowerCase();

/**
 * O acervo da conta: a análise da conta da empresa, a do founder e os concorrentes. Primeiro a tabela acervo_instagram
 * (com Supabase), depois os arquivos do repo. `chave` é o nome da pasta dos concorrentes quando a conta não tem @ (os
 * founders fictícios da amostra). Nunca lança.
 */
export async function lerAcervoDaConta(op: { empresa?: string | null; founder?: string | null; chave?: string | null }): Promise<AcervoDaConta | null> {
  const empresa = limpo(op.empresa);
  const founder = limpo(op.founder);
  const chave = (op.chave ?? "").trim() || empresa;
  if (!empresa && !founder && !chave) return null;
  const doBanco = await acervoDoBanco([empresa, founder].filter(Boolean), chave).catch(() => null);
  if (doBanco) return { ...doBanco, chave: chave || null };
  if (typeof window !== "undefined") return null;
  try {
    const { existsSync, readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const raiz = path.join(process.cwd(), "data/acervo");
    const ler = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null);
    const conta = empresa ? contaDoArquivo(ler(path.join(raiz, "contas", `${empresa}.json`))) : null;
    const doFounder = founder ? contaDoArquivo(ler(path.join(raiz, "contas", `${founder}.json`))) : null;
    const resumo = chave ? (ler(path.join(raiz, "concorrentes", `${chave}.json`)) as (ConcorrentesAnalisados & { concorrentes: { usuario: string; arquivo?: string }[] }) | null) : null;
    const concorrentes = resumo
      ? {
          funciona: texto(resumo.funciona),
          nao_funciona: texto(resumo.nao_funciona),
          lacuna: resumo.lacuna,
          resumo: resumo.resumo,
          concorrentes: resumo.concorrentes
            .map((k) => contaDoArquivo(ler(path.join(raiz, "concorrentes", chave, `${k.usuario}.json`))) ?? contaDoArquivo(k))
            .filter((k): k is ContaAnalisada => !!k),
        }
      : null;
    if (!conta && !doFounder && !concorrentes?.concorrentes.length) return null;
    return { conta, founder: doFounder, concorrentes, chave: chave || null };
  } catch {
    return null;
  }
}

/** A tabela acervo_instagram (migração 202610040210). Sem Supabase, sem tabela ou sem linha: null. */
async function acervoDoBanco(usuarios: string[], chave: string): Promise<AcervoDaConta | null> {
  if (process.env.NODE_ENV === "test" || process.env.ACERVO_INSTAGRAM_BANCO !== "1") return null;
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const { createClient } = await import("@supabase/supabase-js");
  const s = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const { data, error } = await s.from("acervo_instagram").select("usuario,analise,concorrentes").in("usuario", [...new Set([...usuarios, chave])]);
  if (error || !data?.length) return null;
  const linha = (u: string) => data.find((d: { usuario: string }) => d.usuario === u) as { analise: unknown; concorrentes: unknown } | undefined;
  const [empresa, founder] = usuarios;
  // O jsonb do banco passa pela mesma leitura dos arquivos: concorrente sem a lista de posts sai, nunca quebra a pauta.
  const c = linha(chave)?.concorrentes as Partial<ConcorrentesAnalisados> | undefined;
  const lista = Array.isArray(c?.concorrentes) ? c.concorrentes.map(contaDoArquivo).filter((k): k is ContaAnalisada => !!k) : [];
  return {
    conta: empresa ? contaDoArquivo(linha(empresa)?.analise) : null,
    founder: founder ? contaDoArquivo(linha(founder)?.analise) : null,
    concorrentes: lista.length ? { funciona: texto(c?.funciona), nao_funciona: texto(c?.nao_funciona), lacuna: typeof c?.lacuna === "string" ? c.lacuna : undefined, resumo: typeof c?.resumo === "string" ? c.resumo : undefined, concorrentes: lista } : null,
  };
}
