// Rodada 15B, consertos da revisão da Prisma (docs/rodada-15b/revisao.md) na parte da Forja: pedir ajuste passa pela
// pontuação e pela origem dos números; regionalismo sem falso positivo ("tu", "visse", "fora do horário", "do sul").
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import { ajustarPost } from "@/lib/aprendizado/ajuste";
import { portao } from "@/lib/qualidade/portao";
import { lerRegionalismo } from "@/lib/motor/marca-voz";

const post = (): PostGerado => ({
  id: "a-p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho",
  gancho: "Fechei 12 lojas\nSem anúncio", slides: [{ titulo: "Fechei 12 lojas", texto: "Sem anúncio" }, { titulo: "O começo", texto: "Porta a porta." }],
  legendas: { instagram: "Fechei 12 lojas sem anúncio." } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "x", por_que: "",
  origem_numeros: [{ numero: "12", fonte: "site", trecho: "Já são 12 lojas atendidas em Porto Alegre." }],
} as PostGerado);
const modelo = (resposta: unknown) => ({ nome: "falso", gerar: vi.fn(async () => JSON.stringify(resposta)) }) as unknown as LLM;

describe("pedir ajuste passa pela pontuação e pela origem dos números", () => {
  it("frase por linha, sem exclamação, e a origem de cada número (a de antes e a do pedido)", async () => {
    const r = await ajustarPost(post(), "agora são 40 lojas", {
      llm: modelo({ status: "ok", patch: { gancho: "Fechei 40 lojas! Sem anúncio.", slides: [{ titulo: "Fechei 40 lojas.", texto: "Sem anúncio" }, { titulo: "O começo", texto: "Porta a porta. Eram 12 lojas no primeiro ano." }] }, mudancas: ["Número novo"], refazer_capa: false }),
      rapido: null,
    });
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    expect(r.post.gancho).toBe("Fechei 40 lojas\nSem anúncio");
    expect(r.post.slides[0].titulo).toBe("Fechei 40 lojas");
    expect(r.post.slides[1].texto).toBe("Porta a porta\nEram 12 lojas no primeiro ano.");
    expect(r.post.origem_numeros).toEqual([
      { numero: "40", fonte: "respostas", trecho: "agora são 40 lojas" },
      { numero: "12", fonte: "site", trecho: "Já são 12 lojas atendidas em Porto Alegre." },
    ]);
  });
});

describe("regionalismo sem falso positivo", () => {
  const comLegenda = (legenda: string) => ({ ...post(), legendas: { instagram: legenda } as PostGerado["legendas"] });
  const codigos = (p: PostGerado, regionalismo: string | null) => portao(p, { regionalismo }).map((r) => r.codigo);

  it("'tu' e 'visse' não são marca regional no portão; 'bah' é", () => {
    expect(codigos(comLegenda("Se você visse o caixa no fim do mês, tu também mudaria.\n\nSalve para lembrar."), null)).not.toContain("regionalismo");
    expect(codigos(comLegenda("Bah, o caixa não fechava.\n\nSalve para lembrar."), null)).toContain("regionalismo");
  });

  it("'fora do horário' não é gente de fora; 'fora do Sul' é", () => {
    expect(codigos(comLegenda("Bah, que mate.\n\nManda para quem toma mate fora do horário."), "gaúcho")).not.toContain("regionalismo");
    expect(codigos(comLegenda("Bah, que mate.\n\nManda para quem procura erva boa fora do Sul."), "gaúcho")).toContain("regionalismo");
    expect(codigos(comLegenda("Bah, que mate.\n\nManda para quem é de outro estado."), "gaúcho")).toContain("regionalismo");
  });

  it("decisão do Bruno: texto como 'somos do sul' não liga; a conta que escreve assim em 2 legendas, sim", () => {
    expect(lerRegionalismo({ descricoes: ["Somos do sul e atendemos clientes do sul de Minas, com voz próxima."] })).toBeNull();
    expect(lerRegionalismo({ legendas: ["Bah, que dia.", "Tri bom esse mate, tchê."] })).toMatchObject({ jeito: "gaúcho", origem: "conta" });
    expect(lerRegionalismo({ legendas: ["Bah, que dia."] })).toBeNull();
    // Descrever a voz com sotaque, explicitamente, ainda vale.
    expect(lerRegionalismo({ descricoes: ["A marca escreve com sotaque gaúcho, com bah e tri."] })).toMatchObject({ jeito: "gaúcho" });
  });
});

describe("a prévia ao vivo já sai com a pontuação da régua", () => {
  it("gancho em batidas e lâmina frase por linha, sem exclamação", async () => {
    const { criarOuvinteAoVivo } = await import("@/lib/engine/ao-vivo");
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!;
    const saida = JSON.stringify({ posts: [{ post_id: "p1", trilho: "empresa", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Ela pagava taxa a mais! E nem sabia.", slides_ou_arte: [{ titulo: "Ela pagava taxa a mais", texto: "" }, { titulo: "O caixa", texto: "Ela conferiu. Achou a taxa." }], legenda: "Ela pagava taxa a mais.", hashtags: [], origem_tema: "site" }], roteiros: [] });
    const eventos: { tipo: string; post?: PostGerado }[] = [];
    const o = criarOuvinteAoVivo({ id: "abc", quantidade: 1, adaptador: { brand: cora.brand, palpite: "fintech", quantidade: 1, redes: ["instagram"], preferencias: preferenciasSchema.parse({}) }, fontes: new Set<string>(), temFounder: false, emitir: (e) => eventos.push(e as never) });
    o.receber(saida);
    const p = eventos.find((e) => e.tipo === "post")?.post;
    expect(p?.gancho).toBe("Ela pagava taxa a mais\nE nem sabia");
    expect(p?.slides[1].texto).toBe("Ela conferiu\nAchou a taxa.");
  });
});
