// Rodada 15B (E): prova do ciclo do avaliador com posts reais da amostra (as peças da auditoria, com as fontes delas).
// Para cada peça: a pontuação da régua, a nota do avaliador e até 2 voltas de reescrita (a 3ª só com folga), com a nota
// de cada volta, o tempo e o custo. Chamada paga só com --real (decisão do Bruno: nada pago até a pasta de referências);
// sem --real, o script só mostra o que faria.
//
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15b-ciclo.ts                 (plano, sem rede)
//   npx tsx --env-file=.env.local --tsconfig tsconfig.json scripts/r15b-ciclo.ts --real [--pecas id1,id2,id3]
//
// Saída em data/qualidade/r15b/ciclo/prova.json. Cada chamada paga vai para data/qualidade/r15b/gasto.json. Teto: US$ 4
// (o da Forja na 15B, somado ao que ela já gastou).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const FIXTURE = path.join(RAIZ, "src/lib/qualidade/avaliador/__fixtures__/auditoria-10.json");
const PASTA = path.join(RAIZ, "data/qualidade/r15b/ciclo");
const GASTO = path.join(RAIZ, "data/qualidade/r15b/gasto.json");
const TAREFA = "ciclo-forja";
const TETO_USD = 4;
/** Peças padrão: uma das melhores (pets), uma do meio (psicologia) e uma das piores (Vânia). */
const PADRAO = ["r15-ee80e60de3", "r15-fc7a3f51b8", "r15-ab12484e31"];
/** O prazo que o ciclo teria dentro da rota de 300 s (o mesmo teto do motor: cicloDosPosts). */
const PRAZO_CICLO_MS = 150_000;

interface Item { id: string; rotulo: string; ordem_humana: string; entrada: EntradaAvaliacao; post?: PostGerado }
interface Gasto { tarefa: string; provedor: string; modelo: string; dolares: number; em: string }

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;
const arg = (nome: string) => {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const gastoDaTarefa = () => (existsSync(GASTO) ? ler<Gasto[]>(GASTO).filter((g) => g.tarefa.startsWith(TAREFA)).reduce((s, g) => s + g.dolares, 0) : 0);
function anotar(rotulo: string, modelo: string, dolares: number) {
  if (!dolares) return;
  const lista = existsSync(GASTO) ? ler<Gasto[]>(GASTO) : [];
  lista.push({ tarefa: `${TAREFA}:${rotulo}`, provedor: "anthropic", modelo, dolares: +dolares.toFixed(5), em: new Date().toISOString() });
  writeFileSync(GASTO, JSON.stringify(lista, null, 1));
}

async function main() {
  const real = process.argv.includes("--real");
  const ids = arg("--pecas")?.split(",") ?? PADRAO;
  const itens = ler<{ itens: Item[] }>(FIXTURE).itens.filter((i) => ids.includes(i.id) && i.post);
  if (!real) {
    console.log(`Plano (sem rede): ${itens.map((i) => `${i.rotulo} (${i.ordem_humana})`).join(", ")}. Até 2 voltas por peça (3ª com folga), prazo ${PRAZO_CICLO_MS / 1000} s.`);
    console.log("Custo estimado: ~US$ 0,01 por avaliação + ~US$ 0,03 por reescrita; até ~US$ 0,25 nas 3 peças. Rode com --real quando o Maestro liberar.");
    return;
  }
  const { avaliarPost } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/subjetivo");
  const { cicloDoPost, reescreverPost } = await import("@/lib/motor/ciclo");
  const { pontuarPost } = await import("@/lib/motor/pontuacao");
  const { dividirLaminas } = await import("@/lib/motor/divisor");
  const { checarNumeros, numerosDasFontes } = await import("@/lib/motor/checar-numeros");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const escritor = provedorConfigurado("posts");
  if (!escritor) throw new Error("Sem modelo dos posts (ANTHROPIC_API_KEY).");

  const saida: unknown[] = [];
  for (const item of itens) {
    if (gastoDaTarefa() >= TETO_USD) throw new Error(`Teto de US$ ${TETO_USD} atingido.`);
    const fontes = numerosDasFontes(item.entrada.fontes);
    const acabar = (p: PostGerado) => dividirLaminas(pontuarPost(checarNumeros([p], undefined, fontes).posts[0]));
    const voltas: { volta: number; nota: number; reescrever: string[]; s: number }[] = [];
    let k = 0;
    const r = await cicloDoPost(acabar(item.post!), {
      avaliar: async (p) => {
        const inicio = Date.now();
        const a = await avaliarPost(p, item.entrada);
        anotar(`avaliar:${item.id}:${k}`, MODELO_AVALIADOR, a.dolares);
        voltas.push({ volta: k++, nota: a.nota, reescrever: a.reescrever, s: +((Date.now() - inicio) / 1000).toFixed(1) });
        return a;
      },
      reescrever: async (p, pedidos) => {
        const m = await medirCusto(() => reescreverPost(escritor, p, pedidos));
        anotar(`reescrever:${item.id}:${k}`, escritor.nome, m.dolares);
        return m.valor;
      },
      acabar,
      prazoMs: PRAZO_CICLO_MS,
    });
    console.log(`${item.rotulo} (${item.ordem_humana}): ${r.notas.join(" > ")} em ${(r.ms / 1000).toFixed(1)} s${r.post.avaliacao?.aviso ? `; ${r.post.avaliacao.aviso}` : ""}`);
    saida.push({ id: item.id, rotulo: item.rotulo, ordem_humana: item.ordem_humana, notas: r.notas, voltas, ms: r.ms, avaliacao: r.post.avaliacao, gancho_antes: item.post!.gancho, gancho_depois: r.post.gancho, post: r.post });
  }
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(path.join(PASTA, "prova.json"), JSON.stringify({ em: new Date().toISOString(), gasto_ciclo_usd: +gastoDaTarefa().toFixed(4), pecas: saida }, null, 1));
  console.log(`Gasto do ciclo até agora: US$ ${gastoDaTarefa().toFixed(4)}. Saída: ${path.relative(RAIZ, PASTA)}/prova.json`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
