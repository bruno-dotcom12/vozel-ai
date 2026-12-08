// Rodada 17 (Frente A): o motor inteiro (analisar) com as regras ligadas. O modelo é falso e anota o pedido de cada
// etapa; o que se confere é o que o motor MANDA ao modelo: o princípio de cada regra só na etapa e no formato dela,
// a lista dada usada como está (a prova curta) e, sem lista, as ligadas lidas do repositório.
import { mkdtempSync, rmSync } from "node:fs";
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

const visto = vi.hoisted(() => ({ estrategista: [] as string[], post: [] as string[], roteiro: [] as string[], resto: [] as string[], gerar: [] as string[] }));

vi.mock("@/lib/qualidade/avaliador", async (original) => {
  const m = await original<typeof import("@/lib/qualidade/avaliador")>();
  return { ...m, avaliarPost: vi.fn(m.avaliarPost) };
});

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (sistema: string, prompt: string) => {
      if (sistema.startsWith("Você é o estrategista de conteúdo")) visto.estrategista.push(prompt);
      else visto.gerar.push(`${sistema}\n${prompt}`);
      return JSON.stringify({});
    },
    aquecer: async () => undefined,
    gerarComPrefixo: async (_s: string, _prefixo: string, pedido: string) => {
      const m = /escreva só o post (\d+)/.exec(pedido);
      if (m) {
        visto.post.push(pedido);
        return JSON.stringify({ posts: [postJson(Number(m[1]))], avisos: [] });
      }
      if (/escreva só o roteiro do vídeo/.test(pedido)) {
        visto.roteiro.push(pedido);
        return JSON.stringify({ roteiros: [] });
      }
      visto.resto.push(pedido);
      return JSON.stringify({ roteiros: [], calendario: {}, contexto_inferido: { publico: "Donas de loja" }, aprendizados: {}, o_que_aprendi: "Aprendi algo", avisos: [] });
    },
  }),
}));

import { analisar } from "@/lib/engine";
import { avaliarPost } from "@/lib/qualidade/avaliador";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { Etapa } from "@/lib/regras-motor/contrato";
import { criarProposta, decidirRegra, gravarProva, limparCacheDasRegras } from "@/lib/regras-motor/repositorio";
import { CABECALHO_DOS_PRINCIPIOS } from "@/lib/regras-motor/principios";
import { novaRegra, propostaExemplo, provaQueLiga } from "./r17-regras-fabrica";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro", grava_video: "sim" });
const postJson = (k: number) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: `Abertura do post ${k}`, slides_ou_arte: [{ titulo: `Abertura do post ${k}`, texto: "Tudo por indicação" }, { titulo: "O começo", texto: "Porta a porta" }],
  legenda: `Legenda do post ${k}.`, hashtags: [], origem_tema: "founder",
});

const P_ESTRATEGIA = "A escolha do assunto parte de um fato que o founder viveu, e não de uma ideia geral do nicho dele.";
const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";

const ligada = (principio: string, etapas: Etapa[]) =>
  novaRegra({ estado: "ligada", principio, alcance: { etapas, formatos: [] }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos: [] } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });

let pasta: string;
const rodar = (regras?: Parameters<typeof analisar>[1]["regras"]) =>
  analisar({ ...cora, url: "https://r17.com.br", dominio: "r17.com.br" }, { quantidade: 2, identificadores: [], preferencias: pref, ...(regras ? { regras } : {}) });

