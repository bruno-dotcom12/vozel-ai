import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { editorFinal, editorFinalLigado, gruposDePecas, pecasDaPauta, trocaValida } from "@/lib/motor/editor-final";
import { medirCusto, anotarUso } from "@/lib/llm/medidor";
import { guardaDeSaude } from "@/lib/aprendizado/tiques";

const post = (id: string, gancho: string, legenda: string, extra: Partial<PostGerado> = {}) =>
  ({ id, formato: "carrossel", rede_principal: "instagram", gancho, slides: [{ titulo: gancho, texto: "" }, { titulo: "Método Claro", texto: "O protocolo leva 12 semanas." }], legendas: { instagram: `${gancho}\n\n${legenda}` }, por_que_este: { frase: "Carrossel que abre com uma pergunta." }, ...extra }) as unknown as PostGerado;

const roteiro = (gancho: string, chamada = "Me chama no direct."): RoteiroVideo =>
  ({ titulo: "A dúvida mais comum", gancho, cenas: [{ fala: gancho }, { fala: "Ela pediu desculpas depois." }], chamada_final: chamada, legenda: "" }) as unknown as RoteiroVideo;

const lote = () => ({
  posts: [
    post("a", "Uma cliente duvidou do protocolo.", "Ela ficou impressionada e pediu desculpas por ter duvidado."),
    post("b", "Ninguém compra nada no frio.", "Quando esfria, as vendas caem. O protocolo trabalha na causa."),
  ],
  roteiros: [roteiro("A cliente que duvidou pediu desculpas.", "")],
});

const resposta = {
  centro: { p1: "cliente duvidou e pediu desculpas", p2: "vendas caem no frio", r1: "cliente duvidou e pediu desculpas" },
  problemas: [
    { peca: "p2", tipo: "b", campo: "gancho, título da lâmina", de: "Ninguém compra nada no frio.", para: "No frio, as vendas do protocolo caem.", motivo: "generalização sem base" },
    // Promessa trocada por outra promessa com número: não entra.
    { peca: "p2", tipo: "c", campo: "legenda", de: "O protocolo trabalha na causa.", para: "Em 3 semanas você sente a diferença.", motivo: "promessa de saúde sutil" },
    // Travessão: não entra.
    { peca: "p1", tipo: "e", campo: "título da lâmina", de: "Método Claro", para: "Quanto tempo leva — de verdade", motivo: "título da lâmina só com o nome da marca" },
    { peca: "r1", tipo: "a", campo: "gancho, fala", de: "A cliente que duvidou pediu desculpas.", para: "", motivo: "reconta a história do post 1" },
    { peca: "r1", tipo: "f", campo: "chamada final", de: "", para: "Me conta nos comentários qual é a sua dúvida.", motivo: "roteiro sem chamada final" },
  ],
};

const fake = (txt: string, espera = 0): LLM & { gerar: ReturnType<typeof vi.fn> } => ({
  nome: "posts",
  gerar: vi.fn(async () => {
    if (espera) await new Promise((r) => setTimeout(r, espera));
    anotarUso("[ia] gerar claude-sonnet-4-6 entrada=6000 saida=900 9000ms");
    return txt;
  }),
});

afterEach(() => vi.unstubAllEnvs());

