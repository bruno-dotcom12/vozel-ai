// Rodada 16, Fase 2 (docs/rodada-16/pedido-fase2-forja.md, item 8; Forja): cópia de scripts/r15c-amostra.ts para as 8
// vagas da R16 (pets, fitness, erva, imobiliário, fio da fintech, roteiro SaaS, alimentação e advocacia), com o motor
// que conta até o fim e vende, em data/qualidade/r16/<pasta>. Gasto no livro da rodada (scripts/r16-gasto.ts, tarefas
// "forja:amostra:..."), com conferirTetoR16("forja", teto, reserva) antes de cada etapa paga. NÃO RODE sem o ok do
// Bruno (o Maestro pede): a geração exige --liberado.
//
//   --so-texto --gerar --liberado [--nichos pets,fitness]  a prova só de texto (sem imagem nem arte): gera a pauta das
//                                      vagas, roda o avaliador em cada peça (só o texto) e grava, em
//                                      data/qualidade/r16/prova-texto/, prova.md (lâminas, papel da causa, legenda,
//                                      origem do caso e as respostas do avaliador) e prova.json.
//   --so-texto --ler                   sem IA: refaz o prova.md a partir do prova.json.
//
// Do r15c-amostra.ts: Rodada 15C, Fase 3 (docs/rodada-15c/pedido-fase3.md, Forja): cópia de scripts/r15-amostra.ts para as MESMAS 10 vagas da
// amostra r15 com tudo da 15B e da 15C ligado (estrategista com "para quem mandaria", cinco arquétipos, régua de texto e
// divisor, CICLO_AVALIADOR=1 com o avaliador novo, tema em alta só com pedido), em data/qualidade/r15c/<pasta>. Gasto no
// livro data/qualidade/r15b/gasto.json (tarefa "r15c-amostra"); teto da Forja: US$ 7. "--tabela" mostra, por vaga, o
// arquétipo, o gancho, a nota, as voltas, as palavras por lâmina e o custo.
//
// Do r15-amostra.ts: Amostra da Rodada 15 (docs/rodada-15-visao-humana.md, F8; pedido da Forja, item 8): as MESMAS 10 vagas da r14
// (VAGAS de scripts/r14-amostra.ts) com os founders fictícios, os concorrentes reais deles no Instagram (F1c,
// data/acervo/concorrentes/<conta>.json) e a cadeia nova do motor: estrategista do lote (Opus 5.5) → escrita (Sonnet
// 5.5) com textos humanos, costura e carrossel de prints. Humanização e editor final seguem desligados. Parte do
// r14-amostra.ts (mesmo fluxo e mesmo formato do /admin/notas), em data/qualidade/r15/<pasta>.
//
//   --gerar --liberado [--nichos a,b]  IA: uma pauta por founder. Teto do script: US$ 8 (--teto). Gasto também em
//                                      data/qualidade/r15/gasto.json ({tarefa, provedor, modelo, dolares, em}).
//   --escolher                         sem IA: uma peça por vaga; grava os pares r14 x r15 do teste cego.
//   --imagens                          IA: capa e lâminas internas (só nas escolhidas).
//   --render                           sem IA: as artes em PNG (data/qualidade/r15/<pasta>/artes/).
//   --notas [--ativar]                 sem IA: data/qualidade/r15/amostra-notas-r15.json no formato do /admin/notas.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ItemNota } from "@/lib/qualidade/notas";
import { ehListaParada } from "@/lib/motor/costura";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise, Nicho, PostGerado } from "@/lib/types";
import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR16, conferirTetoR16, gastoR16 } from "./r16-gasto";
import { MAX_INTERNAS_PADRAO } from "@/lib/imagem/dna";

const RAIZ = process.cwd();
const FICTICIOS = path.join(RAIZ, "data/qualidade/founders-ficticios");
const KIT = path.join(RAIZ, "data/qualidade/r10/kit");
/** --so-texto: a prova só de texto (pets e fitness) em data/qualidade/r16/prova-texto. */
const SO_TEXTO = process.argv.includes("--so-texto");
const NOME_PASTA = process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : SO_TEXTO ? "prova-texto" : "amostra";
const BASE_R13 = path.join(RAIZ, "data/qualidade/r16");
const PASTA = path.join(BASE_R13, NOME_PASTA);
const PAUTAS = path.join(PASTA, "pautas");
/** --artes <pasta>: onde o --render grava (a R15 re-desenha a amostra v1 em data/qualidade/r15/arte/artes). */
const ARTES = process.argv.includes("--artes") ? path.resolve(process.argv[process.argv.indexOf("--artes") + 1]) : path.join(PASTA, "artes");
const ESCOLHA = path.join(PASTA, "escolhidos.json");
const SIMULACAO = path.join(PASTA, "simulacao.json");
const NOTAS = path.join(BASE_R13, "amostra-notas-r16.json");
const NOTAS_ATIVAS = path.join(RAIZ, "data/qualidade/amostra-notas.json");
/** A volta da r10 que serve de base (a 3ª, a que foi para o /admin/notas). */
const PASTA_R10 = path.join(RAIZ, "data/qualidade/r10/amostra-v3");
/** O gasto por volta (Record) fica à parte; o da rodada (lista) é data/qualidade/r16/gasto.json (scripts/r16-gasto.ts). */
const GASTO = path.join(BASE_R13, "amostra-gasto.json");
/** A escolha da r15c (o par r16 x r15c de cada vaga, para o juiz às cegas da Prisma). */
const ESCOLHA_R15 = path.join(RAIZ, "data/qualidade/r15c/amostra/escolhidos.json");
/** A escolha da r14 (para os pares r14 x r15 do teste cego, pela vaga). */
const ESCOLHA_R14 = path.join(RAIZ, "data/qualidade/r14/amostra-v1/escolhidos.json");
/** Teto da Forja na rodada (o livro soma todas as tarefas "forja:"). A Fase 3 diz o valor; sem --teto, US$ 6. */
const TETO_USD = process.argv.includes("--teto") ? Number(process.argv[process.argv.indexOf("--teto") + 1]) : 6;
/**
 * Pauta (4 posts e 2 roteiros): ~US$ 0,6 na r14; a R15 soma o estrategista do lote no Opus 5.5 com raciocínio (~30 mil
 * tokens de entrada e ~10 mil de saída: ~US$ 0,3) e o acervo humano no CONTEXTO (em cache). Estimativa: US$ 0,9.
 */
