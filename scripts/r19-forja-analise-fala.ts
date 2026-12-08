// Rodada 19, Onda 4 (Forja, SÓ ANÁLISE): experimento descartável. Nada do motor muda. Hipótese: a fala inventada entre aspas nasce do
// campo "dor.pensa" do estrategista, que o pedido do escritor entrega como `o que pensa: "…"` e manda dizer "como a pessoa diria".
// O escritor (Sonnet 5.5, esforço low, como produção) reescreve UM post de uma pauta guardada do banco da prova (as mesmas pautas
// que a Lente mediu em low: data/qualidade/r19/lente/escritor-<pauta>-low.json, o controle, sem gastar de novo). A variante só troca,
// no texto do pedido, o gabarito da dor (v1) e, na v2, também a frase do pensa (de fala para narração em 3ª pessoa).
//
//   npx tsx --tsconfig tsconfig.json scripts/r19-forja-analise-fala.ts --plano
//   npx tsx --tsconfig tsconfig.json scripts/r19-forja-analise-fala.ts --rodar --liberado [--variante v1|v2] [--pautas r16-imobiliario,r16-fintech]
//
// Gasto: forja:analise:* (teto 0,40). O resultado de cada passo fica em data/qualidade/r19/forja-analise/ (retoma sem repetir).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PostGerado } from "@/lib/types";
import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR19, conferirTetoR19, gastoR19 } from "./r19-gasto";

const RAIZ = process.cwd();
const arg = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
const tem = (n: string) => process.argv.includes(n);
const PREFIXO = "forja:analise";
const TETO_USD = 0.4;
const PASTA = path.join(RAIZ, "data/qualidade/r19/forja-analise");
const LENTE = path.join(RAIZ, "data/qualidade/r19/lente");
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

/** O pensa narrado em 3ª pessoa (a v2), feito à mão a partir do pensa original da pauta: o que a pessoa sente, sem ser fala. */
const PENSA_NARRADO: Record<string, string> = {
  "r16-imobiliario": "Quer fechar hoje, com medo de que outra pessoa leve o apartamento.",
  "r16-fintech": "Tem vergonha de cobrar de novo e acha que vai parecer desesperado.",
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function textos(o: unknown): string[] {
  if (typeof o === "string") return [o];
  if (Array.isArray(o)) return o.flatMap(textos);
  if (o && typeof o === "object") return Object.entries(o).filter(([k]) => k !== "retratos").flatMap(([, v]) => textos(v));
  return [];
}
const RE_ASPAS = /[“"]([^”"]{12,})[”"]/g;
const lamina = (p: PostGerado) => p.slides.map((s) => `${s.titulo ?? ""} ${s.texto ?? ""}`.trim());
/** As falas entre aspas das lâminas que as fontes da conta (o founder fictício) não trazem. */
export function falasForaDaFonte(p: PostGerado, fonte: string): string[] {
  const f = norm(fonte);
  return lamina(p).flatMap((t) => [...t.matchAll(RE_ASPAS)].map((m) => m[1].trim())).filter((q) => !f.includes(norm(q)));
}

/** O pedido da variante: o gabarito da dor sem aspas e narrado (v1) e, na v2, o pensa também em 3ª pessoa. */
export function mudarPedido(pedido: string, variante: "v1" | "v2", pensaNarrado?: string): string {
  let novo = pedido.replace("dita como a pessoa diria", "contada por quem narra, sem pôr fala entre aspas");
  novo = novo.replace(/o que pensa: "([^"]*)"/, (_t, x: string) => `o que sente (conte em terceira pessoa, sem aspas): ${variante === "v2" && pensaNarrado ? pensaNarrado : x}`);
  if (novo === pedido) throw new Error("O pedido não tem o gabarito da dor: a variante não mudaria nada.");
  return novo;
}

