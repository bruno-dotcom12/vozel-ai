// Rodada 22, banca 5 (liberada pelo Bruno em 12/10): par A x B nos 5 vídeos. Mesmo corte, mesmo gancho, mesma legenda (a aprovada), sem música; só o apoio visual muda.
//   A = telas cheias (imagem ou clipe específico, validado pela visão, no instante da palavra) + elementos pelo tipo de fala, tela cheia na cor da marca para a virada.
//   B = cartões escuros no terço de cima, acima da cabeça, rosto sempre visível, sem tela cheia (Reel de 898 mil views).
// Os dois partem das MESMAS âncoras (trecho copiado da fala, reancorado no início da palavra pelo Whisper). Comandos, nesta ordem:
//   ancoras | montar | rodar | pares | julgar | pagina | medir   (ou "tudo")   [--so slug,slug]
//   R22_DADOS=<repo principal> R22_FREIO=8.95 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-banca-5.ts <comando>
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import { duracaoFinalMs, MAX_GANCHO_MS, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { palavrasFinais } from "../src/lib/video/legenda";
import { elementoDaAncora, elementoDeReserva, consultasDasAncoras, pedirAncoras, resolverImagens, TIPOS_DE_IMAGEM, type Ancora } from "../src/lib/video/broll/ancoras";
import { BancoPixabay, buscarComOrcamento, type ClipeDeBanco } from "../src/lib/video/broll/banco-videos";
import { elementosNoTopo } from "../src/lib/video/broll/modo-b";
import { planejarElementos, type PedidoDeElemento } from "../src/lib/video/broll/planejador-elementos";
import { planoDeBroll, type PlanoDeInsercoes } from "../src/lib/video/broll/plano";
import type { RostosNoFinal } from "../src/lib/video/rosto-quadros";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const BASE = path.join(DADOS, "data/qualidade/r22/banca-imagens-4"); // edicao-C (gancho), marca, rostos e gancho.json dos mesmos 5 vídeos
const SAIDA = path.join(DADOS, "data/qualidade/r22/banca-imagens-5");
const FREIO = Number(process.env.R22_FREIO ?? 8.95);
const AVISO = FREIO - 0.4;
const SLUGS = ["estetica-draerickamarinho-18112319633013873", "bruno-img2613", "bruno-8b50", "pets-dantedogworks-18117429812013598", "bruno-img2614"];
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");
const videos = () => listaDeVideos().filter((v) => SLUGS.includes(v.slug) && (!so || so.includes(v.slug)));
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 1)); };
const dir = (braco: "A" | "B" | "comum", slug: string) => path.join(SAIDA, braco === "comum" ? "comum" : braco, slug);

function freio(proximo: string) {
  const g = gastoTotal();
  if (g > FREIO) throw new Error(`Freio de US$ ${FREIO} atingido (US$ ${g.toFixed(3)}) antes de ${proximo}.`);
  if (g > AVISO) console.log(`AVISO: gasto US$ ${g.toFixed(3)} perto do freio US$ ${FREIO} (${proximo}).`);
}

function bancoPixabay(): BancoPixabay | null {
  const chave = process.env.PIXABAY_API_KEY?.trim();
  if (!chave) return null;
  return new BancoPixabay(chave, {
    buscar: async (url) => {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      return { status: r.status, headers: Object.fromEntries(r.headers.entries()), json: () => r.json() };
    },
    agora: Date.now,
    esperar: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  });
}

function dadosDe(slug: string) {
  const t = ler<Transcricao>(path.join(ONDA1, slug, "transcricao.json"));
  const e = ler<EdicaoVideo>(path.join(BASE, slug, "edicao-C.json"));
  return { t, e, palavras: palavrasFinais(e, t), dur: duracaoFinalMs(e), rostos: ler<RostosNoFinal[]>(path.join(BASE, slug, "rostos-final.json")), marca: ler<{ cor: string; fonte: string; provisoria: boolean }>(path.join(BASE, slug, "marca.json")), gancho: ler<{ entrega?: string | null }>(path.join(BASE, slug, "gancho.json")) };
}

