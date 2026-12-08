// Rodada 18, fidelidade aos fatos: o juiz barato. Aqui, sem IA de verdade (LLM falso): o que o código exige do veredito
// (a frase citada tem de estar no post, o fato de fonte tem de estar nas fontes), o que vai no pedido e o que vira portão.
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { fidelidadeLigada, julgarFidelidade, lerVeredito, pedidoDoJuiz, SISTEMA_FIDELIDADE, usoDoJuiz } from "@/lib/qualidade/fidelidade-juiz";
import { pontosParaConferir } from "@/lib/qualidade/fidelidade";

const POST = {
  id: "p1",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: "Cliente sumiu depois do orçamento",
  slides: [
    { titulo: "Cliente sumiu", texto: "A dona de uma loja de tintas pediu orçamento e sumiu por duas semanas." },
    { titulo: "A volta", texto: "Quando voltou, ela disse \"Eu só precisava de alguém que explicasse o preço\" e fechou o pedido." },
  ],
  legendas: { instagram: "Orçamento sem explicação perde cliente." },
  hashtags: [],
  padrao_inspirador: "x",
  por_que: "",
} as unknown as PostGerado;

const FONTES = ["A empresa vende software de orçamento para lojas de materiais. Uma cliente voltou depois de duas semanas e fechou o pedido."];

const veredito = (o: object) => JSON.stringify({ critica: "x", resultado: "Fail", ...o });
const llmQueResponde = (texto: string): LLM & { pedidos: string[] } => {
  const pedidos: string[] = [];
  return { nome: "falso", pedidos, gerar: async (_s, p) => (pedidos.push(p), texto) };
};

describe("lerVeredito: o código confere o que o juiz cita", () => {
  it("fica com o achado cuja frase está no post e diz em que lâmina", () => {
    const v = lerVeredito(veredito({ achados: [{ tipo: "fala", trecho: "ela disse \"Eu só precisava de alguém que explicasse o preço\"", por_que: "A fala não está nas fontes." }] }), POST, FONTES);
    expect(v?.achados).toHaveLength(1);
    expect(v?.achados[0].onde).toBe("lâmina 2");
    expect(v?.resultado).toBe("Fail");
  });

  it("descarta a citação que não está no post (o juiz inventou a frase)", () => {
    const v = lerVeredito(veredito({ achados: [{ tipo: "nome", trecho: "A Casa Aurora fechou o contrato na hora", por_que: "Nome que as fontes não trazem." }] }), POST, FONTES);
    expect(v?.achados).toEqual([]);
    expect(v?.resultado).toBe("Pass");
  });

  it("o resultado é Fail só quando sobra achado conferido, não pelo que o juiz escreveu", () => {
    const v = lerVeredito(veredito({ resultado: "Fail", achados: [] }), POST, FONTES);
    expect(v?.resultado).toBe("Pass");
    const w = lerVeredito(veredito({ resultado: "Pass", achados: [{ tipo: "detalhe", trecho: "sumiu por duas semanas", por_que: "x" }] }), POST, FONTES);
    expect(w?.resultado).toBe("Fail");
  });

  it("o fato da fonte só vale se está nas fontes; se não está, sai o campo e o achado fica", () => {
    const a = (fato: string) => ({ tipo: "detalhe", trecho: "A dona de uma loja de tintas pediu orçamento", por_que: "x", fato_da_fonte: fato });
    const ok = lerVeredito(veredito({ achados: [a("lojas de materiais")] }), POST, FONTES);
    expect(ok?.achados[0].fato_da_fonte).toBe("lojas de materiais");
    const inventado = lerVeredito(veredito({ achados: [a("pintores e lojistas de todo o país")] }), POST, FONTES);
    expect(inventado?.achados).toHaveLength(1);
    expect(inventado?.achados[0].fato_da_fonte).toBeUndefined();
  });

  it("aceita o JSON dentro de cerca de código e ignora tipo desconhecido", () => {
    const txt = "```json\n" + veredito({ achados: [{ tipo: "outra-coisa", trecho: "sumiu por duas semanas", por_que: "x" }] }) + "\n```";
    expect(lerVeredito(txt, POST, FONTES)?.achados[0].tipo).toBe("detalhe");
  });

  it("resposta fora do formato: null (o portão não decide, o post segue)", () => {
    expect(lerVeredito("não sei", POST, FONTES)).toBeNull();
    expect(lerVeredito(JSON.stringify({ achados: "nada" }), POST, FONTES)).toBeNull();
  });
});

