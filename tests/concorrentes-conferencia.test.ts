import { afterEach, describe, expect, it, vi } from "vitest";

// Rodada 9 (teste da Prisma, docs/pesquisa/teste-pesquisa-concorrentes.md): o YouTube responde 200 para vídeo que não
// existe, então os vídeos da pesquisa são conferidos pelo oEmbed; e o site que só demorou ganha uma segunda tentativa
// curta antes de sair. Sem rede: fetch e DNS trocados.

vi.mock("@/lib/store", () => ({
  store: {
    buscarPesquisa: async () => null,
    salvarPesquisa: async () => undefined,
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
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34", family: 4 }] }));

import { brandSemSite } from "@/lib/brand/sem-site";
import { buscarConcorrentes, idVideoYoutube, paginaDeErro, paginaExiste, semFontesInventadas, siteResponde, videoYoutubeExiste } from "@/lib/motor/concorrentes";
import type { LLM } from "@/lib/llm";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const VIDEO_REAL = "dQw4w9WgXcQ";
const VIDEO_SUMIU = "aaaaaaaaaaa";

/** O oEmbed de mentira: 200 para o vídeo real, 401 para o que não deixa incorporar, 404 para o resto. */
function oembed(url: string): Response {
  const alvo = decodeURIComponent(new URL(url).searchParams.get("url") ?? "");
  if (alvo.endsWith(VIDEO_REAL)) return new Response('{"title":"x"}', { status: 200, headers: { "content-type": "application/json" } });
  if (alvo.endsWith("bbbbbbbbbbb")) return new Response("Unauthorized", { status: 401 });
  return new Response("Not Found", { status: 404 });
}

describe("site lento ganha uma segunda tentativa", () => {
  it("passou do prazo na primeira e respondeu na segunda: fica", async () => {
    let chamadas = 0;
    vi.stubGlobal("fetch", vi.fn(() => (++chamadas === 1 ? new Promise(() => undefined) : Promise.resolve(new Response("<html></html>", { status: 200 })))));
    expect(await siteResponde("https://lento.com.br/", 50, 1000)).toBe(true);
    expect(chamadas).toBe(2);
  });

  it("lento nas duas: sai, dentro do prazo das duas tentativas", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    const inicio = Date.now();
    expect(await siteResponde("https://lento.com.br/", 50, 1000)).toBe(false);
    expect(Date.now() - inicio).toBeLessThan(2000);
  });

  it("404 não tenta de novo", async () => {
    const f = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", f);
    expect(await siteResponde("https://sumiu.com.br/", 500, 1000)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("vídeo do YouTube pelo oEmbed", () => {
  it("acha o id nos endereços do YouTube; outros sites não são vídeo", () => {
    expect(idVideoYoutube(`https://www.youtube.com/watch?v=${VIDEO_REAL}&t=3`)).toBe(VIDEO_REAL);
    expect(idVideoYoutube(`https://youtu.be/${VIDEO_REAL}`)).toBe(VIDEO_REAL);
    expect(idVideoYoutube(`https://m.youtube.com/shorts/${VIDEO_REAL}`)).toBe(VIDEO_REAL);
    expect(idVideoYoutube("https://www.youtube.com/@canal")).toBeNull();
    expect(idVideoYoutube("https://exemplo.com/watch?v=x")).toBeNull();
  });

  it("200 existe, 401 (não incorpora) existe, 404 não existe; id fora do formato não existe; sem rede, não sabe", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => oembed(url)));
    expect(await videoYoutubeExiste(`https://www.youtube.com/watch?v=${VIDEO_REAL}`)).toBe(true);
    expect(await videoYoutubeExiste("https://youtu.be/bbbbbbbbbbb")).toBe(true);
    expect(await videoYoutubeExiste(`https://www.youtube.com/watch?v=${VIDEO_SUMIU}`)).toBe(false);
    expect(await videoYoutubeExiste("https://www.youtube.com/watch?v=um-id-inventado-com-mais-de-onze-caracteres")).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await videoYoutubeExiste(`https://www.youtube.com/watch?v=${VIDEO_REAL}`)).toBeNull();
  });

  it("viral com vídeo que não existe sai; no em alta, só o link sai; o resto fica", async () => {
    const p = {
      em_alta: [
        { tema: "Tema com vídeo sumido", gancho: "", por_que: "", quem: "", url: `https://www.youtube.com/watch?v=${VIDEO_SUMIU}` },
        { tema: "Tema com matéria", gancho: "", por_que: "", quem: "", url: "https://exemplo.com/a" },
      ],
      virais_ao_vivo: [
        { gancho: "Real", formato: "video", rede: "youtube", por_que: "", quem: "", url: `https://youtu.be/${VIDEO_REAL}` },
        { gancho: "Inventado", formato: "video", rede: "youtube", por_que: "", quem: "", url: `https://www.youtube.com/watch?v=${VIDEO_SUMIU}` },
        { gancho: "Sem saber", formato: "video", rede: "youtube", por_que: "", quem: "", url: "https://www.youtube.com/watch?v=ccccccccccc" },
      ],
    };
    const r = await semFontesInventadas(p, async (u) => (u.includes(VIDEO_REAL) ? true : u.includes(VIDEO_SUMIU) ? false : null));
    expect(r.em_alta.map((x) => [x.tema, x.url])).toEqual([["Tema com vídeo sumido", undefined], ["Tema com matéria", "https://exemplo.com/a"]]);
    expect(r.virais_ao_vivo.map((x) => x.gancho)).toEqual(["Real", "Sem saber"]);
  });

  it("na pesquisa: o vídeo inventado sai antes de guardar", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const marca = { ...brandSemSite({ nome: "Conferência", descricao: "Conciliação financeira para pequenas empresas.", nicho: "saas-b2b" }, new Date("2026-10-01T12:00:00Z")), dominio: "conferencia-teste.com.br" };
    const resposta = JSON.stringify({
      mercado: "Conciliação",
      concorrentes: [],
      em_alta: [],
      virais_ao_vivo: [
        { gancho: "Vídeo real", formato: "video", rede: "youtube", por_que: "x", quem: "y", url: `https://www.youtube.com/watch?v=${VIDEO_REAL}` },
        { gancho: "Vídeo inventado", formato: "video", rede: "youtube", por_que: "x", quem: "y", url: `https://www.youtube.com/watch?v=${VIDEO_SUMIU}` },
      ],
    });
    const llm = { nome: "falso", gerar: async () => "", pesquisar: async () => resposta } as LLM;
    const fonteExiste = vi.fn(async (u: string) => u.includes(VIDEO_REAL));
    const r = await buscarConcorrentes(marca, { llm, verificar: async () => true, itens: [], fonteExiste });
    expect(fonteExiste).toHaveBeenCalledTimes(2);
    expect(r.pesquisa?.virais_ao_vivo.map((v) => v.gancho)).toEqual(["Vídeo real"]);
  });
});

describe("redirecionamento para página de erro", () => {
  it("endereço final diferente com cara de erro conta como página de erro", () => {
    expect(paginaDeErro("https://portal.com.br/noticia/123-reforma", "https://portal.com.br/404")).toBe(true);
    expect(paginaDeErro("https://portal.com.br/noticia/x", "https://portal.com.br/pagina-nao-encontrada")).toBe(true);
    expect(paginaDeErro("https://portal.com.br/noticia/x", "https://portal.com.br/erro?codigo=404")).toBe(true);
    expect(paginaDeErro("https://portal.com.br/noticia/x", "https://portal.com.br/not-found/")).toBe(true);
    // Mesmo endereço (www, barra no fim) não é erro; redirecionamento para outra página normal também não.
    expect(paginaDeErro("https://portal.com.br/404-dicas", "https://www.portal.com.br/404-dicas/")).toBe(false);
    expect(paginaDeErro("http://portal.com.br/noticia/x", "https://portal.com.br/noticia/x-nova")).toBe(false);
    // "erro" dentro de uma palavra do caminho não conta.
    expect(paginaDeErro("https://portal.com.br/a", "https://portal.com.br/blog/terror-no-caixa")).toBe(false);
  });

  it("página da fonte: 404 e página de erro não existem; robô, rede e prazo não sabem", async () => {
    const respostas: Record<string, () => Response> = {
      "https://portal.com.br/ok": () => new Response("<html></html>", { status: 200 }),
      "https://portal.com.br/sumiu": () => new Response("", { status: 404 }),
      "https://portal.com.br/inventada": () => new Response("", { status: 301, headers: { location: "/404" } }),
      "https://portal.com.br/404": () => new Response("<html>não achamos</html>", { status: 200 }),
      "https://linkedin.com/post/1": () => new Response("", { status: 999 }),
      "https://robo.com.br/x": () => new Response("", { status: 403 }),
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const r = respostas[url];
      if (!r) throw new TypeError("fetch failed");
      return r();
    }));
    expect(await paginaExiste("https://portal.com.br/ok")).toBe(true);
    expect(await paginaExiste("https://portal.com.br/sumiu")).toBe(false);
    expect(await paginaExiste("https://portal.com.br/inventada")).toBe(false);
    expect(await paginaExiste("https://linkedin.com/post/1")).toBeNull();
    expect(await paginaExiste("https://robo.com.br/x")).toBeNull();
    expect(await paginaExiste("https://fora.com.br/x")).toBeNull();
  });

  it("site de concorrente que redireciona para página de erro sai", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === "https://concorrente.com.br/" ? new Response("", { status: 302, headers: { location: "https://concorrente.com.br/erro" } }) : new Response("<html></html>", { status: 200 })));
    expect(await siteResponde("https://concorrente.com.br/", 500, 0)).toBe(false);
  });
});
