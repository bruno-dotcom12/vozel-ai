// Rodada 19, Onda 5, J1: monta data/referencias-bruno/gabarito-fresco-r19.json, o conjunto FRESCO do gabarito (as 16 notas do Bruno da R18 e da
// R19, do motor de hoje) e teste de aceite de mudança no avaliador (src/lib/qualidade/avaliador/gabarito-fresco.ts). Sem IA, sem custo: junta as
// notas (avaliacoes-amostra-r18/r19.json), o rótulo de erro da Prisma (erros-das-notas.json), a nota que o avaliador deu a cada post na geração
// e o texto do post como o Bruno o leu. A NOZ (conta real) entra sem o texto do post.
//   npx tsx scripts/r19-gabarito-fresco.ts            mostra o que gravaria
//   npx tsx scripts/r19-gabarito-fresco.ts --gravar   grava o arquivo
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { textoDoPostParaGabarito, type NotaFresca } from "@/lib/qualidade/avaliador/gabarito-fresco";

const RAIZ = process.cwd();
const SAIDA = path.join(RAIZ, "data/referencias-bruno/gabarito-fresco-r19.json");
const R18 = process.env.R18_AMOSTRA ?? path.join(os.homedir(), "Hackton-Ai/r18-dados/r18-motor-seguro/amostra");
const R19 = process.env.R19_PROVA_LOTE ?? path.join(os.homedir(), "Hackton-Ai/r19-motor/data/qualidade/r19/prova-lote");
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const hash10 = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);

interface NotaDoBruno { id: string; post_id: string; nicho: string; formato: string; balde: "postaria" | "editaria" | "jogaria"; frase: string; laminas: { n: number; frase: string }[] }
type Bruto = Record<string, unknown>;

/** O post cru de uma nota: o id da pauta, ou o "<prefixo>-<sha1 de nicho|id>" que a página da amostra monta. */
function postBruto(pautas: string, nicho: string, postId: string): Bruto | null {
  const f = path.join(pautas, `${nicho}.json`);
  if (!existsSync(f)) return null;
  const a = (ler<{ analise?: { posts?: Bruto[]; roteiros?: Bruto[] } }>(f).analise ?? {});
  return [...(a.posts ?? []), ...(a.roteiros ?? [])].find((p) => String(p.id) === postId || postId.endsWith(`-${hash10(`${nicho}|${String(p.id)}`)}`)) ?? null;
}

const palavras = (t: string) => (t.match(/[\p{L}\p{N}$%]+/gu) ?? []).length;

function textoDoPost(p: Bruto): { tipo: string; texto: string; palavras: number } {
  const roteiro = Array.isArray(p.cenas);
  const laminas = roteiro
    ? (p.cenas as Bruto[]).map((c) => ({ titulo: String(c.tela ?? c.texto_tela ?? ""), texto: String(c.fala ?? "") }))
    : (p.slides as Bruto[]).map((s) => ({ titulo: String(s.titulo ?? ""), texto: String(s.texto ?? "") }));
  const legenda = String((p.legendas as Bruto | undefined)?.instagram ?? p.legenda ?? "");
  const tipo = roteiro ? "roteiro" : String(p.formato ?? "carrossel");
  const texto = textoDoPostParaGabarito({ formato: roteiro ? "roteiro" : "carrossel", laminas, legenda });
  return { tipo, texto, palavras: palavras(texto) };
}

function montar(): NotaFresca[] {
  const rotulos = ler<{ notas: { rodada: "R18" | "R19"; conta: string; primeiro: string | null; categorias: string[]; etapa: string | null; evidencia: string }[] }>(path.join(RAIZ, "data/qualidade/r19/analise-notas/erros-das-notas.json")).notas;
  const saida: NotaFresca[] = [];
  for (const rodada of ["R18", "R19"] as const) {
    const notas = ler<{ notas: NotaDoBruno[] }>(path.join(RAIZ, `data/referencias-bruno/avaliacoes-amostra-${rodada.toLowerCase()}.json`)).notas;
    // R19: o B1 da prova (um arquivo por conta, o post em analise.posts[0]); R18: as pautas da amostra.
    const pautas = rodada === "R18" ? path.join(R18, "pautas") : null;
    for (const n of notas) {
      const rotulo = rotulos.find((r) => r.rodada === rodada && r.conta === n.nicho);
      if (!rotulo) throw new Error(`Sem rótulo de erro para ${rodada} ${n.nicho}.`);
      const cru = pautas ? postBruto(pautas, n.nicho, n.post_id) : (ler<{ analise: { posts: Bruto[] } }>(path.join(R19, "B1", `${n.nicho}.json`)).analise.posts[0] ?? null);
      if (!cru) throw new Error(`Não achei o post de ${rodada} ${n.nicho}.`);
      const av = cru.avaliacao as { nota: number; criterios: Record<string, number>; portao?: { regra: string }[] } | undefined;
      saida.push({
        id: n.id,
        post_id: n.post_id,
        rodada,
        nicho: n.nicho,
        formato: n.formato,
        balde: n.balde,
        frase: n.frase,
        laminas: n.laminas,
        erro: { primeiro: rotulo.primeiro, categorias: rotulo.categorias, etapa: rotulo.etapa, evidencia: rotulo.evidencia },
        avaliador: av ? { nota: av.nota, criterios: av.criterios, portoes: [...new Set((av.portao ?? []).map((g) => g.regra))] } : null,
        post: n.nicho === "noz" ? null : textoDoPost(cru),
        parte: "aceite",
      });
    }
  }
  return saida;
}

const notas = montar();
const arquivo = {
  versao: "gabarito-fresco-v1",
  gerado_em: "2026-10-07",
  quem: "Bruno",
  gerado_por: "scripts/r19-gabarito-fresco.ts (Prisma, R19 Onda 5, J1)",
  o_que_e: "As 16 notas do Bruno da R18 e da R19, do motor de hoje, nunca usadas em treino: conjunto fresco do gabarito e teste de aceite de mudança no avaliador.",
  regra_de_uso:
    "Nenhuma mudança no avaliador, nas perguntas ou nos portões vai ao ar se não melhorar a taxa de acerto da nota (ou do critério que ela mexe) neste conjunto sem o acerto balanceado no gabarito antigo (gabarito-notas.json) cair mais de 0,05. Pré-registrada: src/lib/qualidade/avaliador/gabarito-fresco.ts, aceiteDaMudanca.",
  limites: "16 notas (15 com a nota do avaliador: o roteiro de SaaS da R18 nunca passou por ele); os baldes da R18 foram inferidos pelo Maestro e confirmados pelo Bruno; a NOZ, conta real, entra sem o texto do post (fora do git).",
  notas,
};
console.log(`${notas.length} notas: ${["postaria", "editaria", "jogaria"].map((b) => `${b} ${notas.filter((n) => n.balde === b).length}`).join(", ")}; com texto do post ${notas.filter((n) => n.post).length}; com nota do avaliador ${notas.filter((n) => n.avaliador).length}.`);
if (process.argv.includes("--gravar")) {
  writeFileSync(SAIDA, JSON.stringify(arquivo, null, 1) + "\n");
  console.log(`Gravei ${path.relative(RAIZ, SAIDA)}.`);
}
