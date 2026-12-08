import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import {
  createAprendizadoService,
  decisaoParaGravar,
  entradaDecisaoSchema,
  exemploDoAprovado,
  textoDoPost,
  type AprendizadoRepository,
  type AprovadoBuscado,
  type DecisaoParaGravar,
  type PostDaDecisao,
  type LinhaDecisaoMetrica,
  type LinhaLoteMetrica,
  type RegraAprendida,
} from "@/lib/aprendizado";
import { CODIGOS_MOTIVO, MOTIVOS, ehMotivo, rotuloMotivo } from "@/lib/aprendizado/motivos";
import { calcularMetricas, metricasPorGrupo, regeneracoesAteAprovar } from "@/lib/aprendizado/metricas";
import { decisaoEnsina, extrairRegra, lerProposta, limparRegra, montarPromptRegra } from "@/lib/aprendizado/regras";
import { AVISO_REVISAO_TIQUES, corrigirTiques, tiquesDoPost } from "@/lib/aprendizado/tiques";
import { chaveCache } from "@/lib/engine";
import { montarContexto } from "@/lib/motor/contexto";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { DEMOS } from "@/lib/engine/demo";

const scope: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const MIGRACAO = readFileSync("supabase/migrations/202609290002_decisoes_aprendizado.sql", "utf8");

function post(extra: Partial<PostGerado> = {}): PostGerado {
  return {
    id: "p1",
    rede_principal: "instagram",
    formato: "carrossel",
    template: "capa-gancho",
    gancho: "Três clientes pediram a mesma coisa",
    slides: [{ titulo: "O pedido", texto: "Todos queriam relatório no celular." }, { titulo: "O que fizemos", texto: "Mandamos o resumo por mensagem." }],
    legendas: { instagram: "Três clientes pediram a mesma coisa.", linkedin: "Três clientes pediram.", x: "", facebook: "" },
    hashtags: [],
    padrao_inspirador: "x",
    por_que: "",
    ...extra,
  } as PostGerado;
}

const llmFalso = (resposta: string | ((prompt: string) => string)): LLM & { gerar: ReturnType<typeof vi.fn> } => ({
  nome: "falso",
  gerar: vi.fn(async (_s: string, p: string) => (typeof resposta === "function" ? resposta(p) : resposta)),
});

describe("motivos", () => {
  it("mesma lista na tela, no código e na migração", () => {
    expect(MOTIVOS.map((m) => m.rotulo)).toEqual(["não soa como eu", "assunto errado", "fato errado", "visual", "já falei disso", "muito formal", "muito informal", "outro"]);
    for (const c of CODIGOS_MOTIVO) expect(MIGRACAO).toContain(`'${c}'`);
    expect(ehMotivo("visual")).toBe(true);
    expect(ehMotivo("Visual")).toBe(false);
    expect(rotuloMotivo("ja-falei-disso")).toBe("já falei disso");
  });
});

describe("contrato de POST /api/conta/decisoes", () => {
  it("aceita o corpo da nota e corta o motivo livre em 300", () => {
    const r = entradaDecisaoSchema.safeParse({
      analise_id: "abc", post_id: "p1", decisao: "recusado", motivos: ["muito-formal", "outro"], motivo_livre: "x".repeat(500),
      post: { ...post(), trilho: "empresa" },
    });
    expect(r.success).toBe(true);
    expect(r.data!.motivo_livre).toHaveLength(300);
    const d = decisaoParaGravar(r.data!);
    expect(d.perfil).toBe("empresa");
    expect(d.motivos).toEqual(["muito-formal", "outro"]);
  });

  it("recusa motivo fora da lista, decisão desconhecida e campo a mais", () => {
    const base = { analise_id: "a", post_id: "p", post: post() };
    expect(entradaDecisaoSchema.safeParse({ ...base, decisao: "recusado", motivos: ["chato"] }).success).toBe(false);
    expect(entradaDecisaoSchema.safeParse({ ...base, decisao: "pulado" }).success).toBe(false);
    expect(entradaDecisaoSchema.safeParse({ ...base, decisao: "aprovado", controle: true }).success).toBe(false);
  });

  it("motivos só valem na recusa; perfil cai para founder", () => {
    const e = entradaDecisaoSchema.parse({ analise_id: "a", post_id: "p", decisao: "aprovado", motivos: ["visual"], motivo_livre: "oi", post: post() });
    const d = decisaoParaGravar(e);
    expect(d).toMatchObject({ perfil: "founder", motivos: [], motivo_livre: null, edicao: null });
  });

  it("texto para o embedding usa o depois da edição", () => {
    const t = textoDoPost(post() as unknown as Record<string, unknown>, { gancho: "Gancho novo", legendas: { instagram: "Legenda nova" } });
    expect(t.split("\n")[0]).toBe("Gancho novo");
    expect(t).toContain("Legenda nova");
    expect(t).not.toContain("Três clientes pediram a mesma coisa.");
  });
});

