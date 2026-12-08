// Amostra da Rodada 14 (docs/rodada-14-motor-viral.md, R4): 10 peças com o motor que clona o viral (DNA visual por
// lâmina, casamento com apoios, humanização no Opus, checagem de marcas de IA) para os MESMOS founders fictícios e as
// mesmas vagas da r13 (decisão do Bruno: 10, não 20), lado a lado com a peça da r13 e o viral. Parte do r13-amostra.ts.
//
//   --gerar --liberado   IA: uma pauta por founder das 8 vagas (HUMANIZAR=opus). Teto do script: US$ 8 (--teto).
//   --escolher           sem IA: uma peça por vaga, o formato da vaga primeiro; grava os pares r13 x r14 do teste cego.
//   --imagens            IA: capa e lâminas internas pela frente de imagem da R14 (só nas escolhidas).
//   --render             sem IA: as artes em PNG pelo DNA (data/qualidade/r14/<pasta>/artes/).
//   --notas [--ativar]   sem IA: data/qualidade/r14/amostra-notas-r14.json no formato do /admin/notas (versão r14-<hash>).
// Custo no custos_ia como prova:r14-amostra.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ItemNota } from "@/lib/qualidade/notas";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise, Nicho, PostGerado } from "@/lib/types";
import { carregarEnv } from "./r13-auditoria-cadeia";
import { dinheiroSemRS, palavras, rotuloRepeteDestaque, salveEMande, terminaEmLista } from "./r13-medidas";

const RAIZ = process.cwd();
const FICTICIOS = path.join(RAIZ, "data/qualidade/founders-ficticios");
const KIT = path.join(RAIZ, "data/qualidade/r10/kit");
const NOME_PASTA = process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : "amostra";
const BASE_R13 = path.join(RAIZ, "data/qualidade/r14");
const PASTA = path.join(BASE_R13, NOME_PASTA);
const PAUTAS = path.join(PASTA, "pautas");
/** --artes <pasta>: onde o --render grava (a R15 re-desenha a amostra v1 em data/qualidade/r15/arte/artes). */
const ARTES = process.argv.includes("--artes") ? path.resolve(process.argv[process.argv.indexOf("--artes") + 1]) : path.join(PASTA, "artes");
const ESCOLHA = path.join(PASTA, "escolhidos.json");
const SIMULACAO = path.join(PASTA, "simulacao.json");
const NOTAS = path.join(BASE_R13, "amostra-notas-r14.json");
const NOTAS_ATIVAS = path.join(RAIZ, "data/qualidade/amostra-notas.json");
/** A volta da r10 que serve de base (a 3ª, a que foi para o /admin/notas). */
const PASTA_R10 = path.join(RAIZ, "data/qualidade/r10/amostra-v3");
const GASTO = path.join(BASE_R13, "gasto.json");
const TETO_USD = process.argv.includes("--teto") ? Number(process.argv[process.argv.indexOf("--teto") + 1]) : 8;
/**
 * Pauta (4 posts e 2 roteiros): US$ 0,31 na 3ª volta da r10; o bloco VIRAL DE ORIGEM alonga o pedido de cada peça e o
 * casamento empresa x viral soma ~US$ 0,02 (uma chamada de ~5 mil tokens de entrada e ~700 de saída no Sonnet 5.5).
 */
const PASSO_USD = { pauta: 0.6, capa: 0.05 };
const QUANTIDADE = 4;
const ALVO = 20;
const ROTEIROS_NA_ESCOLHA = 3;
/** Carrosséis na escolha: os 8 da mistura da r10. */
const CARROSSEIS_NA_ESCOLHA = 8;
const MAX_POR_FOUNDER = 2;

/** A mesma ordem da r10 (e do estoque antigo): os 13 primeiros têm kit. */
const NICHOS_R8 = [
  "saas-b2b", "fintech", "edtech", "ecommerce-dtc", "marketing-agencias", "servicos-locais", "advocacia", "contabilidade",
  "arquitetura", "consultoria", "odontologia", "estetica", "nutricao", "psicologia", "fitness", "alimentacao", "pets",
  "medicina", "imobiliario", "seguros", "agro", "turismo", "fisioterapia", "fotografia", "escolas",
] as const;
const COM_KIT = new Set<string>(NICHOS_R8.slice(0, 13));

const argv = process.argv;
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);
const hash = (s: string, n = 10) => createHash("sha1").update(s).digest("hex").slice(0, n);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
};
const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

// ---------- Gasto (por volta, com teto) ----------

function lerGasto(): Record<string, number> {
  return existsSync(GASTO) ? ler<Record<string, number>>(GASTO) : {};
}
function somarGasto(usd: number) {
  const g = lerGasto();
  g[NOME_PASTA] = Math.round(((g[NOME_PASTA] ?? 0) + usd) * 1e6) / 1e6;
  gravar(GASTO, g);
}
const gastoDaVolta = () => lerGasto()[NOME_PASTA] ?? 0;

// ---------- Founders, kit e entrada (as mesmas da r10) ----------

type FounderFicticio = import("./qualidade-notas-r8").FounderFicticio;

interface Kit {
  nicho: string;
  fotos: { arquivo: string; descricao: string; largura: number; altura: number }[];
  numero: { texto: string };
  caso: { nome: string; texto: string };
}

const founder = (nicho: string) => ler<FounderFicticio>(path.join(FICTICIOS, `${nicho}.json`));
const kitDe = (nicho: string): Kit | null => (COM_KIT.has(nicho) && existsSync(path.join(KIT, nicho, "kit.json")) ? ler<Kit>(path.join(KIT, nicho, "kit.json")) : null);

/** Os 12 founders da r10: 6 com kit e 6 sem, na ordem de NICHOS_R8. */
export function foundersDaAmostra(n: number): string[] {
  const comKit = NICHOS_R8.filter((x) => COM_KIT.has(x));
  const semKit = NICHOS_R8.filter((x) => !COM_KIT.has(x));
  const metade = Math.ceil(n / 2);
  return [...comKit.slice(0, metade), ...semKit.slice(0, n - metade)];
}

function uuidDe(s: string): string {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** As fotos do kit como a biblioteca guardaria depois da análise (os mesmos ids da r10). */
function midiasDoKit(kit: Kit | null) {
  if (!kit) return [];
  const agora = new Date().toISOString();
  return kit.fotos.map((f) => {
    const gente = /pessoa|equipe|mão|mãos|técnic|dentista|professor|alun|mulher|homem|advogad|contador/i.test(f.descricao);
    return {
      id: uuidDe(`r10-kit|${kit.nicho}|${f.arquivo}`), origem: "upload" as const, caminho: `kit/${kit.nicho}/${f.arquivo}`, url_origem: null,
      largura: f.largura, altura: f.altura, status: "analisada" as const, erro: null, marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: agora,
      analise: {
        pessoas: gente ? ("publico" as const) : ("nenhuma" as const), quantas_pessoas: gente ? 1 : 0, ambiente: "local de trabalho", marca_visivel: false,
        clima: "natural", descricao: f.descricao.slice(0, 300), rosto: null, foco: { x: 0.5, y: 0.5 }, cena: "negocio" as const,
        serve_para: ["capa", "bastidor", "produto"] as ("capa" | "bastidor" | "produto")[], qualidade: 4, texto_na_imagem: null, ideia_de_post: "",
      },
    };
  });
}

function memoriaDe(f: FounderFicticio, kit: Kit | null) {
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

function caber(t: string, max: number): string {
  if (t.length <= max) return t;
  let out = "";
  for (const fr of t.split(/(?<=[.!?])\s+/)) {
    if ((out ? `${out} ${fr}` : fr).length > max) break;
    out = out ? `${out} ${fr}` : fr;
  }
  return out || t.slice(0, max);
}

/** O founder como as telas do onboarding mandariam (a mesma montagem da r10). */
async function montarEntrada(f: FounderFicticio) {
  const { brandSemSite } = await import("@/lib/brand/sem-site");
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const base = brandSemSite({ nome: f.empresa.nome, descricao: f.empresa.descricao_site, publico: f.publico_alvo, paleta: f.empresa.paleta });
  const brand = { ...base, title: f.empresa.titulo_site, og: { ...base.og, title: f.empresa.titulo_site }, headings: { h1: [f.empresa.titulo_site], h2: f.empresa.secoes_site.slice(0, 8) }, paragrafos: f.empresa.paragrafos_site.slice(0, 12), avisos: [] };
  const tom = f.tom_de_voz;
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
    tom_de_voz: tom,
    conhecimento_founder: Object.fromEntries(Object.entries(f.conhecimento).map(([k, v]) => [k, caber(String(v ?? ""), 600)])),
    perfis: { founder: { nome: f.founder.nome, tom, pilares: f.pilares.slice(0, 8) }, empresa: { nome: f.empresa.nome, tom, pilares: f.pilares.slice(0, 8), marca: { cores: f.empresa.paleta.slice(0, 8), fontes: [] } } },
  });
  return { brand, pref };
}

