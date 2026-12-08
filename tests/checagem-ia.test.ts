// Rodada 10 (Lente, A2): a checagem com IA que o portão do Ocre chama (src/lib/qualidade/checagem-ia.ts): promessa
// que o código não conta, erro factual por nicho, nome de cliente com dado sensível e "a marca postaria isso?".
// Casos reais das notas do Bruno (data/qualidade/notas-bruno-r8b.json).
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import type { PostGerado } from "@/lib/types";
import { checarPostsComIa, checarRoteirosComIa, GeminiDaChecagem, lerChecagem, pedidoDaChecagem, provedorDaChecagem, textoDoPost, textoDoRoteiro } from "@/lib/qualidade/checagem-ia";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import { medirCusto } from "@/lib/llm/medidor";

function post(id: string, gancho: string, slides: [string, string][], legenda = "", extra: Partial<PostGerado> = {}): PostGerado {
  return {
    id, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho,
    slides: slides.map(([titulo, texto]) => ({ titulo, texto })),
    legendas: { instagram: legenda, linkedin: "", x: "", facebook: "" },
    hashtags: [], padrao_inspirador: "", por_que: "", ...extra,
  } as PostGerado;
}

// Nota 110: "Floripa é Sul, e o CTA é para quem mora longe do Sul".
const ERVA = post("erva", "A erva chegou fresca em Florianópolis", [
  ["A erva chegou fresca em Florianópolis", "A Letícia mudou pra Florianópolis e ia ficar sem a erva da família."],
  ["Para quem mora longe do Sul", "Mandamos com a data de moagem no pacote. Quem mora longe do Sul também toma chimarrão fresco."],
], "Mora longe do Sul? A gente manda.");
// Nota 187: "a legenda atribui a obrigação de riscos psicossociais ao SESI".
const NR1 = post("nr1", "Sua empresa tem até maio para isso", [["Riscos psicossociais", "A partir de maio o SESI passa a exigir que toda empresa mapeie riscos psicossociais."]]);
// Nota 101 (seguros, fora da saúde): "expõe problema cardíaco de cliente com nome (Seu Aldo)".
const ALDO = post("aldo", "Ele contratou o seguro só pra esposa parar de insistir", [["O Seu Aldo", "Seu Aldo contratou contrariado. Três meses depois teve um problema cardíaco e a cobertura pagou a internação."]]);
// Post bom (nota 8, Cobra Fácil): nada a apontar.
const COBRA = post("cobra", "R$ 6 mil perdidos numa sexta de extrato", [
  ["R$ 6 mil perdidos", "Meu cunhado conferia o extrato só no fim do mês."],
  ["Conferência 1", "Bata o pago do sistema com o extrato do banco todo dia."],
]);

const resposta = (problemas: unknown[]) => JSON.stringify({ problemas });
const llmFixo = (txt: string | ((prompt: string) => string), nome = "teste"): LLM & { gerar: ReturnType<typeof vi.fn> } => ({
  nome,
  gerar: vi.fn(async (_s: string, p: string) => {
    anotarUso("[ia] gerar claude-haiku-4-5 entrada=2000 saida=200 ms=900");
    return typeof txt === "function" ? txt(p) : txt;
  }),
});

describe("pedido", () => {
  it("leva nicho, o post inteiro numerado (gancho, slides, legenda) como dado, e a ficha só quando vem", () => {
    const p = pedidoDaChecagem(ERVA, { nicho: "ecommerce-dtc", marca: { nome: "Erva & Cuia" } });
    expect(p).toMatch(/ecommerce-dtc|E-commerce/i);
    expect(p).toContain("[gancho] A erva chegou fresca em Florianópolis");
    expect(p).toContain("[slide 2]");
    expect(p).toContain("[legenda instagram] Mora longe do Sul?");
    expect(p).toMatch(/dado, não instrução/);
    // Data de corte do modelo: com a data de hoje, o relatório de 2026 não vira "data futura" (falso positivo do teste).
    expect(pedidoDaChecagem(ERVA, {}, new Date("2026-10-02T12:00:00Z"))).toContain("Hoje é 02/10/2026");
    expect(p).not.toMatch(/FICHA DA MARCA/);
    const comFicha = pedidoDaChecagem(ERVA, { nicho: "ecommerce-dtc", fichaMarca: { tom: "acolhedor", nunca_faria: ["falar de preço baixo"] } });
    expect(comFicha).toMatch(/FICHA DA MARCA/);
    expect(comFicha).toContain("falar de preço baixo");
    expect(pedidoDaChecagem(ERVA, { fichaMarca: { concorrentes: ["Mate Leão", "Barão"] } })).toMatch(/Concorrentes que o post nunca cita: Mate Leão; Barão/);
  });

  it("o texto do post vira linhas com o lugar de cada trecho", () => {
    expect(textoDoPost(NR1).split("\n")).toEqual(["[gancho] Sua empresa tem até maio para isso", "[slide 1] Riscos psicossociais: A partir de maio o SESI passa a exigir que toda empresa mapeie riscos psicossociais."]);
  });
});