const PASSO_USD = { pauta: Number(process.env.R15C_PASSO_PAUTA) || 0.85, capa: 0.05 };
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
/** --pular id1,id2: peças que ficam de fora das imagens e da arte nesta volta (a Forja vai regerá-las). */
const PULAR = new Set((opc("--pular") ?? "").split(",").map((x) => x.trim()).filter(Boolean));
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
function somarGasto(usd: number, tarefa = `forja:amostra:${NOME_PASTA}`, modelo = "claude-opus-5-5 + claude-sonnet-5-5", provedor = "anthropic") {
  const g = lerGasto();
  g[NOME_PASTA] = Math.round(((g[NOME_PASTA] ?? 0) + usd) * 1e6) / 1e6;
  gravar(GASTO, g);
  // A regra da equipe (R16): cada chamada paga anotada no livro da rodada, com a tarefa começando por "forja:".
  anotarR16(tarefa.startsWith("forja:") ? tarefa : `forja:${tarefa}`, provedor, modelo, usd);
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

/** O formato de cada vaga nos ids do motor (a imagem única aceita os três formatos de arte só). */
const FORMATOS_DA_VAGA: Record<string, string[]> = {
  carrossel: ["carrossel"],
  "print-tweet": ["print_de_tweet"],
  "bastidor-founder": ["bastidor"],
  "imagem-unica": ["estatico", "citacao", "dado_de_impacto"],
};

/** As peças que as vagas pedem de um founder: quantos posts, em que formatos, e se há roteiro. null com --lote-inteiro. */
export function soDasVagas(nicho: string, tela?: number): { quantidade: number; formatos: never[]; roteiro: boolean } | null {
  if (tem("--lote-inteiro")) return null;
  const vagas = VAGAS.filter((v) => v.nicho === nicho && (tela === undefined || v.tela === tela));
  if (!vagas.length) return null;
  const posts = vagas.filter((v) => v.formato !== "roteiro");
  return {
    quantidade: Math.max(1, posts.length),
    formatos: [...new Set(posts.flatMap((v) => FORMATOS_DA_VAGA[v.formato] ?? ["carrossel"]))] as never[],
    roteiro: vagas.some((v) => v.formato === "roteiro"),
  };
}

async function gerar(nichos: string[]) {
  if (!tem("--liberado")) throw new Error("A geração gasta: rode com --liberado quando o Maestro autorizar.");
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
  // R15 (pedido da Forja, item 7): humanização e editor final desligados; o estrategista do lote ligado (Opus 5.5).
  delete process.env.HUMANIZAR;
  delete process.env.EDITOR_FINAL;
  delete process.env.ESTRATEGISTA;
  delete process.env.ANTHROPIC_MODEL_POSTS;
  // Rodada 15C, Fase 3: o ciclo do avaliador ligado (até 2 voltas); o resto da 15B e da 15C já é o padrão do motor.
  process.env.CICLO_AVALIADOR = "1";
  // Fase 3 (provas de pets: nenhuma reescrita subiu a nota): na amostra o ciclo só avalia e grava a nota (sem reescrita);
  // --com-reescrita volta às 2 voltas.
  if (!tem("--com-reescrita")) process.env.CICLO_VOLTAS = "0";
  process.env.LIMITE_ANALISES_POR_EMAIL = "1000";
  process.env.LIMITE_GLOBAL_DIA = "1000";
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { escolherMidias } = await import("@/lib/midias/escolha");
  const { lerAcervoDaConta } = await import("@/lib/acervo/no-motor");
  // Fase 3 (regerar só as vagas fracas): --vagas 3,11 gera uma pauta por vaga, no formato dela (a vaga de print não
  // divide o lote com a de carrossel do mesmo founder), em pautas/<nicho>-vaga<N>.json; as outras pautas ficam.
  const telas = opc("--vagas") ? String(opc("--vagas")).split(",").map(Number).filter(Boolean) : null;
  const alvos = telas ? VAGAS.filter((v) => telas.includes(v.tela)).map((v) => ({ n: v.nicho, tela: v.tela as number | undefined })) : nichos.map((n) => ({ n, tela: undefined as number | undefined }));
  for (const { n, tela } of alvos) {
    const saida = path.join(PAUTAS, tela ? `${n}-vaga${tela}.json` : `${n}.json`);
    if (existsSync(saida)) continue;
    try {
      conferirTetoR16("forja", TETO_USD, PASSO_USD.pauta);
    } catch (e) {
      console.log(`Parei antes de ${n}: ${e instanceof Error ? e.message : "teto"}`);
      return;
    }
    const f = founder(n);
    const kit = kitDe(n);
    const entrada = await montarEntrada(f);
    const { brand } = entrada;
    // Fase 3 (corte de custo, sem mudar o motor): por founder, só as peças das vagas dele (os posts das vagas, no formato
    // da vaga, e o roteiro só quando há vaga de roteiro). --lote-inteiro volta ao lote de 4 posts e 2 roteiros.
    const daVaga = soDasVagas(n, tela);
    const pref = daVaga ? { ...entrada.pref, formatos_permitidos: daVaga.formatos, grava_video: daVaga.roteiro ? ("sim" as const) : ("nao" as const) } : entrada.pref;
    const quantidade = daVaga?.quantidade ?? QUANTIDADE;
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
    const acervoConta = await lerAcervoDaConta({ chave: contaDoFounder(n) });
    console.log(`${n}: concorrentes ${acervoConta?.concorrentes?.concorrentes.map((c) => `@${c.usuario}`).join(", ") || "nenhum"}`);
    try {
      const r = await medirCusto(() =>
        analisar(brand as never, {
          quantidade, preferencias: pref, forcarNovo: true, antecipada: true, identificadores: [`prova:r16-amostra:${n}${tela ? `:vaga${tela}` : ""}`], email: null,
          // F1c: os concorrentes reais do founder fictício no Instagram (o fictício não tem @ próprio).
          acervoConta,
          memoria: { buscar: async () => memoria as never, marcarUsados: async () => undefined },
          midias: {
            carregar: async () => ({ todas: todas as never, contexto: contexto as never }),
            escolher: async (posts, ts, enviadas) => new Map([...escolherMidias(posts as never, ts, null, enviadas)].map(([p, m]) => [p, m.id])),
            marcarUsadas: async () => undefined,
          },
        }),
      );
      somarGasto(r.dolares, `forja:amostra:${NOME_PASTA}:pauta:${n}${tela ? `:vaga${tela}` : ""}`);
      const p: PautaGerada = { nicho: n, kit: !!kit, analise: r.valor, usd: r.dolares, ms: Date.now() - t0, log };
      gravar(saida, p);
      const semOrigem = log.filter((l) => l.includes("sem_viral_origem"));
      console.log(`${n}${kit ? " (kit)" : ""}: ${r.valor.posts.length} posts (${r.valor.posts.map((x) => `${x.formato}${x.viral_origem ? "" : " SEM ORIGEM"}`).join(", ")}), ${r.valor.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s${semOrigem.length ? ` | ${semOrigem.join(" / ")}` : ""}`);
    } finally {
      console.info = info;
      console.error = erro;
    }
  }
  console.log(`gasto desta volta: US$ ${gastoDaVolta().toFixed(3)}; Forja na R16: US$ ${gastoR16("forja").toFixed(3)} de ${TETO_USD}`);
}

// ---------- Itens no formato das notas ----------

type ItemR13 = ItemNota & { _imagem: string | null; _fotoKit: string | null };

function itemDoPost(p: PautaGerada, post: PostGerado): ItemR13 {
  const id = `r16-${hash(`${p.nicho}|${post.id}`)}`;
  const kit = kitDe(p.nicho);
  const fotoKit = post.midia_id ? midiasDoKit(kit).find((m) => m.id === post.midia_id) ?? null : null;
  const a = p.analise;
  const legenda = post.legendas?.[post.rede_principal] || Object.values(post.legendas ?? {}).find(Boolean) || "";
  return {
    id, tipo: "post", nicho: a.nicho, marca: a.brand.nome, rede: post.rede_principal, formato: post.formato,
    post: { gancho: post.gancho, slides: post.slides, legenda, hashtags: post.hashtags ?? [] },
    // R16 (história verdadeira): de qual item da memória veio o caso (só a página da amostra mostra).
    ...((post as PostGerado & { origem_caso?: unknown }).origem_caso ? { origem_caso: (post as PostGerado & { origem_caso?: unknown }).origem_caso } : {}),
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
  const id = `r16-${hash(`${p.nicho}|${r.id}`)}`;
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
  /** A pauta de onde a peça veio e, na pauta gerada para uma vaga só (--vagas), a vaga. */
  arquivo: string;
  vagaPropria?: number;
}

function todosOsItens(nichos: string[]): Escolhido[] {
  const out: Escolhido[] = [];
  const arquivos = existsSync(PAUTAS) ? readdirSync(PAUTAS) : [];
  for (const [n, a] of nichos.flatMap((n) => arquivos.filter((a) => a === `${n}.json` || new RegExp(`^${n}-vaga\\d+\\.json$`).test(a)).map((a) => [n, a] as const))) {
    const arq = path.join(PAUTAS, a);
    const p = ler<PautaGerada>(arq);
    const pecas = p.analise.posts.length + (p.analise.roteiros?.length ?? 0);
    const vaga = a.match(/-vaga(\d+)\.json$/)?.[1];
    const base = { nicho: n, kit: p.kit, usdPorPost: p.usd / Math.max(1, pecas), msPorPost: p.ms / Math.max(1, pecas), arquivo: arq, ...(vaga ? { vagaPropria: Number(vaga) } : {}) };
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
/**
 * As 8 vagas da R16 (decisão do Bruno, 06/10): 6 antigas, pela tela da r13 (o par com a r15c da mesma tela vai ao juiz
 * às cegas), e 2 nichos que o motor nunca usou na amostra (alimentação e advocacia, telas 21 e 22, sem par anterior),
 * para provar que as regras são gerais. O roteiro SaaS é da Lente no motor; a vaga fica na lista.
 */
export const VAGAS: { tela: number; r13: string | null; nicho: string; formato: string; formato_antes?: string }[] = [
  { tela: 15, r13: "r13-dd6177f5c8", nicho: "pets", formato: "carrossel" },
  // Decisão do Bruno (06/10, cartões 50 e 90: "poderia contar uma história e no final essa frase"): a vaga da fitness
  // passa a carrossel (a história de quem passou pela cena em poucas lâminas e a frase de impacto fechando sobre foto).
  // Só a vaga da amostra muda; o motor não força forma por nicho. A página e o juiz avisam a mudança (formato_antes).
  { tela: 13, r13: "r13-fac11b2b6a", nicho: "fitness", formato: "carrossel", formato_antes: "imagem-unica" },
  { tela: 7, r13: "r13-7db846401d", nicho: "ecommerce-dtc", formato: "carrossel" },
  { tela: 20, r13: "r13-20f1cd1608", nicho: "imobiliario", formato: "carrossel" },
  { tela: 3, r13: "r13-bd69c202ba", nicho: "fintech", formato: "print-tweet" },
  { tela: 2, r13: "r13-41b9278452", nicho: "saas-b2b", formato: "roteiro" },
  { tela: 21, r13: null, nicho: "alimentacao", formato: "carrossel" },
  { tela: 22, r13: null, nicho: "advocacia", formato: "carrossel" },
];
/** A prova só de texto (decisão do Bruno): pets e fitness. */
export const NICHOS_PROVA_TEXTO = ["pets", "fitness"];
export const NICHOS_R14 = [...new Set(VAGAS.map((v) => v.nicho))];

/** A peça da r14 que o Bruno avaliou em cada vaga (amostra r14-44d09aea), pela tela. */
function r14DaVaga(tela: number): string | null {
  if (!existsSync(ESCOLHA_R14)) return null;
  return ler<{ escolhidos: { id: string; tela_r13: number }[] }>(ESCOLHA_R14).escolhidos.find((x) => x.tela_r13 === tela)?.id ?? null;
}

/** A pasta dos concorrentes do founder fictício (data/acervo/concorrentes/<conta>.json diz o nicho na descrição). */
function contaDoFounder(nicho: string): string | null {
  const pasta = path.join(RAIZ, "data/acervo/concorrentes");
  for (const a of readdirSync(pasta).filter((x) => x.endsWith(".json") && x !== "escolhidos.json")) {
    const d = ler<{ conta?: string; descricao?: string }>(path.join(pasta, a));
    if (d.descricao && new RegExp(`fictícia da amostra, ${nicho.replace(/[-]/g, "\\-")}\\)`).test(d.descricao)) return d.conta ?? a.replace(/\.json$/, "");
  }
  return null;
}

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
    // A pauta gerada para esta vaga (--vagas) manda; a de outra vaga só serve à vaga dela.
    const propria = todos.filter((x) => x.vagaPropria === v.tela && !usados.has(x.item.id));
    const doFounder = propria.length ? propria : todos.filter((x) => x.nicho === v.nicho && x.vagaPropria === undefined && !usados.has(x.item.id));
    const ehRoteiro = v.formato === "roteiro";
    const mesmoTipo = doFounder.filter((x) => (ehRoteiro ? !!x.roteiro : !!x.post));
    const viralDe = (y: Escolhido) => y.post?.viral_origem?.id ?? y.roteiro?.viral_origem?.id ?? null;
    // Com origem primeiro; entre eles, o viral que ainda não está na amostra (variedade: o mesmo viral em 3 vagas
    // deixaria 3 peças com a mesma estrutura).
    // Últimos consertos da R15 (o Bruno reprova passo a passo estático): no mesmo formato, história e caso ganham de lista
    // parada; depois, com origem primeiro e o viral que ainda não está na amostra.
    const ehLista = (y: Escolhido) => Number(!!y.post && ehListaParada(y.post));
    const comOrigem = (xs: Escolhido[]) =>
      [...xs].sort((a, b) => ehLista(a) - ehLista(b) || Number(!!viralDe(b)) - Number(!!viralDe(a)) || Number(virais.has(viralDe(a) ?? "")) - Number(virais.has(viralDe(b) ?? "")));
    // A vaga de print-tweet (comentário 3 do Bruno) aceita o print de outro founder quando o da vaga não fez um.
    const deOutro = v.formato === "print-tweet" ? todos.filter((y) => y.item.formato === "print-tweet" && !usados.has(y.item.id)) : [];
    // R15: a vaga de print-tweet aceita o carrossel de prints (fio) do mesmo founder, o formato novo pedido pelo Bruno.
    const ehFio = (y: Escolhido) => !!(y.post as (PostGerado & { fio?: boolean }) | undefined)?.fio;
    const fioDaVaga = v.formato === "print-tweet" ? mesmoTipo.filter(ehFio) : [];
    const x = comOrigem(fioDaVaga)[0] ?? comOrigem(mesmoTipo.filter((y) => y.item.formato === v.formato && !ehFio(y)))[0] ?? comOrigem(deOutro)[0] ?? comOrigem(mesmoTipo)[0];
    if (!x) {
      faltas.push(`vaga ${v.tela} (${v.nicho}, ${v.formato}): o founder não tem peça desse tipo`);
      continue;
    }
    const bastidorCurto = v.formato === "bastidor-founder" && (x.post as (PostGerado & { formato_motor?: string }) | undefined)?.formato_motor === "bastidor";
    if (x.item.formato !== v.formato && !(v.formato === "print-tweet" && ehFio(x)) && !bastidorCurto) faltas.push(`vaga ${v.tela}: o motor não fez ${v.formato} para ${v.nicho}; foi ${x.item.formato} (pelo viral)`);
    usados.add(x.item.id);
    if (viralDe(x)) virais.add(viralDe(x)!);
    if (x.nicho !== v.nicho) faltas.push(`vaga ${v.tela}: o print veio de ${x.nicho} (o founder da vaga não fez print)`);
    lista.push({ ...x, vaga: v });
  }
  gravar(ESCOLHA, {
    escolhidos: lista.map((x) => ({
      id: x.item.id, tela_r13: x.vaga.tela, r13: x.vaga.r13,
      // A mudança de formato em relação à r15c (a página e o juiz avisam).
      ...(x.vaga.formato_antes ? { formato_antes: x.vaga.formato_antes } : {}), r14: r14DaVaga(x.vaga.tela), r15: r15DaVaga(x.vaga.tela), nicho: x.nicho, formato: x.item.formato,
      fio: !!(x.post as (PostGerado & { fio?: boolean }) | undefined)?.fio, layout: x.layout, viral: x.post?.viral_origem?.id ?? x.roteiro?.viral_origem?.id ?? null,
      // Rodada 15C, Fase 3: por peça, o gancho, o arquétipo e a avaliação do ciclo. R16: a origem do caso.
      origem_caso: (x.post as (PostGerado & { origem_caso?: unknown }) | undefined)?.origem_caso ?? null,
      gancho: x.post?.gancho ?? x.roteiro?.gancho ?? "",
      arquetipo: x.post?.arquetipo ?? (x.roteiro as (RoteiroVideo & { arquetipo?: string }) | undefined)?.arquetipo ?? null,
      avaliacao: x.post?.avaliacao ?? null,
    })),
    faltas,
    formatos_gerados: contar(todos.map((x) => x.item.formato)),
  });
  // Os pares do juiz às cegas da Fase 3: a peça da r15 de cada vaga contra a nova (r15c).
  gravar(path.join(PASTA, "pares.json"), lista.flatMap((x) => (r15DaVaga(x.vaga.tela) ? [[r15DaVaga(x.vaga.tela), x.item.id]] : [])));
  console.log(`${lista.length} escolhidos; formatos ${JSON.stringify(contar(lista.map((x) => x.item.formato)))}; faltas: ${faltas.join("; ") || "nenhuma"}`);
}

/** A peça da r15 de cada vaga (amostra final da r15), pela tela. */
function r15DaVaga(tela: number): string | null {
  if (!existsSync(ESCOLHA_R15)) return null;
  return ler<{ escolhidos: { id: string; tela_r13: number }[] }>(ESCOLHA_R15).escolhidos.find((x) => x.tela_r13 === tela)?.id ?? null;
}

/**
 * A tabela da Fase 3 (sem IA): por vaga, o arquétipo, o gancho, a nota do ciclo, as voltas, as palavras de corpo por
 * lâmina e o custo e o tempo da pauta do founder. Grava data/qualidade/r15c/<pasta>/tabela.json.
 */
async function tabela() {
  const { palavrasDe } = await import("@/lib/qualidade/medidas");
  const esc = ler<{ escolhidos: { id: string; tela_r13: number; nicho: string; formato: string }[] }>(ESCOLHA).escolhidos;
  const todos = todosOsItens([...new Set(esc.map((e) => e.nicho))]);
  const linhas = esc.map((e) => {
    const x = todos.find((t) => t.item.id === e.id)!;
    const pauta = ler<PautaGerada>(x.arquivo);
    const corpo = x.post ? x.post.slides.map((sl) => palavrasDe(sl.texto ?? "").length) : (x.roteiro?.cenas ?? []).map((c) => palavrasDe(c.fala).length);
    return {
      vaga: e.tela_r13, nicho: e.nicho, formato: e.formato,
      arquetipo: x.post?.arquetipo ?? (x.roteiro as (RoteiroVideo & { arquetipo?: string }) | undefined)?.arquetipo ?? null,
      gancho: (x.post?.gancho ?? x.roteiro?.gancho ?? "").replace(/\n/g, " / "),
      nota: x.post?.avaliacao?.nota ?? null, voltas: x.post?.avaliacao?.voltas ?? null, portao: x.post?.avaliacao?.portao?.map((q) => q.regra) ?? [],
      aviso: x.post?.avaliacao?.aviso ?? null, palavras_por_lamina: corpo, laminas: x.post?.slides.length ?? null,
      usd_pauta: Math.round(pauta.usd * 1000) / 1000, s_pauta: Math.round(pauta.ms / 1000),
    };
  });
  gravar(path.join(PASTA, "tabela.json"), { gerado_em: new Date().toISOString(), linhas });
  for (const l of linhas) console.log(`${l.vaga} | ${l.nicho} | ${l.formato} | ${l.arquetipo ?? "-"} | ${l.gancho} | nota ${l.nota ?? "-"} | voltas ${l.voltas ?? "-"}${l.portao.length ? ` | portão ${l.portao.join(",")}` : ""} | corpo ${JSON.stringify(l.palavras_por_lamina)} | pauta US$ ${l.usd_pauta}, ${l.s_pauta} s`);
}

function escolhidos(nichos: string[]): Escolhido[] {
  const ids = new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id));
  return todosOsItens(nichos).filter((x) => ids.has(x.item.id));
}

