// Amostra da Rodada 13 (Prisma): a única volta paga de verificação de "cada post nasce de um viral real". Os mesmos 12
// founders fictícios e o mesmo kit da r10 (scripts/r10-amostra.ts, saídas em data/qualidade/r10/amostra-v3/), para
// comparar nicho a nicho; o motor do ar como na r10 (Sonnet 5.5 esforço baixo, motor paralelo, radar real lido do
// banco de produção).
//
// Fases (cada uma pula o que já está pronto; só --gerar e --capas gastam):
//   --preparar        sem IA: monta as entradas, confere com os schemas e SIMULA a pauta em código (pautaDoLote +
//                     escolherOrigens, o mesmo código do motor): qual viral cada post e roteiro vai receber, e o custo.
//                     Grava data/qualidade/r13/amostra/simulacao.json (a auditoria da cadeia lê). É a escolha
//                     determinística: o casamento empresa x viral (IA) só roda no --gerar. Soma um founder fictício de
//                     nicho "outro" (data/qualidade/founders-ficticios/outro.json; --sem-outro tira).
//   --gerar --liberado   IA: uma pauta por founder (analisar(), o motor escolhe os formatos pelo viral, com o casamento
//                     empresa x viral). Guarda pauta, custo, tempo e o log (inclusive sem_viral_origem e "casamento: N de
//                     M vagas pela IA"). Teto do script: US$ 6 (--teto muda).
//   --escolher        sem IA: 20 peças com variedade de formato e de capa (layout do viral), 3 roteiros e pelo menos 1
//                     print se o motor gerou; no máximo 2 por founder, alternando com kit e sem kit.
//   --capas           IA (gpt-image-2 low, como no app): capa ilustrativa só nas escolhidas com capa e sem foto.
//   --render          sem IA: as artes em PNG em data/qualidade/r13/amostra/artes/ (moldes da branch, capa pelo viral).
//   --comparar        sem IA: r10 x r13 com as medidas da r10 (medir e portão) e as da régua do Bruno
//                     (scripts/r13-medidas.ts), nicho a nicho; e a auditoria da cadeia nas 12 pautas.
//   --notas           sem IA: data/qualidade/r13/amostra-notas-r13.json no formato do /admin/notas (versão r13-<hash>),
//                     com arte.post.viral_origem e viral_receita vindos do banco; sobe as fotos ao R2.
//                     --ativar copia para data/qualidade/amostra-notas.json (a amostra que o /admin/notas mostra; a
//                     r10 continua em data/qualidade/r10/amostra-v3/amostra-notas-r10.json). Só no deploy da r13.
//
//   npx tsx --tsconfig tsconfig.json scripts/r13-amostra.ts --preparar
// Custo no custos_ia como prova:r13-amostra (o livro tira o nome do script).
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
const BASE_R13 = path.join(RAIZ, "data/qualidade/r13");
const PASTA = path.join(BASE_R13, NOME_PASTA);
const PAUTAS = path.join(PASTA, "pautas");
const ARTES = path.join(PASTA, "artes");
const ESCOLHA = path.join(PASTA, "escolhidos.json");
const SIMULACAO = path.join(PASTA, "simulacao.json");
const NOTAS = path.join(BASE_R13, "amostra-notas-r13.json");
const NOTAS_ATIVAS = path.join(RAIZ, "data/qualidade/amostra-notas.json");
/** A volta da r10 que serve de base (a 3ª, a que foi para o /admin/notas). */
const PASTA_R10 = path.join(RAIZ, "data/qualidade/r10/amostra-v3");
const GASTO = path.join(BASE_R13, "gasto.json");
const TETO_USD = process.argv.includes("--teto") ? Number(process.argv[process.argv.indexOf("--teto") + 1]) : 6;
/**
 * Pauta (4 posts e 2 roteiros): US$ 0,31 na 3ª volta da r10; o bloco VIRAL DE ORIGEM alonga o pedido de cada peça e o
 * casamento empresa x viral soma ~US$ 0,02 (uma chamada de ~5 mil tokens de entrada e ~700 de saída no Sonnet 5.5).
 */
const PASSO_USD = { pauta: 0.42, capa: 0.04 };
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
}

