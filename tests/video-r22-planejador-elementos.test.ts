// Rodada 22: onde e com que texto entram os elementos animados. Texto só da fala ou da dúvida que ela cria (anônima), sem nome, sem número novo, sem @, nunca cliente inventado.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { ESCALA_ELEMENTOS, elementosDeNumero, metaDeElementosDoMomento, planejarElementos, promptDosElementos, validarPedido } from "@/lib/video/broll/planejador-elementos";
import { momentoDaNarrativa, type Insercao } from "@/lib/video/broll/plano";
import type { PalavraFinal } from "@/lib/video/legenda";
import { cobreOlhosOuBoca, intersecta } from "@/lib/video/layout-rosto";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const TEXTO = "Eu abri a clínica em dois mil e dezenove e contratei três recepcionistas antes de ter processo. Perdi 30 mil reais no primeiro ano. Por que ninguém avisa isso para quem está começando? Hoje eu escrevo o passo a passo antes de contratar qualquer pessoa nova e a rotina da Clínica Aurora inteira ficou mais leve para todo mundo que trabalha comigo aqui.";
const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 2000 + indice * 420, fim_ms: 2000 + indice * 420 + 380 }));
const fala = TEXTO;
const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const sempre = (r: RostoEmPixels): RostosNoFinal[] => Array.from({ length: 200 }, (_, k) => ({ t_ms: k * 250, rostos: [r] }));
const MARCA = { cor: "#FF4A1C", fonte: "Montserrat" };

describe("elementosDeNumero (código, sem IA)", () => {
  it("número com unidade vira 'número que sobe' com só os dígitos da fala; ano e número por extenso não", () => {
    const r = elementosDeNumero(palavras);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ modelo: "numero_sobe", valor: "30", unidade: "mil reais" });
  });
});

describe("validarPedido", () => {
  const ok = (p: Parameters<typeof validarPedido>[0]) => validarPedido(p, fala);
  it("comentário e busca: pergunta anônima curta; sem nome, sem @, sem número novo", () => {
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Mas como evitar isso?" })).not.toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "busca", texto: "como contratar sem processo?" })).not.toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Maria, isso funciona mesmo?" })).toBeNull(); // nome próprio que a fala não disse
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "@joao como faz?" })).toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Custa 500 reais?" })).toBeNull(); // número que a fala não disse
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Isso funciona." })).toBeNull(); // não é dúvida
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Mas como eu faço isso na minha loja de bairro com poucos clientes?" })).toBeNull(); // comprido
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "Veja https://x.com?" })).toBeNull();
  });
  it("nome que a própria fala disse pode aparecer", () => {
    expect(ok({ palavra_indice: 3, modelo: "comentarios", texto: "A Clínica Aurora mudou?" })).not.toBeNull();
  });
  it("pergunta, seta e gráfico não levam texto; ícone só da lista; check e notificação só com palavras da fala", () => {
    expect(ok({ palavra_indice: 3, modelo: "interrogacao" })).not.toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "interrogacao", texto: "oi" })?.texto).toBeUndefined();
    expect(ok({ palavra_indice: 3, modelo: "icone", icone: "dinheiro" })).not.toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "icone", icone: "bomba" as never })).toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "check", texto: "rotina mais leve" })).not.toBeNull();
    expect(ok({ palavra_indice: 3, modelo: "check", texto: "resultado garantido" })).toBeNull(); // promessa que a fala não fez
    expect(ok({ palavra_indice: 3, modelo: "notificacao", texto: "passo a passo" })).not.toBeNull();
  });
  it("modelo fora da lista sai", () => {
    expect(ok({ palavra_indice: 3, modelo: "video" as never })).toBeNull();
  });
});