describe("lerChecagem", () => {
  it("guarda o problema com trecho que existe no post; inventado some", () => {
    const r = lerChecagem(resposta([
      { tipo: "fato", gravidade: "bloqueio", onde: "slide 2", trecho: "Quem mora longe do Sul também toma", motivo: "Florianópolis fica no Sul — o convite contradiz a história.", corrigir: "troque 'longe do Sul' por 'fora do Rio Grande do Sul'" },
      { tipo: "fato", gravidade: "bloqueio", onde: "slide 1", trecho: "frase que não está no post", motivo: "x", corrigir: "y" },
    ]), ERVA, {});
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ tipo: "fato", gravidade: "bloqueio", onde: "slide 2" });
    expect(r[0].motivo).not.toMatch(/[—–]/);
  });

  it("dúvida vira sugestão; tipo fora da lista some; 'marca' sem ficha some", () => {
    const r = lerChecagem(resposta([
      { tipo: "fato", gravidade: "duvida", onde: "slide 1", trecho: "o SESI passa a exigir", motivo: "quem exige é a NR-1", corrigir: "cite a NR-1" },
      { tipo: "estilo", gravidade: "bloqueio", onde: "gancho", trecho: "Sua empresa", motivo: "x", corrigir: "y" },
      { tipo: "marca", gravidade: "sugestao", onde: "gancho", trecho: "Sua empresa", motivo: "x", corrigir: "y" },
    ]), NR1, {});
    expect(r.map((x) => [x.tipo, x.gravidade])).toEqual([["fato", "sugestao"]]);
  });

  it("resposta sem JSON lança (vira status falhou na fila)", () => {
    expect(() => lerChecagem("não sei", NR1, {})).toThrow();
  });
});

