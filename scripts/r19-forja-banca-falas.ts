// Rodada 19, Onda 2b (Forja): a rebanca antes de construir as falas reais. Os 2 pares da R18 (serviços locais e NOZ): "sem" é o post de hoje
// (com a fala inventada que dava a tensão) e "com" é o depois da cirurgia por fidelidade, agora com UMA fala REAL posta à mão no lugar da
// tensão perdida. A fala vem das fontes da conta, literal, e o script confere isso antes de gastar. Mesmo método da Prisma
// (scripts/r18-banca-fidelidade.ts: o mesmo juiz, o mesmo prompt, as duas ordens, viral, humano, marca e fidelidade). Diz se vale construir.
//
//   npx tsx --tsconfig tsconfig.json scripts/r19-forja-banca-falas.ts --plano                 (sem IA: monta os pares, confere a fala nas fontes)
//   npx tsx --tsconfig tsconfig.json scripts/r19-forja-banca-falas.ts --rodar --liberado [--teto 0.1]
//
// Os pares e as fontes da R18 ficam fora do git (~/Hackton-Ai/r18-dados); --pares e --fontes apontam outros arquivos. Gasto: forja:falas:banca.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import { corrido } from "@/lib/qualidade/fidelidade";
import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR19, conferirTetoR19, gastoR19 } from "./r19-gasto";
import { PEDIDO, PERGUNTAS, SCHEMA, SISTEMA, textoDoPost, versaoDoLado, type Pergunta, type Versao } from "./r18-banca-fidelidade";
import { escolhaParaAB, veredictoDaPergunta } from "./r18-banca-video";

const RAIZ = process.cwd();
const DADOS = path.join(os.homedir(), "Hackton-Ai/r18-dados");
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const tem = (n: string) => process.argv.includes(n);
const PARES = arg("--pares") ?? path.join(DADOS, "r18-motor-seguro/amostra/fidelidade/cirurgia-final.json");
const FONTES = arg("--fontes") ?? path.join(DADOS, "r18-juiz/banca-fidelidade/fontes.json");
const PASTA = path.join(RAIZ, "data/qualidade/r19/falas");
const TETO_ETAPA_USD = Number(arg("--teto") ?? 0.1);
/** O teto da Forja na rodada (plano da R19: 12,50, com a prova completa). */
const TETO_FORJA_USD = 12.5;
const RESERVA_CHAMADA = 0.03;
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

interface Fontes { marca: string; voz: string; fontes: string[] }
interface Vaga { nicho: string; id: string; antes: PostGerado; depois: PostGerado }

/**
 * A fala real que entra no lugar da tensão perdida, uma por vaga, escolhida à mão entre as falas literais das fontes. `slide` (1 a n) é a
 * lâmina do "depois" que passa a abrir com ela; o resto da lâmina e do post fica como a cirurgia deixou.
 */
const EDICOES: Record<string, { slide: number; titulo: string; texto: string; fala: string; de_onde: string }> = {
  "servicos-locais": {
    slide: 3,
    titulo: "\"Chamei três empresas antes\", diz a Dona Rosália",
    texto: "Ela chamou o técnico da Clima Certo antes de gastar os R$ 3.500 num aparelho novo.",
    fala: "Chamei três empresas antes",
    de_onde: "depoimento da Rosália no site da Clima Certo (as fontes: \"'Chamei três empresas antes. A Clima Certo foi a única que me mostrou o filtro entupido...' Rosália, dona de consultório no Setor Bueno\")",
  },
  noz: {
    slide: 3,
    titulo: "\"Meu público vai mesmo usar mais um app?\"",
    texto: "É a dúvida que o gestor traz antes de contratar.",
    fala: "Meu público vai mesmo usar mais um app?",
    de_onde: "objeção do cliente nas respostas do founder (as fontes: \"objecao_cliente\": \"Meu público vai mesmo usar mais um app?\")",
  },
};

