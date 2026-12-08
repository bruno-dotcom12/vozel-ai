// Rodada 22, ROTEIRO da banca 14 (4ª rodada do delta de imagens: SÓ objetos e lugares concretos filmáveis, mix de fontes, 4/min, entidades de vídeo sem faixa viram imagem cheia curta). Parte do roteiro 12 e do que a banca 12 recusou. ANTES: ROTEIRO da banca 12 (liberado pelo Bruno após o funil de imagens da banca 11): parte do roteiro FINAL da banca 11 (roteiro-11/<slug>.json) e pede ao Sonnet só o DELTA (imagens 2 a 4, metáforas,
// trilha de 3 ícones, palavras de impacto da legenda). O código confere contra a fala e o roteiro (src/lib/video/broll/delta-imagens.ts), mescla e grava roteiro-12/<slug>.json + _gate.json. UMA chamada de texto por vídeo.
//   R22_DADOS=<repo principal> npx tsx --env-file=<repo principal>/.env.local --tsconfig tsconfig.json scripts/r22-roteiro-12.ts [--so slug,slug]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotar, DADOS, gastoTotal } from "./r22-banca-cortes";
import { duracaoFinalMs, MAX_GANCHO_MS, type EdicaoVideo, type Transcricao } from "../src/lib/video/contrato";
import { palavrasFinais } from "../src/lib/video/legenda";
import { impactosDaLegenda } from "../src/lib/video/legenda-entrada";
import { lerDelta, mesclarDelta, promptDoDelta, cotaDeImagens, type MomentoBase } from "../src/lib/video/broll/delta-imagens";
import { provedorConfigurado } from "../src/lib/llm";
import { medirCusto } from "../src/lib/llm/medidor";

const FREIO = Number(process.env.R22_FREIO ?? 15.9);
const ONDA1 = path.join(DADOS, "data/qualidade/r22/banca-cortes");
const BASE = path.join(DADOS, "data/qualidade/r22/banca-imagens-4");
const R11 = path.join(DADOS, "data/qualidade/r22/roteiro-11");
const R12 = path.join(DADOS, "data/qualidade/r22/roteiro-12");
const R13 = path.join(DADOS, "data/qualidade/r22/roteiro-13");
const R14 = path.join(DADOS, "data/qualidade/r22/roteiro-14");
const B13 = path.join(DADOS, "data/qualidade/r22/banca-imagens-13/V");
const B12 = path.join(DADOS, "data/qualidade/r22/banca-imagens-12/V");
const ACERVO = path.join(DADOS, "data/qualidade/r22/acervo");
const SLUGS = process.env.R22_SLUGS ? process.env.R22_SLUGS.split(",") : ["estetica-draerickamarinho-18112319633013873", "pets-dantedogworks-18117429812013598", "bruno-img2613", "bruno-img2614", "bruno-8b50"];
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");
const PARAR_EM = Number(process.env.R22_PARAR_EM ?? 14.2);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 1)); };

/** As instruções da 3ª rodada (banca 13): só objetos/lugares concretos, mix de fontes, na palavra, e a entidade vira imagem cheia curta quando o vídeo não tem faixa. */
function extra14(min: number, semFaixa: boolean): string {
  return `${extra13(min, semFaixa)}
4ª RODADA (banca 14, decisão do Bruno): a meta é cerca de 3 imagens por minuto, TODAS concretas e bonitas (objeto, lugar, mãos em ação, animal, obra). NADA de imagem de ambiente genérico que serviria a qualquer frase (reprovado na banca 7), nada de pessoa de frente, nada de print ou tela sem edição. Se o vídeo não tem substantivo concreto suficiente, entregue MENOS imagens e explique em sem_imagem_porque: o motor completa o resto com frases-chave em tela cheia, não com imagem fraca.`;
}
function extra13(min: number, semFaixa: boolean): string {
  return `3ª RODADA (banca 13, decisão do Bruno): faltou IMAGEM. Proponha pelo menos ${min} imagens neste vídeo (4 por minuto), cada uma NA palavra do substantivo.
SÓ SUBSTANTIVO CONCRETO E FILMÁVEL: objeto, lugar, ação com as mãos ou animal que se vê (cadeira, estante, livro na mão, cabelo sendo escovado, rua, quadra, estetoscópio, cachorro no abrigo, urna física). PROIBIDO abstrato (país, clima, tempo, candidato, partido, crise, confiança, liderança, resultado, protocolo, segurança, dúvida, saúde, venda): o juiz recusa porque a imagem não MOSTRA a coisa. Se a fala não tem substantivo concreto suficiente, procure o OBJETO ou o LUGAR que a pessoa cita ou mostra, mesmo secundário.
MIX de fontes: pixabay_clipe e pixabay_foto (banco), web_aberta (Wikimedia Commons: lugar, objeto ou obra, nunca pessoa; só licença aberta, com crédito), ia (literal, sem rosto; use quando banco e web não terão a coisa) e recorte_do_proprio_video (a pessoa segura ou mostra o objeto). Varie as fontes. Para cada imagem dê "consulta" e "consulta2" em inglês (2 a 4 palavras, só o objeto/lugar).${semFaixa ? `
ESTE VÍDEO não tem faixa para o elemento da entidade (o rosto ocupa o quadro): nos momentos de ENTIDADE que são LUGAR ou COISA concreta (ex.: um país, cães, uma casa), mostre IMAGEM CHEIA CURTA (0,7 a 1,2 s) da coisa na palavra da entidade. Nunca imagem de pessoa, de marca ou de logo.` : ""}`;
}

