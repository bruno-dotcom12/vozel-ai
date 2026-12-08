// B2 da auditoria da Rodada 8: foto de modelo de roupa importada do site entrava na capa de posts de menopausa. Foto
// importada que não é do founder só vai para a capa se combina com o negócio da conta; escolhida pelo modelo, precisa do
// limiar de assunto. Fonte simulada: repositório e embeddings de mentira.
import { describe, expect, it, vi } from "vitest";
import type { AnaliseMidia, MidiaGuardada } from "@/lib/midias/contrato";
import { combinaComNegocio, escolherMidias, LIMIAR_NEGOCIO, LIMIAR_SIMILARIDADE, type PostParaFoto } from "@/lib/midias/escolha";
import { createMidiasService } from "@/lib/midias";

const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" } as never;

const analise = (x: Partial<AnaliseMidia> = {}): AnaliseMidia => ({
  pessoas: "desconhecido", quantas_pessoas: 1, ambiente: "estúdio", marca_visivel: false, clima: "sério",
  descricao: "Homem de camiseta preta posado de frente em estúdio para exibir a roupa.", rosto: null, foco: { x: 0.5, y: 0.4 },
  serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "Camiseta preta que mantém a forma depois de lavar.", ...x,
});
let seq = 0;
const midia = (x: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++seq).padStart(12, "0")}`, origem: "site", caminho: "midias/w/x.jpg", url_origem: null,
  largura: 1000, altura: 1500, status: "analisada", erro: null, analise: analise(), marcacao: null, usada_em: 0, ultimo_uso: null,
  criado_em: "2026-10-01T10:00:00Z", ...x,
});

describe("combinaComNegocio", () => {
  it("importada precisa de ideia de post e de similaridade com o negócio", () => {
    const roupa = midia();
    expect(combinaComNegocio(roupa, 0.08)).toBe(false);
    // Medida real da conta de teste (01/10): as fotos de roupa ficaram entre 0,20 e 0,24; a do negócio, 0,43.
    expect(combinaComNegocio(roupa, 0.243)).toBe(false);
    expect(combinaComNegocio(roupa, 0.427)).toBe(true);
    // O negócio foi comparado e a foto ficou sem embedding: fora.
    expect(combinaComNegocio(roupa, null)).toBe(false);
    expect(combinaComNegocio(roupa, LIMIAR_NEGOCIO)).toBe(true);
    expect(combinaComNegocio(midia({ analise: analise({ ideia_de_post: "" }) }))).toBe(false);
    // Sem embedding do negócio, vale a ideia da análise.
    expect(combinaComNegocio(roupa)).toBe(true);
  });

  it("enviada pela pessoa, do founder ou criada com IA passam sempre", () => {
    expect(combinaComNegocio(midia({ origem: "upload" }), 0.01)).toBe(true);
    expect(combinaComNegocio(midia({ origem: "gerada_ia" }), 0.01)).toBe(true);
    expect(combinaComNegocio(midia({ marcacao: "founder" }), 0.01)).toBe(true);
  });
});

describe("escolha do modelo com foto importada", () => {
  const post: PostParaFoto = { id: "p1", template: "capa-gancho", trilho: "empresa" };

  it("foto importada escolhida pelo modelo precisa do limiar de assunto; a enviada, só do piso", () => {
    const roupa = midia();
    const sim = new Map([["p1", new Map([[roupa.id, 0.18]])]]);
    expect(escolherMidias([{ ...post, midia_id: roupa.id }], [roupa], sim).size).toBe(0);
    const enviada = midia({ origem: "upload" });
    const sim2 = new Map([["p1", new Map([[enviada.id, 0.18]])]]);
    expect(escolherMidias([{ ...post, midia_id: enviada.id }], [enviada], sim2).get("p1")?.id).toBe(enviada.id);
    const sim3 = new Map([["p1", new Map([[roupa.id, LIMIAR_SIMILARIDADE + 0.01]])]]);
    expect(escolherMidias([{ ...post, midia_id: roupa.id }], [roupa], sim3).get("p1")?.id).toBe(roupa.id);
  });
});

describe("paraMotor (fonte simulada)", () => {
  function servico(simNegocio: Record<string, number>, negocio: { negocio: string | null; pilares: string[] } | null) {
    const roupa = midia();
    const doNegocio = midia({ analise: analise({ descricao: "Mulher de 50 anos conversando numa roda sobre menopausa.", ideia_de_post: "Bastidor da roda de conversa sobre sono na menopausa." }) });
    const enviada = midia({ origem: "upload", analise: analise({ descricao: "Foto de uma caneca na mesa." }) });
    const todas = [roupa, doNegocio, enviada];
    const ids = { roupa: roupa.id, doNegocio: doNegocio.id, enviada: enviada.id };
    const embeddar = vi.fn(async (textos: string[]) => textos.map(() => [1, 0, 0]));
    const repository = {
      listar: async () => todas,
      semEmbedding: async () => [],
      similaridades: vi.fn(async () => [Object.entries(simNegocio).map(([k, s]) => ({ id: ids[k as keyof typeof ids], similaridade: s }))]),
    };
    const deps = {
      temEmbeddings: () => true,
      embeddar,
      negocio: async () => (negocio ? { nomes: ["Método Claro"], ...negocio } : null),
      segundoPlano: () => undefined,
    };
    return { svc: createMidiasService(repository as never, deps as never), ids, repository, embeddar };
  }

  it("a foto de modelo de roupa fica fora da escolha e do CONTEXTO; a do negócio e a enviada ficam", async () => {
    const { svc, ids, embeddar } = servico({ roupa: 0.232, doNegocio: 0.41, enviada: 0.05 }, { negocio: "Protocolo natural para mulheres na menopausa.", pilares: ["sono", "força"] });
    const r = await svc.paraMotor(scope);
    expect(r.todas.map((m) => m.id).sort()).toEqual([ids.doNegocio, ids.enviada].sort());
    expect(r.contexto.map((m) => m.id)).not.toContain(ids.roupa);
    expect(String(embeddar.mock.calls[0][0][0])).toContain("menopausa");
  });

  it("foto importada sem embedding, com o negócio comparado: fica fora", async () => {
    const { svc, ids } = servico({ doNegocio: 0.41 }, { negocio: "Protocolo natural para mulheres na menopausa.", pilares: [] });
    expect((await svc.paraMotor(scope)).todas.map((m) => m.id).sort()).toEqual([ids.doNegocio, ids.enviada].sort());
  });

  it("sem negócio na conta, sem consulta de embedding: vale a ideia da análise", async () => {
    const { svc, repository } = servico({}, null);
    const r = await svc.paraMotor(scope);
    expect(r.todas).toHaveLength(3);
    expect(repository.similaridades).not.toHaveBeenCalled();
  });

  it("falha do embedding não derruba: as importadas ficam fora e a enviada fica", async () => {
    const { svc, ids, repository } = servico({}, { negocio: "Protocolo para menopausa.", pilares: [] });
    repository.similaridades.mockRejectedValueOnce(new Error("fora"));
    expect((await svc.paraMotor(scope)).todas.map((m) => m.id)).toEqual([ids.enviada]);
  });
});

describe("Suas fotos (Rodada 8.1, fonte simulada)", () => {
  function servico(sims: Record<string, number> | "falha", negocio: { negocio: string | null; pilares: string[] } | null = { negocio: "Protocolo natural para mulheres na menopausa.", pilares: ["sono"] }) {
    const roupa = midia({ analise: analise({ descricao: "Homem de camiseta preta em estúdio." }) });
    const enviada = midia({ origem: "upload", analise: analise({ descricao: "Caneca na mesa." }) });
    const doNegocio = midia({ analise: analise({ descricao: "Roda de conversa sobre menopausa.", ideia_de_post: "Bastidor da roda." }) });
    const ia = midia({ origem: "gerada_ia" });
    const todas = [roupa, enviada, doNegocio, ia];
    const ids = { roupa: roupa.id, enviada: enviada.id, doNegocio: doNegocio.id, ia: ia.id };
    const guardadas = new Map(todas.map((m) => [m.id, m]));
    const repository = {
      listar: async () => [...guardadas.values()],
      buscar: async (_s: unknown, id: string) => guardadas.get(id) ?? null,
      atualizar: vi.fn(async (_s: unknown, id: string, campos: { analise: AnaliseMidia }) => {
        const m = { ...guardadas.get(id)!, analise: campos.analise };
        guardadas.set(id, m);
        return m;
      }),
      semEmbedding: async () => [],
      linksAssinados: async () => new Map<string, string>(),
      similaridades: vi.fn(async () => {
        if (sims === "falha") throw new Error("fora");
        return [Object.entries(sims).map(([k, s]) => ({ id: ids[k as keyof typeof ids], similaridade: s }))];
      }),
    };
    const deps = { temEmbeddings: () => true, embeddar: async (t: string[]) => t.map(() => [1, 0]), negocio: async () => (negocio ? { nomes: ["Método Claro"], ...negocio } : null), segundoPlano: () => undefined };
    return { svc: createMidiasService(repository as never, deps as never), ids, repository };
  }

  it("a importada fora do negócio vai para o fim, marcada; enviada, do negócio e criada com IA ficam no topo", async () => {
    const { svc, ids } = servico({ roupa: 0.21, doNegocio: 0.43, enviada: 0.05, ia: 0.02 });
    const lista = await svc.listar(scope);
    expect(lista.map((m) => m.id)).toEqual([ids.enviada, ids.doNegocio, ids.ia, ids.roupa]);
    expect(lista.filter((m) => m.fora_do_negocio).map((m) => m.id)).toEqual([ids.roupa]);
  });

  it("importada sem embedding, com o negócio comparado, também vai para o fim", async () => {
    const { svc, ids } = servico({ doNegocio: 0.43 });
    expect((await svc.listar(scope)).filter((m) => m.fora_do_negocio).map((m) => m.id)).toEqual([ids.roupa]);
  });

  it("falha da consulta não esconde nenhuma foto; a comparação fica guardada entre as consultas da tela", async () => {
    const falha = servico("falha");
    expect((await falha.svc.listar(scope)).some((m) => m.fora_do_negocio)).toBe(false);
    const ok = servico({ roupa: 0.21, doNegocio: 0.43 });
    await ok.svc.listar(scope);
    await ok.svc.listar(scope);
    expect(ok.repository.similaridades).toHaveBeenCalledTimes(1);
  });

  it("'Usar mesmo assim' libera para a tela e para o motor; desfazer volta a evitar; foto enviada recusa", async () => {
    const { svc, ids } = servico({ roupa: 0.21, doNegocio: 0.43 });
    const liberada = await svc.usarMesmoAssim(scope, ids.roupa, true);
    expect(liberada.analise?.negocio_liberado).toBe(true);
    expect(liberada.fora_do_negocio).toBeUndefined();
    expect((await svc.listar(scope)).find((m) => m.id === ids.roupa)?.fora_do_negocio).toBeUndefined();
    expect((await svc.paraMotor(scope)).todas.map((m) => m.id)).toContain(ids.roupa);
    const evitada = await svc.usarMesmoAssim(scope, ids.roupa, false);
    expect(evitada.analise?.negocio_liberado).toBeUndefined();
    expect(evitada.fora_do_negocio).toBe(true);
    await expect(svc.usarMesmoAssim(scope, ids.enviada, true)).rejects.toMatchObject({ status: 409 });
  });
});
