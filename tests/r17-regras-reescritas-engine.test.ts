// Rodada 17: o motor inteiro (analisar) manda as regras ligadas a cada reescrita: tiques, portão dos posts, ciclo, cirurgia,
// tiques e portão dos roteiros. O modelo é falso; o que se confere é o que o motor ENTREGA a cada reescrita e o que ela
// manda ao modelo. Sem regra, nenhum pedido de reescrita traz o bloco.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/store", () => ({
  store: {
    buscarCache: async () => null,
    salvarAnalise: async () => undefined,
    contarUso: async () => 0,
    registrarUso: async () => undefined,
    listarDecisoes: async () => [],
    listarResultados: async () => [],
    listarVirais: async () => [],
    buscarAnalise: async () => null,
  },
}));

const visto = vi.hoisted(() => ({ gerar: [] as { sistema: string; prompt: string }[] }));

const { espia } = vi.hoisted(() => ({
  /** O módulo de verdade, com as funções trocadas por espiãs que chamam a original. */
  espia: async <T extends object>(original: () => Promise<T>, nomes: (keyof T)[]) => {
    const m = await original();
    return { ...m, ...Object.fromEntries(nomes.map((n) => [n, vi.fn(m[n] as (...a: unknown[]) => unknown)])) } as T;
  },
}));
vi.mock("@/lib/aprendizado/tiques", (o) => espia(o<typeof import("@/lib/aprendizado/tiques")>, ["corrigirTiques"]));
vi.mock("@/lib/qualidade/portao-ia", (o) => espia(o<typeof import("@/lib/qualidade/portao-ia")>, ["aplicarPortaoComIa"]));
vi.mock("@/lib/qualidade/portao-roteiro-ia", (o) => espia(o<typeof import("@/lib/qualidade/portao-roteiro-ia")>, ["aplicarPortaoRoteiros"]));
vi.mock("@/lib/motor/tiques-roteiro", (o) => espia(o<typeof import("@/lib/motor/tiques-roteiro")>, ["corrigirTiquesDosRoteiros"]));
vi.mock("@/lib/motor/ciclo", (o) => espia(o<typeof import("@/lib/motor/ciclo")>, ["cicloDoPost"]));
vi.mock("@/lib/motor/cirurgia", (o) => espia(o<typeof import("@/lib/motor/cirurgia")>, ["cirurgiaDoPost"]));

const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: `Legenda do post ${k}.`, hashtags: [], origem_tema: "founder",
});
const roteiroJson = {
  titulo: "Três sinais de filtro sujo", gancho: "Pois é, todo mês alguém me pergunta isso. Seu ar pinga água?", gancho_tela: "Seu ar pinga água?",
  cenas: [
    { fala: "Abri esse filtro ontem, olha a poeira. Simples assim.", tela: "Filtro de 6 meses", como_gravar: "Mostre o filtro sujo em close, na mão." },
    { fala: "Primeiro sinal: cheiro de mofo quando liga.", tela: "1. Cheiro de mofo" },
    { fala: "Segundo: o ar sai fraco mesmo no máximo.", tela: "2. Ar fraco" },
    { fala: "Terceiro: pinga água na parede.", tela: "3. Pinga água" },
  ],
  chamada_final: "Salve e confira o seu antes do verão.", legenda: "Quanto tempo faz que você não olha o filtro do ar?",
};

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string, prompt: string) => {
      if (!sistema.startsWith("Você é o estrategista de conteúdo")) visto.gerar.push({ sistema, prompt });
      return JSON.stringify({});
    },
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      if (/escreva só o roteiro do vídeo/.test(pedido)) return JSON.stringify({ roteiros: [roteiroJson] });
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
    },
  }),
}));

