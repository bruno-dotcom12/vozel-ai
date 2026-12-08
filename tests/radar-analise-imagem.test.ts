import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import {
  analisarViraisPendentes,
  fonteImagemRadar,
  imagensDoPost,
  lerAnaliseViral,
  MAX_LAMINAS,
  SISTEMA_ANALISE_VIRAL,
  urlsDoPost,
  type PostPendente,
  type RepositorioAnalise,
} from "@/lib/radar/analise";
import { VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { lerBusinessDiscovery, MAX_FILHOS } from "@/lib/radar/fontes/meta";

// Rodada 9 (decisão do Bruno depois de docs/pesquisa/teste-carrossel-radar.md): carrosséis e imagens do radar pelo
// Gemini com variável própria (cai no Haiku se falhar), todas as lâminas guardadas e lidas (com teto) e a capa sem
// texto em campo próprio. Sem rede e sem a Meta: fetch do Gemini e imagens de mentira.

const RESPOSTA = {
  formato: "carrossel",
  tipo_gancho: "numero",
  texto_gancho: "5 perguntas que todo cliente faz ao contador",
  capa_sem_texto: false,
  estrutura: ["Capa: número e a promessa", "Lâmina 2: a primeira pergunta", "Última: resumo e convite para salvar"],
  padrao_visual: { fundo: "sólido escuro", contraste: "alto", densidade_texto: "media", uso_rosto: false, estilo: "título enorme" },
  gatilho_salvar: "checklist",
  gatilho_compartilhar: "mande_para_quem",
  emocao: "curiosidade",
  tipo_conteudo: "educativo",
  serve_de_modelo: true,
  tema_do_nicho: true,
  desinformacao: false,
  idioma: "pt",
  por_que: "Transforma a dúvida que todo contador ouve em 5 respostas prontas, que dá vontade de guardar.",
};

const filhos = (n: number) => Array.from({ length: n }, (_, i) => `https://cdn.exemplo/${i + 1}.jpg`);
function post(extra: Partial<PostPendente> = {}): PostPendente {
  return {
    id: "17900000000000001", nicho: "fintech", usuario: "contaazul", media_type: "CAROUSEL_ALBUM", media_product_type: "FEED",
    legenda: "Salve para a próxima reunião", media_url: "https://cdn.exemplo/capa.jpg", thumbnail_url: null, filhos_urls: filhos(3),
    curtidas: 12000, comentarios: 300, visualizacoes: null, multiplo: 7.26, seguidores_na_leitura: 260000, ...extra,
  };
}

const jpeg = () => sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#222" } }).jpeg().toBuffer();

function repoFalso(fila: PostPendente[]) {
  const gravados: { id: string; campos: Record<string, unknown> }[] = [];
  const repo: RepositorioAnalise = {
    pendentes: async ({ limite, versao }) => {
      expect(versao).toBe(VERSAO_ANALISE);
      return fila.slice(0, limite);
    },
    custoDesde: async () => 0,
    gravar: async (id, campos) => void gravados.push({ id, campos }),
    guardarMiniatura: async () => undefined,
  };
  return { repo, gravados };
}

function haiku(resposta: unknown = RESPOSTA): LLM & { chamadas: number[] } {
  const chamadas: number[] = [];
  return {
    nome: "claude:claude-haiku-4-5",
    chamadas,
    gerar: async () => "",
    gerarComAnexos: async (_s, _p, anexos) => {
      chamadas.push(anexos.length);
      anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
      return JSON.stringify(resposta);
    },
  };
}

/** O generateContent do Gemini de mentira: guarda o corpo e responde com `resposta` (ou o status de erro). */
function geminiFalso(resposta: unknown, status = 200) {
  const corpos: { systemInstruction: { parts: { text: string }[] }; contents: { parts: Record<string, unknown>[] }[]; generationConfig: Record<string, unknown> }[] = [];
  const f = vi.fn(async (_url: string, init?: RequestInit) => {
    corpos.push(JSON.parse(String(init?.body)));
    if (status !== 200) return new Response("erro", { status });
    return new Response(JSON.stringify({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: typeof resposta === "string" ? resposta : JSON.stringify(resposta) }] } }],
      usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 500 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  });
  return { f: f as unknown as typeof fetch, corpos, chamadas: f };
}

