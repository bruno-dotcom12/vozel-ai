import { describe, expect, it, vi } from "vitest";
import { analisarComGemini, custoEmDolares, enviarVideoGemini } from "@/lib/video/reels/bracos";
import { f1Cortes, geminiGanhaComFolga, pontuarReel, resumirBraco, ritmoDosCortes, semelhanca, type GabaritoReel } from "@/lib/video/reels/medicao";
import { analiseReelSchema, oQueVeioClaude } from "@/lib/video/reels/pedido";
import { amostrar, planoDeQuadros, transcricaoComTempos } from "@/lib/video/reels/quadros";
import { escolherReels } from "@/lib/video/reels/selecao";

describe("escolha dos Reels", () => {
  it("N por nicho, teto por perfil, português primeiro, sobra vai para o outro nicho", () => {
    const c = (id: string, nicho: string, usuario: string, multiplo: number, idioma = "pt") => ({ id, nicho, usuario, multiplo, idioma });
    const r = escolherReels(
      [c("1", "a", "x", 50, "en"), c("2", "a", "x", 10), c("3", "a", "x", 9), c("4", "a", "y", 8), c("5", "b", "z", 5), c("6", "a", "w", 1)],
      { nichos: ["a", "b"], porNicho: 3, maxPorPerfil: 2 },
    );
    expect(r.map((x) => x.id)).toEqual(["2", "3", "4", "5", "6"]);
  });
});

describe("quadros para o Claude", () => {
  it("gancho a cada 0,5 s, depois dos cortes e a cada 3 s, sem repetir, com teto", () => {
    const p = planoDeQuadros(10_000, [5000]);
    expect(p.slice(0, 7)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000]);
    expect(p).toContain(5200);
    expect(p).toContain(9750);
    expect(planoDeQuadros(300_000, Array.from({ length: 100 }, (_, i) => 3000 + i * 2000)).length).toBeLessThanOrEqual(28);
    expect(amostrar([1, 2, 3, 4, 5], 3)).toEqual([1, 3, 5]);
  });
  it("transcrição em linhas de ~3 s com tempo", () => {
    const ps = [{ texto: "Olha", ini_ms: 0, fim_ms: 400 }, { texto: "isso.", ini_ms: 500, fim_ms: 900 }, { texto: "Depois", ini_ms: 3200, fim_ms: 3600 }];
    expect(transcricaoComTempos(ps)).toBe("[0.0-0.9] Olha isso.\n[3.2-3.6] Depois");
    expect(oQueVeioClaude([0, 500], true, 10_000)).toContain("imagem 2 = 0.0 s; imagem 3 = 0.5 s");
  });
});

describe("resposta", () => {
  it("tolera campo fora do lugar sem derrubar o Reel", () => {
    const r = analiseReelSchema.parse({ duracao_s: "31.4", gancho: { fala: " ", texto_tela: "POV" }, cortes: { total: 3, tempos_s: "x" }, legenda: { estilo: "karaoke" } });
    expect(r.duracao_s).toBe(31.4);
    expect(r.gancho.fala).toBeNull();
    expect(r.cortes.tempos_s).toEqual([]);
    expect(r.legenda.estilo).toBe("outro");
    expect(r.virada.t_s).toBeNull();
  });
});