describe("pedidoDoJuiz", () => {
  it("leva as fontes (no prefixo, que repete entre posts da mesma conta), o post por lugar e os pontos do código", () => {
    const pontos = pontosParaConferir(POST, FONTES);
    const { prefixo, pedido } = pedidoDoJuiz(POST, FONTES, pontos, { marca: "Orça Fácil", voz: { tipo: "founder", nome: "Rita" } });
    expect(prefixo).toContain("software de orçamento para lojas de materiais");
    expect(prefixo).toContain("Orça Fácil");
    expect(prefixo).toContain("Rita");
    expect(pedido).toContain("lâmina 2");
    expect(pedido).toContain("Eu só precisava de alguém que explicasse o preço");
    expect(pedido).toContain("PONTOS");
  });

  it("voz de marca (sem pessoa) diz isso ao juiz", () => {
    const { prefixo } = pedidoDoJuiz(POST, FONTES, [], { marca: "Orça Fácil", voz: { tipo: "marca" } });
    expect(prefixo).toMatch(/voz de marca/i);
  });

  it("o sistema traz o critério, o Pass/Fail e a regra da fala do founder", () => {
    expect(SISTEMA_FIDELIDADE).toContain("Pass");
    expect(SISTEMA_FIDELIDADE).toContain("Fail");
    expect(SISTEMA_FIDELIDADE).toMatch(/founder/);
    expect(SISTEMA_FIDELIDADE).not.toMatch(/—/);
  });
});

describe("julgarFidelidade", () => {
  it("um achado vira o portão 'fidelidade', com a frase citada entre « » e a lâmina no motivo", async () => {
    const llm = llmQueResponde(veredito({ achados: [{ tipo: "fala", trecho: "ela disse \"Eu só precisava de alguém que explicasse o preço\"", por_que: "A fala não está nas fontes." }] }));
    const r = await julgarFidelidade(llm, POST, FONTES, { marca: "Orça Fácil", voz: { tipo: "marca" } });
    expect(llm.pedidos).toHaveLength(1);
    expect(r.portao).toHaveLength(1);
    expect(r.portao[0].regra).toBe("fidelidade");
    expect(r.portao[0].motivo).toContain("«ela disse Eu só precisava de alguém que explicasse o preço»");
    expect(r.portao[0].motivo).toContain("lâmina 2");
  });

  it("post fiel: sem portão", async () => {
    const r = await julgarFidelidade(llmQueResponde(veredito({ resultado: "Pass", achados: [] })), POST, FONTES, { marca: "x", voz: { tipo: "marca" } });
    expect(r.portao).toEqual([]);
  });

  it("sem fontes não chama o juiz (nada para comparar) e não custa", async () => {
    const llm = llmQueResponde("{}");
    const r = await julgarFidelidade(llm, POST, [null, "  "], { marca: "x", voz: { tipo: "marca" } });
    expect(llm.pedidos).toHaveLength(0);
    expect(r).toMatchObject({ portao: [], dolares: 0 });
  });

  it("o juiz que falha ou devolve lixo não trava o post: sem portão", async () => {
    const quebrado: LLM = { nome: "falso", gerar: async () => { throw new Error("timeout"); } };
    const erro = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect((await julgarFidelidade(quebrado, POST, FONTES, { marca: "x", voz: { tipo: "marca" } })).portao).toEqual([]);
    expect((await julgarFidelidade(llmQueResponde("lixo"), POST, FONTES, { marca: "x", voz: { tipo: "marca" } })).portao).toEqual([]);
    erro.mockRestore();
  });

  it("usa o prefixo em cache quando o provedor tem", async () => {
    const chamadas: { prefixo: string; pedido: string }[] = [];
    const llm: LLM = {
      nome: "falso",
      gerar: async () => { throw new Error("não devia usar gerar"); },
      gerarComPrefixo: async (_s, prefixo, pedido) => (chamadas.push({ prefixo, pedido }), veredito({ resultado: "Pass", achados: [] })),
    };
    await julgarFidelidade(llm, POST, FONTES, { marca: "x", voz: { tipo: "marca" } });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].prefixo).toContain("software de orçamento");
  });
});

describe("fidelidadeLigada", () => {
  it("só com FIDELIDADE=1 (nada muda em produção sem a chave)", () => {
    const antes = process.env.FIDELIDADE;
    delete process.env.FIDELIDADE;
    expect(fidelidadeLigada()).toBe(false);
    process.env.FIDELIDADE = "1";
    expect(fidelidadeLigada()).toBe(true);
    process.env.FIDELIDADE = "0";
    expect(fidelidadeLigada()).toBe(false);
    if (antes === undefined) delete process.env.FIDELIDADE;
    else process.env.FIDELIDADE = antes;
  });
});

describe("usoDoJuiz: qual modelo julga", () => {
  it("o padrão é o modelo dos posts (Sonnet), que na prova achou o dobro do rápido; FIDELIDADE_JUIZ=rapido troca pelo Haiku", () => {
    expect(usoDoJuiz({})).toBe("posts");
    expect(usoDoJuiz({ FIDELIDADE_JUIZ: "rapido" })).toBe("rapido");
    expect(usoDoJuiz({ FIDELIDADE_JUIZ: "haiku" })).toBe("rapido");
    expect(usoDoJuiz({ FIDELIDADE_JUIZ: "qualquer" })).toBe("posts");
  });
});
