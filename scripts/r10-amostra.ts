// Amostra da Rodada 10 (Bloco 3, Prisma): 20 posts do motor da branch para os founders fictícios, comparados com o
// estoque antigo (as 156 notas do Bruno). Metade dos founders com o kit simulado (data/qualidade/r10/kit/, os 13
// primeiros de NICHOS_R8: 3 fotos reais do Pexels, 1 número e 1 caso), para ver o motor usando material; a outra metade
// sem kit, para ver o motor pedindo em vez de inventar. Os retratos por IA da R8 NÃO entram: no estoque antigo eles
// foram como fotos "Sou eu" e passavam por foto real.
//
// Fases (cada uma pula o que já está pronto; só --gerar, --capas e --juiz gastam):
//   --preparar        sem IA: monta a entrada de cada founder, confere com os schemas e mostra o plano e o custo estimado.
//   --gerar --liberado   IA: roda analisar() por founder (pauta inteira: o motor escolhe os formatos). Só quando o Maestro
//                     avisar que o motor está pronto. Guarda pauta, custo, tempo e as linhas do portão.
//   --capas           IA (gpt-image-2 low): capa ilustrativa no post com capa que ficou sem foto, como no app.
//   --escolher        sem IA: os 20 itens na mistura pedida (8 carrosséis, 4 print-tweet, 3 imagem única, 2 antes e depois,
//                     3 roteiros), metade de cada grupo, no máximo 2 por founder. O que faltar de um formato fica escrito.
//   --portao          sem IA: o portão (qualidade/portao.ts) de novo nos 20, mais o que o motor marcou e o que o log contou.
//   --render          sem IA: as artes em PNG em data/qualidade/r10/amostra/artes/ (moldes da branch).
//   --comparar        sem IA: linha de base x amostra (tweets > 20 palavras, ganchos > 12, carrosséis sem elemento visual,
//                     fórmulas e nomes repetidos entre marcas, custo e tempo por post).
//   --juiz            IA: juiz v1 (r10-juiz.ts) nos 20, comparado com as 70 notas do juiz no estoque antigo.
//   --linha-de-base   sem IA: só as medidas do estoque antigo (confere o script antes da geração).
//   Opções: --founders N (padrão 12: 6 com kit e 6 sem), --sem-kit-vazio (o grupo sem kit vai também sem memória: é o
//   único caso em que o motor pede o kit curto; com a memória do onboarding ele só pede as fotos do antes e depois).
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-amostra.ts --preparar
// Custo no custos_ia como prova:r10-amostra (o livro tira o nome do script). Teto deste script: US$ 6 (a confirmar com o
// Maestro antes do --gerar). Saídas em data/qualidade/r10/amostra/ e o relatório em docs/pesquisa/r10-amostra.md.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import type { ItemNota } from "@/lib/qualidade/notas";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise, PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const FICTICIOS = path.join(RAIZ, "data/qualidade/founders-ficticios");
const KIT = path.join(RAIZ, "data/qualidade/r10/kit");
/**
 * --pasta <nome>: a volta do motor (padrão "amostra", a 1ª volta, motor 1ab1e99; "amostra-v2" é a 2ª, 48e8296). Cada
 * volta guarda pautas, escolhidos, artes e capas na sua pasta, sem tocar nas outras.
 */
export const NOME_PASTA = process.argv.includes("--pasta") ? process.argv[process.argv.indexOf("--pasta") + 1] : "amostra";
const PASTA = path.join(RAIZ, "data/qualidade/r10", NOME_PASTA);
const PAUTAS = path.join(PASTA, "pautas");
const ARTES = path.join(PASTA, "artes");
const ESCOLHA = path.join(PASTA, "escolhidos.json");
const RELATORIO = path.join(RAIZ, "docs/pesquisa/r10-amostra.md");
/**
 * Teto de cada volta (--teto, em US$; padrão 9, o da 1ª volta). O gasto fica no gasto.json por volta ("amostra" para a
 * 1ª, o nome da pasta para as outras), para uma volta não comer o teto da outra.
 */
const TETO_USD = process.argv.includes("--teto") ? Number(process.argv[process.argv.indexOf("--teto") + 1]) : 9;
const PARTE_GASTO = NOME_PASTA === "amostra" ? "amostra" : NOME_PASTA;
const gastoDaVolta = (g: { lerGasto: () => Record<string, number> }) => g.lerGasto()[PARTE_GASTO] ?? 0;
/** Estimativa por pauta (4 posts e 2 roteiros): ~US$ 0,37 no motor antigo; o novo tem o portão com IA e a checagem. */
const PASSO_USD = { pauta: 0.4, capa: 0.04 };
/** A mistura da amostra (Bloco 3). */
export const MISTURA: Record<string, number> = { carrossel: 8, "print-tweet": 4, "imagem-unica": 3, "antes-depois": 2, roteiro: 3 };
const MAX_POR_FOUNDER = 2;

/** A mesma ordem do estoque antigo (scripts/qualidade-notas-r8.ts): os 13 primeiros têm kit. */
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

// ---------- Founders, kit e quem entra ----------

type FounderFicticio = import("./qualidade-notas-r8").FounderFicticio;

interface Kit {
  nicho: string;
  fotos: { arquivo: string; descricao: string; largura: number; altura: number }[];
  numero: { texto: string };
  caso: { nome: string; texto: string };
}

export const founder = (nicho: string) => ler<FounderFicticio>(path.join(FICTICIOS, `${nicho}.json`));
export const kitDe = (nicho: string): Kit | null => (COM_KIT.has(nicho) && existsSync(path.join(KIT, nicho, "kit.json")) ? ler<Kit>(path.join(KIT, nicho, "kit.json")) : null);

/** Os founders da amostra: metade de cada grupo, na ordem de NICHOS_R8 (o mesmo sorteio sempre). */
export function foundersDaAmostra(n: number): string[] {
  const comKit = NICHOS_R8.filter((x) => COM_KIT.has(x));
  const semKit = NICHOS_R8.filter((x) => !COM_KIT.has(x));
  const metade = Math.ceil(n / 2);
  return [...comKit.slice(0, metade), ...semKit.slice(0, n - metade)];
}