/** As fotos do kit como o motor recebe no contexto (o mesmo da r10: sem gerada_ia, contam como foto real). */
async function contextoDasMidias(kit: Kit | null) {
  const { midiasParaContexto } = await import("@/lib/midias/escolha");
  const { pessoasDaMidia } = await import("@/lib/midias/contrato");
  const todas = midiasDoKit(kit);
  const contexto = midiasParaContexto(todas as never).map((m) => ({
    id: m.id, pessoas: pessoasDaMidia(m) ?? "desconhecido", ...(m.analise!.cena ? { cena: m.analise!.cena } : {}),
    descricao: m.analise!.descricao, ideia_de_post: m.analise!.ideia_de_post, serve_para: m.analise!.serve_para,
  }));
  return { todas, contexto };
}

// ---------- Preparar (sem IA): entradas e a pauta simulada em código ----------

export interface SlotSimulado {
  indice: number;
  formato: string;
  viral: { id: string; nicho: string; emprestado: boolean; formato: string; layout: string; mecanismo: string; numero: string | null } | null;
}

async function preparar(nichos: string[]) {
  const { estiloMemoriaSchema } = await import("@/lib/memoria/contrato");
  const { analiseMidiaSchema } = await import("@/lib/midias/contrato");
  const { montarContexto, redesDoMotor } = await import("@/lib/motor/contexto");
  const { pautaDoLote, pautaDosRoteiros } = await import("@/lib/motor/paralelo");
  const { quantosRoteiros } = await import("@/lib/motor/roteiros-locais");
  const { perfilDaMarca, viraisParaOLote, viralOrigemDe } = await import("@/lib/radar/origem");
  const { nichoDaPauta } = await import("@/lib/engine/nicho");
  console.log(`founders da amostra (${nichos.length}): ${nichos.map((n) => `${n}${COM_KIT.has(n) ? " (kit)" : ""}`).join(", ")}\n`);
  const founders: { nicho: string; kit: boolean; nicho_pauta: string; candidatos: Record<string, number>; posts: SlotSimulado[]; roteiros: SlotSimulado[]; problemas: string[] }[] = [];
  for (const n of nichos) {
    const f = founder(n);
    const kit = kitDe(n);
    const problemas: string[] = [];
    const m = memoriaDe(f, kit);
    if (!estiloMemoriaSchema.safeParse(m.estilo.founder).success) problemas.push("estilo fora do schema");
    for (const md of midiasDoKit(kit)) {
      if (!analiseMidiaSchema.safeParse(md.analise).success) problemas.push(`análise da foto ${md.caminho} fora do schema`);
      if (!existsSync(path.join(KIT, n, path.basename(md.caminho)))) problemas.push(`falta ${md.caminho}`);
    }
    if (COM_KIT.has(n) && !kit) problemas.push("sem kit.json");
    const { brand, pref } = await montarEntrada(f);
    // O mesmo caminho do analisar(): nicho da pauta, contexto, virais do lote, pauta dos posts e dos roteiros.
    const nichoPauta = nichoDaPauta(brand as never, pref);
    const nichoRefs = nichoPauta === "outro" ? null : (nichoPauta as Nicho);
    const { contexto } = await contextoDasMidias(kit);
    const ctx = montarContexto(brand as never, pref, { ...(nichoRefs ? { nicho: nichoRefs } : {}), quantidade: QUANTIDADE, redes: redesDoMotor(brand as never, pref), referencias: [], memoria: m as never, midias: contexto as never });
    // Motor automático: o radar inteiro, pela semelhança com esta empresa; o nicho "outro" também recebe.
    const virais = await viraisParaOLote(nichoRefs, { perfil: perfilDaMarca(brand as never, pref) });
    const pauta = pautaDoLote(ctx, QUANTIDADE, pref.mockups, {}, virais);
    const roteiros = pautaDosRoteiros(ctx, pauta, quantosRoteiros(QUANTIDADE, pref.grava_video), virais?.videos ?? [], []);
    const slot = (indice: number, formato: string, o: (typeof pauta)[number]["origem"]): SlotSimulado => {
      if (!o) return { indice, formato, viral: null };
      const vo = viralOrigemDe(o);
      return { indice, formato, viral: { id: o.viral.id, nicho: o.viral.nicho, emprestado: o.emprestado, formato: String(o.viral.formato), layout: o.viral.receita.capa.layout, mecanismo: o.viral.receita.mecanismo, numero: vo.numero } };
    };
    const posts = pauta.map((p) => slot(p.indice, p.formato_preferido, p.origem));
    const rots = roteiros.map((r) => slot(r.indice, "roteiro", r.origem));
    const candidatos = virais
      ? { posts: virais.posts.length, posts_emprestados: virais.posts.filter((c) => c.emprestado).length, reels: virais.videos.length, reels_emprestados: virais.videos.filter((c) => c.emprestado).length }
      : { posts: 0, posts_emprestados: 0, reels: 0, reels_emprestados: 0 };
    founders.push({ nicho: n, kit: !!kit, nicho_pauta: String(nichoPauta), candidatos, posts, roteiros: rots, problemas });
    const disp = virais ? `${virais.posts.filter((c) => !c.emprestado).length}+${virais.posts.filter((c) => c.emprestado).length} posts, ${virais.videos.filter((c) => !c.emprestado).length}+${virais.videos.filter((c) => c.emprestado).length} Reels (próprios+emprestados)` : "sem nicho";
    console.log(`${n}${kit ? " (kit)" : ""} [nicho da pauta ${nichoPauta}; candidatos ${disp}]${problemas.length ? ` PROBLEMAS: ${problemas.join("; ")}` : ""}`);
    for (const s of [...posts, ...rots]) {
      const quem = s.formato === "roteiro" ? `  roteiro ${s.indice + 1}` : `  post ${s.indice + 1} ${s.formato}`;
      console.log(s.viral ? `${quem} <- ${s.viral.id} (${s.viral.nicho}${s.viral.emprestado ? ", emprestado" : ""}, ${s.viral.formato}, capa ${s.viral.layout}${s.viral.numero ? `, ${s.viral.numero}` : ""}): ${corte(s.viral.mecanismo, 90)}` : `${quem} <- SEM VIRAL DE ORIGEM`);
    }
  }
  const slots = founders.flatMap((f) => f.posts);
  const rots = founders.flatMap((f) => f.roteiros);
  const ids = [...slots, ...rots].flatMap((s) => (s.viral ? [s.viral.id] : []));
  const repetidosEntreFounders = Object.entries(ids.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {})).filter(([, k]) => k > 1);
  const resumo = {
    posts_com_viral: slots.filter((s) => s.viral).length, posts: slots.length,
    roteiros_com_reels: rots.filter((s) => s.viral).length, roteiros: rots.length,
    emprestados: [...slots, ...rots].filter((s) => s.viral?.emprestado).length,
    layouts: slots.reduce<Record<string, number>>((a, s) => ((a[s.viral?.layout ?? "sem viral"] = (a[s.viral?.layout ?? "sem viral"] ?? 0) + 1), a), {}),
    formatos: slots.reduce<Record<string, number>>((a, s) => ((a[s.formato] = (a[s.formato] ?? 0) + 1), a), {}),
    mesmo_viral_em_founders_diferentes: repetidosEntreFounders.length,
  };
  gravar(SIMULACAO, { gerado_em: new Date().toISOString(), founders, resumo });
  const est = nichos.length * PASSO_USD.pauta;
  console.log(`\nsimulação: ${resumo.posts_com_viral}/${resumo.posts} posts e ${resumo.roteiros_com_reels}/${resumo.roteiros} roteiros com viral de origem; ${resumo.emprestados} emprestados; capas ${JSON.stringify(resumo.layouts)}; formatos ${JSON.stringify(resumo.formatos)}; o mesmo viral em founders diferentes: ${resumo.mesmo_viral_em_founders_diferentes}`);
  console.log(`estimativa do --gerar: ${nichos.length} pautas x US$ ${PASSO_USD.pauta} = US$ ${est.toFixed(2)} (+ capas ~US$ ${(10 * PASSO_USD.capa).toFixed(2)} nas escolhidas sem foto); teto do script US$ ${TETO_USD}; já gasto nesta volta: US$ ${gastoDaVolta().toFixed(3)}`);
}

