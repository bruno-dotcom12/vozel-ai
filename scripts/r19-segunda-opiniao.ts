// Rodada 19 (Prisma, Onda 2, decisão do Bruno de 07/10): a segunda opinião do voto de tema (src/lib/radar/tema-do-nicho.ts) sobre as
// análises que JÁ estão gravadas no radar: as descartadas só por tema, sem uma palavra de explicação. O script nunca escreve no banco
// (a tabela recusa escrita direta); ele grava uma PROPOSTA e, à parte, o SQL para o Maestro e o Bruno conferirem e rodarem.
//
//   --propor --liberado   lê o radar (só leitura), vota um post por vez (Haiku, só texto) e grava proposta-segunda-opiniao.json;
//                         anota "prisma:fora-do-tema:segunda-opiniao" no livro e para sozinho no teto de US$ 0,10 da etapa.
//   --aplicar             sem IA e sem banco: lê a proposta e grava aplicar-segunda-opiniao.sql (só os votos 'dentro').
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { carregarEnv } from "./r13-auditoria-cadeia";
import { anotarR19, conferirTetoR19, gastoR19 } from "./r19-gasto";
import type { LinhaGuardada, PropostaDoTema } from "@/lib/radar/tema-do-nicho";

const argv = process.argv;
const tem = (n: string) => argv.includes(n);
const PASTA = path.join(process.cwd(), "data/qualidade/r19/fora-do-tema");
const ARQ = (n: string) => path.join(PASTA, n);
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;

/** O teto da etapa inteira (o voto em lote da banca já gastou parte) e a reserva por chamada. */
export const TETO_FORA_DO_TEMA_USD = 0.1;
export const RESERVA_POR_VOTO_USD = 0.005;

const CAMPOS = "post_id, nicho, formato, tipo_conteudo, texto_gancho, por_que, estrutura, depende_de, gatilho_salvar, gatilho_compartilhar, desinformacao, serve_de_modelo, tema_do_nicho, motivo_nao_modelo";

async function propor() {
  if (!tem("--liberado")) throw new Error("A proposta gasta (IA barata): rode com --liberado.");
  carregarEnv();
  const { clienteRadar } = await import("@/lib/radar/analise-banco");
  const { temaDeFe } = await import("@/lib/radar/analise");
  const { provedorConfigurado } = await import("@/lib/llm");
  const { elegivelNaGuardada, propostaDaSegundaOpiniao, segundaOpiniaoDoTema, MOTIVO_SO_TEMA, HIPOTESE_DO_VOTO_BRUTO } = await import("@/lib/radar/tema-do-nicho");
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem chave da Anthropic.");

  const { data, error } = await clienteRadar()
    .from("nicho_analises")
    .select(CAMPOS)
    .eq("status", "ok")
    .neq("formato", "video")
    .eq("serve_de_modelo", false)
    .eq("motivo_nao_modelo", MOTIVO_SO_TEMA)
    .limit(1000);
  if (error) throw new Error(error.message);
  const todas = (data ?? []) as LinhaGuardada[];
  const alvos = todas.filter((l) => elegivelNaGuardada(l, temaDeFe(l.texto_gancho)));
  console.log(`${todas.length} descartadas só por tema; ${alvos.length} elegíveis (sem vídeo, sem gancho de fé, de tipo que vira modelo).`);

  const propostas: PropostaDoTema[] = [];
  const semVoto: string[] = [];
  let custo = 0;
  let parou: string | null = null;
  for (const l of alvos) {
    try {
      conferirTetoR19("prisma:fora-do-tema", TETO_FORA_DO_TEMA_USD, RESERVA_POR_VOTO_USD);
    } catch (e) {
      parou = e instanceof Error ? e.message : "teto";
      console.log(`Parei no post ${propostas.length + semVoto.length + 1} de ${alvos.length}: ${parou}`);
      break;
    }
    const r = await segundaOpiniaoDoTema(llm, l, { id: l.post_id, nicho: l.nicho });
    custo += r.dolares;
    if (r.dolares > 0) anotarR19("prisma:fora-do-tema:segunda-opiniao", "anthropic", llm.nome, r.dolares);
    if (!r.voto) {
      semVoto.push(l.post_id);
      continue;
    }
    propostas.push(propostaDaSegundaOpiniao(l, r.voto));
  }

  // Quando o post também esteve no voto em lote da banca, mostra se os dois votos concordam (uma conferência a mais, sem custo).
  const emLote = new Map<string, boolean>();
  if (existsSync(ARQ("votos-novos.json")) && existsSync(ARQ("amostra.json"))) {
    const votos = ler<{ votos: Record<string, { dentro: boolean }> }>(ARQ("votos-novos.json")).votos;
    for (const a of ler<{ id: string; post_id: string }[]>(ARQ("amostra.json"))) if (votos[a.id]) emLote.set(a.post_id, votos[a.id].dentro);
  }
  const comparaveis = propostas.filter((p) => emLote.has(p.post_id));
  const concordam = comparaveis.filter((p) => emLote.get(p.post_id) === p.voto.dentro).length;

  const resumo = {
    elegiveis: alvos.length,
    votados: propostas.length,
    sem_voto: semVoto.length,
    dentro: propostas.filter((p) => p.voto.dentro).length,
    fora: propostas.filter((p) => !p.voto.dentro).length,
    viram_modelo: propostas.filter((p) => p.viraModelo).length,
    concorda_com_o_voto_em_lote: { comparaveis: comparaveis.length, concordam },
    custo_usd: Math.round(custo * 1e5) / 1e5,
    parou_no_teto: parou,
  };
  mkdirSync(PASTA, { recursive: true });
  writeFileSync(ARQ("proposta-segunda-opiniao.json"), JSON.stringify({ gerado_em: new Date().toISOString(), modelo: llm.nome, hipotese: HIPOTESE_DO_VOTO_BRUTO, resumo, sem_voto: semVoto, propostas }, null, 1) + "\n");
  console.log(JSON.stringify(resumo, null, 1));
  console.log(`gasto da etapa US$ ${gastoR19("prisma:fora-do-tema").toFixed(4)} de ${TETO_FORA_DO_TEMA_USD}`);
}

async function aplicar() {
  const { sqlDaAplicacao } = await import("@/lib/radar/tema-do-nicho");
  if (!existsSync(ARQ("proposta-segunda-opiniao.json"))) throw new Error("Rode antes: --propor --liberado.");
  const { propostas } = ler<{ propostas: PropostaDoTema[] }>(ARQ("proposta-segunda-opiniao.json"));
  const sql = sqlDaAplicacao(propostas);
  writeFileSync(ARQ("aplicar-segunda-opiniao.sql"), sql);
  console.log(`${sql.split("\n")[0]}\nGravei ${path.relative(process.cwd(), ARQ("aplicar-segunda-opiniao.sql"))}. O script não escreve no banco: quem roda é o Maestro, com o Bruno.`);
}

if (/r19-segunda-opiniao\.ts$/.test(argv[1] ?? "")) {
  (tem("--propor") ? propor() : tem("--aplicar") ? aplicar() : Promise.reject(new Error("Use --propor --liberado ou --aplicar."))).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
