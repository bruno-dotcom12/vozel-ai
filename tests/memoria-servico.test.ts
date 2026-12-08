import { describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Scope } from "@/lib/assinatura/contrato";
import {
  createMemoriaService,
  fonteIdDoTexto,
  mesclarEstilo,
  normalizarTexto,
  textosDoContexto,
  type DependenciasMemoria,
  type EstiloGuardado,
  type ItemMemoria,
  type MemoriaRepository,
  type PerfilMemoria,
} from "@/lib/memoria";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { estiloMemoriaSchema } from "@/lib/memoria/contrato";

const scope: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };

/** Repositório em memória com a mesma regra da migração: dedupe pelo texto normalizado e fontes processadas. */
function repoFalso() {
  const itens = new Map<string, ItemMemoria & { embedding: number[] | null }>();
  const fontes = new Set<string>();
  const estilos: Partial<Record<PerfilMemoria, { dados: EstiloGuardado; versao: number }>> = {};
  const repo: MemoriaRepository = {
    async inserir(_s, input) {
      const ids: string[] = [];
      for (const i of input.itens) {
        if ([...itens.values()].some((x) => normalizarTexto(x.texto) === normalizarTexto(i.texto))) continue;
        const id = randomUUID();
        itens.set(id, { id, perfil: i.perfil, tipo: i.tipo, texto: i.texto, texto_original: i.texto_original, fonte: input.fonte, fonte_id: input.fonte_id,
          usado_em_posts: 0, ultimo_uso: null, ativo: true, criado_em: "", atualizado_em: "", embedding: i.embedding });
        ids.push(id);
      }
      if (input.fonte_id) fontes.add(input.fonte_id);
      return { inseridos: ids.length, ids };
    },
    async fontesProcessadas(_s, ids) { return new Set(ids.filter((id) => fontes.has(id))); },
    async listar() { return [...itens.values()]; },
    async editar() { return null; },
    async apagar() { return false; },
    buscar: vi.fn(async (_s, input: { embedding: number[] | null; perfil: PerfilMemoria | null; limite: number }) =>
      [...itens.values()].slice(0, input.limite).map((i) => ({ id: i.id, perfil: i.perfil, tipo: i.tipo, texto: i.texto, fonte: i.fonte, usado_em_posts: i.usado_em_posts, similaridade: null }))),
    marcarUsados: vi.fn(async (_s, ids: string[]) => ids.length),
    async carregarEstilos() { return { ...estilos }; },
    async salvarEstilo(_s, perfil, versao, dados) {
      if ((estilos[perfil]?.versao ?? 0) !== versao) return "conflict";
      estilos[perfil] = { dados, versao: versao + 1 };
      return "ok";
    },
    semEmbedding: vi.fn(async (_s, limite: number) =>
      [...itens.values()].filter((i) => i.ativo && !i.embedding).slice(0, limite).map((i) => ({ id: i.id, texto: i.texto }))),
    gravarEmbeddings: vi.fn(async (_s, lista: { id: string; embedding: number[] }[]) => {
      let n = 0;
      for (const { id, embedding } of lista) {
        const item = itens.get(id);
        if (item && !item.embedding) {
          item.embedding = embedding;
          n++;
        }
      }
      return n;
    }),
  };
  return { repo, itens, fontes, estilos };
}

function depsFalsas(): DependenciasMemoria & { extrair: ReturnType<typeof vi.fn>; embeddar: ReturnType<typeof vi.fn>; segundoPlano: ReturnType<typeof vi.fn> } {
  return {
    // Cada frase do texto vira um item; "estilo" no texto devolve sinais de estilo.
    extrair: vi.fn(async ({ texto, perfil }) => ({
      itens: texto.split(/[.\n]/).map((t: string) => t.trim()).filter((t: string) => t.length > 3)
        .map((t: string) => ({ tipo: "frase" as const, perfil: perfil ?? "founder", texto: t, texto_original: t })),
      estilo: /estilo/.test(texto) ? estiloMemoriaSchema.parse({ palavras_que_usa: ["tipo assim"], tamanho_frase: "curta" }) : null,
    })),
    embeddar: vi.fn(async (textos: string[]) => textos.map(() => [0.1, 0.2])),
    // Nos testes, o segundo plano só guarda a tarefa: quem quiser roda com rodarSegundoPlano.
    segundoPlano: vi.fn((_nome: string, tarefa: () => Promise<unknown>) => { pendentes.push(tarefa); }),
  };
}
const pendentes: (() => Promise<unknown>)[] = [];
async function rodarSegundoPlano() {
  for (const t of pendentes.splice(0)) await t();
}

