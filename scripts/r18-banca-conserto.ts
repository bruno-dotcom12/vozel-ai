// Rodada 18, Fase 2 (Prisma, parte 2): a banca cega do conserto da Forja. Para cada pauta do banco fixo (data/qualidade/r17/banco-prova.json):
//   1. um RASCUNHO só (o motor escreve o post, só texto, a partir do briefing guardado: o mesmo da prova da R17);
//   2. o caminho de HOJE (a árvore da rodada-18 antes do conserto: avaliador, ciclo e cirurgia) e o caminho com o CONSERTO da Forja e a
//      calibração (a árvore r18-motor com a rodada-18 por cima, AVALIADOR_CALIBRADO=1), os dois a partir desse rascunho, na configuração
//      de produção (CICLO_VOLTAS=0: o laço de reescrita não roda; a cirurgia, ligada); cada caminho roda NA SUA ÁRVORE (cwd);
//   3. o juiz às cegas (compararPosts: duas ordens, vitória só quando as duas concordam) lê os dois posts finais. Só vai ao ar se ganhar ou
//      empatar nas três pautas. Se os dois posts finais são idênticos (a cirurgia não trocou em nenhum lado), é empate sem gastar o juiz.
//
//   (na árvore que escreve o rascunho)  --rascunho <pauta>
//   (na árvore de hoje, ../r18-base)   --caminho hoje <pauta>
//   (na árvore do conserto, ../r18-banca, com AVALIADOR_CALIBRADO=1)   --caminho conserto <pauta>
//   (em qualquer árvore)  --julgar [--pautas a,b,c]      e      --plano
// O escritor roda sem raciocínio (como a prova da R17), nos dois lados, para a banca caber no custo. Gasto anotado como
// "prisma:banca:<etapa>:<pauta>" no livro da R18 (que é um só para todas as árvores).
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";
import type { PostGerado } from "@/lib/types";
import type { EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";

const RAIZ = process.cwd();
/** Uma pasta só para as três árvores (o rascunho é o mesmo dos dois lados): R18_BANCA_PASTA, ou a da árvore atual. */
const PASTA = process.env.R18_BANCA_PASTA ?? path.join(RAIZ, "data/qualidade/r18/banca");
/** As pautas da banca: três formatos e três nichos, do banco fixo. */
export const PAUTAS_DA_BANCA = ["r16-pets", "r16-fintech", "r15c-fitness-vaga13"];
const GASTO_ANTES_DA_FASE = 0.4257;
/** US$ 1,80 do pedido, mais a autorização do Maestro de 07/10 (até 2,05) por causa do conserto final da Forja, que chegou depois das primeiras rodadas. */
const TETO_DA_FASE = 2.05;
/** Teto da banca (o pedido: ~US$ 1,00, mais o refazer do lado do conserto); o da fase vale por cima. */
const TETO_DA_BANCA = Number(process.env.R18_BANCA_TETO ?? 1.3);
/** O nome da banca no livro (prisma:<rótulo>:...): "banca" na primeira, "banca2" na segunda (R18_BANCA_ROTULO). */
const ROTULO = process.env.R18_BANCA_ROTULO ?? "banca";
/** O teto da Prisma na rodada (o guarda da fase, a menos que R18_TETO_PRISMA diga outro: na banca nova, o da rodada, US$ 3,50). */
const TETO_PRISMA = Number(process.env.R18_TETO_PRISMA ?? GASTO_ANTES_DA_FASE + TETO_DA_FASE);
const arg = (nome: string) => (process.argv.includes(nome) ? process.argv[process.argv.indexOf(nome) + 1] : undefined);
const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

const rascunhoDe = (id: string) => path.join(PASTA, `rascunho-${id}.json`);
const caminhoDe = (tipo: string, id: string) => path.join(PASTA, `caminho-${tipo}-${id}.json`);

async function pautaDoBanco(id: string) {
  const { bancoProvaSchema } = await import("@/lib/regras-motor/prova");
  const banco = bancoProvaSchema.parse(ler(path.join(RAIZ, "data/qualidade/r17/banco-prova.json")));
  const pauta = banco.pautas.find((p) => p.id === id);
  if (!pauta) throw new Error(`Pauta ${id} fora do banco.`);
  return pauta;
}

function confere(reserva: number) {
  conferirTetoR18(`prisma:${ROTULO}`, TETO_DA_BANCA, reserva);
  conferirTetoR18("prisma", TETO_PRISMA, reserva);
}

// ---------- 1. O rascunho ----------

async function rascunho(id: string) {
  mkdirSync(PASTA, { recursive: true });
  if (existsSync(rascunhoDe(id))) return console.log(`Rascunho ${id} já existe.`);
  const { rodarMotorComRegras } = await import("@/lib/regras-motor/prova-motor");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  void MODELO_AVALIADOR;
  confere(0.17);
  const r = await rodarMotorComRegras(await pautaDoBanco(id), []);
  anotarR18(`prisma:${ROTULO}:rascunho:${id}`, "anthropic", "claude-sonnet-5-5", r.dolares);
  writeFileSync(rascunhoDe(id), JSON.stringify({ pauta: id, dolares: r.dolares, post: r.post }, null, 1));
  console.log(`Rascunho ${id}: US$ ${r.dolares.toFixed(4)}; ${r.post.slides.length} lâminas; gancho: ${r.post.gancho.replace(/\n/g, " / ")}`);
}

// ---------- 2. Um caminho ----------

const founderDe = (nicho: string) => ler<Record<string, unknown> & { founder: Record<string, unknown> & { nome?: string }; empresa: { nome: string }; objetivos: string[]; estilo?: { palavras_que_usa?: string[] }; memoria?: { texto: string }[] }>(path.join(RAIZ, `data/qualidade/founders-ficticios/${nicho}.json`));

/** A entrada do avaliador como na Fase 1 (os dados do founder fictício como fontes); sem regra ligada (os dois lados iguais). */
function entradaDe(nicho: string): EntradaAvaliacao {
  const f = founderDe(nicho);
  const { retratos: _r, ...resto } = f as Record<string, unknown>;
  const { aparencia: _a, ...founder } = f.founder as Record<string, unknown>;
  const regional = (f.estilo?.palavras_que_usa ?? []).filter((w) => ["tchê", "tche", "bah", "tri", "guri", "guria", "piá", "oxe", "oxente", "uai"].includes(w.toLowerCase()));
  const obj: Record<string, string> = { autoridade_founder: "ser referência no assunto", gerar_clientes: "gerar clientes" };
  return { fontes: [JSON.stringify({ ...resto, founder })], arquetipos_recentes: [], nicho, regionalismo: regional.length ? `fala regional da marca (${regional.join(", ")})` : null, objetivo: f.objetivos.map((o) => obj[o] ?? o).join(" e ") };
}

async function contextoDoPortao(nicho: string) {
  const { conselhoDoNicho } = await import("@/lib/motor/guarda-nicho");
  const f = founderDe(nicho);
  const e = entradaDe(nicho);
  return { nicho, conselho: conselhoDoNicho(nicho), marca: { nome: f.empresa.nome }, ignorar: [f.founder.nome, f.empresa.nome].filter((x): x is string => !!x), fontes: e.fontes.join("\n"), regionalismo: e.regionalismo, idsDaMemoria: new Set((f.memoria ?? []).map((_, i) => `${nicho}-m${i + 1}`)) };
}

const commitDaArvore = () => execSync("git rev-parse --short HEAD", { cwd: RAIZ, encoding: "utf8" }).trim();

async function caminho(tipo: "hoje" | "conserto", id: string) {
  mkdirSync(PASTA, { recursive: true });
  if (existsSync(caminhoDe(tipo, id))) return console.log(`Caminho ${tipo}/${id} já existe.`);
  if (!existsSync(rascunhoDe(id))) throw new Error(`Sem rascunho de ${id}: rode --rascunho primeiro.`);
  // A configuração de produção (combinada com a Forja: CICLO_VOLTAS=0, cirurgia ligada) e a chave da calibração de cada lado.
  process.env.CICLO_VOLTAS = "0";
  delete process.env.CIRURGIA;
  process.env.ANTHROPIC_PENSAR_ESCRITA = "0";
  const calibrado = process.env.AVALIADOR_CALIBRADO === "1";
  if (tipo === "conserto" && !calibrado && process.env.R18_SEM_CALIBRACAO !== "1") throw new Error("O caminho do conserto roda com AVALIADOR_CALIBRADO=1 (ou R18_SEM_CALIBRACAO=1, o braço extra sem a calibração).");
  if (tipo === "hoje" && calibrado) throw new Error("O caminho de hoje roda sem AVALIADOR_CALIBRADO.");

  const { avaliarPost } = await import("@/lib/qualidade/avaliador");
  const { cicloDoPost, reescreverPost } = await import("@/lib/motor/ciclo");
  const { cirurgiaDoPost } = await import("@/lib/motor/cirurgia");
  const portaoMod = await import("@/lib/qualidade/portao");
  const { portaoR16 } = await import("@/lib/qualidade/portao-r16");
  const { ortografia } = await import("@/lib/qualidade/portao-consertos");
  const { trocarNoPost } = await import("@/lib/motor/campos-visiveis");
  const { semJargao } = await import("@/lib/motor/acabamento");
  const { pontuarPost } = await import("@/lib/motor/pontuacao");
  const { dividirLaminas } = await import("@/lib/motor/divisor");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");

  const pauta = await pautaDoBanco(id);
  const { post } = ler<{ post: PostGerado }>(rascunhoDe(id));
  const escritor = provedorConfigurado("posts");
  if (!escritor) throw new Error("Sem chave para o escritor.");
  const entrada = entradaDe(pauta.nicho);
  const ctx = await contextoDoPortao(pauta.nicho);
  // O engine, no conserto da Forja, soma os códigos do gancho ao portão da cirurgia (codigosDeGancho); a árvore de hoje não os tem.
  const codigosDeGancho = (portaoMod as { codigosDeGancho?: (p: PostGerado) => ReturnType<typeof portaoR16> }).codigosDeGancho;
  const codigos = (y: PostGerado) => [...portaoR16(y, ctx), ...(codigosDeGancho ? codigosDeGancho(y) : [])];
  // O acabamento do engine sem as checagens de origem dos números e de IA (os dois lados iguais).
  const acabar = (y: PostGerado) => dividirLaminas(pontuarPost(ortografia(trocarNoPost(y, semJargao))));
  const avaliar = (y: PostGerado) => avaliarPost(y, entrada);

  // A reserva padrão é folgada (o pior caso); R18_RESERVA a baixa quando se sabe que a etapa custa menos (a medida: ~US$ 0,10 por caminho).
  confere(Number(process.env.R18_RESERVA ?? 0.2));
  const inicio = Date.now();
  const m = await medirCusto(() =>
    cicloDoPost(post, {
      avaliar,
      reescrever: (x, pedidos) => reescreverPost(escritor, x, pedidos, { prazoMs: 40_000, regras: [] }),
      voltas: 0,
      terceiraSeSobrarMs: Infinity,
      acabar,
      cirurgia: (x, rx) => cirurgiaDoPost(x, rx, { llm: escritor, avaliar, codigos, acabar, prazoMs: 40_000, regras: [] }),
      prazoMs: 150_000,
    }),
  );
  const r = m.valor;
  anotarR18(`prisma:${ROTULO}:${tipo}:${id}`, "anthropic", "claude-sonnet-5-5", m.dolares);
  const registro = (r.post as PostGerado & { cirurgia?: unknown }).cirurgia ?? null;
  const av = (r.post as PostGerado & { avaliacao?: { nota: number; portao?: { regra: string }[] } }).avaliacao;
  writeFileSync(
    caminhoDe(tipo, id),
    JSON.stringify({ tipo, pauta: id, arvore: commitDaArvore(), config: { AVALIADOR_CALIBRADO: process.env.AVALIADOR_CALIBRADO ?? null, CICLO_VOLTAS: process.env.CICLO_VOLTAS, codigosDeGancho: !!codigosDeGancho }, notas: r.notas, nota_final: av?.nota ?? r.notas.at(-1), portao_final: (av?.portao ?? []).map((q) => q.regra), cirurgia: registro, dolares: m.dolares, ms: Date.now() - inicio, post: r.post }, null, 1),
  );
  const c = registro as { trocou?: boolean; gatilhos?: string[]; fechados?: string[]; abertos?: string[] } | null;
  console.log(`${tipo}/${id}: notas ${r.notas.join(" > ")}; cirurgia ${c ? `${c.trocou ? "TROCOU" : "ficou o original"} (gatilhos ${c.gatilhos?.join(",")}; fechados ${c.fechados?.join(",") || "-"}; abertos ${c.abertos?.join(",") || "-"})` : "não tentou"}; US$ ${m.dolares.toFixed(4)}; ${((Date.now() - inicio) / 1000).toFixed(0)} s`);
}

// ---------- 3. O juiz às cegas ----------

async function julgar(ids: string[]) {
  const { compararPosts, formatoDoPar } = await import("@/lib/qualidade/avaliador/pares");
  const { textoParaJuiz } = await import("@/lib/regras-motor/prova");
  const { MODELO_AVALIADOR } = await import("@/lib/qualidade/avaliador/chamada");
  const saida: Record<string, unknown>[] = [];
  for (const [k, id] of ids.entries()) {
    if (!existsSync(caminhoDe("hoje", id)) || !existsSync(caminhoDe("conserto", id))) {
      console.log(`${id}: falta um dos caminhos.`);
      continue;
    }
    const pauta = await pautaDoBanco(id);
    const h = ler<{ post: PostGerado; notas: number[]; nota_final: number; cirurgia: { trocou?: boolean } | null; dolares: number }>(caminhoDe("hoje", id));
    const c = ler<typeof h>(caminhoDe("conserto", id));
    const th = textoParaJuiz(h.post);
    const tc = textoParaJuiz(c.post);
    let vencedor: "hoje" | "conserto" | "empate";
    let motivo = "";
    let certeza = "-";
    let dolares = 0;
    if (th.trim() === tc.trim()) {
      vencedor = "empate";
      motivo = "Os dois posts finais são idênticos (a cirurgia não trocou o texto em nenhum dos lados): empate sem gastar o juiz.";
    } else {
      confere(0.06);
      const peca = (v: "hoje" | "conserto", texto: string) => ({ id: `${id}:${v}`, formato: formatoDoPar(pauta.formato), texto, nicho: pauta.nicho });
      const r = await compararPosts(peca("hoje", th), peca("conserto", tc), { rotacao: k });
      dolares = r.dolares;
      anotarR18(`prisma:${ROTULO}:juiz:${id}`, "anthropic", MODELO_AVALIADOR, dolares);
      vencedor = r.vencedor === "b" ? "conserto" : r.vencedor === "a" ? "hoje" : "empate";
      certeza = vencedor === "empate" ? "baixa" : r.ordens.map((o) => o.certeza).sort()[0];
      motivo = r.ordens.map((o) => `Com ${o.primeiro.endsWith(":hoje") ? "o de hoje" : "o do conserto"} primeiro: ${o.motivo}`).join(" | ");
    }
    saida.push({ pauta: id, nicho: pauta.nicho, formato: pauta.fio ? `${pauta.formato} (fio)` : pauta.formato, notas_hoje: h.notas, notas_conserto: c.notas, trocou_hoje: h.cirurgia?.trocou ?? null, trocou_conserto: c.cirurgia?.trocou ?? null, vencedor, certeza, motivo, dolares_juiz: dolares, dolares_hoje: h.dolares, dolares_conserto: c.dolares });
    console.log(`${id}: ${vencedor.toUpperCase()} (certeza ${certeza}); trocou hoje ${h.cirurgia?.trocou ?? "-"} / conserto ${c.cirurgia?.trocou ?? "-"}; notas ${h.notas.join(">")} x ${c.notas.join(">")}`);
  }
  const perdeu = saida.some((x) => x.vencedor === "hoje");
  const resultado = { feito_em: "2026-10-07", regra: "Só vai ao ar se ganhar ou empatar nas três pautas.", pautas: saida, vai_ao_ar: saida.length === ids.length && !perdeu };
  writeFileSync(path.join(PASTA, "banca.json"), JSON.stringify(resultado, null, 1));
  console.log(`\nVai ao ar? ${resultado.vai_ao_ar ? "SIM (ganhou ou empatou em todas)" : "NÃO"}. Banca até aqui: US$ ${gastoR18(`prisma:${ROTULO}`).toFixed(3)}.`);
}

async function main() {
  if (process.argv.includes("--plano")) {
    console.log(`Pautas: ${PAUTAS_DA_BANCA.join(", ")}. Banca gasta até agora: US$ ${gastoR18(`prisma:${ROTULO}`).toFixed(3)} (teto ${TETO_DA_BANCA}); Prisma na fase: US$ ${(gastoR18("prisma") - GASTO_ANTES_DA_FASE).toFixed(3)} de ${TETO_DA_FASE}. Árvore: ${commitDaArvore()}.`);
  } else if (process.argv.includes("--rascunho")) await rascunho(arg("--rascunho")!);
  else if (process.argv.includes("--caminho")) await caminho(arg("--caminho") as "hoje" | "conserto", process.argv[process.argv.indexOf("--caminho") + 2]);
  else if (process.argv.includes("--julgar")) await julgar((arg("--pautas") ?? PAUTAS_DA_BANCA.join(",")).split(","));
  else console.log("Use --plano, --rascunho <pauta>, --caminho <hoje|conserto> <pauta> ou --julgar.");
}

if (process.argv[1]?.endsWith("r18-banca-conserto.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
