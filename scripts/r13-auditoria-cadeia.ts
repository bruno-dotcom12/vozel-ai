// Auditoria da cadeia de virais da Rodada 13 (Prisma). De graça: sem IA, só leitura do banco de produção (.env.local).
//
//   Parte A (o radar por nicho, os 45): posts coletados, virais, análises versão 8 ok, modelos, modelos com receita
//   (post e Reels) e quantos o viraisParaOLote daria ao nicho (próprios x emprestados), com o código real do motor.
//   Parte B (pautas geradas): por post e roteiro, o viral de origem (existe no banco, é modelo com receita, mesmo
//   formato, lâminas ±1, a capa dele chega à arte, gancho no teto) e a régua do Bruno (R$, rótulo, lista, "salve e
//   mande", nomes e cenários repetidos entre marcas, viral repetido no lote). Medidas em scripts/r13-medidas.ts.
//
//   npx tsx --tsconfig tsconfig.json scripts/r13-auditoria-cadeia.ts                      (Parte A e a simulação do --preparar, se houver)
//   npx tsx --tsconfig tsconfig.json scripts/r13-auditoria-cadeia.ts --pautas data/qualidade/r13/amostra/pautas
//   npx tsx --tsconfig tsconfig.json scripts/r13-auditoria-cadeia.ts --conta email@x.com [--ultimas 3]
//   --so-b pula a Parte A (e lê a última Parte A gravada, se houver).
//
// Saídas: docs/pesquisa/r13-auditoria-cadeia.md e data/qualidade/r13/auditoria-cadeia.json.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Analise, Nicho, PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { ViralRadar } from "@/lib/radar/contrato";
import type { MoldeCapa } from "@/lib/render/capa-viral";
import { casamentoDoLog, checarPost, checarRoteiro, repetidos, repetidosEntreMarcas, veredito, type LinhaPost, type LinhaRoteiro, type ViralAuditado } from "./r13-medidas";

const RAIZ = process.cwd();
const SAIDA_JSON = path.join(RAIZ, "data/qualidade/r13/auditoria-cadeia.json");
const SAIDA_MD = path.join(RAIZ, "docs/pesquisa/r13-auditoria-cadeia.md");
const SIMULACAO = path.join(RAIZ, "data/qualidade/r13/amostra/simulacao.json");
const MARCADOR_NOTAS = "<!-- achados escritos à mão: o script preserva daqui para baixo -->";
/** Posts por pauta no app (o lote que a pauta pede): o nicho "dá um lote" com pelo menos isso de modelos de post. */
const POSTS_POR_PAUTA = 4;
const ROTEIROS_POR_PAUTA = 2;

const argv = process.argv;
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