// ---------- Gerar (IA, só com --liberado) ----------

/** O store das pautas fica local e temporário (como na r10): nada vai para o banco de clientes. */
async function storeLocal() {
  const guardadas = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const cwd = process.cwd();
  const tmp = path.join(os.tmpdir(), `vozel-r13-${NOME_PASTA}`);
  mkdirSync(tmp, { recursive: true });
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmp);
  try {
    await import("@/lib/store");
  } finally {
    process.chdir(cwd);
    if (guardadas.url) process.env.NEXT_PUBLIC_SUPABASE_URL = guardadas.url;
    if (guardadas.key) process.env.SUPABASE_SERVICE_ROLE_KEY = guardadas.key;
  }
}

export interface PautaGerada {
  nicho: string;
  kit: boolean;
  analise: Analise;
  usd: number;
  ms: number;
  /** As linhas "[analyze] ...", "[ia] ...", "[imagem] ..." e "[radar] ..." do log (inclusive sem_viral_origem). */
  log: string[];
  capas?: Record<string, string>;
  /** R14: post.id → índice da lâmina → arquivo local da imagem (capa e internas pela frente de imagem). */
  fotosLaminas?: Record<string, Record<string, string>>;
}

async function gerar(nichos: string[]) {
  if (!tem("--liberado")) throw new Error("A geração gasta: rode com --liberado quando o Maestro autorizar.");
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
  // Decisão do Bruno (03/10): humanização no Opus 5.5 na amostra; em produção ele decide.
  process.env.HUMANIZAR = "opus";
  delete process.env.ANTHROPIC_MODEL_POSTS;
  process.env.LIMITE_ANALISES_POR_EMAIL = "1000";
  process.env.LIMITE_GLOBAL_DIA = "1000";
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { escolherMidias } = await import("@/lib/midias/escolha");
  for (const n of nichos) {
    const saida = path.join(PAUTAS, `${n}.json`);
    if (existsSync(saida)) continue;
    if (gastoDaVolta() + PASSO_USD.pauta > TETO_USD) {
      console.log(`Parei antes de ${n}: o próximo passo pode passar do teto de US$ ${TETO_USD} (gasto US$ ${gastoDaVolta().toFixed(3)}).`);
      return;
    }
    const f = founder(n);
    const kit = kitDe(n);
    const { brand, pref } = await montarEntrada(f);
    const memoria = memoriaDe(f, kit);
    const { todas, contexto } = await contextoDasMidias(kit);
    const log: string[] = [];
    const info = console.info;
    const erro = console.error;
    const guardar = (a: unknown[]) => {
      const l = a.map(String).join(" ");
      if (/^\[(analyze|ia|imagem|radar)\] /.test(l)) log.push(l.slice(0, 1200));
    };
    console.info = (...a: unknown[]) => (guardar(a), info(...a));
    console.error = (...a: unknown[]) => (guardar(a), erro(...a));
    const t0 = Date.now();
    try {
      const r = await medirCusto(() =>
        analisar(brand as never, {
          quantidade: QUANTIDADE, preferencias: pref, forcarNovo: true, antecipada: true, identificadores: [`prova:r14-amostra:${n}`], email: null,
          memoria: { buscar: async () => memoria as never, marcarUsados: async () => undefined },
          midias: {
            carregar: async () => ({ todas: todas as never, contexto: contexto as never }),
            escolher: async (posts, ts, enviadas) => new Map([...escolherMidias(posts as never, ts, null, enviadas)].map(([p, m]) => [p, m.id])),
            marcarUsadas: async () => undefined,
          },
        }),
      );
      somarGasto(r.dolares);
      const p: PautaGerada = { nicho: n, kit: !!kit, analise: r.valor, usd: r.dolares, ms: Date.now() - t0, log };
      gravar(saida, p);
      const semOrigem = log.filter((l) => l.includes("sem_viral_origem"));
      console.log(`${n}${kit ? " (kit)" : ""}: ${r.valor.posts.length} posts (${r.valor.posts.map((x) => `${x.formato}${x.viral_origem ? "" : " SEM ORIGEM"}`).join(", ")}), ${r.valor.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s${semOrigem.length ? ` | ${semOrigem.join(" / ")}` : ""}`);
    } finally {
      console.info = info;
      console.error = erro;
    }
  }
  console.log(`gasto desta volta: US$ ${gastoDaVolta().toFixed(3)} de ${TETO_USD}`);
}

// ---------- Itens no formato das notas ----------

type ItemR13 = ItemNota & { _imagem: string | null; _fotoKit: string | null };

function itemDoPost(p: PautaGerada, post: PostGerado): ItemR13 {
  const id = `r14-${hash(`${p.nicho}|${post.id}`)}`;
  const kit = kitDe(p.nicho);
  const fotoKit = post.midia_id ? midiasDoKit(kit).find((m) => m.id === post.midia_id) ?? null : null;
  const a = p.analise;
  const legenda = post.legendas?.[post.rede_principal] || Object.values(post.legendas ?? {}).find(Boolean) || "";
  return {
    id, tipo: "post", nicho: a.nicho, marca: a.brand.nome, rede: post.rede_principal, formato: post.formato,
    post: { gancho: post.gancho, slides: post.slides, legenda, hashtags: post.hashtags ?? [] },
    arte: {
      origem: "ia",
      post: {
        id, rede_principal: post.rede_principal, formato: post.formato, template: post.template, gancho: post.gancho, slides: post.slides, hashtags: post.hashtags ?? [], padrao_inspirador: "", por_que: "",
        ...(post.destaque ? { destaque: post.destaque } : {}),
        // A capa pelo viral (Vitral) e o painel "Nasceu deste post real" do /admin/notas leem daqui.
        ...(post.viral_origem ? { viral_origem: post.viral_origem } : {}),
        ...((post as PostGerado & { autor?: unknown }).autor ? { autor: (post as PostGerado & { autor?: unknown }).autor } : {}),
      } as NonNullable<ItemNota["arte"]>["post"],
      brand: { nome: a.brand.nome, dominio: a.brand.dominio, url: a.brand.url, logo: null, handles: {}, paleta: { primaria: a.brand.paleta.primaria, secundaria: a.brand.paleta.secundaria, destaque: a.brand.paleta.destaque, fundo: a.brand.paleta.fundo, texto: a.brand.paleta.texto }, fontes: { titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } },
      ...(fotoKit ? { foto: `kit:${fotoKit.caminho}` } : p.capas?.[post.id] ? { foto: `capa:${p.capas[post.id]}` } : {}),
    },
    _imagem: fotoKit ? path.join(KIT, p.nicho, path.basename(fotoKit.caminho)) : p.capas?.[post.id]?.replace(/^local:/, "") ?? null,
    _fotoKit: fotoKit?.analise.descricao ?? null,
  };
}