// ---------- Imagens (IA): capa e internas pelo DNA, como o app faz agora (criarImagensDoPost) ----------
// Esta função é da Vitral (combinado com a Forja nos consertos da Fase 2): o gasto das imagens é "vitral:...".

/**
 * Auditoria da Fase 2, M5: as imagens da amostra conferem o teto no livro único da rodada (scripts/r16-gasto.ts) antes de
 * cada post, com o prefixo próprio (o teto das imagens, --teto-imagens, à parte do texto da Forja), e o gasto de cada
 * post vai para o livro, também quando a geração falha depois de já ter pago imagens (antes o erro levava o gasto junto).
 */
export const PREFIXO_IMAGENS_AMOSTRA = "vitral:amostra:imagens";
/**
 * O que cada peça custou, medido na Fase 2 (data/qualidade/r16/gente-na-foto: gente-fintech.json e calibragem.json): a
 * capa gpt-image-2 medium (~540 de entrada e ~1.510 de saída), a interna low (~158 de saída), a conferência do Gemini
 * Flash e a chamada das cenas (Sonnet). Capa, 3 internas, 4 conferências e as cenas deram US$ 0,117.
 */
export const CUSTO_MEDIDO_IMAGENS = { capaMedium: 0.063, internaLow: 0.009, conferencia: 0.003, cenas: 0.015 } as const;
const FOLGA_DA_RESERVA = 1.25;
/**
 * Auditoria curta (R16): a reserva de um post no pior caso, medida com as segundas chances (cena e cara de IA): capa e
 * todas as internas recusadas uma vez (duas gerações e duas conferências cada) e as cenas, mais 25% de folga para a
 * variação de tokens. Com 5 internas (o padrão), uns US$ 0,33; a reserva fixa de US$ 0,30 ficava abaixo.
 */