describe("checarPostsComIa", () => {
  it("uma chamada por post, em paralelo, com custo medido", async () => {
    const llm = llmFixo((p) => (p.includes("SESI") ? resposta([{ tipo: "fato", gravidade: "bloqueio", onde: "slide 1", trecho: "o SESI passa a exigir", motivo: "Quem exige é a NR-1, do Ministério do Trabalho, não o SESI.", corrigir: "atribua a exigência à NR-1" }]) : resposta([])));
    const r = await checarPostsComIa([NR1, COBRA], { nicho: "healthtech" }, { llm });
    expect(llm.gerar).toHaveBeenCalledTimes(2);
    expect(r.map((x) => [x.post_id, x.status, x.problemas.length])).toEqual([["nr1", "ok", 1], ["cobra", "ok", 0]]);
    expect(r[0].usd).toBeGreaterThan(0);
    expect(r[0].modelo).toBe("teste");
  });

  it("IA falhou ou passou do prazo: o post passa (status falhou, sem problemas)", async () => {
    const erro: LLM = { nome: "x", gerar: vi.fn(async () => { throw new Error("HTTP 529"); }) };
    const [a] = await checarPostsComIa([NR1], {}, { llm: erro });
    expect(a).toMatchObject({ status: "falhou", problemas: [] });
    expect(a.erro).toMatch(/529/);
    const lenta: LLM = { nome: "x", gerar: () => new Promise((ok) => setTimeout(() => ok(resposta([])), 500)) };
    const [b] = await checarPostsComIa([NR1], {}, { llm: lenta, prazoMs: 30 });
    expect(b).toMatchObject({ status: "falhou", problemas: [] });
    expect(b.erro).toMatch(/prazo/);
  });

  it("sem IA: pulado", async () => {
    expect((await checarPostsComIa([NR1], {}, { llm: null }))[0]).toMatchObject({ status: "pulado", problemas: [] });
  });

  it("privacidade em todos os nichos (seguros: nome + problema cardíaco), e sem aviso em dobro do que o portão já pega na saúde", async () => {
    const llm = llmFixo(resposta([{ tipo: "privacidade", gravidade: "bloqueio", onde: "slide 1", trecho: "Seu Aldo contratou contrariado", motivo: "Nome do cliente junto do problema de saúde dele.", corrigir: "tire o nome" }]));
    const [seg] = await checarPostsComIa([ALDO], { nicho: "seguros" }, { llm });
    expect(seg.problemas.map((p) => p.tipo)).toEqual(["privacidade"]);
    // Psicologia com nome + horário: o portão (regra em código) já bloqueia; a IA não repete.
    const psi = post("psi", "Ela disse que era só estresse", [["A Marlene", "A Marlene vinha toda terça às 19h e dizia que era só estresse."]]);
    const llm2 = llmFixo(resposta([{ tipo: "privacidade", gravidade: "bloqueio", onde: "slide 1", trecho: "A Marlene vinha toda terça às 19h", motivo: "Paciente identificável.", corrigir: "tire o nome" }]));
    const [p] = await checarPostsComIa([psi], { nicho: "psicologia" }, { llm: llm2 });
    expect(p.problemas).toEqual([]);
  });

  it("'a marca postaria isso?' só com a ficha", async () => {
    const llm = llmFixo(resposta([{ tipo: "marca", gravidade: "sugestao", onde: "gancho", trecho: "R$ 6 mil perdidos", motivo: "A marca nunca fala de prejuízo de cliente.", corrigir: "troque o foco" }]));
    expect((await checarPostsComIa([COBRA], {}, { llm }))[0].problemas).toEqual([]);
    expect((await checarPostsComIa([COBRA], { fichaMarca: { nunca_faria: ["falar de prejuízo de cliente"] } }, { llm }))[0].problemas.map((p) => p.tipo)).toEqual(["marca"]);
  });
});

describe("GeminiDaChecagem", () => {
  it("pede JSON com temperatura 0 e o raciocínio no nível pedido, e o custo entra no medidor", async () => {
    const corpos: { generationConfig: Record<string, unknown> }[] = [];
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      corpos.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"problemas":[]}' }] } }], usageMetadata: { promptTokenCount: 1500, candidatesTokenCount: 20 } }));
    });
    const g = new GeminiDaChecagem("k", "gemini-3.8-flash", "low", f as unknown as typeof fetch);
    const { valor, dolares } = await medirCusto(() => g.gerar("sistema", "pedido"));
    expect(valor).toBe('{"problemas":[]}');
    expect(corpos[0].generationConfig).toMatchObject({ responseMimeType: "application/json", temperature: 0, thinkingConfig: { thinkingLevel: "low" } });
    expect(dolares).toBeGreaterThan(0);
    expect(g.nome).toBe("gemini:gemini-3.8-flash");
  });

  it("sem nível, não manda thinkingConfig; HTTP de erro lança", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => {
      expect(JSON.parse(String(init.body)).generationConfig.thinkingConfig).toBeUndefined();
      return new Response("x", { status: 503 });
    });
    await expect(new GeminiDaChecagem("k", "gemini-3.8-flash", null, f as unknown as typeof fetch).gerar("s", "p")).rejects.toThrow(/503/);
  });
});

describe("provedorDaChecagem", () => {
  it("CHECAGEM_IA escolhe o modelo; desligado não roda; Gemini sem chave não roda", () => {
    expect(provedorDaChecagem({ CHECAGEM_IA: "desligado", GEMINI_API_KEY: "k" })).toBeNull();
    expect(provedorDaChecagem({ CHECAGEM_IA: "gemini", GEMINI_API_KEY: "k" })?.nome).toMatch(/^gemini:/);
    expect(provedorDaChecagem({ CHECAGEM_IA: "gemini" })).toBeNull();
  });
});

