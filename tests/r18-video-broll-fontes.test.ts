// Rodada 18 (Lente), Frente D: do plano às fontes. Cada B-roll do plano vira um link do R2 que o VPS lê: foto da biblioteca do founder (copiada para o R2), ou imagem de IA de cena
// (objeto, lugar, mãos; nunca pessoa) gerada na hora, até o máximo do pedido. Fonte que falha sai do plano; o vídeo sai com os B-rolls que deram certo.
import { describe, expect, it, vi } from "vitest";
import { fontesDoBroll, type DependenciasDeFontes } from "@/lib/video/broll/fontes";
import type { Insercao } from "@/lib/video/broll/plano";

const ins = (i: number, fonte: Insercao["fonte"], extra: Partial<Insercao> = {}): Insercao => ({
  ini_ms: 5000 + i * 8000, fim_ms: 7500 + i * 8000, palavra_indice: 10 + i, palavra: `p${i}`, categoria: "objeto_ou_lugar", mostra: "x", fonte, cobertura: "tela_cheia", movimento: "zoom-lento", ...extra,
});
const bib = (id: string) => ({ tipo: "biblioteca" as const, midia_id: id });
const ia = (pedido: string) => ({ tipo: "ia" as const, pedido });

function deps(extra: Partial<DependenciasDeFontes> = {}) {
  const enviados: { chave: string; bytes: number }[] = [];
  const d: DependenciasDeFontes = {
    lerFoto: async (id) => (id === "sumiu" ? null : { bytes: Buffer.from("foto-" + id), foco: { x: 0.3, y: 0.4 } }),
    gerarCena: async (pedido) => Buffer.from("cena:" + pedido),
    enviar: async (chave, bytes) => { enviados.push({ chave, bytes: bytes.length }); },
    link: (chave) => `https://conta.r2.cloudflarestorage.com/${chave}?sig=1`,
    pasta: "videos/w/v/broll",
    ...extra,
  };
  return { d, enviados };
}

describe("fontesDoBroll", () => {
  it("foto da biblioteca vira link do R2, com o foco da análise; a cena de IA, outro link", async () => {
    const { d, enviados } = deps();
    const r = await fontesDoBroll([ins(0, bib("m1")), ins(1, ia("a coffee mug on a wooden table"))], d, { maxIA: 3 });
    expect(r.broll.insercoes).toHaveLength(2);
    expect(r.broll.insercoes[0].fonte).toEqual({ tipo: "imagem", url: "https://conta.r2.cloudflarestorage.com/videos/w/v/broll/b0.jpg?sig=1", foco: { x: 0.3, y: 0.4 } });
    expect((r.broll.insercoes[1].fonte as { url: string }).url).toContain("/b1.jpg");
    expect(enviados.map((e) => e.chave)).toEqual(["videos/w/v/broll/b0.jpg", "videos/w/v/broll/b1.jpg"]);
    expect(r.ia_geradas).toBe(1);
  });

  it("os tempos, a cobertura e o movimento do plano seguem para a tarefa", async () => {
    const { d } = deps();
    const r = await fontesDoBroll([ins(0, bib("m1"), { cobertura: "meia_tela", movimento: "zoom-saindo" })], d, { maxIA: 3 });
    expect(r.broll.insercoes[0]).toMatchObject({ ini_ms: 5000, fim_ms: 7500, cobertura: "meia_tela", movimento: "zoom-saindo" });
  });

  it("a cena de IA leva a guarda (só objeto, lugar ou mãos, sem rosto) e nunca sai com pedido que fala de pessoa", async () => {
    const gerarCena = vi.fn(async (p: string) => Buffer.from(p));
    const { d } = deps({ gerarCena });
    const r = await fontesDoBroll([ins(0, ia("a coffee mug")), ins(1, ia("the founder smiling"))], d, { maxIA: 3 });
    expect(gerarCena).toHaveBeenCalledTimes(1);
    expect(gerarCena.mock.calls[0][0]).toMatch(/no faces/i);
    expect(r.broll.insercoes).toHaveLength(1);
    expect(r.descartadas).toEqual([{ palavra_indice: 11, motivo: "pedido_com_pessoa" }]);
  });

  it("no máximo as imagens de IA do pedido: as demais saem", async () => {
    const { d } = deps();
    const r = await fontesDoBroll([0, 1, 2, 3].map((i) => ins(i, ia(`object ${i}`))), d, { maxIA: 2 });
    expect(r.ia_geradas).toBe(2);
    expect(r.broll.insercoes).toHaveLength(2);
    expect(r.descartadas.map((x) => x.motivo)).toEqual(["acima_do_maximo_de_ia", "acima_do_maximo_de_ia"]);
  });

  it("foto que sumiu da biblioteca, cena que o gerador recusou ou envio que falhou: a fonte sai e as outras seguem", async () => {
    const { d } = deps({
      gerarCena: async (p) => { if (p.includes("recusada")) throw new Error("moderação"); return Buffer.from(p); },
      enviar: async (chave) => { if (chave.endsWith("b3.jpg")) throw new Error("R2"); },
    });
    const r = await fontesDoBroll([ins(0, bib("sumiu")), ins(1, ia("recusada thing")), ins(2, bib("m2")), ins(3, bib("m3"))], d, { maxIA: 3 });
    expect(r.broll.insercoes).toHaveLength(1);
    expect(r.broll.insercoes[0].ini_ms).toBe(5000 + 2 * 8000);
    expect(r.descartadas.map((x) => x.motivo)).toEqual(["foto_indisponivel", "cena_falhou", "envio_falhou"]);
  });

  it("sem nenhuma fonte, o plano sai vazio (o render fica como o de hoje)", async () => {
    const { d } = deps();
    const r = await fontesDoBroll([ins(0, bib("sumiu"))], d, { maxIA: 3 });
    expect(r.broll.insercoes).toEqual([]);
  });
});