export function reservaDoPost(internas: number): number {
  const c = CUSTO_MEDIDO_IMAGENS;
  const pior = 2 * (c.capaMedium + internas * c.internaLow) + 2 * (1 + internas) * c.conferencia + c.cenas;
  return Math.round(pior * FOLGA_DA_RESERVA * 1000) / 1000;
}
/** A reserva com o teto padrão de internas (o laço usa a do teto de verdade, IMAGEM_INTERNAS_MAX). */
export const RESERVA_IMAGENS_POST = reservaDoPost(MAX_INTERNAS_PADRAO);

interface DepsTeto {
  conferir: (prefixo: string, teto: number, reserva: number) => void;
  anotar: (tarefa: string, provedor: string, modelo: string, dolares: number) => void;
  medir: <T>(fn: () => Promise<T>) => Promise<{ valor: T; dolares: number }>;
}

export async function gerarNoTeto<T>(nicho: string, teto: number, gerar: () => Promise<T>, d: DepsTeto, reserva = RESERVA_IMAGENS_POST): Promise<{ valor?: T; erro?: unknown; dolares: number }> {
  d.conferir(PREFIXO_IMAGENS_AMOSTRA, teto, reserva);
  const { valor, dolares } = await d.medir(async (): Promise<{ valor?: T; erro?: unknown }> => {
    try {
      return { valor: await gerar() };
    } catch (erro) {
      return { erro };
    }
  });
  d.anotar(`${PREFIXO_IMAGENS_AMOSTRA}:${nicho}`, "openai+anthropic+gemini", "gpt-image-2 + claude-sonnet-5-5 + gemini-3.8-flash", dolares);
  return { ...valor, dolares };
}