describe("medição", () => {
  const g: GabaritoReel = { id: "1", duracao_s: 30, cortes_s: [2, 5, 9], fala_3s: "Você está perdendo dinheiro", texto_tela_3s: null, estilo_legenda: "destaque", virada_s: 12 };
  const r = analiseReelSchema.parse({
    duracao_s: 30.4,
    gancho: { fala: "você está perdendo dinheiro!", texto_tela: null },
    cortes: { total: 3, tempos_s: [2.3, 5.2, 20], ritmo: "lento" },
    legenda: { estilo: "destaque" },
    virada: { t_s: 13.5 },
  });
  it("semelhança por palavra ignora acento, caixa e pontuação", () => {
    expect(semelhanca("Você está", "voce esta!")).toBe(1);
    expect(semelhanca(null, "")).toBe(1);
    expect(semelhanca("a", null)).toBe(0);
  });
  it("F1 dos cortes com folga de 0,5 s", () => {
    expect(f1Cortes([2.3, 5.2, 20], [2, 5, 9]).f1).toBeCloseTo(2 / 3);
    expect(f1Cortes([], []).f1).toBe(1);
  });
  it("ritmo pelo tamanho médio do plano", () => {
    expect(ritmoDosCortes(30, 3)).toBe("lento");
    expect(ritmoDosCortes(30, 10)).toBe("medio");
    expect(ritmoDosCortes(30, 20)).toBe("rapido");
  });
  it("nota do Reel e resumo do braço (falha conta como erro)", () => {
    const n = pontuarReel(r, g);
    expect(n.fala?.acerto).toBe(true);
    expect(n.texto_tela?.acerto).toBe(true);
    expect(n.cortes.acerto).toBe(false);
    expect(n.ritmo.acerto).toBe(true);
    expect(n.duracao.acerto).toBe(true);
    expect(n.virada?.acerto).toBe(true);
    expect(n.nota).toBeCloseTo(6 / 7);
    const res = resumirBraco("claude", [{ id: "1", resposta: r, dolares: 0.02, ms: 7000 }, { id: "2", resposta: null, dolares: 0, ms: 1000 }], [g, { ...g, id: "2" }]);
    expect(res.falhas).toBe(1);
    expect(res.acerto.fala).toBe(50);
    expect(res.custo_por_reel_usd).toBe(0.01);
  });
  it("regra de decisão: folga na nota e no gancho falado ou nos cortes, custo até 5x", () => {
    const base = resumirBraco("x", [], []);
    const cla = { ...base, nota_media: 50, acerto: { ...base.acerto, fala: 20, cortes: 40 }, custo_por_reel_usd: 0.02 };
    expect(geminiGanhaComFolga({ ...cla, nota_media: 70, acerto: { ...cla.acerto, fala: 80 }, custo_por_reel_usd: 0.03 }, cla).ganha).toBe(true);
    expect(geminiGanhaComFolga({ ...cla, nota_media: 60, acerto: { ...cla.acerto, fala: 80 } }, cla).ganha).toBe(false);
    expect(geminiGanhaComFolga({ ...cla, nota_media: 70, acerto: { ...cla.acerto, fala: 80 }, custo_por_reel_usd: 0.2 }, cla).ganha).toBe(false);
  });
});

describe("braço Gemini (sem rede)", () => {
  it("envia pela File API com a chave no cabeçalho, espera ACTIVE e soma o custo por modalidade", async () => {
    const chamadas: { url: string; init?: RequestInit }[] = [];
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      chamadas.push({ url: u, init });
      if (u.endsWith("/upload/v1beta/files")) return new Response("{}", { headers: { "x-goog-upload-url": "https://up/1" } });
      if (u === "https://up/1") return Response.json({ file: { name: "files/abc", uri: "https://g/files/abc", state: "ACTIVE" } });
      return Response.json({
        candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"duracao_s": 10, "gancho": {"fala": "oi"}}' }] } }],
        usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 500, thoughtsTokenCount: 500, promptTokensDetails: [{ modality: "VIDEO", tokenCount: 3000 }, { modality: "AUDIO", tokenCount: 320 }] },
      });
    }) as unknown as typeof fetch;
    const op = { chave: "k", modelo: "gemini-3.8-flash", fetch: f, fps: 2 };
    const arq = await enviarVideoGemini(Buffer.from("x"), "video/mp4", "r", op);
    const r = await analisarComGemini(arq, "video/mp4", "pedido", op);
    expect(r.resposta.gancho.fala).toBe("oi");
    expect(r.tokens).toEqual({ entrada: 4000, saida: 1000, entrada_video: 3000, entrada_audio: 320 });
    expect(r.dolares).toBeCloseTo((4000 * 0.75 + 1000 * 3.75) / 1e6);
    for (const c of chamadas) expect(c.url).not.toContain("key=");
    const corpo = JSON.parse(String(chamadas[2].init?.body));
    expect(corpo.contents[0].parts[0]).toEqual({ fileData: { mimeType: "video/mp4", fileUri: "https://g/files/abc" }, videoMetadata: { fps: 2 } });
  });
  it("modelo sem preço não roda às cegas", () => {
    expect(() => custoEmDolares("gemini-9-ultra", { entrada: 1, saida: 1 })).toThrow(/Sem preço/);
  });
});
