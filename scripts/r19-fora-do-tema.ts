// Rodada 19 (Prisma, Onda 2, decisão do Bruno de 07/10): refazer o voto "fora do tema do nicho" nos posts do radar que a análise de hoje
// descartou SEM explicação, e só trocar se o voto novo acertar mais do que o de hoje na leitura de quem marca (às cegas).
//   --montar              sem IA: lê o radar (só leitura) e grava a amostra EMBARALHADA e sem o voto de hoje (para marcar às cegas);
//                         grava à parte, em segredo.json, o voto de hoje de cada item.
//   --votar --liberado    IA barata (Haiku, lotes de 10): o voto novo de cada item; anota "prisma:fora-do-tema:*" no livro.
//   --comparar            sem IA: acerto do voto de hoje e do novo contra o gabarito (marcado antes do voto novo).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR19, conferirTetoR19, gastoR19 } from "./r19-gasto";

const argv = process.argv;
const tem = (n: string) => argv.includes(n);
const PASTA = path.join(process.cwd(), "data/qualidade/r19/fora-do-tema");
const ARQ = (n: string) => path.join(PASTA, n);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const gravar = (f: string, v: unknown) => {
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(v, null, 1) + "\n");
};

export const TETO_FORA_DO_TEMA_USD = 0.1;

interface Linha {
  post_id: string;
  nicho: string;
  formato: string;
  tipo_conteudo: string | null;
  texto_gancho: string | null;
  por_que: string | null;
  estrutura: unknown;
  serve_de_modelo: boolean;
  tema_do_nicho: boolean | null;
  motivo_nao_modelo: string | null;
}

/** O embaralhamento estável: pela ordem do sha1 do id e de uma semente (o mesmo sorteio em toda rodada). */
const ordem = (id: string) => createHash("sha1").update(`r19-fora-do-tema|${id}`).digest("hex");

async function montar() {
  carregarEnv();
  const { clienteRadar } = await import("@/lib/radar/analise-banco");
  const c = clienteRadar();
  const campos = "post_id, nicho, formato, tipo_conteudo, texto_gancho, por_que, estrutura, serve_de_modelo, tema_do_nicho, motivo_nao_modelo";
  const base = () => c.from("nicho_analises").select(campos).eq("status", "ok").neq("formato", "video").limit(1000);
  const porOrdem = (xs: Linha[]) => xs.sort((a, b) => ordem(a.post_id).localeCompare(ordem(b.post_id)));
  const ler1 = async (consulta: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await consulta;
    if (error) throw new Error(error.message);
    return data as Linha[];
  };
  // Os 41: descartados por tema, sem nenhuma explicação, de tipo que costuma virar modelo.
  const alvos = porOrdem(await ler1(base().eq("serve_de_modelo", false).eq("motivo_nao_modelo", "Fora do tema do nicho").in("tipo_conteudo", ["educativo", "opiniao", "historia", "bastidor"])));
  // Controle 1: fora do tema COM explicação (política, celebridade, viagem...): o voto de hoje está certo e o novo não pode virar.
  const foraComMotivo = porOrdem(await ler1(base().eq("serve_de_modelo", false).like("motivo_nao_modelo", "Fora do tema do nicho: %"))).slice(0, 10);
  // Controle 2: dentro do tema e modelo hoje: o novo não pode derrubar.
  const dentro = porOrdem(await ler1(base().eq("serve_de_modelo", true).eq("tema_do_nicho", true))).slice(0, 10);
  const todos = [...alvos.map((x) => ({ ...x, grupo: "alvo" })), ...foraComMotivo.map((x) => ({ ...x, grupo: "controle_fora" })), ...dentro.map((x) => ({ ...x, grupo: "controle_dentro" }))];
  const embaralhados = todos.sort((a, b) => ordem(a.post_id).localeCompare(ordem(b.post_id)));
  const itens = embaralhados.map((x, i) => ({ id: `t${String(i + 1).padStart(2, "0")}`, post_id: x.post_id, nicho: x.nicho, formato: x.formato, tipo_conteudo: x.tipo_conteudo, gancho: x.texto_gancho, por_que: x.por_que, estrutura: Array.isArray(x.estrutura) ? (x.estrutura as unknown[]).slice(0, 8) : [] }));
  gravar(ARQ("amostra.json"), itens);
  gravar(ARQ("segredo.json"), embaralhados.map((x, i) => ({ id: `t${String(i + 1).padStart(2, "0")}`, grupo: (x as Linha & { grupo: string }).grupo, voto_de_hoje: x.tema_do_nicho === true && x.serve_de_modelo, motivo_de_hoje: x.motivo_nao_modelo })));
  console.log(`amostra: ${alvos.length} alvos, ${foraComMotivo.length} controles fora, ${dentro.length} controles dentro = ${itens.length} itens.`);
}

