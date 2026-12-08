// Banca cega do Bloco 3 (Rodada 10, Prisma), na regra do Bruno (o motor só vai ao ar se ganhar ou empatar). Cada peça
// da volta nova (r10-amostra.ts, pasta --novo) vira um par com uma peça do lado de contra (--contra): o estoque antigo
// (data/qualidade/notas-bruno-r8b.json) ou outra volta do motor (outra pasta da amostra). Mesmo founder e mesmo formato;
// sem o mesmo formato, o mais próximo, e fica escrito.
// As duas vão como texto e arte, com letras sorteadas e sem o que denuncia a versão (portão, visual, assunto, pedido de
// kit, revisão, datas). Contra o antigo, a arte antiga sai com os moldes de antes da R10 (o templates.tsx do commit
// ea48645, como o Bruno viu). Contra outra volta, os dois lados saem com o render de hoje, para isolar o motor.
// O revisor é um subagente; o juiz calibrado (r10-juiz.ts) dá nota às duas também.
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-banca.ts parear|montar|juiz|resultado [--novo amostra-v2] [--contra antigo|amostra] [--saida banca-v2-antigo]
//   (padrão: --novo amostra --contra antigo --saida banca, a banca 1)
// Antes de montar contra o antigo: a cópia dos moldes antigos em node_modules/.cache/capturas/templates-r8.tsx (ver o
// cabeçalho de scripts/render-capturas-notas.tsx, com ea48645 no lugar de HEAD).
import { createHash, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import type { ItemNota } from "@/lib/qualidade/notas";

const RAIZ = process.cwd();
const opc = (n: string, padrao: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : padrao);
const NOVO = opc("--novo", "amostra");
const CONTRA = opc("--contra", "antigo");
const PASTA = path.join(RAIZ, "data/qualidade/r10", opc("--saida", "banca"));
const CEGA = path.join(PASTA, "cega");
const PASTA_NOVO = path.join(RAIZ, "data/qualidade/r10", NOVO);
const PASTA_CONTRA = CONTRA === "antigo" ? null : path.join(RAIZ, "data/qualidade/r10", CONTRA);
const MOLDES_ANTIGOS = path.join(RAIZ, "node_modules/.cache/capturas/templates-r8.tsx");
const FOTOS_ANTIGAS = path.join(RAIZ, "data/qualidade/founders-ficticios/fotos");
const hash = (s: string) => createHash("sha1").update(s).digest("hex");
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
};

/** Formato mais próximo quando o outro lado não tem o mesmo (a "lista" é uma arte única com itens). */
const PROXIMOS: Record<string, string[]> = {
  carrossel: ["carrossel"],
  "print-tweet": ["print-tweet"],
  roteiro: ["roteiro"],
  lista: ["lista", "imagem-unica", "carrossel"],
  "imagem-unica": ["imagem-unica", "lista"],
  "antes-depois": ["antes-depois", "imagem-unica"],
};

interface Par {
  par: number;
  nicho: string;
  novo: string;
  antigo: string;
  formato_novo: string;
  formato_antigo: string;
  /** Nota do Bruno no lado de contra (só contra o estoque antigo; -1 contra outra volta). */
  nota_bruno_antigo: number;
}

type Item = ItemNota & { _imagem?: string | null; _fotoKit?: string | null };

async function amostra() {
  const m = await import("./r10-amostra");
  const nichos = m.foundersDaAmostra(12);
  return { ...m, nichos };
}

/** Os itens do lado de contra: do estoque antigo, ou de outra volta (escolhidos primeiro, depois o resto da pauta). */
async function itensDeContra(): Promise<{ item: Item; nicho: string; escolhido: boolean; nota: number }[]> {
  const a = await amostra();
  if (PASTA_CONTRA) {
    const esc = new Set(a.escolhidos(a.nichos, PASTA_CONTRA).map((x) => x.item.id));
    return a.todosOsItens(a.nichos, PASTA_CONTRA).map((x) => ({ item: x.item, nicho: x.nicho, escolhido: esc.has(x.item.id), nota: -1 }));
  }
  const { carregarNotas } = await import("./r10-juiz");
  const porMarca = new Map(a.nichos.map((n) => [a.founder(n).empresa.nome, n]));
  return carregarNotas()
    .filter((n) => porMarca.has(n.item.marca))
    .map((n) => ({ item: n.item, nicho: porMarca.get(n.item.marca)!, escolhido: true, nota: n.nota }));
}

