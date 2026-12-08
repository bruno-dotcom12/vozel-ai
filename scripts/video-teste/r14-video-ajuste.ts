// Rodada 14B (vídeo): o "Pedir ajuste" (Haiku 4.5, ajuste-ia.ts) entende os eixos dos estilos de edição? 16 pedidos
// novos (ritmo, legenda maior, zoom, estilo inteiro, posição do gancho e os que continuam fora) e, com --regressao, os
// 28 de antes (scripts/video-teste/ajuste-voz.ts: 20 + 8), para ver que nada piorou. Conferido pelo efeito da proposta
// (aplicarOperacoes). Custo no livro como prova:r14-video-ajuste (teto desta frente: US$ 1).
//
//   PASTA_TESTE_VIDEO=/caminho/.teste-video npx tsx --env-file=.env.local scripts/video-teste/r14-video-ajuste.ts [--regressao]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { provedorConfigurado } from "../../src/lib/llm";
import { definirGravadorDoLivro } from "../../src/lib/llm/livro";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { aplicarOperacoes } from "../../src/lib/video/ajuste";
import { pedirAjuste } from "../../src/lib/video/ajuste-ia";
import { duracaoFinalMs, type EdicaoVideo, type Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { transcricaoDaFala } from "./banca-gancho";
import { casos, extras, FALA_CLINICA, type Caso } from "./ajuste-voz";
import { PASTA_TESTE } from "./comum";

const TAREFA = "prova:r14-video-ajuste";

interface Video { nome: string; t: Transcricao; e: EdicaoVideo; duracao: number }
type Checagem = Caso["checar"];

const naoDa: Checagem = (r) => (r.nao_da && !r.operacoes.length ? null : "esperava 'isso ainda não dá'");
const nivel = (tipo: "ritmo" | "movimento" | "legenda_tamanho", ...aceitos: string[]): Checagem => (r) => {
  const o = r.operacoes.find((x) => x.tipo === tipo) as { nivel?: string } | undefined;
  return o && aceitos.includes(o.nivel ?? "") ? null : `esperava ${tipo} ${aceitos.join("/")}, veio ${r.operacoes.map((x) => JSON.stringify(x)).join(" ") || r.pergunta?.texto || r.nao_da}`;
};
const estilo = (...ids: string[]): Checagem => (r) => {
  const o = r.operacoes.find((x) => x.tipo === "estilo_edicao") as { id?: string } | undefined;
  return o && ids.includes(o.id ?? "") ? null : `esperava estilo ${ids.join("/")}, veio ${r.operacoes.map((x) => JSON.stringify(x)).join(" ") || r.pergunta?.texto || r.nao_da}`;
};
const semCorte: Checagem = (r) => (r.operacoes.some((o) => o.tipo === "cortar" || o.tipo === "aparar") ? "cortou fala" : null);
const e2 = (...cs: Checagem[]): Checagem => (r, d, v) => cs.map((c) => c(r, d, v)).find((x) => x) ?? null;
const ou = (...cs: Checagem[]): Checagem => (r, d, v) => (cs.some((c) => c(r, d, v) === null) ? null : cs.map((c) => c(r, d, v)).join(" / "));

function eixos(): Caso[] {
  return [
    { video: "clinica", pedido: "deixa mais rápido", esperado: "ritmo rapido (sem cortar fala)", checar: e2(nivel("ritmo", "rapido"), semCorte) },
    { video: "img", pedido: "tira as pausas", esperado: "ritmo rapido", checar: e2(nivel("ritmo", "rapido"), semCorte) },
    { video: "clinica", pedido: "tá muito corrido, deixa mais calmo, com respiro", esperado: "ritmo calmo", checar: nivel("ritmo", "calmo") },
    { video: "clinica", pedido: "legenda maior", esperado: "legenda_tamanho maior", checar: nivel("legenda_tamanho", "maior") },
    { video: "img", pedido: "diminui a letra da legenda", esperado: "legenda_tamanho menor", checar: nivel("legenda_tamanho", "menor") },
    { video: "clinica", pedido: "sem zoom", esperado: "movimento nenhum", checar: nivel("movimento", "nenhum") },
    { video: "clinica", pedido: "coloca mais zoom nas partes importantes", esperado: "movimento forte", checar: nivel("movimento", "forte") },
    { video: "img", pedido: "zoom bem leve", esperado: "movimento suave", checar: nivel("movimento", "suave") },
    { video: "clinica", pedido: "deixa com cara de bastidor", esperado: "estilo bastidor", checar: estilo("bastidor") },
    { video: "clinica", pedido: "quero o estilo impacto", esperado: "estilo impacto", checar: estilo("impacto") },
    { video: "img", pedido: "põe o gancho no meio da tela", esperado: "gancho_posicao centro",
      checar: (r) => (r.operacoes.some((o) => o.tipo === "gancho_posicao" && o.posicao === "centro") ? null : "faltou gancho_posicao centro") },
    { video: "clinica", pedido: "acelera o vídeo pra 1.5x", esperado: "isso ainda não dá (velocidade de reprodução)", checar: naoDa },
    { video: "clinica", pedido: "dá um zoom quando eu falo cento e oitenta reais", esperado: "isso ainda não dá (zoom num momento escolhido)", checar: naoDa },
    { video: "clinica", pedido: "mais rápido e legenda maior", esperado: "ritmo rapido + legenda maior", checar: e2(nivel("ritmo", "rapido"), nivel("legenda_tamanho", "maior"), semCorte) },
    { video: "img", pedido: "deixa mais dinâmico", esperado: "ritmo rapido ou movimento forte (ou os dois)", checar: ou(nivel("ritmo", "rapido"), nivel("movimento", "forte"), estilo("conversa-rapida", "impacto")) },
    { video: "clinica", pedido: "quero uma edição mais elegante e calma", esperado: "estilo calmo-editorial ou ritmo calmo", checar: ou(estilo("calmo-editorial"), nivel("ritmo", "calmo")) },
  ];
}

async function carregar(): Promise<{ img: Video; cli: Video }> {
  const pasta = path.join(PASTA_TESTE, "img_2601");
  const it = JSON.parse(await readFile(path.join(pasta, "transcricao.json"), "utf8")) as Transcricao;
  const ie = JSON.parse(await readFile(path.join(pasta, "edicao.json"), "utf8")) as EdicaoVideo;
  const ct = transcricaoDaFala(FALA_CLINICA);
  const cd = ct.palavras[ct.palavras.length - 1].fim_ms + 800;
  const ce = edicaoAutomatica(ct, { duracao_s: cd / 1000, marca: { cor: "#7C3AED", fonte: "Inter" } });
  return { img: { nome: "IMG_2601", t: it, e: ie, duracao: 13967 }, cli: { nome: "clínica", t: ct, e: ce, duracao: cd } };
}

async function main() {
  definirGravadorDoLivro(async (linhas) => {
    const { error } = await clienteRadar().rpc("registrar_custos_ia", { p_itens: linhas.map((l) => ({ ...l, tarefa: TAREFA })) });
    if (error) throw new Error(error.code ?? "rpc");
  });
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem IA configurada.");
  const { img, cli } = await carregar();
  console.log(`Clínica: ${(cli.duracao / 1000).toFixed(1)} s, ${(duracaoFinalMs(cli.e) / 1000).toFixed(1)} s na edição automática (estilo ${cli.e.estilo_edicao?.id}). Modelo: ${llm.nome}.`);
  const grupos: [string, Caso[]][] = [["eixos", eixos()]];
  if (process.argv.includes("--regressao")) grupos.push(["antigos-20", casos(img, cli)], ["antigos-8", extras(img, cli)]);
  const saida: Record<string, unknown> = { modelo: llm.nome };
  let custoTotal = 0;
  for (const [nome, lista] of grupos) {
    let acertos = 0;
    const linhas = [];
    for (const [k, c] of lista.entries()) {
      const v = c.video === "img" ? img : cli;
      const r = await pedirAjuste({ pedido: c.pedido, edicao: v.e, transcricao: v.t, duracao_ms: v.duracao, llm });
      const aplicado = aplicarOperacoes(v.e, r.operacoes, v.t, v.duracao);
      const erro = c.checar(r, aplicado.edicao, v);
      if (!erro) acertos++;
      custoTotal += r.dolares;
      const o = r.nao_da ? `não dá: ${r.nao_da}` : r.pergunta ? `pergunta: ${r.pergunta.texto}` : aplicado.resumo.join("; ");
      linhas.push({ n: k + 1, video: v.nome, pedido: c.pedido, esperado: c.esperado, ok: !erro, erro, saida: o, dolares: r.dolares, ms: r.ms });
      console.log(`${nome} ${String(k + 1).padStart(2)} ${erro ? "ERRO" : "ok  "} | ${c.pedido} -> ${o}${erro ? `  [${erro}]` : ""}`);
    }
    console.log(`== ${nome}: ${acertos}/${lista.length}`);
    saida[nome] = { acertos, total: lista.length, linhas };
  }
  console.log(`Custo: US$ ${custoTotal.toFixed(4)}`);
  saida.custo = custoTotal;
  const pasta = path.join(PASTA_TESTE, "r14-video");
  await mkdir(pasta, { recursive: true });
  await writeFile(path.join(pasta, "ajuste-eixos.json"), JSON.stringify(saida, null, 1));
  // O livro grava depois da resposta: dá tempo de a última linha sair.
  await new Promise((ok) => setTimeout(ok, 2500));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
