// Rodada 22: o banco de vídeos do PRODUTO é a API oficial da Pixabay (a Pexels parou de emitir chaves e fica desligada). Regras da API e do Bruno: mostrar a origem
// ("Vídeos da Pixabay") na tela, baixar e guardar no nosso R2 os clipes usados (sem hotlink), cache de 24 h das buscas, respeitar o limite de taxa, nada de raspar o site.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BancoPixabay, consultasDaFala, ErroBanco, fontesDeBancoAtivas, guardarClipe, itensDoBanco, LIMITE_POR_MINUTO, ORIGEM_NA_TELA, type RespostaHttp } from "@/lib/video/broll/banco-videos";
import type { LLM } from "@/lib/llm";

const CHAVE_FALSA = "00000000-fakekeyfakekeyfakekey000000";
const hit = (id: number, extra: Record<string, unknown> = {}) => ({
  id, pageURL: `https://pixabay.com/videos/id-${id}/`, type: "film", tags: "shop, window, store, retail", duration: 12, user: `autor${id}`, user_id: id,
  videos: { large: { url: `https://cdn.pixabay.com/video/2026/01/01/${id}-large.mp4`, width: 1920, height: 1080, size: 9_000_000 }, medium: { url: `https://cdn.pixabay.com/video/2026/01/01/${id}-medium.mp4`, width: 1280, height: 720, size: 4_000_000 }, small: { url: `https://cdn.pixabay.com/video/2026/01/01/${id}-small.mp4`, width: 960, height: 540, size: 2_000_000 }, tiny: { url: `https://cdn.pixabay.com/video/2026/01/01/${id}-tiny.mp4`, width: 640, height: 360, size: 800_000 } },
  ...extra,
});
function http(hits: unknown[], opc: { status?: number; restante?: number } = {}) {
  const chamadas: string[] = [];
  const buscar = async (url: string): Promise<RespostaHttp> => {
    chamadas.push(url);
    return { status: opc.status ?? 200, headers: { "x-ratelimit-remaining": String(opc.restante ?? 99), "x-ratelimit-reset": "30" }, json: async () => ({ total: hits.length, totalHits: hits.length, hits }) };
  };
  return { buscar, chamadas };
}
const relogio = (t0 = 1_000_000) => { let t = t0; return { agora: () => t, avancar: (ms: number) => { t += ms; } }; };

