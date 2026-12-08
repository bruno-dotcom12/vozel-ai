import { describe, expect, it } from "vitest";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { legendaAss } from "@/lib/video/legenda";
import { montarKitMarcaVideo } from "@/lib/video/kit-marca";
import { kitMarcaLigado, opcoesDoKit } from "@/lib/video/kit-marca-integracao";
import { carregarManifesto, decidirTrilha, tiqueLigado } from "@/lib/video/musica";
import { motorDeOcr, parseTsv } from "@/lib/video/broll/ocr-local";
import type { Transcricao } from "@/lib/video/contrato";
import path from "node:path";

const palavras = "Eu perdi trinta mil reais no primeiro ano porque ninguém me explicou como funciona o caixa da empresa e hoje eu ensino isso para quem está começando agora mesmo sem enrolação nenhuma".split(" ")
  .map((texto, i) => ({ texto, ini_ms: 1000 + i * 420, fim_ms: 1000 + i * 420 + 380 }));
const t = { texto: palavras.map((p) => p.texto).join(" "), palavras, idioma: "pt" } as unknown as Transcricao;
const base = { duracao_s: 20, marca: { cor: "#FFD400", fonte: "Inter" }, nicho: "pets" as string | null, roteiro: null };

describe("fechamento R22: kit de marca atrás de chave (desligada por padrão)", () => {
  it("só VIDEO_KIT_MARCA=1 liga", () => {
    expect(kitMarcaLigado({})).toBe(false);
    expect(kitMarcaLigado({ VIDEO_KIT_MARCA: "0" })).toBe(false);
    expect(kitMarcaLigado({ VIDEO_KIT_MARCA: "true" })).toBe(false);
    expect(kitMarcaLigado({ VIDEO_KIT_MARCA: "1" })).toBe(true);
  });
  it("chave desligada: a saída do plano é IDÊNTICA à aprovada (kit ausente = kit null)", () => {
    const a = edicaoAutomatica(t, base);
    expect(edicaoAutomatica(t, { ...base, kit: null })).toEqual(a);
    expect(edicaoAutomatica(t, { ...base, kit: undefined })).toEqual(a);
    expect(a.legenda.receita).toBeUndefined();
  });
  it("chave ligada: o kit substitui a marca padrão e o preset do nicho e traz a receita recomendada", () => {
    const kit = montarKitMarcaVideo({ fala: { palavras: t.palavras, idioma: "pt" } });
    const o = opcoesDoKit(kit);
    const b = edicaoAutomatica(t, { ...base, kit });
    expect(b.legenda.cor_destaque).toBe(o.marca.cor.toUpperCase());
    expect(b.legenda.fonte).toBe(o.marca.fonte);
    expect(b.legenda.receita).toBe(kit.legenda.receita);
    expect(b.estilo_edicao?.id).toBe(o.preset);
  });
});

describe("fechamento R22: o render respeita a escolha do founder", () => {
  const manifesto = carregarManifesto(path.join(process.cwd(), "catalogo/sons/manifesto.json"));
  const op = { semente: "x", tom: "relato" as const };
  it("música: padrão ligada (recomendada pelo tom); desligada = sem trilha; faixa válida do founder vale; faixa inválida cai na recomendada com aviso", () => {
    expect(decidirTrilha(manifesto, undefined, op)).toMatchObject({ ativa: true, origem: "automatica" });
    expect(decidirTrilha(manifesto, { ativa: false, faixa: manifesto.faixas[0].id }, op)).toEqual({ ativa: false, faixa: null, origem: "desligada" });
    const boa = manifesto.faixas.find((f) => !f.ia_gerada && f.energia !== "alta")!;
    expect(decidirTrilha(manifesto, { ativa: true, faixa: boa.id }, op)).toMatchObject({ ativa: true, origem: "founder", faixa: { id: boa.id } });
    const r = decidirTrilha(manifesto, { faixa: "nao-existe" }, op);
    expect(r).toMatchObject({ ativa: true, origem: "automatica" });
    expect(r.aviso).toMatch(/não vale/);
  });
  it("tique: independente da música; só some se desligado separadamente", () => {
    expect(tiqueLigado({})).toBe(true);
    expect(tiqueLigado({ tique_teclado: false })).toBe(false);
    expect(decidirTrilha(manifesto, { ativa: false }, op).ativa).toBe(false);
    expect(tiqueLigado({})).toBe(true); // música desligada não desliga o tique
  });
  it("legenda: receita e tamanho_pct escolhidos mudam o .ass", () => {
    const e = edicaoAutomatica(t, base);
    const com = (receita: string, tamanho_pct: number) => legendaAss({ ...e, legenda: { ...e.legenda, receita: receita as never, tamanho_pct } }, t, {});
    const tam = (ass: string) => Number(/Style: Legenda,[^,]*,(\d+),/.exec(ass)?.[1]);
    expect(tam(com("base-branca-sombra", 150))).toBeGreaterThan(tam(com("base-branca-sombra", 100)));
    expect(com("base-branca-sombra", 100)).not.toBe(com("caixa-alta-extranegrita-amarelo", 100));
  });
});

describe("fechamento R22: OCR com fallback seguro (VPS Linux)", () => {
  it("sem o binário do macOS: usa tesseract se existir, senão null (quem chama pula o borrão e a detecção)", () => {
    expect([null, "tesseract"]).toContain(motorDeOcr("/nao/existe/ocr"));
  });
  it("lê o TSV do tesseract em caixas normalizadas", () => {
    const tsv = ["level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
      "1\t1\t0\t0\t0\t0\t0\t0\t1000\t2000\t-1\t",
      "5\t1\t1\t1\t1\t1\t100\t1800\t200\t40\t91.5\t@perfil"].join("\n");
    const c = parseTsv(tsv);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ t: "@perfil", x: 0.1, y: 0.9, w: 0.2, h: 0.02 });
    expect(parseTsv("level\tx")).toEqual([]);
  });
});