describe("planejarElementos", () => {
  const llm = (resposta: unknown): LLM & { pedidos: string[] } => {
    const pedidos: string[] = [];
    return { nome: "claude:claude-haiku-4-5", pedidos, gerar: async (_s, p) => { pedidos.push(p); return JSON.stringify(resposta); } };
  };
  const base = { palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000, insercoes: [] as Insercao[], rostos: sempre(CENTRAL), marca: MARCA, estilo: "marca" as const };
  it("o pedido ao modelo diz as regras: dúvida anônima, sem nome nem foto, sem número novo, sem cliente inventado", () => {
    const p = promptDosElementos({ palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000 });
    expect(p).toMatch(/anônima/);
    expect(p).toMatch(/sem nome/);
    expect(p).toMatch(/depoimento/);
    expect(p).toMatch(/nenhum número que a fala não disse/);
  });
  it("junta o número (código) e os pedidos válidos do modelo; recusa os inválidos; nada se sobrepõe no tempo", async () => {
    const m = llm({ elementos: [{ palavra_indice: 24, modelo: "interrogacao" }, { palavra_indice: 45, modelo: "comentarios", texto: "Mas como evitar isso?" }, { palavra_indice: 46, modelo: "comentarios", texto: "Maria, funciona?" }] });
    const r = await planejarElementos({ ...base, llm: m });
    expect(r.elementos.map((e) => e.elemento.modelo)).toContain("numero_sobe");
    expect(r.elementos.some((e) => e.elemento.texto?.includes("Maria"))).toBe(false);
    r.elementos.slice(1).forEach((e, k) => expect(e.ini_ms).toBeGreaterThanOrEqual(r.elementos[k].fim_ms));
    expect(m.pedidos).toHaveLength(1);
  });
  it("nunca cobre olhos nem boca (rosto centralizado: só a faixa acima da cabeça)", async () => {
    const r = await planejarElementos({ ...base, llm: llm({ elementos: [{ palavra_indice: 24, modelo: "comentarios", texto: "Mas como evitar isso?" }, { palavra_indice: 60, modelo: "busca", texto: "como contratar sem processo?" }] }) });
    for (const e of r.elementos) {
      expect(cobreOlhosOuBoca([e.rect], [CENTRAL])).toBe(false);
      expect(e.rect.y).toBeGreaterThanOrEqual(220);
      expect(e.rect.y + e.rect.h).toBeLessThanOrEqual(CENTRAL.rosto.y);
    }
  });
  it("sem espaço livre para elemento grande, ele sai (nada de cobrir o rosto); ? e ícone pequenos podem ir ao canto", async () => {
    const PERTO: RostoEmPixels = { rosto: { x: 140, y: 380, w: 800, h: 800 }, olhos: { x: 200, y: 520, w: 680, h: 200 }, boca: { x: 400, y: 960, w: 280, h: 140 } };
    const r = await planejarElementos({ ...base, rostos: sempre(PERTO), llm: llm({ elementos: [{ palavra_indice: 24, modelo: "comentarios", texto: "Mas como evitar isso?" }] }) });
    expect(r.elementos.every((e) => e.elemento.modelo !== "comentarios")).toBe(true);
    for (const e of r.elementos) expect(cobreOlhosOuBoca([e.rect], [PERTO])).toBe(false);
  });
  it("sobre uma imagem em tela cheia o elemento entra por cima (decisão do Bruno, 11/10: a pessoa nem aparece) e vem marcado sobre_imagem", async () => {
    const cheia: Insercao = { ini_ms: 6000, fim_ms: 9000, palavra_indice: 10, palavra: "x", categoria: "outro", mostra: "x", fonte: { tipo: "ia", pedido: "x" }, cobertura: "tela_cheia", movimento: "zoom-lento" };
    const r = await planejarElementos({ ...base, insercoes: [cheia], llm: llm({ elementos: [{ palavra_indice: 11, modelo: "interrogacao" }] }) });
    const q = r.elementos.find((e) => e.elemento.modelo === "interrogacao");
    expect(q?.sobre_imagem).toBe(true);
    expect(q!.ini_ms).toBeGreaterThanOrEqual(6000);
  });
  it("imagem curta: o elemento começa sobre ela e segue sobre a pessoa, sem tocar olhos e boca; o que cabe inteiro na imagem termina junto com ela", async () => {
    const cheia = (ini_ms: number, fim_ms: number): Insercao => ({ ini_ms, fim_ms, palavra_indice: 1, palavra: "x", categoria: "outro", mostra: "x", fonte: { tipo: "ia", pedido: "x" }, cobertura: "tela_cheia", movimento: "zoom-lento" });
    const a = await planejarElementos({ ...base, insercoes: [cheia(15_800, 18_300)], llm: llm({ elementos: [{ palavra_indice: 34, modelo: "interrogacao" }] }) });
    const q = a.elementos.find((e) => e.elemento.modelo === "interrogacao");
    expect(q, JSON.stringify(a.descartados)).toBeDefined();
    expect(q!.fim_ms).toBeLessThanOrEqual(18_300);
    const b = await planejarElementos({ ...base, insercoes: [cheia(15_800, 17_000)], llm: llm({ elementos: [{ palavra_indice: 34, modelo: "interrogacao" }] }) });
    const q2 = b.elementos.find((e) => e.elemento.modelo === "interrogacao");
    expect(q2).toBeDefined();
    for (const e of b.elementos) expect(cobreOlhosOuBoca([e.rect], [CENTRAL])).toBe(false);
  });
  it("sem modelo (ou modelo fora do ar) o número do código ainda entra", async () => {
    const r = await planejarElementos({ ...base, llm: null });
    expect(r.elementos.map((e) => e.elemento.modelo)).toEqual(["numero_sobe"]);
    const ruim: LLM = { nome: "x", gerar: async () => { throw new Error("fora"); } };
    expect((await planejarElementos({ ...base, llm: ruim })).elementos).toHaveLength(1);
  });
  it("estilo e rect saem prontos para a tarefa (rect inteiro, dentro do quadro)", async () => {
    const r = await planejarElementos({ ...base, llm: llm({ elementos: [{ palavra_indice: 45, modelo: "icone", icone: "dinheiro" }] }) });
    for (const e of r.elementos) {
      expect(e.estilo).toBe("marca");
      expect(Number.isInteger(e.rect.x) && Number.isInteger(e.rect.y)).toBe(true);
      expect(e.rect.x + e.rect.w).toBeLessThanOrEqual(1080);
    }
  });
  it("densidade: no máximo 8 por minuto", async () => {
    const muitos = { elementos: Array.from({ length: 40 }, (_, k) => ({ palavra_indice: 5 + k, modelo: "interrogacao" })) };
    const r = await planejarElementos({ ...base, duracaoFinalMs: 30_000, llm: llm(muitos) });
    expect(r.elementos.length).toBeLessThanOrEqual(5);
    for (const e of r.elementos) expect(intersecta(e.rect, { x: 0, y: 0, w: 0, h: 0 })).toBe(false);
  });
});

