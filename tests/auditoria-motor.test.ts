import { describe, expect, it, vi } from "vitest";
import { corrigirTiques, ehNichoDeSaude, MARCA_SAUDE, repetidasNoLote, tiquesDoPost } from "@/lib/aprendizado/tiques";
import { legendaDoPost, legendaSemCorpo } from "@/lib/motor/saida";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

const post = (id: string, gancho: string, legenda: string, extra: Partial<PostGerado> = {}): PostGerado =>
  ({ id, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho, slides: [{ titulo: gancho, texto: "Texto do slide." }], legendas: { instagram: legenda, linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "x", por_que: "", ...extra }) as PostGerado;

describe("item 7: promessa de saúde", () => {
  it("cura, garantido, prazo e elimina viram tique no nicho de saúde, até negando o contrário", () => {
    const p = post("a", "Eu discordo que menopausa não tem cura rápida", "Resultado garantido em 7 dias. Elimina o calor.");
    const t = tiquesDoPost(p, { saude: true }).filter((x) => x.startsWith(MARCA_SAUDE)).join(" | ");
    for (const r of ["cura", "garantido", "prazo de resultado", "elimina"]) expect(t).toContain(`("${r}")`);
    expect(tiquesDoPost(p).some((x) => x.startsWith(MARCA_SAUDE))).toBe(false);
    expect(tiquesDoPost(post("b", "Cuidado com a rotina", "Curadoria de hábitos que as clientes contam"), { saude: true })).toEqual([]);
  });

  it("nicho de saúde pelo nicho ou pelo texto da marca", () => {
    expect(ehNichoDeSaude("healthtech")).toBe(true);
    expect(ehNichoDeSaude("outro", "Protocolo natural para a menopausa")).toBe(true);
    expect(ehNichoDeSaude("saas-b2b", "Gestão de estoque")).toBe(false);
  });

  it("sem conta, só a promessa de saúde volta para ser reescrita (os outros tiques são da conta)", async () => {
    const p = post("a", "Menopausa tem cura rápida — sim", "Legenda longa sobre o assunto, com bastante texto para ter corpo de verdade aqui.");
    const llm = { nome: "x", gerar: vi.fn(async () => JSON.stringify({ posts: [{ id: "a", gancho: "Menopausa pede cuidado — sim", slides: [{ titulo: "Menopausa pede cuidado", texto: "Texto do slide." }], legendas: { instagram: "Uma rotina de cuidado, contada por quem usa." } }] })) } as unknown as LLM;
    const r = await corrigirTiques([p], llm, { saude: true, soSaude: true });
    expect(r).toMatchObject({ reprovados: 1, corrigidos: 1 });
    expect(r.posts[0].gancho).toBe("Menopausa pede cuidado — sim");
  });
});

describe("item 9: a mesma muleta ou abertura em um post só por lote", () => {
  it("'Enfim,' abrindo frase em vários posts: só o primeiro fica", () => {
    const posts = [
      post("p1", "Gancho um", "Primeira frase. Enfim, deixa eu contar."),
      post("p2", "Gancho dois", "Enfim, essa frase incomoda."),
      post("p3", "Gancho três", "Uma frase. Enfim, é isso."),
      post("p4", "Gancho quatro", "Sem a muleta, e enfim no meio não conta."),
    ];
    const r = repetidasNoLote(posts);
    expect([...r.keys()]).toEqual(["p2", "p3"]);
    expect(r.get("p2")![0]).toContain('"enfim" já aparece em outro post');
  });

  it("expressão do founder repetida e gancho que começa igual", () => {
    const posts = [post("p1", "Eu discordo de quem vende milagre", "Sem enrolação: o protocolo."), post("p2", "Eu discordo de quem promete prazo", "Sem enrolação, vou direto.")];
    const r = repetidasNoLote(posts, ["sem enrolação"]);
    expect(r.get("p2")!.join(" ")).toContain('"sem enrolacao"');
    expect(r.get("p2")!.join(" ")).toContain("o gancho começa igual");
    expect(r.has("p1")).toBe(false);
  });
});

describe("item 8: legenda com corpo em todo formato", () => {
  it("legenda igual ao gancho (print de post) vira gancho, texto da arte e chamada", () => {
    const gancho = "Reparei um padrão estranho olhando quem procura a gente.";
    expect(legendaSemCorpo(gancho, gancho)).toBe(true);
    expect(legendaSemCorpo("", gancho)).toBe(true);
    const nova = legendaDoPost({ legenda: gancho, gancho, slides: [{ titulo: "", texto: "Quanto mais forte o sintoma, mais rápido a pessoa decide experimentar." }], chamada_final: "Comenta se isso aconteceu com você." });
    expect(nova.split("\n\n")).toEqual([gancho, "Quanto mais forte o sintoma, mais rápido a pessoa decide experimentar.", "Comenta se isso aconteceu com você."]);
    const boa = `${gancho}\n\nContexto de verdade com mais de oito palavras para contar a história toda aqui.`;
    expect(legendaDoPost({ legenda: boa, gancho, slides: [] })).toBe(boa);
  });
});