function itemDoRoteiro(p: PautaGerada, r: RoteiroVideo): ItemR13 {
  const id = `r14-${hash(`${p.nicho}|${r.id}`)}`;
  return {
    id, tipo: "roteiro", nicho: p.analise.nicho, marca: p.analise.brand.nome, rede: r.rede ?? "instagram", formato: "roteiro",
    roteiro: {
      titulo: r.titulo, duracao_seg: r.duracao_seg, gancho: r.gancho, ...(r.gancho_tela ? { gancho_tela: r.gancho_tela } : {}), cenas: r.cenas.map((c) => (c.tela ? { fala: c.fala, tela: c.tela } : { fala: c.fala })), chamada_final: r.chamada_final ?? "", legenda: r.legenda ?? "", ...(r.dica_gravacao ? { dica_gravacao: r.dica_gravacao } : {}),
      // O painel "Nasceu deste post real" do /admin/notas lê daqui (o roteiro não tem arte).
      ...(r.viral_origem ? { viral_origem: r.viral_origem } : {}),
    } as NonNullable<ItemNota["roteiro"]>,
    _imagem: null,
    _fotoKit: null,
  };
}

interface Escolhido {
  item: ItemR13;
  nicho: string;
  kit: boolean;
  post?: PostGerado;
  roteiro?: RoteiroVideo;
  /** O layout da capa do viral de origem ("sem viral" sem origem; "roteiro" no roteiro). */
  layout: string;
  usdPorPost: number;
  msPorPost: number;
}

function todosOsItens(nichos: string[]): Escolhido[] {
  const out: Escolhido[] = [];
  for (const n of nichos) {
    const arq = path.join(PAUTAS, `${n}.json`);
    if (!existsSync(arq)) continue;
    const p = ler<PautaGerada>(arq);
    const pecas = p.analise.posts.length + (p.analise.roteiros?.length ?? 0);
    const base = { nicho: n, kit: p.kit, usdPorPost: p.usd / Math.max(1, pecas), msPorPost: p.ms / Math.max(1, pecas) };
    for (const post of p.analise.posts) out.push({ ...base, item: itemDoPost(p, post), post, layout: post.viral_origem?.capa.layout ?? "sem viral" });
    for (const r of p.analise.roteiros ?? []) out.push({ ...base, item: itemDoRoteiro(p, r), roteiro: r, layout: "roteiro" });
  }
  return out;
}

// ---------- Escolher os 20 (sem IA) ----------

/**
 * A escolha das 20: 3 roteiros (com Reels de origem primeiro), pelo menos 1 print se houver, e o resto dos posts pela
 * variedade: cada vaga pega o post cujo formato e layout de capa menos apareceram, alternando com kit e sem kit, no
 * máximo 2 por founder, posts com viral de origem antes dos sem. O mesmo sorteio sempre (hash do id).
 */
export function escolherVariado<T extends { item: { id: string; formato: string }; nicho: string; kit: boolean; layout: string; temOrigem: boolean }>(todos: T[], alvo = ALVO, roteiros = ROTEIROS_NA_ESCOLHA, maxPorFounder = MAX_POR_FOUNDER): T[] {
  const porFounder = new Map<string, number>();
  const escolhidos: T[] = [];
  const livre = (x: T) => (porFounder.get(x.nicho) ?? 0) < maxPorFounder && !escolhidos.includes(x);
  const ordem = (a: T, b: T) => Number(b.temOrigem) - Number(a.temOrigem) || hash(a.item.id).localeCompare(hash(b.item.id));
  const pegar = (x: T) => {
    escolhidos.push(x);
    porFounder.set(x.nicho, (porFounder.get(x.nicho) ?? 0) + 1);
  };
  const rots = todos.filter((x) => x.item.formato === "roteiro").sort(ordem);
  for (let k = 0; k < roteiros; k++) {
    const querKit = k % 2 === 0;
    const x = rots.find((r) => livre(r) && r.kit === querKit) ?? rots.find(livre);
    if (x) pegar(x);
  }
  const posts = todos.filter((x) => x.item.formato !== "roteiro").sort(ordem);
  const print = posts.find((x) => x.item.formato === "print-tweet" && livre(x));
  if (print) pegar(print);
  const conta = (f: (x: T) => string, v: string) => escolhidos.filter((x) => x.item.formato !== "roteiro" && f(x) === v).length;
  // Cada vaga: o post que menos repete formato e capa, alternando com kit e sem kit, com viral de origem antes.
  const proximo = (filtro: (x: T) => boolean) => {
    const cands = posts.filter((x) => livre(x) && filtro(x));
    if (!cands.length) return null;
    const querKit = escolhidos.filter((k) => k.kit).length <= escolhidos.filter((k) => !k.kit).length;
    const custo = (x: T) => conta((y) => y.item.formato, x.item.formato) + conta((y) => y.layout, x.layout) + (x.kit === querKit ? 0 : 1.5) + (x.temOrigem ? 0 : 3);
    return [...cands].sort((a, b) => custo(a) - custo(b) || ordem(a, b))[0];
  };
  // Os carrosséis da mistura da r10 (as notas mais altas do Bruno), com capas variadas; depois o resto.
  for (let k = 0; k < CARROSSEIS_NA_ESCOLHA && escolhidos.length < alvo; k++) {
    const x = proximo((y) => y.item.formato === "carrossel");
    if (!x) break;
    pegar(x);
  }
  while (escolhidos.length < alvo) {
    const x = proximo((y) => y.item.formato !== "carrossel") ?? proximo(() => true);
    if (!x) break;
    pegar(x);
  }
  return escolhidos;
}

const contar = (xs: string[]) => xs.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {});

/**
 * As 10 vagas da r14 (decisão do Bruno: só 10): as mesmas peças da tela da r13 (1, 2, 3, 4, 7, 10, 11, 13, 15, 20), com
 * o founder e o formato de cada uma. O par r13 x r14 de cada vaga vai para o teste cego do juiz.
 */
export const VAGAS: { tela: number; r13: string; nicho: string; formato: string }[] = [
  { tela: 1, r13: "r13-251f874ac7", nicho: "saas-b2b", formato: "carrossel" },
  { tela: 2, r13: "r13-41b9278452", nicho: "saas-b2b", formato: "roteiro" },
  { tela: 3, r13: "r13-bd69c202ba", nicho: "fintech", formato: "print-tweet" },
  { tela: 4, r13: "r13-d93644b691", nicho: "fintech", formato: "carrossel" },
  { tela: 7, r13: "r13-7db846401d", nicho: "ecommerce-dtc", formato: "carrossel" },
  { tela: 10, r13: "r13-7b7f1a6e64", nicho: "marketing-agencias", formato: "bastidor-founder" },
  { tela: 11, r13: "r13-7d27ef579c", nicho: "psicologia", formato: "carrossel" },
  { tela: 13, r13: "r13-fac11b2b6a", nicho: "fitness", formato: "imagem-unica" },
  { tela: 15, r13: "r13-dd6177f5c8", nicho: "pets", formato: "carrossel" },
  { tela: 20, r13: "r13-20f1cd1608", nicho: "imobiliario", formato: "carrossel" },
];
export const NICHOS_R14 = [...new Set(VAGAS.map((v) => v.nicho))];

/**
 * Uma peça por vaga: do founder da vaga, o formato da vaga primeiro (o motor agora escolhe o formato pelo viral, então
 * pode não ter); sem ele, a peça do mesmo tipo (post ou roteiro) com viral de origem que ainda não foi usada.
 */