/** O "depois" com a fala real na lâmina combinada. */
export function comFalaReal(depois: PostGerado, e: { slide: number; titulo: string; texto: string }): PostGerado {
  const slides = depois.slides.map((s, i) => (i === e.slide - 1 ? { ...s, titulo: e.titulo, texto: e.texto } : s));
  return { ...depois, slides };
}

/** A fala está nas fontes, palavra por palavra (sem pontuação nem caixa): é literal, não uma paráfrase. */
export const falaNasFontes = (fala: string, fontes: readonly string[]): boolean => ` ${corrido(fontes.join(" \n "))} `.includes(` ${corrido(fala)} `);

interface RespostaDaOrdem {
  primeiro: Versao;
  dolares: number;
  respostas: Record<Pergunta, { escolha: string; motivo: string }>;
  sem_sustento: { sem: string[]; com: string[] };
}

async function perguntarNaOrdem(nicho: string, sem: PostGerado, com: PostGerado, fontes: Fontes, primeiro: Versao): Promise<RespostaDaOrdem> {
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const seg: Versao = primeiro === "sem" ? "com" : "sem";
  const post = (v: Versao) => textoDoPost(v === "sem" ? sem : com);
  const fatos = `FATOS DA MARCA (${fontes.marca}; voz do post: ${fontes.voz}):\n${fontes.fontes.map((f) => `- ${f.replace(/\s+/g, " ").trim()}`).join("\n")}`;
  const blocos = [
    { type: "text" as const, text: fatos },
    { type: "text" as const, text: `POST 1\n${post(primeiro)}\n\nPOST 2\n${post(seg)}\n\n${PEDIDO}` },
  ];
  conferirTetoR19("forja:falas:banca", TETO_ETAPA_USD, RESERVA_CHAMADA);
  conferirTetoR19("forja", TETO_FORJA_USD, RESERVA_CHAMADA);
  const r = await chamarAvaliador(SISTEMA, [], blocos, SCHEMA, "banca-fidelidade", 6000);
  anotarR19(`forja:falas:banca:${nicho}:${primeiro}-primeiro`, "anthropic", MODELO_AVALIADOR, r.dolares);
  const json = r.json as Record<Pergunta, { escolha?: unknown; motivo?: unknown; sem_sustento_no_1?: unknown; sem_sustento_no_2?: unknown }>;
  const respostas = Object.fromEntries(PERGUNTAS.map((p) => [p, { escolha: String(json[p]?.escolha ?? "empate"), motivo: String(json[p]?.motivo ?? "").trim() }])) as RespostaDaOrdem["respostas"];
  const lista = (x: unknown) => (Array.isArray(x) ? x.map(String) : []);
  const a1 = lista(json.fidelidade?.sem_sustento_no_1);
  const a2 = lista(json.fidelidade?.sem_sustento_no_2);
  return { primeiro, dolares: r.dolares, respostas, sem_sustento: primeiro === "sem" ? { sem: a1, com: a2 } : { sem: a2, com: a1 } };
}

function montarPares() {
  if (!existsSync(PARES) || !existsSync(FONTES)) throw new Error(`Faltam os pares (${PARES}) ou as fontes (${FONTES}) da R18.`);
  const fontes = ler<Record<string, Fontes>>(FONTES);
  const vagas = ler<{ vagas: Vaga[] }>(PARES).vagas.filter((v) => EDICOES[v.nicho]);
  return vagas.map((v) => {
    const e = EDICOES[v.nicho];
    const f = fontes[v.nicho];
    if (!f) throw new Error(`Sem fontes para ${v.nicho}.`);
    // A fala tem de estar literal nas fontes: sem isso o teste não vale (e eu aviso antes de inventar uma).
    if (!falaNasFontes(e.fala, f.fontes)) throw new Error(`A fala "${e.fala}" não está literal nas fontes de ${v.nicho}: avise o Maestro antes de usar outra.`);
    return { nicho: v.nicho, id: v.id, fontes: f, sem: v.antes, depois: v.depois, comFala: comFalaReal(v.depois, e), edicao: e };
  });
}

