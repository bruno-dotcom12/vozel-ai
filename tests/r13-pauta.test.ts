// Rodada 13: a pauta do lote dá a cada post um viral de origem (o formato sai dele), o pedido de cada post e de cada
// roteiro traz o bloco VIRAL DE ORIGEM, e o print-tweet só nasce de um viral de print.
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros, pedidoDoPost, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import type { ViraisDoLote } from "@/lib/radar/origem";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import { receita, viral } from "./fixtures-r13";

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

const lote = (posts: ReturnType<typeof viral>[], videos: ReturnType<typeof viral>[] = []): ViraisDoLote => ({
  nicho: "fintech",
  posts: posts.map((v) => ({ viral: v as never, emprestado: v.nicho !== "fintech" })),
  videos: videos.map((v) => ({ viral: v as never, emprestado: false })),
});

describe("pauta com viral de origem", () => {
  const virais = lote([
    viral("car", { multiplo: 12, layout: "so-tipografia", tipo: "pergunta" }),
    viral("print", { formato: "print-tweet", multiplo: 10, layout: "print", tipo: "polemica" }),
    viral("num", { formato: "dado-impacto", multiplo: 8, layout: "numero-gigante", tipo: "numero" }),
  ]);

  it("cada post leva um viral diferente e o formato é o do viral", () => {
    const pauta = pautaDoLote(ctx, 3, null, {}, virais);
    // O de maior múltiplo primeiro; entre os de múltiplo parecido (10x e 8x), a ordem é a da conta (desempate estável).
    expect(pauta[0].origem?.viral.id).toBe("car");
    expect(pauta.map((p) => p.origem?.viral.id).sort()).toEqual(["car", "num", "print"]);
    const formato = { car: "carrossel", print: "print_de_tweet", num: "dado_de_impacto" } as Record<string, string>;
    expect(pauta.map((p) => p.formato_preferido)).toEqual(pauta.map((p) => formato[p.origem!.viral.id]));
    // O padrão genérico da base não entra no post com viral de origem.
    expect(pauta.every((p) => !p.padrao)).toBe(true);
  });

  it("evita o viral usado nas últimas pautas da conta", () => {
    const pauta = pautaDoLote(ctx, 1, null, { virais_recentes: ["car"] }, virais);
    expect(pauta[0].origem?.viral.id).not.toBe("car");
  });

  it("sem viral que sirva, o post segue como antes; o print-tweet sai da rotação cega", () => {
    const pauta = pautaDoLote(ctx, 10, null, {}, { nicho: "fintech", posts: [], videos: [] });
    expect(pauta.every((p) => !p.origem)).toBe(true);
    expect(pauta.some((p) => p.formato_preferido === "print_de_tweet")).toBe(false);
    expect(pautaDoLote(ctx, 10).some((p) => p.formato_preferido === "print_de_tweet")).toBe(false);
    // Nem quando o founder gostou de um print nos mockups: print só de viral de print.
    const gostou = { gostei: [{ padrao_id: "print-tweet--polemica", formato: "print-tweet", tipo_gancho: "polemica" }], nao_quero: [] } as never;
    expect(pautaDoLote(ctx, 10, gostou).some((p) => p.formato_preferido === "print_de_tweet")).toBe(false);
  });

  it("no máximo 1 post do lote termina em lista numerada", () => {
    const listas = lote([
      viral("l1", { salvar: "checklist", multiplo: 9, layout: "foto-cheia" }),
      viral("l2", { salvar: "passo_a_passo", multiplo: 8, layout: "so-tipografia", tipo: "numero" }),
      viral("l3", { salvar: "nenhum", multiplo: 7, layout: "objeto", tipo: "contraintuitivo" }),
    ]);
    const pauta = pautaDoLote(ctx, 3, null, {}, listas);
    expect(pauta.filter((p) => p.pode_lista).length).toBe(1);
    // O post com origem não leva o "motivo concreto para salvar" genérico.
    expect(pauta.every((p) => !p.salvar_concreto)).toBe(true);
  });
});

