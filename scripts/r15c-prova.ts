// Rodada 15C, Fase 2 (Forja): prova curta da régua nova do texto, com 2 peças reais da r15 de nichos diferentes (as das
// fixtures da auditoria, com as fontes delas). "Antes" é a peça como saiu na r15; "depois" é a mesma peça reescrita
// pelo modelo dos posts com os princípios da Fase 2 (uma chamada por peça), passada pela pontuação e pelo divisor de
// lâminas. Mostra as palavras de corpo por lâmina, os códigos do portão e a nota de código do avaliador (sem chamada).
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-prova.ts           (plano, sem rede)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15c-prova.ts --real    (até US$ 0,50)
//
// Saída em data/qualidade/r15c/prova-forja.json. Gasto no livro data/qualidade/r15b/gasto.json (tarefa "prova-15c-forja").
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const FIXTURE = path.join(RAIZ, "src/lib/qualidade/avaliador/__fixtures__/auditoria-10.json");
const SAIDA = path.join(RAIZ, "data/qualidade/r15c/prova-forja.json");
const GASTO = path.join(RAIZ, "data/qualidade/r15b/gasto.json");
const TAREFA = "prova-15c-forja";
const TETO_USD = 0.5;
/** Pets (editaria, "história muito fraca, mais imagens, tirar textos claros de IA") e psicologia ("horrível, muito texto"). */
const PECAS = (process.argv.includes("--pecas") ? process.argv[process.argv.indexOf("--pecas") + 1].split(",") : ["r15-ee80e60de3", "r15-fc7a3f51b8"]);

/** O que a reescrita ataca: os princípios da Fase 2, gerais (nunca a frase de uma peça). */
const PEDIDOS = [
  { criterio: "historia" as const, motivo: "Muito texto: cada lâmina com uma ideia, uma ou duas frases curtas e até 12 palavras de corpo; a história em poucas frases (personagem, virada e prova)." },
  { criterio: "gancho" as const, motivo: "A cena do grupo vem antes do personagem: o gancho fala de uma situação que o grupo do público da marca reconhece como sua." },
  { criterio: "voz" as const, motivo: "Voz de IA: o texto não se anuncia, sem rótulo de aula no título, sugere em vez de explicar tudo e, quando couber, traz fala de gente (diálogo curto, citação, exagero)." },
];

interface Item { id: string; rotulo: string; ordem_humana: string; entrada: EntradaAvaliacao; post?: PostGerado }
interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const gastoDaTarefa = () => (existsSync(GASTO) ? ler<Gasto[]>(GASTO).filter((g) => g.tarefa.startsWith(TAREFA)).reduce((s, g) => s + g.dolares, 0) : 0);
function anotar(rotulo: string, modelo: string, dolares: number) {
  const lista = existsSync(GASTO) ? ler<Gasto[]>(GASTO) : [];
  lista.push({ tarefa: `${TAREFA}:${rotulo}`, provedor: "anthropic", modelo, dolares: +dolares.toFixed(5), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
}

async function main() {
  const itens = ler<{ itens: Item[] }>(FIXTURE).itens.filter((i) => PECAS.includes(i.id) && i.post);
  const { palavrasDe } = await import("@/lib/qualidade/medidas");
  const { pontuarPost } = await import("@/lib/motor/pontuacao");
  const { dividirLaminas } = await import("@/lib/motor/divisor");
  const { portao } = await import("@/lib/qualidade/portao");
  const { avaliarObjetivo } = await import("@/lib/qualidade/avaliador");
  const corpo = (p: PostGerado) => p.slides.map((s) => palavrasDe(s.texto ?? "").length);
  const resumo = (p: PostGerado, e: EntradaAvaliacao) => ({
    laminas: p.slides.length,
    palavras_de_corpo: corpo(p),
    maior: Math.max(...corpo(p)),
    portao: [...new Set(portao(p).map((r) => r.codigo))],
    nota_codigo: avaliarObjetivo(p, e).nota,
    gancho: p.gancho,
    slides: p.slides.map((s) => ({ titulo: s.titulo, texto: s.texto })),
  });
  if (!process.argv.includes("--real")) {
    for (const i of itens) console.log(`${i.rotulo} (${i.ordem_humana}), antes:`, JSON.stringify(resumo(i.post!, i.entrada).palavras_de_corpo));
    console.log("Plano: 1 reescrita por peça (modelo dos posts) + pontuação + divisor; ~US$ 0,03 por peça. Rode com --real.");
    return;
  }
  const { reescreverPost } = await import("@/lib/motor/ciclo");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const escritor = provedorConfigurado("posts");
  if (!escritor) throw new Error("Sem modelo dos posts (ANTHROPIC_API_KEY).");
  const saida: unknown[] = [];
  for (const i of itens) {
    if (gastoDaTarefa() >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
    const inicio = Date.now();
    const m = await medirCusto(() => reescreverPost(escritor, i.post!, PEDIDOS, { prazoMs: 90_000 }));
    anotar(`reescrever:${i.id}`, escritor.nome, m.dolares);
    const depois = m.valor ? dividirLaminas(pontuarPost(m.valor)) : null;
    const r = { id: i.id, rotulo: i.rotulo, ordem_humana: i.ordem_humana, antes: resumo(i.post!, i.entrada), depois: depois ? resumo(depois, i.entrada) : null, dolares: m.dolares, s: +((Date.now() - inicio) / 1000).toFixed(1) };
    console.log(`${i.rotulo}: corpo por lâmina ${JSON.stringify(r.antes.palavras_de_corpo)} > ${JSON.stringify(r.depois?.palavras_de_corpo ?? "reescrita recusada")}; lâminas ${r.antes.laminas} > ${r.depois?.laminas ?? "-"}; nota de código ${r.antes.nota_codigo} > ${r.depois?.nota_codigo ?? "-"}; US$ ${m.dolares.toFixed(4)}, ${r.s} s`);
    saida.push(r);
  }
  mkdirSync(path.dirname(SAIDA), { recursive: true });
  // Junta com as peças de rodadas anteriores (a última de cada peça vale; a recusada não apaga uma que deu certo).
  const antes = existsSync(SAIDA) ? ler<{ pecas: { id: string; depois: unknown }[] }>(SAIDA).pecas : [];
  const porId = new Map(antes.map((x) => [x.id, x] as const));
  for (const x of saida as { id: string; depois: unknown }[]) if (x.depois || !porId.get(x.id)?.depois) porId.set(x.id, x);
  writeFileSync(SAIDA, JSON.stringify({ em: new Date().toISOString(), gasto_usd: +gastoDaTarefa().toFixed(4), pedidos: PEDIDOS, pecas: [...porId.values()] }, null, 1));
  console.log(`Gasto da prova: US$ ${gastoDaTarefa().toFixed(4)}. Saída: ${path.relative(RAIZ, SAIDA)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