/** UUID estável a partir de um texto. */
function uuidDe(s: string): string {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** As fotos do kit como a biblioteca de mídias guardaria depois da análise (cena de negócio, sem "Sou eu"). */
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

/** A memória como a busca devolveria: a do onboarding e, com kit, o número e o caso mandados nesta semana. */
function memoriaDe(f: FounderFicticio, kit: Kit | null, vazia: boolean) {
  const base = vazia ? [] : f.memoria.map((m, i) => ({ id: `${f.nicho}-m${i + 1}`, perfil: "founder" as const, tipo: m.tipo, texto: m.texto, fonte: "onboarding" as const, usado_em_posts: 0, similaridade: null }));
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

/** Corta no fim da última frase que cabe (as telas do onboarding têm teto por campo). */
function caber(t: string, max: number): string {
  if (t.length <= max) return t;
  let out = "";
  for (const fr of t.split(/(?<=[.!?])\s+/)) {
    if ((out ? `${out} ${fr}` : fr).length > max) break;
    out = out ? `${out} ${fr}` : fr;
  }
  return out || t.slice(0, max);
}

/**
 * O founder como as telas do onboarding mandariam (marca, preferências): a mesma montagem do estoque antigo
 * (qualidade-notas-r8.ts, montarEntrada), copiada porque aquele script roda ao ser importado.
 */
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

// ---------- Gasto ----------

async function gasto() {
  const { lerGasto, somarGasto } = await import("./r10-juiz");
  return { lerGasto, somarGasto, total: () => Object.values(lerGasto()).reduce((a, b) => a + b, 0) };
}

// ---------- Preparar (sem IA) ----------

async function preparar(nichos: string[], vazio: boolean) {
  const { estiloMemoriaSchema } = await import("@/lib/memoria/contrato");
  const { analiseMidiaSchema } = await import("@/lib/midias/contrato");
  console.log(`founders da amostra (${nichos.length}): ${nichos.map((n) => `${n}${COM_KIT.has(n) ? " (kit)" : ""}`).join(", ")}`);
  for (const n of nichos) {
    const f = founder(n);
    const kit = kitDe(n);
    const problemas: string[] = [];
    try {
      await montarEntrada(f);
    } catch (e) {
      problemas.push(`preferências: ${e instanceof Error ? e.message.slice(0, 160) : "erro"}`);
    }
    const m = memoriaDe(f, kit, vazio && !kit);
    if (!estiloMemoriaSchema.safeParse(m.estilo.founder).success) problemas.push("estilo fora do schema");
    for (const md of midiasDoKit(kit)) {
      if (!analiseMidiaSchema.safeParse(md.analise).success) problemas.push(`análise da foto ${md.caminho} fora do schema`);
      if (!existsSync(path.join(KIT, n, path.basename(md.caminho)))) problemas.push(`falta ${md.caminho}`);
    }
    if (COM_KIT.has(n) && !kit) problemas.push("sem kit.json");
    console.log(`${n}: ${problemas.length ? problemas.join("; ") : "ok"} (memória ${m.itens.length}, fotos ${kit?.fotos.length ?? 0})`);
  }
  const g = await gasto();
  const est = nichos.length * PASSO_USD.pauta;
  console.log(`estimativa do --gerar: ${nichos.length} pautas x US$ ${PASSO_USD.pauta} = US$ ${est.toFixed(2)} (+ capas ~US$ ${(nichos.length * 3 * PASSO_USD.capa).toFixed(2)}); já gasto na prova r10: US$ ${g.total().toFixed(3)}`);
}

// ---------- Gerar (IA, só com --liberado) ----------

/** O store das pautas fica local e temporário (como no estoque antigo): nada vai para o banco de clientes. */
async function storeLocal() {
  const guardadas = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const cwd = process.cwd();
  // Um store por volta: a 2ª não pode ver as pautas da 1ª como histórico da marca (travaria fórmula e assunto).
  const tmp = path.join(os.tmpdir(), `vozel-r10-${NOME_PASTA}`);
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
  semMemoria: boolean;
  analise: Analise;
  usd: number;
  ms: number;
  /** As linhas "[analyze] ..." (portão por post, etapas com custo e tempo) e "[ia] ..." (cada chamada) do log da pauta. */
  log: string[];
  capas?: Record<string, string>;
}

async function gerar(nichos: string[], vazio: boolean) {
  if (!tem("--liberado")) throw new Error("A geração espera o aviso do Maestro: rode com --liberado quando o motor estiver pronto.");
  // O motor da branch, como no ar: Sonnet 5.5, esforço baixo, roteiros separados (padrão do código).
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
  delete process.env.ANTHROPIC_MODEL_POSTS;
  process.env.LIMITE_ANALISES_POR_EMAIL = "1000";
  process.env.LIMITE_GLOBAL_DIA = "1000";
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { escolherMidias, midiasParaContexto } = await import("@/lib/midias/escolha");
  const { pessoasDaMidia } = await import("@/lib/midias/contrato");
  const g = await gasto();
  for (const n of nichos) {
    const saida = path.join(PAUTAS, `${n}.json`);
    if (existsSync(saida)) continue;
    if (gastoDaVolta(g) + PASSO_USD.pauta > TETO_USD) {
      console.log(`Parei antes de ${n}: o próximo passo pode passar do teto de US$ ${TETO_USD} da amostra.`);
      return;
    }
    const f = founder(n);
    const kit = kitDe(n);
    const semMemoria = vazio && !kit;
    const { brand, pref } = await montarEntrada(f);
    const memoria = memoriaDe(f, kit, semMemoria);
    const todas = midiasDoKit(kit);
    const contexto = midiasParaContexto(todas as never).map((m) => ({
      id: m.id, pessoas: pessoasDaMidia(m) ?? "desconhecido", ...(m.analise!.cena ? { cena: m.analise!.cena } : {}),
      descricao: m.analise!.descricao, ideia_de_post: m.analise!.ideia_de_post, serve_para: m.analise!.serve_para,
    }));
    // As linhas do portão vão para o log da pauta (o motor só conta os reprovados; os códigos vêm do --portao).
    const log: string[] = [];
    const info = console.info;
    console.info = (...a: unknown[]) => {
      const l = a.map(String).join(" ");
      if (/^\[(analyze|ia|imagem)\] /.test(l)) log.push(l.slice(0, 1200));
      info(...a);
    };
    const t0 = Date.now();
    try {
      const r = await medirCusto(() =>
        analisar(brand as never, {
          quantidade: 4, preferencias: pref, forcarNovo: true, antecipada: true, identificadores: [`prova:r10-amostra:${n}`], email: null,
          memoria: { buscar: async () => memoria as never, marcarUsados: async () => undefined },
          midias: {
            carregar: async () => ({ todas: todas as never, contexto: contexto as never }),
            escolher: async (posts, ts, enviadas) => new Map([...escolherMidias(posts as never, ts, null, enviadas)].map(([p, m]) => [p, m.id])),
            marcarUsadas: async () => undefined,
          },
        }),
      );
      g.somarGasto(PARTE_GASTO, r.dolares);
      const p: PautaGerada = { nicho: n, kit: !!kit, semMemoria, analise: r.valor, usd: r.dolares, ms: Date.now() - t0, log };
      gravar(saida, p);
      console.log(`${n}${kit ? " (kit)" : ""}: ${r.valor.posts.length} posts (${r.valor.posts.map((x) => x.formato).join(", ")}), ${r.valor.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    } finally {
      console.info = info;
    }
  }
}

// ---------- Capas (IA): como o app, só no post com capa que ficou sem foto ----------

async function capas(nichos: string[]) {
  const { criarImagemDoPost } = await import("@/lib/imagem");
  const { aceitaFoto } = await import("@/lib/midias/escolha");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const g = await gasto();
  const pastaCapas = path.join(PASTA, "capas");
  // Só nas peças escolhidas (as outras não vão para a banca nem para o Bruno).
  const soEstes = existsSync(ESCOLHA) ? new Set(ler<{ escolhidos: { id: string }[] }>(ESCOLHA).escolhidos.map((x) => x.id)) : null;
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
      if (soEstes && !soEstes.has(`r10-${hash(`${n}|${post.id}`)}`)) continue;
      if (p.capas[post.id] || post.midia_id || !aceitaFoto(post) || post.template === "bastidor") continue;
      if (gastoDaVolta(g) + PASSO_USD.capa > TETO_USD) return console.log("Parei: teto da amostra.");
      try {
        const { valor, dolares } = await medirCusto(() => criarImagemDoPost({ post, brand: p.analise.brand, contexto: { nicho: p.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio } }, { armazenamento: arm as never, pasta: n }));
        g.somarGasto(PARTE_GASTO, dolares);
        p.capas[post.id] = valor.url;
        gravar(arq, p);
      } catch (e) {
        console.error(`${n} capa ${post.id} falhou: ${e instanceof Error ? e.message : "erro"}`);
      }
    }
  }
}

// ---------- Itens no formato das notas (o mesmo do /admin/notas e do juiz) ----------

/** Um post ou roteiro gerado como item das notas, com a origem da imagem (kit, capa por IA ou nada). */
function itemDoPost(p: PautaGerada, post: PostGerado): ItemNota & { _imagem: string | null; _fotoKit: string | null } {
  const id = `r10-${hash(`${p.nicho}|${post.id}`)}`;
  const kit = kitDe(p.nicho);
  const fotoKit = post.midia_id ? midiasDoKit(kit).find((m) => m.id === post.midia_id) ?? null : null;
  const a = p.analise;
  const legenda = post.legendas?.[post.rede_principal] || Object.values(post.legendas ?? {}).find(Boolean) || "";
  return {
    id, tipo: "post", nicho: a.nicho, marca: a.brand.nome, rede: post.rede_principal, formato: post.formato,
    post: { gancho: post.gancho, slides: post.slides, legenda, hashtags: post.hashtags ?? [] },
    arte: {
      origem: "ia",
      post: { id, rede_principal: post.rede_principal, formato: post.formato, template: post.template, gancho: post.gancho, slides: post.slides, hashtags: post.hashtags ?? [], padrao_inspirador: "", por_que: "", ...(post.destaque ? { destaque: post.destaque } : {}) },
      brand: { nome: a.brand.nome, dominio: a.brand.dominio, url: a.brand.url, logo: null, handles: {}, paleta: { primaria: a.brand.paleta.primaria, secundaria: a.brand.paleta.secundaria, destaque: a.brand.paleta.destaque, fundo: a.brand.paleta.fundo, texto: a.brand.paleta.texto }, fontes: { titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" } },
      ...(fotoKit ? { foto: `kit:${fotoKit.caminho}` } : p.capas?.[post.id] ? { foto: `capa:${p.capas[post.id]}` } : {}),
    },
    _imagem: fotoKit ? path.join(KIT, p.nicho, path.basename(fotoKit.caminho)) : p.capas?.[post.id]?.replace(/^local:/, "") ?? null,
    _fotoKit: fotoKit?.analise.descricao ?? null,
  };
}

function itemDoRoteiro(p: PautaGerada, r: RoteiroVideo): ItemNota {
  const id = `r10-${hash(`${p.nicho}|${r.id}`)}`;
  return {
    id, tipo: "roteiro", nicho: p.analise.nicho, marca: p.analise.brand.nome, rede: r.rede ?? "instagram", formato: "roteiro",
    roteiro: { titulo: r.titulo, duracao_seg: r.duracao_seg, gancho: r.gancho, ...(r.gancho_tela ? { gancho_tela: r.gancho_tela } : {}), cenas: r.cenas.map((c) => (c.tela ? { fala: c.fala, tela: c.tela } : { fala: c.fala })), chamada_final: r.chamada_final ?? "", legenda: r.legenda ?? "", ...(r.dica_gravacao ? { dica_gravacao: r.dica_gravacao } : {}) },
  };
}

export interface Escolhido {
  item: ItemNota & { _imagem?: string | null; _fotoKit?: string | null };
  nicho: string;
  kit: boolean;
  post?: PostGerado;
  usdPorPost: number;
  msPorPost: number;
}

/** Todos os itens das pautas geradas, com custo e tempo da pauta repartidos por peça. */
export function todosOsItens(nichos: string[], pasta = PASTA): Escolhido[] {
  const out: Escolhido[] = [];
  for (const n of nichos) {
    const arq = path.join(pasta, "pautas", `${n}.json`);
    if (!existsSync(arq)) continue;
    const p = ler<PautaGerada>(arq);
    const pecas = p.analise.posts.length + (p.analise.roteiros?.length ?? 0);
    const base = { nicho: n, kit: p.kit, usdPorPost: p.usd / Math.max(1, pecas), msPorPost: p.ms / Math.max(1, pecas) };
    for (const post of p.analise.posts) out.push({ ...base, item: itemDoPost(p, post), post });
    for (const r of p.analise.roteiros ?? []) out.push({ ...base, item: itemDoRoteiro(p, r) });
  }
  return out;
}

// ---------- Escolher os 20 (sem IA) ----------

function escolher(nichos: string[]) {
  const todos = todosOsItens(nichos);
  if (!todos.length) throw new Error("Nenhuma pauta gerada ainda (--gerar).");
  const porFounder = new Map<string, number>();
  const escolhidos: Escolhido[] = [];
  const faltas: string[] = [];
  for (const [formato, quantos] of Object.entries(MISTURA)) {
    const candidatos = todos.filter((x) => x.item.formato === formato && !escolhidos.includes(x));
    // Metade de cada grupo, alternando com kit e sem kit; no máximo 2 peças por founder; o mesmo sorteio sempre.
    const grupos = [candidatos.filter((x) => x.kit), candidatos.filter((x) => !x.kit)].map((g) => g.sort((a, b) => hash(a.item.id).localeCompare(hash(b.item.id))));
    let pegos = 0;
    for (let rodada = 0; pegos < quantos && grupos.some((g) => g.length); rodada++) {
      const g = grupos[rodada % 2];
      const k = g.findIndex((x) => (porFounder.get(x.nicho) ?? 0) < MAX_POR_FOUNDER);
      if (k < 0) {
        grupos[rodada % 2] = [];
        continue;
      }
      const [x] = g.splice(k, 1);
      escolhidos.push(x);
      porFounder.set(x.nicho, (porFounder.get(x.nicho) ?? 0) + 1);
      pegos++;
    }
    if (pegos < quantos) faltas.push(`${formato}: ${pegos} de ${quantos} (o motor gerou ${todos.filter((x) => x.item.formato === formato).length})`);
  }
  // Faltou formato: completa os 20 com o que o motor gerou (posts antes de roteiros), alternando os grupos, para o Bruno
  // ter 20 artes. Fica marcado como preenchimento.
  const alvo = Object.values(MISTURA).reduce((a, b) => a + b, 0);
  const prioridade = (x: Escolhido) => (x.item.formato === "roteiro" ? 1 : 0);
  const sobra = todos.filter((x) => !escolhidos.includes(x)).sort((a, b) => prioridade(a) - prioridade(b) || hash(a.item.id).localeCompare(hash(b.item.id)));
  const preenchimento: string[] = [];
  while (escolhidos.length < alvo && sobra.length) {
    const querKit = escolhidos.filter((k) => k.kit).length <= escolhidos.filter((k) => !k.kit).length;
    const livre = (x: Escolhido) => (porFounder.get(x.nicho) ?? 0) < MAX_POR_FOUNDER;
    let k = sobra.findIndex((x) => x.kit === querKit && livre(x));
    if (k < 0) k = sobra.findIndex(livre);
    if (k < 0) k = 0;
    const [x] = sobra.splice(k, 1);
    escolhidos.push(x);
    porFounder.set(x.nicho, (porFounder.get(x.nicho) ?? 0) + 1);
    preenchimento.push(x.item.id);
  }
  gravar(ESCOLHA, { escolhidos: escolhidos.map((x) => ({ id: x.item.id, nicho: x.nicho, formato: x.item.formato, kit: x.kit, preenchimento: preenchimento.includes(x.item.id) })), faltas, formatos_gerados: contar(todos.map((x) => x.item.formato)), formatos_escolhidos: contar(escolhidos.map((x) => x.item.formato)) });
  console.log(`${escolhidos.length} escolhidos (com kit ${escolhidos.filter((x) => x.kit).length}, preenchimento ${preenchimento.length}); faltas: ${faltas.join("; ") || "nenhuma"}; gerados ${JSON.stringify(contar(todos.map((x) => x.item.formato)))}`);
}

const contar = (xs: string[]) => xs.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {});

export function escolhidos(nichos: string[], pasta = PASTA): Escolhido[] {
  const ids = new Set(ler<{ escolhidos: { id: string }[] }>(path.join(pasta, "escolhidos.json")).escolhidos.map((x) => x.id));
  return todosOsItens(nichos, pasta).filter((x) => ids.has(x.item.id));
}

// ---------- Portão (sem IA) ----------

async function portaoDosEscolhidos(nichos: string[]) {
  const { portao, PREFIXO_PORTAO } = await import("@/lib/qualidade/portao");
  const { mede } = await import("@/lib/render/mede");
  const { NICHOS_SAUDE } = await import("@/lib/types");
  const lista = escolhidos(nichos);
  const motivos: Record<string, number> = {};
  const linhas: string[] = [];
  let barradosAgora = 0;
  let marcadosPeloMotor = 0;
  for (const x of lista) {
    if (!x.post) continue;
    const f = founder(x.nicho);
    const kit = kitDe(x.nicho);
    const fontes = [JSON.stringify(f.empresa), f.founder.fala_onboarding, JSON.stringify(f.conhecimento), ...f.memoria.map((m) => m.texto), kit?.numero.texto, kit?.caso.texto].filter(Boolean).join("\n");
    const r = portao(x.post, { nicho: x.nicho, saude: (NICHOS_SAUDE as readonly string[]).includes(x.nicho), marca: { nome: x.item.marca }, ignorar: [f.founder.nome, f.empresa.nome], fontes, mede, ignorarPreencher: true });
    if (r.length) barradosAgora++;
    for (const m of r) motivos[m.codigo] = (motivos[m.codigo] ?? 0) + 1;
    const doMotor = (x.post.precisa_revisao ?? []).filter((t) => t.startsWith(PREFIXO_PORTAO));
    if (doMotor.length) marcadosPeloMotor++;
    linhas.push(`${x.item.id} ${x.nicho} ${x.item.formato}: ${r.map((m) => m.codigo).join(", ") || "passa"}${doMotor.length ? ` | o motor marcou: ${doMotor.join(" / ").slice(0, 200)}` : ""}`);
  }
  const doLog = nichos.flatMap((n) => (existsSync(path.join(PAUTAS, `${n}.json`)) ? ler<PautaGerada>(path.join(PAUTAS, `${n}.json`)).log.filter((l) => l.includes("portão")) : []));
  const r = { barrados_agora: barradosAgora, marcados_pelo_motor: marcadosPeloMotor, motivos, linhas, log_do_motor: doLog };
  gravar(path.join(PASTA, "portao.json"), r);
  console.log(`portão nos ${lista.length}: ${barradosAgora} barrados agora, ${marcadosPeloMotor} marcados pelo motor; motivos ${JSON.stringify(motivos)}`);
  return r;
}

// ---------- Render (sem IA): o mesmo caminho da Vitral (scripts/render-capturas-notas.tsx) ----------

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

// ---------- Medidas: linha de base x amostra (sem IA) ----------

const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const ganchoDe = (it: ItemNota) => (it.roteiro ? it.roteiro.gancho : it.post?.gancho ?? it.arte?.post.gancho ?? "");

export interface Medidas {
  itens: number;
  tweets: { total: number; acima20: number };
  ganchos: { total: number; acima12: number };
  carrosseis: { total: number; semElementoMotor: number; menosDe2ElementosRender: number };
  formulas: { postsComFormulaEmOutraMarca: number; porFormula: Record<string, number> };
  nomes: { emDuasOuMaisMarcas: Record<string, number>; inventadosEmDuasOuMais: Record<string, number> };
  /** Peças com pelo menos um número que está num caso, prova, dado ou história da memória (ou no kit) da marca. */
  casoComNumero: number;
}

/**
 * As medidas do Bruno (prompt da R10, "Como validar"). Carrossel: `semElementoMotor` = nenhum slide com `visual` vindo
 * do motor; `menosDe2ElementosRender` = menos de 2 slides com elemento de verdade no molde que o render desenha hoje
 * (número, checklist, passo, comparação ou foto; o grifo que o render põe no lugar do liso não conta). Nome inventado =
 * não está nas fontes da marca (site, onboarding, memória e kit).
 */
/** Números de um texto que contam como dado (2+ dígitos, ou com %, R$, "mil"): "8 para 3" não conta, "14%" e "R$ 312" contam. */
function numerosDe(t: string): Set<string> {
  const out = new Set<string>();
  for (const m of t.matchAll(/(R\$\s?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s?(%|mil\b)?/g)) {
    const n = `${m[2].replace(/\./g, "")}${m[3] ? `,${m[3]}` : ""}`;
    if (m[1] || m[4] || n.replace(",", "").length >= 2) out.add(n);
  }
  return out;
}

/** Os números dos casos da marca: memória de tipo cliente, prova, dado e história, o conhecimento e o kit. */
function numerosDosCasos(): (marca: string) => Set<string> {
  const mapa = new Map<string, Set<string>>();
  for (const n of NICHOS_R8) {
    const f = founder(n);
    const kit = kitDe(n);
    const textos = [...f.memoria.filter((m) => ["cliente", "prova", "dado", "historia"].includes(m.tipo)).map((m) => m.texto), f.conhecimento.caso_com_numero, f.conhecimento.historia, kit?.numero.texto ?? "", kit?.caso.texto ?? ""];
    // Anos (2013, 2021) não são caso com número.
    mapa.set(f.empresa.nome, new Set([...numerosDe(textos.join("\n"))].filter((x) => !/^(19|20)\d\d$/.test(x))));
  }
  return (marca) => mapa.get(marca) ?? new Set();
}

export async function medir(itens: ItemNota[], fontesDaMarca: (marca: string) => string): Promise<Medidas> {
  const { formulasDoTexto, nomeDaFormula } = await import("@/lib/qualidade/repeticao");
  const { NOMES_COMUNS, NOMES_AMBIGUOS } = await import("@/lib/qualidade/nomes");
  const { planoDoCarrossel } = await import("@/lib/render/visual");
  const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const texto = (it: ItemNota) =>
    it.roteiro ? [it.roteiro.gancho, ...it.roteiro.cenas.map((c: { fala: string; tela?: string }) => `${c.fala} ${c.tela ?? ""}`), it.roteiro.chamada_final, it.roteiro.legenda].join("\n") : [it.post?.gancho, ...(it.post?.slides ?? []).map((s) => `${s.titulo}. ${s.texto}`), it.post?.legenda].join("\n");
  const nomesDe = (t: string) => {
    const s = new Set<string>();
    for (const m of t.matchAll(/(?:\b(Seu|Dona|Dr\.|Dra\.|o|a)\s+)?\b([A-ZÁÉÍÓÚÂÊÔÃÕ][a-záéíóúâêôãõç]{2,})\b/g)) {
      const n = semAcento(m[2]);
      if (NOMES_COMUNS.has(n) && (!NOMES_AMBIGUOS.has(n) || m[1])) s.add(m[2]);
    }
    return s;
  };
  const tweets = itens.filter((i) => i.formato === "print-tweet");
  const carrosseis = itens.filter((i) => i.formato === "carrossel" && i.post);
  const elementos = (it: ItemNota) => planoDoCarrossel({ slides: it.post!.slides }).filter((v) => !["capa", "fim", "liso", "grifo"].includes(v.tipo)).length;
  const comFormula = itens.map((it) => ({ it, f: formulasDoTexto(texto(it)) }));
  const porFormula: Record<string, number> = {};
  let postsComFormulaEmOutraMarca = 0;
  for (const x of comFormula) {
    for (const f of x.f) porFormula[nomeDaFormula(f)] = (porFormula[nomeDaFormula(f)] ?? 0) + 1;
    if (x.f.some((f) => comFormula.some((o) => o.it.marca !== x.it.marca && o.f.includes(f)))) postsComFormulaEmOutraMarca++;
  }
  const marcasDoNome = new Map<string, Set<string>>();
  const marcasDoInventado = new Map<string, Set<string>>();
  for (const it of itens) {
    const fontes = semAcento(fontesDaMarca(it.marca));
    for (const n of nomesDe(texto(it))) {
      (marcasDoNome.get(n) ?? marcasDoNome.set(n, new Set()).get(n)!).add(it.marca);
      if (!new RegExp(`\\b${semAcento(n)}\\b`).test(fontes)) (marcasDoInventado.get(n) ?? marcasDoInventado.set(n, new Set()).get(n)!).add(it.marca);
    }
  }
  const casos = numerosDosCasos();
  const casoComNumero = itens.filter((it) => [...numerosDe(texto(it))].some((n) => casos(it.marca).has(n))).length;
  const duasOuMais = (m: Map<string, Set<string>>) => Object.fromEntries([...m].filter(([, s]) => s.size >= 2).map(([n, s]) => [n, s.size]).sort((a, b) => Number(b[1]) - Number(a[1])));
  return {
    itens: itens.length,
    tweets: { total: tweets.length, acima20: tweets.filter((t) => palavras(t.arte?.post.slides[0]?.texto ?? t.post?.slides[0]?.texto ?? "") > 20).length },
    ganchos: { total: itens.length, acima12: itens.filter((i) => palavras(ganchoDe(i)) > 12).length },
    carrosseis: { total: carrosseis.length, semElementoMotor: carrosseis.filter((c) => !c.post!.slides.some((s) => (s as { visual?: unknown }).visual)).length, menosDe2ElementosRender: carrosseis.filter((c) => elementos(c) < 2).length },
    formulas: { postsComFormulaEmOutraMarca, porFormula },
    nomes: { emDuasOuMaisMarcas: duasOuMais(marcasDoNome), inventadosEmDuasOuMais: duasOuMais(marcasDoInventado) },
    casoComNumero,
  };
}

/** Fontes da marca para o nome "do material": o arquivo do founder fictício (site, fala, conhecimento, memória) e o kit. */
function fontesPorMarca(): (marca: string) => string {
  const mapa = new Map<string, string>();
  for (const n of NICHOS_R8) {
    const f = founder(n);
    const kit = kitDe(n);
    mapa.set(f.empresa.nome, [JSON.stringify(f.empresa), f.founder.fala_onboarding, JSON.stringify(f.conhecimento), ...f.memoria.map((m) => m.texto), kit?.caso.texto ?? ""].join("\n"));
  }
  return (marca) => mapa.get(marca) ?? "";
}

/** O estoque antigo: os 156 itens das notas do Bruno (r8b), com custo e tempo das 25 pautas da R8. */
async function linhaDeBase() {
  const { carregarNotas } = await import("./r10-juiz");
  const itens = carregarNotas().map((n) => n.item);
  const m = await medir(itens, fontesPorMarca());
  const pautas = NICHOS_R8.map((n) => path.join(FICTICIOS, "pautas", `${n}.json`)).filter(existsSync).map((a) => ler<{ usd: number; ms: number; analise: Analise }>(a));
  const pecas = pautas.reduce((s, p) => s + p.analise.posts.length + (p.analise.roteiros?.length ?? 0), 0);
  const custo = { pautas: pautas.length, usdPorPost: pautas.reduce((s, p) => s + p.usd, 0) / pecas, msPorPost: pautas.reduce((s, p) => s + p.ms, 0) / pecas };
  return { medidas: m, custo };
}

async function comparar(nichos: string[]) {
  const antes = await linhaDeBase();
  const lista = escolhidos(nichos);
  const depois = await medir(lista.map((x) => x.item), fontesPorMarca());
  const custo = { usdPorPost: lista.reduce((s, x) => s + x.usdPorPost, 0) / lista.length, msPorPost: lista.reduce((s, x) => s + x.msPorPost, 0) / lista.length };
  const { carregarNotas } = await import("./r10-juiz");
  const fontes = fontesPorMarca();
  const portaoAntes = await medirPeloPortao(carregarNotas().map((n) => n.item), fontes);
  const portaoDepois = await medirPeloPortao(lista.map((x) => x.item), fontes);
  // As 12 pautas inteiras (todas as peças, não só as 20), para a taxa não depender da escolha.
  const todosItens = todosOsItens(nichos);
  const todas = todosItens.map((x) => x.item);
  const formatosPorPauta = Object.fromEntries(nichos.map((n) => [n, todosItens.filter((x) => x.nicho === n).map((x) => x.item.formato).join(", ")]));
  const r = { antes: { ...antes, portao: portaoAntes }, depois: { medidas: depois, custo, portao: portaoDepois }, depois_todas: { medidas: await medir(todas, fontes), portao: await medirPeloPortao(todas, fontes), formatos_por_pauta: formatosPorPauta } };
  gravar(path.join(PASTA, "comparacao.json"), r);
  console.log(JSON.stringify(r, null, 1));
}

// ---------- Juiz (IA) ----------

async function juiz(nichos: string[]) {
  const { julgar, sistemaDoJuiz, paraJuiz, contextoDaLeva, carregarNotas, VERSAO_JUIZ, somarGasto } = await import("./r10-juiz");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const notas = carregarNotas();
  const sistema = sistemaDoJuiz(notas, await contextoDaLeva(notas.map((n) => n.item)));
  const lista = escolhidos(nichos);
  // O contexto da leva nova: os outros posts da marca e o que se repete entre as marcas DA AMOSTRA.
  const leva = await contextoDaLeva(lista.map((x) => x.item));
  const arq = path.join(PASTA, `juiz-${VERSAO_JUIZ}.json`);
  const feitas = existsSync(arq) ? ler<Record<string, unknown>>(arq) : {};
  for (const x of lista) {
    if (feitas[x.item.id]) continue;
    const ctx = { ...leva.get(x.item.id), moldeNovo: true, ...(x.item._fotoKit ? { fotoReal: x.item._fotoKit } : {}) };
    const { valor, dolares } = await medirCusto(() => julgar(sistema, paraJuiz(x.item, ctx), "sonnet"));
    somarGasto(PARTE_GASTO, dolares);
    feitas[x.item.id] = { ...valor, usd: dolares, kit: x.kit, formato: x.item.formato };
    gravar(arq, feitas);
  }
  // O estoque antigo na mesma régua: as 70 notas do juiz v1 (dev e teste da calibração).
  const antigas = ["dev", "teste"].flatMap((c) => {
    const f = path.join(RAIZ, `data/qualidade/r10/juiz/respostas-${c}-sonnet-${VERSAO_JUIZ}.json`);
    return existsSync(f) ? Object.values(ler<Record<string, { nota: number; salvaria: number; aprovaria: string }>>(f)) : [];
  });
  const novas = Object.values(feitas) as { nota: number; salvaria: number; aprovaria: string; kit: boolean }[];
  const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
  const resumo = (xs: { nota: number; salvaria: number; aprovaria: string }[]) => ({ n: xs.length, nota: media(xs.map((x) => x.nota)), salvaria: media(xs.map((x) => x.salvaria)), pouco: xs.filter((x) => x.aprovaria !== "refaria").length });
  const r = { antigo: resumo(antigas), novo: resumo(novas), novo_com_kit: resumo(novas.filter((x) => x.kit)), novo_sem_kit: resumo(novas.filter((x) => !x.kit)) };
  gravar(path.join(PASTA, "juiz-resumo.json"), r);
  console.log(JSON.stringify(r, null, 1));
}


// ---------- Portão pelo log das pautas (sem IA) ----------

/**
 * O que o portão fez em cada pauta, pelo log: códigos da 1ª passada por peça ("[analyze] portão: <id> <códigos>"),
 * reprovados e limpos na reescrita (linhas de resumo), peças que saíram com o item do portão em precisa_revisao e
 * pedidos de kit ou de fotos.
 */
export async function portaoPeloLog(nichos: string[]) {
  const { PREFIXO_PORTAO } = await import("@/lib/qualidade/portao");
  const codigos: Record<string, number> = {};
  const r = { pautas: 0, pecas: 0, posts: 0, roteiros: 0, barrados_1a: { posts: 0, roteiros: 0 }, limpos_na_reescrita: { posts: 0, roteiros: 0 }, precisa_revisar_portao: { posts: 0, roteiros: 0 }, precisa_revisar_qualquer: { posts: 0, roteiros: 0 }, roteiros_fora: 0, pedidos: {} as Record<string, number>, pautas_com_pedido: 0, codigos };
  for (const n of nichos) {
    const arq = path.join(PAUTAS, `${n}.json`);
    if (!existsSync(arq)) continue;
    const p = ler<PautaGerada>(arq);
    r.pautas++;
    r.posts += p.analise.posts.length;
    r.roteiros += p.analise.roteiros?.length ?? 0;
    for (const l of p.log) {
      const m = l.match(/^\[analyze\] portão: (\S+) (\S+)$/);
      if (m) {
        const roteiro = /-v\d+$/.test(m[1]);
        r.barrados_1a[roteiro ? "roteiros" : "posts"]++;
        for (const c of m[2].split(",")) codigos[c] = (codigos[c] ?? 0) + 1;
      }
      const a = l.match(/^\[analyze\] portão(?: \(post \d+\))?: (\d+) posts reprovados, (\d+) limpos/);
      if (a) r.limpos_na_reescrita.posts += Number(a[2]);
      const b = l.match(/^\[analyze\] portão dos roteiros: (\d+) reprovados, (\d+) limpos/);
      if (b) r.limpos_na_reescrita.roteiros += Number(b[2]);
      const f = l.match(/^\[analyze\] roteiros: (\d+) fora/);
      if (f) r.roteiros_fora += Number(f[1]);
    }
    let pediu = false;
    for (const x of p.analise.posts) {
      if ((x.precisa_revisao ?? []).some((t) => t.startsWith(PREFIXO_PORTAO))) r.precisa_revisar_portao.posts++;
      if ((x.precisa_revisao ?? []).length) r.precisa_revisar_qualquer.posts++;
      const k = (x as { pedido_kit?: { fotos: number; numero: boolean; para: string } }).pedido_kit;
      if (k) {
        pediu = true;
        const nome = k.para.includes("antes e depois") ? "2 fotos do antes e depois" : k.numero ? "kit (3 fotos e 1 número)" : "3 fotos";
        r.pedidos[nome] = (r.pedidos[nome] ?? 0) + 1;
      }
    }
    for (const x of p.analise.roteiros ?? []) {
      const rev = (x as { precisa_revisao?: string[] }).precisa_revisao ?? [];
      if (rev.some((t) => t.startsWith(PREFIXO_PORTAO))) r.precisa_revisar_portao.roteiros++;
      if (rev.length) r.precisa_revisar_qualquer.roteiros++;
    }
    if (pediu) r.pautas_com_pedido++;
  }
  r.pecas = r.posts + r.roteiros;
  return r;
}

// ---------- Medidas com as regras do portão, iguais no estoque antigo e na amostra (sem IA) ----------

/** O item das notas como o portão lê: post (PostGerado) ou roteiro (RoteiroVideo). */
function paraPortao(it: ItemNota): { post?: PostGerado; roteiro?: RoteiroVideo } {
  if (it.roteiro) return { roteiro: { id: it.id, rede: it.rede, ...it.roteiro } as unknown as RoteiroVideo };
  const a = it.arte?.post;
  const p = it.post;
  return {
    post: {
      id: it.id, rede_principal: (a?.rede_principal ?? it.rede) as PostGerado["rede_principal"], formato: (a?.formato ?? it.formato) as PostGerado["formato"], template: (a?.template ?? "capa-gancho") as PostGerado["template"],
      gancho: p?.gancho ?? a?.gancho ?? "", slides: (a?.slides ?? p?.slides ?? []) as PostGerado["slides"], legendas: { [it.rede]: p?.legenda ?? "" } as PostGerado["legendas"],
      hashtags: p?.hashtags ?? a?.hashtags ?? [], padrao_inspirador: "", por_que: "", ...(a?.destaque ? { destaque: a.destaque } : {}),
    } as PostGerado,
  };
}

/** Público da marca pelo arquivo do founder fictício (as marcas reais da amostra antiga ficam sem). */
function publicoDaMarca(): (marca: string) => string {
  const m = new Map(NICHOS_R8.map((n) => {
    const f = founder(n);
    return [f.empresa.nome, f.publico_alvo] as const;
  }));
  return (marca) => m.get(marca) ?? "";
}

export async function medirPeloPortao(itens: ItemNota[], fontesDaMarca: (marca: string) => string) {
  const { portao } = await import("@/lib/qualidade/portao");
  const { portaoRoteiro } = await import("@/lib/qualidade/portao-roteiro");
  const { mede } = await import("@/lib/render/mede");
  const { publicoEhEmpresa } = await import("@/lib/motor/leitor");
  const { NICHOS_SAUDE } = await import("@/lib/types");
  const publico = publicoDaMarca();
  const codigos: Record<string, number> = {};
  let barrados = 0;
  let linkedinPublicoFinal = 0;
  let linkedin = 0;
  for (const it of itens) {
    const x = paraPortao(it);
    const ctx = { nicho: it.nicho, saude: (NICHOS_SAUDE as readonly string[]).includes(it.nicho), marca: { nome: it.marca }, ignorar: [it.marca], fontes: fontesDaMarca(it.marca), mede, ignorarPreencher: true };
    let r: { codigo: string }[] = [];
    try {
      r = x.post ? portao(x.post, ctx) : portaoRoteiro(x.roteiro!, ctx);
    } catch (e) {
      console.error(`portão falhou em ${it.id}: ${e instanceof Error ? e.message : e}`);
    }
    if (r.length) barrados++;
    for (const c of new Set(r.map((m) => m.codigo))) codigos[c] = (codigos[c] ?? 0) + 1;
    if (it.rede === "linkedin") {
      linkedin++;
      if (!publicoEhEmpresa(it.nicho, publico(it.marca))) linkedinPublicoFinal++;
    }
  }
  return {
    itens: itens.length, barrados_pelo_portao_atual: barrados, codigos,
    cta_no_meio: codigos["cta-no-meio"] ?? 0,
    promessa_quebrada: (codigos["promessa-contavel"] ?? 0) + (codigos["salve-sem-item"] ?? 0),
    canal: { linkedin, linkedin_com_publico_final: linkedinPublicoFinal, cta_rede_errada: codigos["cta-rede-errada"] ?? 0 },
  };
}

// ---------- Custo e tempo (sem IA) ----------

export function custoETempo(nichos: string[]) {
  const novas = nichos.map((n) => path.join(PAUTAS, `${n}.json`)).filter(existsSync).map((a) => ler<PautaGerada>(a));
  const porEtapa: Record<string, { s: number; usd: number }> = {};
  let maiorChamada = { ms: 0, linha: "" };
  for (const p of novas) {
    for (const l of p.log) {
      const e = l.match(/^\[analyze\] etapas: (.*)$/);
      if (e)
        for (const parte of e[1].split(" | ")) {
          const m = parte.match(/^(.*) ([\d.]+)s US\$([\d.]+)$/);
          if (!m) continue;
          const nome = m[1].replace(/ \((post|roteiro) \d+\)$/, "").replace(/ \(\w+ \d+\)$/, "");
          porEtapa[nome] ??= { s: 0, usd: 0 };
          porEtapa[nome].s += Number(m[2]);
          porEtapa[nome].usd += Number(m[3]);
        }
      const c = l.match(/^\[ia\] .* (\d+)ms$/);
      if (c && Number(c[1]) > maiorChamada.ms) maiorChamada = { ms: Number(c[1]), linha: l.replace(/entrada=.*$/, "").slice(0, 80) };
    }
  }
  const pecas = novas.reduce((s, p) => s + p.analise.posts.length + (p.analise.roteiros?.length ?? 0), 0);
  const antigas = NICHOS_R8.map((n) => path.join(FICTICIOS, "pautas", `${n}.json`)).filter(existsSync).map((a) => ler<{ usd: number; ms: number; analise: Analise }>(a));
  const pecasAntigas = antigas.reduce((s, p) => s + p.analise.posts.length + (p.analise.roteiros?.length ?? 0), 0);
  const gastoAntigo = existsSync(path.join(FICTICIOS, "gasto.json")) ? ler<Record<string, number>>(path.join(FICTICIOS, "gasto.json")) : {};
  const r = {
    depois: {
      pautas: novas.length, pecas, usd_por_pauta: novas.reduce((s, p) => s + p.usd, 0) / novas.length, s_por_pauta: novas.reduce((s, p) => s + p.ms, 0) / novas.length / 1000,
      usd_por_peca: novas.reduce((s, p) => s + p.usd, 0) / pecas, s_por_peca: novas.reduce((s, p) => s + p.ms, 0) / pecas / 1000,
      maior_chamada_s: maiorChamada.ms / 1000, maior_chamada: maiorChamada.linha,
      por_etapa_media_por_pauta: Object.fromEntries(Object.entries(porEtapa).map(([k, v]) => [k, { s: Math.round((v.s / novas.length) * 10) / 10, usd: Math.round((v.usd / novas.length) * 10000) / 10000 }])),
    },
    antes: {
      pautas: antigas.length, pecas: pecasAntigas, usd_por_pauta: antigas.reduce((s, p) => s + p.usd, 0) / antigas.length, s_por_pauta: antigas.reduce((s, p) => s + p.ms, 0) / antigas.length / 1000,
      usd_por_peca: antigas.reduce((s, p) => s + p.usd, 0) / pecasAntigas, s_por_peca: antigas.reduce((s, p) => s + p.ms, 0) / pecasAntigas / 1000,
      gasto_json: gastoAntigo,
    },
  };
  gravar(path.join(PASTA, "custo.json"), r);
  return r;
}

// ---------- Arquivo para o /admin/notas (sem IA; sobe as imagens ao R2) ----------

async function arquivoDasNotas(nichos: string[]) {
  const { r2 } = await import("@/lib/video/r2");
  const cliente = r2();
  if (!cliente) throw new Error("Falta o R2 (as fotos das notas vêm de lá).");
  const lista = escolhidos(nichos);
  const itens: ItemNota[] = [];
  const fontes: Record<string, { origem: string; forca: number; controle: boolean }> = {};
  const pendentes: { key: string; arquivo: string; erro: string }[] = [];
  for (const x of lista) {
    const { _imagem, _fotoKit, ...item } = x.item;
    void _fotoKit;
    if (item.arte && _imagem && existsSync(_imagem)) {
      const key = `qualidade/r10/${NOME_PASTA}/${path.basename(path.dirname(_imagem))}-${path.basename(_imagem)}`;
      // Com o R2 fora do ar, a chave entra no arquivo e a foto vai para a lista de pendentes (rodar --notas de novo sobe).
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
    itens.push(item);
    fontes[item.id] = { origem: `r10-amostra:${x.nicho}${x.kit ? ":kit" : ""}`, forca: 7, controle: false };
  }
  const versao = `r10-${hash(itens.map((i) => i.id).sort().join(","), 8)}`;
  const amostra = { versao, criado_em: new Date().toISOString().slice(0, 10), descricao: `${itens.length} peças do motor da Rodada 10 para ${nichos.length} founders fictícios (metade com o kit de fotos do Pexels). Montado por scripts/r10-amostra.ts --notas; não sobrescreve data/qualidade/amostra-notas.json.`, itens, fontes };
  gravar(path.join(PASTA, "amostra-notas-r10.json"), amostra);
  gravar(path.join(PASTA, "r2-pendentes.json"), pendentes);
  console.log(`amostra ${versao}: ${itens.length} itens, ${itens.filter((i) => i.arte?.foto).length} com foto, ${pendentes.length} ainda sem subir ao R2${pendentes.length ? ` (${pendentes[0].erro})` : ""}`);
}

// ---------- Linha de comando ----------

function carregarEnv() {
  for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function principal() {
  carregarEnv();
  const nichos = foundersDaAmostra(Number(opc("--founders")) || 12);
  const vazio = tem("--sem-kit-vazio");
  if (tem("--preparar")) return preparar(nichos, vazio);
  if (tem("--gerar")) return gerar(nichos, vazio);
  if (tem("--capas")) return capas(nichos);
  if (tem("--escolher")) return escolher(nichos);
  if (tem("--portao")) return void (await portaoDosEscolhidos(nichos));
  if (tem("--render")) return render(nichos);
  if (tem("--comparar")) return comparar(nichos);
  if (tem("--juiz")) return juiz(nichos);
  if (tem("--portao-log")) {
    const r = await portaoPeloLog(nichos);
    gravar(path.join(PASTA, "portao-log.json"), r);
    return console.log(JSON.stringify(r, null, 1));
  }
  if (tem("--custo")) return console.log(JSON.stringify(custoETempo(nichos), null, 1));
  if (tem("--notas")) return arquivoDasNotas(nichos);
  if (tem("--linha-de-base")) {
    const r = await linhaDeBase();
    gravar(path.join(PASTA, "linha-de-base.json"), r);
    return console.log(JSON.stringify(r, null, 1));
  }
  throw new Error("Use --preparar, --gerar --liberado, --capas, --escolher, --portao, --render, --comparar, --juiz ou --linha-de-base.");
}

// Só roda pela linha de comando (o r10-banca.ts importa as funções).
if (/r10-amostra\.ts$/.test(argv[1] ?? ""))
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
// O relatório (docs/pesquisa/r10-amostra.md) sai depois da geração, com os números de comparacao.json, portao.json e
// juiz-resumo.json; RELATORIO fica como o destino combinado.
void RELATORIO;
