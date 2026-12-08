// Rodada 22, ROTEIRO da banca 12 (liberado pelo Bruno após o funil de imagens da banca 11): parte do roteiro FINAL da banca 11 (roteiro-11/<slug>.json) e pede ao Sonnet só o DELTA (imagens 2 a 4, metáforas,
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
const ACERVO = path.join(DADOS, "data/qualidade/r22/acervo");
const SLUGS = process.env.R22_SLUGS ? process.env.R22_SLUGS.split(",") : ["estetica-draerickamarinho-18112319633013873", "pets-dantedogworks-18117429812013598", "bruno-img2613", "bruno-img2614", "bruno-8b50"];
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const so = arg("--so")?.split(",");
/** 2ª rodada: parte do roteiro-12 já gravado e passa ao modelo o que o código aceitou e recusou (e as janelas protegidas). */
const rodada2 = process.argv.includes("--rodada2");
const PARAR_EM = Number(process.env.R22_PARAR_EM ?? 14.2);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, JSON.stringify(v, null, 1)); };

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
    let r2: Parameters<typeof promptDoDelta>[0]["rodada2"];
    if (rodada2) {
      if (gastoTotal() > PARAR_EM) throw new Error(`Ledger em US$ ${gastoTotal().toFixed(2)} passou de ${PARAR_EM}: AVISAR O MAESTRO.`);
      const ant = ler<{ delta: { imagens: { palavra_indice: number; substantivo: string; fonte: string; consulta: string; consulta2?: string; cena: string; duracao_s: number; porque: string }[] }; recusasDoDelta: { palavra_indice?: number; motivo: string }[] }>(path.join(R12, `${slug}.json`));
      gravar(path.join(R12, `${slug}.rodada1.json`), ant);
      const cota = cotaDeImagens(dur);
      r2 = { aceitas: ant.delta.imagens, recusas: ant.recusasDoDelta.filter((x) => x.palavra_indice !== undefined).map((x) => ({ palavra_indice: x.palavra_indice as number, palavra: palavras.find((p) => p.indice === x.palavra_indice)?.texto ?? "", motivo: x.motivo })), faltam: Math.max(1, cota.min - ant.delta.imagens.length) };
    }
    const pedido = promptDoDelta({ palavras, momentos: r11.momentos, fimGanchoMs: MAX_GANCHO_MS, duracaoFinalMs: dur, temAcervo: existsSync(path.join(ACERVO, slug)), ...(r2 ? { rodada2: r2 } : {}) });
    const m = await medirCusto(() => llm.gerar("Você é um editor de vídeo de Reels. Responde só com JSON, sem nada fora dele.", pedido));
    anotar(`lente:r22:roteiro12:${rodada2 ? "rodada2:" : ""}delta:${slug}`, llm.nome, m.dolares);
    const { delta, recusas } = lerDelta(m.valor, palavras, r11.momentos, { fimGanchoMs: MAX_GANCHO_MS, duracaoFinalMs: dur });
    const mescla = mesclarDelta(r11.momentos, delta, palavras, dur);
    const impactos = impactosDaLegenda(palavras, delta.impactos.map((x) => ({ indice: x.palavra_indice, escala: x.escala })), { fimGanchoMs: MAX_GANCHO_MS, fecho: true });
    // gate: elementos nunca sobem; imagens dentro da cota ou justificadas; tudo o que o código achou de errado BLOQUEIA
    for (const v of mescla.violacoes) gate.push({ slug, regra: v });
    if (!mescla.cota.ok && !delta.sem_imagem_porque) gate.push({ slug, regra: `cota de imagens fora de ${cotaDeImagens(dur).min}–${cotaDeImagens(dur).max} (${mescla.cota.imagens}) sem justificativa do modelo` });
    gravar(path.join(R12, `${slug}.json`), { ...r11, momentos: mescla.momentos, impactos, delta, recusasDoDelta: recusas, removidosPeloDelta: mescla.removidos, cota: mescla.cota, violacoesDoDelta: mescla.violacoes, dolares: m.dolares });
    resumo.push({ slug, imagens: mescla.cota.imagens, metaforas: mescla.cota.metaforas, trilhas: delta.trilhas.length, impactos: impactos.length, recusas: recusas.length, removidos: mescla.removidos.length, justificativa: delta.sem_imagem_porque ?? null, dolares: m.dolares });
    console.log(`${slug.slice(0, 28).padEnd(29)} imagens ${mescla.cota.imagens} (metáforas ${mescla.cota.metaforas}), trilhas ${delta.trilhas.length}, impactos ${impactos.length}, recusas ${recusas.length}, elementos trocados ${mescla.removidos.length}  US$ ${m.dolares.toFixed(4)}`);
  }
  gravar(path.join(R12, "_gate.json"), { liberado: gate.length === 0, bloqueios: gate });
  gravar(path.join(R12, "_resumo.json"), resumo);
  console.log(gate.length ? `GATE BLOQUEADO:\n${gate.map((g) => `  - ${g.slug}: ${g.regra}`).join("\n")}` : "gate liberado");
}
main().catch((er) => { console.error(er); process.exit(1); });
