// Rodada 19 (Forja, Onda 2b, item 3): a prevenção no escritor. Dois pedaços, os dois atrás de ALTERNANCIA=1 (sem a chave, o texto e o
// CONTEXTO são os de antes, byte a byte: gabarito em r19-alternancia-igual.test.ts):
//  1. o pensamento entre aspas ("pensa o gestor: ...") entra, por princípio, na regra de não inventar fala: o pedido de cada post diz que fala e
//     pensamento de pessoa são fato como qualquer outro;
//  2. o corte das provas, dos produtos, da proposta do site e da memória que chega ao escritor sobe para o que o juiz da fidelidade lê, para ele
//     ter o detalhe real em vez de inventar.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto, siteExtraido } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { pautaComEstrategia } from "@/lib/motor/estrategista";
import { corteDaMemoria, LINHA_DA_PREVENCAO } from "@/lib/motor/alternancia";
import type { MemoriaMotor } from "@/lib/memoria/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;

const LONGO = (n: number, base = "Uma cliente chegou com a conta aberta e a planilha cheia de erros; mostramos item por item o que estava duplicado") => `${base}${" e depois a gente revisou o que sobrou com ela".repeat(Math.ceil(n / 50))}`.slice(0, n);
const brandLongo = {
  ...cora,
  provas: [LONGO(560, "Case: a distribuidora reduziu o tempo de fechamento do caixa de 5 dias para 1 dia com a nossa conciliação")],
  description: LONGO(650, "Plataforma de cobrança e conciliação para pequenas empresas que fecham o caixa na mão"),
};
const memoria = (texto: string, tipo = "historia"): MemoriaMotor => ({
  itens: [{ id: id(1), perfil: "founder", tipo, texto, fonte: "manual", usado_em_posts: 0, similaridade: null }] as MemoriaMotor["itens"],
  estilo: {},
});