describe("tiques de IA", () => {
  it("post limpo passa", () => {
    expect(tiquesDoPost(post())).toEqual([]);
  });

  it("acha travessão, não é X é Y, expressões, três adjetivos e emoji demais", () => {
    const t = tiquesDoPost(post({
      gancho: "Marketing não é sorte, é método",
      slides: [{ titulo: "No mundo de hoje tudo muda", texto: "Um processo rápido, simples e eficiente — sem planilha." }],
      legendas: { instagram: "Vamos mergulhar 🚀🚀🚀 😀 😀 😀", linkedin: "", x: "", facebook: "" },
    }));
    const tudo = t.join(" | ");
    expect(tudo).toMatch(/travessão no slide 1/);
    expect(tudo).toMatch(/não é X, é Y.*gancho/);
    expect(tudo).toMatch(/"no mundo de hoje" no slide 1/);
    expect(tudo).toMatch(/três adjetivos no slide 1 \(rapido, simples, eficiente\)/);
    expect(tudo).toMatch(/"vamos mergulhar" na legenda do Instagram/);
    expect(tudo).toMatch(/emojis em fila/);
    expect(tudo).toMatch(/emoji demais na legenda do Instagram/);
    // A frase exata vai para o modelo reescrever.
    expect(tudo).toContain('("Marketing não é sorte, é método")');
  });

  it("não confunde lista de substantivos com adjetivos", () => {
    expect(tiquesDoPost(post({ gancho: "Dados, vendas e caixa num lugar só" }))).toEqual([]);
  });

  it("post reprovado: só o trecho com tique vai ao modelo, numa chamada, e o post sai limpo", async () => {
    const sujo = post({ id: "a", gancho: "Não é sorte, é método", legendas: { instagram: "Não é sorte, é método\n\nO resto da legenda.", linkedin: "", x: "", facebook: "" } });
    const limpo = post({ id: "b" });
    const llm = llmFalso(JSON.stringify({ trechos: [{ id: "0|0", texto: "Método vence sorte" }] }));
    const r = await corrigirTiques([sujo, limpo], llm);
    expect(llm.gerar).toHaveBeenCalledTimes(1);
    expect(llm.gerar.mock.calls[0][1]).toContain('"texto":"Não é sorte, é método"');
    expect(llm.gerar.mock.calls[0][1]).not.toContain("Três clientes");
    expect(r).toMatchObject({ reprovados: 1, corrigidos: 1 });
    // O trecho é trocado onde ele aparece: no gancho e no começo da legenda.
    expect(r.posts[0].gancho).toBe("Método vence sorte");
    expect(r.posts[0].legendas.instagram).toBe("Método vence sorte\n\nO resto da legenda.");
    expect(r.posts[0].precisa_revisao).toBeUndefined();
    expect(r.posts[1]).toBe(limpo);
  });

  it("lote: a expressão repetida de outro post sai só da frase dela, numa chamada com o trecho", async () => {
    const a = post({ id: "a", gancho: "Sem enrolação: o relatório chega no celular", legendas: { instagram: "Sem enrolação: o relatório chega no celular", linkedin: "", x: "", facebook: "" } });
    const b = post({ id: "b", gancho: "Três clientes pediram a mesma coisa", legendas: { instagram: "Três clientes pediram a mesma coisa.\n\nFalei sem enrolação com cada um.", linkedin: "", x: "", facebook: "" } });
    const llm = llmFalso((pedido) => {
      const itens = JSON.parse(pedido.slice(pedido.indexOf("["))) as { id: string; texto: string }[];
      return JSON.stringify({ trechos: itens.map((i) => ({ id: i.id, texto: "Falei direto com cada um." })) });
    });
    const r = await corrigirTiques([a, b], llm, { soLote: true, expressoes: ["sem enrolação"] });
    expect(llm.gerar).toHaveBeenCalledTimes(1);
    expect(llm.gerar.mock.calls[0][1]).toContain('"texto":"Falei sem enrolação com cada um."');
    expect(r.posts[0]).toBe(a);
    expect(r.posts[1].legendas.instagram).toBe("Três clientes pediram a mesma coisa.\n\nFalei direto com cada um.");
    expect(r).toMatchObject({ reprovados: 1, corrigidos: 1 });
  });

  it("gancho que abre hesitando ou que não cabe numa linha vai para a reescrita do gancho", async () => {
    const { tiquesDoPost, MAX_GANCHO } = await import("@/lib/aprendizado/tiques");
    for (const g of ["Você pode estar cética e mesmo assim mudar de ideia.", "Talvez você já tenha tentado tudo.", "É provável que você já tenha testado protocolo natural.", "Às vezes você lê a bula inteira."]) {
      expect(tiquesDoPost(post({ gancho: g }))[0], g).toMatch(/^o gancho abre hesitando/);
    }
    const longo = "Toda semana chega uma mulher desconfiando. Vejo vídeos separando ciência de modismo. E isso me fez decidir uma coisa.";
    expect(tiquesDoPost(post({ gancho: longo }))).toEqual([expect.stringMatching(/^o gancho está longo \(3 frases/)]);
    expect(tiquesDoPost(post({ gancho: "a".repeat(MAX_GANCHO + 1) }))[0]).toMatch(/^o gancho está longo/);
    for (const g of ["Ela desconfia do tempo, não do preço.", "Mulher em menopausa não compra rotina de pele bonita. Compra cuidado."]) expect(tiquesDoPost(post({ gancho: g })), g).toEqual([]);
  });

  it("trechos com tique: a frase, ou as duas frases seguidas quando o problema só aparece juntando", async () => {
    const { trechosComTique } = await import("@/lib/aprendizado/tiques");
    const t = trechosComTique("Primeira frase limpa. Isso não é cansaço. É hormônio. Última frase — com travessão.", "legenda instagram");
    expect(t.map((x) => x.trecho)).toEqual(["Última frase — com travessão.", "Isso não é cansaço. É hormônio."]);
    expect(trechosComTique("Tudo certo aqui. E aqui também.", "gancho")).toEqual([]);
  });

  it("se a segunda volta falhar, vai com precisa_revisao", async () => {
    const sujo = post({ id: "a", gancho: "Não é sorte, é método" });
    const aindaSujo = await corrigirTiques([sujo], llmFalso(JSON.stringify({ posts: [{ id: "a", gancho: "Não é sorte, é método", slides: sujo.slides }] })));
    expect(aindaSujo.corrigidos).toBe(0);
    expect(aindaSujo.posts[0].precisa_revisao?.[0]).toContain(AVISO_REVISAO_TIQUES);
    const semLlm = await corrigirTiques([sujo], null);
    expect(semLlm.posts[0].precisa_revisao?.[0]).toContain(AVISO_REVISAO_TIQUES);
    const quebrado = await corrigirTiques([sujo], { nome: "x", gerar: async () => { throw new Error("fora"); } });
    expect(quebrado.posts[0].precisa_revisao).toHaveLength(1);
    // Correção que muda a quantidade de slides é descartada.
    const outraForma = await corrigirTiques([sujo], llmFalso(JSON.stringify({ posts: [{ id: "a", gancho: "Método", slides: [] }] })));
    expect(outraForma.posts[0].gancho).toBe("Não é sorte, é método");
  });
});

describe("extração de regras", () => {
  const regras: RegraAprendida[] = [{ id: "r1", perfil: "founder", regra: "Frases curtas", evidencias: 2, ativa: true, atualizado_em: "" }];
  const recusa: DecisaoParaGravar = {
    tipo: "post", analise_id: "a", post_id: "p1", perfil: "founder", decisao: "recusado", motivos: ["muito-formal"], motivo_livre: null, post: post() as unknown as PostDaDecisao, edicao: null,
  };

  it("só recusa com motivo e edição ensinam; 'já falei disso' sozinho vira tema", () => {
    expect(decisaoEnsina(recusa)).toBe(true);
    expect(decisaoEnsina({ ...recusa, decisao: "aprovado" })).toBe(false);
    expect(decisaoEnsina({ ...recusa, motivos: ["ja-falei-disso"] })).toBe(false);
    expect(decisaoEnsina({ ...recusa, motivos: [], motivo_livre: "longo demais" })).toBe(true);
    expect(decisaoEnsina({ ...recusa, decisao: "editado", motivos: [], edicao: { antes: { gancho: "a" }, depois: { gancho: "b" } } })).toBe(true);
  });

  it("lê a proposta: id inventado e texto fora do tamanho viram nenhuma", () => {
    expect(lerProposta({ acao: "reforcar", regra_id: "r1" }, regras)).toEqual({ acao: "reforcar", regra_id: "r1" });
    expect(lerProposta({ acao: "reforcar", regra_id: "r9" }, regras)).toEqual({ acao: "nenhuma" });
    expect(lerProposta({ acao: "nova", regra: "  “Usar tom de conversa — sem jargão.”  " }, regras)).toEqual({ acao: "nova", regra: "Usar tom de conversa, sem jargão" });
    expect(lerProposta({ acao: "nova", regra: "x".repeat(300) }, regras)).toEqual({ acao: "nenhuma" });
    expect(lerProposta("lixo", regras)).toEqual({ acao: "nenhuma" });
    expect(limparRegra("Evitar — travessão.")).toBe("Evitar, travessão");
  });

  it("manda motivos pelo rótulo e só as regras do perfil", async () => {
    const outras = [...regras, { ...regras[0], id: "r2", perfil: "empresa" as const, regra: "Da empresa" }];
    const prompt = montarPromptRegra(recusa, outras.filter((r) => r.perfil === "founder"));
    expect(prompt).toContain("muito formal");
    const llm = llmFalso('{"acao":"reforcar","regra_id":"r1"}');
    expect(await extrairRegra(recusa, outras, llm)).toEqual({ acao: "reforcar", regra_id: "r1" });
    expect(llm.gerar.mock.calls[0][1]).not.toContain("Da empresa");
    expect(await extrairRegra({ ...recusa, decisao: "aprovado" }, outras, llm)).toEqual({ acao: "nenhuma" });
    expect(llm.gerar).toHaveBeenCalledTimes(1);
    expect(await extrairRegra(recusa, outras, null)).toEqual({ acao: "nenhuma" });
  });
});

describe("métricas", () => {
  const d = (analise_id: string, decisao: LinhaDecisaoMetrica["decisao"], extra: Partial<LinhaDecisaoMetrica> = {}): LinhaDecisaoMetrica =>
    ({ analise_id, decisao, primeira_decisao: decisao, editado: decisao === "editado", controle: false, ...extra });
  const l = (analise_id: string, dia: number, controle = false): LinhaLoteMetrica => ({ analise_id, controle, criado_em: `2026-09-${String(dia).padStart(2, "0")}T10:00:00Z` });

  it("aprovação de primeira, edição e regenerações até aprovar", () => {
    const decisoes = [
      d("L1", "recusado"),
      d("L3", "aprovado"),
      d("L3", "aprovado", { primeira_decisao: "recusado" }),
      d("L3", "editado"),
      d("L4", "aprovado"),
    ];
    const lotes = [l("L1", 1), l("L2", 2), l("L3", 3), l("L4", 4)];
    // Rodadas: L1 e L2 sem aceito, L3 aceito (2 regenerações); L4 aceito de cara (0). Média 1.
    expect(regeneracoesAteAprovar(lotes, decisoes)).toBe(1);
    expect(calcularMetricas(decisoes, lotes, 28)).toEqual({ aprovados_de_primeira: 2, total_decididos: 5, taxa_edicao: 0.2, regeneracoes_medias: 1, periodo_dias: 28 });
    expect(calcularMetricas([], [], 7)).toEqual({ aprovados_de_primeira: 0, total_decididos: 0, taxa_edicao: 0, regeneracoes_medias: 0, periodo_dias: 7 });
  });

  it("separa normal e controle", () => {
    const g = metricasPorGrupo([d("A", "aprovado"), d("B", "recusado", { controle: true })], [l("A", 1), l("B", 2, true)]);
    expect(g.normal).toMatchObject({ aprovados_de_primeira: 1, total_decididos: 1 });
    expect(g.controle).toMatchObject({ aprovados_de_primeira: 0, total_decididos: 1 });
  });
});

/** Repositório em memória com a regra da migração: uma decisão por post, regra repetida soma evidência uma vez por decisão. */
function repoFalso() {
  const decisoes = new Map<string, DecisaoParaGravar & { id: string; embedding: number[] | null; atualizado_em: string; primeira: string }>();
  const regras = new Map<string, RegraAprendida & { origem: string[] }>();
  const lotes: (LinhaLoteMetrica & { regras: number; exemplos: number })[] = [];
  let relogio = 0;
  const norm = (t: string) => t.trim().replace(/\s+/g, " ").toLowerCase();
  const reforcar = (r: RegraAprendida & { origem: string[] }, origem: string | null) => {
    if (origem && r.origem.includes(origem)) return r;
    if (origem) r.origem.push(origem);
    r.evidencias++;
    return r;
  };
  const repo: AprendizadoRepository = {
    async salvarDecisao(_s, d) {
      const chave = `${d.analise_id}/${d.post_id}`;
      const atual = decisoes.get(chave);
      const id = atual?.id ?? randomUUID();
      decisoes.set(chave, { ...d, id, edicao: d.edicao ?? atual?.edicao ?? null, embedding: atual?.embedding ?? null, atualizado_em: String(++relogio).padStart(4, "0"), primeira: atual?.primeira ?? d.decisao });
      return { id, controle: lotes.find((l) => l.analise_id === d.analise_id)?.controle ?? false };
    },
    gravarEmbeddingDecisao: vi.fn(async (_s, id: string, v: number[]) => {
      const d = [...decisoes.values()].find((x) => x.id === id && x.decisao !== "recusado");
      if (d) d.embedding = v;
      return !!d;
    }),
    async listarRegras() { return [...regras.values()].map(({ origem: _o, ...r }) => { void _o; return r; }); },
    async salvarRegra(_s, input) {
      if (input.regra_id) {
        const r = regras.get(input.regra_id);
        return r ? reforcar(r, input.origem_id) : null;
      }
      const igual = [...regras.values()].find((r) => r.perfil === input.perfil && norm(r.regra) === norm(input.regra!));
      if (igual) return reforcar(igual, input.origem_id);
      const id = randomUUID();
      const nova = { id, perfil: input.perfil, regra: input.regra!, evidencias: 1, ativa: true, atualizado_em: "", origem: input.origem_id ? [input.origem_id] : [] };
      regras.set(id, nova);
      return nova;
    },
    async editarRegra(_s, id, ativa) { const r = regras.get(id); if (r) r.ativa = ativa; return r ?? null; },
    async apagarRegra(_s, id) { return regras.delete(id); },
    buscarAprovados: vi.fn(async (_s, input: { limite: number }) =>
      [...decisoes.values()].filter((d) => d.decisao === "aprovado").slice(0, input.limite)
        .map((d): AprovadoBuscado => ({ id: d.id, perfil: d.perfil, post: d.post as Record<string, unknown>, edicao: d.edicao, similaridade: null }))),
    async resumoDecisoes() {
      const ds = [...decisoes.values()];
      return { total: ds.length, aprovados: ds.filter((d) => d.decisao === "aprovado").length, ultima: ds.map((d) => d.atualizado_em).sort().at(-1) ?? null };
    },
    async temasRecusados() {
      return [...decisoes.values()].filter((d) => d.decisao === "recusado" && d.motivos.includes("ja-falei-disso")).map((d) => d.post as Record<string, unknown>);
    },
    async registrarLote(_s, analise_id, info) {
      if (!lotes.some((l) => l.analise_id === analise_id)) lotes.push({ analise_id, criado_em: String(++relogio), ...info });
    },
    async decisoesDesde() {
      return [...decisoes.values()].map((d) => ({ analise_id: d.analise_id, decisao: d.decisao, primeira_decisao: d.primeira as LinhaDecisaoMetrica["decisao"], editado: !!d.edicao, controle: false }));
    },
    async decisoesDaAnalise(_s, analiseId) {
      return [...decisoes.values()].filter((d) => d.analise_id === analiseId).map((d) => ({ analise_id: d.analise_id, decisao: d.decisao, primeira_decisao: d.primeira as LinhaDecisaoMetrica["decisao"], editado: !!d.edicao, controle: false }));
    },
    async lotesDesde() { return lotes; },
    async lotesDecididos() { return new Set([...decisoes.values()].map((d) => d.analise_id)).size; },
  };
  return { repo, decisoes, regras, lotes };
}

/** Roda o segundo plano na hora e guarda as promessas para o teste esperar. */
function depsFalsas(extrair: (d: DecisaoParaGravar, r: RegraAprendida[]) => Promise<import("@/lib/aprendizado/regras").PropostaRegra>) {
  const pendentes: Promise<unknown>[] = [];
  return {
    pendentes,
    deps: {
      embeddar: vi.fn(async (textos: string[]) => textos.map(() => [0.1, 0.2])),
      extrairRegra: vi.fn(extrair),
      segundoPlano: (_n: string, t: () => Promise<unknown>) => { pendentes.push(t()); },
      agora: () => new Date("2026-09-28T12:00:00Z"),
    },
  };
}

const entrada = (post_id: string, decisao: "aprovado" | "recusado" | "editado", extra: Record<string, unknown> = {}) =>
  entradaDecisaoSchema.parse({ analise_id: "L1", post_id, decisao, post: post({ id: post_id, gancho: `Gancho ${post_id}` }), ...extra });

describe("serviço do aprendizado", () => {
  it("rodada: 3 recusas com o mesmo motivo viram regra forte que entra no motor", async () => {
    const { repo, regras } = repoFalso();
    // Haiku de mentira: a primeira recusa cria a regra, as outras reforçam a que já existe.
    const { deps, pendentes } = depsFalsas(async (_d, rs) => rs.length ? { acao: "reforcar", regra_id: rs[0].id } : { acao: "nova", regra: "Escrever como quem conversa, sem formalidade" });
    const s = createAprendizadoService(repo, deps);
    for (const p of ["p1", "p2"]) await s.registrarDecisao(scope, entrada(p, "recusado", { motivos: ["muito-formal"] }));
    await Promise.all(pendentes);
    expect((await s.paraMotor(scope, "tema")).regras).toEqual([]);
    // Mudar de ideia no mesmo post não conta duas vezes.
    await s.registrarDecisao(scope, entrada("p2", "recusado", { motivos: ["muito-formal"] }));
    await Promise.all(pendentes);
    expect([...regras.values()][0].evidencias).toBe(2);
    await s.registrarDecisao(scope, entrada("p3", "recusado", { motivos: ["muito-formal"] }));
    await Promise.all(pendentes);
    const motor = await s.paraMotor(scope, "tema");
    expect(motor.regras).toEqual([{ perfil: "founder", regra: "Escrever como quem conversa, sem formalidade" }]);
    expect(motor.assinatura).not.toBe("");
    // Desativada, sai do motor.
    await s.editarRegra(scope, [...regras.keys()][0], false);
    expect((await s.paraMotor(scope, "tema")).regras).toEqual([]);
  });

  it("exemplos de estilo e regras só de pautas da marca da pauta (outra marca da conta não empresta voz)", async () => {
    const { repo, decisoes } = repoFalso();
    const { deps, pendentes } = depsFalsas(async () => ({ acao: "nenhuma" }));
    const s = createAprendizadoService(repo, deps);
    const em = (analise: string, id: string) => entradaDecisaoSchema.parse({ analise_id: analise, post_id: id, decisao: "aprovado", post: post({ id, gancho: `Gancho ${id}` }) });
    for (const id of ["m1", "m2", "m3", "m4", "m5"]) await s.registrarDecisao(scope, em("DA_MARCA", id));
    for (const id of ["i1", "i2", "i3"]) await s.registrarDecisao(scope, em("OUTRA_MARCA", id));
    await Promise.all(pendentes);
    const idsDe = (analise: string) => [...decisoes.values()].filter((d) => d.analise_id === analise).map((d) => d.id);
    repo.decisoesDoDominio = vi.fn(async (_s, dominio: string) => new Set(dominio === "metodo-claro.com" ? idsDe("DA_MARCA") : idsDe("OUTRA_MARCA")));
    // Regra com 3 evidências, todas de decisões da outra marca.
    repo.listarRegras = async () => [{ id: randomUUID(), perfil: "founder", regra: "Falar de skincare", evidencias: 3, ativa: true, atualizado_em: "", origem_ids: idsDe("OUTRA_MARCA") }];
    const daMarca = await s.paraMotor(scope, "tema", { dominio: "metodo-claro.com" });
    expect(daMarca.exemplos.map((e) => e.gancho).sort()).toEqual(["Gancho m1", "Gancho m2", "Gancho m3", "Gancho m4", "Gancho m5"].slice(0, daMarca.exemplos.length));
    expect(daMarca.exemplos.every((e) => e.gancho.startsWith("Gancho m"))).toBe(true);
    expect(daMarca.regras).toEqual([]);
    // Sem domínio (fluxo antigo), tudo entra.
    const semFiltro = await s.paraMotor(scope, "tema");
    expect(semFiltro.regras).toHaveLength(1);
  });

  it("domínio da pauta sai da chave de cache", async () => {
    const { dominioDaChave } = await import("@/lib/aprendizado");
    expect(dominioDaChave("v2:metodo-claro.com#m:abc#r:1")).toBe("metodo-claro.com");
    expect(dominioDaChave("local:v2:www.insiderstore.com.br/produtos#m:x")).toBe("insiderstore.com.br");
    expect(dominioDaChave("pesquisa:xyz")).toBeNull();
  });

  it("aprovado ganha embedding; recusa não; aprovar não chama o Haiku", async () => {
    const { repo, decisoes } = repoFalso();
    const { deps, pendentes } = depsFalsas(async () => ({ acao: "nenhuma" }));
    const s = createAprendizadoService(repo, deps);
    await s.registrarDecisao(scope, entrada("p1", "aprovado"));
    await s.registrarDecisao(scope, entrada("p2", "recusado", { motivos: ["ja-falei-disso"] }));
    await Promise.all(pendentes);
    expect(deps.extrairRegra).not.toHaveBeenCalled();
    expect(deps.embeddar).toHaveBeenCalledTimes(1);
    expect(decisoes.get("L1/p1")!.embedding).toEqual([0.1, 0.2]);
    expect(decisoes.get("L1/p2")!.embedding).toBeNull();
  });

  it("exemplos só a partir de 5 aprovados; temas a evitar; controle sem regras e exemplos", async () => {
    const { repo } = repoFalso();
    const { deps, pendentes } = depsFalsas(async () => ({ acao: "nenhuma" }));
    const s = createAprendizadoService(repo, deps);
    for (const p of ["a1", "a2", "a3", "a4"]) await s.registrarDecisao(scope, entrada(p, "aprovado"));
    await s.registrarDecisao(scope, entrada("r1", "recusado", { motivos: ["ja-falei-disso"] }));
    await Promise.all(pendentes);
    const antes = await s.paraMotor(scope, "tema");
    expect(antes.exemplos).toEqual([]);
    expect(antes.temas_a_evitar).toEqual(["Gancho r1"]);
    expect(repo.buscarAprovados).not.toHaveBeenCalled();
    await s.registrarDecisao(scope, entrada("a5", "aprovado", { edicao: { antes: { gancho: "Gancho a5" }, depois: { gancho: "Gancho editado" } } }));
    const depois = await s.paraMotor(scope, "tema");
    expect(depois.exemplos.length).toBeGreaterThanOrEqual(3);
    expect(depois.exemplos.length).toBeLessThanOrEqual(5);
    expect(depois.assinatura).not.toBe(antes.assinatura);
    const controle = await s.paraMotor(scope, "tema", { controle: true });
    expect(controle).toMatchObject({ regras: [], exemplos: [], temas_a_evitar: ["Gancho r1"] });
  });

  it("exemplo usa o texto aprovado depois da edição", () => {
    const e = exemploDoAprovado({ id: "x", perfil: "founder", post: post() as unknown as Record<string, unknown>, edicao: { depois: { gancho: "Editado pelo founder" } }, similaridade: 0.9 });
    expect(e).toMatchObject({ perfil: "founder", formato: "carrossel", gancho: "Editado pelo founder", legenda: "Três clientes pediram a mesma coisa." });
  });

  it("sorteio do controle em 10% e métricas do workspace", async () => {
    const { repo } = repoFalso();
    const { deps } = depsFalsas(async () => ({ acao: "nenhuma" }));
    const sorteia = createAprendizadoService(repo, { ...deps, aleatorio: () => 0.05 });
    // Conta começando: mesmo com o sorteio caindo nos 10%, nada de controle antes de 5 lotes decididos.
    expect(await sorteia.sortearControle(scope)).toBe(false);
    for (const lote of ["A", "B", "C", "D"]) await sorteia.registrarDecisao(scope, entradaDecisaoSchema.parse({ analise_id: lote, post_id: "x", decisao: "aprovado", post: post() }));
    expect(await sorteia.sortearControle(scope)).toBe(false);
    await sorteia.registrarDecisao(scope, entradaDecisaoSchema.parse({ analise_id: "E", post_id: "x", decisao: "recusado", post: post() }));
    expect(await sorteia.sortearControle(scope)).toBe(true);
    expect(await createAprendizadoService(repo, { ...deps, aleatorio: () => 0.1 }).sortearControle(scope)).toBe(false);
    const { repo: repoNovo } = repoFalso();
    const s = createAprendizadoService(repoNovo, deps);
    await s.registrarLote(scope, "L1", { controle: false, regras: 0, exemplos: 0 });
    await s.registrarDecisao(scope, entrada("p1", "aprovado"));
    await s.registrarDecisao(scope, entrada("p2", "editado", { edicao: { antes: { gancho: "a" }, depois: { gancho: "b" } } }));
    expect(await s.metricas(scope, 14)).toEqual({
      aprovados_de_primeira: 1, total_decididos: 2, taxa_edicao: 0.5, regeneracoes_medias: 0, periodo_dias: 14,
      sem_edicao: expect.objectContaining({ taxa: 0.5, aprovados_sem_edicao: 1, total_decididos: 2 }),
    });
  });

  it("regra de outro id ou workspace inválido: 404 e 503", async () => {
    const { repo } = repoFalso();
    const { deps } = depsFalsas(async () => ({ acao: "nenhuma" }));
    const s = createAprendizadoService(repo, deps);
    await expect(s.editarRegra(scope, "nao-e-uuid", false)).rejects.toMatchObject({ status: 404 });
    await expect(s.apagarRegra(scope, randomUUID())).rejects.toMatchObject({ status: 404 });
    await expect(s.listarRegras({ userId: "x", workspaceId: "y" })).rejects.toMatchObject({ status: 503 });
  });
});

describe("motor com aprendizado", () => {
  const brand = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;

  it("regras, exemplos e temas entram no CONTEXTO só quando existem", () => {
    const sem = montarContexto(brand, null, {});
    expect(sem).not.toHaveProperty("regras_do_founder");
    expect(sem).not.toHaveProperty("exemplos_aprovados");
    expect(sem).not.toHaveProperty("temas_a_evitar");
    const com = montarContexto(brand, null, {
      aprendizado: {
        regras: [{ perfil: "founder", regra: "Frases curtas — sem jargão" }],
        exemplos: [{ perfil: "founder", formato: "carrossel", gancho: "Um gancho", slides: [], legenda: "Legenda" }],
        temas_a_evitar: ["Relatório no celular"],
        assinatura: "x",
      },
    });
    expect(com.regras_do_founder).toEqual([{ perfil: "founder", regra: "Frases curtas, sem jargão" }]);
    expect(com.exemplos_aprovados).toHaveLength(1);
    expect(com.temas_a_evitar).toEqual(["Relatório no celular"]);
    expect(SISTEMA_MOTOR).toContain("regras_do_founder");
    expect(SISTEMA_MOTOR).toContain("exemplos_aprovados");
    expect(SISTEMA_MOTOR).toContain("temas_a_evitar");
  });

  it("decisão ou regra nova muda a chave do cache; sem aprendizado, a chave de antes", () => {
    const base = chaveCache("https://exemplo.com.br", null, [], "");
    expect(chaveCache("https://exemplo.com.br", null, [], "", "")).toBe(base);
    expect(chaveCache("https://exemplo.com.br", null, [], "", "abc")).toBe(`${base}#apr:abc`);
    expect(chaveCache("https://exemplo.com.br", null, [], "", "ctl")).not.toBe(base);
  });
});
