// Rodada 8.2 (acabamento antes da R9): capa antiga com foto que não combina com o negócio bloqueia, ponto duplo sai na
// leitura das pautas antigas, e a reunião de sexta diz a mesma coisa na tela e no e-mail.
import { describe, expect, it } from "vitest";
import { comRevisao, ITEM_FOTO_FORA, itensDeRevisao, pecaPronta, type PecaRevisavel } from "@/lib/motor/revisao";
import { humanizarAnalise } from "@/lib/motor/checar-numeros";
import { capasForaDoNegocio } from "@/lib/pautas";
import { NOTA_PARCIAL, notaParcial, reuniaoParaMostrar, type ReuniaoSexta } from "@/lib/reuniao/sexta";
import { montarEmailReuniao } from "@/lib/email/avisos";
import type { Analise } from "@/lib/types";

const ROUPA = "8c6a90b7-0000-4000-8000-000000000001";
const DELA = "403733cb-0000-4000-8000-000000000002";
const post = (o: Partial<PecaRevisavel> & { id?: string } = {}): PecaRevisavel & { id: string } => ({ id: "p1", gancho: "Gancho.", slides: [{ titulo: "T", texto: "Texto." }], legendas: { instagram: "Legenda." }, precisa_revisao: [], ...o });

describe("capa com foto que não combina com o negócio (R2)", () => {
  it("a foto do motor que está em 'não combinam' bloqueia; trocada, tirada ou liberada, solta", () => {
    const p = post({ midia_id: ROUPA });
    const fora = [ROUPA];
    expect(itensDeRevisao(p, { fotosForaDoNegocio: fora })).toEqual([{ texto: ITEM_FOTO_FORA, nivel: "bloqueia" }]);
    expect(pecaPronta(p, { fotosForaDoNegocio: fora })).toBe(false);
    expect(pecaPronta(p, { fotoDaCapa: `midia:${DELA}`, fotosForaDoNegocio: fora })).toBe(true); // trocou a foto
    expect(pecaPronta(p, { fotoDaCapa: null, fotosForaDoNegocio: fora })).toBe(true); // capa sem foto
    expect(pecaPronta(p, { fotosForaDoNegocio: [] })).toBe(true); // "Usar mesmo assim" (sai do conjunto)
  });

  it("sem contexto vale o que o servidor mandou; o item derivado não vai para precisa_revisao", () => {
    const doServidor = comRevisao(post({ midia_id: ROUPA }), { fotosForaDoNegocio: [ROUPA] });
    expect(doServidor.revisao?.[0]).toEqual({ texto: ITEM_FOTO_FORA, nivel: "bloqueia" });
    expect(doServidor.precisa_revisao).toEqual([]);
    expect(pecaPronta(doServidor)).toBe(false);
    expect(pecaPronta(doServidor, { fotosForaDoNegocio: [] })).toBe(true);
  });

  it("leitura da pauta: a capa do motor e a da personalização contam; falha na consulta deixa a pauta como estava", async () => {
    const analise = { id: "A", posts: [post({ id: "p1", midia_id: ROUPA }), post({ id: "p2", midia_id: ROUPA }), post({ id: "p3", midia_id: DELA })] } as unknown as Analise;
    const pedidos: string[][] = [];
    const fora = async (_s: unknown, ids: string[]) => (pedidos.push(ids), new Set([ROUPA]));
    const scope = { userId: "u", workspaceId: "w" } as never;
    const r = await capasForaDoNegocio(scope, analise, { p2: { foto: null } }, fora);
    expect(pedidos).toEqual([[ROUPA, DELA]]);
    expect(r.posts.map((p) => pecaPronta(p as PecaRevisavel))).toEqual([false, true, true]);
    const falhou = await capasForaDoNegocio(scope, analise, {}, async () => { throw new Error("embedding fora"); });
    expect(falhou).toBe(analise);
  });
});