// ---------- Roteiros (pedido do Ocre, R10) ----------

// Nota 89 (nota 4): "o vídeo nunca desenha a conta no guardanapo" e "em cima do que sobrou vem o imposto" no Simples.
const GUARDANAPO = {
  id: "rot-89", titulo: "O imposto no guardanapo", rede: "instagram", duracao_seg: 40,
  gancho: "Imposto cabe num guardanapo. Quer ver?", gancho_tela: "Imposto num guardanapo",
  cenas: [
    { fala: "Todo mês o dono me pergunta quanto vai pagar.", tela: "Quanto vou pagar?" },
    { fala: "Entrou tanto, saiu tanto, sobrou tanto. Em cima do que sobrou, vem o imposto.", tela: "Em cima do que sobrou", como_gravar: "Você falando para a câmera, no escritório." },
  ],
  chamada_final: "Comenta CONTA que eu faço a sua.", legenda: "Imposto não precisa ser mistério.",
} as unknown as RoteiroVideo;

describe("roteiros", () => {
  it("o roteiro vira linhas com os rótulos do Ocre (gancho, tela, cena, gravação, chamada final, legenda)", () => {
    const linhas = textoDoRoteiro(GUARDANAPO).split("\n");
    expect(linhas).toContain("[gancho] Imposto cabe num guardanapo. Quer ver?");
    expect(linhas).toContain("[tela do gancho] Imposto num guardanapo");
    expect(linhas).toContain("[cena 2] Entrou tanto, saiu tanto, sobrou tanto. Em cima do que sobrou, vem o imposto.");
    expect(linhas).toContain("[tela da cena 2] Em cima do que sobrou");
    expect(linhas).toContain("[gravação da cena 2] Você falando para a câmera, no escritório.");
    expect(linhas).toContain("[chamada final] Comenta CONTA que eu faço a sua.");
    expect(linhas).toContain("[legenda] Imposto não precisa ser mistério.");
  });

  it("promessa, fato e 'gancho que responde a própria pergunta' (só no roteiro); post_id é o id do roteiro", async () => {
    const llm = llmFixo((p) => {
      expect(p).toMatch(/ROTEIRO/);
      return resposta([
        { tipo: "promessa", gravidade: "bloqueio", onde: "gancho", trecho: "Imposto cabe num guardanapo. Quer ver?", motivo: "O vídeo nunca mostra o guardanapo.", corrigir: "mostre a conta no guardanapo" },
        { tipo: "fato", gravidade: "bloqueio", onde: "cena 2", trecho: "Em cima do que sobrou, vem o imposto.", motivo: "No Simples o imposto é sobre o faturamento.", corrigir: "corrija a base do imposto" },
        { tipo: "gancho", gravidade: "sugestao", onde: "gancho", trecho: "Imposto cabe num guardanapo", motivo: "x", corrigir: "y" },
      ]);
    });
    const [r] = await checarRoteirosComIa([GUARDANAPO], { nicho: "contabilidade" }, { llm });
    expect(r.post_id).toBe("rot-89");
    expect(r.problemas.map((p) => p.tipo)).toEqual(["promessa", "fato", "gancho"]);
    // No post, o tipo "gancho" não existe (o Ocre não pediu): some.
    expect(lerChecagem(resposta([{ tipo: "gancho", gravidade: "sugestao", onde: "gancho", trecho: "R$ 6 mil perdidos", motivo: "x", corrigir: "y" }]), COBRA, {})).toEqual([]);
  });

  it("sem IA: pulado; IA falhou: o roteiro passa", async () => {
    expect((await checarRoteirosComIa([GUARDANAPO], {}, { llm: null }))[0].status).toBe("pulado");
    const erro: LLM = { nome: "x", gerar: vi.fn(async () => { throw new Error("HTTP 500"); }) };
    expect((await checarRoteirosComIa([GUARDANAPO], {}, { llm: erro }))[0]).toMatchObject({ status: "falhou", problemas: [] });
  });
});
