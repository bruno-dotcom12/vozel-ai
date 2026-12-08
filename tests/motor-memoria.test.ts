import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async () => undefined,
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

// LLM dos posts de mentira: guarda o prompt e devolve a saída do motor que o teste escolher.
const llm = vi.hoisted(() => ({ prompts: [] as string[], resposta: "" }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      llm.prompts.push(prompt);
      return llm.resposta;
    },
  }),
}));

import { analisar, chaveCache, hashMemoria } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { consultaDaMemoria, montarContexto } from "@/lib/motor/contexto";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { checarNumeros, numerosDasFontes, textosDasFontes } from "@/lib/motor/checar-numeros";
import { estiloMemoriaSchema, type MemoriaMotor } from "@/lib/memoria/contrato";
import type { PostGerado } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
// Domínio novo a cada teste: fora da demo e sem cache em memória.
const marca = () => ({ ...cora, url: `https://mem-${++n}.com.br`, dominio: `mem-${n}.com.br` });

const ID_MEMORIA = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const memoria: MemoriaMotor = {
  itens: [
    { id: ID_MEMORIA, perfil: "founder", tipo: "prova", texto: "Fechei 1.847 lojas no primeiro ano, todas por indicação.", fonte: "whatsapp_audio", usado_em_posts: 0, similaridade: 0.8 },
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002", perfil: "empresa", tipo: "cliente", texto: "Cliente típico é dona de loja de bairro.", fonte: "manual", usado_em_posts: 2, similaridade: null },
  ],
  estilo: { founder: estiloMemoriaSchema.parse({ tom: "Direto", palavras_que_usa: ["bora"], tamanho_frase: "curta" }) },
};

const post = (extra: object) => ({
  post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Como fechei 1.847 lojas sem anúncio", slides_ou_arte: [{ titulo: "Como fechei 1.847 lojas sem anúncio", texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: "Fechei 1.847 lojas no primeiro ano, todas por indicação.", hashtags: [], origem_tema: "founder", ...extra,
});
const saida = JSON.stringify({
  posts: [
    post({ memoria_usada: [ID_MEMORIA, "id-que-nao-veio"] }),
    post({ post_id: "p2", trilho: "empresa", origem_tema: "site", gancho: "83% das lojas perdem venda no WhatsApp", slides_ou_arte: [{ titulo: "83% das lojas perdem venda", texto: "Veja por quê" }], legenda: "83% das lojas perdem venda." }),
  ],
  roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [],
});
const pref = preferenciasSchema.parse({ perfil_alvo: "ambos", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro",
  perfis: { founder: { nome: "Ana", pilares: ["vendas por indicação"] } } });
const textoDe = (p: PostGerado) => JSON.stringify([p.gancho, p.slides, p.legendas]);

