// Rodada 15C, Fase 3 (Ocre): o avaliar.html novo. Os cartões que o Bruno não avaliou (sem frase nem balde em
// avaliacoes-bruno.json; as 5 repetições 101 a 105 ficam) dão lugar a posts de marcas e criadores de nicho do acervo do
// radar que passam em R1 a R6 (src/lib/radar/referencia.ts), variando nicho e formato, com mídia local (.radar-midia).
// Os ids e os números dos outros cartões ficam iguais: as respostas dele estão no navegador, na chave regua-bruno-v1.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-avaliar-novo.ts            (escolhe e grava)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-avaliar-novo.ts --seco     (só mostra)
//
// O modelo confirma cada candidato (as perguntas de R1 a R4, com as imagens); a resposta fica em cache. Teto: US$ 0,50.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { decidirReferencia, lerRespostaReferencia, sinaisDeReferencia, type RespostaReferencia } from "@/lib/radar/referencia";
import { idiomaDoTexto } from "@/lib/radar/coleta";
import { anotarGasto, gastoDaTarefa, perguntarReferencia } from "./r15c-referencia-modelo";

const RAIZ = process.cwd();
const REF = "data/referencias-bruno";
const PASTA = path.join(RAIZ, "data/qualidade/r15c/avaliar");
const CACHE = path.join(PASTA, "respostas.json");
const CACHE_FASE2 = path.join(RAIZ, "data/qualidade/r15c/radar-referencia/respostas.json");
const TAREFA = "avaliar-novo-ocre";
const TETO_USD = 0.5;
/** Contas de nicho: criador especialista, marca, serviço local e plataforma (fora: pessoal, notícia, vagas). */
const CONTAS_DE_NICHO = new Set(["criador_especialista", "marca_produto", "servico_local", "plataforma_saas"]);
/** A mistura de formatos dos cartões novos (os 85 avaliados não têm Reels). */
const COTA: Record<string, number> = { carrossel: 8, imagem: 4, reels: 3 };
const MULTIPLO_MINIMO = 3;
/**
 * Tirados à mão depois da leitura, com o motivo (vão para o relatório): o critério R1 a R6 não cobre tema fora do nicho.
 */
const FORA_A_MAO: Record<string, string> = {
  adjunior_real: "polêmica sobre racismo, fora do nicho marcado (saas-b2b): não ensina nada que uma marca do nicho siga",
};

interface Item { id: string; origem: string; n: number; nicho: string; formato: string; repeticao?: boolean; [k: string]: unknown }
interface Avaliacao { id: string; n: number; repeticao?: boolean; balde: string | null; frase: string | null }
interface Texto { id: string; nicho: string; usuario: string; formato: string; permalink: string | null; multiplo: number | null; viral: boolean; legenda: string; laminas: string[] }
interface Ficha { id: string; tipo_de_conta: string }
interface Dna { dna?: { laminas?: { imagem?: { quem?: string } }[]; exige?: string[] } | null }
interface Midia { id: string; arquivos: string[] }

const ler = <T>(p: string): T => JSON.parse(readFileSync(path.join(RAIZ, p), "utf8")) as T;
const imagem = (a: string) => /\.(jpe?g|png|webp)$/i.test(a);