beforeEach(() => {
  for (const k of Object.keys(visto) as (keyof typeof visto)[]) visto[k] = [];
  pasta = mkdtempSync(path.join(os.tmpdir(), "regras-engine-"));
  vi.stubEnv("REGRAS_MOTOR_ARQUIVO", path.join(pasta, "regras.json"));
  for (const v of ["DEMO_MODE", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL", "REGRAS_MOTOR_SEM_BANCO"]) vi.stubEnv(v, "");
  limparCacheDasRegras();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(pasta, { recursive: true, force: true });
});

describe("o motor com as regras ligadas", () => {
  it("cada etapa leva só os princípios da sua etapa: estrategista, post e roteiro", async () => {
    await rodar([ligada(P_ESTRATEGIA, ["estrategista"]), ligada(P_ESCRITOR, ["escritor"]), ligada(P_ROTEIRO, ["roteiro"])]);
    expect(visto.estrategista.length).toBeGreaterThan(0);
    expect(visto.post).toHaveLength(2);
    expect(visto.estrategista.every((p) => p.includes(P_ESTRATEGIA) && !p.includes(P_ESCRITOR) && !p.includes(P_ROTEIRO))).toBe(true);
    expect(visto.post.every((p) => p.includes(P_ESCRITOR) && !p.includes(P_ESTRATEGIA) && !p.includes(P_ROTEIRO))).toBe(true);
    expect(visto.roteiro.length).toBeGreaterThan(0);
    expect(visto.roteiro.every((p) => p.includes(P_ROTEIRO) && !p.includes(P_ESCRITOR) && !p.includes(P_ESTRATEGIA))).toBe(true);
    expect(visto.resto.every((p) => !p.includes(CABECALHO_DOS_PRINCIPIOS))).toBe(true);
  });

  it("a lista dada é usada como está: vazia, o motor é o de antes mesmo havendo regra ligada no repositório", async () => {
    const r = await criarProposta({ proposta: propostaExemplo({ principio: P_ESCRITOR }), origem: [{ nota_id: "n", post_id: "p", frase: "a história ficou confusa e ninguém sabe quem pediu", amostra: "a" }], sob_medida: { passou: true, achados: [] } });
    await gravarProva((await decidirRegra(r.id, { acao: "aprovar" })).id, provaQueLiga);
    await rodar([]);
    expect(visto.post.every((p) => !p.includes(P_ESCRITOR) && !p.includes(CABECALHO_DOS_PRINCIPIOS))).toBe(true);
    expect(visto.estrategista.every((p) => !p.includes(P_ESCRITOR))).toBe(true);
  });

  it("sem lista dada, o motor lê as regras ligadas do repositório (e só as ligadas)", async () => {
    const nova = (principio: string) => criarProposta({ proposta: propostaExemplo({ principio }), origem: [{ nota_id: "n", post_id: "p", frase: "a história ficou confusa e ninguém sabe quem pediu", amostra: "a" }], sob_medida: { passou: true, achados: [] } });
    const ligadaDeVerdade = await nova(P_ESCRITOR);
    await gravarProva((await decidirRegra(ligadaDeVerdade.id, { acao: "aprovar" })).id, provaQueLiga);
    await nova(P_ROTEIRO); // fica em "proposta": não vale
    await rodar();
    expect(visto.post.every((p) => p.includes(P_ESCRITOR))).toBe(true);
    expect(visto.post.every((p) => !p.includes(P_ROTEIRO))).toBe(true);
  });

  it("o avaliador recebe as regras que o motor usa (a pergunta delas entra lá), e sem regra a entrada é a de hoje", async () => {
    vi.stubEnv("CICLO_AVALIADOR", "1");
    const regra = ligada(P_ESCRITOR, ["escritor"]);
    const entradas = () => vi.mocked(avaliarPost).mock.calls.map((c) => c[1]);
    vi.mocked(avaliarPost).mockClear();
    await rodar([regra]);
    expect(entradas().length).toBeGreaterThan(0);
    expect(entradas().every((e) => e.regras?.length === 1 && e.regras[0].id === regra.id)).toBe(true);
    vi.mocked(avaliarPost).mockClear();
    await rodar([]);
    expect(entradas().length).toBeGreaterThan(0);
    expect(entradas().every((e) => !("regras" in e))).toBe(true);
  });

  it("sem nenhuma regra, nenhum pedido ao modelo traz o bloco", async () => {
    await rodar();
    const todos = [...visto.estrategista, ...visto.post, ...visto.roteiro, ...visto.resto];
    expect(todos.length).toBeGreaterThan(2);
    expect(todos.every((p) => !p.includes(CABECALHO_DOS_PRINCIPIOS) && !p.includes("# Princípios aprovados"))).toBe(true);
  });
});
