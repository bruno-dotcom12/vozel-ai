// Rodada 17 (Prisma): monta o banco fixo de pautas da prova curta das regras (data/qualidade/r17/banco-prova.json) a
// partir das amostras r16 e r15c. Sem IA, sem rede, sem custo. O banco é "fixo": a mesma pauta serve a toda prova, para
// o "com" e o "sem" a regra partirem do mesmo briefing. Cada entrada guarda o post (ou roteiro) como a amostra o gravou,
// sem a avaliação e a cirurgia; o motor (Forja, prova-motor.ts) refaz o briefing a partir dele.
//
//   npx tsx --tsconfig tsconfig.json scripts/r17-banco-prova.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { bancoProvaSchema, type PautaDaProva } from "@/lib/regras-motor/prova";

const RAIZ = process.cwd();
const SAIDA = path.join(RAIZ, "data/qualidade/r17/banco-prova.json");

interface Escolha {
  amostra: "r15c" | "r16";
  /** O arquivo em pautas/ (sem .json). */
  arquivo: string;
  tipo: "post" | "roteiro";
  /** O id do post ou do roteiro dentro da pauta. */
  id: string;
  formato: PautaDaProva["formato"];
  fio?: boolean;
}

/**
 * Quatro formatos, dois ou mais de cada, de nichos variados: carrossel (6 nichos), imagem única (a da r15c, duas vezes),
 * roteiro (SaaS, r16 e r15c) e fio (fintech, r16 e r15c).
 */
const ESCOLHAS: Escolha[] = [
  { amostra: "r16", arquivo: "pets", tipo: "post", id: "vv0bDfDP-p1", formato: "carrossel" },
  { amostra: "r16", arquivo: "ecommerce-dtc", tipo: "post", id: "3-R6XvHx-p1", formato: "carrossel" },
  { amostra: "r16", arquivo: "imobiliario", tipo: "post", id: "9zxKth3i-p1", formato: "carrossel" },
  { amostra: "r16", arquivo: "alimentacao", tipo: "post", id: "W5zyoXP2-p1", formato: "carrossel" },
  { amostra: "r16", arquivo: "advocacia", tipo: "post", id: "ZZ3F0gmT-p1", formato: "carrossel" },
  { amostra: "r15c", arquivo: "psicologia-vaga11", tipo: "post", id: "u7txxQ6R-p1", formato: "carrossel" },
  { amostra: "r15c", arquivo: "fitness-vaga13", tipo: "post", id: "HyzRr5PF-p1", formato: "imagem-unica" },
  { amostra: "r15c", arquivo: "fitness", tipo: "post", id: "WgjEvRez-p1", formato: "imagem-unica" },
  { amostra: "r16", arquivo: "saas-b2b", tipo: "roteiro", id: "R1f_0SMp-v1", formato: "roteiro" },
  { amostra: "r15c", arquivo: "saas-b2b", tipo: "roteiro", id: "Ar9kN3gc-v1", formato: "roteiro" },
  { amostra: "r16", arquivo: "fintech", tipo: "post", id: "ENc0_Xmj-p1", formato: "carrossel", fio: true },
  { amostra: "r15c", arquivo: "fintech-vaga3", tipo: "post", id: "BctIIv3s-p1", formato: "carrossel", fio: true },
];

/** Campos de avaliação: não vão para o banco (o motor não deve ler a nota antiga do post que vai refazer). */
const FORA = ["avaliacao", "cirurgia"];

function pauta(e: Escolha): PautaDaProva {
  const arquivo = `data/qualidade/${e.amostra}/amostra/pautas/${e.arquivo}.json`;
  const bruto = JSON.parse(readFileSync(path.join(RAIZ, arquivo), "utf8")) as { nicho?: string; analise?: Record<string, unknown> };
  const analise = (bruto.analise ?? bruto) as { posts?: Record<string, unknown>[]; roteiros?: Record<string, unknown>[] };
  const lista = (e.tipo === "post" ? analise.posts : analise.roteiros) ?? [];
  const item = lista.find((x) => (x.id ?? x.roteiro_id) === e.id);
  if (!item) throw new Error(`${arquivo}: sem ${e.tipo} ${e.id}.`);
  const nicho = String(bruto.nicho ?? (analise as { nicho?: string }).nicho ?? e.arquivo.split("-vaga")[0]);
  if (!existsSync(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`))) throw new Error(`Sem o founder fictício de ${nicho}.`);
  const post_original = Object.fromEntries(Object.entries(item).filter(([k]) => !FORA.includes(k)));
  return { id: `${e.amostra}-${e.arquivo}${e.tipo === "roteiro" ? "-roteiro" : ""}`, nicho, formato: e.formato, fio: !!e.fio, amostra: e.amostra, post_id: e.id, pauta_arquivo: arquivo, post_original };
}

const banco = bancoProvaSchema.parse({ versao: "banco-prova-v1", gerado_em: new Date().toISOString().slice(0, 10), pautas: ESCOLHAS.map(pauta) });
if (new Set(banco.pautas.map((p) => p.id)).size !== banco.pautas.length) throw new Error("Ids repetidos no banco de prova.");
mkdirSync(path.dirname(SAIDA), { recursive: true });
writeFileSync(SAIDA, JSON.stringify(banco, null, 1));
const por = (f: (p: PautaDaProva) => boolean) => banco.pautas.filter(f).length;
console.log(`Banco de prova: ${banco.pautas.length} pautas (carrossel ${por((p) => p.formato === "carrossel" && !p.fio)}, imagem única ${por((p) => p.formato === "imagem-unica")}, roteiro ${por((p) => p.formato === "roteiro")}, fio ${por((p) => p.fio)}) em ${path.relative(RAIZ, SAIDA)}.`);
