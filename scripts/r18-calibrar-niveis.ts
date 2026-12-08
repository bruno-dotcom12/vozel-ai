// Rodada 18, Fase 2 (Prisma, parte 1b, pedido do Bruno de 07/10): as cinco perguntas de clareza (K1, K2, K4, K5, H11) respondidas em três
// níveis (ok, melhora, impede de entender) em vez de sim ou não, no mesmo gabarito e com o mesmo rigor da calibração: a regra do portão é
// escolhida só no treino, registrada em commit antes de o teste ser lido, e o critério de aceite é o mesmo (acerto balanceado >= 0,70, no
// máximo 25% dos aprovados segurados, pelo menos 60% dos jogados pegos).
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r18-calibrar-niveis.ts --rodar <treino|teste|r16|gente>
//   npx tsx --tsconfig tsconfig.json scripts/r18-calibrar-niveis.ts --analisar [--conjuntos treino,teste]
//   npx tsx --tsconfig tsconfig.json scripts/r18-calibrar-niveis.ts --registrar     (escolhe a regra no treino e grava o pré-registro)
//
// Gasto anotado como "prisma:calibracao:niveis:<conjunto>:<lote>".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import { conjuntoDe, type Conjunto, type Item } from "./r18-calibrar-avaliador";
import { ARQUIVO_DO_GABARITO, carregarGabarito } from "@/lib/regras-motor/gabarito";
import { PERGUNTAS } from "@/lib/qualidade/avaliador/perguntas";
import { RUBRICA } from "@/lib/qualidade/avaliador/subjetivo";
import { abrePorNiveis, DUVIDA_DE_HOJE, escolherRegra, pontosDeClareza, REGRAS_POR_NIVEIS, SINAIS_DE_CLAREZA, type NiveisDoPost, type NivelDeClareza, type RegraMedida, type RegraPorNiveis } from "@/lib/qualidade/avaliador/calibracao";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r18/calibracao");
const POSTS_POR_CHAMADA = 8;
const GASTO_ANTES_DA_FASE = 0.4257;
const TETO_DA_FASE = 1.8;
/** O pedido do Maestro: ~US$ 0,30 para o experimento; o teto cobre uma folga pequena. */
const TETO_DO_EXPERIMENTO = 0.36;
const RESERVA_LOTE = 0.03;
const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);

const SCHEMA = {
  type: "object",
  properties: { respostas: { type: "array", items: { type: "object", properties: { k: { type: "integer" }, id: { type: "string", enum: [...SINAIS_DE_CLAREZA] }, nivel: { type: "string", enum: ["ok", "melhora", "impede", "nao_sei"] }, motivo: { type: "string" } }, required: ["k", "id", "nivel", "motivo"], additionalProperties: false } } },
  required: ["respostas"],
  additionalProperties: false,
};

const SISTEMA = `${RUBRICA.split("## Perguntas")[0].trimEnd().replace(DUVIDA_DE_HOJE, "Nas cinco perguntas de clareza desta tarefa não existe sim ou não: a resposta tem três níveis, definidos abaixo.")}

## Esta tarefa
Você vai julgar a clareza de cada post de uma lista, em cinco perguntas (K1, K2, K4, K5 e H11, abaixo). Cada post é independente: julgue um por vez, sem comparar com os outros. Leia só o texto (as lâminas ou falas e a legenda); a arte não está aqui.

Cada pergunta está escrita como as de sim ou não do avaliador: o "sim" é o post estar bem, e o que a pergunta "conta como não" é o defeito. Aqui, em vez de sim ou não, responda um de três níveis:
- ok: o defeito da pergunta não aparece.
- melhora: o defeito aparece, mas o leitor entende o post do mesmo jeito (poderia estar melhor: a pessoa apresentada depois de agir, o termo explicado na frase seguinte, uma ligação que poderia ser mais suave).
- impede: o leitor fica sem entender (quem fez, o que aconteceu, por que, ou de que história se trata) e nada no resto do post (as lâminas seguintes, a legenda) resolve.
Responda o nível da pior ocorrência no post. Use nao_sei só quando o texto não deixa saber (K4 numa peça de uma lâmina só).`;

const postsDoLote = (lote: readonly Item[]) => ["## Os posts", ...lote.flatMap((n, i) => [`### Post ${i + 1} (${n.formato})`, n.texto.trim(), ""])].join("\n").trimEnd();

const pedido = (n: number) =>
  [
    "## As cinco perguntas de clareza",
    ...SINAIS_DE_CLAREZA.map((id) => `- ${id}: ${PERGUNTAS.find((p) => p.id === id)!.texto}`),
    "",
    `Responda cada pergunta para cada um dos ${n} posts acima, um por vez: ${n * SINAIS_DE_CLAREZA.length} respostas.`,
    'Responda com o JSON: {"respostas": [{"k": 1, "id": "K1", "nivel": "ok" | "melhora" | "impede" | "nao_sei", "motivo": "..."}, ...]}, uma para cada par post e pergunta. Em "motivo": só no nível impede, a frase exata do post (entre aspas) onde o leitor fica sem entender; vazio nos outros níveis.',
  ].join("\n");