async function imagens(nichos: string[]) {
  const { criarImagensDoPost } = await import("@/lib/imagem");
  const { CAPA_AUTOMATICA } = await import("@/lib/client/capas");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { maxInternas } = await import("@/lib/imagem/dna");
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
  // R15C (Vitral): as imagens têm teto próprio (--teto-imagens, US$ 3,50 do pedido da Fase 3), à parte do texto da Forja.
  // R16 (M5): o teto vale no livro único da rodada (todas as voltas e worktrees), conferido antes de cada post.
  const tetoImagens = tem("--teto-imagens") ? Number(opc("--teto-imagens")) : 3.5;
  const depsTeto: DepsTeto = { conferir: conferirTetoR16, anotar: anotarR16, medir: medirCusto };
  let gastoImagens = 0;
  // Fase 3: as pautas de vaga (--vagas) também, cada uma no arquivo dela.
  for (const [n, arq] of [...new Map(todosOsItens(nichos).map((x) => [x.arquivo, x.nicho])).entries()].map(([a, n]) => [n, a] as const)) {
    const p = ler<PautaGerada>(arq);
    p.fotosLaminas ??= {};
    const f = founder(n);
    for (const post of p.analise.posts) {
      if (!soEstes.has(`r16-${hash(`${n}|${post.id}`)}`)) continue;
      if (PULAR.has(`r16-${hash(`${n}|${post.id}`)}`)) continue;
      // R15C: o post com foto do kit (a foto real do negócio) também ganha o miolo; a capa fica com a foto real.
      // --so-capa: só os posts sem capa (nem foto do kit), só a capa; o miolo que já existe fica.
      const soCapa = tem("--so-capa");
      if (soCapa ? !!p.fotosLaminas[post.id]?.["0"] || !!post.midia_id || !!(post as { fio?: boolean }).fio : Object.keys(p.fotosLaminas[post.id] ?? {}).length) continue;
      // As mesmas regras do app: imagem por lâmina no carrossel ou com DNA (rota /api/imagem), só a capa nos templates de
      // capa automática (client/capas.ts); bastidor e antes e depois pedem foto real, nunca IA.
      const porLamina = !!post.viral_origem?.dna || post.template === "capa-gancho";
      if (!porLamina && !CAPA_AUTOMATICA.includes(post.template)) {
        console.log(`${n} ${post.template}: sem imagem de IA (pede foto real)`);
        continue;
      }
      let r: { valor?: Awaited<ReturnType<typeof criarImagensDoPost>>; erro?: unknown; dolares: number };
      try {
        r = await gerarNoTeto(n, tetoImagens, () =>
          criarImagensDoPost(
            { post: post as never, brand: p.analise.brand, contexto: { nicho: p.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio }, gente: {} },
            { armazenamento: arm as never, pasta: n, ...(tem("--so-capa") ? { maxInternas: 0 } : {}) },
          ),
        depsTeto, reservaDoPost(tem("--so-capa") ? 0 : maxInternas()));
      } catch (e) {
        // O teto (da Vitral nas imagens ou da rodada) parou antes de gastar.
        return console.log(`Parei: ${e instanceof Error ? e.message : e} (esta volta: US$ ${gastoImagens.toFixed(3)}).`);
      }
      gastoImagens += r.dolares;
      try {
        if (r.erro !== undefined) throw r.erro;
        const valor = r.valor!;
        const dolares = r.dolares;
        const locais: Record<string, string> = {};
        for (const [k, v] of Object.entries(valor.fotos_laminas)) if (v.startsWith("local:")) locais[k] = v.slice(6);
        if (valor.capa?.url?.startsWith("local:") && !locais["0"]) locais["0"] = valor.capa.url.slice(6);
        p.fotosLaminas[post.id] = tem("--so-capa") ? { ...p.fotosLaminas[post.id], ...locais } : locais;
        gravar(arq, p);
        console.log(`${n} ${post.formato}: ${Object.keys(locais).length} imagem(ns)${valor.pedirFoto ? " (pediria foto do founder)" : ""}, US$ ${dolares.toFixed(3)}`);
      } catch (e) {
        console.error(`${n} imagens ${post.id} falhou: ${e instanceof Error ? e.message : "erro"}`);
      }
    }
  }
  console.log(`gasto das imagens desta volta: US$ ${gastoImagens.toFixed(3)}; no livro da rodada: US$ ${gastoR16(PREFIXO_IMAGENS_AMOSTRA).toFixed(3)} de ${tetoImagens}`);
}

