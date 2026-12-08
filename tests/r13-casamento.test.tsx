// @vitest-environment jsdom
// Rodada 13, decisão do Bruno: o CASAMENTO empresa x viral. A pauta decide o assunto de cada vaga; uma chamada ao
// modelo dos posts escolhe, para cada vaga, o viral do nicho cujo mecanismo e dor combinam com esta empresa e este
// assunto, com o motivo (para o founder) e o ângulo (para quem escreve). O código confere cada escolha e, na vaga com
// escolha inválida ou com a chamada falhando, fica a escolha determinística de antes.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { LLM } from "@/lib/llm";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { origemDaPauta, pautaDoLote, pautaDosRoteiros, pedidoDoPost, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { casarViraisComPauta, pedidoDoCasamento, resumoDaEmpresa, SISTEMA_CASAMENTO } from "@/lib/motor/casamento";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import type { ItemNota } from "@/lib/qualidade/notas";
import type { PostGerado } from "@/lib/types";
import { origemDoPost } from "@/components/estudio/PorQueEste";
import { ViralDeOrigem } from "@/app/admin/notas/VerPost";
import { viral } from "./fixtures-r13";

vi.mock("@/lib/radar/miniaturas", () => ({ urlsDasMiniaturas: vi.fn(async () => ({})) }));

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donos de pequenas empresas" });
const id = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria: MemoriaMotor = {
  itens: [
    { id: id(1), perfil: "founder", tipo: "cliente", texto: "Uma cliente perdeu R$ 11 mil em 3 meses com boleto atrasado.", fonte: "manual", usado_em_posts: 0, similaridade: null },
    { id: id(2), perfil: "founder", tipo: "historia", texto: "Abri a empresa depois de fechar o caixa no papel por 5 anos.", fonte: "manual", usado_em_posts: 0, similaridade: null },
  ] as MemoriaMotor["itens"],
  estilo: {},
};
const ctx = montarContexto(cora, pref, { memoria });

const virais: ViraisDoLote = {
  nicho: "fintech",
  posts: [
    viral("car", { multiplo: 12, layout: "so-tipografia", tipo: "pergunta" }),
    viral("car2", { multiplo: 9, layout: "foto-cheia", tipo: "contraintuitivo" }),
    viral("num", { formato: "dado-impacto", multiplo: 8, layout: "numero-gigante", tipo: "numero" }),
    viral("ad", { formato: "antes-depois", multiplo: 30, layout: "foto-metade", tipo: "historia-pessoal" }),
    viral("l1", { formato: "lista", laminas: 5, multiplo: 7, layout: "objeto", tipo: "numero" }),
    viral("l2", { formato: "lista", laminas: 5, multiplo: 6, layout: "colagem", tipo: "pergunta" }),
  ].map((v) => ({ viral: v as never, emprestado: false })),
  videos: [viral("r1", { formato: "video", multiplo: 9, tipo: "pergunta", laminas: 3 }), viral("r2", { formato: "video", multiplo: 5, tipo: "historia-pessoal", laminas: 3 })].map((v) => ({ viral: v as never, emprestado: false })),
};

const pauta0 = pautaDoLote(ctx, 3, null, {}, virais);
const roteiros0 = pautaDosRoteiros(ctx, pauta0, 1, virais.videos);
const llmFalso = (resposta: unknown, espera?: Promise<never>): LLM & { pedidos: string[] } => {
  const pedidos: string[] = [];
  return {
    nome: "falso",
    pedidos,
    gerar: async (_s: string, p: string) => {
      pedidos.push(p);
      if (espera) return espera;
      if (resposta instanceof Error) throw resposta;
      return typeof resposta === "string" ? resposta : JSON.stringify(resposta);
    },
  };
};
const escolha = (vaga: string, viral_id: string, motivo = `Segue um formato do seu nicho que abre com uma pergunta que o seu cliente não sabe responder.`, angulo = `O caso dos R$ 11 mil entra como a conta que o dono evita.`) => ({ vaga, viral_id, motivo, angulo });
const casar = (llm: LLM | null, op: { prazoMs?: number } = {}) => casarViraisComPauta(llm, { ctx, pauta: pauta0, roteiros: roteiros0, virais, ...op });