describe("ponto duplo na leitura das pautas antigas (R6)", () => {
  it("sai do gancho, das lâminas, das legendas e do roteiro; reticências ficam", () => {
    const antiga = {
      id: "A", resumo_negocio: "", publico: "", tom_de_voz: "", posicionamento: "", pilares: [], diagnostico: [], estrategia: [], avisos: [],
      posts: [post({ gancho: "Feito para você..", slides: [{ titulo: "Pense..", texto: "E então... decidi." }], legendas: { instagram: "Confie de você..\n\nEu esperei..." } })],
      roteiros: [{ id: "v1", titulo: "Vídeo..", gancho: "Olha..", cenas: [{ fala: "Fala.." }], chamada_final: "Me conta..", legenda: "Ok..", rede: "instagram", duracao_seg: 30 }],
    } as unknown as Analise;
    const r = humanizarAnalise(antiga);
    const p = r.posts[0] as PecaRevisavel;
    expect(p.gancho).toBe("Feito para você.");
    expect(p.slides).toEqual([{ titulo: "Pense.", texto: "E então... decidi." }]);
    expect(p.legendas?.instagram).toBe("Confie de você.\n\nEu esperei...");
    const v = (r as unknown as { roteiros: PecaRevisavel[] }).roteiros[0];
    expect([v.titulo, v.gancho, v.cenas?.[0].fala, v.chamada_final, v.legenda]).toEqual(["Vídeo.", "Olha.", "Fala.", "Me conta.", "Ok."]);
  });
});

describe("reunião de sexta: tela e e-mail dizem a mesma coisa (R5)", () => {
  const guardada = (o: Partial<ReuniaoSexta> = {}): ReuniaoSexta => ({
    tipo: "reuniao", semana: "2026-09-28",
    funcionou: "Você publicou 4 posts, mas os números ainda não chegaram.", porque: "Sem medir os posts, não dá para dizer o que funcionou.", muda: "A próxima pauta segue o seu contexto.",
    aprovar: [{ aba: "pauta", quantos: 5, texto: "5 posts da pauta esperam o seu sim ou não." }],
    numeros: { publicados: 4, medidos: 0, alcance: null, comentarios: 0, negocio: 0 }, parcial: true, ...o,
  });
  const links = { nome: "Ana", marca: "Método Claro", linkResultados: "r", linkPauta: "p", linkCaixa: "c", linkDescadastro: "d", linkPreferencias: "pr" };

  it("a causa do achado: guardada antes da correção com 'parcial' e nenhum número; a tela agora tira a nota, como o e-mail", () => {
    const tela = reuniaoParaMostrar(guardada(), { posts: 6, mensagens: 0 }, new Date())!;
    expect(tela.parcial).toBe(false);
    expect(notaParcial(tela)).toBeNull();
    expect(montarEmailReuniao(tela, links).texto).not.toContain(NOTA_PARCIAL);
    expect(tela.aprovar).toEqual([{ aba: "pauta", quantos: 6, texto: "6 posts da pauta esperam o seu sim ou não." }]);
  });

  it("com número medido e leitura de 24 h, a mesma nota aparece nos dois", () => {
    const r = reuniaoParaMostrar(guardada({ numeros: { publicados: 4, medidos: 2, alcance: 500, comentarios: 1, negocio: 0 } }), { posts: 0, mensagens: 0 }, new Date())!;
    expect(notaParcial(r)).toBe(NOTA_PARCIAL);
    expect(montarEmailReuniao(r, links).texto).toContain(NOTA_PARCIAL);
    expect(r.aprovar).toEqual([]);
  });

  it("as 3 frases da tela são as do e-mail, palavra por palavra", () => {
    const r = reuniaoParaMostrar(guardada(), { posts: 1, mensagens: 0 }, new Date())!;
    const email = montarEmailReuniao(r, links).texto;
    for (const f of [r.funcionou, r.porque, r.muda]) expect(email).toContain(f);
  });

  it("empurrão guardado é refeito com a contagem de agora; sem peça pronta, a tela não mostra nada", () => {
    const e = guardada({ tipo: "empurrao", funcionou: "5 posts da sua pauta estão prontos.", porque: "", muda: "" });
    expect(reuniaoParaMostrar(e, { posts: 6, mensagens: 0 }, new Date())!.funcionou).toMatch(/^6 posts da sua pauta estão prontos/);
    expect(reuniaoParaMostrar(e, { posts: 0, mensagens: 0 }, new Date())).toBeNull();
  });
});