// ---------------------------------------------------------------- 1) âncoras: uma chamada do Sonnet por vídeo, as mesmas para A e B
async function ancoras() {
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  for (const v of videos()) {
    freio(`âncoras de ${v.slug}`);
    const d = dadosDe(v.slug);
    const { valor, dolares } = await medirCusto(() => pedirAncoras({ palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, llm }));
    anotar(`lente:r22:banca5:ancoras:${v.slug}`, llm.nome, dolares);
    gravar(path.join(dir("comum", v.slug), "ancoras.json"), valor);
    const por: Record<string, number> = {};
    for (const a of valor.ancoras) por[a.tipo] = (por[a.tipo] ?? 0) + 1;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} ${valor.ancoras.length} âncoras ${JSON.stringify(por)}; recusadas ${valor.recusadas.length} ${JSON.stringify(valor.recusadas.slice(0, 3))}; US$ ${dolares.toFixed(4)}`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- 2) montar: busca específica, visão, plano de imagens (A) e elementos (A e B)
async function quadroDoClipe(c: ClipeDeBanco, pasta: string): Promise<Buffer | null> {
  const id = c.id.replace(/[^a-z0-9]/gi, "_");
  const jpg = path.join(pasta, `${id}.jpg`);
  if (existsSync(jpg)) return readFileSync(jpg);
  if (!/^https:\/\/cdn\.pixabay\.com\//.test(c.url_arquivo)) return null;
  const mp4 = path.join(pasta, `${id}.mp4`);
  if (!existsSync(mp4)) {
    const r = await fetch(c.url_arquivo, { signal: AbortSignal.timeout(25_000) });
    if (!r.ok) return null;
    mkdirSync(pasta, { recursive: true });
    writeFileSync(mp4, Buffer.from(await r.arrayBuffer()));
  }
  execFileSync(caminhoFfmpeg(), ["-y", "-loglevel", "error", "-ss", String(Math.max(0.2, c.duracao_s * 0.4)), "-i", mp4, "-frames:v", "1", "-vf", "scale=512:-2", "-q:v", "4", jpg]);
  return readFileSync(jpg);
}

async function montar() {
  const banco = bancoPixabay();
  if (!banco) console.log("(sem PIXABAY_API_KEY: só imagem de IA e elementos)");
  const visao = provedorConfigurado("rapido", "conferir-imagem");
  for (const v of videos()) {
    freio(`montagem de ${v.slug}`);
    const d = dadosDe(v.slug);
    const { ancoras: lista } = ler<{ ancoras: Ancora[] }>(path.join(dir("comum", v.slug), "ancoras.json"));
    for (const b of ["A", "B"] as const) {
      for (const f of ["edicao-C.json", "marca.json", "rostos-final.json", "gancho.json"]) {
        mkdirSync(dir(b, v.slug), { recursive: true });
        copyFileSync(path.join(BASE, v.slug, f), path.join(dir(b, v.slug), f));
      }
    }
    // A) imagens específicas: busca por âncora, visão confirma o literal
    const t0 = Date.now();
    const busca = banco ? await buscarComOrcamento(banco, consultasDasAncoras(lista), {}) : null;
    const buscaMs = Date.now() - t0;
    const clipes = busca?.itens ?? [];
    const pastaFrames = path.join(SAIDA, "comum", v.slug, "quadros");
    const { valor: resolvidas, dolares } = await medirCusto(() =>
      resolverImagens(lista, { candidatos: (a) => clipes.filter((x) => x.frases.includes(a.palavra_indice)).map((x) => x.clipe), quadro: (c) => quadroDoClipe(c, pastaFrames), visao, maxPorAncora: 3 }, { iaMax: Number(process.env.R22_MAX_IA ?? 8) }),
    );
    anotar(`lente:r22:banca5:visao:${v.slug}`, visao?.nome ?? "haiku", dolares);
    gravar(path.join(dir("comum", v.slug), "resolvidas.json"), resolvidas);
    const escolhas = resolvidas.filter((r) => r.escolha).map((r) => r.escolha!);
    const plano = await planoDeBroll({ palavras: d.palavras, estilo: "mesclado", duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, biblioteca: clipes.map((x) => x.item), cartoes: escolhas, rostos: d.rostos }, null);
    gravar(path.join(dir("A", v.slug), "plano.json"), plano);
    gravar(path.join(dir("A", v.slug), "pixabay.json"), clipes.map((x) => x.clipe));
    gravar(path.join(dir("A", v.slug), "tempos-plano.json"), { busca_ms: buscaMs, busca: busca?.stats ?? null, ancoras: lista.length, clipes_achados: clipes.length });
    const semPlano: PlanoDeInsercoes = { insercoes: [], descartadas: [] };
    gravar(path.join(dir("B", v.slug), "plano.json"), semPlano);
    // elementos: o mesmo conjunto de pedidos; no A, o objeto sem imagem validada cai na palavra-chave; no B toda âncora de imagem vira palavra-chave
    const doTipo = lista.map((a) => elementoDaAncora(a)).filter((p): p is PedidoDeElemento => !!p);
    const reservaA = resolvidas.filter((r) => r.via === "elemento" && r.elemento).map((r) => r.elemento!);
    const reservaB = lista.filter((a) => TIPOS_DE_IMAGEM.includes(a.tipo)).map((a) => elementoDeReserva(a)).filter((p): p is PedidoDeElemento => !!p);
    const comum = { palavras: d.palavras, duracaoFinalMs: d.dur, fimGanchoMs: MAX_GANCHO_MS, rostos: d.rostos, marca: { cor: d.marca.cor, fonte: d.marca.fonte }, llm: null, soAncoras: true, ...(d.gancho.entrega ? { entrega: d.gancho.entrega } : {}) };
    const elA = await planejarElementos({ ...comum, insercoes: plano.insercoes, estilo: "marca", fundoCheio: true, ancoras: [...doTipo, ...reservaA] });
    gravar(path.join(dir("A", v.slug), "elementos.json"), elA);
    const elB0 = await planejarElementos({ ...comum, insercoes: [], estilo: "vidro", modoB: true, ancoras: [...doTipo, ...reservaB] });
    const topo = elementosNoTopo(elB0.elementos, d.rostos, { foraDoTopo: true });
    gravar(path.join(dir("B", v.slug), "elementos.json"), { elementos: topo.elementos, descartados: [...elB0.descartados, ...topo.descartados.map((x) => ({ palavra_indice: -1, motivo: `${x.motivo}:${x.modelo}@${x.ini_ms}` }))] });
    const via: Record<string, number> = {};
    for (const r of resolvidas) via[r.via] = (via[r.via] ?? 0) + 1;
    const min = d.dur / 60_000;
    console.log(`${v.slug.slice(0, 28).padEnd(29)} âncoras ${lista.length} | A: ${plano.insercoes.length} imagens (${JSON.stringify(via)}) + ${elA.elementos.length} elementos (${(elA.elementos.length / min).toFixed(1)}/min) | B: ${topo.elementos.length} cartões (${(topo.elementos.length / min).toFixed(1)}/min; ${topo.fora_do_topo} fora do topo por enquadramento fechado) | busca ${(buscaMs / 1000).toFixed(1)} s, visão US$ ${dolares.toFixed(4)}`);
  }
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

// ---------------------------------------------------------------- 3) rodar: as etapas já existentes (fontes e render) em cada braço, sem música
function rodar() {
  const lista = videos().map((v) => v.slug).join(",");
  for (const b of ["A", "B"] as const) {
    for (const etapa of ["fontes", "render"]) {
      freio(`${etapa} do braço ${b}`);
      console.log(`== ${etapa} do braço ${b} ==`);
      const r = spawnSync("npx", ["tsx", "--env-file=" + path.join(DADOS, ".env.local"), "--tsconfig", "tsconfig.json", "scripts/r22-banca-imagens.ts", etapa, "--so", lista, ...(etapa === "render" ? ["--sem-musica"] : [])], {
        stdio: "inherit", env: { ...process.env, R22_DADOS: DADOS, R22_FONTE: path.join(SAIDA, b), R22_SAIDA: SAIDA, R22_TETO: String(FREIO), R22_MAX_IA: process.env.R22_MAX_IA ?? "8" },
      });
      if (r.status !== 0) throw new Error(`${etapa} do braço ${b} falhou (código ${r.status}).`);
    }
  }
}

// ---------------------------------------------------------------- 4) pares às cegas + chave
function pares() {
  const chave: Record<string, { A: "A" | "B"; B: "A" | "B" }> = {};
  const medidas: unknown[] = [];
  for (const v of videos()) {
    const aleatorio = parseInt(createHash("sha256").update(`r22-banca5-${v.slug}`).digest("hex").slice(0, 4), 16) % 2 === 0;
    chave[v.slug] = aleatorio ? { A: "A", B: "B" } : { A: "B", B: "A" };
    for (const lado of ["A", "B"] as const) {
      const braco = chave[v.slug][lado];
      mkdirSync(path.join(SAIDA, "pares", v.slug), { recursive: true });
      copyFileSync(path.join(dir(braco, v.slug), "F.mp4"), path.join(SAIDA, "pares", v.slug, `${lado}.mp4`));
    }
    const m = ler<{ trocas_por_min: number; imagens: number; duracao_s: number }>(path.join(dir("B", v.slug), "medidas-F.json"));
    medidas.push({ slug: v.slug, original_s: m.duracao_s, B: { duracao_s: m.duracao_s, cortes_por_min: m.trocas_por_min, zooms: m.imagens } });
  }
  gravar(path.join(SAIDA, "coordenacao", "chave.json"), chave);
  gravar(path.join(SAIDA, "medidas.json"), medidas);
  console.log(`${videos().length} pares em ${path.relative(DADOS, SAIDA)}/pares (chave em coordenacao/, não abrir antes).`);
}

function julgar() {
  freio("juiz");
  const r = spawnSync("npx", ["tsx", "--env-file=" + path.join(DADOS, ".env.local"), "--tsconfig", "tsconfig.json", "scripts/r22-banca-cortes.ts", "--julgar"], {
    stdio: "inherit", env: { ...process.env, R22_DADOS: DADOS, R22_SAIDA: SAIDA, R22_TETO: String(FREIO), R22_BRACOS: "A-telas-cheias,B-cartoes-em-cima" },
  });
  if (r.status !== 0) throw new Error(`juiz falhou (código ${r.status}).`);
}

// ---------------------------------------------------------------- 5) a página do Bruno
const PERGUNTAS: [string, string][] = [
  ["viral", "Qual prende mais e faz querer ver até o fim?"],
  ["imagens", "Qual tem as imagens mais específicas do que a pessoa fala?"],
  ["elementos", "Quais elementos animados são mais certos para a frase (e menos genéricos)?"],
  ["menos_ia", "Qual parece menos feito por IA ou template?"],
];
function pagina() {
  const secoes = videos().map((v, n) => {
    const campos = PERGUNTAS.map(([k, q]) => `<fieldset><legend>${q}</legend>${["A", "B", "empate"].map((o) => `<label><input type="radio" name="${n + 1}-${k}" value="${o}">${o}</label>`).join("")}</fieldset>`).join("");
    const padrao = `<fieldset><legend>Qual padrão você quer para este tipo de fala?</legend>${["A", "B", "mistura"].map((o) => `<label><input type="radio" name="${n + 1}-padrao" value="${o}">${o === "mistura" ? "mistura (descreva abaixo)" : o}</label>`).join("")}</fieldset>`;
    return `<section class="par" data-par="${n + 1}" data-slug="${v.slug}"><h2>Par ${n + 1}</h2>
<div class="vids"><figure><figcaption>A</figcaption><video controls playsinline preload="metadata" src="banca-imagens-5/pares/${v.slug}/A.mp4"></video></figure>
<figure><figcaption>B</figcaption><video controls playsinline preload="metadata" src="banca-imagens-5/pares/${v.slug}/B.mp4"></video></figure></div>
${campos}${padrao}<textarea placeholder="Comentário (o que faltou, o que mudaria)"></textarea></section>`;
  }).join("\n");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Banca do vídeo 5</title>
<style>:root{--bg:#f7f5f1;--card:#fff;--tx:#1d1b18;--mut:#6b655c;--li:#e4dfd6;--ac:#1f7a5a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}}
:root[data-theme="dark"]{--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 -apple-system,system-ui,sans-serif}main{max-width:980px;margin:0 auto;padding:24px 16px 100px}
.sub{color:var(--mut)}.par{background:var(--card);border:1px solid var(--li);border-radius:14px;padding:16px;margin:16px 0}
.vids{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}figcaption{font-weight:700;font-size:20px}video{width:100%;max-height:70vh;background:#000;border-radius:10px}
fieldset{border:0;padding:4px 0;margin:0}legend{font-weight:600}label{margin-right:16px}textarea{width:100%;min-height:60px;margin-top:8px;border:1px solid var(--li);border-radius:8px;background:transparent;color:var(--tx);padding:8px}
.barra{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--li);padding:10px;text-align:center}button{background:var(--ac);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:15px}</style></head><body><main>
<h1>Banca do vídeo 5</h1><p class="sub">Às cegas. Mesmo corte, mesmo gancho, mesma legenda, sem música. Um vídeo de cada par usa telas cheias com imagens e elementos ligados à palavra; o outro usa cartões escuros no alto, com o rosto sempre à vista. A ordem foi sorteada.</p>
${secoes}
</main><div class="barra"><button id="b">Baixar respostas</button></div>
<script>document.getElementById('b').onclick=()=>{const out={gerado_em:new Date().toISOString(),pares:{}};document.querySelectorAll('.par').forEach(p=>{const r={slug:p.dataset.slug};p.querySelectorAll('input:checked').forEach(i=>r[i.name.split('-')[1]]=i.value);r.comentario=p.querySelector('textarea').value;out.pares[p.dataset.par]=r});const b=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='banca-video-5-respostas.json';a.click()};</script></body></html>`;
  const arq = path.join(DADOS, "data/qualidade/r22/banca-video-5.html");
  writeFileSync(arq, html);
  console.log(`Página em ${arq}`);
}