async function rodar() {
  carregarEnv();
  mkdirSync(PASTA, { recursive: true });
  const saida: Record<string, unknown> = {};
  for (const par of montarPares()) {
    if (textoDoPost(par.depois) === textoDoPost(par.comFala)) throw new Error(`A edição de ${par.nicho} não mudou o post.`);
    const sem1 = await perguntarNaOrdem(par.nicho, par.sem, par.comFala, par.fontes, "sem");
    const com1 = await perguntarNaOrdem(par.nicho, par.sem, par.comFala, par.fontes, "com");
    const porPergunta = Object.fromEntries(
      PERGUNTAS.map((p) => {
        const a = escolhaParaAB(sem1.respostas[p].escolha, "A");
        const b = escolhaParaAB(com1.respostas[p].escolha, "B");
        const v = veredictoDaPergunta(a, b);
        return [p, { vencedor: versaoDoLado(v.vencedor), ordem_sem_primeiro: versaoDoLado(a), ordem_com_primeiro: versaoDoLado(b), motivo_do_empate: v.motivo_do_empate, motivos: [sem1.respostas[p].motivo, com1.respostas[p].motivo] }];
      }),
    );
    const achados = { sem: [...new Set([...sem1.sem_sustento.sem, ...com1.sem_sustento.sem])], com: [...new Set([...sem1.sem_sustento.com, ...com1.sem_sustento.com])] };
    saida[par.nicho] = { id: par.id, fala_real: par.edicao.fala, de_onde: par.edicao.de_onde, porPergunta, achados_sem_sustento: achados, dolares: +(sem1.dolares + com1.dolares).toFixed(4) };
    console.log(`\n${par.nicho}: US$ ${(sem1.dolares + com1.dolares).toFixed(4)} (fala: "${par.edicao.fala}")`);
    for (const p of PERGUNTAS) {
      const x = porPergunta[p] as { vencedor: string; motivo_do_empate: string | null };
      console.log(`  ${p.padEnd(10)} ${x.vencedor}${x.motivo_do_empate ? ` (${x.motivo_do_empate})` : ""}`);
    }
    console.log(`  achados sem sustento: sem ${achados.sem.length}, com a fala real ${achados.com.length}`);
  }
  writeFileSync(path.join(PASTA, "banca-falas.json"), `${JSON.stringify(saida, null, 1)}\n`);
  console.log(`\nRebanca das falas: US$ ${gastoR19("forja:falas:banca").toFixed(4)} de ${TETO_ETAPA_USD}; livro: forja US$ ${gastoR19("forja").toFixed(3)}, rodada US$ ${gastoR19().toFixed(3)}.`);
}

function plano() {
  mkdirSync(PASTA, { recursive: true });
  const pares = montarPares();
  writeFileSync(path.join(PASTA, "pares-com-fala.json"), `${JSON.stringify(pares.map((p) => ({ nicho: p.nicho, id: p.id, fala_real: p.edicao.fala, de_onde: p.edicao.de_onde, sem: p.sem, com_fala_real: p.comFala })), null, 1)}\n`);
  for (const p of pares) {
    console.log(`${p.nicho}: fala real "${p.edicao.fala}" (literal nas fontes: sim). Lâmina ${p.edicao.slide} do "com" agora: ${p.comFala.slides[p.edicao.slide - 1].titulo} / ${p.comFala.slides[p.edicao.slide - 1].texto}`);
    console.log(`  de onde: ${p.edicao.de_onde}`);
  }
  console.log(`Estimativa: ~US$ 0,018 por chamada, 4 chamadas (2 por vaga) = ~US$ 0,07. Teto da etapa US$ ${TETO_ETAPA_USD}; gasto até agora da banca US$ ${gastoR19("forja:falas:banca").toFixed(4)}.`);
}

if (/r19-forja-banca-falas\.ts$/.test(process.argv[1] ?? ""))
  (tem("--rodar") && tem("--liberado") ? rodar() : tem("--plano") ? Promise.resolve(plano()) : Promise.reject(new Error("Use --plano ou --rodar --liberado.")))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
