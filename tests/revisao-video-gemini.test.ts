import { describe, expect, it, vi } from "vitest";
import { lerRevisao, pedidoRevisao, revisarGravacaoGemini, SISTEMA_REVISAO } from "@/lib/video/revisao-gemini";

const resposta = {
  rosto_no_primeiro_segundo: true, gancho_falado: "Tá frio e você deixou pra depois?", gancho_bate: true, luz: "boa", audio: "ruido",
  vertical_9x16: true, regravar: ["Grave num lugar mais quieto — o ventilador atrapalha."], pronto: false,
};

describe("revisão do vídeo gravado (protótipo)", () => {
  it("lê a resposta, troca travessão por vírgula e tolera valor fora da lista", () => {
    expect(lerRevisao(JSON.stringify(resposta))).toEqual({ ...resposta, regravar: ["Grave num lugar mais quieto, o ventilador atrapalha."], pontos: [{ texto: "Grave num lugar mais quieto, o ventilador atrapalha.", segundo: null, trecho: null }] });
    // R12: cada item pode vir com o segundo e a fala daquele ponto.
    const comTempo = lerRevisao(JSON.stringify({ ...resposta, regravar: [{ o_que_fazer: "Comece pelo gancho.", segundo: 2.4, trecho: "oi pessoal" }, "Fale mais alto."] }))!;
    expect(comTempo.regravar).toEqual(["Comece pelo gancho.", "Fale mais alto."]);
    expect(comTempo.pontos).toEqual([{ texto: "Comece pelo gancho.", segundo: 2.4, trecho: "oi pessoal" }, { texto: "Fale mais alto.", segundo: null, trecho: null }]);
    expect(lerRevisao(JSON.stringify({ ...resposta, luz: "meia luz", audio: "?" }))).toMatchObject({ luz: "irregular", audio: "bom" });
    expect(lerRevisao("não é JSON")).toBeNull();
    expect(lerRevisao(JSON.stringify({ luz: "boa" }))).toBeNull();
  });

  it("o pedido leva o gancho e as falas; o sistema proíbe inventar e travessão", () => {
    const p = pedidoRevisao({ gancho: "G", cenas: [{ fala: "um" }, { fala: "dois" }] }, "Medidas: x");
    expect(p).toContain("Gancho: G");
    expect(p).toContain("2. dois");
    expect(p).toContain("Medidas: x");
    expect(SISTEMA_REVISAO).toMatch(/Não invente defeito/);
    expect(SISTEMA_REVISAO).not.toMatch(/—/);
  });

  it("sobe o vídeo, pede a revisão com 1 quadro por segundo e apaga o arquivo do Gemini no fim", async () => {
    const chamadas: { url: string; init?: RequestInit }[] = [];
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      chamadas.push({ url, init });
      if (url.endsWith("/upload/v1beta/files")) return new Response("{}", { headers: { "x-goog-upload-url": "https://up.teste/1" } });
      if (url === "https://up.teste/1") return new Response(JSON.stringify({ file: { name: "files/abc", uri: "https://g/files/abc", state: "ACTIVE" } }));
      if (url.includes(":generateContent")) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(resposta) }] } }], usageMetadata: { promptTokenCount: 10000, candidatesTokenCount: 200 } }));
      return new Response("{}");
    });
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const r = await revisarGravacaoGemini(Buffer.from("video"), "video/mp4", { gancho: "G" }, { chave: "g", modelo: "gemini-3.8-flash", fetch: f as unknown as typeof fetch });
    expect(r.revisao?.gancho_bate).toBe(true);
    expect(r.dolares).toBeCloseTo((10000 * 0.75 + 200 * 3.75) / 1e6, 6);
    const gerar = JSON.parse(String(chamadas.find((c) => c.url.includes(":generateContent"))!.init!.body));
    expect(gerar.contents[0].parts[0]).toMatchObject({ fileData: { fileUri: "https://g/files/abc" }, videoMetadata: { fps: 1 } });
    expect(chamadas.at(-1)).toMatchObject({ url: "https://generativelanguage.googleapis.com/v1beta/files/abc", init: { method: "DELETE" } });
    expect(chamadas.every((c) => !c.url.includes("key="))).toBe(true);
  });
});
