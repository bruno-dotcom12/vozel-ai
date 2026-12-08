// Rodada 15 (Forja, F3): o acervo de escrita humana em um arquivo só, compacto, para o motor ler no servidor
// (data/acervo/motor.json). Sem IA: parte do corpus, das fichas e dos perfis que o Ocre gerou (scripts/r15-acervo.ts)
// e guarda só o que a busca de referências usa (src/lib/acervo/referencias.ts), mais a ficha resumida de cada texto do
// radar (tipo de conta, objetivo, emoção e registro), que o casamento usa para achar o viral de linguagem igual.
// Rodada 16, texto claro: também os 210 textos de gente do acervo do Ocre (data/referencias-bruno/r16/textos-humanos.json),
// com o assunto e o tipo, para a busca de como gente conta (src/lib/acervo/no-motor.ts, comoGenteConta).
//
//   npx tsx --tsconfig tsconfig.json scripts/r15-acervo-motor.ts
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { FichaDeEscrita, TextoDoCorpus } from "@/lib/acervo/contrato";
import { TIPOS_FORA_DA_REFERENCIA } from "@/lib/acervo/referencias";
import type { AcervoDoMotor, TextoHumanoDoMotor } from "@/lib/acervo/no-motor";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/acervo");
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const corta = (t: string, n: number) => (t.length > n ? t.slice(0, n) : t);

const corpus = ler<{ textos: TextoDoCorpus[] }>(path.join(PASTA, "corpus.json")).textos;
const fichas = ler<{ fichas: FichaDeEscrita[] }>(path.join(PASTA, "fichas.json")).fichas;
const porId = new Map(corpus.map((t) => [t.id, t]));

const servem = fichas.filter((f) => f.serve_de_referencia && !TIPOS_FORA_DA_REFERENCIA.includes(f.tipo_de_conta) && porId.has(f.id));
const textos = servem.map((f) => {
  const t = porId.get(f.id)!;
  return { ...t, legenda: corta(t.legenda, 900), laminas: t.laminas.slice(0, 10).map((l) => corta(l, 240)), permalink: null, radar: null };
});
// A ficha sem os campos que a busca não lê (modelo, data, trechos descartados).
const fichasCurtas = servem.map((f) => ({
  ...f,
  motivo_referencia: "",
  molde: "",
  afirmacao: "",
  costura: { como: f.costura.como, conectivos: f.costura.conectivos.slice(0, 4), exemplos: [] },
  fecho: { tipo: f.fecho.tipo, texto: "" },
  descartados: [],
  modelo: "",
  lido_em: "",
}));
const perfis = readdirSync(path.join(PASTA, "perfis"))
  .filter((a) => a.endsWith(".json"))
  .map((a) => {
    const p = ler<{ chave: string; tipo: "nicho" | "objetivo" | "tipo_de_conta"; resumo: string }>(path.join(PASTA, "perfis", a));
    return { chave: p.chave, tipo: p.tipo, resumo: p.resumo };
  });
const linguagem = Object.fromEntries(
  fichas.map((f) => [f.id, { tipo_de_conta: f.tipo_de_conta, objetivo: f.objetivo, emocao: f.emocao, registro: f.registro.nivel, serve: f.serve_de_referencia }]),
);

// O texto de gente fica inteiro até 1.500 caracteres (a busca usa o começo, onde a história abre).
const humanos: TextoHumanoDoMotor[] = ler<{ textos: (TextoHumanoDoMotor & Record<string, unknown>)[] }>(path.join(RAIZ, "data/referencias-bruno/r16/textos-humanos.json")).textos.map((t) => ({
  id: t.id,
  plataforma: t.plataforma,
  assunto: t.assunto,
  tipo: t.tipo,
  texto: corta(t.texto, 1500),
}));

const saida: AcervoDoMotor = { gerado_em: new Date().toISOString(), textos, fichas: fichasCurtas, perfis, linguagem, humanos };
const arquivo = path.join(PASTA, "motor.json");
writeFileSync(arquivo, JSON.stringify(saida));
console.log(`${arquivo}: ${textos.length} textos, ${humanos.length} textos de gente, ${perfis.length} perfis, ${Object.keys(linguagem).length} fichas de linguagem, ${(JSON.stringify(saida).length / 1024).toFixed(0)} KB`);
