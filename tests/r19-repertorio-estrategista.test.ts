// Rodada 19 (Forja, Onda 2): o estrategista recebe o repertório de regras, escolhe por vaga e o código confere. Sem
// `repertorio` na entrada, o pedido, o sistema e a leitura são os de antes (gabarito em r19-alternancia-igual.test.ts).
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros } from "@/lib/motor/paralelo";
import { candidatosDoEstrategista, lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, pedirEstrategia, roteirosComEstrategia, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { materialDasFontes, SISTEMA_ALTERNANCIA } from "@/lib/motor/alternancia";
import { repertorioDoLote, SISTEMA_REPERTORIO } from "@/lib/regras-motor/repertorio";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import type { LLM } from "@/lib/llm";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const ctx = montarContexto(cora, pref, {});

let n = 0;
function ligada(principio: string, etapas: Etapa[], formatos: string[] = [], alcance: { sempre?: boolean } = {}): RegraMotor {
  const quando = new Date(Date.UTC(2026, 9, 1, 10, 0, ++n)).toISOString();
  const a = { etapas, formatos, ...alcance };
  return novaRegra({ estado: "ligada", principio, alcance: a, proposta: propostaExemplo({ principio, alcance: a }), decidida_em: quando, ligada_em: quando });
}
const P = (k: number) => `Princípio ${k}: o que fazer nesta vaga, dito em uma frase para o estrategista.`;
const r1 = ligada(P(1), ["escritor"]);
const r2 = ligada(P(2), ["estrategista", "escritor"], ["carrossel"]);
const r3 = ligada(P(3), ["legenda"]);
const fixa = ligada(P(4), ["estrategista", "escritor"], [], { sempre: true });
const regras = [r1, r2, r3, fixa];

const pauta0 = pautaDoLote(ctx, 4, null, {}, null);
const roteiros = pautaDosRoteiros(ctx, pauta0, 1);
const base = (): EntradaEstrategista => ({ ctx, pauta: pauta0, candidatos: [], servem: pauta0.map(() => []), concorrentes: [], regras });
const comRepertorio = (descansando: string[] = []): EntradaEstrategista => ({ ...base(), repertorio: { descansando } });

const gancho = (texto: string) => ({ texto, tipo: "cena", arquetipo: "confronto", entende: 8, sente_na_pele: 8, misterio: 8, alguem_liga: 8 });
const vaga = (v: string, extra: Record<string, unknown> = {}) => ({
  vaga: v, objetivo_do_post: "gerar_clientes", leitor: "Dono de empresa", o_que_o_leitor_sente: "vergonha de cobrar", assunto: `Assunto da vaga ${v}`, fatos_que_sustentam: [], memoria_usada: [],
  forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel", ganchos: [gancho(`Eu tinha vergonha de cobrar ${v}`)], gancho_escolhido: `Eu tinha vergonha de cobrar ${v}`, por_que_este: "cena", ...extra,
});
const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["cena concreta"], vagas });
const rotulos = () => repertorioDoLote(regras, ["carrossel", "estatico", "citacao", "dado_de_impacto", "bastidor", "imagem-unica"]);
const rotuloDe = (r: RegraMotor) => rotulos().find((i) => i.regra.id === r.id)?.rotulo ?? "R?";

