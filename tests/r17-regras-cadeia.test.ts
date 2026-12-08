// Rodada 17 (decisão do Bruno via Maestro): a regra SÓ do estrategista se prova pela cadeia inteira, com 1 par (com x sem),
// teto de ~US$ 0,70 por prova. rodarCadeiaComRegras roda o estrategista (Opus) e a escrita (só texto, uma vaga) com a lista
// de regras dada; a pauta dá o founder, o kit, o nicho e o formato, e o estrategista escolhe o assunto de novo em cada lado.
// O que se confere aqui: o que cada modelo recebe, que a escrita parte da estratégia DA MESMA cadeia, o custo somado, a
// recusa da prova que não mediria nada antes de gastar, e a falha do estrategista sem gastar a escrita.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";

const criado = vi.hoisted(() => ({ tarefas: [] as string[], llms: {} as Record<string, unknown> }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: (tarefa?: string) => {
    criado.tarefas.push(String(tarefa));
    return (criado.llms[String(tarefa)] ?? null) as import("@/lib/llm").LLM | null;
  },
}));
afterEach(() => {
  criado.tarefas = [];
  criado.llms = {};
  vi.unstubAllEnvs();
});
import { SISTEMA_ESTRATEGISTA } from "@/lib/motor/estrategista";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DA_SECAO, CABECALHO_DOS_PRINCIPIOS } from "@/lib/regras-motor/principios";
import { custoEstimadoDaCadeia, ProvaSemEfeito, rodarCadeiaComRegras, type FounderDaProva, type PautaDaProva } from "@/lib/regras-motor/prova-motor";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const founder = JSON.parse(readFileSync(path.join(__dirname, "__fixtures__/r17-prova/founder-pets.json"), "utf8")) as FounderDaProva;
const comFounder = { founder: (n: string) => (n === "pets" ? founder : null), kit: () => null };

const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const P_ESTRATEGIA = "A escolha do assunto parte de um fato que o founder viveu, e não de uma ideia geral do ramo dele.";

const ligada = (principio: string, etapas: Etapa[], formatos: string[] = [], estado: RegraMotor["estado"] = "ligada") =>
  novaRegra({ estado, principio, alcance: { etapas, formatos }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });

const pauta = (extra: Partial<PautaDaProva> = {}): PautaDaProva => ({ id: "r16-pets", nicho: "pets", formato: "carrossel", fio: false, amostra: "r16", post_id: "abc-p1", post_original: { id: "abc-p1", formato_motor: "carrossel", gancho: "Gancho original da amostra" }, ...extra });

const ASSUNTO = "Dia de avaliação antes de entrar no grupo evita briga entre os cachorros.";
const GANCHO = "O Thor foi mordido no terceiro dia de creche";
const estrategiaJson = (vaga: string) =>
  JSON.stringify({
    o_que_funciona: ["cena concreta"],
    vagas: [{
      vaga, objetivo_do_post: "gerar_clientes", leitor: "Tutor de cachorro que trabalha fora", o_que_o_leitor_sente: "medo de o cachorro se machucar",
      assunto: ASSUNTO, fatos_que_sustentam: ["O Thor mordeu de leve outro cachorro."], memoria_usada: ["pets-m2"],
      forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel",
      ganchos: [{ texto: GANCHO, tipo: "cena", arquetipo: "cena_do_grupo", entende: 5, sente_na_pele: 5, misterio: 4, alguem_liga: 4, mandaria: 4 }],
      gancho_escolhido: GANCHO, por_que_este: "cena que o tutor reconhece", chamada: "direct",
    }],
  });
