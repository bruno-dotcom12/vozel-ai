// Teste de modelo dos embeddings da memória (docs/pesquisa/teste-modelo-embeddings.md): voyage-4 (produção) x
// text-embedding-3-small (e o voyage-4-large de bônus), na busca da memória de 6 founders fictícios
// (data/qualidade/founders-ficticios), com 24 consultas escritas antes e o gabarito de cada uma (os itens certos).
// Custo no livro custos_ia como prova. Saída em .teste-modelos/embeddings/.
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelo-embeddings.ts
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

const PASTA = ".teste-modelos/embeddings";

/** Consulta como o motor faz (o assunto do post), com os itens da memória que respondem (índices em `memoria`). */
const CONSULTAS: { founder: string; consulta: string; certos: number[] }[] = [
  { founder: "advocacia", consulta: "por que eu decidi atender só empresas pequenas", certos: [0] },
  { founder: "advocacia", consulta: "quanto sai mais em conta chamar o jurídico antes da encrenca do que depois", certos: [9, 6] },
  { founder: "advocacia", consulta: "o padeiro que leu comigo o acordo com o fornecedor de trigo", certos: [3] },
  { founder: "advocacia", consulta: "como é o começo da minha semana no trabalho", certos: [12] },
  { founder: "agro", consulta: "o produtor que achava que precisava de mais fertilizante, mas o problema era a acidez da terra", certos: [1, 3, 6] },
  { founder: "agro", consulta: "quando o frio fora de hora destruiu as mudas dos clientes", certos: [2] },
  { founder: "agro", consulta: "uma moradora da cidade que queria plantar verduras na varanda", certos: [4] },
  { founder: "agro", consulta: "o que aprendi com meu pai sobre o chão", certos: [13] },
  { founder: "alimentacao", consulta: "a sexta em que o equipamento quebrou e tinha encomenda pra entregar", certos: [1] },
  { founder: "alimentacao", consulta: "por que o nosso produto custa mais que o do supermercado", certos: [10] },
  { founder: "alimentacao", consulta: "o clube por assinatura que cresceu sem propaganda", certos: [6] },
  { founder: "alimentacao", consulta: "como a loja sobreviveu ao isolamento de 2020", certos: [3] },
  { founder: "arquitetura", consulta: "cozinha planejada que ficou quente demais", certos: [1] },
  { founder: "arquitetura", consulta: "projeto pensando na segurança de uma senhora idosa", certos: [5] },
  { founder: "arquitetura", consulta: "por que contratar um profissional em vez de ir direto com o pedreiro", certos: [9] },
  { founder: "arquitetura", consulta: "o dia em que quiseram derrubar uma parede que segurava o prédio", certos: [2] },
  { founder: "consultoria", consulta: "empresa com dinheiro no banco e sem lucro de verdade", certos: [3, 6] },
  { founder: "consultoria", consulta: "o dono que não confiava em ninguém para mexer nas contas", certos: [5] },
  { founder: "consultoria", consulta: "quando o problema do restaurante não era o menu", certos: [2] },
  { founder: "consultoria", consulta: "não tenho tempo para reunião toda semana", certos: [9] },
  { founder: "contabilidade", consulta: "vale a pena continuar no regime simplificado de impostos", certos: [6, 5, 12] },
  { founder: "contabilidade", consulta: "o erro meu que fez um cliente pagar multa", certos: [2] },
  { founder: "contabilidade", consulta: "como ajudei donos de negócio no começo da pandemia", certos: [3] },
  { founder: "contabilidade", consulta: "de onde vêm os nossos clientes novos", certos: [8] },
];