/** O voto novo, em lotes de 10 na ordem embaralhada da amostra (Haiku do ambiente); para sozinho no teto. */
async function votar() {
  if (!tem("--liberado")) throw new Error("O voto novo gasta (IA barata): rode com --liberado quando o Maestro autorizar.");
  carregarEnv();
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { SISTEMA_TEMA_DO_NICHO, lerVotosDoTema, montarPedidoDoTema } = await import("@/lib/radar/tema-do-nicho");
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem chave da Anthropic.");
  const amostra = ler<{ id: string; nicho: string; formato: string; tipo_conteudo: string | null; gancho: string | null; por_que: string | null; estrutura: unknown[] }[]>(ARQ("amostra.json"));
  if (!existsSync(ARQ("gabarito.json"))) throw new Error("Marque o gabarito antes de rodar o voto novo (gabarito.json).");
  const votos: Record<string, { dentro: boolean; motivo: string }> = {};
  const brutas: string[] = [];
  let total = 0;
  for (let i = 0; i < amostra.length; i += 10) {
    conferirTetoR19("prisma:fora-do-tema", TETO_FORA_DO_TEMA_USD, 0.02);
    const lote = amostra.slice(i, i + 10);
    const m = await medirCusto(() => llm.gerar(SISTEMA_TEMA_DO_NICHO, montarPedidoDoTema(lote)));
    total += m.dolares;
    anotarR19(`prisma:fora-do-tema:votar:${i / 10 + 1}`, "anthropic", llm.nome, m.dolares);
    brutas.push(m.valor);
    for (const [id, v] of lerVotosDoTema(m.valor)) votos[id] = v;
    console.log(`lote ${i / 10 + 1}: ${lote.length} posts, ${[...lerVotosDoTema(m.valor)].length} votos lidos, US$ ${m.dolares.toFixed(4)}`);
  }
  gravar(ARQ("votos-novos.json"), { modelo: llm.nome, custo_usd: Math.round(total * 1e5) / 1e5, votos, brutas });
  console.log(`votos: ${Object.keys(votos).length} de ${amostra.length}; custo US$ ${total.toFixed(4)}; gasto da etapa US$ ${gastoR19("prisma:fora-do-tema").toFixed(4)} de ${TETO_FORA_DO_TEMA_USD}`);
}

