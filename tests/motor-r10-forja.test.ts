// Rodada 10: as ligações da Forja (C1) no motor do Ocre: ficha da marca no CONTEXTO, nicho sem empréstimo, guarda de
// concorrente no portão (posts e roteiros), objeção sem nome de concorrente e imprensa como contexto.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { nichoDaPauta, nichoDasReferencias } from "@/lib/engine/nicho";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { portao } from "@/lib/qualidade/portao";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { PostGerado, Rede } from "@/lib/types";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const entendimento = (extra: object) => ({ negocio: "Celulares", segmento: "", publico: "Quem compra celular", nicho: "outro", evidencias: [], duvidas: [], fonte: "ia", ...extra });
const comContexto = (ent: object, extra: object = {}) => preferenciasSchema.parse({
  perfil_alvo: "empresa", objetivos: ["gerar_clientes"], publico_alvo: "Quem compra celular",
  contexto_empresa: { versao: 1, empresa: "Apple", revisao: 1, entendimento: entendimento(ent), materiais: [] },
  ...extra,
});

describe("nicho sem empréstimo", () => {
  it('nicho "outro" usa o vizinho; sem vizinho, nenhuma referência de outro nicho', () => {
    expect(nichoDasReferencias(cora, comContexto({}))).toBeNull();
    expect(nichoDasReferencias(cora, comContexto({ nicho_vizinho: "ti-servicos" }))).toBe("ti-servicos");
    expect(nichoDasReferencias(cora, comContexto({ nicho: "pets" }))).toBe("pets");
    expect(nichoDasReferencias(cora, null)).toBe("fintech");
  });

  it('o nicho da pauta: confirmado "outro" vira nicho_vizinho ?? "outro", nunca a pesquisa nem o palpite', () => {
    const comPesquisa = (ent: object) => comContexto(ent, { pesquisa_mercado: { mercado: "", concorrentes: [], em_alta: [], virais_ao_vivo: [], nicho: "ecommerce-dtc" } });
    expect(nichoDaPauta(cora, comPesquisa({}))).toBe("outro");
    expect(nichoDaPauta(cora, comPesquisa({ nicho_vizinho: "ti-servicos" }))).toBe("ti-servicos");
    expect(nichoDaPauta(cora, comPesquisa({ nicho: "pets" }))).toBe("pets");
    expect(nichoDaPauta(cora, null)).toBe("fintech");
  });
});

describe("ficha da marca, objeção e imprensa no CONTEXTO", () => {
  it("ficha_marca vai ao CONTEXTO e o prompt manda respeitar", () => {
    const pref = comContexto({ ficha: { posicionamento: "premium", porte: "grande", tom: "sóbrio", idioma: "pt-BR", nunca_faria: ["promoção relâmpago"], cita_concorrente: false, concorrentes: ["Samsung"] } });
    const ctx = montarContexto(cora, pref, {});
    expect(ctx.ficha_marca).toEqual({ posicionamento: "premium", porte: "grande", tom: "sóbrio", idioma: "pt-BR", nunca_faria: ["promoção relâmpago"], nunca_citar: ["Samsung"] });
    expect(SISTEMA_MOTOR).toMatch(/ficha_marca[^\n]*porte[^\n]*tom[^\n]*idioma[^\n]*nunca_faria[^\n]*nunca_citar/);
  });

  it("a objeção do onboarding vira tema sem o nome do concorrente", () => {
    const pref = comContexto({ ficha: { concorrentes: ["Samsung"] } }, { conhecimento_founder: { objecao_cliente: "Se é melhor que os concorrentes como Samsung" } });
    const ctx = montarContexto(cora, pref, {});
    expect(JSON.stringify(ctx.conhecimento_founder)).not.toMatch(/Samsung/);
  });

  it("a imprensa entra como contexto do mercado, nunca como tema", () => {
    const pref = comContexto({}, { pesquisa_mercado: { mercado: "celulares", concorrentes: [], em_alta: [], virais_ao_vivo: [], imprensa: [{ tema: "Vendas de celular caem", gancho: "", por_que: "", quem: "Portal X" }] } });
    const ctx = montarContexto(cora, pref, {});
    expect(ctx.imprensa_do_setor).toEqual([{ tema: "Vendas de celular caem", quem: "Portal X" }]);
    expect(SISTEMA_MOTOR).toMatch(/imprensa_do_setor[^\n]*nunca[^\n]*tema/);
  });
});

const post = (gancho: string): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho,
  slides: [{ titulo: gancho, texto: "" }, { titulo: "1. Bateria", texto: "Dura o dia." }, { titulo: "2. Câmera", texto: "Foto à noite." }, { titulo: "3. Tela", texto: "Brilho no sol." }],
  legendas: { instagram: `${gancho}.\n\nConta aqui qual pesa mais.` } as Record<Rede, string>,
  hashtags: [], padrao_inspirador: "", por_que: "",
});

describe("guarda de concorrente no portão", () => {
  it("post que cita concorrente reprova; com pedido do founder, passa", () => {
    expect(portao(post("Melhor que o Samsung em três pontos"), { concorrentes: ["Samsung"] }).map((r) => r.codigo)).toContain("concorrente-citado");
    expect(portao(post("Melhor que o Samsung em três pontos"), { concorrentes: ["Samsung"], citaConcorrente: true }).map((r) => r.codigo)).not.toContain("concorrente-citado");
  });

  it("roteiro que cita concorrente também reprova", () => {
    const r = { id: "v1", titulo: "T", rede: "instagram", duracao_seg: 30, gancho: "Troquei o Samsung por isso.", gancho_tela: "Troquei", cenas: [{ fala: "a" }, { fala: "b" }], chamada_final: "Salve.", legenda: "" } as RoteiroVideo;
    expect(portaoRoteiro(r, { concorrentes: ["Samsung"] }).map((x) => x.codigo)).toContain("concorrente-citado");
  });
});

describe("rótulo do nicho da análise", () => {
  it('empresa "outro" sem vizinho sai marcada sem nicho; com vizinho ou nicho da lista, o rótulo é ele', async () => {
    const { rotuloDoNicho } = await import("@/lib/engine/nicho");
    expect(rotuloDoNicho(cora, comContexto({}))).toMatchObject({ sem_nicho: true });
    expect(rotuloDoNicho(cora, comContexto({ nicho_vizinho: "ti-servicos" }))).toEqual({ nicho: "ti-servicos" });
    expect(rotuloDoNicho(cora, comContexto({ nicho: "pets" }))).toEqual({ nicho: "pets" });
  });
});