import { corrigirTiques } from "@/lib/aprendizado/tiques";
import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { cicloDoPost, SISTEMA_REESCRITA_CICLO } from "@/lib/motor/ciclo";
import { cirurgiaDoPost } from "@/lib/motor/cirurgia";
import { corrigirTiquesDosRoteiros } from "@/lib/motor/tiques-roteiro";
import { aplicarPortaoComIa } from "@/lib/qualidade/portao-ia";
import { aplicarPortaoRoteiros } from "@/lib/qualidade/portao-roteiro-ia";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DA_REESCRITA } from "@/lib/regras-motor/principios";
import { limparCacheDasRegras } from "@/lib/regras-motor/repositorio";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro", grava_video: "sim" });

const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const ligada = (principio: string, etapas: Etapa[]) =>
  novaRegra({ estado: "ligada", principio, alcance: { etapas, formatos: [] }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos: [] } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });

let pasta: string;
const rodar = (regras: readonly RegraMotor[]) =>
  analisar({ ...cora, url: "https://r17.com.br", dominio: "r17.com.br" }, { quantidade: 2, identificadores: [], preferencias: pref, regras });

/** O `regras` de cada chamada de uma reescrita (a opção que o motor entregou). */
const regrasDe = (fn: unknown, posicao: number) => vi.mocked(fn as (...a: unknown[]) => unknown).mock.calls.map((c) => (c[posicao] as { regras?: readonly RegraMotor[] } | undefined)?.regras);