describe("o pedido do casamento", () => {
  it("leva o resumo da empresa, as vagas com o assunto e os candidatos com mecanismo e dor, sem o texto do viral", () => {
    const pedido = pedidoDoCasamento({ empresa: resumoDaEmpresa(ctx), pauta: pauta0, roteiros: roteiros0, posts: virais.posts, videos: virais.videos });
    expect(pedido).toContain("Donos de pequenas empresas");
    expect(pedido).toMatch(/p1/);
    expect(pedido).toMatch(/v1/);
    expect(pedido).toContain("R$ 11 mil");
    expect(pedido).toContain(virais.posts[0].viral.receita.mecanismo);
    expect(pedido).toContain("dinheiro que some sem o dono ver");
    expect(pedido).toMatch(/"car"/);
    expect(pedido).toMatch(/"r1"/);
    expect(pedido).not.toContain("Texto da lâmina 2 do viral.");
  });
  it("o sistema manda casar pelo mecanismo e pela dor, próprio antes de emprestado, sem repetir, no máximo 1 lista e sem jargão no motivo", () => {
    for (const r of [/mecanismo/, /dor/, /emprestado/, /repetir/, /lista/, /viral|engajamento|gancho|hook|algoritmo/]) expect(SISTEMA_CASAMENTO).toMatch(r);
  });
});

describe("casarViraisComPauta", () => {
  it("resposta válida: cada vaga com o viral da IA, o formato dele, o motivo e o ângulo", async () => {
    const llm = llmFalso({ escolhas: [escolha("p1", "car2"), escolha("p2", "num"), escolha("p3", "l1"), escolha("v1", "r2")] });
    const r = await casar(llm);
    expect(llm.pedidos).toHaveLength(1);
    expect(r.pauta.map((p) => p.origem?.viral.id)).toEqual(["car2", "num", "l1"]);
    expect(r.pauta.map((p) => p.formato_preferido)).toEqual(["carrossel", "dado_de_impacto", "carrossel"]);
    expect(r.roteiros[0].origem?.viral.id).toBe("r2");
    expect(r.pela_ia).toBe(4);
    expect(r.vagas).toBe(4);
    // O motivo vai para o viral_origem (o "Por que este post"); o ângulo, para o pedido de quem escreve.
    expect(origemDaPauta(r.pauta[0].origem!).viral_origem.motivo).toMatch(/^Segue um formato/);
    expect(pedidoDoPost(r.pauta, 0)).toContain("O caso dos R$ 11 mil entra como a conta que o dono evita.");
    expect(pedidoDoRoteiro(r.pauta, r.roteiros, 0)).toContain("O caso dos R$ 11 mil entra como a conta que o dono evita.");
    // Só o post da lista termina em lista.
    expect(r.pauta.filter((p) => p.pode_lista).map((p) => p.origem?.viral.id)).toEqual(["l1"]);
    // O assunto de cada vaga não muda com o casamento.
    expect(r.pauta.map((p) => p.foco)).toEqual(pauta0.map((p) => p.foco));
    expect(r.pauta.map((p) => p.memoria)).toEqual(pauta0.map((p) => p.memoria));
  });

  it("id que não existe: a vaga fica com a escolha determinística, sem motivo", async () => {
    const r = await casar(llmFalso({ escolhas: [escolha("p1", "nao-existe"), escolha("p2", "num"), escolha("p3", "car2"), escolha("v1", "r2")] }));
    expect(r.pauta[0].origem).toBeTruthy();
    expect(r.pauta[0].origem!.viral.id).not.toBe("num");
    expect(r.pauta[0].origem!.motivo).toBeUndefined();
    expect(r.pauta[1].origem?.viral.id).toBe("num");
    expect(r.pela_ia).toBe(3);
  });

  it("material que não serve (antes e depois sem fotos reais), viral repetido e segunda lista: determinística", async () => {
    const r = await casar(llmFalso({ escolhas: [escolha("p1", "ad"), escolha("p2", "l1"), escolha("p3", "l2"), escolha("v1", "r1")] }));
    expect(r.pauta[0].origem?.viral.id).not.toBe("ad");
    expect(r.pauta[1].origem?.viral.id).toBe("l1");
    expect(r.pauta[2].origem?.viral.id).not.toBe("l2");
    expect(r.pela_ia).toBe(2);
    const rep = await casar(llmFalso({ escolhas: [escolha("p1", "car"), escolha("p2", "car"), escolha("p3", "num")] }));
    expect(rep.pauta[1].origem?.viral.id).not.toBe("car");
    expect(new Set(rep.pauta.map((p) => p.origem?.viral.id)).size).toBe(3);
  });

  it("motivo com jargão sai (o viral fica); motivo longo demais também", async () => {
    const r = await casar(llmFalso({ escolhas: [escolha("p1", "car2", "Esse viral tem um gancho forte."), escolha("p2", "num", "x".repeat(200)), escolha("p3", "car")] }));
    expect(r.pauta[0].origem?.viral.id).toBe("car2");
    expect(r.pauta[0].origem?.motivo).toBeUndefined();
    expect(r.pauta[1].origem?.motivo).toBeUndefined();
    expect(r.pauta[2].origem?.motivo).toBeTruthy();
  });

  it("chamada que falha, resposta sem JSON ou fora do prazo: a pauta determinística, sem custo de espera", async () => {
    for (const llm of [llmFalso(new Error("caiu")), llmFalso("não sei"), llmFalso(null, new Promise<never>(() => {}))]) {
      const r = await casar(llm, { prazoMs: 30 });
      expect(r.pauta.map((p) => p.origem?.viral.id)).toEqual(pauta0.map((p) => p.origem?.viral.id));
      expect(r.roteiros.map((x) => x.origem?.viral.id)).toEqual(roteiros0.map((x) => x.origem?.viral.id));
      expect(r.pela_ia).toBe(0);
    }
  });

  it("sem modelo ou sem viral: nada muda e nada é chamado", async () => {
    const r = await casar(null);
    expect(r.pauta).toBe(pauta0);
    expect(r.pela_ia).toBe(0);
    const llm = llmFalso({ escolhas: [] });
    await casarViraisComPauta(llm, { ctx, pauta: pauta0, roteiros: roteiros0, virais: { nicho: "fintech", posts: [], videos: [] } });
    expect(llm.pedidos).toHaveLength(0);
  });

  it("o log diz quantas vagas a IA casou", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await casar(llmFalso({ escolhas: [escolha("p1", "car2")] }));
    expect(info.mock.calls.flat().join("\n")).toMatch(/casamento: 1 de 4 vagas pela IA/);
    info.mockRestore();
  });
});