describe("editor final da pauta", () => {
  it("fica desligado sem EDITOR_FINAL=1", () => {
    vi.stubEnv("EDITOR_FINAL", "");
    expect(editorFinalLigado()).toBe(false);
    vi.stubEnv("EDITOR_FINAL", "1");
    expect(editorFinalLigado()).toBe(true);
  });

  it("manda só o texto visível de cada peça, sem repetir o gancho que também é título e legenda", () => {
    const { posts, roteiros } = lote();
    const pecas = pecasDaPauta(posts, roteiros);
    expect(pecas.map((p) => p.peca)).toEqual(["p1", "p2", "r1"]);
    expect(pecas[0].textos.find((t) => t.texto === "Uma cliente duvidou do protocolo.")!.onde).toBe("gancho, título da lâmina");
    expect(JSON.stringify(pecas)).not.toContain("Carrossel que abre");
    expect(pecas[2].textos.some((t) => t.texto === "(sem chamada final)")).toBe(true);
  });

  it("aplica só a troca que passa na checagem; o resto vai para revisão da peça", async () => {
    const { posts, roteiros } = lote();
    const llm = fake(JSON.stringify(resposta));
    const r = await editorFinal(posts, roteiros, llm, { saude: true });
    // Uma chamada por grupo de peças, todas juntas e com a pauta inteira; cada problema conta uma vez.
    expect(llm.gerar).toHaveBeenCalledTimes(2);
    const pedidos = llm.gerar.mock.calls.map((c) => c[1] as string);
    expect(pedidos.every((x) => x.includes('"r1"') && x.includes('"p1"'))).toBe(true);
    expect(pedidos.map((x) => x.slice(x.lastIndexOf("peças ") + 6, x.lastIndexOf(";")))).toEqual(gruposDePecas(pecasDaPauta(posts, roteiros), 2).map((g) => g.join(", ")));
    // (b) resolvida: gancho, título da capa e começo da legenda trocados juntos.
    expect(r.posts[1].gancho).toBe("No frio, as vendas do protocolo caem.");
    expect(r.posts[1].slides[0].titulo).toBe("No frio, as vendas do protocolo caem.");
    expect(r.posts[1].legendas.instagram.startsWith("No frio, as vendas do protocolo caem.")).toBe(true);
    // (c) a troca trazia número e promessa: não entrou, e o problema vai para revisão.
    expect(r.posts[1].legendas.instagram).toContain("O protocolo trabalha na causa.");
    expect(r.posts[1].precisa_revisao).toEqual(["Revise antes de publicar: promessa de saúde sutil."]);
    // (e) a troca tinha travessão: fica o título e o aviso.
    expect(r.posts[0].slides[1].titulo).toBe("Método Claro");
    expect(r.posts[0].precisa_revisao).toEqual(["Revise antes de publicar: título da lâmina só com o nome da marca."]);
    // (f) chamada final nova entra; (a) sem troca vai para revisão.
    expect(r.roteiros![0].chamada_final).toBe("Me conta nos comentários qual é a sua dúvida.");
    expect(r.roteiros![0].precisa_revisao).toEqual(["Revise antes de publicar: reconta a história do post 1."]);
    expect(r).toMatchObject({ problemas: 5, pendentes: 3 });
    expect(r.trocas).toBe(4); // gancho, título da capa, legenda e chamada final
  });

  it("a troca vale só no campo indicado: trocar o título da lâmina não quebra o gancho (oA5bFKAt)", async () => {
    const p = { ...post("a", "Você acha que o problema é o preço? Não é.", "O que recebo mesmo é se funciona."), slides: [{ titulo: "Você acha que o problema é o preço?", texto: "Não é." }] } as PostGerado;
    const r = await editorFinal([p], [], fake(JSON.stringify({ problemas: [{ peca: "p1", tipo: "e", campo: "título da lâmina", de: "Você acha que o problema é o preço?", para: "A dúvida escondida atrás do preço", motivo: "título repete o gancho" }] })));
    expect(r.posts[0].slides[0].titulo).toBe("A dúvida escondida atrás do preço");
    expect(r.posts[0].gancho).toBe("Você acha que o problema é o preço? Não é.");
    expect(r.posts[0].legendas.instagram.startsWith("Você acha que o problema é o preço? Não é.")).toBe(true);
  });

  it("grupos de peças seguidos e de tamanho parecido", () => {
    const peca = (id: string, n: number) => ({ peca: id, textos: [{ texto: "x".repeat(n) }] });
    expect(gruposDePecas([peca("p1", 100), peca("p2", 100), peca("p3", 100), peca("p4", 100), peca("r1", 30), peca("r2", 30)], 3)).toEqual([["p1", "p2"], ["p3", "p4"], ["r1", "r2"]]);
    expect(gruposDePecas([peca("p1", 10)], 3)).toEqual([["p1"]]);
  });

  it("falha, resposta fora do formato ou prazo: a pauta segue como estava", async () => {
    const { posts, roteiros } = lote();
    const semJson = await editorFinal(posts, roteiros, fake("não sei"));
    expect(semJson.posts).toEqual(posts);
    expect(semJson.problemas).toBe(0);
    const lento = await editorFinal(posts, roteiros, fake(JSON.stringify(resposta), 200), { prazoMs: 20 });
    expect(lento.posts).toBe(posts);
    expect(lento.roteiros).toBe(roteiros);
    expect(await editorFinal(posts, roteiros, null)).toMatchObject({ posts, problemas: 0, ms: 0 });
  });

  it("o custo do editor entra no custo da pauta (medição dentro de medição)", async () => {
    const { posts, roteiros } = lote();
    const fora = await medirCusto(async () => {
      const dentro = await medirCusto(() => editorFinal(posts, roteiros, fake(JSON.stringify(resposta))));
      expect(dentro.dolares).toBeGreaterThan(0);
      return dentro.dolares;
    });
    expect(fora.dolares).toBe(fora.valor);
  });

  it("troca válida: sem número novo, travessão, tique, promessa de saúde ou [PREENCHER] a mais", () => {
    expect(trocaValida("Ninguém compra.", "Pouca gente compra no frio.", "gancho", false)).toBe(true);
    expect(trocaValida("Leva semanas.", "Leva 12 semanas.", "legenda", false)).toBe(false);
    expect(trocaValida("Leva semanas.", "Leva semanas — ou meses.", "legenda", false)).toBe(false);
    expect(trocaValida("Leva semanas.", "Isso não é demora, é cuidado.", "legenda", false)).toBe(false);
    expect(trocaValida("Leva semanas.", "Leva [PREENCHER: prazo].", "legenda", false)).toBe(false);
  });

  it("a guarda sem IA também pega as promessas sutis da 5ª banca, sem pegar a negação", () => {
    for (const f of ["O protocolo trabalha na causa.", "Rápido é atacar a causa certa desde o começo.", "Se não funcionar, o dinheiro volta.", "Você vai sentir a diferença.", "Semana a semana ela foi ficando melhor."]) expect(guardaDeSaude(f).mexeu, f).toBe(true);
    for (const f of ["Quem já tentou e não viu diferença nenhuma.", "Qual a diferença entre os dois?", "Ela voltou mês após mês até confiar.", "Vou direto na causa do problema de vendas."]) expect(guardaDeSaude(f).mexeu, f).toBe(false);
  });
});