/** O acerto do voto de hoje e do novo contra o gabarito (os "dúvida" ficam fora da conta; voto novo ausente conta como erro). */
function comparar() {
  const gab = ler<{ rotulos: Record<string, "dentro" | "fora" | "duvida"> }>(ARQ("gabarito.json")).rotulos;
  const seg = ler<{ id: string; grupo: string; voto_de_hoje: boolean }[]>(ARQ("segredo.json"));
  const novos = ler<{ votos: Record<string, { dentro: boolean; motivo: string }> }>(ARQ("votos-novos.json")).votos;
  const linhas = seg.filter((x) => gab[x.id] === "dentro" || gab[x.id] === "fora");
  const certo = (voto: boolean | undefined, rot: string) => voto !== undefined && (voto ? "dentro" : "fora") === rot;
  const medida = (filtro: (x: (typeof seg)[number]) => boolean) => {
    const xs = linhas.filter(filtro);
    const hoje = xs.filter((x) => certo(x.voto_de_hoje, gab[x.id])).length;
    const novo = xs.filter((x) => certo(novos[x.id]?.dentro, gab[x.id])).length;
    return { itens: xs.length, hoje, novo };
  };
  const mostra = (nome: string, m: { itens: number; hoje: number; novo: number }) =>
    console.log(`${nome.padEnd(34)} ${String(m.itens).padStart(3)} itens | hoje acerta ${String(m.hoje).padStart(3)} (${Math.round((100 * m.hoje) / Math.max(1, m.itens))}%) | novo acerta ${String(m.novo).padStart(3)} (${Math.round((100 * m.novo) / Math.max(1, m.itens))}%)`);
  const geral = medida(() => true);
  mostra("TUDO (dúvidas fora da conta)", geral);
  for (const g of ["alvo", "controle_fora", "controle_dentro"]) mostra(`  ${g}`, medida((x) => x.grupo === g));
  mostra("  marcados 'dentro' por mim", medida((x) => gab[x.id] === "dentro"));
  mostra("  marcados 'fora' por mim", medida((x) => gab[x.id] === "fora"));
  const semVoto = seg.filter((x) => !novos[x.id]).length;
  console.log(`itens sem voto novo: ${semVoto}; dúvidas fora da conta: ${seg.filter((x) => gab[x.id] === "duvida").length}`);
  const amostra = ler<{ id: string; nicho: string; gancho: string | null }[]>(ARQ("amostra.json"));
  console.log("\nOnde o voto novo e o gabarito divergem:");
  for (const x of linhas) {
    const n = novos[x.id];
    if (!certo(n?.dentro, gab[x.id])) {
      const a = amostra.find((y) => y.id === x.id)!;
      console.log(`  ${x.id} [${x.grupo}] meu: ${gab[x.id]} | hoje: ${x.voto_de_hoje ? "dentro" : "fora"} | novo: ${n ? (n.dentro ? "dentro" : "fora") : "SEM VOTO"} (${n?.motivo ?? ""}) | ${a.nicho}: "${(a.gancho ?? "").slice(0, 70)}"`);
    }
  }
  const falsosDentro = (v: (x: (typeof seg)[number]) => boolean | undefined) => linhas.filter((x) => gab[x.id] === "fora" && v(x)).length;
  const hojeFd = falsosDentro((x) => x.voto_de_hoje);
  const novoFd = falsosDentro((x) => novos[x.id]?.dentro);
  console.log(`\nfalsos 'dentro' (o que eu marquei 'fora' e o voto aprovou): hoje ${hojeFd}, novo ${novoFd}`);
  const troca = geral.novo > geral.hoje && novoFd <= hojeFd + 3;
  console.log(`REGRA: trocar só se o novo acertar mais (${geral.novo} contra ${geral.hoje}) sem aprovar bem mais do que é fora (limite: hoje + 3): ${troca ? "TROCA" : "NÃO TROCA"}`);
  gravar(ARQ("resultado.json"), { geral, por_grupo: Object.fromEntries(["alvo", "controle_fora", "controle_dentro"].map((g) => [g, medida((x) => x.grupo === g)])), sem_voto: semVoto, falsos_dentro: { hoje: hojeFd, novo: novoFd }, troca });
}

if (/r19-fora-do-tema\.ts$/.test(argv[1] ?? "")) {
  (tem("--montar") ? montar() : tem("--votar") ? votar() : tem("--comparar") ? Promise.resolve(comparar()) : Promise.reject(new Error("Use --montar, --votar --liberado ou --comparar."))).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