describe("pedido do estrategista com o repertório", () => {
  it("traz o repertório (rótulo e princípio) e deixa só a regra 'sempre' na seção que vale para todas", () => {
    const pedido = pedidoDoEstrategista(comRepertorio());
    expect(pedido).toContain("# Repertório de regras");
    for (const r of [r1, r2, r3]) expect(pedido).toContain(`${rotuloDe(r)} (`);
    expect(pedido).toContain(P(1));
    // A fixa vai na seção de sempre; as do repertório não repetem ali.
    const secao = pedido.slice(pedido.indexOf("# Princípios aprovados"), pedido.indexOf("# Repertório de regras"));
    expect(pedido).toContain("# Princípios aprovados");
    expect(secao).toContain(P(4));
    expect(secao).not.toContain(P(2));
  });

  it("marca a regra que a marca usou nos últimos posts", () => {
    expect(pedidoDoEstrategista(comRepertorio([r2.id]))).toMatch(/R\d \([^)]*a marca usou nos últimos posts\): Princípio 2/);
    expect(pedidoDoEstrategista(comRepertorio())).not.toContain("a marca usou nos últimos posts");
  });

  it("sem a entrada do repertório, o pedido segue com todas as regras da etapa na seção de sempre", () => {
    const pedido = pedidoDoEstrategista(base());
    expect(pedido).not.toContain("# Repertório de regras");
    expect(pedido).toContain(P(2));
    expect(pedido).toContain(P(4));
  });

  it("com o repertório e só regras 'sempre' (ou nenhuma), o pedido é o mesmo da entrada sem repertório", () => {
    const soFixa = { ...base(), regras: [fixa] };
    expect(pedidoDoEstrategista({ ...soFixa, repertorio: { descansando: [] } })).toBe(pedidoDoEstrategista(soFixa));
    const nenhuma = { ...base(), regras: undefined };
    expect(pedidoDoEstrategista({ ...nenhuma, repertorio: { descansando: [] } })).toBe(pedidoDoEstrategista(nenhuma));
  });

  it("o sistema ganha o complemento do repertório só quando há regra no repertório (e junto do da alternância, se houver)", async () => {
    const sistemas: string[] = [];
    const llm = { nome: "falso", gerar: async (s: string) => (sistemas.push(s), resposta([vaga("p1")])) } as unknown as LLM;
    await pedirEstrategia(llm, base());
    await pedirEstrategia(llm, comRepertorio());
    await pedirEstrategia(llm, { ...comRepertorio(), regras: [fixa] });
    await pedirEstrategia(llm, { ...comRepertorio(), alternancia: { material: materialDasFontes(ctx, null, []), posts: [] } });
    expect(sistemas[0]).toBe(SISTEMA_ESTRATEGISTA);
    expect(sistemas[1]).toBe(`${SISTEMA_ESTRATEGISTA}\n\n${SISTEMA_REPERTORIO}`);
    expect(sistemas[2]).toBe(SISTEMA_ESTRATEGISTA);
    expect(sistemas[3]).toBe(`${SISTEMA_ESTRATEGISTA}\n\n${SISTEMA_ALTERNANCIA}\n\n${SISTEMA_REPERTORIO}`);
  });

  it("o complemento não traz travessão, 'grátis' nem caso fixo", () => {
    expect(SISTEMA_REPERTORIO).not.toMatch(/—|grátis|gratuito|\bfree\b/i);
  });
});