describe("fonte_id estável", () => {
  it("mesmo texto (caixa e espaços à parte) dá o mesmo id; texto diferente, outro", () => {
    const a = fonteIdDoTexto("fala", "transcricao_audio", "Eu comecei  no WhatsApp.");
    expect(fonteIdDoTexto("fala", "transcricao_audio", " eu comecei no whatsapp. ")).toBe(a);
    expect(fonteIdDoTexto("fala", "transcricao_audio", "Eu comecei na feira.")).not.toBe(a);
    expect(a).toMatch(/^fala:transcricao_audio:[\w-]{22}$/);
  });
});

describe("alimentarMemoria", () => {
  it("extrai, embedda e grava; o mesmo texto de novo não duplica", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    const r = await s.alimentarMemoria(scope, { texto: "Comecei no WhatsApp. Atendo lojas pequenas. Comecei no WhatsApp", fonte: "whatsapp_texto" });
    expect(r).toMatchObject({ extraidos: 3, inseridos: 2 });
    expect(deps.embeddar).toHaveBeenCalledWith(["Comecei no WhatsApp", "Atendo lojas pequenas"], "documento");
    expect([...itens.values()].every((i) => i.embedding?.length === 2 && i.fonte === "whatsapp_texto")).toBe(true);
    const de_novo = await s.alimentarMemoria(scope, { texto: "comecei no  whatsapp", fonte: "manual" });
    expect(de_novo.inseridos).toBe(0);
    expect(itens.size).toBe(2);
  });

  it("sem provedor de embedding grava sem vetor", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    deps.embeddar.mockResolvedValue(null);
    await createMemoriaService(repo, deps).alimentarMemoria(scope, { texto: "Uma frase qualquer", fonte: "manual" });
    expect([...itens.values()][0].embedding).toBeNull();
  });

  it("estilo novo se junta ao que já existe; expressão só entra na segunda vez que aparece", async () => {
    const { repo, estilos } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    await s.alimentarMemoria(scope, { texto: "Meu estilo é assim", fonte: "fala" });
    expect(estilos.founder?.dados).toMatchObject({ palavras_que_usa: [], candidatas: { "tipo assim": 1 }, tamanho_frase: "curta" });
    deps.extrair.mockResolvedValueOnce({ itens: [], estilo: estiloMemoriaSchema.parse({ palavras_que_usa: ["bora", "Tipo assim"], emojis: false }) });
    await s.alimentarMemoria(scope, { texto: "outra fala", fonte: "fala" });
    expect(estilos.founder).toEqual({ versao: 2, dados: expect.objectContaining({ palavras_que_usa: ["Tipo assim"], candidatas: { bora: 1 }, tamanho_frase: "curta", emojis: false }) });
  });

  it("mesclarEstilo soma listas sem repetir (o mais novo na frente) e fica com o sinal mais novo", () => {
    const a = estiloMemoriaSchema.parse({ tom: "Direto", palavras_que_usa: ["bora"], tamanho_frase: "longa", emojis: true });
    const b = estiloMemoriaSchema.parse({ palavras_que_usa: ["BORA", "massa"], palavras_proibidas: ["sinergia"], tamanho_frase: "curta" });
    expect(mesclarEstilo(a, b)).toEqual({
      tom: "Direto", palavras_que_usa: ["BORA"], palavras_proibidas: ["sinergia"], ganchos_preferidos: [], tamanho_frase: "curta", emojis: true,
      candidatas: { massa: 1 },
    });
  });

  it("mesclarEstilo: candidata vira palavra na segunda extração, saudação e vocativo nunca entram, teto de 15", () => {
    const fala = (p: string[]) => estiloMemoriaSchema.parse({ palavras_que_usa: p });
    // O caso real: gravação curta de saudação contaminou o estilo.
    let e = mesclarEstilo(null, fala(["bebê", "fala", "algo novo", "como é que estamos"]));
    expect(e.palavras_que_usa).toEqual([]);
    expect(e.candidatas).toEqual({ "algo novo": 1 });
    e = mesclarEstilo(e, fala(["Algo novo", "bebê", "na real"]));
    expect(e.palavras_que_usa).toEqual(["Algo novo"]);
    expect(e.candidatas).toEqual({ "na real": 1 });
    // A mesma expressão repetida numa extração só conta uma vez.
    expect(mesclarEstilo(null, fala(["na real", "Na real"])).palavras_que_usa).toEqual([]);
    // O que já estava gravado de saudação sai na próxima mescla.
    const antigo = estiloMemoriaSchema.parse({ palavras_que_usa: ["bebê", "fala", "algo novo", "como é que estamos"] });
    expect(mesclarEstilo(antigo, fala([])).palavras_que_usa).toEqual(["algo novo"]);
    // Teto de 15.
    const muitas = Array.from({ length: 20 }, (_, i) => `expressao ${i}`);
    const cheio = mesclarEstilo(mesclarEstilo(null, fala(muitas)), fala(muitas));
    expect(cheio.palavras_que_usa).toHaveLength(15);
    expect(cheio.palavras_que_usa[0]).toBe("expressao 0");
  });
});