const postDoModelo = () => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Seu cachorro volta da creche com a pata marcada?",
  slides_ou_arte: [{ titulo: "Abertura da prova", texto: "Texto um." }, { titulo: "O meio", texto: "Texto dois." }],
  legenda: "Legenda da prova.", hashtags: [], origem_tema: "founder",
});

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
      return r ?? estrategiaJson(/^(p\d+):/m.exec(prompt)?.[1] ?? "p1");
    },
  } as unknown as LLM;
  const llmEscritor = {
    nome: "falso-escritor",
    gerar: async () => "",
    gerarComPrefixo: async (sistema: string, prefixo: string, pedido: string) => {
      escritor.pedidos.push({ sistema, prefixo, pedido });
      if (opcoes.escritor instanceof Error) throw opcoes.escritor;
      return opcoes.escritor ?? JSON.stringify({ posts: [postDoModelo()], avisos: [] });
    },
  } as unknown as LLM;
  // O medidor de mentira: o estrategista custa US$ 0,25 e o escritor US$ 0,05, na ordem em que a cadeia chama.
  let k = 0;
  const medir = async <T,>(fn: () => Promise<T>) => ({ valor: await fn(), dolares: [0.25, 0.05][k++] ?? 1 });
  return { estrategista, escritor, deps: { ...comFounder, llm: llmEscritor, estrategista: llmEstrategista, medir } };
}