describe("a escolha do estrategista, conferida pelo código", () => {
  const pede = (v: string, ...rs: [string, string][]) => vaga(v, { regras_da_vaga: rs.map(([regra, por_que]) => ({ regra, por_que })) });

  it("guarda as regras escolhidas por vaga (id e motivo) e tira o rótulo inventado", () => {
    const lido = lerEstrategia(resposta([pede("p1", [rotuloDe(r1), "o assunto pede"], ["R99", "inventada"]), pede("p2"), pede("p3"), pede("p4")]), comRepertorio())!;
    expect(lido.vagas.get("p1")!.regras).toEqual([{ id: r1.id, por_que: "o assunto pede" }]);
    expect(lido.vagas.get("p2")!.regras).toEqual([]);
  });

  it("a mesma regra não entra em todas as vagas; a que descansa entra em uma só", () => {
    const todas = resposta(["p1", "p2", "p3", "p4"].map((v) => pede(v, [rotuloDe(r1), "x"])));
    const usos = (descansando: string[]) => [...lerEstrategia(todas, comRepertorio(descansando))!.vagas.values()].filter((v) => v.regras?.some((x) => x.id === r1.id)).length;
    expect(usos([])).toBe(2);
    expect(usos([r1.id])).toBe(1);
  });

  it("aceita a regra pelo rótulo escrito em texto simples, sem o motivo", () => {
    const lido = lerEstrategia(resposta([vaga("p1", { regras_da_vaga: [rotuloDe(r2)] }), vaga("p2"), vaga("p3"), vaga("p4")]), comRepertorio())!;
    expect(lido.vagas.get("p1")!.regras).toEqual([{ id: r2.id, por_que: "" }]);
  });

  it("sem a entrada do repertório, o que o modelo mandar de regras é ignorado (a estratégia é a de antes)", () => {
    const lido = lerEstrategia(resposta([pede("p1", [rotuloDe(r1), "x"]), vaga("p2"), vaga("p3"), vaga("p4")]), base())!;
    expect(lido.vagas.get("p1")).not.toHaveProperty("regras");
  });

  it("regra só de roteiro vai para a vaga de vídeo e não para a de post", () => {
    const deVideo = ligada(P(5), ["roteiro"]);
    const e: EntradaEstrategista = { ...comRepertorio(), regras: [...regras, deVideo], roteiros, candidatosVideo: [] };
    const item = repertorioDoLote(e.regras, ["carrossel", "roteiro"]).find((i) => i.regra.id === deVideo.id)!;
    const lido = lerEstrategia(resposta([pede("p1", [item.rotulo, "x"]), vaga("p2"), vaga("p3"), vaga("p4"), pede("v1", [item.rotulo, "o vídeo pede"])]), e)!;
    expect(lido.vagas.get("p1")!.regras).toEqual([]);
    expect(lido.vagas.get("v1")!.regras).toEqual([{ id: deVideo.id, por_que: "o vídeo pede" }]);
  });
});

describe("a pauta e os roteiros refeitos levam só as regras escolhidas", () => {
  it("regras_escolhidas na vaga de post e na de vídeo; vaga sem estratégia fica sem o campo", () => {
    const deVideo = ligada(P(6), ["roteiro"]);
    const e: EntradaEstrategista = { ...comRepertorio(), regras: [...regras, deVideo], roteiros, candidatosVideo: [] };
    const item = (r: RegraMotor) => repertorioDoLote(e.regras, ["carrossel", "roteiro"]).find((i) => i.regra.id === r.id)!.rotulo;
    const lido = lerEstrategia(resposta([vaga("p1", { regras_da_vaga: [{ regra: item(r1), por_que: "x" }] }), vaga("p2"), vaga("v1", { formato: "roteiro", regras_da_vaga: [{ regra: item(deVideo), por_que: "y" }] })]), e)!;
    const pauta = pautaComEstrategia(ctx, pauta0, lido, [], null, {}, null);
    expect(pauta[0].regras_escolhidas).toEqual([r1.id]);
    expect(pauta[1].regras_escolhidas).toEqual([]);
    expect(pauta[2]).not.toHaveProperty("regras_escolhidas");
    const [v1] = roteirosComEstrategia(ctx, roteiros, lido, []);
    expect(v1.regras_escolhidas).toEqual([deVideo.id]);
  });

  it("sem a entrada do repertório, a pauta refeita não ganha o campo", () => {
    const e = base();
    const lido = lerEstrategia(resposta([vaga("p1"), vaga("p2")]), e)!;
    expect(pautaComEstrategia(ctx, pauta0, lido, [], null, {}, null).every((p) => !("regras_escolhidas" in p))).toBe(true);
  });
});

describe("candidatos do radar seguem iguais (o repertório não mexe neles)", () => {
  it("a lista de candidatos sem virais é vazia nos dois casos", () => {
    expect(candidatosDoEstrategista(ctx, pauta0, null, undefined, { tipos: ["founder_pessoal"] }).candidatos).toEqual([]);
  });
});