describe("pedido do post com VIRAL DE ORIGEM", () => {
  const v = viral("car", { multiplo: 12, layout: "foto-cheia", tipo: "pergunta", laminas: 7, salvar: "nenhum", compartilhar: "mande_para_quem" });
  v.receita = { ...receita({ laminas: 7, layout: "foto-cheia", palavras: 6, convite: "marca quem precisa ver" }) };
  const pauta = pautaDoLote(ctx, 2, null, {}, lote([v, viral("outro", { multiplo: 3, layout: "print", tipo: "polemica" })]));
  const pedido = pedidoDoPost(pauta, 0);

  it("traz mecanismo, dor, capa, lâminas com função e ponte, legenda, por que e o número", () => {
    expect(pedido).toMatch(/VIRAL DE ORIGEM/);
    expect(pedido).toContain(v.receita!.mecanismo);
    expect(pedido).toContain("dinheiro que some sem o dono ver");
    expect(pedido).toMatch(/foto ocupa a capa toda/);
    expect(pedido).toMatch(/7 lâminas/);
    // Rodada 14: a ponte da receita escrita como pergunta não vai (pergunta em toda lâmina é a marca de IA nº 1).
    expect(pedido).not.toContain("termina com pergunta que a próxima responde");
    expect(pedido).toMatch(/a ponte entre lâminas é a história andando/);
    expect(pedido).toContain("marca quem precisa ver");
    expect(pedido).toContain(v.porque!);
    expect(pedido).toContain("12x o normal do perfil");
    // O texto das lâminas do viral nunca vai (o motor não copia).
    expect(pedido).not.toContain("Texto da lâmina 2 do viral.");
  });

  // Rodada 14: até as lâminas do viral (menos se o material não sustentar) e o gancho na construção do viral.
  it("manda seguir o esqueleto (até 7 lâminas, no mínimo 5) e o gancho na construção do viral, até as palavras dele + 2", () => {
    expect(pedido).toMatch(/até 7 lâminas \(no mínimo 5\)/);
    expect(pedido).toMatch(/nunca estique uma ideia/);
    expect(pedido).toMatch(/gancho na construção do gancho do viral, com até 8 palavras/);
    expect(pedido).toMatch(/construção do gancho: \d+ palavras/);
    expect(pedido).toMatch(/molde_gancho/);
    expect(pedido).toMatch(/nunca copie frase/i);
    expect(pedido).toMatch(/formato: carrossel \(o do viral de origem; não troque\)/);
  });

  it("sem lista: salvar só quando o viral salva por lista; aqui o post segue o motivo de compartilhar do viral", () => {
    expect(pedido).toMatch(/sem lista numerada no fim/);
    expect(pedido).toMatch(/"gatilho_compartilhar": "mande_para_quem"/);
  });
});

describe("SISTEMA_MOTOR com a régua do Bruno", () => {
  it("viral de origem manda; item para salvar só quando o viral salva por lista; sem 'salve e mande'", () => {
    expect(SISTEMA_MOTOR).toMatch(/VIRAL DE ORIGEM, ele manda/);
    expect(SISTEMA_MOTOR).toMatch(/Item para salvar com viral de origem: só quando o viral salva por lista/);
    expect(SISTEMA_MOTOR).toMatch(/no máximo 1 post termina a legenda em lista numerada/);
    expect(SISTEMA_MOTOR).not.toMatch(/salve para conferir no fechamento do mês/);
    expect(SISTEMA_MOTOR).toMatch(/nunca junte duas ações na mesma peça/);
  });
  it("gancho curto, dor que dói, ponte, rodapé, rótulo, R$, legenda e caso real só das fontes, como princípio", () => {
    for (const r of [/leitura fria/, /Dor que dói/, /Ponte entre lâminas/, /subtítulo da capa fica vazio ou com até 10 palavras/, /não repete o número em destaque/, /Dinheiro sempre com R\$/, /Puxe para a legenda/, /Caso apresentado como real/]) {
      expect(SISTEMA_MOTOR).toMatch(r);
    }
  });
});

describe("roteiros com Reels de origem", () => {
  it("um Reels por roteiro, com o bloco no pedido", () => {
    const reels = lote([], [viral("r1", { formato: "video", multiplo: 9, tipo: "historia-pessoal", laminas: 3 }), viral("r2", { formato: "video", multiplo: 8, tipo: "pergunta" })]);
    const pauta = pautaDoLote(ctx, 2, null, {}, reels);
    const roteiros = pautaDosRoteiros(ctx, pauta, 2, reels.videos);
    expect(roteiros.map((r) => r.origem?.viral.id)).toEqual(["r1", "r2"]);
    const pedido = pedidoDoRoteiro(pauta, roteiros, 0);
    expect(pedido).toMatch(/VIRAL DE ORIGEM \(Reels\)/);
    expect(pedido).toMatch(/momentos/);
    expect(pautaDosRoteiros(ctx, pauta, 1).every((r) => !r.origem)).toBe(true);
  });
});