/**
 * R15C (Vitral): a identidade de cada marca da amostra, pelas fichas, uma depois da outra (cada uma longe das anteriores,
 * como o produto faz entre clientes; o store temporário da amostra não conhece as outras). A gravada pela pauta vale
 * quando já respeita a distância.
 */
async function identidadesDaAmostra(nichos: string[]) {
  const { gerarIdentidade, identidadeSchema, afastadasEntreSi } = await import("@/lib/render/identidade");
  type Id = import("@/lib/render/identidade").IdentidadeVisual;
  const feitas: Id[] = [];
  const porNicho = new Map<string, Id>();
  for (const n of nichos) {
    const arq = path.join(PAUTAS, `${n}.json`);
    if (!existsSync(arq)) continue;
    const b = ler<PautaGerada>(arq).analise.brand;
    const gravada = identidadeSchema.safeParse(b.identidade);
    const id = gravada.success && gravada.data.versao === 2 && feitas.every((x) => afastadasEntreSi(x, gravada.data)) ? gravada.data : gerarIdentidade(b, n, feitas);
    feitas.push(id);
    porNicho.set(n, id);
  }
  return porNicho;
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
  const { origemDaContinuacao } = await import("@/lib/render/planta");
  const identidades = await identidadesDaAmostra(nichos);
  for (const x of escolhidos(nichos)) {
    if (!x.post || !x.item.arte || PULAR.has(x.item.id)) continue;
    const pauta = ler<PautaGerada>(x.arquivo);
    const autorTeste = await postComAutorDeTeste(x.post, x.nicho, autorDaAmostra);
    const post = autorTeste.post;
    // R15C: a identidade da marca nascida das fichas (sem ela, a arte sairia no desenho de antes).
    const brand = { ...x.item.arte.brand, paleta: { ...x.item.arte.brand.paleta, todas: [] }, identidade: identidades.get(x.nicho) } as never;
    const fotos: Record<string, string> = {};
    for (const [k, rel] of Object.entries(pauta.fotosLaminas?.[x.post.id] ?? {})) {
      // A pauta pode guardar o caminho absoluto de outro checkout: sem o arquivo lá, o mesmo data/qualidade/... daqui.
      const abs = path.resolve(RAIZ, rel);
      const arq = existsSync(abs) || !rel.includes("data/qualidade/") ? abs : path.join(RAIZ, rel.slice(rel.indexOf("data/qualidade/")));
      if (existsSync(arq)) fotos[`lamina:${k}`] = await dataUri(arq);
    }
    // R15C: a continuação do divisor mostra a imagem da lâmina de origem (a mesma cena), como a rota de render.
    post.slides.forEach((sl, k) => {
      const o = sl.continua ? origemDaContinuacao(post.slides, k) : k;
      if (o !== k && o > 0 && !fotos[`lamina:${k}`] && fotos[`lamina:${o}`]) fotos[`lamina:${k}`] = fotos[`lamina:${o}`];
    });
    if (autorTeste.foto && existsSync(autorTeste.foto)) fotos.autor = await dataUri(autorTeste.foto);
    const arqKit = await fotoDoKitPelaRegra(x);
    // A capa: a foto real do kit; sem ela, a imagem gerada da lâmina 0 (o carrossel sem DNA também tem capa, R15C).
    const kitFoto = arqKit && existsSync(arqKit) ? await dataUri(arqKit) : (fotos["lamina:0"] ?? null);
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
      const key = `qualidade/r16/${NOME_PASTA}/${path.basename(path.dirname(_imagem))}-${path.basename(_imagem)}`;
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
      const pauta = ler<PautaGerada>(x.arquivo);
      const subir = async (arq: string, nome: string) => {
        const key = `qualidade/r16/${NOME_PASTA}/${x.item.id}-${nome}${path.extname(arq) || ".jpg"}`;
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
    fontes[item.id] = { origem: `r16-amostra:${x.nicho}${x.kit ? ":kit" : ""}${x.post?.viral_origem ? `:viral:${x.post.viral_origem.id}` : x.roteiro?.viral_origem ? `:reels:${x.roteiro.viral_origem.id}` : ":sem-viral"}`, forca: 7, controle: false };
  }
  const versao = `r16-${hash(itens.map((i) => i.id).sort().join(","), 8)}`;
  const amostra = { versao, criado_em: new Date().toISOString().slice(0, 10), descricao: `${itens.length} peças do motor da Rodada 16 (história até o fim, convite que vende, origem do caso) para ${nichos.length} founders fictícios, as 8 vagas da R16. Montado por scripts/r16-amostra.ts --notas.`, itens, fontes };
  gravar(NOTAS, amostra);
  gravar(path.join(PASTA, "r2-pendentes.json"), pendentes);
  console.log(`amostra ${versao}: ${itens.length} itens, ${itens.filter((i) => i.arte?.foto).length} com foto, ${itens.filter((i) => "viral_receita" in i).length} com a receita do viral, ${pendentes.length} ainda sem subir ao R2${pendentes.length ? ` (${pendentes[0].erro})` : ""}`);
  if (tem("--ativar")) {
    copyFileSync(NOTAS, NOTAS_ATIVAS);
    console.log(`ativa: ${path.relative(RAIZ, NOTAS_ATIVAS)} agora é a ${versao} (a r10 segue em ${path.relative(RAIZ, path.join(PASTA_R10, "amostra-notas-r10.json"))})`);
  } else console.log(`para o /admin/notas mostrar a r13 no deploy: rode de novo com --ativar (copia para ${path.relative(RAIZ, NOTAS_ATIVAS)})`);
}

// ---------- Prova só de texto (R16: pets e fitness, sem imagem nem arte) ----------

/** O avaliador por peça na prova: o mesmo da Fase 1 da Prisma, só com o texto (~US$ 0,03 por peça). */
const RESERVA_AVALIADOR = 0.06;

interface PecaDaProva {
  vaga: number | null;
  nicho: string;
  id: string;
  forma: string | null;
  arquetipo: string | null;
  gancho: string;
  laminas: { titulo: string; texto: string; papel?: string; continua?: boolean; palavras: number }[];
  legenda: string;
  chamada_tipo: string | null;
  origem_caso: { memoria_id: string; trecho: string } | null;
  memoria_usada: string[];
  /** A nota do ciclo (dentro da pauta) e o que o portão de código deixou para o founder. */
  ciclo: { nota: number; portao: string[]; aviso: string | null } | null;
  precisa_revisao: string[];
  avaliador: { nota: number; criterios: Record<string, number>; portao: { regra: string; motivo: string }[]; respostas: { id: string; pergunta: string; r: string; motivo: string }[] } | null;
}

/** Os dados do founder fictício como fontes do avaliador (o mesmo de scripts/r16-avaliador-fase1.ts). */
function entradaDoAvaliador(nicho: string) {
  const f = ler<Record<string, unknown> & { founder: Record<string, unknown>; objetivos: string[]; estilo?: { palavras_que_usa?: string[] } }>(path.join(FICTICIOS, `${nicho}.json`));
  const { retratos: _r, ...resto } = f as Record<string, unknown>;
  const { aparencia: _a, ...dono } = f.founder;
  void [_r, _a];
  const regional = (f.estilo?.palavras_que_usa ?? []).filter((w) => ["tchê", "tche", "bah", "tri", "guri", "guria", "piá", "oxe", "oxente", "uai"].includes(w.toLowerCase()));
  const obj: Record<string, string> = { autoridade_founder: "ser referência no assunto", gerar_clientes: "gerar clientes" };
  return {
    fontes: [JSON.stringify({ ...resto, founder: dono })],
    arquetipos_recentes: [],
    nicho,
    regionalismo: regional.length ? `fala regional da marca (${regional.join(", ")})` : null,
    objetivo: f.objetivos.map((o) => obj[o] ?? o).join(" e "),
  };
}

/**
 * Depois do --gerar: em cada post da prova, o avaliador (só o texto) com as respostas de cada pergunta, e o arquivo de
 * leitura. `avaliar` false: só refaz o prova.md a partir do prova.json (sem IA).
 */
async function provaTexto(nichos: string[], avaliar: boolean) {
  const ARQ = path.join(PASTA, "prova.json");
  let pecas: PecaDaProva[] = existsSync(ARQ) ? ler<{ pecas: PecaDaProva[] }>(ARQ).pecas : [];
  if (avaliar) {
    const { checarTudo, numerosSemOrigem } = await import("@/lib/qualidade/avaliador/objetivo");
    const { avaliarSubjetivo } = await import("@/lib/qualidade/avaliador/subjetivo");
    const { combinar } = await import("@/lib/qualidade/avaliador");
    const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
    const { PERGUNTAS } = await import("@/lib/qualidade/avaliador/perguntas");
    const { palavrasDe, tituloVisivel } = await import("@/lib/qualidade/medidas");
    const texto = new Map(PERGUNTAS.map((q) => [q.id, q.texto]));
    pecas = [];
    for (const x of todosOsItens(nichos)) {
      if (!x.post) continue;
      const post = x.post as PostGerado & { memoria_usada?: string[]; origem_caso?: { memoria_id: string; trecho: string }; chamada_tipo?: string; precisa_revisao?: string[] };
      const ent = entradaDoAvaliador(x.nicho);
      let avaliador: PecaDaProva["avaliador"] = null;
      try {
        conferirTetoR16("forja", TETO_USD, RESERVA_AVALIADOR);
        const { descontos, portao } = checarTudo(post, ent);
        const m = await avaliarSubjetivo(post, ent, descontos);
        somarGasto(m.dolares, `forja:prova-texto:avaliador:${x.nicho}`, MODELO_AVALIADOR);
        const r = combinar(descontos, m.notas, numerosSemOrigem(post, ent), m.dolares, [...portao, ...m.portao]);
        avaliador = { nota: r.nota, criterios: r.criterios, portao: r.portao.map(({ regra, motivo }) => ({ regra, motivo })), respostas: m.respostas.map((q) => ({ id: q.id, pergunta: texto.get(q.id) ?? "", r: q.r, motivo: q.motivo })) };
      } catch (e) {
        console.error(`${x.nicho}: o avaliador não rodou (${e instanceof Error ? e.message : "erro"})`);
      }
      const vaga = VAGAS.find((v) => v.nicho === x.nicho && v.formato !== "roteiro")?.tela ?? null;
      pecas.push({
        vaga, nicho: x.nicho, id: x.item.id, forma: post.forma ?? null, arquetipo: post.arquetipo ?? null, gancho: post.gancho,
        // Rodada 16 (opção A): a continuação sem o título, como a arte mostra.
        laminas: post.slides.map((sl) => ({ titulo: tituloVisivel(sl), texto: sl.texto ?? "", ...(sl.papel ? { papel: sl.papel } : {}), ...(sl.continua ? { continua: true } : {}), palavras: palavrasDe(`${tituloVisivel(sl)} ${sl.texto ?? ""}`).length })),
        legenda: post.legendas?.[post.rede_principal] ?? "", chamada_tipo: post.chamada_tipo ?? null,
        origem_caso: post.origem_caso ?? null, memoria_usada: post.memoria_usada ?? [],
        ciclo: post.avaliacao ? { nota: post.avaliacao.nota, portao: (post.avaliacao.portao ?? []).map((q) => q.regra), aviso: post.avaliacao.aviso ?? null } : null,
        precisa_revisao: post.precisa_revisao ?? [], avaliador,
      });
    }
    gravar(ARQ, { gerado_em: new Date().toISOString(), pecas });
  }
  // As perguntas que a R16 quer ver viradas para "sim" (e a H12 em "não"), primeiro; as outras depois.
  const CHAVE = ["H11", "U7", "H12"];
  const resposta = (r: string) => (r === "sim" ? "sim" : r === "nao" ? "não" : "não sei");
  const linhas: string[] = [`# Prova só de texto da R16 (${pecas.map((p) => p.nicho).join(", ") || "sem peças"})`, "", `Gerado por scripts/r16-amostra.ts --so-texto. Sem imagem nem arte: as lâminas, a legenda, a origem do caso e as respostas do avaliador.`, ""];
  for (const p of pecas) {
    linhas.push(`## ${p.vaga ? `Vaga ${p.vaga}: ` : ""}${p.nicho}${p.forma ? ` (${p.forma.replace(/_/g, " ")})` : ""}`, "");
    linhas.push(`**Gancho:** ${p.gancho.replace(/\n/g, " / ")}`, "");
    p.laminas.forEach((l, k) => linhas.push(`${k + 1}. ${l.continua ? "[continuação] " : `${l.papel === "causa" ? "**[a causa]** " : ""}**${l.titulo}** `}${l.texto.replace(/\n/g, " / ")} _(${l.palavras} palavras)_`));
    linhas.push("", `**Legenda:**`, "", ...p.legenda.split("\n").map((l) => `> ${l}`), "");
    linhas.push(`**De onde veio o caso:** ${p.origem_caso ? `${p.origem_caso.memoria_id}: "${p.origem_caso.trecho}"` : "nenhum caso da memória (cena do grupo ou fatos gerais)"}`, "");
    if (p.ciclo) linhas.push(`**Ciclo do motor:** nota ${p.ciclo.nota}${p.ciclo.portao.length ? `, portão ${p.ciclo.portao.join(", ")}` : ""}${p.ciclo.aviso ? `. ${p.ciclo.aviso}` : ""}`, "");
    if (p.precisa_revisao.length) linhas.push(`**Para o founder revisar:** ${p.precisa_revisao.join(" | ")}`, "");
    if (p.avaliador) {
      linhas.push(`**Avaliador (só texto):** nota ${p.avaliador.nota}; ${Object.entries(p.avaliador.criterios).map(([c, n]) => `${c} ${n}`).join(", ")}${p.avaliador.portao.length ? `; portão: ${p.avaliador.portao.map((q) => `${q.regra} (${q.motivo})`).join("; ")}` : ""}`, "");
      const ordenadas = [...p.avaliador.respostas].sort((a, b) => Number(!CHAVE.includes(a.id)) - Number(!CHAVE.includes(b.id)));
      linhas.push("| Pergunta | Resposta | Motivo |", "|---|---|---|");
      for (const q of ordenadas) linhas.push(`| ${q.id}${CHAVE.includes(q.id) ? " (R16)" : ""}: ${q.pergunta.replace(/\|/g, "/")} | ${resposta(q.r)} | ${(q.motivo || "").replace(/\|/g, "/")} |`);
      linhas.push("");
    }
  }
  writeFileSync(path.join(PASTA, "prova.md"), linhas.join("\n") + "\n");
  console.log(`${path.relative(RAIZ, path.join(PASTA, "prova.md"))}: ${pecas.length} peças; Forja na R16: US$ ${gastoR16("forja").toFixed(3)}`);
}

// ---------- Linha de comando ----------

async function principal() {
  carregarEnv();
  // --nicho X ou --nichos a,b: só esses founders (a prova de 2 vagas antes da amostra inteira, que é do Maestro).
  const nichos = opc("--nichos") ? String(opc("--nichos")).split(",").map((x) => x.trim()).filter(Boolean) : opc("--nicho") ? [String(opc("--nicho"))] : NICHOS_R14;
  // O --preparar soma um founder fictício de nicho "outro" (fora dos 45), para provar que ele também recebe origem.
  if (tem("--preparar")) return preparar([...nichos, ...(tem("--sem-outro") ? [] : ["outro"])]);
  // R16: a prova só de texto (pets e fitness, sem imagem nem arte), em data/qualidade/r16/prova-texto.
  if (SO_TEXTO) {
    const daProva = opc("--nichos") || opc("--nicho") ? nichos : NICHOS_PROVA_TEXTO;
    if (tem("--ler")) return provaTexto(daProva, false);
    if (!tem("--gerar")) throw new Error("Use --so-texto --gerar --liberado (com o ok do Bruno) ou --so-texto --ler.");
    await gerar(daProva);
    return provaTexto(daProva, true);
  }
  if (tem("--gerar")) return gerar(nichos);
  if (tem("--escolher")) return escolher(nichos);
  if (tem("--tabela")) return tabela();
  if (tem("--imagens")) return imagens(nichos);
  if (tem("--render")) return render(nichos);
  if (tem("--notas")) return arquivoDasNotas(nichos);
  throw new Error("Use --gerar --liberado, --escolher, --imagens, --render ou --notas [--ativar].");
}

if (/r16-amostra\.ts$/.test(argv[1] ?? ""))
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
