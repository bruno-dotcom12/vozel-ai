// Rodada 10: o portão com a checagem por IA da Lente (qualidade/checagem-ia.ts). Bloqueio da IA entra na mesma
// reescrita única das regras; depois, a IA confere de novo só os posts reescritos que tinham bloqueio dela. O que
// sobrar vira o item do portão (bloqueia); sugestão vira item que não bloqueia; IA fora do ar: só as regras.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado, Rede } from "@/lib/types";
import type { ResultadoChecagem } from "@/lib/qualidade/checagem-ia";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import { PREFIXO_PORTAO } from "@/lib/qualidade/portao";

const post = (gancho: string): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho,
  slides: [{ titulo: gancho, texto: "" }, { titulo: "1. Pague pelo faturamento", texto: "O Simples incide sobre o faturamento." }, { titulo: "2. Guarde as notas", texto: "Anote tudo." }, { titulo: "3. Fale com o contador", texto: "Toda semana. Salve para o fechamento." }],
  legendas: { instagram: `${gancho}.\n\nSalve e use no fechamento do mês.` } as Record<Rede, string>,
  hashtags: [], padrao_inspirador: "", por_que: "",
});

const problema = (gravidade: "bloqueio" | "sugestao") => ({ tipo: "fato" as const, gravidade, onde: "gancho", trecho: "lucro", motivo: "o Simples é sobre o faturamento, não sobre o lucro", corrigir: "troque lucro por faturamento" });

/** Checagem de mentira: devolve o problema enquanto o gancho falar em lucro. */
function checagem(gravidade: "bloqueio" | "sugestao" = "bloqueio") {
  const chamadas: string[][] = [];
  const checar = async (posts: PostGerado[]): Promise<ResultadoChecagem[]> => {
    chamadas.push(posts.map((p) => p.id));
    return posts.map((p) => ({ post_id: p.id, status: "ok", problemas: /lucro/.test(p.gancho) ? [problema(gravidade)] : [], ms: 1 }));
  };
  return { checar, chamadas };
}

const llmQue = (gancho: string): LLM => ({
  nome: "falso",
  gerar: async (_s, prompt) => {
    const p = post("x");
    return JSON.stringify({ posts: [{ id: "p1", gancho, slides: p.slides.map((s, i) => (i === 0 ? { ...s, titulo: gancho } : s)), legendas: { instagram: `${gancho}.\n\nSalve e use no fechamento do mês.` } }], _: prompt.length });
  },
});

describe("portão com a checagem por IA", () => {
  it("bloqueio da IA vai na reescrita; corrigido, a IA confere de novo e o post sai sem o item", async () => {
    const { checar, chamadas } = checagem();
    const r = await aplicarPortaoComIa([post("O Simples sobre o lucro")], llmQue("O Simples sobre o faturamento"), {}, { checar });
    expect(r.posts[0].gancho).toBe("O Simples sobre o faturamento");
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect(chamadas).toEqual([["p1"], ["p1"]]);
    expect(r.pendentesIa.size).toBe(0);
    // Os códigos da primeira passada, para o log e para a Prisma medir.
    expect(r.primeiraPassada.get("p1")).toEqual(["checagem-ia"]);
  });

  it("a IA ainda acha o erro depois da reescrita: item do portão com o motivo, e fica pendente para o fim do lote", async () => {
    const { checar } = checagem();
    const r = await aplicarPortaoComIa([post("O Simples sobre o lucro")], llmQue("O Simples sobre o lucro de novo"), {}, { checar });
    const item = (r.posts[0].precisa_revisao ?? []).find((x) => x.startsWith(PREFIXO_PORTAO));
    expect(item).toContain("faturamento");
    expect(r.pendentesIa.get("p1")?.[0].codigo).toBe("checagem-ia");
  });

  it("sugestão da IA vira item que não bloqueia e não pede reescrita", async () => {
    const { checar, chamadas } = checagem("sugestao");
    const r = await aplicarPortaoComIa([post("O Simples sobre o lucro")], llmQue("não deveria ser chamado"), {}, { checar });
    expect(r.posts[0].gancho).toBe("O Simples sobre o lucro");
    expect(r.posts[0].precisa_revisao).toContain("o Simples é sobre o faturamento, não sobre o lucro");
    expect(chamadas).toHaveLength(1);
  });

  it("IA fora do ar: só as regras do código", async () => {
    const checar = async (posts: PostGerado[]): Promise<ResultadoChecagem[]> => posts.map((p) => ({ post_id: p.id, status: "falhou", problemas: [], ms: 1, erro: "prazo" }));
    const r = await aplicarPortaoComIa([post("O Simples sobre o lucro")], llmQue("x"), {}, { checar });
    expect(r.posts[0].precisa_revisao ?? []).toEqual([]);
  });
});