async function parear() {
  const a = await amostra();
  const lista = a.escolhidos(a.nichos, PASTA_NOVO);
  const contra = await itensDeContra();
  const usados = new Set<string>();
  const pares: Par[] = [];
  for (const [i, x] of lista.entries()) {
    const doFounder = contra
      .filter((c) => c.nicho === x.nicho && !usados.has(c.item.id))
      .sort((p, q) => Number(q.escolhido) - Number(p.escolhido) || hash(`r10-banca|${p.item.id}`).localeCompare(hash(`r10-banca|${q.item.id}`)));
    let par = null;
    for (const f of PROXIMOS[x.item.formato] ?? [x.item.formato]) {
      par = doFounder.find((c) => c.item.formato === f) ?? null;
      if (par) break;
    }
    par ??= doFounder.find((c) => (c.item.formato === "roteiro") === (x.item.formato === "roteiro")) ?? null;
    if (!par) {
      console.log(`${x.item.id} (${x.nicho} ${x.item.formato}): sem par`);
      continue;
    }
    usados.add(par.item.id);
    pares.push({ par: i + 1, nicho: x.nicho, novo: x.item.id, antigo: par.item.id, formato_novo: x.item.formato, formato_antigo: par.item.formato, nota_bruno_antigo: par.nota });
  }
  gravar(path.join(PASTA, "pares.json"), pares);
  console.log(`${NOVO} x ${CONTRA}: ${pares.length} pares; formato diferente em ${pares.filter((p) => p.formato_novo !== p.formato_antigo).length}: ${pares.filter((p) => p.formato_novo !== p.formato_antigo).map((p) => `${p.formato_novo}>${p.formato_antigo}`).join(", ")}`);
}

/** O texto que o revisor lê: só o que a pessoa veria no post, sem nada que denuncie a versão. */
function textoCego(it: ItemNota): string {
  const l: string[] = [`Formato: ${it.formato === "lista" ? "imagem única com lista" : it.formato} | Rede: ${it.rede}`];
  if (it.roteiro) {
    const r = it.roteiro;
    l.push(`Título: ${r.titulo}`, `Duração: ${r.duracao_seg} s`, `Primeira fala: ${r.gancho}`);
    if (r.gancho_tela) l.push(`Texto na tela da abertura: ${r.gancho_tela}`);
    r.cenas.forEach((c, i) => l.push(`Cena ${i + 1}: fala "${c.fala}"${c.tela ? ` | tela "${c.tela}"` : ""}`));
    l.push(`Chamada final: ${r.chamada_final ?? ""}`);
    if (r.dica_gravacao) l.push(`Como gravar: ${r.dica_gravacao}`);
    l.push(`Legenda: ${r.legenda || "(vazia)"}`);
  } else {
    const slides = it.arte?.post.slides ?? it.post?.slides ?? [];
    l.push(`Gancho: ${it.post?.gancho ?? it.arte?.post.gancho ?? ""}`);
    slides.forEach((s, i) => l.push(`Tela ${i + 1}: ${[s.titulo, s.texto].filter(Boolean).join(" / ")}`));
    l.push(`Legenda: ${it.post?.legenda || "(vazia)"}`);
    if (it.post?.hashtags?.length) l.push(`Hashtags: ${it.post.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}`);
  }
  return l.join("\n");
}

/** As telas de uma arte numa folha só (até 4 por linha), JPEG sem metadado. */
async function folha(pngs: Buffer[], destino: string) {
  const larg = 360;
  const alturas = await Promise.all(pngs.map(async (b) => {
    const m = await sharp(b).metadata();
    return Math.round((m.height! / m.width!) * larg);
  }));
  const alt = Math.max(...alturas);
  const cols = Math.min(4, pngs.length);
  const linhas = Math.ceil(pngs.length / cols);
  const pecas = await Promise.all(pngs.map((b) => sharp(b).resize(larg, alt, { fit: "contain", background: "#ffffff" }).png().toBuffer()));
  await sharp({ create: { width: cols * larg + (cols - 1) * 12, height: linhas * alt + (linhas - 1) * 12, channels: 3, background: "#d9d9d9" } })
    .composite(pecas.map((input, i) => ({ input, left: (i % cols) * (larg + 12), top: Math.floor(i / cols) * (alt + 12) })))
    .jpeg({ quality: 85 })
    .toFile(destino);
}