beforeEach(() => {
  visto.gerar = [];
  pasta = mkdtempSync(path.join(os.tmpdir(), "regras-reescritas-"));
  vi.stubEnv("REGRAS_MOTOR_ARQUIVO", path.join(pasta, "regras.json"));
  for (const v of ["DEMO_MODE", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL", "REGRAS_MOTOR_SEM_BANCO"]) vi.stubEnv(v, "");
  vi.stubEnv("CICLO_AVALIADOR", "1");
  limparCacheDasRegras();
  vi.spyOn(console, "info").mockImplementation(() => {});
  for (const fn of [corrigirTiques, aplicarPortaoComIa, aplicarPortaoRoteiros, corrigirTiquesDosRoteiros, cicloDoPost, cirurgiaDoPost]) vi.mocked(fn as (...a: unknown[]) => unknown).mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(pasta, { recursive: true, force: true });
});

describe("o motor entrega as regras ligadas a cada reescrita", () => {
  it("tiques e portão dos posts, tiques e portão dos roteiros", async () => {
    const posts = ligada(P_ESCRITOR, ["escritor"]);
    const roteiro = ligada(P_ROTEIRO, ["roteiro"]);
    await rodar([posts, roteiro]);
    for (const [nome, fn, pos] of [["corrigirTiques", corrigirTiques, 2], ["aplicarPortaoComIa", aplicarPortaoComIa, 3], ["aplicarPortaoRoteiros", aplicarPortaoRoteiros, 3], ["corrigirTiquesDosRoteiros", corrigirTiquesDosRoteiros, 2]] as const) {
      const chamadas = regrasDe(fn, pos);
      expect(chamadas.length, `${nome} não foi chamada`).toBeGreaterThan(0);
      for (const r of chamadas) expect(r?.map((x) => x.id), nome).toEqual([posts.id, roteiro.id]);
    }
  });

  it("ciclo e cirurgia: a reescrita do ciclo e a cirurgia recebem as regras", async () => {
    const posts = ligada(P_ESCRITOR, ["escritor"]);
    await rodar([posts]);
    const chamadas = vi.mocked(cicloDoPost).mock.calls;
    expect(chamadas.length).toBeGreaterThan(0);
    const deps = chamadas[0][1];
    // A reescrita do ciclo manda o princípio ao modelo dos posts.
    visto.gerar = [];
    await deps.reescrever({ id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "G", slides: [{ titulo: "G", texto: "" }], legendas: {}, hashtags: [], padrao_inspirador: "", por_que: "" } as never, [{ criterio: "gancho", motivo: "sem virada." }]);
    const pedido = visto.gerar.find((x) => x.sistema === SISTEMA_REESCRITA_CICLO);
    expect(pedido?.prompt).toContain(P_ESCRITOR);
    // A cirurgia (que o ciclo chama depois das voltas) recebe a mesma lista.
    await deps.cirurgia?.({ id: "p1", slides: [{ titulo: "G", texto: "" }], legendas: {} } as never, {} as never).catch(() => undefined);
    const cirurgias = regrasDe(cirurgiaDoPost, 2);
    expect(cirurgias.length).toBeGreaterThan(0);
    expect(cirurgias.every((r) => r?.length === 1 && r[0].id === posts.id)).toBe(true);
  });

  it("os pedidos de reescrita que o motor fez levam o princípio da etapa e só dela", async () => {
    await rodar([ligada(P_ESCRITOR, ["escritor"]), ligada(P_ROTEIRO, ["roteiro"])]);
    const reescritas = visto.gerar.filter((x) => x.prompt.includes(CABECALHO_DA_REESCRITA));
    expect(reescritas.length).toBeGreaterThan(0);
    for (const x of reescritas) {
      const deRoteiro = /ROTEIRO:|ITENS:\n\[\{"id":"\d+\|(?:gancho|roteiro)/.test(x.prompt) && !/POSTS:/.test(x.prompt);
      expect(x.prompt.includes(P_ROTEIRO), x.sistema.slice(0, 60)).toBe(deRoteiro);
      expect(x.prompt.includes(P_ESCRITOR), x.sistema.slice(0, 60)).toBe(!deRoteiro);
    }
  });

  it("sem regra ligada, nenhuma reescrita recebe regras e nenhum pedido traz o bloco", async () => {
    await rodar([]);
    for (const [fn, pos] of [[corrigirTiques, 2], [aplicarPortaoComIa, 3], [aplicarPortaoRoteiros, 3], [corrigirTiquesDosRoteiros, 2]] as const) {
      expect(regrasDe(fn, pos).length).toBeGreaterThan(0);
      for (const r of regrasDe(fn, pos)) expect(r ?? []).toEqual([]);
    }
    expect(visto.gerar.length).toBeGreaterThan(0);
    expect(visto.gerar.every((x) => !x.prompt.includes(CABECALHO_DA_REESCRITA) && !x.prompt.includes("PRINCÍPIOS APROVADOS"))).toBe(true);
  });
});

/** O texto dos argumentos de cada chamada de `nome(` no código, até o parêntese que a fecha. */
function chamadasNoCodigo(codigo: string, nome: string): string[] {
  const achadas: string[] = [];
  const re = new RegExp(`(?<![\\w.])${nome}\\(`, "g");
  for (let m = re.exec(codigo); m; m = re.exec(codigo)) {
    // A linha do import ("import { nome, ... }") não tem "(" depois do nome; só chamadas chegam aqui.
    let fundo = 1;
    let i = m.index + m[0].length;
    for (; i < codigo.length && fundo > 0; i++) fundo += codigo[i] === "(" ? 1 : codigo[i] === ")" ? -1 : 0;
    achadas.push(codigo.slice(m.index, i));
  }
  return achadas;
}

describe("toda reescrita do motor recebe as regras (o motor de verdade, lido do código)", () => {
  const codigo = readFileSync(path.join(process.cwd(), "src/lib/engine/index.ts"), "utf8");
  it.each([
    ["corrigirTiques", 4],
    ["aplicarPortaoComIa", 1],
    ["corrigirTiquesDosRoteiros", 1],
    ["aplicarPortaoRoteiros", 1],
    ["reescreverPost", 1],
    ["cirurgiaDoPost", 1],
  ])("%s: as %i chamada(s) do motor passam regras: regrasDoMotor", (nome, quantas) => {
    const chamadas = chamadasNoCodigo(codigo, nome);
    expect(chamadas).toHaveLength(quantas);
    for (const c of chamadas) expect(c, c.slice(0, 80)).toContain("regras: regrasDoMotor");
  });
});
