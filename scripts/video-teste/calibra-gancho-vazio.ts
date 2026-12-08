// Calibração do gancho vazio (decisão do Bruno, 30/09): sem roteiro, quando nenhum trecho da fala se sustenta sozinho,
// o gancho fica vazio e a tela pede "Escreva o gancho" com sugestões do radar. Roda o caminho de produção
// (edicaoAutomatica + aplicarGanchoPelaIa com o Haiku e o radar) em dois grupos:
// - 4 falas da banca de vídeos que a banca marcou "gancho sem sentido" (vlog e conversa sem assunto): o esperado é pedir;
// - a gravação de tela e as 9 falas de founder da banca do gancho: o esperado é um trecho.
//   npx tsx --env-file=.env.local scripts/video-teste/calibra-gancho-vazio.ts
import { readFile } from "node:fs/promises";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import type { Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { aplicarGanchoPelaIa, ganchosDoNicho } from "../../src/lib/video/gancho-ia";
import { FALAS, transcricaoDaFala } from "./banca-gancho";

const VIDEOS = [
  { nome: "img_2601", nicho: "edtech", transcricao: ".teste-video/img_2601/transcricao.json" },
  { nome: "img_2601_60s", nicho: "edtech", transcricao: ".teste-video/img_2601_60s/transcricao.json" },
  { nome: "8b50e98b", nicho: "edtech", transcricao: ".teste-video/banca-video/8b50e98b/transcricao.json" },
  { nome: "e42af776", nicho: "servicos-locais", transcricao: ".teste-video/banca-video/e42af776/transcricao.json" },
];
// A gravação de tela tem um gancho que a banca não marcou ("Why is there a duck?", a melhor nota): esperado um trecho.
const VIDEO_COM_GANCHO = { nome: "screenrecording", nicho: "ecommerce-dtc", transcricao: ".teste-video/banca-video/screenrecording/transcricao.json" };

async function rodar(nome: string, nicho: string, t: Transcricao, esperado: "pedir" | "trecho") {
  const duracao_s = (t.palavras.at(-1)?.fim_ms ?? 0) / 1000 + 0.5;
  const e = edicaoAutomatica(t, { duracao_s, marca: { cor: "#7C3AED", fonte: "Inter" } });
  const ganchos = await ganchosDoNicho(nicho, clienteRadar);
  const r = await aplicarGanchoPelaIa(e, t, { nicho, temRoteiro: false, cliente: clienteRadar, ganchos });
  const g = r.edicao.gancho_tela;
  const deu = g.texto ? "trecho" : "pedir";
  const sug = (g.sugestoes ?? []).map((s) => `${s.nome}${s.prova ? ` (@${s.prova.usuario})` : ""}`).join("; ");
  console.log(`${deu === esperado ? "ok " : "ERR"} ${nome} [${nicho}] sem IA: "${e.gancho_tela.texto}" → ${g.texto ? `"${g.texto}" (${r.gancho?.fonte}${r.gancho?.motivo ? `: ${r.gancho.motivo}` : ""})` : `pedir (${r.gancho?.motivo ?? ""}) sugestões: ${sug}`}`);
  return { certo: deu === esperado, dolares: r.gancho?.dolares ?? 0 };
}

async function main() {
  let certos = 0;
  let total = 0;
  let custo = 0;
  for (const v of VIDEOS) {
    const t = JSON.parse(await readFile(v.transcricao, "utf8")) as Transcricao;
    const r = await rodar(v.nome, v.nicho, t, "pedir");
    certos += Number(r.certo); total++; custo += r.dolares;
  }
  {
    const t = JSON.parse(await readFile(VIDEO_COM_GANCHO.transcricao, "utf8")) as Transcricao;
    const r = await rodar(VIDEO_COM_GANCHO.nome, VIDEO_COM_GANCHO.nicho, t, "trecho");
    certos += Number(r.certo); total++; custo += r.dolares;
  }
  for (const [i, f] of FALAS.entries()) {
    const r = await rodar(`fala ${i + 1} (${f.quem})`, f.nicho, transcricaoDaFala(f.fala), "trecho");
    certos += Number(r.certo); total++; custo += r.dolares;
  }
  console.log(`${certos}/${total} como esperado. Custo US$ ${custo.toFixed(4)}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