/** Foto da capa antiga: o retrato tem cópia local; a capa por IA vem do R2 por link assinado curto. */
async function fotoAntiga(chave?: string): Promise<string | null> {
  if (!chave?.startsWith("r2:")) return null;
  const nome = chave.match(/retratos\/([\w-]+\.jpg)$/)?.[1];
  if (nome && existsSync(path.join(FOTOS_ANTIGAS, nome))) return `data:image/jpeg;base64,${readFileSync(path.join(FOTOS_ANTIGAS, nome)).toString("base64")}`;
  const { r2 } = await import("@/lib/video/r2");
  const c = r2();
  if (!c) return null;
  const res = await fetch(c.linkLeitura(chave.slice(3), 300));
  if (!res.ok) return null;
  return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

/** A arte em PNG por tela: moldes de antes da R10 (lado antigo) ou o render de hoje. Roteiro não tem arte. */
async function renderizar(it: Item, moldesAntigos: boolean): Promise<Buffer[]> {
  if (!it.arte) return [];
  const { createElement } = await import("react");
  const { ImageResponse } = await import("next/og");
  const { Arte, totalDeImagens } = moldesAntigos ? await import(MOLDES_ANTIGOS) : await import("@/lib/render/templates");
  const { temaDaMarca, TAMANHOS, tamanhoPadrao } = await import("@/lib/render/tema");
  const { fontesDaMarca } = await import("@/lib/render/fonts");
  const post = it.arte.post as never as import("@/lib/types").PostGerado;
  const brand = { ...it.arte.brand, paleta: { ...it.arte.brand.paleta, todas: [] } } as never;
  const foto = moldesAntigos ? await fotoAntiga(it.arte.foto) : it._imagem && existsSync(it._imagem) ? `data:image/jpeg;base64,${readFileSync(it._imagem).toString("base64")}` : null;
  const fonts = await fontesDaMarca(it.arte.brand.fontes.titulo, it.arte.brand.fontes.corpo, "");
  const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal, post.template === "capa-gancho")];
  const out: Buffer[] = [];
  for (let s = 0; s < totalDeImagens(post.template, post); s++) {
    const props = { post, template: post.template, slide: s, brand, tema: temaDaMarca(brand), w, h, logo: null, foto: s === 0 ? foto : null };
    out.push(Buffer.from(await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts }).arrayBuffer()));
  }
  return out;
}

function artesProntas(pasta: string, id: string): Buffer[] {
  const out: Buffer[] = [];
  for (let s = 1; existsSync(path.join(pasta, "artes", `${id}-s${s}.png`)); s++) out.push(readFileSync(path.join(pasta, "artes", `${id}-s${s}.png`)));
  return out;
}

async function montar() {
  const a = await amostra();
  const novos = new Map(a.escolhidos(a.nichos, PASTA_NOVO).map((x) => [x.item.id, x.item as Item]));
  const contra = new Map((await itensDeContra()).map((c) => [c.item.id, c.item]));
  const pares = ler<Par[]>(path.join(PASTA, "pares.json"));
  mkdirSync(CEGA, { recursive: true });
  const chave: Record<string, { X: "novo" | "antigo"; Y: "novo" | "antigo" }> = {};
  for (const p of pares) {
    const novoX = randomInt(2) === 0;
    chave[p.par] = novoX ? { X: "novo", Y: "antigo" } : { X: "antigo", Y: "novo" };
    const dir = path.join(CEGA, `par-${String(p.par).padStart(2, "0")}`);
    mkdirSync(dir, { recursive: true });
    const lados = { novo: novos.get(p.novo)!, antigo: contra.get(p.antigo)! };
    for (const letra of ["X", "Y"] as const) {
      const versao = chave[p.par][letra];
      const it = lados[versao];
      writeFileSync(path.join(dir, `${letra}.txt`), textoCego(it) + "\n");
      // O lado novo usa as artes da volta (render de hoje); contra outra volta, o mesmo render de hoje; contra o antigo,
      // os moldes de antes da R10.
      const pngs = versao === "novo" ? artesProntas(PASTA_NOVO, it.id) : await renderizar(it, !PASTA_CONTRA);
      if (pngs.length) await folha(pngs, path.join(dir, `${letra}.jpg`));
    }
  }
  gravar(path.join(PASTA, "chave.json"), chave);
  console.log(`${pares.length} pares em ${path.relative(RAIZ, CEGA)}; chave em ${path.relative(RAIZ, path.join(PASTA, "chave.json"))}`);
}

