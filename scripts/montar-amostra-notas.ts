// Monta o estoque de posts para as notas do Bruno (/admin/notas) sem gastar API: só posts e roteiros já gerados.
// Saída versionada: data/qualidade/amostra-notas.json (a ordem do arquivo é a ordem da tela).
//
// Fontes (todas locais, sem banco):
// - data/demo/*.json: as demos curadas (jurados e exemplos), com arte pronta ou desenhada por /api/render;
// - docs/pesquisa/banca-r6-*.json: as duas pautas da banca 1 da Rodada 6 (a nova perdeu em tudo: vira controle);
// - docs/pesquisa/banca-gancho-tela.json: roteiros novo e antigo de 6 pautas, com a média dos dois revisores;
// - .data/analises.json (se existir): pautas do armazenamento local (Sonnet 5, Haiku 4.5 e o motor de regras sem IA).
// Com --banco, soma as pautas do banco (lotes_gerados -> analises) lendo com a service role do .env.local. Só leitura.
//
// Uso: npx tsx scripts/montar-amostra-notas.ts [--total 90] [--banco]
// Rodar de novo com o mesmo material dá o mesmo arquivo (mesma versão). Material novo muda a versão: as notas de uma
// versão ficam presas a ela na tabela notas_posts.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { FRACAO_CONTROLE, montarEstoque, type AmostraNotas, type ArteNota, type Candidato, type ItemNota } from "@/lib/qualidade/notas";
import type { Analise, BrandProfile, PostGerado, Rede } from "@/lib/types";

const RAIZ = path.resolve(import.meta.dirname, "..");
const SAIDA = path.join(RAIZ, "data/qualidade/amostra-notas.json");
const args = process.argv.slice(2);
const TOTAL = Number(args[args.indexOf("--total") + 1]) > 0 && args.includes("--total") ? Number(args[args.indexOf("--total") + 1]) : 90;
const COM_BANCO = args.includes("--banco");

/** Abaixo disto, o item é controle (fraco). Do meio (5 a 5,5) nada entra: a amostra fica clara entre forte e fraco. */
const LIMIAR_CONTROLE = 5;
const LIMIAR_FORTE = 5.5;
/** Por marca, para o estoque não virar uma conta só. */
const MAX_POR_MARCA_FORTE = 7;
const MAX_POR_MARCA_CONTROLE = 4;
/** Marcas de teste que não são de founder. */
const MARCAS_FORA = new Set(["apple", "padariaexemplo"]);

const hash = (s: string, n = 10) => createHash("sha1").update(s).digest("hex").slice(0, n);
const lerJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(RAIZ, rel), "utf8")) as T;
const normal = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const corta = (s: string | undefined, n: number) => (s ?? "").slice(0, n);

