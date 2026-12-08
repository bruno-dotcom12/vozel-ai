// Rodada 16, Fase 2 (Lente): teste pontual do roteiro novo, uma chamada só, na vaga do roteiro SaaS (o founder fictício
// da amostra, data/qualidade/founders-ficticios/saas-b2b.json, com o kit da r10). Mesmo caminho do motor para o vídeo:
// contexto, pauta dos posts e do roteiro, plano de chamadas com "direct" (o da r15c), pedido do roteiro com o sistema e o
// CONTEXTO em prefixo, origem do caso, leitura da saída, portão e tiques da fala. Sem radar (o roteiro sai sem Reels de
// origem) e sem gravar no livro de custos de produção: o gasto vai para o livro da R16 ("lente:...").
//
//   npx tsx scripts/r16-lente-roteiro.ts [--arquetipo historia] [--nicho saas-b2b]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR16, conferirTetoR16 } from "./r16-gasto";
import { carregarEnv } from "./r13-auditoria-cadeia";

const RAIZ = process.cwd();
const arg = (n: string, padrao: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : padrao);
const NICHO = arg("--nicho", "saas-b2b");
const ARQUETIPO = arg("--arquetipo", "historia");
const SAIDA = path.join(RAIZ, "data/qualidade/r16/lente");
/** Uma chamada do Sonnet com o sistema e o CONTEXTO sem cache: cerca de US$ 0,12. */
const RESERVA = 0.15;

const ler = <T>(p: string): T => JSON.parse(readFileSync(p, "utf8")) as T;