function escolher(nichos: string[]) {
  const todos = todosOsItens(nichos);
  if (!todos.length) throw new Error("Nenhuma pauta gerada ainda (--gerar).");
  const usados = new Set<string>();
  const virais = new Set<string>();
  const lista: (Escolhido & { vaga: (typeof VAGAS)[number] })[] = [];
  const faltas: string[] = [];
  for (const v of VAGAS) {
    const doFounder = todos.filter((x) => x.nicho === v.nicho && !usados.has(x.item.id));
    const ehRoteiro = v.formato === "roteiro";
    const mesmoTipo = doFounder.filter((x) => (ehRoteiro ? !!x.roteiro : !!x.post));
    const viralDe = (y: Escolhido) => y.post?.viral_origem?.id ?? y.roteiro?.viral_origem?.id ?? null;
    // Com origem primeiro; entre eles, o viral que ainda não está na amostra (variedade: o mesmo viral em 3 vagas
    // deixaria 3 peças com a mesma estrutura).
    const comOrigem = (xs: Escolhido[]) =>
      [...xs].sort((a, b) => Number(!!viralDe(b)) - Number(!!viralDe(a)) || Number(virais.has(viralDe(a) ?? "")) - Number(virais.has(viralDe(b) ?? "")));
    // A vaga de print-tweet (comentário 3 do Bruno) aceita o print de outro founder quando o da vaga não fez um.
    const deOutro = v.formato === "print-tweet" ? todos.filter((y) => y.item.formato === "print-tweet" && !usados.has(y.item.id)) : [];
    const x = comOrigem(mesmoTipo.filter((y) => y.item.formato === v.formato))[0] ?? comOrigem(deOutro)[0] ?? comOrigem(mesmoTipo)[0];
    if (!x) {
      faltas.push(`vaga ${v.tela} (${v.nicho}, ${v.formato}): o founder não tem peça desse tipo`);
      continue;
    }
    if (x.item.formato !== v.formato) faltas.push(`vaga ${v.tela}: o motor não fez ${v.formato} para ${v.nicho}; foi ${x.item.formato} (pelo viral)`);
    usados.add(x.item.id);
    if (viralDe(x)) virais.add(viralDe(x)!);
    if (x.nicho !== v.nicho) faltas.push(`vaga ${v.tela}: o print veio de ${x.nicho} (o founder da vaga não fez print)`);
    lista.push({ ...x, vaga: v });
  }
  gravar(ESCOLHA, {
    escolhidos: lista.map((x) => ({ id: x.item.id, tela_r13: x.vaga.tela, r13: x.vaga.r13, nicho: x.nicho, formato: x.item.formato, layout: x.layout, viral: x.post?.viral_origem?.id ?? x.roteiro?.viral_origem?.id ?? null })),
    faltas,
    formatos_gerados: contar(todos.map((x) => x.item.formato)),
  });
  // Os pares do teste cego (scripts/r14-juiz.ts cego --a <r13> --b <r14> --pares ...).
  gravar(path.join(PASTA, "pares.json"), lista.map((x) => [x.vaga.r13, x.item.id]));
  console.log(`${lista.length} escolhidos; formatos ${JSON.stringify(contar(lista.map((x) => x.item.formato)))}; faltas: ${faltas.join("; ") || "nenhuma"}`);
}

function escolhidos(nichos: string[]): Escolhido[] {
  const ids = new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id));
  return todosOsItens(nichos).filter((x) => ids.has(x.item.id));
}

// ---------- Imagens (IA): capa e internas pelo DNA, como o app faz agora (criarImagensDoPost) ----------

async function imagens(nichos: string[]) {
  const { criarImagensDoPost } = await import("@/lib/imagem");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const pasta = path.join(PASTA, "imagens");
  if (!existsSync(ESCOLHA)) throw new Error("Rode --escolher antes: as imagens saem só nas peças escolhidas.");
  const soEstes = new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id));
  mkdirSync(pasta, { recursive: true });
  const arm = {
    urlPublica: (c: string) => `local:${path.join(pasta, c)}`,
    existe: async (c: string) => existsSync(path.join(pasta, c)),
    subir: async (c: string, bytes: Buffer) => {
      mkdirSync(path.dirname(path.join(pasta, c)), { recursive: true });
      writeFileSync(path.join(pasta, c), bytes);
    },
  };
  for (const n of nichos) {
    const arq = path.join(PAUTAS, `${n}.json`);
    if (!existsSync(arq)) continue;
    const p = ler<PautaGerada>(arq);
    p.fotosLaminas ??= {};
    const f = founder(n);
    for (const post of p.analise.posts) {
      if (!soEstes.has(`r14-${hash(`${n}|${post.id}`)}`)) continue;
      if (Object.keys(p.fotosLaminas[post.id] ?? {}).length || post.midia_id) continue;
      if (gastoDaVolta() + 4 * PASSO_USD.capa > TETO_USD) return console.log("Parei: teto da amostra.");
      try {
        const { valor, dolares } = await medirCusto(() =>
          criarImagensDoPost(
            { post: post as never, brand: p.analise.brand, contexto: { nicho: p.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio }, gente: {} },
            { armazenamento: arm as never, pasta: n },
          ),
        );
        somarGasto(dolares);
        const locais: Record<string, string> = {};
        for (const [k, v] of Object.entries(valor.fotos_laminas)) if (v.startsWith("local:")) locais[k] = v.slice(6);
        if (valor.capa?.url?.startsWith("local:") && !locais["0"]) locais["0"] = valor.capa.url.slice(6);
        p.fotosLaminas[post.id] = locais;
        gravar(arq, p);
        console.log(`${n} ${post.formato}: ${Object.keys(locais).length} imagem(ns)${valor.pedirFoto ? " (pediria foto do founder)" : ""}, US$ ${dolares.toFixed(3)}`);
      } catch (e) {
        console.error(`${n} imagens ${post.id} falhou: ${e instanceof Error ? e.message : "erro"}`);
      }
    }
  }
  console.log(`gasto desta volta: US$ ${gastoDaVolta().toFixed(3)} de ${TETO_USD}`);
}

// ---------- R15: prova do fio (carrossel de prints) com o texto da r14 ----------

const FIO_DEMO = path.join(RAIZ, "data/qualidade/r15/arte/fio-demo.json");

/** A peça marcada em fio-demo.json vira fio (contrato-fio.md): um tweet por lâmina (título + texto) e as cenas marcadas. */
function fioDaDemo(id: string, post: PostGerado): PostGerado {
  const demo = existsSync(FIO_DEMO) ? (ler<Record<string, { cenas?: Record<string, string> }>>(FIO_DEMO)[id] ?? null) : null;
  if (!demo) return post;
  const slides = post.slides.map((s, i) => ({ titulo: "", texto: [s.titulo, s.texto].filter((t) => t?.trim()).join("\n"), ...(demo.cenas?.[String(i)] ? { cena: demo.cenas[String(i)] } : {}) }));
  return { ...post, template: "print-x", fio: true, slides, gancho: slides[0]?.texto ?? post.gancho } as PostGerado;
}

// ---------- R15: imagens refeitas pela regra nova (IA) ----------

const FOTOS_R15 = path.join(RAIZ, "data/qualidade/r15/arte/fotos-laminas.json");
const GASTO_R15 = path.join(RAIZ, "data/qualidade/r15/gasto.json");

/**
 * --imagens-r15 <id,...>: refaz as imagens das peças escolhidas pela frente de imagem de agora (R15: gente sem rosto no
 * automático), em data/qualidade/r15/arte/imagens; o --render passa a usar estas no lugar das da r14. Teto: --teto.
 */
