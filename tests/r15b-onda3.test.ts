// Rodada 15B, onda 3: as pendências que o Ocre e a Vitral deixaram para o motor (cena por lâmina, tipografia no máximo
// 1 em 3, caso real da marca, objetivo padrão no prompt, regionalismo e objetivo na avaliação).
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote } from "@/lib/motor/paralelo";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { REGRAS_DA_CENA } from "@/lib/imagem/cena";
import { postRecenteDoSalvo } from "@/lib/aprendizado";
import type { CandidatoOrigem } from "@/lib/radar/origem";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const ctx = montarContexto(cora, pref, {});

const soTexto = (id: string) => ({ viral: viral(id, { layout: "so-tipografia" }), emprestado: false, dna: { laminas: [{ composicao: "so-texto" }, { composicao: "lista" }] } }) as unknown as CandidatoOrigem;
const comFoto = (id: string) => ({ viral: viral(id, { layout: "foto-cheia" }), emprestado: false }) as CandidatoOrigem;

// Rodada 15C (decisão do Bruno, 05/10): o "1 em 3" de tipografia saiu; imagem sempre na capa e com alta chance em toda
// lâmina. O viral só de texto continua servindo de forma.
describe("imagem sempre: o viral só de texto não sai mais da vaga", () => {
  it("quatro virais só de texto seguidos ficam nas vagas", () => {
    const origens = [soTexto("t1"), soTexto("t2"), soTexto("t3"), soTexto("t4")];
    const pauta = pautaDoLote(ctx, 4, null, { estilos_recentes: ["tipografia"] }, null, { origens, memoria: [[], [], [], []], focos: [] });
    expect(pauta.map((p) => p.origem?.viral.id ?? null)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(comFoto("f1").viral.id).toBe("f1");
  });

  it("o escritor recebe 'imagem sempre na capa' e o passo a passo com uma cena por passo", () => {
    expect(SISTEMA_MOTOR).toMatch(/Imagem sempre na capa e, de preferência, em toda lâmina/);
    expect(SISTEMA_MOTOR).toMatch(/Passo a passo .*um passo por lâmina, cada um com a cena do passo sendo feito/);
    expect(SISTEMA_MOTOR).not.toMatch(/tipografia no máximo 1 em cada 3/);
  });

  it("o estilo do post salvo volta no histórico", () => {
    expect(postRecenteDoSalvo({ gancho: "x", estilo_visual: "tipografia" })?.estilo_visual).toBe("tipografia");
    expect(postRecenteDoSalvo({ gancho: "x", estilo_visual: "ilustracao" })?.estilo_visual).toBeUndefined();
  });
});

describe("cena por lâmina no prompt do escritor", () => {
  it("o escritor recebe as regras da cena da Vitral e devolve cena em cada lâmina", () => {
    expect(SISTEMA_MOTOR).toContain(REGRAS_DA_CENA);
    // Rodada 16: o formato ganhou "papel" (a lâmina da causa); a cena continua em cada lâmina.
    expect(SISTEMA_MOTOR).toContain('"slides_ou_arte": [{"titulo": "", "texto": "", "visual": null, "cena": "", "papel": ""}]');
    expect(SISTEMA_MOTOR).toMatch(/"papel": "causa" só na lâmina que explica por que aconteceu/);
    expect(SISTEMA_MOTOR).toMatch(/Candid phone photo: <quem>, <fazendo>, <onde>\. Light: <luz>\. Camera: <ângulo>\./);
  });
});

describe("objetivo padrão do Bruno no prompt", () => {
  it("sem objetivos, o padrão é visualização, salvar e compartilhar, autoridade (nunca gerar_clientes)", () => {
    expect(SISTEMA_MOTOR).not.toMatch(/Se objetivos vier vazio, use gerar_clientes/);
    expect(SISTEMA_MOTOR).toMatch(/Se objetivos vier vazio, siga o padrão de objetivo_da_pessoa \(visualização, depois salvar e compartilhar, depois autoridade\)/);
  });
});

describe("caso e número real da marca (casoRealDaMarca do Ocre)", () => {
  it("o caso com número das respostas libera história e número nos arquétipos possíveis", () => {
    const comCaso = montarContexto(cora, preferenciasSchema.parse({ ...pref, conhecimento_founder: { caso_com_numero: "Uma cliente de Canoas recuperou R$ 11 mil em três meses cobrando no dia seguinte ao vencimento." } }), {});
    const semNada = { ...ctx, conhecimento_founder: null, empresa: ctx.empresa ? { ...ctx.empresa, site_extraido: ctx.empresa.site_extraido ? { ...ctx.empresa.site_extraido, provas: [] } : ctx.empresa.site_extraido } : ctx.empresa };
    expect(pautaDoLote(comCaso, 1)[0].arquetipos_possiveis).toEqual(expect.arrayContaining(["historia", "numero"]));
    expect(new Set(pautaDoLote(semNada, 1)[0].arquetipos_possiveis)).toEqual(new Set(["cena_do_grupo", "erro_comum", "confronto"]));
  });
});
