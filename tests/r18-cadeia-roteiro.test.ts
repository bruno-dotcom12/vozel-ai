// Rodada 18, Fase 2 (Forja, pequeno do plano; combinado com a Prisma): a prova pela cadeia passa a cobrir o roteiro de vídeo.
// A regra só do estrategista, num roteiro, deixa de virar "não provada": o estrategista decide a vaga de vídeo (v1) e a escrita do
// roteiro parte da estratégia dessa MESMA cadeia, os dois com a lista de regras dada. A assinatura é a de sempre
// (rodarCadeiaComRegras(pauta, regras, deps) devolve { post, dolares }); o que muda é aceitar pauta.formato === "roteiro".
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";

const criado = vi.hoisted(() => ({ llms: {} as Record<string, unknown> }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: (tarefa?: string) => (criado.llms[String(tarefa)] ?? null) as import("@/lib/llm").LLM | null,
}));
afterEach(() => {
  criado.llms = {};
  vi.unstubAllEnvs();
});
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DA_SECAO, CABECALHO_DOS_PRINCIPIOS } from "@/lib/regras-motor/principios";
import { ProvaSemEfeito, rodarCadeiaComRegras, type FounderDaProva, type PautaDaProva } from "@/lib/regras-motor/prova-motor";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const founder = JSON.parse(readFileSync(path.join(__dirname, "__fixtures__/r17-prova/founder-pets.json"), "utf8")) as FounderDaProva;
const comFounder = { founder: (n: string) => (n === "pets" ? founder : null), kit: () => null };

const P_ESTRATEGIA = "A escolha do assunto parte de um fato que o founder viveu, e não de uma ideia geral do ramo dele.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const P_ESCRITOR_DE_POST = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";

const ligada = (principio: string, etapas: Etapa[], formatos: string[] = [], estado: RegraMotor["estado"] = "ligada") =>
  novaRegra({ estado, principio, alcance: { etapas, formatos }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });

const pautaRoteiro = (extra: Partial<PautaDaProva> = {}): PautaDaProva => ({ id: "r16-pets-roteiro", nicho: "pets", formato: "roteiro", fio: false, amostra: "r16", post_id: "R1f-v1", post_original: { id: "R1f-v1", rede: "instagram", gancho: "Gancho original do roteiro da amostra" }, ...extra });

const ASSUNTO = "Dia de avaliação antes de entrar no grupo evita briga entre os cachorros.";
const GANCHO = "O Thor foi mordido no terceiro dia de creche";
const estrategiaJson = (vaga: string) =>
  JSON.stringify({
    o_que_funciona: ["cena concreta"],
    vagas: [{
      vaga, objetivo_do_post: "gerar_clientes", leitor: "Tutor de cachorro que trabalha fora", o_que_o_leitor_sente: "medo de o cachorro se machucar",
      assunto: ASSUNTO, fatos_que_sustentam: ["O Thor mordeu de leve outro cachorro."], memoria_usada: ["pets-m2"],
      forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "roteiro",
      ganchos: [{ texto: GANCHO, tipo: "cena", arquetipo: "cena_do_grupo", entende: 5, sente_na_pele: 5, misterio: 4, alguem_liga: 4, mandaria: 4 }],
      gancho_escolhido: GANCHO, por_que_este: "cena que o tutor reconhece", chamada: "direct",
    }],
  });
const roteiroDoModelo = () => ({ titulo: "Vídeo da prova", rede: "instagram", gancho: "Todo mês alguém me pergunta isso.", gancho_tela: "Todo mês", cenas: [{ fala: "Primeira fala da prova.", tela: "Primeira" }, { fala: "Segunda fala da prova." }], chamada_final: "Salve e teste.", legenda: "Legenda do vídeo." });

function modelos(opcoes: { estrategista?: string | ((prompt: string) => string) | Error; escritor?: string | Error } = {}) {
  const estrategista = { pedidos: [] as { sistema: string; prompt: string }[] };
  const escritor = { pedidos: [] as { sistema: string; prefixo: string; pedido: string }[] };
  const llmEstrategista = {
    nome: "falso-estrategista",
    gerar: async (sistema: string, prompt: string) => {
      estrategista.pedidos.push({ sistema, prompt });
      const r = opcoes.estrategista;
      if (r instanceof Error) throw r;
      if (typeof r === "function") return r(prompt);
      return r ?? estrategiaJson(/^(v\d+):/m.exec(prompt)?.[1] ?? "v1");
    },
  } as unknown as LLM;
  const llmEscritor = {
    nome: "falso-escritor",
    gerar: async () => "",
    gerarComPrefixo: async (sistema: string, prefixo: string, pedido: string) => {
      escritor.pedidos.push({ sistema, prefixo, pedido });
      if (opcoes.escritor instanceof Error) throw opcoes.escritor;
      return opcoes.escritor ?? JSON.stringify({ roteiros: [roteiroDoModelo()] });
    },
  } as unknown as LLM;
  let k = 0;
  const medir = async <T,>(fn: () => Promise<T>) => ({ valor: await fn(), dolares: [0.25, 0.05][k++] ?? 1 });
  return { estrategista, escritor, deps: { ...comFounder, llm: llmEscritor, estrategista: llmEstrategista, medir } };
}

