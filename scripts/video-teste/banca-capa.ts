// Banca cega só da capa (decisão do Bruno depois da banca de vídeos 2): a capa de antes (a que o render gerou nas
// bancas) x a capa P2 (título em faixa acima da cabeça, recorte e tratamento), no mesmo quadro, pelo caminho de
// produção (capaAss + argumentosCapa com o filtro da capa, com o ffmpeg local; o VPS roda os mesmos argumentos).
// 4 vídeos: os 2 roteiros da banca 2, o demoday (sem roteiro, gancho literal) e a gravação de tela (inglês).
// Cada vídeo sai com as duas capas em ordem sorteada (A e B), em tamanho de celular e no recorte 3:4 da grade, e o
// PACOTE-CAPA.md para os revisores; o gabarito (qual é a P2) fica em gabarito.json, que os revisores não leem.
// IA só na medida do rosto (Haiku, ~US$ 0,001 por capa; os revisores são subagentes). Saída em .teste-video/banca-capa/.
//
//   npx tsx --env-file=.env.local scripts/video-teste/banca-capa.ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { EdicaoVideo } from "../../src/lib/video/contrato";
import { provedorConfigurado } from "../../src/lib/llm";
import { medirCusto } from "../../src/lib/llm/medidor";
import { medirRostoNaCapa } from "../../src/lib/video/capa-rosto";
import { filtroDaCapa, layoutDaCapa } from "../../src/lib/video/estilos-legenda";
import { rodar } from "../../src/lib/video/ffmpeg";
import { tituloDaCapa } from "../../src/lib/video/gancho";
import { capaAss } from "../../src/lib/video/legenda";
import { argumentosCapa } from "../../src/lib/video/tarefa-midia";
import { caminhoFfmpeg } from "../../src/lib/video/transcricao";
import { PASTA_TESTE } from "./comum";

const B1 = path.join(PASTA_TESTE, "banca-video");
const B2 = path.join(PASTA_TESTE, "banca-video-2");
const VIDEOS = [
  { nome: "roteiro1", arquivo: "video-teste/IMG_2613.MOV", pasta: path.join(B2, "roteiro1"), titulo: "Funciona de verdade? Perguntar é o certo", sobre: "founder de um protocolo para menopausa responde a dúvida 'funciona de verdade?'" },
  { nome: "roteiro2", arquivo: "video-teste/IMG_2614 2.MOV", pasta: path.join(B2, "roteiro2"), titulo: "Tá frio e você deixou pra depois?", sobre: "founder de um protocolo para menopausa fala do frio que derruba as vendas e de não adiar o cuidado" },
  { nome: "demoday", arquivo: "video-teste/IMG_2280.MOV", pasta: path.join(B2, "demoday"), titulo: null, sobre: "pitch de uma plataforma que avisa escolas de inglês sobre alunos prestes a desistir" },
  { nome: "screenrecording", arquivo: path.join(B1, "screenrecording", "original.mov"), pasta: path.join(B1, "screenrecording"), titulo: null, sobre: "moça mostrando uma capinha de celular com bichinhos (vídeo em inglês)" },
];

const L = 360;
const OUT = path.join(PASTA_TESTE, "banca-capa");

/** Sorteio fixo por vídeo (a ordem A/B não muda se a banca rodar de novo). */
const p2Primeiro = (nome: string) => [...nome].reduce((s, c) => s + c.charCodeAt(0), 0) % 2 === 0;

async function main() {
  await mkdir(OUT, { recursive: true });
  const ff = caminhoFfmpeg();
  const fontes = path.resolve("assets/fonts");
  const gabarito: Record<string, { A: "antes" | "P2"; B: "antes" | "P2"; texto_p2: string }> = {};
  let usd = 0;
  for (const v of VIDEOS) {
    const e = JSON.parse(await readFile(path.join(v.pasta, "edicao.json"), "utf8")) as EdicaoVideo;
    const texto = v.titulo ? tituloDaCapa(v.titulo) : e.gancho_tela.texto;
    // O rosto medido no quadro de 360 px (como o VPS grava), para o título não cobrir os olhos.
    const q360 = path.join(OUT, `${v.nome}-q360.jpg`);
    await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-ss", (e.capa.quadro_ms / 1000).toFixed(3), "-i", v.arquivo, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", q360]);
    const { valor: rosto, dolares } = await medirCusto(async () => medirRostoNaCapa(provedorConfigurado("rapido"), new Uint8Array(await readFile(q360))));
    usd += dolares;
    const comTexto: EdicaoVideo = { ...e, capa: { ...e.capa, texto, ...(rosto ? { rosto: { quadro_ms: e.capa.quadro_ms, ...rosto } } : {}) } };
    const lay = layoutDaCapa(texto, rosto);
    console.log(`${v.nome}: rosto ${JSON.stringify(rosto)} -> título ${lay.lugar} a ${lay.centro_pct.toFixed(1)}%, letra ${lay.tamanho}`);
    const ass = path.join(OUT, `${v.nome}.ass`);
    await writeFile(ass, capaAss(comTexto));
    const p2 = path.join(OUT, `${v.nome}-p2-cheia.jpg`);
    // O render da capa com o filtro P2 (Forja): sem o filtro no argumento, a banca mediria a capa velha.
    const args = argumentosCapa({ entrada: v.arquivo, quadro_ms: e.capa.quadro_ms, ass, fontes, saida: p2, remoto: false, filtro: filtroDaCapa() } as Parameters<typeof argumentosCapa>[0]);
    if (!args.join(" ").includes("vignette")) throw new Error("argumentosCapa ainda não aplica o filtro da capa (Forja): rode a banca depois.");
    await rodar(ff, args);
    const antes = path.join(v.pasta, "destaque-capa-original.jpg");
    const [a, b] = p2Primeiro(v.nome) ? [p2, antes] : [antes, p2];
    gabarito[v.nome] = { A: a === p2 ? "P2" : "antes", B: b === p2 ? "P2" : "antes", texto_p2: texto };
    // Cada capa: em tamanho de celular (360 px) e no recorte 3:4 que a grade do perfil mostra.
    for (const [rotulo, img] of [["A", a], ["B", b]] as const) {
      await rodar(ff, ["-hide_banner", "-loglevel", "error", "-y", "-i", img, "-i", img, "-filter_complex",
        `[0:v]scale=${L}:640[c];[1:v]crop=1080:1440:0:240,scale=${L}:480,pad=${L}:640:0:80:white[g];[c][g]hstack=inputs=2`, "-q:v", "3", path.join(OUT, `${v.nome}-${rotulo}.jpg`)]);
    }
    await writeFile(path.join(OUT, `${v.nome}-PACOTE-CAPA.md`), `# Capas do vídeo ${v.nome}

O vídeo: ${v.sobre}.

Duas capas do mesmo Reels, A e B (a ordem é sorteada; você não sabe de onde vêm). Em cada imagem, à esquerda a capa
inteira em tamanho de celular (9:16) e à direita o recorte 3:4 que a grade do perfil do Instagram mostra.

- Capa A: ${v.nome}-A.jpg
- Capa B: ${v.nome}-B.jpg
`);
    console.log(`${v.nome}: A = ${gabarito[v.nome].A}, B = ${gabarito[v.nome].B}; texto P2 "${texto}"`);
  }
  await writeFile(path.join(OUT, "gabarito.json"), JSON.stringify(gabarito, null, 1));
  console.log(`IA (rosto, Haiku): US$ ${usd.toFixed(4)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