/** Ajustes de força iguais para toda fonte: prova de viral do radar sobe; pendência e [PREENCHER] descem. */
function ajuste(p: Partial<PostGerado> & { legenda?: string }, texto: string): number {
  let v = 0;
  if (/\d+(,\d+)?x o normal/i.test(p.por_que_este?.prova ?? "")) v += 0.5;
  if (p.padrao_viral?.origem === "ao_vivo") v += 0.3;
  if (p.gatilho_salvar && p.gatilho_salvar !== "nenhum") v += 0.2;
  if (p.precisa_revisao?.length) v -= 1;
  if (/\[PREENCHER/i.test(texto)) v -= 1.5;
  return v;
}

function marcaMinima(b: BrandProfile): ArteNota["brand"] {
  return {
    nome: corta(b.nome, 80) || "Marca",
    dominio: corta(b.dominio, 120),
    url: corta(b.url, 300),
    logo: b.logo && b.logo.length <= 2000 ? b.logo : null,
    handles: Object.fromEntries(Object.entries(b.handles ?? {}).map(([k, v]) => [k, v ? corta(v, 120) : undefined])),
    paleta: { primaria: b.paleta.primaria, secundaria: b.paleta.secundaria, destaque: b.paleta.destaque, fundo: b.paleta.fundo, texto: b.paleta.texto },
    fontes: { titulo: corta(b.fontes?.titulo || "Inter", 60), corpo: corta(b.fontes?.corpo || "Inter", 60) },
  };
}

function legendaDe(p: PostGerado): string {
  return p.legendas?.[p.rede_principal] || Object.values(p.legendas ?? {}).find(Boolean) || "";
}

/** Post do motor (demo, armazenamento local ou banco) como item da tela, com a arte. */
function itemDoPost(id: string, a: Pick<Analise, "nicho" | "brand" | "origem">, p: PostGerado): ItemNota {
  const demo = a.origem === "demo";
  const arte: ArteNota = {
    origem: demo ? "demo" : "ia",
    post: {
      // Fora da demo, o id não existe em lugar nenhum: a rota de arte desenha o que vem em ?d=.
      id: demo ? p.id : id,
      rede_principal: p.rede_principal,
      formato: p.formato,
      template: p.template,
      gancho: corta(p.gancho, 300),
      slides: p.slides.slice(0, 8).map((s) => ({ titulo: corta(s.titulo, 300), texto: corta(s.texto, 700) })),
      hashtags: (p.hashtags ?? []).slice(0, 12).map((h) => corta(h, 40)),
      padrao_inspirador: "",
      por_que: "",
      ...(p.destaque ? { destaque: corta(p.destaque, 160) } : {}),
      ...(demo && p.imagem ? { imagem: p.imagem } : {}),
      ...(demo && p.imagens?.length ? { imagens: p.imagens } : {}),
    },
    brand: marcaMinima(a.brand),
  };
  return {
    id,
    tipo: "post",
    nicho: a.nicho,
    marca: a.brand.nome,
    rede: p.rede_principal,
    formato: p.formato,
    post: { gancho: p.gancho, slides: p.slides, legenda: legendaDe(p), hashtags: p.hashtags ?? [] },
    arte,
  };
}

function itemDoRoteiro(id: string, nicho: string, marca: string, r: Partial<RoteiroVideo> & { titulo: string; gancho: string; cenas: RoteiroVideo["cenas"] }): ItemNota {
  return {
    id,
    tipo: "roteiro",
    nicho,
    marca,
    rede: r.rede ?? "instagram",
    formato: "roteiro",
    roteiro: {
      titulo: r.titulo,
      duracao_seg: r.duracao_seg ?? 30,
      gancho: r.gancho,
      ...(r.gancho_tela ? { gancho_tela: r.gancho_tela } : {}),
      cenas: r.cenas.map((c) => (c.tela ? { fala: c.fala, tela: c.tela } : { fala: c.fala })),
      chamada_final: r.chamada_final ?? "",
      legenda: r.legenda ?? "",
      ...(r.dica_gravacao ? { dica_gravacao: r.dica_gravacao } : {}),
    },
  };
}

const textoPost = (p: { gancho: string; slides: { titulo: string; texto: string }[]; legenda?: string }) =>
  [p.gancho, ...p.slides.flatMap((s) => [s.titulo, s.texto]), p.legenda ?? ""].join(" ");
const textoRoteiro = (r: { gancho: string; cenas: { fala: string; tela?: string }[]; chamada_final?: string }) =>
  [r.gancho, ...r.cenas.flatMap((c) => [c.fala, c.tela ?? ""]), r.chamada_final ?? ""].join(" ");

const candidatos: Candidato[] = [];
const contagem: Record<string, number> = {};
function soma(origem: string, item: ItemNota, forca: number) {
  const f = Math.round(forca * 100) / 100;
  candidatos.push({ item, fonte: { origem, forca: f, controle: f < LIMIAR_CONTROLE } });
  contagem[origem.split(":")[0]] = (contagem[origem.split(":")[0]] ?? 0) + 1;
}

// 1) Demos curadas. Sem nota de banca: 7, mais 0,5 quando a arte já está pronta (é a que os jurados viram).
for (const arq of readdirSync(path.join(RAIZ, "data/demo")).filter((f) => f.endsWith(".json")).sort()) {
  const a = lerJson<Analise>(`data/demo/${arq}`);
  for (const p of a.posts) {
    const pronta = !!(p.imagem || p.imagens?.length);
    soma(`demo:${arq.replace(/\.json$/, "")}`, itemDoPost(`n-${hash(`demo|${p.id}`)}`, { ...a, origem: "demo" }, p), 7 + (pronta ? 0.5 : 0) + ajuste(p, textoPost({ ...p, legenda: legendaDe(p) })));
  }
}

// 2) Banca 1 da Rodada 6 (healthtech, Método Claro). Nova (x4-JI8GO) perdeu em tudo e tem promessa de saúde: controle.
type PostBanca = { formato: PostGerado["formato"]; rede: Rede; gancho: string; slides: string[]; legenda: string; precisa_revisao?: string[] } & Partial<PostGerado>;
type RoteiroBanca = { titulo: string; gancho: string; cenas: { fala: string; tela?: string }[]; chamada_final?: string };
for (const [arq, base] of [["banca-r6-antes-m6KJneD7", 5.5], ["banca-r6-depois-x4-JI8GO", 4.5]] as const) {
  const j = lerJson<{ posts: PostBanca[]; roteiros: RoteiroBanca[] }>(`docs/pesquisa/${arq}.json`);
  j.posts.forEach((p, i) => {
    const slides = p.slides.map((s) => {
      const k = s.indexOf(": ");
      return k > 0 && k < 120 ? { titulo: s.slice(0, k), texto: s.slice(k + 2) } : { titulo: s, texto: "" };
    });
    const item: ItemNota = {
      id: `n-${hash(`${arq}|p${i}`)}`,
      tipo: "post",
      nicho: "healthtech",
      marca: "Método Claro",
      rede: p.rede,
      formato: p.formato,
      post: { gancho: p.gancho, slides, legenda: p.legenda, hashtags: [] },
    };
    soma(`banca-r6:${arq}`, item, base + ajuste(p, textoPost({ ...p, slides })));
  });
  j.roteiros.forEach((r, i) => {
    soma(`banca-r6:${arq}`, itemDoRoteiro(`n-${hash(`${arq}|r${i}`)}`, "healthtech", "Método Claro", r), base - 0.5 + (/\[PREENCHER/i.test(textoRoteiro(r)) ? -1.5 : 0));
  });
}

// 3) Banca do gancho na tela: a força é a média dos dois revisores para a letra (A ou B) de cada pauta.
{
  type R = { titulo: string; na_tela?: string; gancho: string; cenas: { fala: string; tela?: string }[]; chamada_final?: string };
  const g = lerJson<{ resultado: { pauta: string; novo_eh: "A" | "B"; antigo: { roteiros: R[] }; novo: { roteiros: R[] } }[] }>("docs/pesquisa/banca-gancho-tela.json");
  const revisores = ["banca-gancho-tela-notas-revisor1", "banca-gancho-tela-notas-revisor2"].map((f) =>
    lerJson<{ pautas: { pauta: number; A: { media: number }; B: { media: number } }[] }>(`docs/pesquisa/${f}.json`),
  );
  g.resultado.forEach((res, i) => {
    for (const lado of ["antigo", "novo"] as const) {
      const letra = (lado === "novo") === (res.novo_eh === "A") ? "A" : "B";
      const medias = revisores.map((rv) => rv.pautas.find((p) => p.pauta === i + 1)?.[letra].media).filter((x): x is number => typeof x === "number");
      const forca = medias.length ? medias.reduce((s, x) => s + x, 0) / medias.length : 5;
      res[lado].roteiros.forEach((r, k) => {
        const item = itemDoRoteiro(`n-${hash(`gancho-tela|${res.pauta}|${lado}|${k}`)}`, "healthtech", "Método Claro", { ...r, gancho_tela: r.na_tela });
        soma(`banca-gancho-tela:${res.pauta}:${lado}`, item, forca + (/\[PREENCHER/i.test(textoRoteiro(r)) ? -1.5 : 0));
      });
    }
  });
}

// 4) Armazenamento local (.data/analises.json, fora do git): Sonnet 5 = 6, Haiku 4.5 = 5, motor de regras sem IA = 3.
function somaAnalise(origem: string, a: Analise, base: number) {
  if (MARCAS_FORA.has(normal(a.brand?.nome ?? ""))) return;
  for (const p of a.posts ?? []) {
    soma(origem, itemDoPost(`n-${hash(`${origem}|${p.id}`)}`, a, p), base + ajuste(p, textoPost({ ...p, legenda: legendaDe(p) })));
  }
  for (const r of a.roteiros ?? []) {
    soma(origem, itemDoRoteiro(`n-${hash(`${origem}|${r.id}`)}`, a.nicho, a.brand.nome, r), base + ajuste(r as Partial<PostGerado>, textoRoteiro(r)));
  }
}
if (existsSync(path.join(RAIZ, ".data/analises.json"))) {
  const bruto = lerJson<{ dados: Analise }[] | Record<string, { dados: Analise }>>(".data/analises.json");
  for (const reg of Array.isArray(bruto) ? bruto : Object.values(bruto)) {
    const a = reg.dados;
    const base = a.origem === "local" || !a.provedor ? 3 : /haiku/.test(a.provedor) ? 5 : 6;
    somaAnalise(`local:${a.id}`, a, base);
  }
}

// 5) Banco (opcional): pautas com conta. Motor da Rodada 6 em diante (30/09) = 6,5; antes = 5.
async function doBanco() {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("--banco pede NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (rode com --env-file=.env.local)");
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const lotes = await c.from("lotes_gerados").select("analise_id, controle, criado_em").order("criado_em", { ascending: false }).limit(500);
  if (lotes.error) throw new Error(lotes.error.message);
  // As duas pautas da banca 1 já entram pelo JSON.
  const ids = (lotes.data ?? []).filter((l) => !l.controle).map((l) => l.analise_id as string).filter((id) => id !== "m6KJneD7" && id !== "x4-JI8GO");
  for (let i = 0; i < ids.length; i += 50) {
    const r = await c.from("analises").select("id, dados, criado_em").in("id", ids.slice(i, i + 50));
    if (r.error) throw new Error(r.error.message);
    for (const row of r.data ?? []) {
      const a = row.dados as Analise;
      somaAnalise(`banco:${row.id}`, a, String(row.criado_em) >= "2026-09-30" ? 6.5 : 5);
    }
  }
}

async function main() {
  if (COM_BANCO) await doBanco();

  // Sem repetir o mesmo gancho (o motor de regras e as pautas da mesma marca repetem), ficando com o mais forte.
  const vistos = new Map<string, Candidato>();
  for (const c of candidatos) {
    const chave = normal(c.item.post?.gancho ?? c.item.roteiro?.gancho ?? c.item.id);
    const atual = vistos.get(chave);
    if (!atual || atual.fonte.forca < c.fonte.forca) vistos.set(chave, c);
  }
  const unicos = [...vistos.values()].sort((a, b) => b.fonte.forca - a.fonte.forca);

  const porMarca = (lista: Candidato[], max: number) => {
    const n = new Map<string, number>();
    return lista.filter((c) => {
      const k = normal(c.item.marca);
      n.set(k, (n.get(k) ?? 0) + 1);
      return n.get(k)! <= max;
    });
  };
  const nControle = Math.round(TOTAL * FRACAO_CONTROLE);
  const fortes = porMarca(unicos.filter((c) => c.fonte.forca >= LIMIAR_FORTE), MAX_POR_MARCA_FORTE).slice(0, TOTAL - nControle);
  const controle = porMarca(unicos.filter((c) => c.fonte.forca < LIMIAR_CONTROLE), MAX_POR_MARCA_CONTROLE).slice(0, nControle);

  const ids = [...fortes, ...controle].map((c) => c.item.id).sort().join(",");
  const semente = hash(ids, 12);
  const estoque = montarEstoque(fortes, controle, semente);
  const hoje = new Date().toISOString().slice(0, 10);
  const amostra: AmostraNotas = {
    versao: `r8-${semente.slice(0, 8)}`,
    criado_em: hoje,
    descricao:
      `Estoque de ${estoque.length} posts e roteiros já gerados, sem gastar API. ~${Math.round((1 - FRACAO_CONTROLE) * 100)}% dos mais fortes ` +
      `(banca, demos curadas, prova de viral do radar) e ~${Math.round(FRACAO_CONTROLE * 100)}% de controle espalhado em cada leva. ` +
      `Montado por scripts/montar-amostra-notas.ts.`,
    itens: estoque.map((c) => c.item),
    fontes: Object.fromEntries(estoque.map((c) => [c.item.id, c.fonte])),
  };
  mkdirSync(path.dirname(SAIDA), { recursive: true });
  writeFileSync(SAIDA, JSON.stringify(amostra, null, 1) + "\n");

  const resumo = (lista: Candidato[], campo: (c: Candidato) => string) =>
    Object.entries(lista.reduce<Record<string, number>>((m, c) => ({ ...m, [campo(c)]: (m[campo(c)] ?? 0) + 1 }), {}))
      .map(([k, v]) => `${k} ${v}`)
      .join(", ");
  console.log(`candidatos: ${candidatos.length} (${Object.entries(contagem).map(([k, v]) => `${k} ${v}`).join(", ")}); sem repetição: ${unicos.length}`);
  console.log(`estoque: ${estoque.length} (fortes ${fortes.length}, controle ${controle.length}) -> ${path.relative(RAIZ, SAIDA)} versão ${amostra.versao}`);
  console.log(`por nicho: ${resumo(estoque, (c) => c.item.nicho)}`);
  console.log(`por formato: ${resumo(estoque, (c) => `${c.item.formato}/${c.item.rede}`)}`);
  console.log(`primeiros 30: ${estoque.slice(0, 30).map((c) => (c.fonte.controle ? "C" : c.item.tipo === "roteiro" ? "r" : "p")).join("")}`);
  if (estoque.length < 75) console.log(`ATENÇÃO: só ${estoque.length} itens (pedido: 75 ou mais).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