describe("rodarCadeiaComRegras: o roteiro de vídeo", () => {
  it("a regra do estrategista entra no pedido dele (vaga de vídeo v1) e a escrita do roteiro parte da estratégia da mesma cadeia", async () => {
    const { estrategista, escritor, deps } = modelos();
    const r = await rodarCadeiaComRegras(pautaRoteiro(), [ligada(P_ESTRATEGIA, ["estrategista"])], deps);
    expect(estrategista.pedidos).toHaveLength(1);
    expect(estrategista.pedidos[0].prompt).toContain(CABECALHO_DA_SECAO);
    expect(estrategista.pedidos[0].prompt).toContain(P_ESTRATEGIA);
    expect(estrategista.pedidos[0].prompt).toMatch(/^v1: roteiro de Reels falado pelo founder/m);
    // A escrita é a do roteiro (uma chamada) e recebe o assunto e o gancho que o estrategista acabou de decidir.
    expect(escritor.pedidos).toHaveLength(1);
    expect(escritor.pedidos[0].pedido).toContain("escreva só o roteiro do vídeo 1");
    expect(escritor.pedidos[0].pedido).toContain(ASSUNTO);
    expect(escritor.pedidos[0].pedido).toContain(GANCHO);
    expect(escritor.pedidos[0].pedido).not.toContain("Gancho original do roteiro da amostra");
    // A regra é só do estrategista: o escritor do roteiro não a recebe como princípio.
    expect(escritor.pedidos[0].pedido).not.toContain(P_ESTRATEGIA);
    expect(escritor.pedidos[0].pedido).not.toContain(CABECALHO_DOS_PRINCIPIOS);
    // O que volta é o roteiro como post (a forma que a prova compara).
    expect(r.post.padrao_inspirador).toBe("roteiro-de-video");
    expect(r.post.gancho).toBe("Todo mês alguém me pergunta isso.");
  });

  it("a regra de roteiro entra só no pedido da escrita; a do estrategista só no dele; o custo soma os dois", async () => {
    const { estrategista, escritor, deps } = modelos();
    const r = await rodarCadeiaComRegras(pautaRoteiro(), [ligada(P_ESTRATEGIA, ["estrategista"]), ligada(P_ROTEIRO, ["roteiro"])], deps);
    expect(estrategista.pedidos[0].prompt).toContain(P_ESTRATEGIA);
    expect(estrategista.pedidos[0].prompt).not.toContain(P_ROTEIRO);
    expect(escritor.pedidos[0].pedido).toContain(P_ROTEIRO);
    expect(escritor.pedidos[0].pedido).not.toContain(P_ESTRATEGIA);
    expect(r.dolares).toBeCloseTo(0.3, 5);
  });

  it("lista vazia é a cadeia de hoje: nenhum dos dois pedidos traz bloco de princípios", async () => {
    const { estrategista, escritor, deps } = modelos();
    await rodarCadeiaComRegras(pautaRoteiro(), [], deps);
    expect(estrategista.pedidos[0].prompt).not.toContain(CABECALHO_DA_SECAO);
    expect(escritor.pedidos[0].pedido).not.toContain(CABECALHO_DOS_PRINCIPIOS);
  });

  it("a prova que não mediria nada é recusada antes de gastar: regra de escritor de post, de outro formato, ainda não ligada", async () => {
    const { estrategista, escritor, deps } = modelos();
    for (const regras of [
      [ligada(P_ESCRITOR_DE_POST, ["escritor"])],
      [ligada(P_ESTRATEGIA, ["estrategista"], ["carrossel"])],
      [ligada(P_ESTRATEGIA, ["estrategista"], [], "aprovada")],
      [ligada("Regra só de arte e de imagem da peça.", ["arte", "imagem"])],
    ]) {
      await expect(rodarCadeiaComRegras(pautaRoteiro(), regras, deps)).rejects.toBeInstanceOf(ProvaSemEfeito);
    }
    expect(estrategista.pedidos).toHaveLength(0);
    expect(escritor.pedidos).toHaveLength(0);
  });

  it("o estrategista que não devolve estratégia para a vaga de vídeo derruba a prova com o motivo, sem gastar a escrita", async () => {
    const { escritor, deps } = modelos({ estrategista: "isto não é um JSON de estratégia" });
    await expect(rodarCadeiaComRegras(pautaRoteiro(), [ligada(P_ESTRATEGIA, ["estrategista"])], deps)).rejects.toThrow(/estrategista/i);
    expect(escritor.pedidos).toHaveLength(0);
  });

  it("sem chave de um dos dois modelos, não roda", async () => {
    const { deps } = modelos();
    await expect(rodarCadeiaComRegras(pautaRoteiro(), [ligada(P_ESTRATEGIA, ["estrategista"])], { ...deps, estrategista: null })).rejects.toThrow(/chave/i);
    await expect(rodarCadeiaComRegras(pautaRoteiro(), [ligada(P_ESTRATEGIA, ["estrategista"])], { ...deps, llm: null })).rejects.toThrow(/chave/i);
  });

  it("a rede guardada na pauta vale nos dois lados (o estrategista e a escrita)", async () => {
    const { estrategista, escritor, deps } = modelos();
    await rodarCadeiaComRegras(pautaRoteiro({ post_original: { id: "R1f-v1", rede: "linkedin" } }), [ligada(P_ESTRATEGIA, ["estrategista"])], deps);
    expect(estrategista.pedidos[0].prompt).toMatch(/^v1: roteiro de Reels falado pelo founder; rede linkedin/m);
    expect(escritor.pedidos[0].pedido).toContain("rede: linkedin");
  });
});