async function imagensR15(ids: string[]) {
  const { criarImagensDoPost } = await import("@/lib/imagem");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const pasta = path.join(RAIZ, "data/qualidade/r15/arte/imagens");
  mkdirSync(pasta, { recursive: true });
  const arm = {
    urlPublica: (c: string) => `local:${path.join(pasta, c)}`,
    existe: async (c: string) => existsSync(path.join(pasta, c)),
    subir: async (c: string, bytes: Buffer) => {
      mkdirSync(path.dirname(path.join(pasta, c)), { recursive: true });
      writeFileSync(path.join(pasta, c), bytes);
    },
  };
  const mapa = existsSync(FOTOS_R15) ? ler<Record<string, Record<string, string>>>(FOTOS_R15) : {};
  const gasto = existsSync(GASTO_R15) ? ler<{ tarefa: string; provedor: string; modelo: string; dolares: number; em: string }[]>(GASTO_R15) : [];
  let total = 0;
  for (const x of escolhidos(NICHOS_R14).filter((y) => ids.includes(y.item.id))) {
    if (!x.post) continue;
    if (total > TETO_USD) return console.log("Parei: teto.");
    const p = ler<PautaGerada>(path.join(PAUTAS, `${x.nicho}.json`));
    const f = founder(x.nicho);
    const { valor, dolares } = await medirCusto(() =>
      criarImagensDoPost(
        { post: fioDaDemo(x.item.id, x.post!) as never, brand: p.analise.brand, contexto: { nicho: p.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio }, gente: {} },
        { armazenamento: arm as never, pasta: x.nicho },
      ),
    );
    total += dolares;
    const locais: Record<string, string> = {};
    // Caminho relativo à raiz do repositório (a pasta da worktree muda; o repositório não).
    for (const [k, v] of Object.entries(valor.fotos_laminas)) if (v.startsWith("local:")) locais[k] = path.relative(RAIZ, v.slice(6));
    mapa[x.item.id] = locais;
    gravar(FOTOS_R15, mapa);
    gasto.push({ tarefa: `r15-arte:imagens:${x.item.id}`, provedor: process.env.IMAGEM_DNA_PROVEDOR || "padrao", modelo: "frente de imagem (direção + imagens)", dolares: Math.round(dolares * 10000) / 10000, em: new Date().toISOString() });
    gravar(GASTO_R15, gasto);
    console.log(`${x.item.id}: ${Object.keys(locais).length} imagem(ns), plano ${JSON.stringify(valor.plano?.itens.map((i) => ({ i: i.i, fonte: i.fonte, gente: (i as { gente?: string }).gente })))}, US$ ${dolares.toFixed(3)}`);
  }
}

// ---------- Render (sem IA) ----------

async function render(nichos: string[]) {
  const { createElement } = await import("react");
  const { ImageResponse } = await import("next/og");
  const sharp = (await import("sharp")).default;
  const { Arte, totalDeImagens } = await import("@/lib/render/templates");
  const { temaDaMarca, TAMANHOS, tamanhoPadrao } = await import("@/lib/render/tema");
  const { fontesDaArte } = await import("@/lib/render/fonts");
  const { autorDaAmostra } = await import("./r14-avatar-amostra");
  const dataUri = async (arq: string) => `data:image/jpeg;base64,${(await sharp(readFileSync(arq)).resize(1400, 1400, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer()).toString("base64")}`;
  mkdirSync(ARTES, { recursive: true });
  for (const x of escolhidos(nichos)) {
    if (!x.post || !x.item.arte) continue;
    const pauta = ler<PautaGerada>(path.join(PAUTAS, `${x.nicho}.json`));
    const autorTeste = await postComAutorDeTeste(fioDaDemo(x.item.id, x.post!), x.nicho, autorDaAmostra);
    const post = autorTeste.post;
    const brand = { ...x.item.arte.brand, paleta: { ...x.item.arte.brand.paleta, todas: [] } } as never;
    const fotos: Record<string, string> = {};
    // R15: as imagens refeitas pela regra nova (gente sem rosto) ficam em data/qualidade/r15/arte e mandam sobre as da r14.
    const novas = existsSync(FOTOS_R15) ? (ler<Record<string, Record<string, string>>>(FOTOS_R15)[x.item.id] ?? null) : null;
    for (const [k, rel] of Object.entries(novas ?? pauta.fotosLaminas?.[x.post.id] ?? {})) {
      const arq = path.resolve(RAIZ, rel);
      if (existsSync(arq)) fotos[`lamina:${k}`] = await dataUri(arq);
    }
    if (autorTeste.foto && existsSync(autorTeste.foto)) fotos.autor = await dataUri(autorTeste.foto);
    const arqKit = await fotoDoKitPelaRegra(x);
    const kitFoto = arqKit && existsSync(arqKit) ? await dataUri(arqKit) : null;
    const fonts = await fontesDaArte(post, brand, "");
    const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho", (post.viral_origem as { dna?: { quadro?: string } } | undefined)?.dna?.quadro)];
    for (let s = 0; s < totalDeImagens(post.template, post); s++) {
      const arq = path.join(ARTES, `${x.item.id}-s${s + 1}.png`);
      if (existsSync(arq) && !tem("--refazer")) continue;
      const props = { post, template: post.template, slide: s, brand, tema: temaDaMarca(brand), w, h, logo: null, foto: s === 0 ? kitFoto : null, fotos };
      writeFileSync(arq, Buffer.from(await new ImageResponse(createElement(Arte as never, props as never), { width: w, height: h, fonts }).arrayBuffer()));
    }
  }
  console.log(`artes em ${path.relative(RAIZ, ARTES)}`);
}

/**
 * R15: a foto do kit que a capa leva, pela regra da escolha (midias/escolha.ts). A foto genérica de tela sem ninguém
 * (fotoGenerica) sai; no lugar, a foto do kit que combina com o assunto pelo embedding (escolherMidias, o mesmo limiar
 * do app); sem nenhuma acima do limiar, a capa fica sem foto (a variante tipográfica). Embeddings: ~US$ 0,0001 por peça.
 */
async function fotoDoKitPelaRegra(x: Escolhido): Promise<string | null> {
  if (!x.item._imagem || !x.post?.midia_id) return x.item._imagem;
  const { fotoGenerica, escolherMidias, textoDoPostParaFoto } = await import("@/lib/midias/escolha");
  const midias = midiasDoKit(kitDe(x.nicho)) as unknown as import("@/lib/midias/contrato").MidiaGuardada[];
  const atual = midias.find((m) => m.id === x.post!.midia_id);
  if (!atual || !fotoGenerica(atual)) return x.item._imagem;
  const { gerarEmbeddings } = await import("@/lib/memoria/embeddings");
  const outras = midias.filter((m) => m.id !== atual.id);
  const [consulta] = (await gerarEmbeddings([textoDoPostParaFoto(x.post)], "consulta")) ?? [];
  const docs = await gerarEmbeddings(outras.map((m) => m.analise!.descricao), "documento");
  if (!consulta || !docs) {
    console.log(`${x.item.id}: foto genérica do kit saiu (${atual.analise!.descricao.slice(0, 50)}); sem embedding, capa sem foto`);
    return null;
  }
  const cos = (a: number[], b: number[]) => a.reduce((t, v, k) => t + v * b[k], 0) / (Math.hypot(...a) * Math.hypot(...b));
  const sim = new Map([[x.post.id, new Map(outras.map((m, k) => [m.id, cos(consulta, docs[k])]))]]);
  const escolha = escolherMidias([{ id: x.post.id, template: x.post.template, trilho: (x.post as PostGerado & { trilho?: "founder" | "empresa" }).trilho }], outras, sim).get(x.post.id);
  const notas = outras.map((m) => `${m.analise!.descricao.slice(0, 40)}=${sim.get(x.post!.id)!.get(m.id)!.toFixed(2)}`).join("; ");
  console.log(`${x.item.id}: foto genérica do kit saiu; ${escolha ? `entrou "${escolha.analise!.descricao.slice(0, 60)}"` : "nenhuma combina, capa sem foto"} (${notas})`);
  return escolha ? path.join(KIT, x.nicho, path.basename(escolha.caminho)) : null;
}

/**
 * A regra nova do motor (saida.ts, 03/10): texto na 1ª pessoa do singular é assinado pelo founder. As pautas da amostra
 * foram geradas antes dela; aqui a amostra aplica a mesma regra (nome do founder fictício, sem @ inventado).
 */
async function autorPelaPrimeiraPessoa(post: PostGerado, nicho: string) {
  const { primeiraPessoaDoSingular } = await import("@/lib/motor/saida");
  if (!primeiraPessoaDoSingular([post.gancho, ...(post.slides ?? []).map((s) => `${s.titulo} ${s.texto}`)].join(" "))) return undefined;
  const nome = founder(nicho).founder.nome;
  return nome ? { nome, arroba: "", selo: false } : undefined;
}

