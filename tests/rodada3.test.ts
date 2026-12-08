import { describe, expect, it, vi } from "vitest";
import { ajustarRoteiro, aplicarPatchRoteiro, tiquesDoRoteiro } from "@/lib/aprendizado/ajuste";
import { AVISO_REVISAO_TIQUES } from "@/lib/aprendizado/tiques";
import { corpoDecisaoSchema, decisaoParaGravar } from "@/lib/aprendizado";
import { decisaoEnsina, montarPromptRegra } from "@/lib/aprendizado/regras";
import type { LLM } from "@/lib/llm";
import type { RoteiroVideo } from "@/lib/motor/contrato";

const roteiro = (): RoteiroVideo => ({
  id: "L1-v1", titulo: "Por que escolhi um público só", rede: "instagram", duracao_seg: 40,
  gancho: "Eu atendia todo mundo e vendia pouco.",
  cenas: [{ fala: "Durante 2 anos eu atendi qualquer cliente.", tela: "2 anos" }, { fala: "Aí escolhi só clínicas." }, { fala: "E as vendas dobraram." }],
  chamada_final: "Comenta qual público você atende.", legenda: "Escolher um público só mudou tudo.", dica_gravacao: "Grave em pé, perto da janela.",
});
const modelo = (...respostas: string[]) => {
  let i = 0;
  return { nome: "falso", gerar: vi.fn(async () => respostas[Math.min(i++, respostas.length - 1)]) } as unknown as LLM & { gerar: ReturnType<typeof vi.fn> };
};

describe("ajuste do roteiro", () => {
  it("aplica só o patch: cena sem texto na tela fica sem o campo", () => {
    const r = aplicarPatchRoteiro(roteiro(), { gancho: "Atender todo mundo me deixou sem vendas", cenas: [{ fala: "Primeira", tela: "" }, { fala: "Segunda", tela: "Tela" }] });
    expect(r.gancho).toBe("Atender todo mundo me deixou sem vendas");
    expect(r.cenas).toEqual([{ fala: "Primeira" }, { fala: "Segunda", tela: "Tela" }]);
    expect(r.legenda).toBe(roteiro().legenda);
    expect(r.id).toBe("L1-v1");
  });

  it("pedido claro devolve o roteiro novo e as mudanças; número novo sem fonte sai do texto", async () => {
    const m = modelo(JSON.stringify({ status: "ok", patch: { gancho: "Em 2 anos atendi 300 clientes e vendi pouco." }, mudancas: ["Gancho com número"] }));
    const r = await ajustarRoteiro(roteiro(), "coloca o tempo no gancho", { llm: m });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.roteiro.gancho).toContain("2 anos");
    expect(r.roteiro.gancho).not.toContain("300");
    expect(r.mudancas).toEqual(["Gancho com número"]);
    expect(m.gerar.mock.calls[0][1]).toContain("PEDIDO:");
  });

  it("pedido ambíguo vira pergunta", async () => {
    const r = await ajustarRoteiro(roteiro(), "muda aquilo", { llm: modelo(JSON.stringify({ status: "pergunta", pergunta: "Qual parte: o gancho ou as cenas?" })) });
    expect(r).toEqual({ status: "pergunta", pergunta: "Qual parte: o gancho ou as cenas?" });
  });

  it("tique volta ao modelo uma vez; se sobrar, vai para revisão", async () => {
    const comTique = JSON.stringify({ status: "ok", patch: { gancho: "Escolher um público não é limitar, é crescer." }, mudancas: ["Gancho novo"] });
    const limpo = JSON.stringify({ status: "ok", patch: { gancho: "Escolher um público me fez crescer." }, mudancas: ["Tirei a construção"] });
    const corrigido = await ajustarRoteiro(roteiro(), "gancho mais forte", { llm: modelo(comTique, limpo) });
    expect(corrigido.status === "ok" && corrigido.roteiro.gancho).toBe("Escolher um público me fez crescer.");
    expect(corrigido.status === "ok" && corrigido.roteiro.precisa_revisao).toBeUndefined();
    const teimoso = await ajustarRoteiro(roteiro(), "gancho mais forte", { llm: modelo(comTique) });
    expect(teimoso.status === "ok" && teimoso.roteiro.precisa_revisao?.[0]).toContain(AVISO_REVISAO_TIQUES);
    expect(tiquesDoRoteiro({ ...roteiro(), cenas: [{ fala: "Isso é rápido, simples e eficiente" }, { fala: "ok" }] })[0]).toContain("cena 1");
  });

  it("resposta fora do formato duas vezes: erro", async () => {
    await expect(ajustarRoteiro(roteiro(), "mais curto", { llm: modelo("lixo") })).rejects.toThrow(/ajuste sem resposta válida/);
  });
});

describe("decisão sobre roteiro", () => {
  const corpo = {
    tipo: "roteiro", analise_id: "L1", roteiro_id: "L1-v1", decisao: "editado", roteiro: roteiro(),
    edicao: { antes: { gancho: "Eu atendia todo mundo e vendia pouco." }, depois: { gancho: "Atender todo mundo me deixou sem vendas." } },
  };

  it("mesma rota: com tipo roteiro vira decisão de roteiro (perfil founder); sem tipo continua post", () => {
    const d = decisaoParaGravar(corpoDecisaoSchema.parse(corpo));
    expect(d).toMatchObject({ tipo: "roteiro", post_id: "L1-v1", perfil: "founder", decisao: "editado" });
    expect(decisaoEnsina(d)).toBe(true);
    const prompt = montarPromptRegra(d, []);
    expect(prompt).toContain('"roteiro_de_video"');
    expect(prompt).toContain("Atender todo mundo me deixou sem vendas.");
    const post = corpoDecisaoSchema.parse({ analise_id: "L1", post_id: "p1", decisao: "aprovado", post: { gancho: "Oi", slides: [], legendas: {} } });
    expect(decisaoParaGravar(post).tipo).toBe("post");
  });

  it("recusa campo de post em decisão de roteiro e o contrário", () => {
    expect(corpoDecisaoSchema.safeParse({ ...corpo, post_id: "x" }).success).toBe(false);
    expect(corpoDecisaoSchema.safeParse({ ...corpo, tipo: "outro" }).success).toBe(false);
    expect(corpoDecisaoSchema.safeParse({ analise_id: "L1", post_id: "p1", decisao: "aprovado", roteiro: roteiro() }).success).toBe(false);
  });
});
