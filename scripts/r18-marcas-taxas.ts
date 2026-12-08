// Rodada 18 (docs/rodada-18/pedido-marcas-voz-forja.md): a taxa humana e a taxa do motor de cada uma das quatro marcas de voz novas
// (src/lib/qualidade/marcas-voz-r18.ts). Método do r14-calibrar-marcas.ts: uma marca só vale se for RARA no texto humano e COMUM no
// motor. Sem IA e sem gasto: só lê arquivos.
//
// Critérios (fixados ANTES de medir, no commit que traz este script; a metade de TESTE do corpus humano é lida uma vez só, depois de
// fixadas as listas de palavras na metade de calibração):
//   rara nos humanos: taxa humana de calibração <= 0,05 por 100 palavras; <= 2% das peças humanas de calibração com a marca; e <= 2% das
//                     peças humanas de teste;
//   comum no motor:   taxa do motor >= 0,10 por 100 palavras; >= 8% das peças do motor com a marca; e taxa do motor >= 5 vezes a humana.
// A marca que passa em tudo entra como marca de voz (cortada pela taxa humana como as outras). O defeito de uma forma (a defesa de
// objeção tem seis) vale por forma, com os mesmos critérios.
//
//   npx tsx --tsconfig tsconfig.json scripts/r18-marcas-taxas.ts --calibracao   só a metade de calibração do corpus humano e o motor
//   npx tsx --tsconfig tsconfig.json scripts/r18-marcas-taxas.ts --teste        a metade de teste, e o veredito (leia uma vez)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defesasDeObjecaoDe, doisPontosDeRevelacaoDe, gerundiosDeEnfeiteDe, papelTrocadoDe } from "../src/lib/qualidade/marcas-voz-r18";

const RAIZ = process.cwd();
const PRINCIPAL = path.resolve(RAIZ, "..", "social.Ai-1");
export const CRITERIOS = {
  humano: { taxa_max_por_100: 0.05, pecas_max_pct_calibracao: 2, pecas_max_pct_teste: 2 },
  motor: { taxa_min_por_100: 0.1, pecas_min_pct: 8, fator_min_sobre_humano: 5 },
} as const;
const args = process.argv.slice(2);
const tem = (f: string) => args.includes(f);

interface Peca {
  id: string;
  fonte: string;
  textos: { onde: string; texto: string }[];
}
const palavras = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const palavrasDaPeca = (p: Peca) => p.textos.reduce((s, t) => s + palavras(t.texto), 0);
export const metade = (id: string) => (createHash("sha1").update(id).digest()[0] % 2 === 0 ? "calibracao" : "teste");

// ---------- Os corpora ----------

type PostLido = { id: string; gancho: string; slides: { titulo?: string; texto?: string }[]; legendas?: Record<string, string>; rede_principal?: string };
type RoteiroLido = { id: string; gancho: string; cenas: { fala: string }[]; legenda: string; chamada_final: string };
const pecaDoPost = (p: PostLido, fonte: string): Peca => ({
  id: p.id,
  fonte,
  textos: [
    { onde: "no gancho", texto: p.gancho },
    ...p.slides.flatMap((s, i) => [{ onde: `no slide ${i + 1}`, texto: s.titulo ?? "" }, { onde: `no slide ${i + 1}`, texto: s.texto ?? "" }]),
    { onde: "na legenda", texto: p.legendas?.[p.rede_principal ?? "instagram"] ?? Object.values(p.legendas ?? {}).find(Boolean) ?? "" },
  ].filter((t) => t.texto.trim()),
});
const pecaDoRoteiro = (r: RoteiroLido, fonte: string): Peca => ({
  id: r.id,
  fonte,
  textos: [{ onde: "no gancho", texto: r.gancho }, ...r.cenas.map((c, i) => ({ onde: `na cena ${i + 1}`, texto: c.fala })), { onde: "na legenda", texto: r.legenda }, { onde: "na chamada final", texto: r.chamada_final }].filter((t) => t.texto?.trim()),
});