const BRACOS = [
  { id: "voyage-4", provedor: "voyage", modelo: "voyage-4" },
  { id: "text-embedding-3-small", provedor: "openai", modelo: "text-embedding-3-small" },
  { id: "voyage-4-large", provedor: "voyage", modelo: "voyage-4-large" },
];

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const cos = (a: number[], b: number[]) => {
  let p = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { p += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return p / Math.sqrt(na * nb);
};

async function main() {
  carregarEnv();
  const { provedorEmbeddings } = await import("@/lib/memoria/embeddings");
  const { medirCusto } = await import("@/lib/llm/medidor");
  await mkdir(PASTA, { recursive: true });
  // --dificil: os itens de todas as 28 marcas juntos (392); o certo tem de vencer os de outras marcas também.
  const dificil = process.argv.includes("--dificil");
  const { readdirSync } = await import("node:fs");
  const founders = dificil ? readdirSync("data/qualidade/founders-ficticios").filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")) : [...new Set(CONSULTAS.map((c) => c.founder))];
  const memorias: Record<string, string[]> = {};
  for (const f of founders) {
    const m = JSON.parse(await readFile(`data/qualidade/founders-ficticios/${f}.json`, "utf8")).memoria as { texto: string }[] | undefined;
    if (Array.isArray(m)) memorias[f] = m.map((x) => x.texto);
  }
  const docs = Object.keys(memorias).flatMap((f) => memorias[f].map((texto, i) => ({ f, i, texto })));
  console.log(`${Object.keys(memorias).length} marcas, ${docs.length} itens`);

  const saida: Record<string, unknown> = {};
  for (const b of BRACOS) {
    process.env.EMBEDDINGS_PROVIDER = b.provedor;
    process.env.EMBEDDINGS_MODEL = b.modelo;
    const p = provedorEmbeddings();
    if (!p) { console.log(`${b.id}: sem chave, pulando`); continue; }
    const t0 = Date.now();
    const { valor: vd, dolares: d1 } = await medirCusto(() => p.embeddar(docs.map((d) => d.texto), "documento"));
    const { valor: vq, dolares: d2 } = await medirCusto(() => p.embeddar(CONSULTAS.map((c) => c.consulta), "consulta"));
    if (!vd || !vq) { console.log(`${b.id}: falhou`); continue; }
    const ms = Date.now() - t0;
    let hit1 = 0, hit3 = 0, mrr = 0, folga = 0;
    const porConsulta = CONSULTAS.map((c, qi) => {
      const ranking = docs.map((d, di) => ({ d, s: cos(vq[qi], vd[di]) })).filter((x) => dificil || x.d.f === c.founder).sort((a, z) => z.s - a.s);
      const certo = (x: { d: { f: string; i: number } }) => x.d.f === c.founder && c.certos.includes(x.d.i);
      const pos = ranking.findIndex(certo);
      // Folga: similaridade do melhor certo menos a do melhor errado (quanto maior, mais seguro o acerto).
      folga += (ranking.find(certo)?.s ?? 0) - (ranking.find((x) => !certo(x))?.s ?? 0);
      if (pos === 0) hit1++;
      if (pos < 3) hit3++;
      mrr += 1 / (pos + 1);
      return { consulta: c.consulta, certos: c.certos, top3: ranking.slice(0, 3).map((x) => `${x.d.f}:${x.d.i}`), posicao_do_certo: pos + 1 };
    });
    const folgaMedia = Math.round((folga / CONSULTAS.length) * 1000) / 1000;
    saida[b.id] = { hit1, hit3, mrr: Math.round((mrr / CONSULTAS.length) * 1000) / 1000, folga: folgaMedia, usd: d1 + d2, ms, porConsulta };
    console.log(`${b.id}: acerto no 1º ${hit1}/${CONSULTAS.length}, nos 3 primeiros ${hit3}/${CONSULTAS.length}, MRR ${(mrr / CONSULTAS.length).toFixed(3)}, folga ${folgaMedia}, US$ ${(d1 + d2).toFixed(5)}, ${(ms / 1000).toFixed(1)} s`);
  }
  await writeFile(path.join(PASTA, dificil ? "resultado-dificil.json" : "resultado.json"), JSON.stringify(saida, null, 2));
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