/**
 * Na amostra, o print e as peças em 1ª pessoa do founder fictício levam o avatar de TESTE (rosto de IA de pessoa
 * inventada, marcado "IA · teste"; scripts/r14-avatar-amostra.ts), porque o fictício não tem foto. Nunca no produto.
 */
async function postComAutorDeTeste(post: PostGerado, nicho: string, autorDaAmostra: (n: string) => Promise<{ nome: string; arroba: string; foto: string } | null>) {
  const atual = (post as PostGerado & { autor?: { nome: string; arroba?: string; foto?: string; selo?: boolean } }).autor ?? (await autorPelaPrimeiraPessoa(post, nicho));
  if (!atual) return { post, foto: null as string | null };
  const teste = await autorDaAmostra(nicho);
  if (!teste) return { post, foto: null as string | null };
  return { post: { ...post, autor: { ...atual, foto: "autor" } } as PostGerado, foto: teste.foto };
}

// ---------- Comparar r10 x r13 (sem IA) ----------

/** Fontes da marca (site, onboarding, memória e kit), para o nome "do material". */
function fontesPorMarca(): (marca: string) => string {
  const mapa = new Map<string, string>();
  for (const n of NICHOS_R8) {
    const f = founder(n);
    const kit = kitDe(n);
    mapa.set(f.empresa.nome, [JSON.stringify(f.empresa), f.founder.fala_onboarding, JSON.stringify(f.conhecimento), ...f.memoria.map((m) => m.texto), kit?.caso.texto ?? ""].join("\n"));
  }
  return (marca) => mapa.get(marca) ?? "";
}

/**
 * A régua do Bruno num conjunto de peças (r10 ou r13): gancho > 12 palavras, dinheiro sem R$, rótulo repetindo o
 * destaque, posts com lista numerada na legenda, "salve e mande", capas por layout, formatos.
 */
export function regua(itens: { nicho: string; marca: string; formato: string; post?: PostGerado; roteiro?: RoteiroVideo; layout: string }[]) {
  const posts = itens.filter((x) => x.post);
  const leg = (p: PostGerado) => p.legendas?.[p.rede_principal] ?? Object.values(p.legendas ?? {}).find(Boolean) ?? "";
  const textos = (p: PostGerado) => [p.gancho, ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto]), leg(p), p.chamada_final ?? ""].join("\n");
  return {
    pecas: itens.length,
    posts: posts.length,
    ganchos_acima_12: itens.filter((x) => palavras(x.post?.gancho ?? x.roteiro?.gancho ?? "") > 12).length,
    gancho_medio_palavras: Math.round((itens.reduce((s, x) => s + palavras(x.post?.gancho ?? x.roteiro?.gancho ?? ""), 0) / Math.max(1, itens.length)) * 10) / 10,
    dinheiro_sem_rs: posts.filter((x) => dinheiroSemRS(textos(x.post!))).length,
    rotulo_repete_destaque: posts.filter((x) => rotuloRepeteDestaque(x.post!.slides ?? []) >= 0).length,
    lista_numerada_na_legenda: posts.filter((x) => terminaEmLista(leg(x.post!))).length,
    salve_e_mande: posts.filter((x) => salveEMande(`${leg(x.post!).slice(-400)}\n${x.post!.chamada_final ?? ""}`)).length,
    capas: contar(posts.map((x) => x.layout)),
    formatos: contar(itens.map((x) => x.formato)),
  };
}

async function comparar(nichos: string[]) {
  const r10 = await import("./r10-amostra");
  const { parteB, pautasDoArquivo } = await import("./r13-auditoria-cadeia");
  const fontes = fontesPorMarca();
  // r10: as 20 escolhidas da 3ª volta e as 12 pautas inteiras; r13: idem.
  const r10Esc = r10.escolhidos(nichos, PASTA_R10);
  const r10Todos = r10.todosOsItens(nichos, PASTA_R10);
  const r13Esc = escolhidos(nichos);
  const r13Todos = todosOsItens(nichos);
  const comoRegua = (xs: { nicho: string; item: ItemNota; post?: PostGerado }[], roteiros: Map<string, RoteiroVideo>) =>
    xs.map((x) => ({ nicho: x.nicho, marca: x.item.marca, formato: x.item.formato, post: x.post, roteiro: roteiros.get(x.item.id), layout: x.post?.viral_origem?.capa.layout ?? (x.post ? "sem viral (capa de sempre)" : "roteiro") }));
  const roteirosDe = (pasta: string, prefixo: string) => {
    const m = new Map<string, RoteiroVideo>();
    for (const n of nichos) {
      const arq = path.join(pasta, "pautas", `${n}.json`);
      if (!existsSync(arq)) continue;
      for (const r of ler<{ analise: Analise }>(arq).analise.roteiros ?? []) m.set(`${prefixo}-${hash(`${n}|${r.id}`)}`, r);
    }
    return m;
  };
  const rot10 = roteirosDe(PASTA_R10, "r10");
  const rot13 = roteirosDe(PASTA, "r13");
  const porNicho = nichos.map((n) => {
    const a = r10Todos.filter((x) => x.nicho === n);
    const b = r13Todos.filter((x) => x.nicho === n);
    const ganchos = (xs: { item: ItemNota }[]) => xs.map((x) => palavras(x.item.post?.gancho ?? x.item.roteiro?.gancho ?? "")).join("/");
    return {
      nicho: n,
      r10: { formatos: a.map((x) => x.item.formato).join(", "), palavras_dos_ganchos: ganchos(a) },
      r13: { formatos: b.map((x) => x.item.formato).join(", "), palavras_dos_ganchos: ganchos(b), com_origem: b.filter((x) => x.post?.viral_origem || x.roteiro?.viral_origem).length, capas: b.filter((x) => x.post).map((x) => x.layout).join(", ") },
    };
  });
  const { pautas, logs } = existsSync(PAUTAS) ? pautasDoArquivo(PAUTAS) : { pautas: [], logs: {} };
  const cadeia = pautas.length ? await parteB(pautas, logs) : null;
  const r = {
    r10: {
      medidas_20: await r10.medir(r10Esc.map((x) => x.item), fontes),
      portao_20: await r10.medirPeloPortao(r10Esc.map((x) => x.item), fontes),
      regua_20: regua(comoRegua(r10Esc, rot10)),
      regua_todas: regua(comoRegua(r10Todos, rot10)),
      custo: { usd_por_peca: r10Todos.reduce((s, x) => s + x.usdPorPost, 0) / Math.max(1, r10Todos.length), s_por_peca: r10Todos.reduce((s, x) => s + x.msPorPost, 0) / Math.max(1, r10Todos.length) / 1000 },
    },
    r13: {
      medidas_20: await r10.medir(r13Esc.map((x) => x.item), fontes),
      portao_20: await r10.medirPeloPortao(r13Esc.map((x) => x.item), fontes),
      regua_20: regua(comoRegua(r13Esc, rot13)),
      regua_todas: regua(comoRegua(r13Todos, rot13)),
      custo: { usd_por_peca: r13Todos.reduce((s, x) => s + x.usdPorPost, 0) / Math.max(1, r13Todos.length), s_por_peca: r13Todos.reduce((s, x) => s + x.msPorPost, 0) / Math.max(1, r13Todos.length) / 1000 },
      cadeia: cadeia
        ? {
            posts_com_origem: `${cadeia.posts.filter((x) => x.tem_origem).length}/${cadeia.posts.length}`,
            roteiros_com_origem: `${cadeia.roteiros.filter((x) => x.tem_origem).length}/${cadeia.roteiros.length}`,
            formato_bate: `${cadeia.posts.filter((x) => x.formato_bate).length}/${cadeia.posts.filter((x) => x.formato_bate !== null).length}`,
            laminas_bate: `${cadeia.posts.filter((x) => x.laminas_bate).length}/${cadeia.posts.filter((x) => x.laminas_bate !== null).length}`,
            molde_bate: `${cadeia.posts.filter((x) => x.molde_bate).length}/${cadeia.posts.filter((x) => x.molde_bate !== null).length}`,
            gancho_bate: `${cadeia.posts.filter((x) => x.gancho_bate).length}/${cadeia.posts.filter((x) => x.gancho_bate !== null).length}`,
            nomes_entre_marcas: cadeia.entre_marcas.nomes,
            cenarios_entre_marcas: cadeia.entre_marcas.cenarios,
            sem_viral_origem_no_log: cadeia.lotes.flatMap((l) => l.sem_viral_origem_log.map((x) => `${l.pauta}: ${x}`)),
          }
        : null,
    },
    por_nicho: porNicho,
  };
  gravar(path.join(PASTA, "comparacao.json"), r);
  console.log(JSON.stringify(r, null, 1));
}