async function gerar(nichos: string[]) {
  if (!tem("--liberado")) throw new Error("A geração gasta: rode com --liberado quando o Maestro autorizar.");
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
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
          quantidade: QUANTIDADE, preferencias: pref, forcarNovo: true, antecipada: true, identificadores: [`prova:r13-amostra:${n}`], email: null,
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
  const id = `r13-${hash(`${p.nicho}|${post.id}`)}`;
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
      } as NonNullable<ItemNota["arte"]>["post"],
      brand: { nome: a.brand.nome, dominio: a.brand.dominio, url: a.brand.url, logo: null, handles: {}, paleta: { primaria: a.brand.paleta.primaria, secundaria: a.brand.paleta.secundaria, destaque: a.brand.paleta.destaque, fundo: a.brand.paleta.fundo, texto: a.brand.paleta.texto }, fontes: { titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } },
      ...(fotoKit ? { foto: `kit:${fotoKit.caminho}` } : p.capas?.[post.id] ? { foto: `capa:${p.capas[post.id]}` } : {}),
    },
    _imagem: fotoKit ? path.join(KIT, p.nicho, path.basename(fotoKit.caminho)) : p.capas?.[post.id]?.replace(/^local:/, "") ?? null,
    _fotoKit: fotoKit?.analise.descricao ?? null,
  };
}

function itemDoRoteiro(p: PautaGerada, r: RoteiroVideo): ItemR13 {
  const id = `r13-${hash(`${p.nicho}|${r.id}`)}`;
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

function escolher(nichos: string[]) {
  const todos = todosOsItens(nichos);
  if (!todos.length) throw new Error("Nenhuma pauta gerada ainda (--gerar).");
  const lista = escolherVariado(todos.map((x) => ({ ...x, temOrigem: !!(x.post?.viral_origem ?? x.roteiro?.viral_origem) })));
  const faltas = [
    ...(lista.length < ALVO ? [`${lista.length} de ${ALVO} peças`] : []),
    ...(!todos.some((x) => x.item.formato === "print-tweet") ? ["o motor não gerou print (nenhum viral de print no lote)"] : []),
  ];
  gravar(ESCOLHA, {
    escolhidos: lista.map((x) => ({ id: x.item.id, nicho: x.nicho, formato: x.item.formato, kit: x.kit, layout: x.layout, viral: x.post?.viral_origem?.id ?? x.roteiro?.viral_origem?.id ?? null })),
    faltas,
    formatos_gerados: contar(todos.map((x) => x.item.formato)),
    formatos_escolhidos: contar(lista.map((x) => x.item.formato)),
    layouts_escolhidos: contar(lista.map((x) => x.layout)),
  });
  console.log(`${lista.length} escolhidos (com kit ${lista.filter((x) => x.kit).length}); formatos ${JSON.stringify(contar(lista.map((x) => x.item.formato)))}; capas ${JSON.stringify(contar(lista.map((x) => x.layout)))}; faltas: ${faltas.join("; ") || "nenhuma"}`);
}

function escolhidos(nichos: string[]): Escolhido[] {
  const ids = new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id));
  return todosOsItens(nichos).filter((x) => ids.has(x.item.id));
}

// ---------- Capas (IA): como o app, só na escolhida com capa e sem foto ----------

async function capas(nichos: string[]) {
  const { criarImagemDoPost } = await import("@/lib/imagem");
  const { aceitaFoto } = await import("@/lib/midias/escolha");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const pastaCapas = path.join(PASTA, "capas");
  if (!existsSync(ESCOLHA)) throw new Error("Rode --escolher antes: as capas saem só nas peças escolhidas.");
  const soEstes = new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id));
  mkdirSync(pastaCapas, { recursive: true });
  const arm = {
    urlPublica: (c: string) => `local:${path.join(pastaCapas, c)}`,
    existe: async (c: string) => existsSync(path.join(pastaCapas, c)),
    subir: async (c: string, bytes: Buffer) => {
      mkdirSync(path.dirname(path.join(pastaCapas, c)), { recursive: true });
      writeFileSync(path.join(pastaCapas, c), bytes);
    },
  };
  for (const n of nichos) {
    const arq = path.join(PAUTAS, `${n}.json`);
    if (!existsSync(arq)) continue;
    const p = ler<PautaGerada>(arq);
    p.capas ??= {};
    const f = founder(n);
    for (const post of p.analise.posts) {
      if (!soEstes.has(`r13-${hash(`${n}|${post.id}`)}`)) continue;
      if (p.capas[post.id] || post.midia_id || !aceitaFoto(post) || post.template === "bastidor") continue;
      if (gastoDaVolta() + PASSO_USD.capa > TETO_USD) return console.log("Parei: teto da amostra.");
      try {
        const { valor, dolares } = await medirCusto(() => criarImagemDoPost({ post, brand: p.analise.brand, contexto: { nicho: p.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio } }, { armazenamento: arm as never, pasta: n }));
        somarGasto(dolares);
        p.capas[post.id] = valor.url;
        gravar(arq, p);
      } catch (e) {
        console.error(`${n} capa ${post.id} falhou: ${e instanceof Error ? e.message : "erro"}`);
      }
    }
  }
  console.log(`gasto desta volta: US$ ${gastoDaVolta().toFixed(3)} de ${TETO_USD}`);
}