async function main() {
  carregarEnv();
  conferirTetoR16("lente", 0.2, RESERVA);
  const { definirGravadorDoLivro } = await import("@/lib/llm/livro");
  definirGravadorDoLivro(null);
  const { brandSemSite } = await import("@/lib/brand/sem-site");
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const { montarContexto, redesDoMotor } = await import("@/lib/motor/contexto");
  const { pautaDoLote, pautaDosRoteiros, pedidoDoRoteiro } = await import("@/lib/motor/paralelo");
  const { comMemoriaDoRoteiro, comOrigemNoRoteiro, comPlanoNosRoteiros, pontuarRoteiro } = await import("@/lib/motor/roteiro-regras");
  const { roteiroMotorSchema } = await import("@/lib/motor/saida");
  const { tiquesDoRoteiro } = await import("@/lib/motor/tiques-roteiro");
  const { portaoRoteiro } = await import("@/lib/qualidade/portao-roteiro");
  const { SISTEMA_MOTOR, montarPromptMotor } = await import("@/lib/llm/prompt-motor");
  const { provedorConfigurado, MODELO_SONNET } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { extrairJson } = await import("@/lib/engine/schema");

  type F = import("./qualidade-notas-r8").FounderFicticio;
  const f = ler<F>(path.join(RAIZ, "data/qualidade/founders-ficticios", `${NICHO}.json`));
  const kitArq = path.join(RAIZ, "data/qualidade/r10/kit", NICHO, "kit.json");
  const kit = existsSync(kitArq) ? ler<{ numero: { texto: string }; caso: { texto: string } }>(kitArq) : null;
  // A memória e a entrada como na amostra (scripts/r15c-amostra.ts, memoriaDe e montarEntrada).
  const itens = [
    ...(kit
      ? [
          { id: `${NICHO}-kit-numero`, perfil: "founder", tipo: "dado", texto: kit.numero.texto, fonte: "manual", usado_em_posts: 0, similaridade: null },
          { id: `${NICHO}-kit-caso`, perfil: "founder", tipo: "cliente", texto: kit.caso.texto, fonte: "manual", usado_em_posts: 0, similaridade: null },
        ]
      : []),
    ...f.memoria.map((m, i) => ({ id: `${NICHO}-m${i + 1}`, perfil: "founder", tipo: m.tipo, texto: m.texto, fonte: "onboarding", usado_em_posts: 0, similaridade: null })),
  ];
  const base = brandSemSite({ nome: f.empresa.nome, descricao: f.empresa.descricao_site, publico: f.publico_alvo, paleta: f.empresa.paleta });
  const brand = { ...base, title: f.empresa.titulo_site, og: { ...base.og, title: f.empresa.titulo_site }, headings: { h1: [f.empresa.titulo_site], h2: f.empresa.secoes_site.slice(0, 8) } };
  const pref = preferenciasSchema.parse({
    contexto_empresa: { versao: 1, empresa: base.dominio, revisao: 0, materiais: [], entendimento: { ...f.entendimento, nicho: f.nicho, evidencias: [], duvidas: [], fonte: "ia" } },
    perfil_alvo: f.perfil_alvo,
    publico_alvo: f.publico_alvo.slice(0, 300),
    founder: { nome: f.founder.nome, transcricao_audio: f.founder.fala_onboarding.slice(0, 6000) },
    objetivos: f.objetivos.slice(0, 2),
    tom_de_voz: f.tom_de_voz,
    conhecimento_founder: Object.fromEntries(Object.entries(f.conhecimento).map(([k, v]) => [k, String(v ?? "").slice(0, 600)])),
    perfis: { founder: { nome: f.founder.nome, tom: f.tom_de_voz, pilares: f.pilares.slice(0, 8) }, empresa: { nome: f.empresa.nome, tom: f.tom_de_voz, pilares: f.pilares.slice(0, 8), marca: { cores: f.empresa.paleta.slice(0, 8), fontes: [] } } },
  });
  const ctx = montarContexto(brand as never, pref, { quantidade: 4, redes: redesDoMotor(brand as never, pref), referencias: [], memoria: { itens, estilo: {} } as never });
  const pauta = pautaDoLote(ctx, 4);
  const plano = { chamadas: [{ tipo: "direct" as const, quantidade: 2 }, { tipo: "salvar" as const, quantidade: 1 }], livres: 1, modo: "recomendado" as const };
  const rs = comPlanoNosRoteiros(pautaDosRoteiros(ctx, pauta, 1).map((r) => ({ ...r, arquetipo: ARQUETIPO as never })), plano);
  const pedido = pedidoDoRoteiro(pauta, rs, 0);

  const llm = provedorConfigurado("posts");
  if (!llm?.gerarComPrefixo) throw new Error("sem Claude configurado");
  const { valor: txt, dolares } = await medirCusto(() => llm.gerarComPrefixo!(SISTEMA_MOTOR, montarPromptMotor(ctx), pedido, { rotulo: "lente-roteiro" }));
  anotarR16(`lente:roteiro:${NICHO}:${ARQUETIPO}`, "anthropic", MODELO_SONNET, dolares);

  const bruto = (extrairJson(txt) as { roteiros?: Record<string, unknown>[] } | null)?.roteiros?.[0];
  if (!bruto) throw new Error(`saída sem roteiro: ${txt.slice(0, 200)}`);
  const lido = roteiroMotorSchema.parse(comMemoriaDoRoteiro({ ...bruto, arquetipo: rs[0].arquetipo, chamada_tipo: rs[0].chamada }, { memoria: rs[0].memoria }));
  const roteiro: import("@/lib/motor/contrato").RoteiroVideo = comOrigemNoRoteiro(pontuarRoteiro({ ...lido, id: `${NICHO}-v1`, rede: "instagram", agenda: undefined } as unknown as import("@/lib/motor/contrato").RoteiroVideo), itens);
  const reprovacoes = portaoRoteiro(roteiro, { marca: { nome: f.empresa.nome } });
  const tiques = tiquesDoRoteiro(roteiro);
  mkdirSync(SAIDA, { recursive: true });
  const arq = path.join(SAIDA, `roteiro-${NICHO}-${ARQUETIPO}.json`);
  writeFileSync(arq, JSON.stringify({ dolares, memoria_reservada: rs[0].memoria, chamada: rs[0].chamada, roteiro, reprovacoes, tiques }, null, 1));

  const palavras = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const n = palavras([roteiro.gancho, ...roteiro.cenas.map((c) => c.fala), roteiro.chamada_final].join(" "));
  console.log(`\ngancho: ${roteiro.gancho}`);
  roteiro.cenas.forEach((c, i) => console.log(`${i + 1}. [${c.papel ?? "-"}] ${c.fala} (${palavras(c.fala)})${c.tela ? `  | tela: ${c.tela}` : ""}`));
  console.log(`chamada: ${roteiro.chamada_final}`);
  console.log(`\n${roteiro.cenas.length} cenas, ${n} palavras, cerca de ${Math.round(n / 2.5)} s; origem: ${roteiro.origem_caso ? `${roteiro.origem_caso.memoria_id} ("${roteiro.origem_caso.trecho.slice(0, 80)}...")` : "nenhuma"}`);
  console.log(`portão: ${reprovacoes.map((r) => r.codigo).join(", ") || "passou"}; tiques: ${tiques.flatMap((t) => t.tiques.map((x) => x.aviso)).join("; ") || "nenhum"}`);
  console.log(`custo: US$ ${dolares.toFixed(4)}; arquivo: ${path.relative(RAIZ, arq)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