describe("reparo de embeddings", () => {
  it("completarEmbeddings gera numa chamada só o vetor dos itens sem embedding e grava", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    deps.embeddar.mockResolvedValueOnce(null); // limite de taxa na gravação
    await s.gravarItens(scope, { fonte: "fala", fonte_id: null, itens: ["Primeiro fato", "Segundo fato"].map((t) => ({ tipo: "frase" as const, perfil: "founder" as const, texto: t, texto_original: t })) });
    expect([...itens.values()].every((i) => i.embedding === null)).toBe(true);
    deps.embeddar.mockClear();
    expect(await s.completarEmbeddings(scope)).toBe(2);
    expect(deps.embeddar).toHaveBeenCalledTimes(1);
    expect(deps.embeddar).toHaveBeenCalledWith(["Primeiro fato", "Segundo fato"], "documento");
    expect(repo.semEmbedding).toHaveBeenCalledWith(scope, 50);
    expect([...itens.values()].every((i) => i.embedding?.length === 2)).toBe(true);
    // Nada pendente: nem chama o provedor.
    expect(await s.completarEmbeddings(scope)).toBe(0);
    expect(deps.embeddar).toHaveBeenCalledTimes(1);
  });

  it("sem provedor não consulta o banco; provedor falhando não grava nada", async () => {
    const { repo } = repoFalso();
    const deps = depsFalsas();
    expect(await createMemoriaService(repo, { ...deps, temEmbeddings: () => false }).completarEmbeddings(scope)).toBe(0);
    expect(repo.semEmbedding).not.toHaveBeenCalled();
    const s = createMemoriaService(repo, deps);
    deps.embeddar.mockResolvedValue(null);
    await s.gravarItens(scope, { fonte: "manual", fonte_id: null, itens: [{ tipo: "frase", perfil: "founder", texto: "Um fato", texto_original: "Um fato" }] });
    expect(await s.completarEmbeddings(scope)).toBe(0);
    expect(repo.gravarEmbeddings).not.toHaveBeenCalled();
  });

  it("alimentarMemoria e alimentarDoContexto disparam o reparo em segundo plano, que conserta o que ficou sem vetor", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    deps.embeddar.mockResolvedValueOnce(null);
    await s.alimentarMemoria(scope, { texto: "Atendo lojas pequenas", fonte: "fala" });
    expect(deps.segundoPlano).toHaveBeenCalledWith("reparo de embeddings", expect.any(Function));
    expect([...itens.values()][0].embedding).toBeNull();
    await rodarSegundoPlano();
    expect([...itens.values()][0].embedding).toEqual([0.1, 0.2]);
    deps.segundoPlano.mockClear();
    await s.alimentarDoContexto(scope, preferenciasSchema.parse({ founder: { transcricao_audio: "Eu falo rápido" }, brand_book_texto: "Nunca usamos gíria" }));
    expect(deps.segundoPlano).toHaveBeenCalledTimes(1); // uma vez para o contexto inteiro, não uma por fonte
    await rodarSegundoPlano();
  });

  it("alimentarDoContexto embedda os itens de todas as fontes numa chamada só", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    const r = await s.alimentarDoContexto(scope, preferenciasSchema.parse({
      founder: { transcricao_audio: "Eu falo rápido. Gosto de exemplo real." },
      conhecimento_founder: { historia: "Perdi um cliente grande por demorar" },
      brand_book_texto: "Nunca usamos gíria",
    }));
    expect(r.fontes).toBe(3);
    const documentos = deps.embeddar.mock.calls.filter((c) => c[1] === "documento");
    expect(documentos).toHaveLength(1);
    expect(documentos[0][0]).toHaveLength(itens.size);
    expect([...itens.values()].every((i) => i.embedding?.length === 2)).toBe(true);
    expect([...itens.values()].find((i) => i.texto === "Nunca usamos gíria")?.perfil).toBe("empresa");
  });

  it("o motor completa os embeddings antes de buscar, e segue se o reparo falhar", async () => {
    const { repo, itens } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    deps.embeddar.mockResolvedValueOnce(null);
    await s.alimentarMemoria(scope, { texto: "Atendo lojas pequenas", fonte: "fala" });
    pendentes.splice(0);
    const m = await s.memoriaParaMotor(scope, "Objetivo: vender");
    expect([...itens.values()][0].embedding).toEqual([0.1, 0.2]);
    expect(repo.semEmbedding).toHaveBeenCalled();
    expect(m.itens).toHaveLength(1);

    vi.mocked(repo.semEmbedding).mockRejectedValueOnce(new Error("banco fora"));
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await s.memoriaParaMotor(scope, "Objetivo: vender")).itens).toHaveLength(1);
    expect(erro.mock.calls.flat().join(" ")).toMatch(/\[memoria\] reparo de embeddings falhou/);
    erro.mockRestore();
  });

  it("o estilo que vai para o motor e para a tela não leva as candidatas", async () => {
    const { repo, estilos } = repoFalso();
    const s = createMemoriaService(repo, depsFalsas());
    estilos.founder = { versao: 1, dados: { ...estiloMemoriaSchema.parse({ tom: "Direto", palavras_que_usa: ["na real"] }), candidatas: { bora: 1 } } };
    const m = await s.memoriaParaMotor(scope, "x");
    expect(m.estilo.founder).toEqual(estiloMemoriaSchema.parse({ tom: "Direto", palavras_que_usa: ["na real"] }));
    expect(m.estilo.founder).not.toHaveProperty("candidatas");
    expect((await s.estilos(scope)).founder).not.toHaveProperty("candidatas");
  });
});