describe("elementos pela curva da narrativa (banca 3 do Bruno)", () => {
  const llmMuitos = (): LLM => {
    const lista = Array.from({ length: 17 }, (_, k) => ({ palavra_indice: 6 + k * 12, modelo: k % 2 ? "interrogacao" : "seta" }));
    return { nome: "fake", gerar: async () => JSON.stringify({ elementos: lista }) };
  };
  const longa: PalavraFinal[] = Array.from({ length: 220 }, (_, i) => ({ indice: i, texto: `palavra${i}`, ini_ms: 500 + i * 500, fim_ms: 500 + i * 500 + 400 }));
  const base = { palavras: longa, duracaoFinalMs: 100_000, fimGanchoMs: 3000, insercoes: [] as Insercao[], rostos: sempre(CENTRAL), marca: MARCA, estilo: "marca" as const };
  it("a meta por momento sai da curva dos virais vezes a escala (2): contexto, virada, prova e fecho; o gancho fica sem elemento", () => {
    expect(ESCALA_ELEMENTOS).toBe(2);
    const m = (k: Parameters<typeof metaDeElementosDoMomento>[0]) => metaDeElementosDoMomento(k, 100_000, 3000);
    expect([m("gancho"), m("contexto"), m("virada"), m("prova"), m("fecho")]).toEqual([0, 2, 3, 1, 2]);
    expect(m("gancho")).toBe(0);
    expect(m("fecho")).toBeGreaterThanOrEqual(m("prova"));
  });
  it("o plano de elementos respeita a meta de cada momento, e nada começa no gancho", async () => {
    const r = await planejarElementos({ ...base, llm: llmMuitos() });
    const por: Record<string, number> = { gancho: 0, contexto: 0, virada: 0, prova: 0, fecho: 0 };
    for (const e of r.elementos) por[momentoDaNarrativa(e.ini_ms, base.duracaoFinalMs, base.fimGanchoMs)]++;
    expect(por.gancho).toBe(0);
    for (const k of ["contexto", "virada", "prova", "fecho"] as const) expect(por[k]).toBeLessThanOrEqual(metaDeElementosDoMomento(k, base.duracaoFinalMs, base.fimGanchoMs));
    expect(r.elementos.length).toBeGreaterThanOrEqual(5);
    expect(r.descartados.some((d) => d.motivo === "acima_da_meta")).toBe(true);
  });
  it("o pedido ao modelo traz a meta de cada momento", () => {
    const p = promptDosElementos({ palavras: longa, duracaoFinalMs: 100_000, fimGanchoMs: 3000 });
    expect(p).toMatch(/contexto/);
    expect(p).toMatch(/fecho/);
  });
});
