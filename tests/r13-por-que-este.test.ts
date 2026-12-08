// Rodada 13: o "Por que este post" do post que nasceu de um viral mostra a prova do viral de origem (número e idade,
// sem o @); as provas do radar perdem o @ (decisão do Bruno); a pauta guardada não troca a prova do viral de origem.
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { comPorQueEste, comProvaDoRoteiro, revalidarProvas } from "@/lib/radar/motor";
import { provaDoPadrao, provaDoVideo } from "@/lib/radar/catalogo-vivo";
import { NOTA_EMPRESTADO, viralOrigemDe, type CandidatoOrigem } from "@/lib/radar/origem";
import { viral } from "./fixtures-r13";

const vivo = { id: "v-x", fonte: "meta", formato: "carrossel", tipo_gancho: "numero", multiplo: 13.6, publicado_em: null, perfil: { usuario: "conta.x", nome: "Conta X" } };

describe("provas sem o @", () => {
  it("modelo do radar: 'Um post assim teve...' sem o perfil", () => {
    const ref = { forca: { comprovado: false, virais_90d: 1, perfis: 1, multiplo_medio: null, na_base: 0 }, vivos: [vivo] } as never;
    expect(provaDoPadrao(ref, "fintech")).toBe("Um post assim teve 13,6x o normal do perfil.");
  });
  it("vídeo também", () => {
    const p = { forca: { comprovado: false, virais_90d: 1, perfis: 1, multiplo_medio: null, na_base: 0 }, vivos: [vivo] } as never;
    expect(provaDoVideo(p, "fintech")).toBe("Um vídeo assim teve 13,6x o normal do perfil.");
  });
});

describe("Por que este post com viral de origem", () => {
  const origem = (emprestado = false) => viralOrigemDe({ viral: viral("orig", { multiplo: 7, dias: 12 }), emprestado } as CandidatoOrigem);
  const post = (extra: Partial<PostGerado> = {}) =>
    ({ id: "p1", formato: "carrossel", padrao_inspirador: "carrossel--pergunta", por_que_este: { frase: "Abre com a pergunta que o seu cliente evita e termina na conta." }, ...extra }) as unknown as PostGerado;
  const ref = {
    padrao: { id: "carrossel--pergunta", formato: "carrossel", tipo_gancho: "pergunta" },
    exemplos: [{ id: "base-1" }],
    vivos: [{ ...vivo, id: "outro", formato: "carrossel", tipo_gancho: "pergunta" }],
    forca: { comprovado: true, virais_90d: 4, perfis: 3, multiplo_medio: 6, na_base: 0 },
  } as never;

  // Revisão da R13: o número e a nota de emprestado do viral de origem moram só na origem (origemDoPost, ao lado da
  // miniatura); o viral de origem nunca vai para os de referência ("Ver virais parecidos" mostra o @ e o link).
  it("sem prova repetida e sem o viral de origem nos de referência", () => {
    const r = comPorQueEste(post({ viral_origem: origem() }), [ref], "fintech");
    expect(r.por_que_este?.prova).toBeUndefined();
    expect(r.por_que_este?.nota_prova).toBeUndefined();
    expect(r.virais_ref).toEqual(["outro", "base-1"]);
    expect(r.por_que_este?.frase).toBe("Abre com a pergunta que o seu cliente evita e termina na conta.");
  });

  it("emprestado: sem a nota no porquê (a origem mostra uma vez) e sem referências", () => {
    const r = comPorQueEste(post({ viral_origem: origem(true) }), [], "fintech");
    expect(r.por_que_este?.prova).toBeUndefined();
    expect(r.por_que_este?.nota_prova).toBeUndefined();
    expect(r.virais_ref).toBeUndefined();
    expect(NOTA_EMPRESTADO).toMatch(/negócio parecido/);
  });

  it("sem número (simulado), fica a frase", () => {
    const r = comPorQueEste(post({ viral_origem: { ...origem(), numero: null } }), [], "fintech");
    expect(r.por_que_este).toEqual({ frase: "Abre com a pergunta que o seu cliente evita e termina na conta." });
  });

  it("roteiro com Reels de origem: a prova é a dele, sem o @", () => {
    const o = viralOrigemDe({ viral: viral("reel", { formato: "video", multiplo: 6, dias: 3 }), emprestado: false } as CandidatoOrigem);
    const r = { id: "v1", titulo: "t", rede: "instagram", duracao_seg: 40, gancho: "g", cenas: [], chamada_final: "c", legenda: "l", viral_origem: o } as never;
    expect(comProvaDoRoteiro(r, [], "fintech").prova).toMatch(/^Um vídeo assim teve 6x o normal do perfil, há \d+ dias\.$/);
  });

  it("pauta guardada: o post com viral de origem fica como está", async () => {
    const p = comPorQueEste(post({ viral_origem: origem() }), [ref], "fintech");
    const r = await revalidarProvas({ nicho: "fintech" as const, posts: [p] }, { refs: [] });
    expect(r.posts[0]).toBe(p);
  });
});
