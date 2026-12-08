// Rodada 15B (E): o ciclo do avaliador ligado no motor, com o escritor e o avaliador simulados (sem rede; pedido do
// Bruno: nenhuma chamada paga nesta onda). Abaixo de 80, a reescrita recebe só os critérios de texto com os motivos; o
// post reescrito passa de novo pelas checagens sem IA e sai com a avaliação.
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

const llm = vi.hoisted(() => ({ prompts: [] as string[], resposta: "", reescrita: "" }));
const avaliador = vi.hoisted(() => ({ chamadas: [] as string[], entradas: [] as { objetivo: string | null; regionalismo: string | null; fontes: unknown[] }[], vozIa: false }));

vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => ({
    nome: "falso",
    gerar: async (_s: string, prompt: string) => {
      llm.prompts.push(prompt);
      if (prompt.startsWith("CORRIGIR:")) return llm.reescrita;
      if (prompt.startsWith("ITENS:")) return JSON.stringify({ correcoes: [] });
      if (prompt.startsWith("POSTS:")) return "";
      return llm.resposta;
    },
  }),
}));

// O avaliador simulado: o gancho reescrito ("Hoje ele cuida dos novatos") passa de 80; o de antes, não.
vi.mock("@/lib/qualidade/avaliador", async (original) => {
  const real = await original<typeof import("@/lib/qualidade/avaliador")>();
  const resultado = (nota: number, perdaGancho: number) => ({
    nota,
    criterios: { gancho: 25 - perdaGancho, compartilhavel: 20, utilidade: 15, historia: 15, imagem: 15 - (100 - nota - perdaGancho), voz: 5, chamada: 5 },
    descontos: [
      ...(perdaGancho ? [{ criterio: "gancho" as const, pontos: perdaGancho, motivo: "O gancho explica a virada antes de deslizar.", por: "modelo" as const }] : []),
      { criterio: "imagem" as const, pontos: 100 - nota - perdaGancho, motivo: "A imagem é genérica.", por: "modelo" as const },
    ],
    zerado: false,
    reescrever: perdaGancho ? (["gancho", "imagem"] as const) : (["imagem"] as const),
    portao: [],
    dolares: 0.01,
  });
  return {
    ...real,
    avaliarPost: async (p: { gancho: string }, e: { objetivo: string | null; regionalismo: string | null; fontes: unknown[] }) => {
      avaliador.chamadas.push(p.gancho);
      avaliador.entradas.push(e);
      if (/novatos/.test(p.gancho)) return resultado(88, 0);
      // Rodada 15C: com nota acima de 80 mas com cara de IA, o portão abre e a voz se reescreve.
      return avaliador.vozIa ? { ...resultado(95, 0), portao: [{ regra: "voz_ia" as const, motivo: "A lâmina 2 tem cara de IA." }] } : resultado(62, 15);
    },
  };
});

import { analisar } from "@/lib/engine";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
let n = 0;
const marca = () => ({ ...cora, url: `https://ciclo-${++n}.com.br`, dominio: `ciclo-${n}.com.br` });
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