describe("memória a partir do contexto salvo", () => {
  const dados = preferenciasSchema.parse({
    founder: { transcricao_audio: "Eu falo rápido. Gosto de exemplo real." },
    conhecimento_founder: { historia: "Perdi um cliente grande por demorar", crenca_contraria: "Post todo dia não adianta" },
    brand_book_texto: "Nunca usamos gíria. Falamos com donos de loja",
  });

  it("monta um texto por fonte, com perfil empresa no brand book e fonte fala na transcrição", () => {
    const t = textosDoContexto(dados);
    expect(t.map((x) => [x.fonte, x.perfil ?? null])).toEqual([["onboarding", null], ["onboarding", null], ["fala", null], ["material", "empresa"]]);
    expect(t[0].texto).toContain("Resposta do founder: Post todo dia não adianta");
    expect(textosDoContexto(null)).toEqual([]);
  });

  it("o resultado com número entra como resposta do onboarding, com a pergunta junto", () => {
    const t = textosDoContexto(preferenciasSchema.parse({ conhecimento_founder: { caso_com_numero: "Cortei 40% da falta de pacientes em 3 meses" } }));
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ fonte: "onboarding" });
    expect(t[0].texto).toBe("Pergunta: Um resultado real, com número, que você já entregou.\nResposta do founder: Cortei 40% da falta de pacientes em 3 meses");
    expect(t[0].fonte_id).toMatch(/^onboarding:caso_com_numero:/);
  });

  it("fatos de materiais entram como material da empresa", () => {
    const comMaterial = preferenciasSchema.parse({
      contexto_empresa: {
        versao: 1, empresa: "Loja", revisao: 0,
        entendimento: { negocio: "Loja", segmento: "", publico: "", nicho: "outro", evidencias: [], duvidas: [], fonte: "manual" },
        materiais: [{ id: "m1", nome: "Deck", origem: "arquivo", cores: [], avisos: [],
          fatos: [{ campo: "oferta", texto: "Plano anual com 2 meses grátis", evidencia: "2 meses grátis" }, { campo: "tipografia", texto: "Inter", evidencia: "" }] }],
      },
    });
    const t = textosDoContexto(comMaterial);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ fonte: "material", perfil: "empresa" });
    expect(t[0].texto).toContain("Plano anual");
    expect(t[0].texto).not.toContain("Inter");
  });

  it("salvar de novo não reprocessa; só o texto que mudou vai para o extrator", async () => {
    const { repo, fontes } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    const primeira = await s.alimentarDoContexto(scope, dados);
    expect(primeira.fontes).toBe(4);
    expect(deps.extrair).toHaveBeenCalledTimes(4);
    expect(fontes.size).toBe(4);
    expect(deps.extrair.mock.calls.find((c) => c[0].fonte === "material")![0].perfil).toBe("empresa");

    expect((await s.alimentarDoContexto(scope, dados)).fontes).toBe(0);
    expect(deps.extrair).toHaveBeenCalledTimes(4);

    const mudou = { ...dados, conhecimento_founder: { ...dados.conhecimento_founder, historia: "Perdi um cliente grande por demorar dois dias" } };
    expect((await s.alimentarDoContexto(scope, mudou)).fontes).toBe(1);
    expect(deps.extrair).toHaveBeenCalledTimes(5);
  });

  it("fonte sem nenhum item também fica registrada (não paga de novo)", async () => {
    const { repo, fontes } = repoFalso();
    const deps = depsFalsas();
    deps.extrair.mockResolvedValue({ itens: [], estilo: null });
    await createMemoriaService(repo, deps).alimentarDoContexto(scope, preferenciasSchema.parse({ founder: { transcricao_audio: "Oi, tudo bem" } }));
    expect(fontes.size).toBe(1);
  });
});