describe("o corte que chega ao escritor", () => {
  it("sem a chave, o site e a memória são cortados como sempre (proposta 300, provas 220, memória 400)", () => {
    const s = siteExtraido(brandLongo as never);
    expect(s.proposta.length).toBeLessThanOrEqual(300);
    expect(s.provas.every((p) => p.length <= 220)).toBe(true);
    const ctx = montarContexto(brandLongo as never, pref, { memoria: memoria(LONGO(650)) });
    expect(ctx.memoria_founder?.[0].texto.length).toBeLessThanOrEqual(400);
  });

  it("com a chave, sobe: proposta 700, provas 600, produtos 300, memória até o limite do tipo (700 para história e caso)", () => {
    const s = siteExtraido(brandLongo as never, true);
    expect(s.proposta.length).toBeGreaterThan(300);
    expect(s.proposta.length).toBeLessThanOrEqual(700);
    expect(Math.max(...s.provas.map((p) => p.length))).toBeGreaterThan(220);
    expect(s.provas.every((p) => p.length <= 600)).toBe(true);
    const ctx = montarContexto(brandLongo as never, pref, { memoria: memoria(LONGO(650)), alternancia: true });
    expect(ctx.memoria_founder?.[0].texto.length).toBeGreaterThan(400);
    expect(ctx.memoria_founder?.[0].texto.length).toBeLessThanOrEqual(700);
  });

  it("com a chave, o item que não é história nem caso fica no limite dele (400)", () => {
    const ctx = montarContexto(brandLongo as never, pref, { memoria: memoria(LONGO(500), "opiniao"), alternancia: true });
    expect(ctx.memoria_founder?.[0].texto.length).toBeLessThanOrEqual(400);
  });

  it("corteDaMemoria: 400 sem a chave; com ela, o limite do tipo", () => {
    expect(corteDaMemoria(false, "historia")).toBe(400);
    expect(corteDaMemoria(true, "historia")).toBe(700);
    expect(corteDaMemoria(true, "cliente")).toBe(700);
    expect(corteDaMemoria(true, "opiniao")).toBe(400);
    expect(corteDaMemoria(true, undefined)).toBe(400);
  });

  it("a memória que a pauta reserva ao post também sobe com a chave (é o texto que o escritor lê no pedido do post)", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria(LONGO(650)) });
    const ctxLargo = montarContexto(cora, pref, { memoria: memoria(LONGO(650)), alternancia: true });
    const sem = pautaDoLote(ctx, 1);
    const com = pautaDoLote(ctxLargo, 1, null, { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } });
    expect(sem[0].memoria[0].texto.length).toBeLessThanOrEqual(400);
    expect(com[0].memoria[0].texto.length).toBeGreaterThan(400);
    expect(com[0].memoria[0].texto.length).toBeLessThanOrEqual(700);
  });

  it("e a que a estratégia devolve ao post (pautaComEstrategia) também", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria(LONGO(650)), alternancia: true });
    const alt = { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } };
    const pauta = pautaDoLote(ctx, 1, null, alt);
    const estrategia = { o_que_funciona: [], vagas: new Map([["p1", { objetivo: "", leitor: "", sente: "", teste_do_leitor: "", assunto: "assunto", fatos: [], memoria_usada: [id(1)], viral: { tipo: "nenhum" as const, id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel" as const, ganchos: [], gancho: "Gancho de teste curto", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "" }]]) };
    expect(pautaComEstrategia(ctx, pauta, estrategia, [], null, alt, null)[0].memoria[0].texto.length).toBeGreaterThan(400);
    // Sem a chave na pauta (historico sem alternancia), o corte é o de sempre, mesmo que o CONTEXTO já traga o texto maior.
    expect(pautaComEstrategia(ctx, pautaDoLote(ctx, 1), estrategia, [], null, {}, null)[0].memoria[0].texto.length).toBeLessThanOrEqual(400);
  });
});

describe("a prevenção da fala e do pensamento inventados no pedido do post", () => {
  const ctx = montarContexto(cora, pref, { memoria: memoria("Abri a empresa depois de fechar o caixa no papel por 5 anos.") });
  const sem = pautaDoLote(ctx, 2);
  const com = pautaDoLote(ctx, 2, null, { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } });

  it("a pauta marca a prevenção só com a chave", () => {
    expect(sem.every((p) => !p.prevencao)).toBe(true);
    expect(com.filter((p) => !p.vaga).every((p) => p.prevencao === true)).toBe(true);
  });

  it("o pedido leva a linha da prevenção só quando a vaga a pede", () => {
    expect(pedidoDoPost(sem, 0)).not.toContain(LINHA_DA_PREVENCAO);
    expect(pedidoDoPost(com, 0)).toContain(LINHA_DA_PREVENCAO);
  });

  it("a linha diz, por princípio, que fala e pensamento de pessoa são fato; contar no presente ou dizer 'pensa' não os torna hipotéticos; sem fala literal, sem aspas", () => {
    expect(LINHA_DA_PREVENCAO).toMatch(/pensamento/i);
    expect(LINHA_DA_PREVENCAO).toMatch(/pensa/i);
    expect(LINHA_DA_PREVENCAO).toMatch(/presente/i);
    expect(LINHA_DA_PREVENCAO).toMatch(/sem aspas/i);
    expect(LINHA_DA_PREVENCAO).not.toMatch(/—|grátis|gratuito|\bfree\b/i);
    expect(LINHA_DA_PREVENCAO.split("\n")).toHaveLength(1);
  });

  it("a linha entra antes do fecho do pedido (o JSON de saída continua por último)", () => {
    const linhas = pedidoDoPost(com, 0).split("\n");
    expect(linhas.findIndex((l) => l === LINHA_DA_PREVENCAO)).toBeGreaterThan(-1);
    expect(linhas[linhas.length - 1]).toMatch(/^Devolva só este JSON/);
  });
});