/** O texto humano: as legendas dos virais do radar em português e as peças que o Bruno avaliou com nota 7 ou mais (o corpus do r14). */
function humano(): Peca[] {
  const corpus = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/r14/corpus-humano.json"), "utf8")) as { legendas: { id: string; legenda: string }[] };
  const radar = corpus.legendas.map((x): Peca => ({ id: x.id, fonte: "radar", textos: [{ onde: "na legenda", texto: x.legenda }] }));
  type Item = { post?: PostLido & { slides: { titulo: string; texto: string }[]; legenda: string }; roteiro?: RoteiroLido };
  const notas = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/notas-bruno-r8b.json"), "utf8")) as { nota: number; item_id: string; item: Item }[];
  const vistos = new Set<string>();
  const bruno = notas
    .filter((n) => n.nota >= 7 && !vistos.has(n.item_id) && vistos.add(n.item_id))
    .map((n): Peca => ({ ...(n.item.roteiro ? pecaDoRoteiro(n.item.roteiro, "bruno") : pecaDoPost({ ...n.item.post!, id: n.item_id, legendas: { instagram: n.item.post!.legenda } }, "bruno")), id: n.item_id }));
  return [...radar, ...bruno];
}

/** O texto do motor de hoje: as pautas das amostras da R15C, da R16 e da R18 (sem a vaga da NOZ, conta real), posts e roteiros. */
function motor(): Peca[] {
  const pastas: [string, string[]][] = [
    ["r15c", [path.join(RAIZ, "data/qualidade/r15c/amostra/pautas")]],
    ["r16", [path.join(RAIZ, "data/qualidade/r16/amostra/pautas")]],
    ["r18", [path.join(RAIZ, "data/qualidade/r18/amostra/pautas"), path.join(PRINCIPAL, "data/qualidade/r18/amostra/pautas"), path.join(RAIZ, "..", "r18-motor-seguro", "data/qualidade/r18/amostra/pautas")]],
  ];
  const out: Peca[] = [];
  const vistos = new Set<string>();
  for (const [fonte, dirs] of pastas) {
    const dir = dirs.find((d) => existsSync(d));
    if (!dir) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json") && x !== "noz.json")) {
      const p = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { nicho: string; analise: { posts: PostLido[]; roteiros?: RoteiroLido[] } };
      for (const post of p.analise.posts) {
        const peca = pecaDoPost(post, fonte);
        const k = peca.textos.map((t) => t.texto).join("|");
        if (!vistos.has(k)) {
          vistos.add(k);
          out.push({ ...peca, id: `${fonte}-${p.nicho}-${post.id}` });
        }
      }
      for (const r of p.analise.roteiros ?? []) {
        const peca = pecaDoRoteiro(r, fonte);
        const k = peca.textos.map((t) => t.texto).join("|");
        if (!vistos.has(k)) {
          vistos.add(k);
          out.push({ ...peca, id: `${fonte}-${p.nicho}-${r.id}` });
        }
      }
    }
  }
  return out;
}

/** O texto dos motores antigos (R10 a R16), só para ver se os detectores enxergam as marcas quando elas existem; não entra no veredito. */
function motorAntigo(): Peca[] {
  const pastas = ["r10/amostra-v3", "r13/amostra", "r14/amostra-v1", "r15/amostra-arte-final", "r15/amostra-v1"];
  const out: Peca[] = [];
  const vistos = new Set<string>();
  for (const pasta of pastas) {
    const dir = path.join(RAIZ, "data/qualidade", pasta, "pautas");
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      const p = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { analise?: { posts?: PostLido[] } };
      for (const post of p.analise?.posts ?? []) {
        const peca = pecaDoPost(post, pasta);
        const k = peca.textos.map((t) => t.texto).join("|");
        if (vistos.has(k)) continue;
        vistos.add(k);
        out.push({ ...peca, id: `${pasta}-${f}-${post.id}` });
      }
    }
  }
  return out;
}