async function juiz() {
  const { carregarNotas, contextoDaLeva, sistemaDoJuiz, julgar, paraJuiz, somarGasto, lerGasto, VERSAO_JUIZ } = await import("./r10-juiz");
  const a = await amostra();
  const { medirCusto } = await import("@/lib/llm/medidor");
  const notas = carregarNotas();
  const levaAntiga = await contextoDaLeva(notas.map((n) => n.item));
  const sistema = sistemaDoJuiz(notas, levaAntiga);
  const todosNovo = a.todosOsItens(a.nichos, PASTA_NOVO);
  const levaNovo = await contextoDaLeva(todosNovo.map((x) => x.item));
  const todosContra = PASTA_CONTRA ? a.todosOsItens(a.nichos, PASTA_CONTRA) : [];
  const levaContra = PASTA_CONTRA ? await contextoDaLeva(todosContra.map((x) => x.item)) : levaAntiga;
  const pares = ler<Par[]>(path.join(PASTA, "pares.json"));
  const arq = path.join(PASTA, `juiz-${VERSAO_JUIZ}.json`);
  const feitas = existsSync(arq) ? ler<Record<string, unknown>>(arq) : {};
  // Notas que já existem na mesma versão do juiz e com o mesmo contexto da leva: calibração (estoque antigo) e banca 1.
  const jaFeitas: Record<string, unknown> = {};
  for (const f of ["juiz/respostas-dev-sonnet-v1.json", "juiz/respostas-teste-sonnet-v1.json", "juiz/respostas-dev-sonnet-v1-repeticao.json", `banca/juiz-${VERSAO_JUIZ}.json`, `banca-v2-v1/juiz-${VERSAO_JUIZ}.json`, `banca-v2-antigo/juiz-${VERSAO_JUIZ}.json`]) {
    const caminho = path.join(RAIZ, "data/qualidade/r10", f);
    if (existsSync(caminho)) for (const [k, v] of Object.entries(ler<Record<string, unknown>>(caminho))) jaFeitas[k] ??= v;
  }
  const porNovo = new Map(todosNovo.map((x) => [x.item.id, x.item as Item]));
  const porContra = new Map<string, Item>(PASTA_CONTRA ? todosContra.map((x) => [x.item.id, x.item as Item]) : notas.map((n) => [n.item_id, n.item as Item]));
  const fila: { id: string; texto: string }[] = [];
  const texto = (it: Item, leva: typeof levaNovo, moldeNovo: boolean) => paraJuiz(it, { ...leva.get(it.id), ...(moldeNovo ? { moldeNovo: true } : {}), ...(it._fotoKit ? { fotoReal: it._fotoKit } : {}) });
  for (const p of pares) {
    // As duas pontas reaproveitam a nota que já existe (a mesma peça nova entra nas duas bancas da confirmação).
    if (!feitas[p.novo]) {
      if (jaFeitas[p.novo]) feitas[p.novo] = jaFeitas[p.novo];
      else fila.push({ id: p.novo, texto: texto(porNovo.get(p.novo)!, levaNovo, true) });
    }
    if (!feitas[p.antigo]) {
      if (jaFeitas[p.antigo]) feitas[p.antigo] = jaFeitas[p.antigo];
      else fila.push({ id: p.antigo, texto: texto(porContra.get(p.antigo)!, levaContra, !!PASTA_CONTRA) });
    }
  }
  gravar(arq, feitas);
  console.log(`juiz: ${fila.length} a julgar`);
  const uma = async (x: { id: string; texto: string }) => {
    if (Object.values(lerGasto()).reduce((s, v) => s + v, 0) > 16) throw new Error("Teto da etapa.");
    const { valor, dolares } = await medirCusto(() => julgar(sistema, x.texto, "sonnet"));
    somarGasto("banca", dolares);
    feitas[x.id] = { ...valor, usd: dolares };
    gravar(arq, feitas);
  };
  if (fila.length) await uma(fila[0]);
  for (let i = 1; i < fila.length; i += 4) await Promise.all(fila.slice(i, i + 4).map(uma));
}

