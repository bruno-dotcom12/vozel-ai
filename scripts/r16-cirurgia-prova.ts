// Rodada 16 (pedido do conserto cirúrgico, Forja): a prova do conserto cirúrgico nas 2 peças da prova de texto (pets e
// fitness), sem gerar pauta nova. Para cada peça: os alvos pelos gatilhos (o avaliador da prova, com as respostas, e o
// portão de código), a reescrita só das lâminas citadas, o avaliador de novo (só o texto) e a decisão. Mais a prevenção:
// o gancho da fitness pelo avaliador de ganchos com o alvo do humor. Grava data/qualidade/r16/prova-texto/cirurgia.md e
// cirurgia.json. Teto: conferirTetoR16("forja", 3, reserva); gasto anotado como "forja:cirurgico:...".
//
//   npx tsx --tsconfig tsconfig.json scripts/r16-cirurgia-prova.ts
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR16, conferirTetoR16, gastoR16 } from "./r16-gasto";
import { carregarEnv } from "./r13-auditoria-cadeia";
import type { PostGerado } from "@/lib/types";
import type { EntradaAvaliacao, ResultadoAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/r16/prova-texto");
const TETO = 3;
const RESERVA = 0.12;
const ler = <T,>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;

/** Os dados do founder fictício como fontes do avaliador (o mesmo da prova de texto). */
function entrada(nicho: string): EntradaAvaliacao {
  const f = ler<Record<string, unknown> & { founder: Record<string, unknown>; objetivos: string[] }>(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`));
  const { retratos: _r, ...resto } = f as Record<string, unknown>;
  const { aparencia: _a, ...dono } = f.founder;
  void [_r, _a];
  const obj: Record<string, string> = { autoridade_founder: "ser referência no assunto", gerar_clientes: "gerar clientes" };
  return { fontes: [JSON.stringify({ ...resto, founder: dono })], arquetipos_recentes: [], nicho, regionalismo: null, objetivo: f.objetivos.map((o) => obj[o] ?? o).join(" e ") };
}

async function main() {
  carregarEnv();
  const { cirurgiaDoPost, alvosDaCirurgia } = await import("@/lib/motor/cirurgia");
  const { avaliarPost, avaliarGanchos } = await import("@/lib/qualidade/avaliador");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const { portaoR16 } = await import("@/lib/qualidade/portao-r16");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { comOrigemDoCaso } = await import("@/lib/motor/origem-caso");
  const { dividirLaminas } = await import("@/lib/motor/divisor");
  const { pontuarPost } = await import("@/lib/motor/pontuacao");
  const llm = provedorConfigurado("posts");
  if (!llm) throw new Error("Sem o modelo dos posts (ANTHROPIC_API_KEY).");
  const prova = ler<{ pecas: { nicho: string; avaliador: { nota: number; criterios: Record<string, number>; portao: { regra: string; motivo: string }[]; respostas: { id: string; r: string; motivo: string }[] } }[] }>(path.join(PASTA, "prova.json"));
  const saida: Record<string, unknown>[] = [];
  const md: string[] = ["# Conserto cirúrgico nas 2 peças da prova de texto (R16)", "", "Gerado por scripts/r16-cirurgia-prova.ts. Antes: a peça da prova (a nota do avaliador só com o texto). Depois: as lâminas que a cirurgia reescreveu, o avaliador de novo e a decisão.", ""];
  // Decisão do Bruno (06/10): a causa de 29 palavras da prova (a melhor volta do pets), reescrita só na lâmina da causa
  // pela regra nova da causa curta (uma chamada, sem avaliação), para medir se ela desce a 20.
  if (process.argv.includes("--causa29")) {
    const { reescreverAlvos } = await import("@/lib/motor/cirurgia");
    const { palavrasDaLamina } = await import("@/lib/motor/regua");
    const pets = ler<{ analise: { posts: PostGerado[]; brand: { nome: string } } }>(path.join(PASTA, "pautas", "pets.json")).analise;
    const causa29 = { titulo: "Era a correria no calor que o deixava assim", texto: "Com muito cachorro correndo junto, ele perdia a paciência\nNo grupo menor, com pausa antes do meio-dia, nunca mais mordeu.", papel: "causa" as const };
    const base = { ...pets.posts[0], slides: pets.posts[0].slides.map((x, k) => (k === 2 ? causa29 : x)) } as PostGerado;
    const ctx = { marca: { nome: pets.brand.nome } };
    const alvos = alvosDaCirurgia(base, { nota: 0, criterios: {} as ResultadoAvaliacao["criterios"], descontos: [], zerado: false, reescrever: [], portao: [], dolares: 0 }, portaoR16(base, ctx).filter((c) => c.codigo === "causa-longa"))!;
    conferirTetoR16("forja", TETO, 0.02);
    const c = await medirCusto(() => reescreverAlvos(llm, base, alvos));
    anotarR16("forja:cirurgico:causa29", "anthropic", "claude-sonnet-5-5", c.dolares);
    const nova = c.valor?.slides[2];
    md.push("## A causa de 29 palavras da prova, só ela, pela regra nova", "", `- Antes (${palavrasDaLamina(causa29)} palavras): **${causa29.titulo}** ${causa29.texto.replace(/\n/g, " / ")}`, nova ? `- Depois (${palavrasDaLamina(nova)} palavras): **${nova.titulo}** ${nova.texto.replace(/\n/g, " / ")}` : "- Depois: a reescrita não voltou", `- Código depois: ${c.valor ? portaoR16(c.valor, ctx).map((r) => r.codigo).join(", ") || "nada" : "-"}. Custo US$ ${c.dolares.toFixed(4)}.`, "");
  }
  const so = process.argv.includes("--so") ? process.argv[process.argv.indexOf("--so") + 1].split(",") : ["pets", "fitness"];
  for (const nicho of so) {
    const pauta = ler<{ analise: { posts: PostGerado[]; brand: { nome: string } } }>(path.join(PASTA, "pautas", `${nicho}.json`)).analise;
    const f = ler<{ memoria: { tipo: string; texto: string }[] }>(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`));
    const itens = f.memoria.map((m, i) => ({ id: `${nicho}-m${i + 1}`, tipo: m.tipo, texto: m.texto }));
    const original = pauta.posts[0] as PostGerado & { origem_caso?: { memoria_id: string } };
    const post = comOrigemDoCaso(original as PostGerado & { memoria_usada?: string[] }, itens) as PostGerado & { origem_caso?: { memoria_id: string; trecho: string } };
    const a = prova.pecas.find((p) => p.nicho === nicho)!.avaliador;
    const antes: ResultadoAvaliacao = { nota: a.nota, criterios: a.criterios as ResultadoAvaliacao["criterios"], descontos: [], zerado: false, reescrever: [], portao: a.portao as ResultadoAvaliacao["portao"], dolares: 0, respostas: a.respostas as ResultadoAvaliacao["respostas"] };
    const ctx = { marca: { nome: pauta.brand.nome } };
    const alvos = alvosDaCirurgia(post, antes, portaoR16(post, ctx));
    conferirTetoR16("forja", TETO, RESERVA);
    const m = await medirCusto(() => cirurgiaDoPost(post, antes, { llm, avaliar: (y) => avaliarPost(y, entrada(nicho)), codigos: (y) => portaoR16(y, ctx), acabar: (y) => dividirLaminas(pontuarPost(y)), prazoMs: 60_000 }));
    anotarR16(`forja:cirurgico:${nicho}`, "anthropic", `claude-sonnet-5-5 + ${MODELO_AVALIADOR}`, m.dolares);
    const { registro, candidato } = m.valor;
    const depois = candidato?.post ?? m.valor.post;
    const rDepois = candidato?.r ?? m.valor.r;
    // O depois que o avaliador viu (a versão reescrita), mesmo quando ficou o original.
    md.push(`## ${nicho}`, "");
    md.push(`**Origem do caso:** antes ${original.origem_caso?.memoria_id ?? "nenhuma"}, depois ${post.origem_caso?.memoria_id ?? "nenhuma"}${post.origem_caso ? ` ("${post.origem_caso.trecho.slice(0, 120)}…")` : ""}.`, "");
    md.push(`**Gatilhos:** ${alvos?.gatilhos.map((g) => g.id).join(", ") ?? "nenhum"}. **Alvos:** lâminas ${alvos?.laminas.map((k) => k + 1).join(", ") ?? "-"}${alvos?.legenda ? " e a legenda" : ""}.`, "");
    md.push(`**Antes:** nota ${antes.nota}; portão ${antes.portao.map((p) => p.regra).join(", ") || "fechado"}; U7 ${antes.respostas?.find((x) => x.id === "U7")?.r}, H11 ${antes.respostas?.find((x) => x.id === "H11")?.r}, H12 ${antes.respostas?.find((x) => x.id === "H12")?.r}; código ${portaoR16(post, ctx).map((r) => r.codigo).join(", ") || "nada"}.`, "");
    md.push(`**Depois:** ${registro?.nota_depois === null || !registro ? "a reescrita não voltou (o original fica)" : `nota ${registro.nota_depois}; portão ${rDepois.portao.map((p) => p.regra).join(", ") || "fechado"}; U7 ${rDepois.respostas?.find((x) => x.id === "U7")?.r}, H11 ${rDepois.respostas?.find((x) => x.id === "H11")?.r}, H12 ${rDepois.respostas?.find((x) => x.id === "H12")?.r}; código ${portaoR16(depois, ctx).map((r) => r.codigo).join(", ") || "nada"}`}. **Decisão:** ${registro?.trocou ? "trocou" : `ficou o original${registro?.abertos?.length ? ` (abertos: ${registro.abertos.join(", ")})` : ""}`}. Custo US$ ${m.dolares.toFixed(4)}.`, "");
    saida.push({ nicho, gatilhos: alvos?.gatilhos ?? [], laminas: alvos?.laminas ?? [], legenda: alvos?.legenda ?? false, antes: { nota: antes.nota, portao: antes.portao, slides: post.slides, legenda: post.legendas?.instagram }, depois: { nota: rDepois.nota, portao: rDepois.portao, respostas: rDepois.respostas, slides: depois.slides, legenda: depois.legendas?.instagram }, registro, dolares: m.dolares });
    // O antes e o depois das lâminas mexidas (o depois é a versão reescrita, mesmo quando ficou o original).
    // A continuação aparece sem o título (opção A): só o corpo.
    const lamina = (s: PostGerado["slides"][number]) => s.continua ? `[continuação] ${(s.texto ?? "").replace(/\n/g, " / ")}` : `${s.papel === "causa" ? "[a causa] " : ""}**${s.titulo ?? ""}** ${(s.texto ?? "").replace(/\n/g, " / ")}`;
    md.push("Antes (todas as lâminas; as alvo marcadas com *):", "", ...post.slides.map((s, k) => `${k + 1}.${alvos?.laminas.includes(k) ? "*" : ""} ${lamina(s)}`), "");
    // O depois inteiro: o divisor pode repartir uma lâmina reescrita, e a numeração muda.
    if (candidato) md.push("Depois (a versão reescrita, já com a pontuação e o divisor):", "", ...depois.slides.map((s, k) => `${k + 1}. ${lamina(s)}`), "");
    if (alvos?.legenda && candidato) md.push("", "Legenda antes:", "", ...(post.legendas?.instagram ?? "").split("\n").map((l) => `> ${l}`), "", "Legenda depois:", "", ...(depois.legendas?.instagram ?? "").split("\n").map((l) => `> ${l}`));
    md.push("");
  }
  // A prevenção: o gancho da fitness da prova e uma alternativa do mesmo arquétipo, pelo avaliador de ganchos.
  if (process.argv.includes("--sem-prevencao")) {
    writeFileSync(path.join(PASTA, process.argv.includes("--saida") ? process.argv[process.argv.indexOf("--saida") + 1] : "cirurgia.md"), md.join("\n") + "\n");
    writeFileSync(path.join(PASTA, "cirurgia-volta2.json"), JSON.stringify({ gerado_em: new Date().toISOString(), pecas: saida }, null, 1));
    return console.log(md.join("\n"));
  }
  conferirTetoR16("forja", TETO, 0.02);
  const g = await medirCusto(() => avaliarGanchos([
    { texto: "Terceiro mês de academia: você na esteira, fingindo saber o resto", arquetipo: "cena_do_grupo" },
    { texto: "Terceiro mês de academia e ninguém te mostrou o aparelho ainda", arquetipo: "cena_do_grupo" },
  ], entrada("fitness")));
  anotarR16("forja:cirurgico:prevencao-ganchos", "anthropic", MODELO_AVALIADOR, g.dolares);
  md.push("## Prevenção: o avaliador dos ganchos com o alvo do humor", "", ...g.valor.map((x) => `- "${x.texto}": nota ${x.nota}/25, ${x.ri_do_cliente ? "**ri do cliente: o ciclo troca**" : "não ri do cliente"}`), "", `Custo US$ ${g.dolares.toFixed(4)}. Forja na R16: US$ ${gastoR16("forja").toFixed(3)}.`);
  writeFileSync(path.join(PASTA, "cirurgia.md"), md.join("\n") + "\n");
  writeFileSync(path.join(PASTA, "cirurgia.json"), JSON.stringify({ gerado_em: new Date().toISOString(), pecas: saida, prevencao: g.valor }, null, 1));
  console.log(md.join("\n"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
