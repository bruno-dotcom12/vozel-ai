// Rodada 17, Frente C (Lente, fase 2b): a foto de IA do founder não pode ter cara de IA nem de banco de imagem. A banca cega do
// rosto (06/10) derrubou o "humano" pela pele lisa, o fundo desfocado perfeito e a luz de retrato. O Bruno pediu foto de
// celular, textura de pele, luz comum, sem retoque e fundo do dia a dia, com as fotos reais confirmadas como referência.
import { describe, expect, it } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { ESTILOS_ROSTO } from "@/lib/rosto/estilos";
import { referenciasElegiveis } from "@/lib/rosto";
import { ESTILO_VARIACAO, GUARDAS_ROSTO, NATURALIDADE_ROSTO, promptDoRosto } from "@/lib/rosto/prompt";

const MARCAS_DE_RETRATO = /studio|seamless|backdrop|bokeh|soft focus|softly blurred|blurred|cinematic|softbox|rim light|key light|glow/i;

describe("o prompt pede foto de celular, não retrato de banco de imagem", () => {
  it("a naturalidade fala de celular, luz comum de ambiente e pele com textura", () => {
    expect(NATURALIDADE_ROSTO).toMatch(/smartphone/i);
    expect(NATURALIDADE_ROSTO).toMatch(/available light/i);
    expect(NATURALIDADE_ROSTO).toMatch(/grain/i);
    expect(NATURALIDADE_ROSTO).toMatch(/flyaway/i);
    expect(NATURALIDADE_ROSTO).toMatch(/visible pores/i);
    expect(NATURALIDADE_ROSTO).toMatch(/no retouching/i);
  });

  it("nenhuma palavra de estúdio, fundo desfocado ou luz de cinema, nem na naturalidade nem nos estilos", () => {
    expect(NATURALIDADE_ROSTO).not.toMatch(MARCAS_DE_RETRATO);
    for (const e of ESTILOS_ROSTO) {
      for (const campo of ["enquadramento", "expressao", "cenario", "luz"] as const) expect(e[campo], `${e.id}.${campo}`).not.toMatch(MARCAS_DE_RETRATO);
    }
  });

  it("as guardas não pedem 'photorealistic': a palavra puxa o gerador para o acabamento de banco de imagem", () => {
    expect(GUARDAS_ROSTO).not.toMatch(/photorealistic/i);
    expect(GUARDAS_ROSTO).toMatch(/vertical 2:3/i);
  });

  it("o prompt de todo estilo e o da variação levam a naturalidade de celular", () => {
    for (const id of [...ESTILOS_ROSTO.map((e) => e.id), ESTILO_VARIACAO]) expect(promptDoRosto(id), id).toMatch(/smartphone/i);
  });

  it("o fundo é de dia a dia e legível: cada cenário descreve o lugar, não um pano de fundo", () => {
    for (const e of ESTILOS_ROSTO) expect(e.cenario.split(/\s+/).length, e.id).toBeGreaterThanOrEqual(4);
  });
});

const midia = (extra: Partial<MidiaGuardada>): MidiaGuardada => ({
  id: `00000000-0000-4000-8000-${String(Math.floor(Math.random() * 1e9)).padStart(12, "0")}`, origem: "upload", caminho: "x.jpg", url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
  analise: { pessoas: "desconhecido", qualidade: 3 } as never, marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: "2026-10-07T00:00:00Z", ...extra,
});

describe("referências da IA: as fotos reais confirmadas, inclusive as do perfil do Instagram", () => {
  it("a foto do Instagram só serve de referência depois que o founder confirma (Sou eu)", () => {
    const confirmada = midia({ origem: "instagram", marcacao: "founder" });
    const naoConfirmada = midia({ origem: "instagram", analise: { pessoas: "founder", qualidade: 5 } as never });
    const upload = midia({ marcacao: "founder" });
    const ids = referenciasElegiveis([naoConfirmada, confirmada, upload]).map((m) => m.id);
    expect(ids).toContain(confirmada.id);
    expect(ids).toContain(upload.id);
    expect(ids).not.toContain(naoConfirmada.id);
  });

  it("foto criada com IA e foto do site nunca servem de referência", () => {
    const ia = midia({ origem: "gerada_ia", marcacao: "founder" });
    const site = midia({ origem: "site", marcacao: "founder" });
    expect(referenciasElegiveis([ia, site])).toEqual([]);
  });

  it("'não usar' sai mesmo confirmada", () => {
    expect(referenciasElegiveis([midia({ origem: "instagram", marcacao: "nao_usar" })])).toEqual([]);
  });
});