describe("BancoPixabay.buscar", () => {
  it("chama a API oficial com a chave, a busca, busca segura e poucos resultados; devolve clipes com origem e licença", async () => {
    const h = http([hit(1), hit(2)]);
    const r = relogio();
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: r.agora, esperar: async () => {} });
    const clipes = await b.buscar("shop window");
    const url = new URL(h.chamadas[0]);
    expect(url.origin + url.pathname).toBe("https://pixabay.com/api/videos/");
    expect(url.searchParams.get("key")).toBe(CHAVE_FALSA);
    expect(url.searchParams.get("q")).toBe("shop window");
    expect(url.searchParams.get("safesearch")).toBe("true");
    expect(Number(url.searchParams.get("per_page"))).toBeLessThanOrEqual(20);
    expect(clipes.map((c) => c.id)).toEqual(["pixabay:1", "pixabay:2"]);
    expect(clipes[0]).toMatchObject({ fonte: "pixabay", pagina: "https://pixabay.com/videos/id-1/", autor: "autor1", licenca: "Pixabay Content License", duracao_s: 12 });
    expect(clipes[0].url_arquivo).toContain("1-medium.mp4"); // o médio (1280): leve e basta para 1080x1920
  });
  it("a chave nunca aparece no que a busca devolve nem na mensagem de erro", async () => {
    const h = http([hit(1)]);
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: relogio().agora, esperar: async () => {} });
    expect(JSON.stringify(await b.buscar("shop"))).not.toContain(CHAVE_FALSA);
    const ruim = new BancoPixabay(CHAVE_FALSA, { buscar: async () => ({ status: 400, headers: {}, json: async () => ({}) }), agora: relogio().agora, esperar: async () => {} });
    await expect(ruim.buscar("x")).rejects.toThrow(ErroBanco);
    await expect(ruim.buscar("x")).rejects.not.toThrow(new RegExp(CHAVE_FALSA));
  });
  it("cache de 24 h: a mesma busca não chama de novo; depois de 24 h, chama", async () => {
    const h = http([hit(1)]);
    const r = relogio();
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: r.agora, esperar: async () => {} });
    await b.buscar("shop window");
    await b.buscar("shop window");
    await b.buscar("  Shop   Window ");
    expect(h.chamadas).toHaveLength(1);
    r.avancar(24 * 3600 * 1000 + 1);
    await b.buscar("shop window");
    expect(h.chamadas).toHaveLength(2);
  });
  it("limite de taxa: 100 buscas por minuto; a 101ª espera o fim da janela", async () => {
    expect(LIMITE_POR_MINUTO).toBe(100);
    const h = http([hit(1)]);
    const r = relogio();
    const esperas: number[] = [];
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: r.agora, esperar: async (ms) => { esperas.push(ms); r.avancar(ms); } });
    for (let k = 0; k < 101; k++) await b.buscar(`consulta ${k}`);
    expect(h.chamadas).toHaveLength(101);
    expect(esperas.length).toBeGreaterThanOrEqual(1);
    expect(esperas[0]).toBeGreaterThan(0);
  });
  it("o cabeçalho diz que acabou o limite: espera o tempo do cabeçalho antes da próxima", async () => {
    const h = http([hit(1)], { restante: 0 });
    const r = relogio();
    const esperas: number[] = [];
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: r.agora, esperar: async (ms) => { esperas.push(ms); r.avancar(ms); } });
    await b.buscar("a");
    await b.buscar("b");
    expect(esperas[0]).toBeGreaterThanOrEqual(30_000);
  });
  it("429 e erro de chave viram ErroBanco com o motivo, sem a chave", async () => {
    const mk = (status: number) => new BancoPixabay(CHAVE_FALSA, { buscar: async () => ({ status, headers: {}, json: async () => ({}) }), agora: relogio().agora, esperar: async () => {} });
    await expect(mk(429).buscar("x")).rejects.toMatchObject({ motivo: "limite" });
    await expect(mk(401).buscar("x")).rejects.toMatchObject({ motivo: "chave" });
    await expect(mk(500).buscar("x")).rejects.toMatchObject({ motivo: "servidor" });
  });
  it("sem pessoa em destaque (etiquetas), curto demais ou longo demais fica de fora", async () => {
    const h = http([hit(1), hit(2, { tags: "woman, portrait, smile" }), hit(3, { duration: 2 }), hit(4, { duration: 300 }), hit(5, { tags: "people, crowd, street" }), hit(6, { tags: "hands, keyboard, laptop" })]);
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: relogio().agora, esperar: async () => {} });
    expect((await b.buscar("x")).map((c) => c.id)).toEqual(["pixabay:1", "pixabay:6"]);
  });
});

describe("fontes de banco ativas", () => {
  it("Pixabay liga com a chave; Pexels só com a chave dela (desligada até haver)", () => {
    expect(fontesDeBancoAtivas({})).toEqual([]);
    expect(fontesDeBancoAtivas({ PIXABAY_API_KEY: CHAVE_FALSA })).toEqual(["pixabay"]);
    expect(fontesDeBancoAtivas({ PIXABAY_API_KEY: CHAVE_FALSA, PEXELS_API_KEY: "x" })).toEqual(["pixabay", "pexels"]);
    expect(fontesDeBancoAtivas({ PEXELS_API_KEY: "x" })).toEqual(["pexels"]);
    expect(fontesDeBancoAtivas({ PIXABAY_API_KEY: "  " })).toEqual([]);
  });
  it("a origem na tela é 'Vídeos da Pixabay'", () => {
    expect(ORIGEM_NA_TELA.pixabay).toBe("Vídeos da Pixabay");
  });
});