const FONTE = { chave: "chave-de-teste", modelo: "gemini-3.8-flash" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("fonte de imagem do radar", () => {
  it("só com RADAR_ANALISE_IMAGEM=gemini e a chave; nunca pelo LLM_PROVIDER", () => {
    expect(fonteImagemRadar({})).toBeNull();
    expect(fonteImagemRadar({ LLM_PROVIDER: "gemini", GEMINI_API_KEY: "k" })).toBeNull();
    expect(fonteImagemRadar({ RADAR_ANALISE_IMAGEM: "gemini" })).toBeNull();
    expect(fonteImagemRadar({ RADAR_ANALISE_IMAGEM: "Gemini", GEMINI_API_KEY: "k" })).toEqual({ chave: "k", modelo: "gemini-3.8-flash" });
    expect(fonteImagemRadar({ RADAR_ANALISE_IMAGEM: "gemini", GEMINI_API_KEY: "k", GEMINI_MODEL_RADAR: "gemini-3.7-flash" })?.modelo).toBe("gemini-3.7-flash");
  });
});

describe("carrossel pelo Gemini", () => {
  it("o mesmo pedido e as imagens, temperatura 0 e JSON; grava com o modelo do Gemini e o custo dele", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { repo, gravados } = repoFalso([post()]);
    const g = geminiFalso([RESPOSTA]);
    const llm = haiku();
    const imagem = await jpeg();
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => imagem, fonteImagem: FONTE, fetchGemini: g.f, fonteVideo: null });
    expect(r).toMatchObject({ analisados: 1, falhas: 0 });
    expect(llm.chamadas).toHaveLength(0);
    const corpo = g.corpos[0];
    expect(corpo.systemInstruction.parts[0].text).toBe(SISTEMA_ANALISE_VIRAL);
    expect(corpo.contents[0].parts[0].text).toContain("carrossel; vêm 3 lâmina(s)");
    expect(corpo.contents[0].parts.slice(1).every((p) => "inlineData" in p)).toBe(true);
    expect(corpo.generationConfig).toMatchObject({ temperature: 0, responseMimeType: "application/json" });
    // 4000 de entrada a 0,75 e 500 de saída a 3,75 por milhão.
    expect(gravados[0].campos).toMatchObject({ status: "ok", modelo: "gemini:gemini-3.8-flash", capa_sem_texto: false });
    expect(gravados[0].campos.custo_usd).toBeCloseTo(0.004875, 6);
  });

  it("Gemini fora do ar: cai no Haiku com as mesmas imagens", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { repo, gravados } = repoFalso([post()]);
    const g = geminiFalso(null, 503);
    const llm = haiku();
    const imagem = await jpeg();
    const baixar = vi.fn(async () => imagem);
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar, fonteImagem: FONTE, fetchGemini: g.f, fonteVideo: null });
    expect(r).toMatchObject({ analisados: 1, falhas: 0 });
    expect(llm.chamadas).toEqual([3]);
    expect(baixar).toHaveBeenCalledTimes(3);
    expect(gravados[0].campos.modelo).toBe("claude:claude-haiku-4-5");
  });

  it("resposta do Gemini fora do formato: cai no Haiku e soma o custo dos dois", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { repo, gravados } = repoFalso([post()]);
    const g = geminiFalso({ formato: "carrossel" });
    const imagem = await jpeg();
    await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => imagem, fonteImagem: FONTE, fetchGemini: g.f, fonteVideo: null });
    expect(gravados[0].campos.modelo).toBe("claude:claude-haiku-4-5");
    expect(gravados[0].campos.custo_usd as number).toBeGreaterThan(0.004875);
  });

  it("post sem ideia para aprender pelo Gemini: falha de vez, sem pagar o Haiku", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { repo, gravados } = repoFalso([post()]);
    const llm = haiku();
    const imagem = await jpeg();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => imagem, fonteImagem: FONTE, fetchGemini: geminiFalso({ sem_padrao: true }).f, fonteVideo: null });
    expect(llm.chamadas).toHaveLength(0);
    expect(gravados[0].campos).toMatchObject({ status: "falhou", definitiva: true });
  });

  it("sem a variável, o Haiku de sempre", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const { repo, gravados } = repoFalso([post()]);
    const g = geminiFalso(RESPOSTA);
    const imagem = await jpeg();
    await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => imagem, fonteImagem: null, fetchGemini: g.f, fonteVideo: null });
    expect(g.chamadas).not.toHaveBeenCalled();
    expect(gravados[0].campos.modelo).toBe("claude:claude-haiku-4-5");
  });
});

describe("todas as lâminas", () => {
  it("a coleta guarda todas as lâminas que a Meta manda (até 20)", () => {
    const children = { data: Array.from({ length: 15 }, (_, i) => ({ media_type: "IMAGE", media_url: `https://cdn.meta/${i}.jpg` })) };
    const l = lerBusinessDiscovery({ business_discovery: { username: "conta", media: { data: [{ id: "1", media_type: "CAROUSEL_ALBUM", caption: "x", children }] } } }, "conta", 1);
    expect(l.posts[0].filhos_urls).toHaveLength(15);
    expect(MAX_FILHOS).toBe(20);
  });

  it("a análise lê a capa e até 9 lâminas seguintes", async () => {
    expect(urlsDoPost(post({ filhos_urls: filhos(15) }))).toEqual(filhos(MAX_LAMINAS));
    const llm = haiku();
    const { repo } = repoFalso([post({ filhos_urls: filhos(15) })]);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const imagem = await jpeg();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => imagem, fonteImagem: null, fonteVideo: null });
    expect(llm.chamadas).toEqual([10]);
  });

  it("teto de tamanho: as lâminas do fim saem, a capa nunca", async () => {
    const imagem = await jpeg();
    const todas = await imagensDoPost(post({ filhos_urls: filhos(6) }), async () => imagem);
    expect(todas).toHaveLength(6);
    const uma = todas[0].length;
    const cortadas = await imagensDoPost(post({ filhos_urls: filhos(6) }), async () => imagem, uma * 2.5);
    expect(cortadas.length).toBeLessThan(6);
    expect(cortadas[0]).toEqual(todas[0]);
    expect((await imagensDoPost(post({ filhos_urls: filhos(6) }), async () => imagem, 1)).length).toBe(1);
  });
});

describe("capa sem texto", () => {
  it("vira campo próprio; o pedido não apresenta a legenda como texto da capa", () => {
    const a = lerAnaliseViral({ ...RESPOSTA, capa_sem_texto: true, texto_gancho: "Salve para a próxima reunião" }, { media_type: "CAROUSEL_ALBUM", media_product_type: "FEED" })!;
    expect(a.capa_sem_texto).toBe(true);
    expect(lerAnaliseViral({ ...RESPOSTA, capa_sem_texto: undefined }, { media_type: "IMAGE", media_product_type: "FEED" })!.capa_sem_texto).toBe(false);
    expect(SISTEMA_ANALISE_VIRAL).toContain('"capa_sem_texto": true');
    expect(SISTEMA_ANALISE_VIRAL).toContain("nunca a apresente como texto da capa");
  });
});