const GANCHO = "Ela mordia todo mundo. E o motivo era simples.";
const slides = (g: string) => [
  { titulo: g, texto: "" },
  { titulo: "O grupo era grande demais", texto: "A cachorra ficava agitada quando o grupo passava de dez." },
  { titulo: "Mudamos o grupo", texto: "Ela foi para um grupo menor, com pausa no meio do dia." },
  { titulo: "Salve para lembrar", texto: "Salve este post para conferir o tamanho do grupo da sua creche." },
];
const post = { post_id: "p1", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes", gancho: GANCHO, slides_ou_arte: slides(GANCHO), legenda: `${GANCHO}\n\nSalve este post para conferir o tamanho do grupo da sua creche.`, hashtags: [], origem_tema: "site" };
const saida = JSON.stringify({ posts: [post], roteiros: [], calendario: {}, contexto_inferido: {}, aprendizados: {}, o_que_aprendi: "", avisos: [] });
const NOVO = "Ela mordia todo mundo. Hoje ela cuida dos novatos.";

beforeEach(() => {
  llm.prompts = [];
  avaliador.chamadas = [];
  avaliador.entradas = [];
  avaliador.vozIa = false;
  llm.resposta = saida;
  llm.reescrita = JSON.stringify({ gancho: NOVO, slides: slides(NOVO).map(({ titulo, texto }) => ({ titulo, texto })), legendas: { instagram: `${NOVO}\n\nSalve este post para conferir o tamanho do grupo da sua creche.` } });
});
afterEach(() => vi.unstubAllEnvs());

describe("ciclo do avaliador no motor", () => {
  it("abaixo de 80, reescreve só o gancho com o motivo, e o post sai com a nota da melhor versão", async () => {
    vi.stubEnv("CICLO_AVALIADOR", "1");
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    const pedidos = llm.prompts.filter((p) => p.startsWith("CORRIGIR:"));
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toContain("- gancho: O gancho explica a virada antes de deslizar.");
    // A imagem não se resolve reescrevendo o texto: não vai no pedido.
    expect(pedidos[0]).not.toContain("imagem");
    expect(avaliador.chamadas).toHaveLength(2);
    // A pontuação da régua passa de novo no post reescrito (gancho em duas batidas, sem ponto).
    expect(r.posts[0].gancho).toBe("Ela mordia todo mundo\nHoje ela cuida dos novatos");
    expect(r.posts[0].avaliacao).toMatchObject({ nota: 88, voltas: 1, zerado: false });
    expect(r.posts[0].avaliacao?.aviso).toBeUndefined();
    // Onda 3: o objetivo é o foco da pessoa (gerar_clientes: vendas) e o regionalismo, o da marca (nenhum aqui).
    expect(avaliador.entradas[0]).toMatchObject({ objetivo: "vendas", regionalismo: null });
    expect(avaliador.entradas[0].fontes.length).toBeGreaterThan(0);
  });

  it("reescrita que inventa número é recusada: fica a versão de antes, com o aviso do que ficou fraco", async () => {
    vi.stubEnv("CICLO_AVALIADOR", "1");
    llm.reescrita = JSON.stringify({ gancho: "Ela mordeu 47 cachorros. Hoje ela cuida dos novatos.", slides: slides(GANCHO).map(({ titulo, texto }) => ({ titulo, texto })), legendas: {} });
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(r.posts[0].gancho).not.toMatch(/47/);
    expect(r.posts[0].avaliacao).toMatchObject({ nota: 62, voltas: 1 });
    expect(r.posts[0].avaliacao?.aviso).toMatch(/^Nota 62 de 100\. O que ficou fraco: gancho \(O gancho explica a virada antes de deslizar\); imagem/);
  });

  it("desligado (padrão), nada muda: sem avaliação e sem reescrita do ciclo", async () => {
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    expect(llm.prompts.some((p) => p.startsWith("CORRIGIR:"))).toBe(false);
    expect(avaliador.chamadas).toHaveLength(0);
    expect(r.posts[0].avaliacao).toBeUndefined();
  });
});

describe("Rodada 15C (item 8): o portão do avaliador no motor", () => {
  it("nota 95 com cara de IA: a voz se reescreve; a versão de 88 não sobe a nota e não troca (Fase 3)", async () => {
    vi.stubEnv("CICLO_AVALIADOR", "1");
    avaliador.vozIa = true;
    const r = await analisar(marca(), { quantidade: 1, identificadores: [], preferencias: pref });
    const pedidos = llm.prompts.filter((p) => p.startsWith("CORRIGIR:"));
    expect(pedidos.length).toBeGreaterThanOrEqual(1);
    expect(pedidos[0]).toContain("- voz: A lâmina 2 tem cara de IA.");
    expect(r.posts[0].gancho).toBe("Ela mordia todo mundo\nE o motivo era simples");
    expect(r.posts[0].avaliacao).toMatchObject({ nota: 95, portao: [{ regra: "voz_ia" }] });
    expect(r.posts[0].avaliacao?.aviso).toMatch(/^Nota 95 de 100\. Não sai como está: A lâmina 2 tem cara de IA/);
  });
});