// ---------- As taxas ----------

/** As chaves de cada marca (e de cada forma da defesa), com o trecho de cada ocorrência da peça. */
function ocorrencias(p: Peca): Map<string, Set<string>> {
  const por = new Map<string, Set<string>>();
  const soma = (k: string, trecho: string) => por.set(k, (por.get(k) ?? new Set()).add(trecho.toLowerCase().replace(/\s+/g, " ")));
  const papel = papelTrocadoDe(p.textos);
  if (papel) soma("papel-trocado", papel.trecho);
  for (const t of p.textos) {
    for (const x of gerundiosDeEnfeiteDe(t.texto)) soma("gerundio-de-enfeite", x);
    for (const x of doisPontosDeRevelacaoDe(t.texto)) soma("dois-pontos-de-revelacao", x);
    for (const x of defesasDeObjecaoDe(t.texto)) {
      soma("defesa-de-objecao", x.trecho);
      soma(`defesa-de-objecao:${x.forma}`, x.trecho);
    }
  }
  return por;
}

interface Taxa {
  pecas: number;
  palavras: number;
  ocorrencias: number;
  pecas_com: number;
  por_100: number;
  pct_pecas: number;
}
function taxas(pecas: Peca[], chaves: string[]): Record<string, Taxa> {
  const palavrasTotais = pecas.reduce((s, p) => s + palavrasDaPeca(p), 0);
  const out: Record<string, Taxa> = Object.fromEntries(chaves.map((k) => [k, { pecas: pecas.length, palavras: palavrasTotais, ocorrencias: 0, pecas_com: 0, por_100: 0, pct_pecas: 0 }]));
  for (const p of pecas) {
    for (const [k, xs] of ocorrencias(p)) {
      if (!out[k]) continue;
      out[k].ocorrencias += xs.size;
      out[k].pecas_com++;
    }
  }
  for (const k of chaves) {
    out[k].por_100 = Math.round((out[k].ocorrencias / Math.max(1, palavrasTotais)) * 100 * 10000) / 10000;
    out[k].pct_pecas = Math.round((out[k].pecas_com / Math.max(1, pecas.length)) * 1000) / 10;
  }
  return out;
}

export const CHAVES = [
  "papel-trocado", "gerundio-de-enfeite", "dois-pontos-de-revelacao", "defesa-de-objecao",
  ...["nao-estou-dizendo", "nao-quer-dizer", "nao-entenda-mal", "sei-que-pensa", "voce-pode-pensar", "antes-que-perguntem"].map((f) => `defesa-de-objecao:${f}`),
];

/** O veredito de uma chave pelos critérios fixados. `teste` ausente: só a metade de calibração (veredito provisório). */
export function veredito(h: Taxa, m: Taxa, teste?: Taxa): { passa: boolean; motivos: string[] } {
  const motivos: string[] = [];
  if (h.por_100 > CRITERIOS.humano.taxa_max_por_100) motivos.push(`taxa humana ${h.por_100} acima de ${CRITERIOS.humano.taxa_max_por_100}`);
  if (h.pct_pecas > CRITERIOS.humano.pecas_max_pct_calibracao) motivos.push(`${h.pct_pecas}% das peças humanas (calibração) têm a marca, acima de ${CRITERIOS.humano.pecas_max_pct_calibracao}%`);
  if (teste && teste.pct_pecas > CRITERIOS.humano.pecas_max_pct_teste) motivos.push(`${teste.pct_pecas}% das peças humanas de teste têm a marca, acima de ${CRITERIOS.humano.pecas_max_pct_teste}%`);
  if (m.por_100 < CRITERIOS.motor.taxa_min_por_100) motivos.push(`taxa do motor ${m.por_100} abaixo de ${CRITERIOS.motor.taxa_min_por_100}`);
  if (m.pct_pecas < CRITERIOS.motor.pecas_min_pct) motivos.push(`só ${m.pct_pecas}% das peças do motor têm a marca, abaixo de ${CRITERIOS.motor.pecas_min_pct}%`);
  if (m.por_100 < CRITERIOS.motor.fator_min_sobre_humano * h.por_100) motivos.push(`o motor (${m.por_100}) não passa de ${CRITERIOS.motor.fator_min_sobre_humano}x a taxa humana (${h.por_100})`);
  return { passa: motivos.length === 0, motivos };
}