describe("o motivo na tela", () => {
  const capa = { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "cor", fundo: "foto", elementos: [], palavras: 7 } as const;
  const vo = { id: "abc", nicho: "fintech" as const, emprestado: false, formato: "carrossel" as const, capa, numero: "7x o normal do perfil", miniatura: null, publicado_em: null };
  // Pauta de verificação da R13: o motivo é escrito antes do post e não acompanha as reescritas; virou insumo (e fica
  // no admin). O founder lê o porquê escrito com o post final; a origem mostra só o número do código.
  it("o Por que este post mostra só o número do código; o motivo é insumo", () => {
    const post = { id: "p1", viral_origem: { ...vo, motivo: "Segue um formato que teve 7x o normal no seu nicho: abre com uma pergunta." } } as unknown as PostGerado;
    expect(origemDoPost(post)!.frase).toBe("Nasceu de um post real do seu nicho que teve 7x o normal do perfil.");
    expect(origemDoPost({ ...post, viral_origem: vo } as unknown as PostGerado)!.frase).toBe("Nasceu de um post real do seu nicho que teve 7x o normal do perfil.");
  });
  it("o /admin/notas mostra o motivo", () => {
    const item = { id: "x", tipo: "post", nicho: "fintech", marca: "M", rede: "instagram", formato: "carrossel", arte: { origem: "ia", post: { id: "p", template: "capa-gancho", viral_origem: { ...vo, motivo: "Casa com a conta que o dono evita." } }, brand: {} } } as unknown as ItemNota;
    render(<ViralDeOrigem item={item} />);
    expect(screen.getByText(/Casa com a conta que o dono evita\./)).toBeTruthy();
  });
});