async function main() {
  const seco = process.argv.includes("--seco");
  const itens = ler<Item[]>(`${REF}/dados/itens-avaliacao.json`);
  const avaliacoes = ler<{ avaliacoes: Avaliacao[] }>(`${REF}/avaliacoes-bruno.json`).avaliacoes;
  const semResposta = new Set(avaliacoes.filter((a) => !a.repeticao && !a.balde && !(a.frase ?? "").trim()).map((a) => a.id));
  const trocar = itens.filter((it) => !it.repeticao && semResposta.has(it.id)).map((it) => it.n);
  const ficam = itens.filter((it) => !trocar.includes(it.n));
  console.log(`Trocar ${trocar.length} cartões: ${trocar.join(", ")}. Ficam ${ficam.length} (as repetições ${itens.filter((i) => i.repeticao).map((i) => i.n).join(", ")} entre eles).`);

  const textos = ler<{ textos: Texto[] }>("data/acervo/corpus.json").textos;
  const fichas = new Map(ler<{ fichas: Ficha[] }>("data/acervo/fichas.json").fichas.map((f) => [f.id, f]));
  const dnas = ler<Record<string, Dna>>("data/radar/dna/indice.json");
  const midias = new Map(ler<Midia[]>(".radar-midia/indice.json").map((m) => [m.id, m]));
  const jaNoArquivo = new Set(itens.map((it) => it.id.replace(/^ig-/, "")));
  const nichosVistos = new Map<string, number>();
  for (const it of ficam) nichosVistos.set(it.nicho, (nichosVistos.get(it.nicho) ?? 0) + 1);

  // Os candidatos que passam no código: conta de nicho, viral, português, mídia local e R1 a R6.
  const candidatos = textos.filter((t) => {
    const f = fichas.get(t.id);
    const arquivos = (midias.get(t.id)?.arquivos ?? []).filter(imagem);
    if (t.usuario in FORA_A_MAO) return false;
    if (jaNoArquivo.has(t.id) || !f || !CONTAS_DE_NICHO.has(f.tipo_de_conta) || !t.viral || (t.multiplo ?? 0) < MULTIPLO_MINIMO) return false;
    if (!arquivos.length || !t.permalink || !(t.formato in COTA)) return false;
    if (idiomaDoTexto(`${t.legenda}\n${t.laminas.join("\n")}`) !== "pt") return false;
    const d = decidirReferencia(sinaisDeReferencia(entrada(t, f, dnas[t.id])));
    return d.serve.texto && d.serve.design && !d.motivos.some((m) => m.codigo === "R6");
  });
  // A ordem: o nicho menos visto entre os que ficam, depois o maior múltiplo.
  candidatos.sort((a, b) => (nichosVistos.get(a.nicho) ?? 0) - (nichosVistos.get(b.nicho) ?? 0) || (b.multiplo ?? 0) - (a.multiplo ?? 0));
  console.log(`${candidatos.length} candidatos passam no código.`);

  mkdirSync(PASTA, { recursive: true });
  const cache: Record<string, unknown> = { ...(existsSync(CACHE_FASE2) ? JSON.parse(readFileSync(CACHE_FASE2, "utf8")) : {}), ...(existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {}) };
  const escolhidos: { t: Texto; m: RespostaReferencia; motivos: string[] }[] = [];
  const recusados: { t: Texto; porque: string }[] = [];
  // Conta que já tem cartão no arquivo não volta (mais variedade de jeito de escrever e de desenhar).
  const contas = new Set<string>(ficam.map((it) => String(it.usuario ?? "")).filter(Boolean));
  const porFormato: Record<string, number> = {};
  const nichos = new Map<string, number>();
  const vistos = new Set<string>();
  // Etapas: um por nicho na cota de formatos; depois até dois por nicho; por fim, o Reels que faltar vira imagem ou
  // carrossel (o modelo recusa a maioria dos Reels: o design de vídeo não serve de modelo de lâmina).
  const etapas = [
    { porNicho: 1, cota: COTA },
    { porNicho: 2, cota: COTA },
    { porNicho: 2, cota: { carrossel: COTA.carrossel + COTA.reels, imagem: COTA.imagem + COTA.reels, reels: COTA.reels } as Record<string, number> },
  ];
  for (const etapa of etapas)
  for (const t of candidatos) {
    if (escolhidos.length >= trocar.length) break;
    if (vistos.has(t.id) && recusados.some((r) => r.t.id === t.id)) continue;
    if (escolhidos.some((e) => e.t.id === t.id) || contas.has(t.usuario) || (nichos.get(t.nicho) ?? 0) >= etapa.porNicho || (porFormato[t.formato] ?? 0) >= etapa.cota[t.formato]) continue;
    vistos.add(t.id);
    if (!(t.id in cache)) {
      if (gastoDaTarefa(TAREFA) >= TETO_USD) {
        console.log(`Teto de US$ ${TETO_USD} atingido: paro aqui.`);
        break;
      }
      const r = await perguntarReferencia({ nicho: t.nicho, usuario: t.usuario, formato: t.formato, legenda: t.legenda, laminas: t.laminas }, midias.get(t.id)!.arquivos.filter(imagem));
      anotarGasto(TAREFA, t.id, r.dolares);
      cache[t.id] = r.bruto;
      writeFileSync(CACHE, JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([k]) => candidatos.some((c) => c.id === k))), null, 1));
    }
    const m = lerRespostaReferencia(cache[t.id]);
    const f = fichas.get(t.id)!;
    const d = decidirReferencia(sinaisDeReferencia(entrada(t, f, dnas[t.id])), m);
    // Para o Bruno avaliar, nada que o modelo ache que vive da pessoa, temporário, dos criadores ou com cara de IA.
    const contra = !m ? "sem resposta do modelo" : m.cara_de_ia === "sim" ? "cara de IA (R4)" : !d.serve.texto ? d.motivos.map((x) => x.codigo).join(", ") : !d.serve.design ? "design não serve (R5)" : null;
    if (contra || !m) {
      recusados.push({ t, porque: contra ?? "sem resposta" });
      continue;
    }
    escolhidos.push({ t, m, motivos: [`nicho pouco visto (${nichosVistos.get(t.nicho) ?? 0} entre os que ficam)`, `${t.multiplo?.toFixed(1).replace(".", ",")}x o normal da conta`, `conta ${fichas.get(t.id)!.tipo_de_conta.replace(/_/g, " ")}`] });
    contas.add(t.usuario);
    nichos.set(t.nicho, (nichos.get(t.nicho) ?? 0) + 1);
    porFormato[t.formato] = (porFormato[t.formato] ?? 0) + 1;
  }
  console.log(`Gasto desta tarefa: US$ ${gastoDaTarefa(TAREFA).toFixed(4)}. Escolhidos ${escolhidos.length}; recusados pelo modelo ${recusados.length}.`);
  for (const r of recusados) console.log(`  fora: @${r.t.usuario} (${r.t.nicho}, ${r.t.formato}): ${r.porque}`);
  if (escolhidos.length < trocar.length) throw new Error(`Só ${escolhidos.length} de ${trocar.length}: não gravo.`);

  // Os novos entram nos números dos que saíram, na ordem; o resto do arquivo fica igual.
  const novos = new Map(trocar.map((n, k) => [n, escolhidos[k]] as const));
  const saida = itens.map((it) => {
    const e = novos.get(it.n);
    if (!e) return it;
    const codigo = e.t.permalink!.match(/\/(p|reel)\/([^/?#]+)/)?.[2];
    return {
      id: `ig-${e.t.id}`,
      origem: "instagram",
      usuario: e.t.usuario,
      nicho: e.t.nicho,
      formato: e.t.formato,
      permalink: e.t.permalink,
      embed: codigo ? `https://www.instagram.com/p/${codigo}/embed/captioned/` : null,
      viral: true,
      multiplo: e.t.multiplo,
      n: it.n,
    };
  });
  for (const [n, e] of novos) console.log(`  ${n}: @${e.t.usuario} | ${e.t.nicho} | ${e.t.formato} | ${e.motivos.join("; ")} | ${e.t.laminas[0]?.replace(/\s+/g, " ").slice(0, 70) || e.t.legenda.replace(/\s+/g, " ").slice(0, 70)}`);
  if (seco) return;

  writeFileSync(path.join(RAIZ, REF, "dados/itens-avaliacao.json"), JSON.stringify(saida, null, 1));
  const modelo = readFileSync(path.join(RAIZ, REF, "dados/avaliar-modelo.html"), "utf8");
  if (!modelo.includes("/*DADOS*/[]") || !modelo.includes('"regua-bruno-v1"')) throw new Error("O modelo do avaliar.html mudou: confira a chave e o marcador de dados.");
  writeFileSync(path.join(RAIZ, REF, "avaliar.html"), modelo.replace("/*DADOS*/[]", JSON.stringify(saida)));
  writeFileSync(
    path.join(PASTA, "escolhidos.json"),
    JSON.stringify([...novos].map(([n, e]) => ({ n, id: `ig-${e.t.id}`, usuario: e.t.usuario, nicho: e.t.nicho, formato: e.t.formato, multiplo: e.t.multiplo, motivos: e.motivos, modelo: e.m })), null, 1),
  );
  console.log("Gravados: avaliar.html, dados/itens-avaliacao.json e data/qualidade/r15c/avaliar/escolhidos.json.");
}

function entrada(t: Texto, f: Ficha, d: Dna | undefined) {
  return {
    formato: t.formato,
    multiplo: t.multiplo,
    legenda: t.legenda,
    textosDaArte: t.laminas,
    tipoDeConta: f.tipo_de_conta,
    quemNaImagem: (d?.dna?.laminas ?? []).map((l) => l.imagem?.quem),
    exige: d?.dna?.exige ?? [],
  };
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