function main() {
  const todasHumanas = humano();
  const calibracao = todasHumanas.filter((p) => metade(p.id) === "calibracao");
  const teste = todasHumanas.filter((p) => metade(p.id) === "teste");
  const doMotor = motor();
  const porFonte = (f: string) => doMotor.filter((p) => p.fonte === f);
  const h = taxas(calibracao, CHAVES);
  const m = taxas(doMotor, CHAVES);
  console.log(`corpus humano de calibração: ${calibracao.length} peças, ${calibracao.reduce((s, p) => s + palavrasDaPeca(p), 0)} palavras; motor: ${doMotor.length} peças (r15c ${porFonte("r15c").length}, r16 ${porFonte("r16").length}, r18 ${porFonte("r18").length}), ${doMotor.reduce((s, p) => s + palavrasDaPeca(p), 0)} palavras`);
  const lerTeste = tem("--teste");
  const t = lerTeste ? taxas(teste, CHAVES) : undefined;
  if (lerTeste) console.log(`corpus humano de teste: ${teste.length} peças, ${teste.reduce((s, p) => s + palavrasDaPeca(p), 0)} palavras`);
  const linhas = CHAVES.map((k) => ({ marca: k, humano_calibracao: h[k], humano_teste: t?.[k] ?? null, motor: m[k], motor_por_fonte: Object.fromEntries(["r15c", "r16", "r18"].map((f) => [f, taxas(porFonte(f), [k])[k]])), ...veredito(h[k], m[k], t?.[k]) }));
  for (const l of linhas) console.log(`${l.marca.padEnd(44)} humano ${String(l.humano_calibracao.por_100).padStart(6)}/100p (${String(l.humano_calibracao.pct_pecas).padStart(4)}% das peças)${t ? ` teste ${String(l.humano_teste!.por_100).padStart(6)} (${l.humano_teste!.pct_pecas}%)` : ""} | motor ${String(l.motor.por_100).padStart(6)}/100p (${String(l.motor.pct_pecas).padStart(4)}% das peças) | ${l.passa ? "PASSA" : `não passa: ${l.motivos.join("; ")}`}`);
  const antigos = tem("--antigos") ? motorAntigo() : [];
  const a = antigos.length ? taxas(antigos, CHAVES) : undefined;
  if (a) {
    console.log(`\nmotores antigos (R10 a R15, ${antigos.length} posts, ${antigos.reduce((s, p) => s + palavrasDaPeca(p), 0)} palavras), só diagnóstico:`);
    for (const k of CHAVES.slice(0, 4)) console.log(`  ${k.padEnd(28)} ${a[k].ocorrencias} ocorrências em ${a[k].pecas_com} posts (${a[k].por_100}/100p)`);
  }
  if (lerTeste) {
    const pasta = path.join(RAIZ, "data/qualidade/r18/marcas-voz");
    mkdirSync(pasta, { recursive: true });
    writeFileSync(path.join(pasta, "taxas.json"), `${JSON.stringify({ gerado_em: new Date().toISOString(), criterios: CRITERIOS, pecas: { humano_calibracao: calibracao.length, humano_teste: teste.length, motor: doMotor.length, motor_antigo: antigos.length }, motor_antigo: a ? Object.fromEntries(CHAVES.slice(0, 4).map((k) => [k, a[k]])) : null, linhas }, null, 1)}\n`);
    console.log("gravado data/qualidade/r18/marcas-voz/taxas.json");
  }
}

if (/r18-marcas-taxas\.ts$/.test(process.argv[1] ?? "")) main();
