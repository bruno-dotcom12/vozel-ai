// Rodada 22, banca 12: amostras SEM CUSTO das receitas de legenda do catálogo (ffmpeg local, fundo liso, o .ass real do motor, o texto e os tempos de um vídeo da banca). Um quadro por receita no instante de uma palavra falada.
//   R22_DADOS=<repo principal> npx tsx --tsconfig tsconfig.json scripts/r22-legenda-amostras.ts [slug] [t_s]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { legendaAss, palavrasFinais } from "../src/lib/video/legenda";
import type { EdicaoVideo, Transcricao } from "../src/lib/video/contrato";
import { RECEITAS_DE_LEGENDA } from "../src/lib/video/legenda-catalogo";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";
import { ENTRADA_DA_LEGENDA } from "../src/lib/video/legenda-entrada";

const D = process.env.R22_DADOS ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
const slug = process.argv[2] ?? "estetica-draerickamarinho-18112319633013873";
const tS = Number(process.argv[3] ?? 31.3);
const R = path.join(D, "data/qualidade/r22");
const saida = path.join(R, "legenda-amostras");
mkdirSync(saida, { recursive: true });
const t = JSON.parse(readFileSync(path.join(R, "banca-cortes", slug, "transcricao.json"), "utf8")) as Transcricao;
const e0 = JSON.parse(readFileSync(path.join(R, "banca-imagens-11/V", slug, "edicao-C.json"), "utf8")) as EdicaoVideo;
const rostos = JSON.parse(readFileSync(path.join(R, "banca-imagens-10/V", slug, "rostos-final.json"), "utf8"));
const finais = palavrasFinais(e0, t);
const ficha = finais.filter((p) => p.ini_ms / 1000 > tS - 1 && p.ini_ms / 1000 < tS + 1.2).map((p) => p.texto).join(" ");
console.log(`trecho em ${tS}s: ${ficha}`);
const fontes = path.join(process.cwd(), "assets/fonts");
for (const r of RECEITAS_DE_LEGENDA) {
  const e1: EdicaoVideo = { ...e0, gancho_tela: { texto: "", ini_ms: 0, fim_ms: 0 }, legenda: { ...e0.legenda, estilo: "destaque", cor_destaque: "#FF4A1C", receita: r.id, palavras_por_bloco: r.palavras, posicao: r.posicao, impactos: [{ indice: finais.find((p) => p.ini_ms / 1000 >= tS)?.indice ?? 0, escala: 2.4 }], conceitos: finais.filter((p) => p.texto.length > 6).map((p) => p.indice) },
    ...(e0.estilo_edicao ? { estilo_edicao: { ...e0.estilo_edicao, legenda_janela_ms: Math.round(r.permanenciaS * 1000) + 300 } } : {}) };
  void ENTRADA_DA_LEGENDA;
  const ass = legendaAss(e1, t, { rostos });
  const arq = path.join(saida, `${r.id}.ass`);
  writeFileSync(arq, ass);
  try {
    execFileSync(caminhoFfmpeg(), ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=0x39434d:s=1080x1920:d=60", "-vf", `ass=${arq}:fontsdir=${fontes}`, "-ss", String(tS), "-frames:v", "1", "-update", "1", path.join(saida, `${r.id}.png`)]);
    console.log(`ok ${r.id}`);
  } catch (er) { console.log(`ERRO ${r.id}: ${String(er).slice(0, 160)}`); }
}