describe("rodarCadeiaComRegras: o estrategista e a escrita, com a lista dada", () => {
  it("a regra do estrategista entra no pedido dele e a escrita parte da estratégia dessa mesma cadeia", async () => {
    const { estrategista, escritor, deps } = modelos();
    const r = await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], deps);
    expect(estrategista.pedidos).toHaveLength(1);
    expect(estrategista.pedidos[0].sistema).toBe(SISTEMA_ESTRATEGISTA);
    expect(estrategista.pedidos[0].prompt).toContain(CABECALHO_DA_SECAO);
    expect(estrategista.pedidos[0].prompt).toContain(P_ESTRATEGIA);
    // A escrita recebe a estratégia que o estrategista acabou de decidir (assunto e gancho), e não o briefing da amostra.
    expect(escritor.pedidos).toHaveLength(1);
    expect(escritor.pedidos[0].pedido).toContain(ASSUNTO);
    expect(escritor.pedidos[0].pedido).toContain(GANCHO);
    expect(escritor.pedidos[0].pedido).not.toContain("Gancho original da amostra");
    // A regra é só do estrategista: a escrita não a recebe como princípio.
    expect(escritor.pedidos[0].pedido).not.toContain(P_ESTRATEGIA);
    expect(escritor.pedidos[0].pedido).not.toContain(CABECALHO_DOS_PRINCIPIOS);
    expect(r.post.slides.map((s) => s.titulo)).toEqual(["Abertura da prova", "O meio"]);
  });

  it("o custo é o do estrategista mais o da escrita", async () => {
    const { deps } = modelos();
    const r = await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], deps);
    expect(r.dolares).toBeCloseTo(0.3, 5);
  });

  it("a regra de escritor e a de estrategista juntas: cada etapa recebe a sua", async () => {
    const { estrategista, escritor, deps } = modelos();
    await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"]), ligada(P_ESCRITOR, ["escritor"])], deps);
    expect(estrategista.pedidos[0].prompt).toContain(P_ESTRATEGIA);
    expect(estrategista.pedidos[0].prompt).not.toContain(P_ESCRITOR);
    expect(escritor.pedidos[0].pedido).toContain(P_ESCRITOR);
    expect(escritor.pedidos[0].pedido).not.toContain(P_ESTRATEGIA);
  });

  it("lista vazia é a cadeia de hoje: nenhum dos dois pedidos traz bloco de princípios; e com e sem a regra só o bloco muda", async () => {
    const sem = modelos();
    const com = modelos();
    await rodarCadeiaComRegras(pauta(), [], sem.deps);
    await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], com.deps);
    expect(sem.estrategista.pedidos[0].prompt).not.toContain("Princípios aprovados");
    expect(sem.escritor.pedidos[0].pedido).not.toContain(CABECALHO_DOS_PRINCIPIOS);
    const linhas = com.estrategista.pedidos[0].prompt.split("\n");
    const i = linhas.findIndex((l) => l === CABECALHO_DA_SECAO);
    expect(i).toBeGreaterThan(0);
    // A seção são três linhas: o cabeçalho, o princípio e a linha em branco que fecha.
    expect([...linhas.slice(0, i), ...linhas.slice(i + 3)].join("\n")).toBe(sem.estrategista.pedidos[0].prompt);
    expect(com.escritor.pedidos[0].prefixo).toBe(sem.escritor.pedidos[0].prefixo);
  });

  it("fixa o formato da vaga nos dois lados: o estrategista só vê o formato da pauta", async () => {
    const carrossel = modelos();
    await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], carrossel.deps);
    expect(carrossel.estrategista.pedidos[0].prompt).toMatch(/formatos sem forma do radar: carrossel\n/);
    const imagem = modelos({ estrategista: (p) => estrategiaJson(/^(p\d+):/m.exec(p)?.[1] ?? "p1").replace('"formato":"carrossel"', '"formato":"estatico"') });
    await rodarCadeiaComRegras(pauta({ formato: "imagem-unica", post_original: { formato_motor: "estatico" } }), [ligada(P_ESTRATEGIA, ["estrategista"])], imagem.deps);
    expect(imagem.estrategista.pedidos[0].prompt).toMatch(/formatos sem forma do radar: estatico\n/);
  });

  it("recusa a prova que não mediria nada, antes de gastar com qualquer um dos dois modelos", async () => {
    const { estrategista, escritor, deps } = modelos();
    for (const regras of [[ligada(P_ROTEIRO, ["roteiro"])], [ligada(P_ESTRATEGIA, ["estrategista"], [], "aprovada")], [ligada(P_ESTRATEGIA, ["estrategista"], ["citacao"])], [ligada("Regra só de arte e de imagem da peça.", ["arte", "imagem"])]]) {
      await expect(rodarCadeiaComRegras(pauta(), regras, deps)).rejects.toBeInstanceOf(ProvaSemEfeito);
    }
    expect(estrategista.pedidos).toHaveLength(0);
    expect(escritor.pedidos).toHaveLength(0);
  });

  it("o estrategista que não devolve uma estratégia válida derruba a prova com o motivo, sem gastar a escrita", async () => {
    const { escritor, deps } = modelos({ estrategista: "isto não é um JSON de estratégia" });
    await expect(rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], deps)).rejects.toThrow(/estrategista/i);
    expect(escritor.pedidos).toHaveLength(0);
    const caiu = modelos({ estrategista: new Error("fora do ar") });
    await expect(rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], caiu.deps)).rejects.toThrow(/estrategista/i);
    expect(caiu.escritor.pedidos).toHaveLength(0);
  });

  it("sem chave de um dos dois modelos, não roda (o roteiro de vídeo agora também passa pela cadeia: tests/r18-cadeia-roteiro.test.ts)", async () => {
    const { estrategista, escritor, deps } = modelos();
    await expect(rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], { ...deps, estrategista: null })).rejects.toThrow(/chave/i);
    await expect(rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], { ...deps, llm: null })).rejects.toThrow(/chave/i);
    expect(estrategista.pedidos).toHaveLength(0);
    expect(escritor.pedidos).toHaveLength(0);
  });

  it("por padrão usa o estrategista (Opus) e o escritor (Sonnet, sem raciocínio) do adaptador", async () => {
    const { deps } = modelos();
    criado.llms = { estrategista: deps.estrategista, posts: deps.llm };
    const { estrategista: _e, llm: _l, ...resto } = deps;
    void [_e, _l];
    await rodarCadeiaComRegras(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])], resto);
    expect(criado.tarefas.sort()).toEqual(["estrategista", "posts"]);
  });
});

describe("custoEstimadoDaCadeia", () => {
  it("em dólares, uma cadeia; um par (com x sem) cabe no teto de ~US$ 0,70 combinado", () => {
    const c = custoEstimadoDaCadeia(pauta(), [ligada(P_ESTRATEGIA, ["estrategista"])]);
    expect(c).toBeGreaterThan(0.15);
    expect(c * 2).toBeLessThanOrEqual(0.7);
  });
});
