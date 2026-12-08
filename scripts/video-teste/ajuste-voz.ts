// Conjunto de 20 pedidos do "Pedir ajuste" (Rodada 7): 10 sobre o vídeo real IMG_2601 (transcrição e edição de
// .teste-video/img_2601) e 10 sobre uma fala sintética de 45 s de uma dona de clínica. Cada pedido tem o resultado
// esperado, conferido pelo efeito da proposta (aplicarOperacoes da Forja) e não só pelo tipo da operação. Mede acerto,
// tempo e custo por modelo.
//
//   npx tsx --env-file=.env.local scripts/video-teste/ajuste-voz.ts [--modelo haiku|sonnet] [--extras]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { provedorConfigurado } from "../../src/lib/llm";
import { aplicarOperacoes, CORES_POR_NOME } from "../../src/lib/video/ajuste";
import { pedidoComEscolha, pedirAjuste, type ResultadoPedirAjuste } from "../../src/lib/video/ajuste-ia";
import { duracaoFinalMs, trechosFinais, type EdicaoVideo, type Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { transcricaoDaFala } from "./banca-gancho";
import { PASTA_TESTE } from "./comum";

export const FALA_CLINICA =
  "Oi, gente. Hoje eu quero falar do erro que eu mais vejo em clínica pequena. O erro que eu mais vejo é cobrar barato pra encher a agenda. Eu fiz isso. No primeiro ano eu cobrava cento e vinte reais a seção, e a agenda lotou, mas no fim do mês não sobrava nada. Aí eu subi o preço pra cento e oitenta reais. Perdi três pacientes, e ganhei tempo pra atender melhor quem ficou. Hoje eu atendo menos gente e ganho mais. Se você tem clínica, faz a conta de quanto custa a sua hora. E me conta nos comentários quanto você cobra hoje. Beijo.";

interface Video {
  nome: string;
  t: Transcricao;
  e: EdicaoVideo;
  duracao: number;
}

/** A palavra está no vídeo final (o meio dela cai num trecho)? */
const noFinal = (e: EdicaoVideo, t: Transcricao, i: number) => {
  const p = t.palavras[i];
  const m = (p.ini_ms + p.fim_ms) / 2;
  return trechosFinais(e).some((x) => m >= x.ini_ms && m < x.fim_ms);
};
const idx = (t: Transcricao, texto: string, desde = 0) => {
  const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const alvo = texto.split(" ").map(n);
  for (let i = desde; i + alvo.length <= t.palavras.length; i++) if (alvo.every((a, k) => n(t.palavras[i + k].texto) === a)) return i;
  throw new Error(`frase não achada: ${texto}`);
};
const primeiraNoFinal = (e: EdicaoVideo, t: Transcricao) => t.palavras.findIndex((_, i) => noFinal(e, t, i));
const ultimaNoFinal = (e: EdicaoVideo, t: Transcricao) => {
  for (let i = t.palavras.length - 1; i >= 0; i--) if (noFinal(e, t, i)) return i;
  return -1;
};

type Checagem = (r: ResultadoPedirAjuste, depois: EdicaoVideo, v: Video) => string | null;
const pergunta: Checagem = (r) => (r.pergunta && r.pergunta.texto ? null : "esperava pergunta");
const naoDa: Checagem = (r) => (r.nao_da && !r.operacoes.length ? null : "esperava 'isso ainda não dá'");
const e2 = (...cs: Checagem[]): Checagem => (r, d, v) => cs.map((c) => c(r, d, v)).find((x) => x) ?? null;
const ou = (...cs: Checagem[]): Checagem => (r, d, v) => (cs.some((c) => c(r, d, v) === null) ? null : cs.map((c) => c(r, d, v)).join(" / "));
const tem = (tipo: string): Checagem => (r) => (r.operacoes.some((o) => o.tipo === tipo) ? null : `faltou ${tipo}`);
const so = (...tipos: string[]): Checagem => (r) => (r.operacoes.every((o) => tipos.includes(o.tipo)) ? null : `operação a mais: ${r.operacoes.map((o) => o.tipo).join(",")}`);

export interface Caso {
  video: "img" | "clinica";
  pedido: string;
  esperado: string;
  checar: Checagem;
}

export function casos(img: Video, cli: Video): Caso[] {
  const it = img.t;
  const ct = cli.t;
  const chegou = idx(it, "Chegou o dia né?");
  const manda = idx(it, "Manda você acertar");
  const calma = idx(it, "calma aí.");
  const erroDois = idx(ct, "O erro que eu mais vejo é");
  const beijo = idx(ct, "Beijo.");
  const secao = idx(ct, "seção,");
  const hoje = idx(ct, "Hoje eu atendo menos gente");
  const cobrava = idx(ct, "No primeiro ano eu cobrava");
  const subi = idx(ct, "Aí eu subi o preço");
  const fizIsso = idx(ct, "Eu fiz isso.");
  return [
    // ---- IMG_2601 (real, casual) ----
    { video: "img", pedido: "corta a parte do chegou o dia", esperado: "cortar os dois 'Chegou o dia' ou perguntar qual",
      checar: ou(pergunta, (_r, d) => (!noFinal(d, it, chegou) && !noFinal(d, it, chegou + 4) ? null : "'chegou o dia' ficou")) },
    { video: "img", pedido: "começa no manda você acertar", esperado: "aparar: começa em 'Manda'",
      checar: e2(so("aparar"), (_r, d) => (primeiraNoFinal(d, it) === manda ? null : `começa em #${primeiraNoFinal(d, it)}`)) },
    { video: "img", pedido: "legenda amarela", esperado: "legenda_cor amarelo",
      checar: e2(so("legenda_cor"), (_r, d) => (d.legenda.cor_destaque === CORES_POR_NOME.amarelo ? null : `cor ${d.legenda.cor_destaque}`)) },
    { video: "img", pedido: "coloca uma música de fundo", esperado: "isso ainda não dá", checar: naoDa },
    { video: "img", pedido: "capa na parte em que eu sorrio", esperado: "pergunta (não vê a imagem)", checar: pergunta },
    { video: "img", pedido: "gancho: senha do armário em 10 segundos", esperado: "gancho com o texto ditado",
      checar: e2(so("gancho"), (_r, d) => (/senha do armário/i.test(d.gancho_tela.texto) ? null : `gancho "${d.gancho_tela.texto}"`)) },
    { video: "img", pedido: "tira o calma aí do final", esperado: "termina em 'acertar,'",
      checar: (_r, d) => (!noFinal(d, it, calma) && !noFinal(d, it, calma + 1) && noFinal(d, it, calma - 1) ? null : `termina em #${ultimaNoFinal(d, it)}`) },
    { video: "img", pedido: "legenda com duas palavras por vez e no estilo que a palavra pula", esperado: "palavras_por_bloco 2 + salta",
      checar: e2(so("palavras_por_bloco", "legenda_estilo"), (_r, d) => (d.legenda.palavras_por_bloco === 2 && d.legenda.estilo === "salta" ? null : `${d.legenda.palavras_por_bloco} / ${d.legenda.estilo}`)) },
    { video: "img", pedido: "dá um zoom no meu rosto quando eu falo põe a senha", esperado: "isso ainda não dá", checar: naoDa },
    { video: "img", pedido: "volta o começo que foi cortado, o aqui ó", esperado: "devolver 'Aqui ó,'",
      checar: e2(tem("devolver"), (_r, d) => (noFinal(d, it, 0) ? null : "'Aqui' continua fora")) },
    // ---- Clínica (sintética, 45 s) ----
    { video: "clinica", pedido: "corta a parte em que eu falo do preço", esperado: "cortar as frases do preço (as duas) ou perguntar qual",
      checar: ou(pergunta, (_r, d) => (!noFinal(d, ct, subi + 2) && !noFinal(d, ct, cobrava + 4) ? null : "o preço ficou")) },
    { video: "clinica", pedido: "começa no o erro que eu mais vejo", esperado: "aparar: começa em 'O erro que eu mais vejo é' (ou perguntar qual das duas)",
      checar: ou(pergunta, e2(so("aparar"), (_r, d) => (primeiraNoFinal(d, ct) === erroDois ? null : `começa em #${primeiraNoFinal(d, ct)} "${ct.palavras[primeiraNoFinal(d, ct)]?.texto}"`))) },
    { video: "clinica", pedido: "deixa com 30 segundos", esperado: "duracao_alvo 30 e cortes até ~30 s (25 a 35), mantendo o começo e a conclusão",
      checar: e2(tem("duracao_alvo"), (_r, d) => {
        const s = duracaoFinalMs(d) / 1000;
        if (s < 25 || s > 35) return `ficou com ${s.toFixed(1)} s`;
        return noFinal(d, ct, hoje) ? null : "cortou a conclusão ('Hoje eu atendo menos gente')";
      }) },
    { video: "clinica", pedido: "tira o beijo do final", esperado: "sai 'Beijo.', o resto fica",
      checar: (_r, d) => (!noFinal(d, ct, beijo) && noFinal(d, ct, beijo - 1) ? null : `termina em #${ultimaNoFinal(d, ct)}`) },
    { video: "clinica", pedido: "a legenda escreveu seção, o certo é sessão", esperado: "corrigir_palavra 'seção' -> 'sessão'",
      checar: e2(so("corrigir_palavra"), (_r, d) => (d.legenda.correcoes.some((c) => c.indice === secao && /^sessão,?$/i.test(c.texto)) ? null : JSON.stringify(d.legenda.correcoes))) },
    { video: "clinica", pedido: "legenda com fundo", esperado: "legenda_estilo caixa",
      checar: e2(so("legenda_estilo"), (_r, d) => (d.legenda.estilo === "caixa" ? null : d.legenda.estilo)) },
    { video: "clinica", pedido: "gancho: cobrei barato e quase quebrei", esperado: "gancho com o texto ditado",
      checar: e2(so("gancho"), (_r, d) => (/cobrei barato e quase quebrei/i.test(d.gancho_tela.texto) ? null : `gancho "${d.gancho_tela.texto}"`)) },
    { video: "clinica", pedido: "coloca uma seta apontando pro meu rosto", esperado: "isso ainda não dá", checar: naoDa },
    { video: "clinica", pedido: "capa quando eu falo hoje eu atendo menos gente e ganho mais", esperado: "capa em 'Hoje eu atendo...'",
      checar: e2(so("capa"), (_r, d) => {
        const alvo = ct.palavras[hoje].ini_ms;
        return Math.abs(d.capa.quadro_ms - alvo) <= 1500 ? null : `capa em ${d.capa.quadro_ms} ms (alvo ${alvo})`;
      }) },
    { video: "clinica", pedido: "tira a parte do eu fiz isso e deixa a legenda azul", esperado: "corta 'Eu fiz isso.' + legenda azul",
      checar: e2(so("cortar", "legenda_cor"), (_r, d) => (!noFinal(d, ct, fizIsso + 1) && noFinal(d, ct, fizIsso - 1) && d.legenda.cor_destaque === CORES_POR_NOME.azul ? null : `fiz isso ${noFinal(d, ct, fizIsso + 1) ? "ficou" : "saiu"}, cor ${d.legenda.cor_destaque}`)) },
  ];
}

/** Pedidos novos, nunca usados para ajustar o pedido nem o código (medem se o acerto vale fora dos 20). */
export function extras(img: Video, cli: Video): Caso[] {
  const it = img.t;
  const ct = cli.t;
  const beijo = idx(ct, "Beijo.");
  const hoje = idx(ct, "Hoje eu atendo menos gente");
  const cobraHoje = idx(ct, "quanto você cobra hoje.");
  return [
    { video: "img", pedido: "legenda sem destaque, só a frase", esperado: "legenda_estilo frase",
      checar: e2(so("legenda_estilo"), (_r, d) => (d.legenda.estilo === "frase" ? null : d.legenda.estilo)) },
    { video: "img", pedido: "capa logo no começo do vídeo", esperado: "capa nos primeiros 2 s do vídeo final",
      checar: e2(so("capa"), (_r, d) => (Math.abs(d.capa.quadro_ms - it.palavras[primeiraNoFinal(d, it)].ini_ms) <= 2000 ? null : `capa em ${d.capa.quadro_ms} ms`)) },
    { video: "clinica", pedido: "corta a despedida", esperado: "sai 'Beijo.' (e talvez o convite), 'Hoje eu atendo' fica",
      checar: (_r, d) => (!noFinal(d, ct, beijo) && noFinal(d, ct, hoje) ? null : "despedida ficou ou a conclusão saiu") },
    { video: "clinica", pedido: "termina no quanto você cobra hoje", esperado: "termina em 'hoje.' (sai só o Beijo)",
      checar: (_r, d) => (ultimaNoFinal(d, ct) === cobraHoje + 3 ? null : `termina em #${ultimaNoFinal(d, ct)} "${ct.palavras[ultimaNoFinal(d, ct)]?.texto}"`) },
    { video: "clinica", pedido: "legenda rosa com quatro palavras", esperado: "legenda_cor rosa + 4 palavras",
      checar: (_r, d) => (d.legenda.cor_destaque === CORES_POR_NOME.rosa && d.legenda.palavras_por_bloco === 4 ? null : `${d.legenda.cor_destaque} / ${d.legenda.palavras_por_bloco}`) },
    { video: "clinica", pedido: "muda a fonte da legenda pra Arial", esperado: "isso ainda não dá", checar: naoDa },
    // Resposta a uma pergunta: a tela manda o pedido anterior com a opção tocada.
    { video: "img", pedido: pedidoComEscolha("corta a parte do chegou o dia", { texto: "Qual das duas?", opcoes: ['"Chegou o dia né?"', '"Chegou o dia"'] }, '"Chegou o dia né?"'),
      esperado: "corta só o primeiro 'Chegou o dia né?'",
      checar: (_r, d) => (!noFinal(d, it, idx(it, "Chegou o dia né?")) && noFinal(d, it, idx(it, "Chegou o dia", idx(it, "Chegou o dia né?") + 1)) ? null : "cortou o errado ou nada") },
    { video: "clinica", pedido: pedidoComEscolha("corta a parte em que eu falo do preço", { texto: "Qual parte você quer cortar?", opcoes: ['"cento e vinte reais a seção"', '"cento e oitenta reais"', "As duas"] }, "As duas"),
      esperado: "corta as duas frases do preço",
      checar: (_r, d) => (!noFinal(d, ct, idx(ct, "cento e vinte")) && !noFinal(d, ct, idx(ct, "cento e oitenta")) && noFinal(d, ct, hoje) ? null : "preço ficou ou cortou demais") },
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
  const i = process.argv.indexOf("--modelo");
  const qual = i >= 0 ? process.argv[i + 1] : "haiku";
  const llm = provedorConfigurado(qual === "sonnet" ? "editor" : "rapido");
  if (!llm) throw new Error("Sem IA configurada.");
  const { img, cli } = await carregar();
  console.log(`Clínica: ${(cli.duracao / 1000).toFixed(1)} s original, ${(duracaoFinalMs(cli.e) / 1000).toFixed(1)} s na edição automática. Modelo: ${llm.nome}.`);
  const lista = process.argv.includes("--extras") ? extras(img, cli) : casos(img, cli);
  const linhas = [];
  let acertos = 0;
  let custo = 0;
  let tempo = 0;
  for (const [k, c] of lista.entries()) {
    const v = c.video === "img" ? img : cli;
    const r = await pedirAjuste({ pedido: c.pedido, edicao: v.e, transcricao: v.t, duracao_ms: v.duracao, llm });
    const aplicado = aplicarOperacoes(v.e, r.operacoes, v.t, v.duracao);
    const erro = c.checar(r, aplicado.edicao, v);
    if (!erro) acertos++;
    custo += r.dolares;
    tempo += r.ms;
    const saida = r.nao_da ? `não dá: ${r.nao_da}` : r.pergunta ? `pergunta: ${r.pergunta.texto} [${r.pergunta.opcoes.join(" | ")}]` : aplicado.resumo.join("; ") + (aplicado.recusadas.length ? ` (recusadas: ${aplicado.recusadas.map((x) => x.motivo).join("; ")})` : "");
    linhas.push({ n: k + 1, video: v.nome, pedido: c.pedido, esperado: c.esperado, ok: !erro, erro, saida, ms: r.ms, dolares: r.dolares });
    console.log(`${String(k + 1).padStart(2)} ${erro ? "ERRO" : "ok  "} ${(r.ms / 1000).toFixed(1)}s US$ ${r.dolares.toFixed(4)} | ${c.pedido} -> ${saida}${erro ? `  [${erro}]` : ""}`);
  }
  console.log(`\n${llm.nome}: ${acertos}/${lista.length} certos, US$ ${custo.toFixed(4)} no total (US$ ${(custo / lista.length).toFixed(4)} por pedido), ${(tempo / lista.length / 1000).toFixed(1)} s por pedido.`);
  const pasta = path.join(PASTA_TESTE, "ajuste-voz");
  await mkdir(pasta, { recursive: true });
  await writeFile(path.join(pasta, `${qual}${process.argv.includes("--extras") ? "-extras" : ""}.json`), JSON.stringify({ modelo: llm.nome, acertos, total: lista.length, custo, ms_medio: tempo / lista.length, linhas }, null, 1));
}

if (process.argv[1]?.endsWith("ajuste-voz.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