export function carregarEnv() {
  // A worktree pode não ter o .env.local: cai no do repositório principal.
  const candidatos = [path.join(RAIZ, ".env.local"), path.join(RAIZ, "../../../.env.local")];
  const arq = candidatos.find(existsSync);
  if (!arq) throw new Error("Falta o .env.local (leitura do banco de produção).");
  for (const l of readFileSync(arq, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function cliente() {
  const { clienteRadar } = await import("@/lib/radar/analise-banco");
  return clienteRadar();
}

// ---------- Parte A ----------

export interface LinhaNicho {
  nicho: Nicho;
  posts: number;
  virais: number;
  analises_v8_ok: number;
  /** Virais com análise ok numa versão antes da 8 (esperam a reanálise com a receita). */
  virais_antes_v8: number;
  /** Virais sem análise ok (nunca analisados ou falharam). */
  virais_sem_analise: number;
  modelos: number;
  modelos_com_receita_post: number;
  modelos_com_receita_reels: number;
  lote: { posts_proprios: number; posts_emprestados: number; reels_proprios: number; reels_emprestados: number };
  /** Dá um lote só com modelos próprios (4 posts e 2 Reels) / com os emprestados. */
  da_lote_proprio: boolean;
  da_lote: boolean;
}

/** As colunas do post que o viralDaLinha lê (as mesmas do repositório do radar). */
const COLUNAS = "id, fonte, nicho, rede, usuario, legenda, permalink, publicado_em, curtidas, comentarios, visualizacoes, seguidores_na_leitura, multiplo, viral, idioma, lido_em, nicho_analises(*), nicho_perfis(nome, origem, pais, seguidores)";

/** Filtros do PostgREST que a contagem usa. */
interface Filtro {
  eq(c: string, v: unknown): Filtro;
  gte(c: string, v: unknown): Filtro;
}

async function contar(tabela: string, f: (q: Filtro) => Filtro): Promise<number> {
  const c = await cliente();
  const r = (await (f(c.from(tabela).select("*", { count: "exact", head: true }) as unknown as Filtro) as unknown as PromiseLike<unknown>)) as { count: number | null; error: { message: string } | null };
  if (r.error) throw new Error(`${tabela}: ${r.error.message}`);
  return r.count ?? 0;
}

export async function parteA(): Promise<LinhaNicho[]> {
  const { NICHOS } = await import("@/lib/types");
  const { viralDaLinha } = await import("@/lib/radar/banco");
  const { serveDeOrigem, viraisParaOLote } = await import("@/lib/radar/origem");
  const c = await cliente();
  const out: LinhaNicho[] = [];
  for (const { id: nicho } of NICHOS) {
    const [posts, virais, v8] = await Promise.all([
      contar("nicho_posts", (q) => q.eq("nicho", nicho)),
      contar("nicho_posts", (q) => q.eq("nicho", nicho).eq("viral", true)),
      contar("nicho_analises", (q) => q.eq("nicho", nicho).eq("status", "ok").gte("versao", 8)),
    ]);
    const { data, error } = await c.from("nicho_posts").select(COLUNAS).eq("nicho", nicho).eq("viral", true).limit(2000);
    if (error) throw new Error(`virais de ${nicho}: ${error.message}`);
    const linhas = (data ?? []) as Record<string, unknown>[];
    const vs = linhas.map(viralDaLinha);
    const analise = (r: Record<string, unknown>) => (Array.isArray(r.nicho_analises) ? r.nicho_analises[0] : r.nicho_analises) as { status?: string; versao?: number } | null;
    const lote = await viraisParaOLote(nicho);
    const conta = (xs: { emprestado: boolean }[], emp: boolean) => xs.filter((x) => x.emprestado === emp).length;
    const l: LinhaNicho = {
      nicho, posts, virais, analises_v8_ok: v8,
      virais_antes_v8: linhas.filter((r) => analise(r)?.status === "ok" && (analise(r)?.versao ?? 1) < 8).length,
      virais_sem_analise: linhas.filter((r) => analise(r)?.status !== "ok").length,
      modelos: vs.filter((v) => v.modelo).length,
      modelos_com_receita_post: vs.filter((v) => serveDeOrigem(v) && v.formato !== "video").length,
      modelos_com_receita_reels: vs.filter((v) => serveDeOrigem(v) && v.formato === "video").length,
      lote: { posts_proprios: conta(lote.posts, false), posts_emprestados: conta(lote.posts, true), reels_proprios: conta(lote.videos, false), reels_emprestados: conta(lote.videos, true) },
      da_lote_proprio: false,
      da_lote: false,
    };
    l.da_lote_proprio = l.lote.posts_proprios >= POSTS_POR_PAUTA && l.lote.reels_proprios >= ROTEIROS_POR_PAUTA;
    l.da_lote = l.lote.posts_proprios + l.lote.posts_emprestados >= POSTS_POR_PAUTA && l.lote.reels_proprios + l.lote.reels_emprestados >= ROTEIROS_POR_PAUTA;
    out.push(l);
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  return out;
}

// ---------- Parte B ----------

/** Uma pauta para auditar: a da amostra (PautaGerada) ou a salva de uma conta (a Analise do banco). */
export interface PautaAuditada {
  origem: string;
  analise: Analise;
  /** Capas por IA da amostra (post.id -> caminho), para saber se a capa tem foto. */
  capas?: Record<string, string>;
}

export interface ResultadoB {
  pautas: number;
  posts: (LinhaPost & { pauta: string; marca: string; nicho: string; formato: string; template: string })[];
  roteiros: (LinhaRoteiro & { pauta: string; marca: string; nicho: string })[];
  lotes: {
    pauta: string; marca: string; com_lista: number; salve_mande: number; virais_repetidos: string[]; sem_viral_origem_log: string[];
    /** Casamento empresa x viral: quantas vagas a IA casou, pelo log ("casamento: N de M vagas pela IA"); null sem log. */
    casamento?: { pela_ia: number; vagas: number } | null;
  }[];
  entre_marcas: { nomes: Record<string, number>; cenarios: Record<string, number> };
}

/** Os virais pelos ids, no formato da auditoria (20 por consulta, o teto do filtro). */
export async function viraisPorId(ids: string[]): Promise<Map<string, ViralAuditado>> {
  const { buscarVirais } = await import("@/lib/radar/consultas");
  const { serveDeOrigem } = await import("@/lib/radar/origem");
  const out = new Map<string, ViralAuditado>();
  const unicos = [...new Set(ids)];
  for (let i = 0; i < unicos.length; i += 20) {
    const { virais } = await buscarVirais({ ids: unicos.slice(i, i + 20), fontes: ["meta-business-discovery", "simulada"], so_virais: false, limite: 20 });
    for (const v of virais as ViralRadar[])
      out.set(v.id, { id: v.id, nicho: v.nicho, formato: v.formato, modelo: serveDeOrigem(v), receita: v.receita ?? null, texto_gancho: v.texto_gancho });
  }
  return out;
}

/** Nomes próprios comuns (a mesma régua da r10) e os cenários contados como caso real (a mesma régua do portão). */
async function termosDe(): Promise<{ nomes: (t: string) => string[]; cenarios: (t: string) => string[] }> {
  const { NOMES_COMUNS, NOMES_AMBIGUOS } = await import("@/lib/qualidade/nomes");
  const { cenariosDoTexto } = await import("@/lib/qualidade/cenarios");
  const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return {
    nomes: (t) => {
      const s = new Set<string>();
      for (const m of t.matchAll(/(?:\b(Seu|Dona|Dr\.|Dra\.|o|a)\s+)?\b([A-ZÁÉÍÓÚÂÊÔÃÕ][a-záéíóúâêôãõç]{2,})\b/g)) {
        const n = semAcento(m[2]);
        if (NOMES_COMUNS.has(n) && (!NOMES_AMBIGUOS.has(n) || m[1])) s.add(m[2]);
      }
      return [...s];
    },
    cenarios: (t) => cenariosDoTexto(t),
  };
}

const textoDoPost = (p: PostGerado) => [p.gancho, ...(p.slides ?? []).flatMap((s) => [s.titulo, s.texto]), ...Object.values(p.legendas ?? {})].join("\n");
const textoDoRoteiro = (r: RoteiroVideo) => [r.gancho, ...r.cenas.map((c) => `${c.fala} ${c.tela ?? ""}`), r.legenda ?? "", r.chamada_final ?? ""].join("\n");

/** O molde que a arte desenha hoje para a capa do post (plano da Vitral) e se a capa tem foto. */
async function moldeDaArte(): Promise<(p: PostGerado, a: Analise, foto: boolean) => MoldeCapa | null> {
  const { planoDaCapaViral } = await import("@/lib/render/plano-capa");
  const { temaDaMarca, TAMANHOS, tamanhoPadrao } = await import("@/lib/render/tema");
  return (p, a, foto) => {
    const brand = { ...a.brand, paleta: { ...a.brand.paleta, todas: a.brand.paleta.todas ?? [] } };
    const { w, h } = TAMANHOS[tamanhoPadrao(p.rede_principal, p.template === "capa-gancho")];
    try {
      return planoDaCapaViral({ post: p, template: p.template, tema: temaDaMarca(brand), w, h, foto, rosto: false, nome: a.brand.nome, dominio: "" })?.molde ?? null;
    } catch (e) {
      console.error(`plano da capa caiu em ${p.id}: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  };
}

export async function parteB(pautas: PautaAuditada[], logs: Record<string, string[]> = {}): Promise<ResultadoB> {
  const ids = pautas.flatMap((x) => [...x.analise.posts.map((p) => p.viral_origem?.id), ...(x.analise.roteiros ?? []).map((r) => r.viral_origem?.id)]).filter((v): v is string => !!v);
  const virais = await viraisPorId(ids);
  const molde = await moldeDaArte();
  const termos = await termosDe();
  const r: ResultadoB = { pautas: pautas.length, posts: [], roteiros: [], lotes: [], entre_marcas: { nomes: {}, cenarios: {} } };
  const porMarca: { marca: string; nomes: string[]; cenarios: string[] }[] = [];
  for (const x of pautas) {
    const a = x.analise;
    const marca = a.brand.nome;
    const linhas: LinhaPost[] = [];
    for (const p of a.posts) {
      const foto = !!(p.midia_id || x.capas?.[p.id] || p.imagem);
      const l = checarPost(p, p.viral_origem ? virais.get(p.viral_origem.id) ?? null : null, { molde: molde(p, a, foto), foto, rosto: false });
      linhas.push(l);
      r.posts.push({ ...l, pauta: x.origem, marca, nicho: a.nicho, formato: p.formato, template: p.template });
      porMarca.push({ marca, nomes: termos.nomes(textoDoPost(p)), cenarios: termos.cenarios(textoDoPost(p)) });
    }
    for (const rt of a.roteiros ?? []) {
      r.roteiros.push({ ...checarRoteiro(rt, rt.viral_origem ? virais.get(rt.viral_origem.id) ?? null : null), pauta: x.origem, marca, nicho: a.nicho });
      porMarca.push({ marca, nomes: termos.nomes(textoDoRoteiro(rt)), cenarios: termos.cenarios(textoDoRoteiro(rt)) });
    }
    r.lotes.push({
      pauta: x.origem, marca,
      com_lista: linhas.filter((l) => l.lista).length,
      salve_mande: linhas.filter((l) => l.salve_mande).length,
      virais_repetidos: repetidos([...a.posts.map((p) => p.viral_origem?.id), ...(a.roteiros ?? []).map((rt) => rt.viral_origem?.id)].filter((v): v is string => !!v)),
      sem_viral_origem_log: (logs[x.origem] ?? []).filter((l) => l.includes("sem_viral_origem")),
      casamento: casamentoDoLog(logs[x.origem] ?? []),
    });
  }
  r.entre_marcas = {
    nomes: repetidosEntreMarcas(porMarca.map((m) => ({ marca: m.marca, termos: m.nomes }))),
    cenarios: repetidosEntreMarcas(porMarca.map((m) => ({ marca: m.marca, termos: m.cenarios }))),
  };
  return r;
}

/** As pautas da amostra: um arquivo ou uma pasta de PautaGerada (scripts/r13-amostra.ts). */
export function pautasDoArquivo(alvo: string): { pautas: PautaAuditada[]; logs: Record<string, string[]> } {
  const arqs = statSync(alvo).isDirectory() ? readdirSync(alvo).filter((f) => f.endsWith(".json")).map((f) => path.join(alvo, f)) : [alvo];
  const pautas: PautaAuditada[] = [];
  const logs: Record<string, string[]> = {};
  for (const f of arqs.sort()) {
    const p = ler<{ nicho?: string; analise: Analise; capas?: Record<string, string>; log?: string[] }>(f);
    const origem = p.nicho ?? path.basename(f, ".json");
    pautas.push({ origem, analise: p.analise, capas: p.capas });
    logs[origem] = p.log ?? [];
  }
  return { pautas, logs };
}

/** As últimas pautas salvas de uma conta (tabela analises, só leitura). */
async function pautasDaConta(email: string, ultimas: number): Promise<PautaAuditada[]> {
  const c = await cliente();
  const { data, error } = await c.from("analises").select("id, dados, criado_em").eq("email", email.toLowerCase()).order("criado_em", { ascending: false }).limit(ultimas);
  if (error) throw new Error(`pautas da conta: ${error.message}`);
  return ((data ?? []) as { id: string; dados: Analise; criado_em: string }[]).map((x) => ({ origem: `conta:${x.id.slice(0, 8)}:${String(x.criado_em).slice(0, 10)}`, analise: x.dados }));
}

// ---------- Relatório ----------

const sn = (b: boolean | null) => (b === null ? "-" : b ? "sim" : "**não**");

interface Simulacao {
  founders: { nicho: string; candidatos?: { posts: number; posts_emprestados: number; reels: number; reels_emprestados: number }; posts: { indice: number; viral: { id: string; nicho: string; emprestado: boolean; formato: string; layout: string } | null }[]; roteiros: { indice: number; viral: { id: string; emprestado: boolean } | null }[] }[];
}

export function relatorio(a: LinhaNicho[] | null, b: ResultadoB | null, sim: Simulacao | null, fonteB: string | null): string {
  const L: string[] = [];
  L.push("# Rodada 13: auditoria da cadeia de virais", "");
  L.push(`Gerado por \`scripts/r13-auditoria-cadeia.ts\` em ${new Date().toISOString().slice(0, 16).replace("T", " ")} (UTC), só leitura do banco de produção, sem IA.`, "");
  if (a) {
    const comModelo = a.filter((x) => x.modelos_com_receita_post > 0);
    const tot = (k: keyof LinhaNicho) => a.reduce((s, x) => s + (x[k] as number), 0);
    L.push("## Parte A: o radar por nicho", "");
    L.push(`Totais: ${tot("posts")} posts, ${tot("virais")} virais, ${tot("analises_v8_ok")} análises versão 8 ok, ${tot("modelos")} modelos, ${tot("modelos_com_receita_post")} modelos de post com receita e ${tot("modelos_com_receita_reels")} de Reels; ${tot("virais_antes_v8")} virais ainda com análise antes da 8 e ${tot("virais_sem_analise")} sem análise ok.`, "");
    const postsOk = (x: LinhaNicho) => x.lote.posts_proprios + x.lote.posts_emprestados >= POSTS_POR_PAUTA;
    const reelsOk = (x: LinhaNicho) => x.lote.reels_proprios + x.lote.reels_emprestados >= ROTEIROS_POR_PAUTA;
    /** Modelos próprios com receita que o lote não vê: publicados há mais de 180 dias (a janela do viraisParaOLote). */
    const foraDaJanela = (x: LinhaNicho) => x.modelos_com_receita_post + x.modelos_com_receita_reels - x.lote.posts_proprios - x.lote.reels_proprios;
    L.push(`Nichos com modelo de post com receita próprio: ${comModelo.length} de ${a.length}. Os 4 posts de uma pauta têm viral de origem (próprio ou emprestado) em ${a.filter(postsOk).length} nichos (só com os próprios: ${a.filter((x) => x.lote.posts_proprios >= POSTS_POR_PAUTA).length}); os 2 roteiros têm Reels de origem em ${a.filter(reelsOk).length}. Modelos próprios com receita fora da janela de 180 dias do lote: ${a.reduce((s, x) => s + foraDaJanela(x), 0)}.`, "");
    L.push("| Nicho | Posts | Virais | v8 ok | Antes da v8 | Sem análise | Modelos | Receita post | Receita Reels | Fora dos 180 dias | Lote: posts próprios + emprestados | Lote: Reels próprios + emprestados | 4 posts | 2 roteiros |");
    L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const x of a)
      L.push(`| ${x.nicho} | ${x.posts} | ${x.virais} | ${x.analises_v8_ok} | ${x.virais_antes_v8} | ${x.virais_sem_analise} | ${x.modelos} | ${x.modelos_com_receita_post} | ${x.modelos_com_receita_reels} | ${foraDaJanela(x)} | ${x.lote.posts_proprios} + ${x.lote.posts_emprestados} | ${x.lote.reels_proprios} + ${x.lote.reels_emprestados} | ${postsOk(x) ? (x.lote.posts_proprios >= POSTS_POR_PAUTA ? "sim" : "emprestado") : "**não**"} | ${reelsOk(x) ? "sim" : "**não**"} |`);
    const porque = (x: LinhaNicho) => (x.virais_antes_v8 ? `: ${x.virais_antes_v8} virais esperam a reanálise` : x.virais === 0 ? ": sem viral" : foraDaJanela(x) ? `: ${foraDaJanela(x)} modelos fora dos 180 dias` : "");
    const semPosts = a.filter((x) => !postsOk(x));
    const semReels = a.filter((x) => !reelsOk(x));
    L.push("", `**Veredito A (posts):** ${semPosts.length ? `falha em ${semPosts.length} nichos (${semPosts.map((x) => `${x.nicho} ${x.lote.posts_proprios + x.lote.posts_emprestados}/4${porque(x)}`).join("; ")})` : "passa: todo nicho dá 4 posts com viral de origem"}.`, "");
    L.push(`**Veredito A (roteiros):** ${semReels.length ? `falha em ${semReels.length} nichos (${semReels.map((x) => `${x.nicho} ${x.lote.reels_proprios + x.lote.reels_emprestados}/2${porque(x)}`).join("; ")})` : "passa"}.`, "");
  }
  if (sim) {
    const slots = sim.founders.flatMap((f) => f.posts);
    const rots = sim.founders.flatMap((f) => f.roteiros);
    const com = slots.filter((s) => s.viral).length;
    const comR = rots.filter((s) => s.viral).length;
    L.push("## Simulação da pauta (scripts/r13-amostra.ts --preparar)", "");
    L.push(`Os 12 founders da amostra, pauta montada em código (pautaDoLote + escolherOrigens, sem IA): ${com} de ${slots.length} posts (${pct(com, slots.length)}) e ${comR} de ${rots.length} roteiros (${pct(comR, rots.length)}) recebem um viral de origem; ${slots.filter((s) => s.viral?.emprestado).length} posts com viral emprestado.`, "");
    L.push("| Founder | Posts com viral | Emprestados | Roteiros com Reels | Layouts das capas |", "|---|---|---|---|---|");
    for (const f of sim.founders)
      L.push(`| ${f.nicho} | ${f.posts.filter((p) => p.viral).length}/${f.posts.length} | ${f.posts.filter((p) => p.viral?.emprestado).length} | ${f.roteiros.filter((r) => r.viral).length}/${f.roteiros.length} | ${f.posts.map((p) => p.viral?.layout ?? "sem viral").join(", ")} |`);
    // A meta vale nos nichos com modelos: os founders cujo lote tem pelo menos 4 posts candidatos (próprios ou emprestados).
    const comModelos = sim.founders.filter((f) => (f.candidatos?.posts ?? 0) >= POSTS_POR_PAUTA);
    const slotsCom = comModelos.flatMap((f) => f.posts);
    const okCom = slotsCom.filter((s) => s.viral).length;
    const semModelos = sim.founders.filter((f) => (f.candidatos?.posts ?? 0) < POSTS_POR_PAUTA);
    L.push("", `**Veredito da simulação (nichos com modelos, ≥ 4 candidatos):** ${veredito(okCom, slotsCom.length)}: ${okCom}/${slotsCom.length} posts com viral de origem em ${comModelos.map((f) => f.nicho).join(", ")}.`, "");
    if (semModelos.length)
      L.push(`Sem modelos bastantes (menos de 4 candidatos, mesmo com os vizinhos): ${semModelos.map((f) => `${f.nicho} (${f.candidatos?.posts ?? 0} candidatos, ${f.posts.filter((p) => !p.viral).length} posts sem viral)`).join("; ")}. No total: ${veredito(com, slots.length)} (${pct(com, slots.length)}).`, "");
  }
  if (b) {
    const P = b.posts;
    const R = b.roteiros;
    const m = (f: (x: (typeof P)[number]) => boolean | null) => {
      const xs = P.map(f).filter((v): v is boolean => v !== null);
      return { ok: xs.filter(Boolean).length, n: xs.length };
    };
    const linha = (nome: string, x: { ok: number; n: number }, meta = 1) => `| ${nome} | ${x.ok}/${x.n} (${pct(x.ok, x.n)}) | ${veredito(x.ok, x.n, meta)} |`;
    const base = /r10\//.test(fonteB ?? "");
    L.push(`## Parte B: as pautas geradas (${fonteB}${base ? ", linha de base r10, antes do viral de origem" : ""})`, "");
    if (base) L.push("A r10 não tinha viral de origem: aqui valem só as medidas da régua do Bruno (gancho, R$, rótulo, lista, \"salve e mande\", nomes e cenários), a base para a r13.", "");
    L.push(`${b.pautas} pautas, ${P.length} posts e ${R.length} roteiros.`, "");
    L.push("| Medida | Resultado | Veredito |", "|---|---|---|");
    L.push(linha("post com viral_origem (meta 100%)", m((x) => x.tem_origem)));
    L.push(linha("viral existe no banco", m((x) => x.viral_no_banco)));
    L.push(linha("viral é modelo com receita", m((x) => x.receita_e_modelo)));
    L.push(linha("formato do post = formato do viral", m((x) => x.formato_bate)));
    L.push(linha("carrossel: slides = lâminas da receita ±1", m((x) => x.laminas_bate)));
    L.push(linha("a capa do viral chega à arte (molde esperado; capa perdida conta como falha)", m((x) => x.molde_bate)));
    L.push(linha("capa do viral não se perde (template sem a capa dele)", m((x) => (x.capa_perdida === null || x.capa_perdida === undefined ? null : !x.capa_perdida))));
    L.push(linha("gancho ≤ palavras da capa do viral + 2 (teto 12)", m((x) => x.gancho_bate)));
    L.push(linha("gancho ≤ 12 palavras (todos)", m((x) => x.gancho_ate_12)));
    L.push(linha("dinheiro com R$", m((x) => x.dinheiro === null)));
    L.push(linha("rótulo não repete o destaque", m((x) => x.rotulo < 0)));
    const rr = (f: (x: (typeof R)[number]) => boolean | null) => {
      const xs = R.map(f).filter((v): v is boolean => v !== null);
      return { ok: xs.filter(Boolean).length, n: xs.length };
    };
    L.push(linha("roteiro com Reels de origem (meta 100%)", rr((x) => x.tem_origem)));
    L.push(linha("Reels de origem existe, é modelo com receita", rr((x) => x.receita_e_modelo)));
    L.push(linha("Reels de origem é vídeo", rr((x) => x.formato_bate)));
    const lotesOk = (f: (l: ResultadoB["lotes"][number]) => boolean) => ({ ok: b.lotes.filter(f).length, n: b.lotes.length });
    L.push(linha("lote: no máximo 1 post terminando em lista numerada", lotesOk((l) => l.com_lista <= 1)));
    L.push(linha("lote: no máximo 1 \"salve e mande\"", lotesOk((l) => l.salve_mande <= 1)));
    L.push(linha("lote: nenhum viral repetido", lotesOk((l) => !l.virais_repetidos.length)));
    const casados = b.lotes.flatMap((l) => (l.casamento ? [l.casamento] : []));
    // O casamento é medida de acompanhamento, sem meta: a vaga sem escolha válida da IA fica com a determinística.
    const info = (nome: string, x: { ok: number; n: number }) => `| ${nome} | ${x.ok}/${x.n} (${pct(x.ok, x.n)}) | acompanhamento |`;
    if (casados.length) L.push(info("casamento: vagas com o viral escolhido pela IA", { ok: casados.reduce((t, c) => t + c.pela_ia, 0), n: casados.reduce((t, c) => t + c.vagas, 0) }));
    L.push(info("casamento: posts com o motivo para o founder", m((x) => x.casado)));
    const nomes = Object.keys(b.entre_marcas.nomes);
    const cen = Object.keys(b.entre_marcas.cenarios);
    L.push(`| nomes repetidos entre marcas | ${nomes.length ? nomes.map((n) => `${n} (${b.entre_marcas.nomes[n]})`).join(", ") : "nenhum"} | ${nomes.length ? "falha" : "passa"} |`);
    L.push(`| cenários batidos entre marcas | ${cen.length ? cen.map((n) => `${n} (${b.entre_marcas.cenarios[n]})`).join(", ") : "nenhum"} | ${cen.length ? "falha" : "passa"} |`);
    const moldes = P.filter((x) => x.molde).reduce<Record<string, number>>((acc, x) => ((acc[`${x.molde!.layout} -> ${x.molde!.arte ?? "capa de sempre"}`] = (acc[`${x.molde!.layout} -> ${x.molde!.arte ?? "capa de sempre"}`] ?? 0) + 1), acc), {});
    L.push("", `Capas (layout do viral -> molde da arte): ${Object.entries(moldes).map(([k, v]) => `${k}: ${v}`).join("; ") || "nenhuma"}.`, "");
    L.push("### Por post", "", "| Pauta | Post | Formato | Viral | Empr. | No banco | Modelo | Formato | Lâminas | Capa (layout -> esperado / arte) | Gancho | R$ | Rótulo | Lista | Salve+mande |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    for (const x of P)
      L.push(`| ${x.pauta} | ${x.id} | ${x.formato} | ${x.viral_id ? x.viral_id.slice(0, 10) : "**sem**"} | ${x.emprestado === null ? "-" : x.emprestado ? "sim" : "não"} | ${sn(x.viral_no_banco)} | ${sn(x.receita_e_modelo)} | ${sn(x.formato_bate)} | ${x.laminas ? `${x.laminas.post}/${x.laminas.receita} ${x.laminas_bate === null ? "" : x.laminas_bate ? "ok" : "**fora**"}` : "-"} | ${x.molde ? `${x.molde.layout} -> ${x.molde.esperado ?? "-"} / ${x.molde.arte ?? "sempre"}${x.capa_perdida ? " **capa perdida**" : x.molde_bate === false ? " **falha**" : ""}` : "-"} | ${x.gancho ? `${x.gancho.palavras}/${x.gancho.teto}${x.gancho_bate ? "" : " **longo**"}` : x.gancho_ate_12 ? "ok" : "**>12**"} | ${x.dinheiro ? `**${x.dinheiro}**` : "ok"} | ${x.rotulo >= 0 ? `**slide ${x.rotulo + 1}**` : "ok"} | ${x.lista ? "sim" : "não"} | ${x.salve_mande ? "sim" : "não"} |`);
    L.push("", "### Por roteiro", "", "| Pauta | Roteiro | Reels | Empr. | No banco | Modelo | Vídeo | Gancho ≤ 12 | R$ |", "|---|---|---|---|---|---|---|---|---|");
    for (const x of R) L.push(`| ${x.pauta} | ${x.id} | ${x.viral_id ? x.viral_id.slice(0, 10) : "**sem**"} | ${x.emprestado === null ? "-" : x.emprestado ? "sim" : "não"} | ${sn(x.viral_no_banco)} | ${sn(x.receita_e_modelo)} | ${sn(x.formato_bate)} | ${x.gancho_ate_12 ? "ok" : "**>12**"} | ${x.dinheiro ? `**${x.dinheiro}**` : "ok"} |`);
    const logs = b.lotes.filter((l) => l.sem_viral_origem_log.length);
    if (logs.length) L.push("", "### sem_viral_origem no log do motor", "", ...logs.map((l) => `- ${l.pauta}: ${l.sem_viral_origem_log.join(" / ")}`));
    L.push("");
  }
  return L.join("\n");
}

// ---------- Linha de comando ----------

async function principal() {
  carregarEnv();
  const anterior = existsSync(SAIDA_JSON) ? ler<{ parteA?: LinhaNicho[]; parteB?: ResultadoB; fonteB?: string }>(SAIDA_JSON) : {};
  const a = tem("--so-b") ? anterior.parteA ?? null : await parteA();
  let b: ResultadoB | null = null;
  let fonteB: string | null = null;
  const alvo = opc("--pautas");
  const conta = opc("--conta");
  if (alvo) {
    const { pautas, logs } = pautasDoArquivo(path.resolve(RAIZ, alvo));
    b = await parteB(pautas, logs);
    fonteB = path.relative(RAIZ, path.resolve(RAIZ, alvo));
  } else if (conta) {
    b = await parteB(await pautasDaConta(conta, Number(opc("--ultimas")) || 3));
    fonteB = `as últimas pautas salvas de uma conta`;
  }
  const sim = existsSync(SIMULACAO) ? ler<Simulacao>(SIMULACAO) : null;
  gravar(SAIDA_JSON, { gerado_em: new Date().toISOString(), parteA: a, parteB: b, fonteB });
  mkdirSync(path.dirname(SAIDA_MD), { recursive: true });
  // O que vem depois do marcador (achados escritos à mão) sobrevive a cada nova geração do relatório.
  const notas = existsSync(SAIDA_MD) ? readFileSync(SAIDA_MD, "utf8").split(MARCADOR_NOTAS)[1] : undefined;
  writeFileSync(SAIDA_MD, relatorio(a, b, sim, fonteB) + (notas !== undefined ? `\n${MARCADOR_NOTAS}${notas}` : ""));
  console.log(`relatório em ${path.relative(RAIZ, SAIDA_MD)}`);
  if (a) {
    const comModelo = a.filter((x) => x.modelos_com_receita_post > 0).length;
    const quatro = a.filter((x) => x.lote.posts_proprios + x.lote.posts_emprestados >= POSTS_POR_PAUTA).length;
    console.log(`Parte A: ${comModelo}/${a.length} nichos com modelo de post com receita; 4 posts com origem em ${quatro}/${a.length}; lote inteiro só com os próprios: ${a.filter((x) => x.da_lote_proprio).length}; com emprestados: ${a.filter((x) => x.da_lote).length}`);
  }
  if (b) console.log(`Parte B: ${b.posts.filter((x) => x.tem_origem).length}/${b.posts.length} posts e ${b.roteiros.filter((x) => x.tem_origem).length}/${b.roteiros.length} roteiros com viral de origem`);
}

if (/r13-auditoria-cadeia\.ts$/.test(argv[1] ?? ""))
  principal().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
