// Rodada 18 (Forja, versão segura): a cadeia da prova cobre o roteiro e, para isso, pedirEstrategia aceita uma entrada só com a vaga de
// vídeo (pauta de posts vazia). Aqui se prova que isso não muda nada em produção: com vaga de post o resultado é o mesmo de antes (a
// pauta vem de pautaComEstrategia, a função que o código antigo chamava), sem vaga nenhuma segue "pauta vazia" sem chamar o modelo, e
// a produção nunca manda pauta de post vazia (o motor tem pelo menos uma vaga, em pautaDoLote e na quantidade do engine).
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros } from "@/lib/motor/paralelo";
import { lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, pedirEstrategia, type EntradaEstrategista } from "@/lib/motor/estrategista";
import type { LLM } from "@/lib/llm";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const ctx = montarContexto(cora, pref, {});
const pauta = pautaDoLote(ctx, 2, null, {}, null);

const gancho = (texto: string) => ({ texto, tipo: "cena", arquetipo: "confronto", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 });
const vaga = (v: string, formato: string, g: string) => ({
  vaga: v, objetivo_do_post: "gerar_clientes", leitor: "Dono de empresa", o_que_o_leitor_sente: "vergonha de cobrar", assunto: `Assunto da vaga ${v}`, fatos_que_sustentam: [], memoria_usada: [],
  forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato, ganchos: [gancho(g)], gancho_escolhido: g, por_que_este: "cena",
});
const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["cena concreta"], vagas });
const llm = (texto: string) => {
  const pedidos: string[] = [];
  return { pedidos, modelo: { nome: "falso", gerar: async (_s: string, p: string) => (pedidos.push(p), texto) } as unknown as LLM };
};
const base = (): EntradaEstrategista => ({ ctx, pauta, candidatos: [], servem: pauta.map(() => []), concorrentes: [] });

describe("pedirEstrategia: o que a cadeia do roteiro mexeu não muda a produção", () => {
  it("com vaga de post, a pauta devolvida é a de pautaComEstrategia e a estratégia a de lerEstrategia, e o pedido ao modelo é o de pedidoDoEstrategista", async () => {
    const texto = resposta([vaga(pauta[0].post_id, "carrossel", "Eu tinha vergonha de cobrar"), vaga(pauta[1].post_id, "carrossel", "Toda segunda três boletos vencem")]);
    const { modelo, pedidos } = llm(texto);
    const e = base();
    const r = await pedirEstrategia(modelo, e);
    const estrategia = lerEstrategia(texto, e)!;
    expect(r.estrategia?.vagas.size).toBe(2);
    expect([...r.estrategia!.vagas.entries()]).toEqual([...estrategia.vagas.entries()]);
    expect(r.pauta).toEqual(pautaComEstrategia(ctx, pauta, estrategia, [], undefined, {}, undefined));
    expect(pedidos).toEqual([pedidoDoEstrategista(e)]);
  });

  it("sem vaga de post e sem vaga de vídeo, segue 'pauta vazia' e o modelo nem é chamado", async () => {
    const { modelo, pedidos } = llm("{}");
    const r = await pedirEstrategia(modelo, { ...base(), pauta: [], servem: [] });
    expect(r.estrategia).toBeNull();
    expect(r.erro).toBe("pauta vazia");
    const comListaVazia = await pedirEstrategia(modelo, { ...base(), pauta: [], servem: [], roteiros: [] });
    expect(comListaVazia.erro).toBe("pauta vazia");
    expect(pedidos).toHaveLength(0);
  });

  it("a produção nunca manda pauta de post vazia: pautaDoLote tem pelo menos uma vaga, mesmo com quantidade zero ou negativa", () => {
    for (const q of [0, -3, 1, 2]) expect(pautaDoLote(ctx, q, null, {}, null).length, `quantidade ${q}`).toBeGreaterThanOrEqual(1);
  });

  it("só a entrada com a vaga de vídeo e sem vaga de post (a da prova) segue o caminho novo, e devolve a estratégia da vaga v1 sem refazer a pauta de posts", async () => {
    const roteiros = pautaDosRoteiros(ctx, pauta, 1);
    const e: EntradaEstrategista = { ...base(), pauta: [], servem: [], roteiros, candidatosVideo: [] };
    const { modelo } = llm(resposta([vaga("v1", "roteiro", "Todo mês alguém me pergunta isso")]));
    const r = await pedirEstrategia(modelo, e);
    expect(r.estrategia?.vagas.get("v1")?.formato).toBe("roteiro");
    expect(r.pauta).toEqual([]);
  });
});