// ---------- Render (sem IA) ----------

async function render(nichos: string[]) {
  const { createElement } = await import("react");
  const { ImageResponse } = await import("next/og");
  const { Arte, totalDeImagens } = await import("@/lib/render/templates");
  const { temaDaMarca, TAMANHOS, tamanhoPadrao } = await import("@/lib/render/tema");
  const { fontesDaMarca } = await import("@/lib/render/fonts");
  mkdirSync(ARTES, { recursive: true });
  for (const x of escolhidos(nichos)) {
    if (!x.post || !x.item.arte) continue;
    const post = x.post;
    const brand = { ...x.item.arte.brand, paleta: { ...x.item.arte.brand.paleta, todas: [] } } as never;
    const foto = x.item._imagem && existsSync(x.item._imagem) ? `data:image/jpeg;base64,${readFileSync(x.item._imagem).toString("base64")}` : null;
    const fonts = await fontesDaMarca(x.item.arte.brand.fontes.titulo, x.item.arte.brand.fontes.corpo, "");
    const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho")];
    for (let s = 0; s < totalDeImagens(post.template, post); s++) {
      const arq = path.join(ARTES, `${x.item.id}-s${s + 1}.png`);
      if (existsSync(arq)) continue;
      const props = { post, template: post.template, slide: s, brand, tema: temaDaMarca(brand), w, h, logo: null, foto: s === 0 ? foto : null };
      writeFileSync(arq, Buffer.from(await new ImageResponse(createElement(Arte as never, props as never), { width: w, height: h, fonts }).arrayBuffer()));
    }
  }
  console.log(`artes em ${path.relative(RAIZ, ARTES)}`);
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
      const key = `qualidade/r13/${NOME_PASTA}/${path.basename(path.dirname(_imagem))}-${path.basename(_imagem)}`;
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
    // A receita do viral de origem, do banco (o /admin/notas mostra gancho, mecanismo e lâminas ao lado da peça).
    const v = origemDe(x) ? virais.get(origemDe(x)!.id) : undefined;
    const comReceita = v?.receita ? { ...item, viral_receita: { texto_gancho: v.texto_gancho, mecanismo: v.receita.mecanismo, laminas: v.receita.laminas } } : item;
    itens.push(comReceita);
    fontes[item.id] = { origem: `r13-amostra:${x.nicho}${x.kit ? ":kit" : ""}${x.post?.viral_origem ? `:viral:${x.post.viral_origem.id}` : x.roteiro?.viral_origem ? `:reels:${x.roteiro.viral_origem.id}` : ":sem-viral"}`, forca: 7, controle: false };
  }
  const versao = `r13-${hash(itens.map((i) => i.id).sort().join(","), 8)}`;
  const amostra = { versao, criado_em: new Date().toISOString().slice(0, 10), descricao: `${itens.length} peças do motor da Rodada 13 (cada post nasce de um viral real) para ${nichos.length} founders fictícios, os mesmos da r10. Montado por scripts/r13-amostra.ts --notas.`, itens, fontes };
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
  const nichos = opc("--nicho") ? [String(opc("--nicho"))] : foundersDaAmostra(Number(opc("--founders")) || 12);
  // O --preparar soma um founder fictício de nicho "outro" (fora dos 45), para provar que ele também recebe origem.
  if (tem("--preparar")) return preparar([...nichos, ...(tem("--sem-outro") ? [] : ["outro"])]);
  if (tem("--gerar")) return gerar(nichos);
  if (tem("--escolher")) return escolher(nichos);
  if (tem("--capas")) return capas(nichos);
  if (tem("--render")) return render(nichos);
  if (tem("--comparar")) return comparar(nichos);
  if (tem("--notas")) return arquivoDasNotas(nichos);
  throw new Error("Use --preparar, --gerar --liberado, --escolher, --capas, --render, --comparar ou --notas [--ativar].");
}

if (/r13-amostra\.ts$/.test(argv[1] ?? ""))
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