interface Guardado { balde: string; formato: string; parte: string; origem: string; n: Record<string, NivelDeClareza>; motivo: Record<string, string> }
type Arquivo = { conjunto: Conjunto; dolares: number; posts: Record<string, Guardado> };
const arquivoDe = (c: Conjunto) => path.join(PASTA, `niveis-${c}.json`);
const lerArquivo = (c: Conjunto): Arquivo => (existsSync(arquivoDe(c)) ? (JSON.parse(readFileSync(arquivoDe(c), "utf8")) as Arquivo) : { conjunto: c, dolares: 0, posts: {} });

async function rodar(c: Conjunto) {
  const gabarito = carregarGabarito(ARQUIVO_DO_GABARITO);
  if (!gabarito) throw new Error("Sem gabarito.");
  const { chamarAvaliador, MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  mkdirSync(PASTA, { recursive: true });
  const arq = lerArquivo(c);
  const faltam = conjuntoDe(c, gabarito).filter((n) => !arq.posts[n.id]);
  console.log(`niveis/${c}: ${faltam.length} posts em ${Math.ceil(faltam.length / POSTS_POR_CHAMADA)} lotes.`);
  let reserva = RESERVA_LOTE;
  for (let i = 0; i < faltam.length; i += POSTS_POR_CHAMADA) {
    const lote = faltam.slice(i, i + POSTS_POR_CHAMADA);
    conferirTetoR18("prisma:calibracao:niveis", TETO_DO_EXPERIMENTO, reserva);
    conferirTetoR18("prisma", GASTO_ANTES_DA_FASE + TETO_DA_FASE, reserva);
    const r = await chamarAvaliador(SISTEMA, [{ type: "text", text: postsDoLote(lote) }], [{ type: "text", text: pedido(lote.length) }], SCHEMA, "calibracao-niveis", 6000);
    reserva = Math.max(r.dolares * 1.15, 0.01);
    anotarR18(`prisma:calibracao:niveis:${c}:${i / POSTS_POR_CHAMADA + 1}`, "anthropic", MODELO_AVALIADOR, r.dolares);
    arq.dolares = +(arq.dolares + r.dolares).toFixed(5);
    const dadas = (r.json as { respostas?: { k?: unknown; id?: unknown; nivel?: unknown; motivo?: unknown }[] })?.respostas ?? [];
    lote.forEach((n, j) => {
      const g: Guardado = { balde: n.balde, formato: n.formato, parte: n.parte, origem: n.origem, n: {}, motivo: {} };
      for (const x of dadas) {
        if (Number(x.k) !== j + 1 || typeof x.id !== "string") continue;
        g.n[x.id] = x.nivel === "melhora" || x.nivel === "impede" || x.nivel === "ok" ? x.nivel : "nao_sei";
        g.motivo[x.id] = typeof x.motivo === "string" ? x.motivo.trim() : "";
      }
      arq.posts[n.id] = g;
    });
    writeFileSync(arquivoDe(c), JSON.stringify(arq, null, 1));
    console.log(`  lote ${i / POSTS_POR_CHAMADA + 1}: US$ ${r.dolares.toFixed(4)} (experimento até aqui US$ ${gastoR18("prisma:calibracao:niveis").toFixed(3)})`);
  }
}

// ---------- A análise ----------

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");

interface Linha { regra: RegraPorNiveis; postaria: [number, number]; jogaria: [number, number]; editaria: [number, number]; acerto: number }

function linhasDe(arq: Arquivo): Linha[] {
  return REGRAS_POR_NIVEIS.map((regra) => {
    const c = { postaria: [0, 0] as [number, number], jogaria: [0, 0] as [number, number], editaria: [0, 0] as [number, number] };
    for (const g of Object.values(arq.posts)) {
      const alvo = g.balde === "postaria" ? c.postaria : g.balde === "jogaria" ? c.jogaria : c.editaria;
      alvo[1]++;
      if (abrePorNiveis(regra, g.n as NiveisDoPost)) alvo[0]++;
    }
    const tpr = c.jogaria[1] ? c.jogaria[0] / c.jogaria[1] : NaN;
    const tnr = c.postaria[1] ? 1 - c.postaria[0] / c.postaria[1] : NaN;
    return { regra, ...c, acerto: (tpr + tnr) / 2 };
  });
}

function mostrar(titulo: string, arq: Arquivo) {
  console.log(`\n=== ${titulo} (${Object.keys(arq.posts).length} posts, US$ ${arq.dolares.toFixed(3)})`);
  // Quantos posts em cada nível, por pergunta, entre aprovados e jogados.
  for (const id of SINAIS_DE_CLAREZA) {
    const por = (b: string) => {
      const xs = Object.values(arq.posts).filter((g) => g.balde === b && g.n[id] !== "nao_sei" && g.n[id] !== undefined);
      return `ok ${xs.filter((g) => g.n[id] === "ok").length} melhora ${xs.filter((g) => g.n[id] === "melhora").length} impede ${xs.filter((g) => g.n[id] === "impede").length}`;
    };
    console.log(`  ${id.padEnd(4)} aprovados: ${por("postaria").padEnd(26)} jogados: ${por("jogaria")}`);
  }
  const pontos = (b: string) => Object.values(arq.posts).filter((g) => g.balde === b).map((g) => pontosDeClareza(g.n as NiveisDoPost)).sort((a, b2) => a - b2);
  console.log(`  pontuação (0 a 10)  aprovados: [${pontos("postaria").join(" ")}]  jogados: [${pontos("jogaria").join(" ")}]`);
  console.log("  regra".padEnd(14), "aprovados abertos".padEnd(20), "jogados abertos".padEnd(18), "editaria".padEnd(10), "acerto");
  for (const l of linhasDe(arq)) console.log(`  ${l.regra}`.padEnd(14), `${l.postaria[0]}/${l.postaria[1]} ${pct(...l.postaria)}`.padEnd(20), `${l.jogaria[0]}/${l.jogaria[1]} ${pct(...l.jogaria)}`.padEnd(18), `${l.editaria[0]}/${l.editaria[1]}`.padEnd(10), Number.isNaN(l.acerto) ? "-" : l.acerto.toFixed(2));
}

function analisar(conjuntos: Conjunto[]) {
  const saida: Record<string, unknown> = {};
  for (const c of conjuntos) {
    if (!existsSync(arquivoDe(c))) continue;
    const arq = lerArquivo(c);
    mostrar(c, arq);
    saida[c] = { dolares: arq.dolares, posts: Object.keys(arq.posts).length, linhas: linhasDe(arq) };
  }
  writeFileSync(path.join(PASTA, "analise-niveis.json"), JSON.stringify(saida, null, 1));
}

/** Escolhe a regra só com o treino e grava o pré-registro (o commit dele é a prova de que o teste ainda não foi lido). */
function registrar() {
  if (existsSync(arquivoDe("teste"))) throw new Error("O teste já foi rodado: o pré-registro tem de vir antes.");
  const arq = lerArquivo("treino");
  const linhas = linhasDe(arq);
  const medidas: RegraMedida[] = linhas.map((l) => ({ regra: l.regra, acerto: l.acerto, seguraAprovados: l.postaria[1] ? l.postaria[0] / l.postaria[1] : 0 }));
  const escolhida = escolherRegra(medidas);
  const registro = {
    versao: "preregistro-niveis-r18-v1",
    feito_em: "2026-10-07",
    o_que_e: "A regra do portão texto_confuso sobre as cinco perguntas de clareza em três níveis (ok, melhora, impede), escolhida só com o treino (5 postaria e 20 jogaria do motor), antes de rodar o teste. O commit deste arquivo é a prova da ordem.",
    candidatas: REGRAS_POR_NIVEIS,
    regra_de_escolha: "A de maior acerto balanceado no treino; se outras ficam a até 0,05 dela, vence a que segura menos aprovados; empate: a de maior acerto; empate: a que vem antes na lista.",
    no_treino: Object.fromEntries(linhas.map((l) => [l.regra, { acerto: Number.isNaN(l.acerto) ? null : +l.acerto.toFixed(3), aprovados_abertos: `${l.postaria[0]} de ${l.postaria[1]}`, jogados_abertos: `${l.jogaria[0]} de ${l.jogaria[1]}` }])),
    escolhida,
    criterio_de_aceite: "No teste do motor (6 postaria e 24 jogaria): acerto balanceado de pelo menos 0,70, no máximo 25% dos aprovados segurados e pelo menos 60% dos jogados pegos. Sem os três, o aviso ao founder não é recomendado.",
    teste_e_lido_uma_vez: true,
  };
  writeFileSync(path.join(PASTA, "preregistro-niveis.json"), JSON.stringify(registro, null, 1));
  console.log(`Escolhida no treino: ${escolhida}. Gravado preregistro-niveis.json.`);
}

async function main() {
  if (process.argv.includes("--rodar")) {
    const c = arg("--rodar") as Conjunto;
    if (!["treino", "teste", "r16", "gente"].includes(c)) throw new Error("Use --rodar <treino|teste|r16|gente>.");
    await rodar(c);
  } else if (process.argv.includes("--analisar")) {
    analisar((arg("--conjuntos") ?? "treino,teste,r16,gente").split(",") as Conjunto[]);
  } else if (process.argv.includes("--registrar")) {
    registrar();
  } else {
    console.log("Use --rodar <conjunto>, --analisar ou --registrar.");
  }
}

if (process.argv[1]?.endsWith("r18-calibrar-niveis.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