async function rodar() {
  if (!tem("--liberado")) throw new Error("Sem --liberado: o plano é o --plano.");
  carregarEnv();
  const variante = (arg("--variante") ?? "v1") as "v1" | "v2";
  const ids = (arg("--pautas") ?? "r16-imobiliario,r16-fintech").split(",");
  const { claudeLLM } = await import("@/lib/llm");
  const { rodarMotorComRegras } = await import("@/lib/regras-motor/prova-motor");
  const { bancoProvaSchema } = await import("@/lib/regras-motor/prova");
  const banco = bancoProvaSchema.parse(ler(path.join(RAIZ, "data/qualidade/r17/banco-prova.json")));
  mkdirSync(PASTA, { recursive: true });
  const base = claudeLLM(process.env.ANTHROPIC_API_KEY!, "claude-sonnet-5-5", { timeoutMs: 240_000, maxTokens: 32000, esforco: "low", semPensar: true, pensarNaEscrita: "adaptativo" });
  let primeira = gastoR19(PREFIXO) === 0;
  for (const id of ids) {
    const arquivo = path.join(PASTA, `${id}-${variante}.json`);
    if (existsSync(arquivo)) continue;
    const pauta = banco.pautas.find((p) => p.id === id);
    if (!pauta) throw new Error(`Pauta ${id} fora do banco.`);
    // O cache do sistema (1 hora) custa ~US$ 0,17 na primeira chamada da hora.
    conferirTetoR19(PREFIXO, TETO_USD, primeira ? 0.3 : 0.1);
    primeira = false;
    // O llm embrulhado: igual ao do produto, só com o gabarito da dor mudado no pedido (o prefixo e o sistema ficam).
    const llm = new Proxy(base, {
      get(alvo, prop) {
        if (prop === "gerarComPrefixo") return (s: string, pref: string, ped: string, op?: never) => alvo.gerarComPrefixo!(s, pref, mudarPedido(ped, variante, PENSA_NARRADO[id]), op);
        const v = (alvo as unknown as Record<string | symbol, unknown>)[prop];
        return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(alvo) : v;
      },
    });
    const t0 = Date.now();
    const r = await rodarMotorComRegras(pauta, [], { llm });
    anotarR19(`${PREFIXO}:fala:${variante}:${id}`, "anthropic", "claude-sonnet-5-5", r.dolares);
    writeFileSync(arquivo, `${JSON.stringify({ pauta: id, variante, dolares: r.dolares, ms: Date.now() - t0, post: r.post }, null, 1)}\n`);
    console.log(`${variante} ${id}: US$ ${r.dolares.toFixed(4)}, ${Date.now() - t0} ms`);
  }
  console.log(`Livro: ${PREFIXO} US$ ${gastoR19(PREFIXO).toFixed(4)} de ${TETO_USD}; rodada US$ ${gastoR19().toFixed(3)}.`);
}

function relatorio() {
  const fontes = (nicho: string) => textos(ler(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`))).join(" ");
  for (const id of (arg("--pautas") ?? "r16-imobiliario,r16-fintech").split(",")) {
    const nicho = id.replace(/^r\d+[a-z]?-/, "");
    const pensa = (ler<{ pautas: { id: string; post_original: { dor?: { pensa?: string } } }[] }>(path.join(RAIZ, "data/qualidade/r17/banco-prova.json")).pautas.find((p) => p.id === id)?.post_original.dor?.pensa) ?? "";
    console.log(`\n== ${id}   pensa original: «${pensa}»`);
    const linhas: [string, string][] = [["controle (low, sem mudar)", path.join(LENTE, `escritor-${id}-low.json`)], ["v1 gabarito sem aspas", path.join(PASTA, `${id}-v1.json`)], ["v2 gabarito e pensa narrados", path.join(PASTA, `${id}-v2.json`)]];
    for (const [rotulo, arq] of linhas) {
      if (!existsSync(arq)) continue;
      const post = ler<{ post: PostGerado }>(arq).post;
      const fora = falasForaDaFonte(post, fontes(nicho));
      console.log(`  ${rotulo}: ${fora.length} fala(s) entre aspas fora das fontes ${fora.length ? JSON.stringify(fora) : ""}`);
      console.log(`     gancho: ${post.gancho.replace(/\n/g, " / ")}`);
      post.slides.forEach((s, i) => console.log(`     ${i + 1}. ${`${s.titulo ?? ""} ${s.texto ?? ""}`.trim().replace(/\n/g, " / ").slice(0, 190)}`));
    }
  }
}

if (tem("--plano")) {
  console.log(`Experimento da fala: 2 pautas (imobiliário e fintech) x 1 variante, escritor low. Estimativa ~US$ 0,27 (a primeira chamada da hora escreve o cache, ~0,17). Teto ${PREFIXO} ${TETO_USD}; gasto até agora US$ ${gastoR19(PREFIXO).toFixed(4)}.`);
  console.log("Controle: os textos em low que a Lente guardou das mesmas pautas (sem gastar de novo).");
} else if (tem("--relatorio")) relatorio();
else if (tem("--rodar")) rodar().then(() => relatorio()).catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
else console.log("Use --plano, --rodar --liberado ou --relatorio.");
