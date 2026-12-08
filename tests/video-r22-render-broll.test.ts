// Rodada 22: o render do B-roll com layout "janela", cartões (número, citação, pergunta) e vídeo de banco, e a origem de cada fonte registrada.
import { describe, expect, it } from "vitest";
import { fontesDoBroll, type DependenciasDeFontes } from "@/lib/video/broll/fontes";
import type { Insercao } from "@/lib/video/broll/plano";
import { cadeiaDoBroll, composicaoDoBroll, lerTarefa, type InsercaoBroll, type TarefaMidia } from "@/lib/video/tarefa-midia";

const MARCA = { cor: "#7C3AED", fonte: "Montserrat" };
const ins = (ini_ms: number, fim_ms: number, extra: Partial<InsercaoBroll> = {}): InsercaoBroll => ({ ini_ms, fim_ms, cobertura: "tela_cheia", movimento: "zoom-lento", fonte: { tipo: "imagem", url: "https://conta.r2.cloudflarestorage.com/b0.jpg" }, ...extra });
const tarefa = (broll: unknown): unknown => ({
  id: "t1", tipo: "render", video_id: "v1", ticket: "tk", entrada: "https://conta.r2.cloudflarestorage.com/o.mp4", retorno: "https://vozel.ai/api/render/pronto",
  render: { trechos: [{ ini_ms: 0, fim_ms: 30_000 }], ass: "x", saida_mp4: "https://conta.r2.cloudflarestorage.com/f.mp4", capa: null, broll },
});

describe("lerTarefa: janela", () => {
  it("aceita a cobertura janela", () => {
    const t = lerTarefa(tarefa({ insercoes: [ins(5000, 7500, { cobertura: "janela" })] })) as TarefaMidia;
    expect(t.render?.broll?.insercoes[0].cobertura).toBe("janela");
  });
});

describe("composicaoDoBroll: janela", () => {
  it("a janela ganha a classe dela e a fatia guarda o layout", () => {
    const r = composicaoDoBroll([ins(5000, 8000, { cobertura: "janela" })], ["b0.jpg"]);
    expect(r.html).toMatch(/class="bl janela clip"/);
    expect(r.fatias.map((f) => f.cobertura)).toEqual(["janela"]);
  });
});

describe("cadeiaDoBroll: janela", () => {
  it("a janela recorta só a moldura do quadro do HyperFrames e a põe no mesmo lugar (a pessoa fica à volta); tela cheia e meia tela como antes", () => {
    const c = cadeiaDoBroll([
      { ini_ms: 1000, fim_ms: 3000, src_ini_ms: 0, cobertura: "janela" },
      { ini_ms: 5000, fim_ms: 7000, src_ini_ms: 2000, cobertura: "meia_tela" },
      { ini_ms: 9000, fim_ms: 11000, src_ini_ms: 4000, cobertura: "tela_cheia" },
    ]);
    expect(c).toMatch(/crop=864:1000:108:300/);
    expect(c).toMatch(/overlay=108:300:enable='between\(t,1\.000,3\.000\)'/);
    expect(c).toMatch(/crop=1080:960:0:0/);
    expect(c).toMatch(/overlay=0:0:enable='between\(t,9\.000,11\.000\)'/);
  });
});

describe("fontesDoBroll: vídeo de banco, vídeo do founder, cartão e registro de origem", () => {
  const i = (n: number, fonte: Insercao["fonte"], extra: Partial<Insercao> = {}): Insercao => ({ ini_ms: 5000 + n * 8000, fim_ms: 8000 + n * 8000, palavra_indice: 10 + n, palavra: `p${n}`, categoria: "objeto_ou_lugar", mostra: "x", fonte, cobertura: "tela_cheia", movimento: "nenhum", ...extra });
  const enviados: { chave: string; tipo: string }[] = [];
  const d: DependenciasDeFontes = {
    lerFoto: async () => null,
    lerMidia: async (id) => id.startsWith("banco:") ? { bytes: Buffer.from("mp4"), tipo: "video", origem: { fonte: "banco", detalhe: "pexels 1234 (autor X, Pexels License)" } } : id === "f-video" ? { bytes: Buffer.from("mp4"), tipo: "video", origem: { fonte: "founder", detalhe: "vídeo do founder" } } : { bytes: Buffer.from("jpg"), tipo: "imagem", foco: { x: 0.4, y: 0.4 }, origem: { fonte: "founder", detalhe: "foto do founder" } },
    gerarCena: async (p) => Buffer.from("cena:" + p),
    enviar: async (chave, _b, tipo) => { enviados.push({ chave, tipo }); },
    link: (c) => `https://conta.r2.cloudflarestorage.com/${c}?sig=1`,
    pasta: "videos/w/v/broll",
  };
  it("vídeo vira link .mp4 com fonte tipo video; foto continua .jpg", async () => {
    const r = await fontesDoBroll([
      i(0, { tipo: "biblioteca", midia_id: "f-video" }),
      i(1, { tipo: "biblioteca", midia_id: "banco:loja-1" }),
      i(2, { tipo: "biblioteca", midia_id: "f-foto" }),
      i(4, { tipo: "ia", pedido: "a coffee mug on a table" }),
    ], d, { maxIA: 3, marca: MARCA });
    expect(r.broll.insercoes.map((x) => x.fonte.tipo)).toEqual(["video", "video", "imagem", "imagem"]);
    expect(enviados.filter((e) => e.tipo === "video/mp4")).toHaveLength(2);
    expect(r.broll.marca).toEqual(MARCA);
  });
  it("registra a origem de cada fonte: founder, banco (com a licença), cena gerada e cartão", async () => {
    const r = await fontesDoBroll([i(0, { tipo: "biblioteca", midia_id: "banco:loja-1" }), i(1, { tipo: "biblioteca", midia_id: "f-foto" }), i(2, { tipo: "ia", pedido: "an empty shop shelf" })] , d, { maxIA: 2, marca: MARCA });
    expect(r.origens.map((o) => o.fonte)).toEqual(["banco", "founder", "ia"]);
    expect(r.origens[0].detalhe).toMatch(/Pexels License/);
  });
  it("pedido de cena com rosto continua descartado", async () => {
    const r = await fontesDoBroll([i(0, { tipo: "ia", pedido: "a smiling woman looking at the camera" })], d, { maxIA: 2, marca: MARCA });
    expect(r.descartadas[0].motivo).toBe("pedido_com_pessoa");
  });
});