beforeEach(() => {
  llm.prompts = [];
  llm.resposta = saida;
  vi.stubEnv("DEMO_MODE", "");
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("memória no CONTEXTO", () => {
  it("sem memória, o CONTEXTO não ganha as chaves (fluxo sem conta igual)", () => {
    const sem = montarContexto(cora, pref);
    expect("memoria_founder" in sem).toBe(false);
    expect("estilo_founder" in sem).toBe(false);
    const vazia = montarContexto(cora, pref, { memoria: { itens: [], estilo: {} } });
    expect(JSON.stringify({ ...vazia, hoje: "" })).toBe(JSON.stringify({ ...sem, hoje: "" }));
  });

  it("com memória, itens compactos (id, tipo, perfil, texto) e estilo entram", () => {
    const c = montarContexto(cora, pref, { memoria });
    expect(c.memoria_founder).toEqual([
      { id: ID_MEMORIA, tipo: "prova", perfil: "founder", texto: "Fechei 1.847 lojas no primeiro ano, todas por indicação." },
      { id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002", tipo: "cliente", perfil: "empresa", texto: "Cliente típico é dona de loja de bairro." },
    ]);
    expect(c.estilo_founder?.founder?.palavras_que_usa).toEqual(["bora"]);
  });

  it("a consulta junta objetivo, público, temas em alta e pilares", () => {
    const q = consultaDaMemoria(cora, { ...pref, pesquisa_mercado: { mercado: "", concorrentes: [], em_alta: [{ tema: "Pix parcelado", gancho: "", por_que: "", quem: "" }], virais_ao_vivo: [] } });
    expect(q).toContain("Objetivo: Gerar clientes");
    expect(q).toContain("Público: Donas de loja de bairro");
    expect(q).toContain("Em alta: Pix parcelado");
    expect(q).toContain("Pilar: vendas por indicação");
  });
});

describe("hierarquia do prompt", () => {
  it("assunto: memória, transcrição, site, brand book, notícias; viral só como forma", () => {
    const b = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 1b."), SISTEMA_MOTOR.indexOf("## 1c."));
    const ordem = ["1. memoria_founder", "2. transcricao_audio", "3. site_extraido", "5. brand_book_extraido", "6. noticias"].map((x) => b.indexOf(x));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((x, y) => x - y)).toEqual(ordem);
    expect(b).toMatch(/referencias_nicho, virais_ao_vivo e em_alta_no_nicho dão a forma \(gancho, estrutura, formato\)/);
    expect(b).toMatch(/cada item \(id, tipo, perfil, texto\) conta como fato dito pelo founder, número incluso/);
    expect(b).toContain('"memoria_usada"');
    expect(SISTEMA_MOTOR).toMatch(/"memoria_usada": \[\]/);
    expect(SISTEMA_MOTOR).toMatch(/Use somente fatos presentes em memoria_founder/);
    expect(SISTEMA_MOTOR).not.toMatch(/[—–]/);
  });
});

describe("checagem de números com a memória", () => {
  it("número dito pelo founder na memória é fonte", () => {
    const p = { id: "x", gancho: "Fechei 1.847 lojas", slides: [], legendas: { instagram: "", linkedin: "", x: "", facebook: "" } } as unknown as PostGerado;
    const sem = checarNumeros([p], undefined, numerosDasFontes(textosDasFontes(cora, pref)));
    expect(sem.trocados).toBe(1);
    const com = checarNumeros([p], undefined, numerosDasFontes(textosDasFontes(cora, pref, memoria.itens.map((i) => i.texto))));
    expect(com.trocados).toBe(0);
  });
});

describe("analisar com memória", () => {
  it("memória vai no CONTEXTO, número dela fica, número sem fonte vira [PREENCHER] e o item usado é marcado", async () => {
    const buscar = vi.fn(async () => memoria);
    const marcarUsados = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref, memoria: { buscar, marcarUsados } });
    expect(a.origem).toBe("ia");
    expect(buscar).toHaveBeenCalledWith(expect.stringContaining("Público: Donas de loja de bairro"));
    expect(llm.prompts[0]).toContain(`"memoria_founder":[{"id":"${ID_MEMORIA}","tipo":"prova","perfil":"founder","texto":"Fechei 1.847 lojas`);
    expect(llm.prompts[0]).toContain('"estilo_founder":{"founder"');

    const [p1, p2] = a.posts;
    expect(textoDe(p1)).toContain("1.847");
    expect(textoDe(p1)).not.toContain("PREENCHER");
    expect(p1.origem_tema).toBe("founder");
    expect(p1.memoria_usada).toEqual([ID_MEMORIA]);
    expect(textoDe(p2)).not.toContain("83%");
    expect(p2.memoria_usada).toBeUndefined();
    expect(marcarUsados).toHaveBeenCalledWith([ID_MEMORIA]);
  });

  it("sem memória: prompt sem as chaves, número do founder não tem fonte e nada é marcado", async () => {
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref });
    expect(llm.prompts[0]).not.toContain("memoria_founder");
    expect(llm.prompts[0]).not.toContain("estilo_founder");
    expect(textoDe(a.posts[0])).not.toContain("1.847");
    expect(a.posts[0].origem_tema).toBe("site"); // sem material do founder, "founder" não vale
  });

  it("memória fora do ar não derruba a análise", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const marcarUsados = vi.fn(async () => undefined);
    const a = await analisar(marca(), { quantidade: 2, identificadores: [], preferencias: pref, memoria: { buscar: async () => { throw new Error("503"); }, marcarUsados } });
    expect(a.origem).toBe("ia");
    expect(llm.prompts[0]).not.toContain("memoria_founder");
    expect(marcarUsados).not.toHaveBeenCalled();
  });

  it("memória muda a chave do cache; sem memória a chave é a de antes", () => {
    expect(hashMemoria(null)).toBe("");
    expect(hashMemoria({ itens: [], estilo: {} })).toBe("");
    expect(chaveCache("https://a.com.br", pref, [], "")).toBe(chaveCache("https://a.com.br", pref, []));
    const h = hashMemoria(memoria);
    expect(h).toMatch(/^[\w-]{10}$/);
    expect(chaveCache("https://a.com.br", pref, [], h)).toBe(`${chaveCache("https://a.com.br", pref, [])}#mem:${h}`);
    expect(hashMemoria({ ...memoria, itens: memoria.itens.slice(1) })).not.toBe(h);
  });
});
