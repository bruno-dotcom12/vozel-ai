// 3ª leva de ganchos (11/10): prompt da 1ª leva + travas, 8 a 10 por vídeo, Sonnet 5.5 x Opus 5.5 às cegas, seletor Haiku 5.5 treinado com as notas do Bruno.
//   R22_DADOS=<repo principal> R22_FREIO=6.05 npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-ganchos-3.ts
// Saídas em data/qualidade/r22/ganchos-bruno: ganchos-3.json (com o braço escondido), index-3.html (o que o Bruno vê, sem braço) e gabarito dentro do json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal, listaDeVideos } from "./r22-banca-cortes";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { blocoGostoDoBruno, carregarNotasDoBruno, ganchosVarios, selecionarGancho } from "../src/lib/video/gancho-reescrito";
import { palavrasFinais } from "../src/lib/video/legenda";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const SAIDA = path.join(DADOS, "data/qualidade/r22/ganchos-bruno");
const FREIO = Number(process.env.R22_FREIO ?? 6.05);
const SLUGS = ["pets-dantedogworks-18117429812013598", "bruno-img2613", "estetica-draerickamarinho-18112319633013873", "bruno-img2614", "bruno-8b50", "ia-dev-gabcodes-18115345174800580", "medicina-leonardozapata-17902667643285798", "financas-pessoais-eduardomoreirareal-17897159079606912"];
const MODELOS = { sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" } as const;
type Braco = keyof typeof MODELOS;

const embaralhar = <T,>(xs: T[], semente: number) => {
  const a = [...xs];
  let s = semente;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

type Guardado = { resumo: string; ganchos: { estilo: string; texto: string }[]; escolhido: { estilo: string; texto: string } | null };
const arquivoDoBraco = (b: string) => path.join(SAIDA, `ganchos-3-${b}.json`);
function cache(b: string): Record<string, Guardado> {
  try { return JSON.parse(readFileSync(arquivoDoBraco(b), "utf8")) as Record<string, Guardado>; } catch { return {}; }
}
function guardar(b: string, slug: string, g: Guardado) {
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(arquivoDoBraco(b), JSON.stringify({ ...cache(b), [slug]: g }, null, 1));
}

async function main() {
  const nichoDe = new Map(listaDeVideos().map((v) => [v.slug, v.nicho ?? "consultoria"]));
  const notas = carregarNotasDoBruno();
  const seletor = provedorConfigurado("rapido", "gancho-seletor");
  const parcial = process.env.R22_BRACOS ? (process.env.R22_BRACOS.split(",") as Braco[]) : (["sonnet", "opus"] as Braco[]);
  const saida: Record<string, unknown>[] = [];
  for (const slug of SLUGS) {
    const t = JSON.parse(readFileSync(path.join(ONDA1, slug, "transcricao.json"), "utf8")) as Transcricao;
    const e = JSON.parse(readFileSync(path.join(ONDA1, slug, "edicao-B.json"), "utf8")) as EdicaoVideo;
    const fala = palavrasFinais(e, t).map((p) => p.texto).join(" ");
    const nicho = nichoDe.get(slug) ?? "consultoria";
    const porBraco: Record<string, { estilo: string; texto: string }[]> = {};
    const escolhido: Record<string, { estilo: string; texto: string } | null> = {};
    let resumo = "";
    for (const braco of parcial) {
      const guardado = cache(braco)[slug];
      if (guardado) { resumo = resumo || guardado.resumo; porBraco[braco] = guardado.ganchos; escolhido[braco] = guardado.escolhido; console.log(`${slug.slice(0, 26).padEnd(27)} ${braco.padEnd(6)} (do arquivo, sem custo)`); continue; }
      if (gastoTotal() > FREIO) throw new Error(`Freio de US$ ${FREIO} atingido antes de ${braco} em ${slug}.`);
      process.env.ANTHROPIC_MODEL_GANCHO_VIDEO = MODELOS[braco];
      const llm = provedorConfigurado("rapido", "gancho-video");
      if (!llm || !llm.nome.includes(MODELOS[braco])) throw new Error(`Modelo errado para ${braco}: ${llm?.nome}`);
      const { valor, dolares } = await medirCusto(() => ganchosVarios({ fala, nicho, llm }));
      anotar(`lente:r22:gancho3:${braco}:${slug}`, llm.nome, dolares);
      resumo = resumo || valor.resumo;
      porBraco[braco] = valor.ganchos;
      const escolha = await selecionarGancho({ fala, candidatos: valor.ganchos, llm: seletor, gosto: blocoGostoDoBruno(notas, slug) });
      if (escolha.dolares) anotar(`lente:r22:gancho3:seletor:${braco}:${slug}`, seletor?.nome ?? "haiku", escolha.dolares);
      escolhido[braco] = escolha.texto ? { estilo: escolha.estilo, texto: escolha.texto } : null;
      guardar(braco, slug, { resumo: valor.resumo, ganchos: valor.ganchos, escolhido: escolhido[braco] });
      console.log(`${slug.slice(0, 26).padEnd(27)} ${braco.padEnd(6)} ${valor.ganchos.length} ganchos (recusados ${valor.recusados.length}) US$ ${dolares.toFixed(4)} | acumulado ${gastoTotal().toFixed(3)} => ${escolha.texto}`);
    }
    // itens às cegas: ids sem braço, ordem embaralhada; texto igual nos dois braços vira um item só
    const itens: { id: string; estilo: string; texto: string; bracos: string[] }[] = [];
    for (const braco of parcial) for (const g of porBraco[braco] ?? []) {
      const ja = itens.find((i) => i.texto.toLowerCase() === g.texto.toLowerCase());
      if (ja) ja.bracos.push(braco); else itens.push({ id: "", estilo: g.estilo, texto: g.texto, bracos: [braco] });
    }
    const emb = embaralhar(itens, slug.length * 7919);
    emb.forEach((i, n) => { i.id = `${slug.slice(0, 12)}-${n + 1}`; });
    saida.push({ video: slug, resumo_da_fala: resumo, itens: emb, escolhidos: escolhido });
  }
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(path.join(SAIDA, "ganchos-3.json"), JSON.stringify({ gerado_em: new Date().toISOString(), modelos: MODELOS, videos: saida }, null, 1));
  const cards = (saida as { video: string; resumo_da_fala: string; itens: { id: string; estilo: string; texto: string }[] }[]).map((v) => `<section class="v"><h2>${esc(v.video.replace(/-\d{8,}$/, ""))}</h2><p class="sub">${esc(v.resumo_da_fala)}</p>${v.itens.map((i) => `<div class="g" data-v="${esc(v.video)}" data-id="${esc(i.id)}" data-estilo="${esc(i.estilo)}"><p class="t">${esc(i.texto)}</p><div class="voto"><label><input type="radio" name="${esc(i.id)}" value="forte"> forte</label><label><input type="radio" name="${esc(i.id)}" value="ok"> ok</label><label><input type="radio" name="${esc(i.id)}" value="fraco"> fraco</label></div></div>`).join("")}<textarea data-v="${esc(v.video)}" placeholder="Comentário sobre este vídeo (opcional)"></textarea></section>`).join("\n");
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ganchos, 3ª leva</title>
<style>:root{--bg:#f7f5f1;--card:#fff;--tx:#1d1b18;--mut:#6b655c;--li:#e4dfd6;--ac:#1f7a5a}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#151412;--card:#1f1d1a;--tx:#ece8e1;--mut:#a39d93;--li:#34312c;--ac:#4cc79a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:16px/1.5 -apple-system,system-ui,sans-serif}main{max-width:860px;margin:0 auto;padding:24px 16px 100px}
.sub{color:var(--mut);margin:0 0 8px}.v{background:var(--card);border:1px solid var(--li);border-radius:14px;padding:16px;margin:16px 0}h2{margin:0;font-size:18px}
.g{border-top:1px solid var(--li);padding:10px 0}.t{font-size:20px;font-weight:700;margin:0 0 6px}.voto label{margin-right:16px;font-size:15px}
textarea{width:100%;min-height:60px;margin-top:8px;border:1px solid var(--li);border-radius:8px;background:transparent;color:var(--tx);padding:8px}
.barra{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--li);padding:10px;text-align:center}button{background:var(--ac);color:#fff;border:0;border-radius:10px;padding:10px 16px;font-size:15px}</style></head><body><main>
<h1>Ganchos para avaliar, 3ª leva</h1><p class="sub">Volta ao jeito da 1ª leva, mais opções por vídeo. Marque forte, ok ou fraco em cada um.</p>
${cards}
</main><div class="barra"><button id="b">Baixar respostas</button></div>
<script>document.getElementById('b').onclick=()=>{const out={gerado_em:new Date().toISOString(),ganchos:[],comentarios:{}};document.querySelectorAll('.g').forEach(g=>{const c=g.querySelector('input:checked');out.ganchos.push({video:g.dataset.v,id:g.dataset.id,estilo:g.dataset.estilo,texto:g.querySelector('.t').textContent,nota:c?c.value:null})});document.querySelectorAll('textarea').forEach(t=>out.comentarios[t.dataset.v]=t.value);const b=new Blob([JSON.stringify(out,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='ganchos-3-respostas.json';a.click()};</script></body></html>`;
  writeFileSync(path.join(SAIDA, "index-3.html"), html);
  console.log(`Gasto acumulado: US$ ${gastoTotal().toFixed(4)}. Salvo em ${SAIDA}/ganchos-3.json e index-3.html`);
}
void main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
