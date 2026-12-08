// Rodada 14: a humanização (src/lib/motor/humanizar.ts) com modelo falso, e o casamento que recusa e troca o fato.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado, Rede } from "@/lib/types";
import { aplicarReescrita, humanizarLigado, humanizarPosts, motivoParaDescartar, pedidoDaPeca } from "@/lib/motor/humanizar";
import { viral } from "./fixtures-r13";
import type { CandidatoOrigem } from "@/lib/radar/origem";

const post = (): PostGerado => ({
  id: "r14-1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", trilho: "founder",
  gancho: "Conferir extrato na mão custou R$ 6 mil ao Jairo.",
  slides: [
    { titulo: "Conferir extrato na mão custou R$ 6 mil ao Jairo.", texto: "" },
    { titulo: "A sexta inteira no extrato", texto: "Ele passou o dia conferindo. Cobrança tem cara de gente ou não funciona.", visual: { tipo: "grifo", trecho: "o dia conferindo" } },
    { titulo: "O que mudou", texto: "Hoje ele abre o painel na segunda." },
  ],
  legendas: { instagram: "Conferir extrato na mão custou R$ 6 mil ao Jairo.\n\nEle passou a sexta conferindo.\n\n#cobranca" } as Record<Rede, string>,
  hashtags: ["cobranca"], padrao_inspirador: "", por_que: "", destaque: "R$ 6 mil",
});
const boa = {
  id: "r14-1",
  gancho: "O Jairo perdeu R$ 6 mil conferindo extrato na mão.",
  laminas: [
    { titulo: "O Jairo perdeu R$ 6 mil conferindo extrato na mão.", texto: "" },
    { titulo: "A sexta inteira no extrato", texto: "Ele passou o dia conferindo, linha por linha." },
    { titulo: "O que mudou", texto: "Hoje ele abre o painel na segunda." },
  ],
  legenda: "O Jairo perdeu R$ 6 mil conferindo extrato na mão.\n\nEle passou a sexta conferindo.",
};

describe("humanizar: o código confere a reescrita", () => {
  it("liga só com HUMANIZAR", () => {
    expect(humanizarLigado({ HUMANIZAR: "opus" })).toBe(true);
    expect(humanizarLigado({})).toBe(false);
  });
  it("aceita a reescrita que mantém números, nomes, lâminas e orçamento", () => {
    expect(motivoParaDescartar(post(), boa)).toBeNull();
  });
  it.each([
    ["mudou um número", { ...boa, gancho: "O Jairo perdeu R$ 7 mil conferindo extrato na mão." }],
    ["trouxe nome novo", { ...boa, laminas: [boa.laminas[0], { titulo: "A sexta inteira no extrato", texto: "Ele e a Marta passaram o dia." }, boa.laminas[2]] }],
    ["mudou o número de lâminas", { ...boa, laminas: boa.laminas.slice(0, 2) }],
    ["travessão", { ...boa, legenda: "O Jairo perdeu R$ 6 mil — conferindo extrato." }],
    ["texto do slide 3 maior", { ...boa, laminas: [boa.laminas[0], boa.laminas[1], { titulo: "O que mudou", texto: "Hoje ele abre o painel na segunda de manhã, cedo, antes de todo mundo chegar." }] }],
  ])("descarta quando %s", (motivo, r) => {
    expect(motivoParaDescartar(post(), r)).toBe(motivo);
  });
  it("descarta a reescrita que traz mais marcas de IA do que tirou", () => {
    const pior = { ...boa, laminas: [boa.laminas[0], { titulo: "A sexta inteira", texto: "Não era descuido. Era cansaço." }, { titulo: "O que mudou", texto: "Aprendi que gente cansa." }] };
    expect(motivoParaDescartar(post(), pior)).toBe("trouxe marcas de IA");
  });
  it("aplica: a capa acompanha o gancho, o grifo sem o trecho sai, o destaque fica se ainda está na capa e as legendas são refeitas", () => {
    const p = aplicarReescrita(post(), boa);
    expect(p.slides[0].titulo).toBe(boa.gancho);
    expect(p.slides[1].visual).toEqual({ tipo: "grifo", trecho: "o dia conferindo" });
    const semTrecho = aplicarReescrita(post(), { ...boa, laminas: [boa.laminas[0], { titulo: "A sexta inteira no extrato", texto: "Ele conferiu linha por linha." }, boa.laminas[2]] });
    expect(semTrecho.slides[1].visual).toBeUndefined();
    expect(p.destaque).toBe("R$ 6 mil");
    expect(p.legendas.instagram).toBe(`${boa.legenda}\n\n#cobranca`);
  });
  it("o pedido leva o orçamento de palavras e as marcas que o detector achou", () => {
    const pedido = pedidoDaPeca(post());
    expect(pedido).toMatch(/"orcamento":\[\{"titulo":10,"texto":0\}/);
    expect(pedido).toMatch(/frase-de-efeito/);
  });
  it("com modelo falso: a boa entra, a que muda número fica a original, a falha não derruba", async () => {
    const llm = (r: object | string): LLM => ({ nome: "falso", gerar: async () => (typeof r === "string" ? r : JSON.stringify({ pecas: [r] })) });
    expect((await humanizarPosts([post()], llm(boa))).posts[0].gancho).toBe(boa.gancho);
    const ruim = await humanizarPosts([post()], llm({ ...boa, gancho: "O Jairo perdeu R$ 9 mil." }));
    expect(ruim.posts[0].gancho).toBe(post().gancho);
    expect(ruim.descartados).toBe(1);
    const falha = await humanizarPosts([post()], llm("não é json"));
    expect(falha.falhas).toBe(1);
    expect((await humanizarPosts([post()], null)).humanizados).toBe(0);
  });
});

describe("casamento: recusa e troca do fato", () => {
  it("a vaga com recusa fica sem o viral recusado; a troca do fato vale só para um fato livre", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const { pautaDoLote } = await import("@/lib/motor/paralelo");
    const { casarViraisComPauta } = await import("@/lib/motor/casamento");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
    const id = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-00000000000${n}`;
    const memoria = {
      itens: [1, 2, 3].map((n) => ({ id: id(n), perfil: "founder", tipo: "historia", texto: `Fato ${n}: uma cliente perdeu R$ ${n}00 com boleto atrasado.`, fonte: "manual", usado_em_posts: 0, similaridade: null })),
      estilo: {},
    };
    const ctx = montarContexto(cora, pref, { memoria: memoria as never });
    const posts = ["a", "b", "c"].map((x, i) => ({ viral: viral(x, { multiplo: 30 - i }), emprestado: false }) as CandidatoOrigem);
    const virais = { nicho: "fintech" as const, posts, videos: [] };
    const pauta = pautaDoLote(ctx, 1, null, {}, virais as never);
    const livre = [id(1), id(2), id(3)].find((x) => !pauta[0].memoria.some((m) => m.id === x))!;
    const resposta = { escolhas: [{ vaga: "p1", viral_id: "", recusa: ["a"], memoria_id: livre }] };
    const llm = { nome: "falso", gerar: async () => JSON.stringify(resposta) };
    const r = await casarViraisComPauta(llm, { ctx, pauta, roteiros: [], virais: virais as never });
    expect(r.pauta[0].origem?.viral.id).not.toBe("a");
    expect(r.pauta[0].memoria[0].id).toBe(livre);
  });
});