describe("segunda volta: o que sobra é consertado em código ou tenta de novo", () => {
  const semIa = async (ps: PostGerado[]): Promise<ResultadoChecagem[]> => ps.map((p) => ({ post_id: p.id, status: "pulado", problemas: [], ms: 0 }));
  const LONGO = "Toda semana uma dona de loja me pergunta por que a indicação parou. Quase sempre a resposta está no atendimento depois da compra. Quem liga no dia seguinte vende de novo.";
  const tweet = (texto: string): PostGerado => ({
    id: "p1", rede_principal: "instagram", formato: "print-tweet", template: "print-x", gancho: "Venda por indicação começa no atendimento",
    slides: [{ titulo: "", texto }], legendas: { instagram: "Venda por indicação começa no atendimento.\n\n1. Atenda no mesmo dia.\n2. Anote quem indicou.\n3. Agradeça a indicação." } as Record<Rede, string>,
    hashtags: [], padrao_inspirador: "", por_que: "", chamada_final: "Salve e confira na próxima venda.",
  });

  it("tweet que a reescrita não encurtou vira carrossel, sem ir para revisão", async () => {
    const llm: LLM = { nome: "f", gerar: async () => JSON.stringify({ posts: [{ id: "p1", gancho: "Venda por indicação começa no atendimento", slides: [{ titulo: "", texto: LONGO }], legendas: {} }] }) };
    const r = await aplicarPortaoComIa([tweet(LONGO)], llm, {}, { checar: semIa });
    // Rodada 15: o tweet que não cabe vira carrossel de prints (fio), no print.
    expect(r.posts[0].template).toBe("print-x");
    expect(r.posts[0].fio).toBe(true);
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });

  it("o que a 1ª reescrita trouxe de novo vai a uma 2ª, só com os motivos que sobraram", async () => {
    const pedidos: string[] = [];
    const llm: LLM = {
      nome: "f",
      gerar: async (_s, prompt) => {
        pedidos.push(prompt);
        const limpa = pedidos.length >= 2;
        return JSON.stringify({ posts: [{ id: "p1", gancho: limpa ? "Três perguntas antes de assinar o contrato" : "No seu ritmo, assine o contrato", slides: post("x").slides, legendas: post("x").legendas }] });
      },
    };
    // Dois motivos na 1ª; a reescrita resolve os dois e traz um novo ("no seu ritmo"): só ele vai à 2ª.
    const r = await aplicarPortaoComIa([post("Sem pressa e vamos com calma no contrato")], llm, {}, { checar: semIa });
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1]).toMatch(/no seu ritmo/);
    expect(pedidos[1]).not.toMatch(/sem pressa/);
    expect(r.posts[0].gancho).toBe("Três perguntas antes de assinar o contrato");
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });

  // Pauta de verificação da R13: o tique é régua interna; o que a reescrita não resolveu segue sem aviso ao founder.
  it("3ª volta (tempo): o mesmo motivo que a 1ª reescrita não resolveu não volta ao modelo; tique segue sem aviso", async () => {
    const pedidos: string[] = [];
    const llm: LLM = {
      nome: "f",
      gerar: async (_s, prompt) => {
        pedidos.push(prompt);
        return JSON.stringify({ posts: [{ id: "p1", gancho: "Sem pressa para assinar o contrato", slides: post("x").slides, legendas: post("x").legendas }] });
      },
    };
    const r = await aplicarPortaoComIa([post("Sem pressa para decidir o contrato")], llm, {}, { checar: semIa });
    expect(pedidos).toHaveLength(1);
    expect((r.posts[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });
});

describe("sugestões da IA: só o que o founder precisa conferir", () => {
  it("sugestão de fato fica; de gancho ou promessa sai", async () => {
    const checar = async (ps: PostGerado[]): Promise<ResultadoChecagem[]> => ps.map((p) => ({
      post_id: p.id, status: "ok", ms: 1,
      problemas: [
        { tipo: "fato", gravidade: "sugestao", onde: "slide 2", trecho: "x", motivo: "confira se o prazo de 30 dias é o seu", corrigir: "" },
        { tipo: "gancho", gravidade: "sugestao", onde: "gancho", trecho: "x", motivo: "o gancho podia segurar mais a curiosidade", corrigir: "" },
      ],
    }));
    const r = await aplicarPortaoComIa([post("Três perguntas antes de assinar o contrato")], null, {}, { checar });
    expect(r.posts[0].precisa_revisao).toContain("confira se o prazo de 30 dias é o seu");
    expect((r.posts[0].precisa_revisao ?? []).join(" ")).not.toMatch(/curiosidade/);
  });
});