describe("guardarClipe: baixar e guardar no nosso R2 (sem hotlink)", () => {
  const clipe = { id: "pixabay:7", fonte: "pixabay" as const, pagina: "https://pixabay.com/videos/id-7/", autor: "autor7", licenca: "Pixabay Content License", duracao_s: 9, url_arquivo: "https://cdn.pixabay.com/video/2026/01/01/7-medium.mp4", tags: ["shop"], largura: 1280, altura: 720 };
  it("baixa uma vez, sobe para o R2 e devolve o link nosso e o registro da origem", async () => {
    const guardados = new Map<string, number>();
    const baixou: string[] = [];
    const r2 = { existe: async (k: string) => guardados.has(k), enviar: async (k: string, b: Buffer) => { guardados.set(k, b.length); }, link: (k: string) => `https://conta.r2.cloudflarestorage.com/${k}?sig=1` };
    const baixar = async (u: string) => { baixou.push(u); return Buffer.from("mp4"); };
    const a = await guardarClipe(clipe, { r2, baixar, agora: () => new Date("2026-10-11T12:00:00Z") });
    expect(a.chave).toBe("banco/pixabay/7.mp4");
    expect(a.link).toContain("r2.cloudflarestorage.com");
    expect(a.link).not.toContain("pixabay.com");
    expect(a.registro).toMatchObject({ fonte: "pixabay", origem_na_tela: "Vídeos da Pixabay", pagina: clipe.pagina, autor: "autor7", licenca: "Pixabay Content License", guardado_em: "2026-10-11" });
    await guardarClipe(clipe, { r2, baixar, agora: () => new Date() });
    expect(baixou).toHaveLength(1);
  });
  it("só baixa da CDN da Pixabay (nada de link de outro lugar)", async () => {
    const r2 = { existe: async () => false, enviar: async () => {}, link: (k: string) => k };
    await expect(guardarClipe({ ...clipe, url_arquivo: "https://evil.example/x.mp4" }, { r2, baixar: async () => Buffer.from("x"), agora: () => new Date() })).rejects.toThrow(ErroBanco);
  });
});

describe("consultas da fala e itens para o plano", () => {
  const llm = (resp: unknown): LLM => ({ nome: "claude:claude-haiku-4-5", gerar: async () => JSON.stringify(resp) });
  it("o modelo propõe até 8 buscas curtas (objeto ou lugar, sem pessoa); o código limpa", async () => {
    const r = await consultasDaFala("Eu abri a clínica e comprei uma cadeira nova. Escrevo o passo a passo no computador.", llm({ consultas: ["dental clinic chair", "typing laptop keyboard", "smiling woman portrait", "hands writing notebook", "x".repeat(60), "a b c d e f g"] }));
    expect(r).toEqual(["dental clinic chair", "typing laptop keyboard", "hands writing notebook"]);
  });
  it("sem modelo ou com erro, nenhuma busca (o plano segue sem banco)", async () => {
    expect(await consultasDaFala("oi", null)).toEqual([]);
    expect(await consultasDaFala("oi", { nome: "x", gerar: async () => { throw new Error("fora"); } })).toEqual([]);
  });
  it("itensDoBanco busca cada consulta (cache), junta sem repetir e vira item da biblioteca marcado como banco", async () => {
    const h = http([hit(1), hit(2)]);
    const b = new BancoPixabay(CHAVE_FALSA, { buscar: h.buscar, agora: relogio().agora, esperar: async () => {} });
    const itens = await itensDoBanco(b, ["shop window", "store front"], 10);
    expect(itens.map((i) => i.item.id)).toEqual(["pixabay:1", "pixabay:2"]);
    expect(itens[0].item).toMatchObject({ tipo: "video", origem: "banco" });
    expect(itens[0].item.descricao).toContain("shop");
    expect(itens[0].clipe.fonte).toBe("pixabay");
  });
});

describe("a chave nunca fica no código", () => {
  it("nenhum arquivo rastreado pelo git (src, scripts, tests, catalogo, infra) tem uma chave da Pixabay (8 dígitos, hífen, 25 caracteres hexadecimais)", () => {
    const arquivos = execFileSync("git", ["ls-files", "src", "scripts", "tests", "catalogo", "infra"], { encoding: "utf8", maxBuffer: 20_000_000 }).split("\n").filter((f) => /\.(ts|tsx|json|md|sh|yaml|yml)$/.test(f) && !f.endsWith("banco-pixabay.test.ts"));
    const achados = arquivos.filter((f) => {
      try {
        return statSync(f).size < 2_000_000 && /\b\d{8}-[0-9a-f]{25}\b/.test(readFileSync(f, "utf8"));
      } catch {
        return false;
      }
    });
    expect(achados).toEqual([]);
  }, 60_000);
});