describe("busca e uso", () => {
  it("embedda a consulta como query e respeita o limite", async () => {
    const { repo } = repoFalso();
    const deps = depsFalsas();
    const s = createMemoriaService(repo, deps);
    await s.buscarMemoria(scope, { consulta: "Objetivo: Gerar clientes", limite: 999 });
    expect(deps.embeddar).toHaveBeenLastCalledWith(["Objetivo: Gerar clientes"], "consulta");
    expect(repo.buscar).toHaveBeenLastCalledWith(scope, { embedding: [0.1, 0.2], perfil: null, limite: 60 });
    deps.embeddar.mockResolvedValue(null);
    await s.buscarMemoria(scope, { consulta: "x", perfil: "empresa" });
    expect(repo.buscar).toHaveBeenLastCalledWith(scope, { embedding: null, perfil: "empresa", limite: 20 });
  });

  it("marcar usados ignora id inválido e repetido", async () => {
    const { repo } = repoFalso();
    const s = createMemoriaService(repo, depsFalsas());
    const id = randomUUID();
    expect(await s.marcarUsados(scope, [id, id, "nao-e-uuid"])).toBe(1);
    expect(repo.marcarUsados).toHaveBeenCalledWith(scope, [id]);
    expect(await s.marcarUsados(scope, ["x"])).toBe(0);
  });

  it("escopo inválido não chega ao banco", async () => {
    const { repo } = repoFalso();
    const s = createMemoriaService(repo, depsFalsas());
    await expect(s.buscarMemoria({ userId: "x", workspaceId: "y" }, { consulta: "a" })).rejects.toMatchObject({ status: 503 });
    expect(repo.buscar).not.toHaveBeenCalled();
  });
});