// ---------------------------------------------------------------- 6) medidas por vídeo e braço
function medir() {
  const gastoDe = (slug: string) => Math.round(1e4 * JSON.parse(readFileSync(path.join(DADOS, "data/qualidade/r22/gasto.json"), "utf8")).filter((g: { tarefa: string }) => g.tarefa.startsWith("lente:r22:banca5") && g.tarefa.endsWith(slug)).reduce((s: number, g: { dolares: number }) => s + g.dolares, 0)) / 1e4;
  const linhas: unknown[] = [];
  for (const v of videos()) {
    for (const b of ["A", "B"] as const) {
      const m = ler<{ duracao_s: number; imagens: number; elementos: number; pct_imagem_ou_elemento: number; rosto_coberto: unknown; trocas_por_min: number }>(path.join(dir(b, v.slug), "medidas-F.json"));
      const t = existsSync(path.join(dir(b, v.slug), "tempos.json")) ? ler<Record<string, unknown>>(path.join(dir(b, v.slug), "tempos.json")) : {};
      const tp = existsSync(path.join(dir(b, v.slug), "tempos-plano.json")) ? ler<Record<string, unknown>>(path.join(dir(b, v.slug), "tempos-plano.json")) : {};
      const min = m.duracao_s / 60;
      linhas.push({ video: v.slug, braco: b, duracao_s: m.duracao_s, elementos: m.elementos, elementos_por_min: Math.round((m.elementos / min) * 10) / 10, apoios: m.imagens, apoios_por_min: Math.round((m.imagens / min) * 10) / 10, trocas_por_min: m.trocas_por_min, pct_imagem_ou_elemento: m.pct_imagem_ou_elemento, rosto_coberto: m.rosto_coberto, tempos: { ...t, busca_ms: tp.busca_ms ?? null }, gasto_do_video_usd: gastoDe(v.slug) });
    }
  }
  gravar(path.join(SAIDA, "medidas-banca5.json"), linhas);
  for (const l of linhas as { video: string; braco: string; elementos_por_min: number; apoios_por_min: number; rosto_coberto: unknown }[]) console.log(`${l.video.slice(0, 26).padEnd(27)} ${l.braco} elementos ${String(l.elementos_por_min).padStart(5)}/min  apoios ${String(l.apoios_por_min).padStart(5)}/min  rosto coberto ${JSON.stringify(l.rosto_coberto)}`);
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}.`);
}

const mapa: Record<string, () => unknown> = { ancoras, montar, rodar, pares, julgar, pagina, medir };
const cmd = process.argv[2];
if (cmd === "tudo") void (async () => { await ancoras(); await montar(); rodar(); pares(); julgar(); pagina(); medir(); })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else if (!mapa[cmd]) console.log("Use: ancoras | montar | rodar | pares | julgar | pagina | medir | tudo  [--so slug,slug]");
else void Promise.resolve(mapa[cmd]()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