async function main() {
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave do modelo (ANTHROPIC_API_KEY).");
  const gate: { slug: string; regra: string }[] = [];
  const resumo: unknown[] = [];
  for (const slug of SLUGS.filter((s) => !so || so.includes(s))) {
    if (gastoTotal() > FREIO) throw new Error(`Freio de US$ ${FREIO} atingido antes de ${slug}.`);
    const r11 = ler<{ momentos: MomentoBase[]; gancho_texto: string; legenda: { plano?: unknown } } & Record<string, unknown>>(path.join(R11, `${slug}.json`));
    const t = ler<Transcricao>(path.join(ONDA1, slug, "transcricao.json"));
    const e = ler<EdicaoVideo>(path.join(BASE, slug, "edicao-C.json"));
    const palavras = palavrasFinais(e, t);
    const dur = duracaoFinalMs(e);
    // o que a banca 12 aceitou e recusou (o funil), para o modelo não repetir o erro
    const montArq = [B13, B12].map((b) => path.join(b, slug, "montagem.json")).find((f) => existsSync(f));
    const mont = montArq ? ler<{ resolvidas: { literal: string; via: string }[]; recusadasIa: { literal: string; motivo: string }[]; descartados: { motivo: string }[] }>(montArq) : { resolvidas: [], recusadasIa: [], descartados: [] };
    const antArq = [R13, R12].map((b) => path.join(b, `${slug}.json`)).find((f) => existsSync(f))!;
    const ant = ler<{ delta: { imagens: { palavra_indice: number; substantivo: string; fonte: string; consulta: string; consulta2?: string; cena: string; duracao_s: number; porque: string }[] } }>(antArq);
    const recusadas = new Map<string, string>(mont.recusadasIa.map((x) => [x.literal.toLowerCase(), x.motivo.slice(0, 120)]));
    for (const x of mont.resolvidas) if (["elemento", "rosto"].includes(x.via)) recusadas.set(x.literal.toLowerCase(), "nenhuma fonte achou imagem que MOSTRE o substantivo");
    const aceitas = ant.delta.imagens.filter((x) => !recusadas.has(x.substantivo.toLowerCase()));
    const cota = cotaDeImagens(dur, 3);
    const semFaixa = mont.descartados.filter((x) => /legenda_sem_lugar: entidade/.test(x.motivo)).length >= 2;
    const r2: Parameters<typeof promptDoDelta>[0]["rodada2"] = { aceitas, recusas: [...recusadas].map(([palavra, motivo]) => ({ palavra, palavra_indice: palavras.find((p) => p.texto.toLowerCase().replace(/[.,!?]/g, "") === palavra)?.indice ?? -1, motivo })), faltam: Math.max(1, cota.min - aceitas.length) };
    const pedido = promptDoDelta({ palavras, momentos: r11.momentos, fimGanchoMs: MAX_GANCHO_MS, duracaoFinalMs: dur, temAcervo: existsSync(path.join(ACERVO, slug)), rodada2: r2, extra: extra14(cota.min, semFaixa) });
    const m = await medirCusto(() => llm.gerar("Você é um editor de vídeo de Reels. Responde só com JSON, sem nada fora dele.", pedido));
    anotar(`lente:r22:roteiro13:delta:${slug}`, llm.nome, m.dolares);
    const { delta, recusas } = lerDelta(m.valor, palavras, r11.momentos, { fimGanchoMs: MAX_GANCHO_MS, duracaoFinalMs: dur, liberarEntidades: semFaixa });
    const mescla = mesclarDelta(r11.momentos, delta, palavras, dur);
    const impactos = impactosDaLegenda(palavras, delta.impactos.map((x) => ({ indice: x.palavra_indice, escala: x.escala })), { fimGanchoMs: MAX_GANCHO_MS, fecho: true });
    // gate: elementos nunca sobem; imagens dentro da cota ou justificadas; tudo o que o código achou de errado BLOQUEIA
    for (const v of mescla.violacoes) gate.push({ slug, regra: v });
    if (mescla.cota.imagens < cota.min - 1 && !delta.sem_imagem_porque) gate.push({ slug, regra: `${mescla.cota.imagens} imagens; a cota de 3/min pede ${cota.min} (sem justificativa do modelo)` });
    gravar(path.join(R14, `${slug}.json`), { ...r11, semFaixa, momentos: mescla.momentos, impactos, delta, recusasDoDelta: recusas, removidosPeloDelta: mescla.removidos, cota: mescla.cota, violacoesDoDelta: mescla.violacoes, dolares: m.dolares });
    resumo.push({ slug, imagens: mescla.cota.imagens, metaforas: mescla.cota.metaforas, trilhas: delta.trilhas.length, impactos: impactos.length, recusas: recusas.length, removidos: mescla.removidos.length, justificativa: delta.sem_imagem_porque ?? null, dolares: m.dolares });
    console.log(`${slug.slice(0, 28).padEnd(29)} imagens ${mescla.cota.imagens} (metáforas ${mescla.cota.metaforas}), trilhas ${delta.trilhas.length}, impactos ${impactos.length}, recusas ${recusas.length}, elementos trocados ${mescla.removidos.length}  US$ ${m.dolares.toFixed(4)}`);
  }
  gravar(path.join(R14, "_gate.json"), { liberado: gate.length === 0, bloqueios: gate });
  gravar(path.join(R14, "_resumo.json"), resumo);
  console.log(gate.length ? `GATE BLOQUEADO:\n${gate.map((g) => `  - ${g.slug}: ${g.regra}`).join("\n")}` : "gate liberado");
}
main().catch((er) => { console.error(er); process.exit(1); });