async function resultado() {
  const { VERSAO_JUIZ } = await import("./r10-juiz");
  const pares = ler<Par[]>(path.join(PASTA, "pares.json"));
  const chave = ler<Record<string, { X: string; Y: string }>>(path.join(PASTA, "chave.json"));
  const rev = ler<{ pares: Record<string, { X: Record<string, number>; Y: Record<string, number>; prefere: "X" | "Y" | "empate"; porque: string }> }>(path.join(PASTA, "revisor.json"));
  const juiz = ler<Record<string, { nota: number; salvaria: number; gancho: number; aprovaria: string }>>(path.join(PASTA, `juiz-${VERSAO_JUIZ}.json`));
  const campos = ["gancho", "salvaria", "mandaria", "autenticidade", "voz", "nota"];
  const soma = { novo: Object.fromEntries(campos.map((c) => [c, 0])), antigo: Object.fromEntries(campos.map((c) => [c, 0])) } as Record<"novo" | "antigo", Record<string, number>>;
  const pref = { novo: 0, antigo: 0, empate: 0 };
  const linhas: string[] = [];
  let n = 0;
  for (const p of pares) {
    const r = rev.pares[String(p.par)];
    if (!r) continue;
    n++;
    const k = chave[p.par];
    for (const letra of ["X", "Y"] as const) for (const c of campos) soma[k[letra] as "novo" | "antigo"][c] += Number(r[letra][c] ?? 0);
    const vencedor = r.prefere === "empate" ? "empate" : (k[r.prefere] as "novo" | "antigo");
    pref[vencedor]++;
    linhas.push(`| ${p.par} | ${p.nicho} | ${p.formato_novo}${p.formato_novo !== p.formato_antigo ? ` x ${p.formato_antigo}` : ""} | ${r[k.X === "novo" ? "X" : "Y"].nota} | ${r[k.X === "antigo" ? "X" : "Y"].nota} | ${vencedor} | ${juiz[p.novo]?.nota ?? "-"} | ${juiz[p.antigo]?.nota ?? "-"} |${p.nota_bruno_antigo >= 0 ? ` ${p.nota_bruno_antigo} |` : ""}`);
  }
  const media = (v: "novo" | "antigo") => Object.fromEntries(campos.map((c) => [c, Math.round((soma[v][c] / n) * 100) / 100]));
  const juizMedia = (ids: string[], campo: "nota" | "salvaria" = "nota") => {
    const xs = ids.map((i) => juiz[i]?.[campo]).filter((x): x is number => typeof x === "number");
    return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100;
  };
  const juizPorPar = { novo: pares.filter((p) => juiz[p.novo]?.nota > juiz[p.antigo]?.nota).length, empate: pares.filter((p) => juiz[p.novo]?.nota === juiz[p.antigo]?.nota).length, contra: pares.filter((p) => juiz[p.novo]?.nota < juiz[p.antigo]?.nota).length };
  const r = {
    novo: NOVO, contra: CONTRA, pares: n, preferencia: pref, revisor: { novo: media("novo"), contra: media("antigo") },
    juiz: { novo: juizMedia(pares.map((p) => p.novo)), contra: juizMedia(pares.map((p) => p.antigo)), salvaria_novo: juizMedia(pares.map((p) => p.novo), "salvaria"), salvaria_contra: juizMedia(pares.map((p) => p.antigo), "salvaria"), por_par: juizPorPar },
    ...(CONTRA === "antigo" ? { bruno_antigo: Math.round((pares.reduce((s, p) => s + p.nota_bruno_antigo, 0) / pares.length) * 100) / 100 } : {}),
    linhas,
  };
  gravar(path.join(PASTA, "resultado.json"), r);
  console.log(JSON.stringify({ ...r, linhas: undefined }, null, 1));
  console.log(linhas.join("\n"));
}

const cmd = process.argv[2];
for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const fases: Record<string, () => Promise<void>> = { parear, montar, juiz, resultado };
(fases[cmd] ?? (() => Promise.reject(new Error("Use parear, montar, juiz ou resultado."))))().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
