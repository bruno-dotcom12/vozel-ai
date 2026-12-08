// Rodada 19 (Forja, Onda 2), decisão do Bruno: o estrategista só larga o viral que a pauta reservou para a vaga (o escolhido pelo casamento)
// dizendo o motivo, e o motivo fica no post (`sem_viral` da Prisma, etapa "estrategista"). Sem motivo, o código mantém o viral. Mesma
// regra da troca de fonte da ideia, e atrás da mesma chave: sem `historico.alternancia`, a decisão do estrategista vale como sempre valeu.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, type HistoricoDaPauta } from "@/lib/motor/paralelo";
import { candidatosDoEstrategista, lerEstrategia, pautaComEstrategia, pedidoDoEstrategista, SISTEMA_ESTRATEGISTA, type EntradaEstrategista } from "@/lib/motor/estrategista";
import { materialDasFontes, SISTEMA_ALTERNANCIA } from "@/lib/motor/alternancia";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { ViraisDoLote } from "@/lib/radar/origem";
import { viral } from "./fixtures-r13";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [{ id: id(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null }] as MemoriaMotor["itens"],
  estilo: {},
};
const ctx = montarContexto(cora, pref, { memoria });
const virais: ViraisDoLote = {
  nicho: "fintech",
  posts: [
    viral("car", { multiplo: 12, layout: "so-tipografia" }),
    viral("car2", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
    viral("car3", { multiplo: 7, layout: "so-tipografia", tipo: "pergunta" }),
  ].map((v) => ({ viral: v as never, emprestado: false })),
  videos: [],
};
const COM_CHAVE: HistoricoDaPauta = { alternancia: { fontes_recentes: [], formas_recentes: [], posts_que_renderam: [] } };
const pauta0 = pautaDoLote(ctx, 3, null, {}, virais);
const { candidatos, servem } = candidatosDoEstrategista(ctx, pauta0, virais, {}, { tipos: ["founder_pessoal"] });
const reservado = (i: number) => pauta0[i].origem!.viral.id;
const entrada = (com = true): EntradaEstrategista => ({ ctx, pauta: pauta0, candidatos, servem, concorrentes: [], ...(com ? { alternancia: { material: materialDasFontes(ctx, virais, []), posts: [] } } : {}) });

const forma = (idDaForma: string, largou_porque = "", por_que = "") => ({ id: idDaForma, por_que, o_que_seguir: "a cena", forma_copiavel: 7, ...(largou_porque ? { largou_porque } : {}) });
const vaga = (v: string, f: ReturnType<typeof forma>, extra: Record<string, unknown> = {}) => ({
  vaga: v, objetivo_do_post: "gerar_clientes", leitor: "dono de loja", o_que_o_leitor_sente: "vergonha de cobrar", assunto: `assunto ${v}`, fatos_que_sustentam: [], memoria_usada: [],
  forma: f, formato: "carrossel",
  ganchos: [{ texto: `Por que eu tinha vergonha de cobrar ${v}?`, tipo: "confissão", entende: 9, sente_na_pele: 9, misterio: 8, alguem_liga: 8 }],
  gancho_escolhido: `Por que eu tinha vergonha de cobrar ${v}?`, por_que_este: "confissão", ...extra,
});
const resposta = (vagas: unknown[]) => JSON.stringify({ o_que_funciona: ["identificação"], vagas });
/** A estratégia lida e a pauta refeita, com a chave (ou sem). */
function refazer(formas: ReturnType<typeof forma>[], chave = true) {
  const e = entrada(chave);
  const lido = lerEstrategia(resposta(formas.map((f, i) => vaga(`p${i + 1}`, f))), e)!;
  const pauta = pautaComEstrategia(ctx, pauta0, lido, candidatos, null, chave ? COM_CHAVE : {}, virais);
  return { lido, pauta };
}
const segue = (i: number) => forma(reservado(i), "", "serve a este assunto");
const todasSeguem = () => [segue(0), segue(1), segue(2)];

describe("o estrategista segue o viral reservado", () => {
  it("a pauta de teste reserva um viral diferente para cada vaga", () => {
    expect(new Set([0, 1, 2].map(reservado)).size).toBe(3);
  });

  it("seguindo o viral da vaga, nada muda: o viral fica e a vaga não ganha sem_viral", () => {
    const { pauta } = refazer(todasSeguem());
    expect(pauta.map((p) => p.origem?.viral.id)).toEqual([0, 1, 2].map(reservado));
    expect(pauta.every((p) => !p.sem_viral)).toBe(true);
  });
});

describe("largar o viral só com motivo", () => {
  it("sem motivo (forma vazia): o código mantém o viral da vaga e a estratégia da vaga passa a seguir o viral", () => {
    const { pauta } = refazer([forma(""), segue(1), segue(2)]);
    expect(pauta[0].origem?.viral.id).toBe(reservado(0));
    expect(pauta[0].sem_viral).toBeUndefined();
    expect(pauta[0].estrategia?.viral).toMatchObject({ tipo: "radar", id: reservado(0), mantido: true });
    // O formato da vaga é o do viral mantido.
    expect(pauta[0].formato_preferido).toBe("carrossel");
  });

  it("sem motivo, trocar por outro viral também não vale: fica o da vaga", () => {
    const { pauta } = refazer([forma(reservado(1)), segue(1), segue(2)]);
    expect(pauta[0].origem?.viral.id).toBe(reservado(0));
    expect(pauta[1].origem?.viral.id).toBe(reservado(1));
  });

  it("sem motivo, trocar por post de concorrente também não vale", () => {
    const e = { ...entrada(), concorrentes: [{ id: "conc:rival:1", usuario: "rival", multiplo: 3, formato: "imagem", assunto: "meme", gancho: "Quando o cliente some", por_que: "identificação" }] };
    const lido = lerEstrategia(resposta([vaga("p1", forma("conc:rival:1")), vaga("p2", segue(1)), vaga("p3", segue(2))]), e)!;
    expect(lido.vagas.get("p1")!.viral.tipo).toBe("concorrente");
    const pauta = pautaComEstrategia(ctx, pauta0, lido, candidatos, null, COM_CHAVE, virais);
    expect(pauta[0].origem?.viral.id).toBe(reservado(0));
    expect(pauta[0].estrategia?.viral.tipo).toBe("radar");
  });

  it("com motivo (nenhum): o viral sai e o motivo fica no post como sem_viral da etapa da estratégia", () => {
    const { pauta, lido } = refazer([forma("", "o assunto desta vaga não cabe no jeito deste viral"), segue(1), segue(2)]);
    expect(lido.vagas.get("p1")!.viral).toMatchObject({ tipo: "nenhum", largou_porque: "o assunto desta vaga não cabe no jeito deste viral" });
    expect(pauta[0].origem).toBeFalsy();
    expect(pauta[0].sem_viral?.etapa).toBe("estrategista");
    expect(pauta[0].sem_viral?.porque).toContain("o assunto desta vaga não cabe no jeito deste viral");
    expect(pauta[1].origem?.viral.id).toBe(reservado(1));
  });

  it("com motivo, trocar por outro viral livre vale", () => {
    // Duas vagas e três virais: um sobra, livre, e serve à primeira vaga.
    const duas = pautaDoLote(ctx, 2, null, {}, virais);
    const c2 = candidatosDoEstrategista(ctx, duas, virais, {}, { tipos: ["founder_pessoal"] });
    const reservados = duas.map((p) => p.origem!.viral.id);
    const livre = c2.candidatos.map((c) => c.viral.id).find((v) => !reservados.includes(v));
    expect(livre, "a pauta de teste precisa deixar um viral livre").toBeDefined();
    expect(c2.servem[0]).toContain(livre!);
    const e = { ctx, pauta: duas, candidatos: c2.candidatos, servem: c2.servem, concorrentes: [], alternancia: { material: materialDasFontes(ctx, virais, []), posts: [] } };
    const lido = lerEstrategia(resposta([vaga("p1", forma(livre!, "o assunto pede outro jeito de abrir")), vaga("p2", forma(reservados[1]))]), e)!;
    const pauta = pautaComEstrategia(ctx, duas, lido, c2.candidatos, null, COM_CHAVE, virais);
    expect(pauta[0].origem?.viral.id).toBe(livre);
    expect(pauta[1].origem?.viral.id).toBe(reservados[1]);
    expect(pauta[0].sem_viral).toBeUndefined();
  });

  it("com motivo, o viral que outra vaga mantém não vai para duas vagas: a vaga fica sem viral, com o motivo dela", () => {
    const { pauta } = refazer([forma(reservado(1), "prefiro o jeito do viral da segunda vaga"), forma(""), segue(2)]);
    // A vaga 2 não deu motivo: mantém o dela. A vaga 1 não pode ficar com o mesmo viral.
    expect(pauta[1].origem?.viral.id).toBe(reservado(1));
    expect(pauta[0].origem?.viral.id).not.toBe(reservado(1));
    expect(pauta[0].sem_viral?.etapa).toBe("estrategista");
    expect(pauta[0].sem_viral?.porque).toContain("prefiro o jeito do viral da segunda vaga");
    const usados = pauta.flatMap((p) => (p.origem ? [p.origem.viral.id] : []));
    expect(new Set(usados).size).toBe(usados.length);
  });

  it("motivo só com espaços não conta como motivo", () => {
    const { pauta } = refazer([forma("", "   "), segue(1), segue(2)]);
    expect(pauta[0].origem?.viral.id).toBe(reservado(0));
  });
});

describe("sem a chave, a decisão do estrategista vale como sempre valeu", () => {
  it("forma vazia sem motivo: a vaga fica sem viral (como antes)", () => {
    const { pauta, lido } = refazer([forma(""), segue(1), segue(2)], false);
    expect(lido.vagas.get("p1")!.viral).not.toHaveProperty("largou_porque");
    expect(pauta[0].origem).toBeFalsy();
  });

  it("o motivo que o modelo mandar é ignorado na leitura", () => {
    const { lido } = refazer([forma("", "um motivo"), segue(1), segue(2)], false);
    expect(lido.vagas.get("p1")!.viral).not.toHaveProperty("largou_porque");
  });
});

describe("o pedido diz ao estrategista qual viral a pauta reservou e como largá-lo", () => {
  it("com a chave, cada vaga com viral reservado traz a linha e o complemento do sistema explica o motivo", () => {
    const pedido = pedidoDoEstrategista(entrada(true));
    for (let i = 0; i < 3; i++) expect(pedido).toContain(`viral que a pauta reservou para esta vaga: ${reservado(i)}`);
    expect(SISTEMA_ALTERNANCIA).toContain("largou_porque");
    expect(SISTEMA_ALTERNANCIA).toMatch(/sem motivo, o código mantém o viral/i);
    expect(SISTEMA_ALTERNANCIA).not.toMatch(/—/);
  });

  it("sem a chave, o pedido e o sistema são os de antes", () => {
    expect(pedidoDoEstrategista(entrada(false))).not.toContain("viral que a pauta reservou");
    expect(SISTEMA_ESTRATEGISTA).not.toContain("largou_porque");
  });
});