// ---------- Arquivo para o /admin/notas (sem IA; sobe as imagens ao R2) ----------

async function arquivoDasNotas(nichos: string[]) {
  const { r2 } = await import("@/lib/video/r2");
  const { viraisPorId } = await import("./r13-auditoria-cadeia");
  const cliente = r2();
  if (!cliente) throw new Error("Falta o R2 (as fotos das notas vêm de lá).");
  const lista = escolhidos(nichos);
  const origemDe = (x: (typeof lista)[number]) => x.post?.viral_origem ?? x.roteiro?.viral_origem;
  const virais = await viraisPorId(lista.flatMap((x) => (origemDe(x) ? [origemDe(x)!.id] : [])));
  const itens: ItemNota[] = [];
  const fontes: Record<string, { origem: string; forca: number; controle: boolean }> = {};
  const pendentes: { key: string; arquivo: string; erro: string }[] = [];
  for (const x of lista) {
    const { _imagem, _fotoKit, ...item } = x.item;
    void _fotoKit;
    if (item.arte && _imagem && existsSync(_imagem)) {
      const key = `qualidade/r14/${NOME_PASTA}/${path.basename(path.dirname(_imagem))}-${path.basename(_imagem)}`;
      try {
        if ((await cliente.tamanho(key)) === null) await cliente.gravar(key, readFileSync(_imagem), "image/jpeg");
      } catch (e) {
        pendentes.push({ key, arquivo: path.relative(RAIZ, _imagem), erro: e instanceof Error ? e.message : "erro" });
      }
      item.arte = { ...item.arte, foto: `r2:${key}` };
    } else if (item.arte) {
      const { foto, ...resto } = item.arte;
      void foto;
      item.arte = resto;
    }
    // R14: a imagem de cada lâmina e o avatar de teste do autor sobem ao R2 e entram no post da arte como "r2:<chave>"
    // (a rota das notas assina; a arte lê fotos_laminas e autor.foto).
    if (item.arte && x.post) {
      const pauta = ler<PautaGerada>(path.join(PAUTAS, `${x.nicho}.json`));
      const subir = async (arq: string, nome: string) => {
        const key = `qualidade/r14/${NOME_PASTA}/${x.item.id}-${nome}${path.extname(arq) || ".jpg"}`;
        try {
          if ((await cliente.tamanho(key)) === null) await cliente.gravar(key, readFileSync(arq), "image/jpeg");
          return `r2:${key}`;
        } catch (e) {
          pendentes.push({ key, arquivo: path.relative(RAIZ, arq), erro: e instanceof Error ? e.message : "erro" });
          return null;
        }
      };
      const fl: Record<string, string> = {};
      for (const [k, arq] of Object.entries(pauta.fotosLaminas?.[x.post.id] ?? {})) {
        if (!existsSync(arq)) continue;
        const r = await subir(arq, `l${k}`);
        if (r) fl[k] = r;
      }
      const postArte = item.arte.post as typeof item.arte.post & { fotos_laminas?: Record<string, string>; autor?: { nome: string; arroba?: string; foto?: string } };
      let autor = postArte.autor;
      const autorPost = (x.post as PostGerado & { autor?: { nome: string; arroba?: string; foto?: string; selo?: boolean } }).autor ?? (await autorPelaPrimeiraPessoa(x.post, x.nicho));
      if (autorPost) {
        const { autorDaAmostra } = await import("./r14-avatar-amostra");
        const teste = await autorDaAmostra(x.nicho);
        const foto = teste ? await subir(teste.foto, "autor") : null;
        autor = { ...autorPost, ...(foto ? { foto } : {}) };
      }
      item.arte = { ...item.arte, post: { ...postArte, ...(Object.keys(fl).length ? { fotos_laminas: fl } : {}), ...(autor ? { autor } : {}) } as typeof item.arte.post };
    }
    // A receita do viral de origem, do banco (o /admin/notas mostra gancho, mecanismo e lâminas ao lado da peça).
    const v = origemDe(x) ? virais.get(origemDe(x)!.id) : undefined;
    const comReceita = v?.receita ? { ...item, viral_receita: { texto_gancho: v.texto_gancho, mecanismo: v.receita.mecanismo, laminas: v.receita.laminas } } : item;
    itens.push(comReceita);
    fontes[item.id] = { origem: `r14-amostra:${x.nicho}${x.kit ? ":kit" : ""}${x.post?.viral_origem ? `:viral:${x.post.viral_origem.id}` : x.roteiro?.viral_origem ? `:reels:${x.roteiro.viral_origem.id}` : ":sem-viral"}`, forca: 7, controle: false };
  }
  const versao = `r14-${hash(itens.map((i) => i.id).sort().join(","), 8)}`;
  const amostra = { versao, criado_em: new Date().toISOString().slice(0, 10), descricao: `${itens.length} peças do motor da Rodada 14 (estrutura do viral + identidade da marca, humanização) para ${nichos.length} founders fictícios, as mesmas vagas da r13. Montado por scripts/r14-amostra.ts --notas.`, itens, fontes };
  gravar(NOTAS, amostra);
  gravar(path.join(PASTA, "r2-pendentes.json"), pendentes);
  console.log(`amostra ${versao}: ${itens.length} itens, ${itens.filter((i) => i.arte?.foto).length} com foto, ${itens.filter((i) => "viral_receita" in i).length} com a receita do viral, ${pendentes.length} ainda sem subir ao R2${pendentes.length ? ` (${pendentes[0].erro})` : ""}`);
  if (tem("--ativar")) {
    copyFileSync(NOTAS, NOTAS_ATIVAS);
    console.log(`ativa: ${path.relative(RAIZ, NOTAS_ATIVAS)} agora é a ${versao} (a r10 segue em ${path.relative(RAIZ, path.join(PASTA_R10, "amostra-notas-r10.json"))})`);
  } else console.log(`para o /admin/notas mostrar a r13 no deploy: rode de novo com --ativar (copia para ${path.relative(RAIZ, NOTAS_ATIVAS)})`);
}

// ---------- Linha de comando ----------

async function principal() {
  carregarEnv();
  // --nicho X: um founder só (a pauta de verificação depois da generalização do motor), com --pasta própria.
  const nichos = opc("--nicho") ? [String(opc("--nicho"))] : NICHOS_R14;
  // O --preparar soma um founder fictício de nicho "outro" (fora dos 45), para provar que ele também recebe origem.
  if (tem("--preparar")) return preparar([...nichos, ...(tem("--sem-outro") ? [] : ["outro"])]);
  if (tem("--gerar")) return gerar(nichos);
  if (tem("--escolher")) return escolher(nichos);
  if (tem("--imagens")) return imagens(nichos);
  if (tem("--render")) return render(nichos);
  if (tem("--imagens-r15")) return imagensR15(String(opc("--imagens-r15")).split(","));
  if (tem("--comparar")) return comparar(nichos);
  if (tem("--notas")) return arquivoDasNotas(nichos);
  throw new Error("Use --gerar --liberado, --escolher, --imagens, --render ou --notas [--ativar].");
}

if (/r14-amostra\.ts$/.test(argv[1] ?? ""))
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
