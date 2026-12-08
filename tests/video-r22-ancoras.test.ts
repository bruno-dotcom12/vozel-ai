// Rodada 22, banca 5: o apoio visual ancorado na palavra (Whisper), literal à fala, elemento primeiro para número/lista/negação/conceito e imagem só se a visão confirmar.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { ClipeDeBanco } from "@/lib/video/broll/banco-videos";
import { acharTrecho, limpaCena, palavraPrincipal, promptDeImagens, consultasDasAncoras, elementoDaAncora, elementoDeReserva, lerAncoras, metaDeAncoras, promptDasAncoras, resolverImagens, type Ancora } from "@/lib/video/broll/ancoras";
import { elementoDeTela, validarElemento } from "@/lib/video/broll/elementos";
import { planejarElementos, type PedidoDeElemento } from "@/lib/video/broll/planejador-elementos";
import type { PalavraFinal } from "@/lib/video/legenda";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";

const TEXTO = "Eu tinha uma máquina de café velha e achava impossível crescer. Depois comprei três coisas: preço qualidade prazo. Perdi 30 mil reais no primeiro ano. Hoje meu perfil ajuda quem começa";
const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 2500 + indice * 450, fim_ms: 2500 + indice * 450 + 400 }));
const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const rostos: RostosNoFinal[] = Array.from({ length: 200 }, (_, k) => ({ t_ms: k * 250, rostos: [CENTRAL] }));
const json = (ancoras: unknown[]) => JSON.stringify({ ancoras });
const idx = (w: string) => palavras.findIndex((p) => p.texto.toLowerCase().startsWith(w));

describe("acharTrecho", () => {
  it("devolve o índice da PRIMEIRA palavra do trecho, perto do que o modelo disse; trecho que a fala não tem é null", () => {
    expect(acharTrecho("máquina de café", palavras, idx("máquina") + 2)).toBe(idx("máquina"));
    expect(acharTrecho("maquina de cafe", palavras, 0)).toBe(idx("máquina")); // sem acento
    expect(acharTrecho("máquina de leite", palavras, 0)).toBeNull();
    expect(acharTrecho("impossível", palavras, 60, 5)).toBeNull(); // longe demais do índice dito
  });
});

describe("lerAncoras", () => {
  const ler = (a: unknown[], ctx = {}) => lerAncoras(json(a), palavras, ctx);
  it("reancora no início da palavra do Whisper e guarda o tempo dela", () => {
    const r = ler([{ palavra_indice: idx("máquina") + 1, tipo: "objeto", literal: "máquina de café", consulta: "espresso machine pouring" }]);
    expect(r.ancoras).toHaveLength(1);
    expect(r.ancoras[0]).toMatchObject({ palavra_indice: idx("máquina"), ini_ms: palavras[idx("máquina")].ini_ms, consulta: "espresso machine pouring" });
  });
  it("recusa trecho que não é da fala, tipo desconhecido, palavra fraca e consulta de conceito, de pessoa ou fora do formato", () => {
    const r = ler([
      { palavra_indice: 3, tipo: "objeto", literal: "forno elétrico", consulta: "electric oven open" },
      { palavra_indice: 3, tipo: "emocao", literal: "café" },
      { palavra_indice: idx("primeiro"), tipo: "conceito", literal: "no" },
      { palavra_indice: idx("máquina"), tipo: "objeto", literal: "máquina de café", consulta: "business success" },
      { palavra_indice: idx("máquina"), tipo: "objeto", literal: "máquina de café", consulta: "woman smiling at coffee" },
      { palavra_indice: idx("máquina"), tipo: "objeto", literal: "máquina de café" },
    ]);
    expect(r.ancoras).toHaveLength(0);
    expect(r.recusadas.map((x) => x.motivo)).toEqual(["trecho_fora_da_fala", "tipo_desconhecido", "palavra_fraca", "consulta_generica", "consulta_invalida", "consulta_invalida"]);
  });
  it("negação e conceito aceitam um trecho curto e usam a palavra principal dele (nome próprio ou a mais longa)", () => {
    const r = ler([{ palavra_indice: idx("achava"), tipo: "negacao", literal: "achava impossível crescer" }, { palavra_indice: idx("perdi"), tipo: "conceito", literal: "Perdi 30 mil" }]);
    expect(r.ancoras).toHaveLength(2);
    expect(elementoDaAncora(r.ancoras[0])).toMatchObject({ modelo: "riscado", texto: "impossível" });
    expect(palavraPrincipal("o protocolo Menopausa Leve")).toBe("Menopausa");
    expect(palavraPrincipal("de um")).toBeNull();
  });
  it("lista e comparação só com itens que a fala disse; perfil só com dado do contexto; número precisa de dígito", () => {
    const r = ler([
      { palavra_indice: idx("preço"), tipo: "lista", literal: "preço qualidade prazo", itens: ["preço", "qualidade", "prazo"] },
      { palavra_indice: idx("preço"), tipo: "lista", literal: "preço qualidade prazo", itens: ["preço", "garantia"] },
      { palavra_indice: idx("meu"), tipo: "perfil", literal: "meu perfil" },
      { palavra_indice: idx("30"), tipo: "numero", literal: "mil reais" },
    ]);
    expect(r.ancoras.map((a) => a.tipo)).toEqual(["lista"]);
    expect(r.recusadas.map((x) => x.motivo)).toEqual(["itens_fora_da_fala", "sem_dado_no_contexto", "sem_digito"]);
    expect(ler([{ palavra_indice: idx("meu"), tipo: "perfil", literal: "meu perfil" }], { perfil: { nome: "Café Aurora" } }).ancoras).toHaveLength(1);
  });
  it("tipo cena exige consulta; a cena em inglês é validada (sem rosto); demonstrativo antes da palavra marca 'na câmera'", () => {
    const ok = ler([{ palavra_indice: idx("máquina"), tipo: "cena", literal: "máquina de café", consulta: "espresso machine pouring", cena: "a steaming espresso machine pouring coffee into a small cup on a counter" }]);
    expect(ok.ancoras[0]).toMatchObject({ tipo: "cena", cena: expect.stringContaining("espresso") });
    expect(ler([{ palavra_indice: idx("máquina"), tipo: "cena", literal: "máquina de café", consulta: "espresso machine pouring", cena: "a smiling woman face portrait holding coffee" }]).recusadas[0].motivo).toBe("cena_invalida");
    const comp: PalavraFinal[] = "olha esse livro aqui".split(" ").map((texto, indice) => ({ indice, texto, ini_ms: indice * 400, fim_ms: indice * 400 + 300 }));
    const r = lerAncoras(JSON.stringify({ ancoras: [{ palavra_indice: 2, tipo: "objeto", literal: "livro", consulta: "paperback book table" }] }), comp);
    expect(r.ancoras[0].na_camera).toBe(true);
  });
  it("resposta ilegível dá lista vazia, nunca erro", () => {
    expect(lerAncoras("não é json", palavras).ancoras).toEqual([]);
  });
});

describe("elementoDaAncora (tipo de fala → elemento)", () => {
  const base = { palavra_indice: 5, ini_ms: 1000 };
  it("negação vira palavra riscada, conceito palavra-chave, lista digitada, comparação antes/depois, virada tela cheia", () => {
    expect(elementoDaAncora({ ...base, tipo: "negacao", literal: "impossível" })).toMatchObject({ modelo: "riscado", texto: "impossível" });
    expect(elementoDaAncora({ ...base, tipo: "conceito", literal: "crescer rápido" })).toMatchObject({ modelo: "palavra_chave", texto: "crescer" });
    expect(elementoDaAncora({ ...base, tipo: "lista", literal: "a b", itens: ["preço", "prazo"] })).toMatchObject({ modelo: "lista" });
    expect(elementoDaAncora({ ...base, tipo: "comparacao", literal: "x", itens: ["antes", "depois"] })).toMatchObject({ modelo: "antes_depois" });
    expect(elementoDaAncora({ ...base, tipo: "virada", literal: "por que não você" })).toBeNull(); // banca 6: sem tela cheia de cor com frase
  });
  it("perfil usa só o dado do contexto; objeto e ação não são elemento; número é do código", () => {
    const a: Ancora = { ...base, tipo: "perfil", literal: "meu perfil" };
    expect(elementoDaAncora(a)).toBeNull();
    expect(elementoDaAncora(a, { perfil: { nome: "Café Aurora", seguidores: "12000" } })).toMatchObject({ modelo: "cartao", texto: "Café Aurora", valor: "12000", unidade: "seguidores" });
    expect(elementoDaAncora(a, { perfil: { nome: "Café Aurora" } })).not.toHaveProperty("valor");
    expect(elementoDaAncora({ ...base, tipo: "objeto", literal: "máquina", consulta: "espresso machine" })).toBeNull();
    expect(elementoDaAncora({ ...base, tipo: "numero", literal: "30 mil" })).toBeNull();
  });
  it("reserva do objeto: a palavra mais forte do trecho; trecho sem palavra de ideia fica sem elemento", () => {
    expect(elementoDeReserva({ ...base, tipo: "objeto", literal: "máquina de café" })).toMatchObject({ modelo: "palavra_chave", texto: "máquina" });
    expect(elementoDeReserva({ ...base, tipo: "objeto", literal: "o ar" })).toBeNull();
  });
});

describe("resolverImagens (a visão decide)", () => {
  const clipe = (id: string): ClipeDeBanco => ({ id, fonte: "pixabay", pagina: "", autor: "", licenca: "", duracao_s: 8, url_arquivo: "", tags: [], largura: 1080, altura: 1920 });
  const a: Ancora = { palavra_indice: 7, ini_ms: 5000, tipo: "objeto", literal: "máquina de café", consulta: "espresso machine pouring" };
  const visaoQue = (resposta: (n: number) => object): LLM => {
    let n = 0;
    return { nome: "fake", gerar: async () => "", gerarComAnexos: async () => JSON.stringify(resposta(n++)) };
  };
  const dep = (visao: LLM | null, ids: string[]) => ({ candidatos: () => ids.map(clipe), quadro: async () => Buffer.from("x"), visao });
  it("usa o primeiro clipe que a visão confirma (mostra e é específico), pulando o genérico", async () => {
    const v = visaoQue((n) => (n === 0 ? { mostra: true, especifica: false, o_que_ve: "café genérico" } : { mostra: true, especifica: true, o_que_ve: "máquina" }));
    const [r] = await resolverImagens([a], { ...dep(v, ["pixabay:1", "pixabay:2"]), exigirEspecifica: true });
    expect(r.via).toBe("banco");
    expect(r.escolha).toMatchObject({ palavra_indice: 7, fonte: { tipo: "biblioteca", midia_id: "pixabay:2" }, casa: 10 });
    expect(r.vistos).toHaveLength(2);
  });
  it("banca 6 (afrouxada): basta o quadro mostrar o literal; o genérico que mostra serve", async () => {
    const v = visaoQue(() => ({ mostra: true, especifica: false, o_que_ve: "café" }));
    const [r] = await resolverImagens([a], dep(v, ["pixabay:1", "pixabay:2"]));
    expect(r.via).toBe("banco");
    expect(r.escolha?.fonte).toMatchObject({ midia_id: "pixabay:1" });
  });
  it("a imagem de IA usa a cena da âncora (em inglês, sem rosto); a pessoa que mostra a coisa na câmera não ganha imagem", async () => {
    const v = visaoQue(() => ({ mostra: false, especifica: false, o_que_ve: "" }));
    const comCena: Ancora = { ...a, cena: "a steaming espresso machine pouring coffee into a small cup on a wooden counter, morning light" };
    const [r] = await resolverImagens([comCena, { ...a, palavra_indice: 9, na_camera: true }], dep(v, []));
    expect(r.escolha?.fonte).toMatchObject({ tipo: "ia", pedido: comCena.cena });
    expect((await resolverImagens([{ ...a, na_camera: true }], dep(v, []))).length).toBe(0);
  });
  it("nenhum clipe confirmado: cena de IA com o pedido da âncora (limitada), depois elemento de reserva, nunca imagem de conceito", async () => {
    const v = visaoQue(() => ({ mostra: false, especifica: false, o_que_ve: "outra coisa" }));
    const b: Ancora = { ...a, palavra_indice: 9, literal: "forno de lenha", consulta: "wood fired oven" };
    const rs = await resolverImagens([a, b], dep(v, ["pixabay:1"]), { iaMax: 1 });
    expect(rs.map((r) => r.via)).toEqual(["ia", "elemento"]);
    expect(rs[0].escolha?.fonte).toMatchObject({ tipo: "ia" });
    expect(rs[1].elemento).toMatchObject({ modelo: "palavra_chave" });
  });
  it("sem modelo de visão nada é aceito do banco", async () => {
    const [r] = await resolverImagens([a], dep(null, ["pixabay:1"]), { iaMax: 0 });
    expect(r.via).toBe("elemento");
  });
});

describe("consultas e prompt", () => {
  it("a busca usa só a consulta específica da âncora, por índice", () => {
    const m = consultasDasAncoras([{ palavra_indice: 7, ini_ms: 0, tipo: "objeto", literal: "x", consulta: "espresso machine" }, { palavra_indice: 9, ini_ms: 0, tipo: "negacao", literal: "nunca" }]);
    expect([...m]).toEqual([[7, ["espresso machine"]]]);
  });
  it("o prompt pede trecho copiado, proíbe conceito e só libera perfil com contexto", () => {
    const p = promptDasAncoras({ palavras, duracaoFinalMs: 40_000, fimGanchoMs: 3000 });
    expect(p).toContain("TRECHO COPIADO");
    expect(p).toContain("proibida");
    expect(p).toContain("não use o tipo \"perfil\"");
    expect(promptDasAncoras({ palavras, duracaoFinalMs: 40_000, fimGanchoMs: 3000, contexto: { perfil: { nome: "Café Aurora", seguidores: "12000" } } })).toContain("Café Aurora");
    expect(metaDeAncoras(60_000)).toBe(28);
  });
});

describe("modelos novos de elemento", () => {
  it("riscado, tela cheia e cartão validam e desenham o texto escapado", () => {
    expect(validarElemento({ modelo: "riscado", texto: "impossível" })).not.toBeNull();
    expect(validarElemento({ modelo: "riscado" })).toBeNull();
    expect(validarElemento({ modelo: "tela_cheia", texto: "x".repeat(61) })).toBeNull();
    expect(validarElemento({ modelo: "cartao", texto: "Café Aurora", valor: "12000", unidade: "seguidores" })).not.toBeNull();
    const r = elementoDeTela(0, { modelo: "riscado", texto: "<b>não</b>" }, { x: 160, y: 200, w: 760, h: 240 }, "app", 1, 1.8);
    expect(r.html).not.toContain("<b>");
    expect(r.tweens.join("")).toContain("strokeDashoffset");
    const c = elementoDeTela(1, { modelo: "cartao", texto: "Café Aurora", valor: "12000", unidade: "seguidores" }, { x: 90, y: 1300, w: 900, h: 300 }, "app", 3, 2.6);
    expect(c.html).toContain("Seguir");
    expect(c.tweens.join("")).toContain("toLocaleString");
    const t = elementoDeTela(2, { modelo: "tela_cheia", texto: "Por que não você?" }, { x: 0, y: 0, w: 1080, h: 1920 }, "marca", 5, 2.2);
    expect(t.tweens.join("")).toContain("clipPath");
  });
});

describe("planejarElementos com âncoras (banca 5)", () => {
  const base = { palavras, duracaoFinalMs: 40_000, fimGanchoMs: 3000, insercoes: [], rostos, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "app" as const, llm: null };
  const pedido = (palavra: string, extra: Omit<PedidoDeElemento, "palavra_indice">): PedidoDeElemento => ({ palavra_indice: idx(palavra), ...extra });
  it("ancora no início da palavra, mais elementos que a cota do modelo e sem chamar o modelo genérico", async () => {
    const llm: LLM = { nome: "nao-deve-ser-chamado", gerar: async () => { throw new Error("chamou"); } };
    const r = await planejarElementos({ ...base, llm, soAncoras: true, ancoras: [pedido("achava", { modelo: "riscado", texto: "ERRADO" }), pedido("preço", { modelo: "lista", itens: ["preço", "qualidade", "prazo"] }), pedido("crescer", { modelo: "palavra_chave", texto: "crescer" })] });
    expect(r.elementos.map((e) => e.elemento.modelo)).toContain("riscado");
    expect(r.elementos.some((e) => e.elemento.modelo === "lista")).toBe(false); // com a caixa ampliada só sobra uma faixa de ~220 px: a lista não cabe legível (sem lugar ou fonte < 44 px)
    expect(r.descartados.some((d) => d.motivo === "sem_espaco_livre" || d.motivo.startsWith("formatacao:"))).toBe(true);
    const ri = r.elementos.find((e) => e.elemento.modelo === "riscado")!;
    expect(ri.ini_ms).toBeGreaterThanOrEqual(palavras[idx("achava")].ini_ms - 100 - 1);
    expect(ri.ini_ms).toBeLessThanOrEqual(palavras[idx("achava")].ini_ms);
  });
  it("tela cheia ocupa o quadro inteiro, na cor da marca, e não entra sobre imagem em tela cheia", async () => {
    const ancoras = [pedido("hoje", { modelo: "tela_cheia", texto: "meu perfil ajuda quem começa" })];
    const padrao = await planejarElementos({ ...base, soAncoras: true, ancoras });
    expect(padrao.elementos.some((e) => e.elemento.modelo === "tela_cheia")).toBe(false);
    expect(padrao.descartados.map((d) => d.motivo)).toContain("tela_cheia_de_cor_fora");
    const livre = await planejarElementos({ ...base, soAncoras: true, telaCheiaDeCor: true, ancoras });
    expect(livre.elementos.find((e) => e.elemento.modelo === "tela_cheia")).toMatchObject({ estilo: "marca", rect: { x: 0, y: 0, w: 1080, h: 1920 } });
    const w = palavras[idx("hoje")];
    const sobre = await planejarElementos({ ...base, soAncoras: true, telaCheiaDeCor: true, ancoras, insercoes: [{ ini_ms: w.ini_ms - 200, fim_ms: w.ini_ms + 1500, palavra_indice: 0, palavra: "x", categoria: "outro", mostra: "x", fonte: { tipo: "ia", pedido: "x" }, cobertura: "tela_cheia", movimento: "nenhum" }] });
    expect(sobre.elementos.some((e) => e.elemento.modelo === "tela_cheia")).toBe(false);
    expect(sobre.descartados.map((d) => d.motivo)).toContain("tela_cheia_perto");
  });
  it("palavras coladas: o elemento anterior cede o final em vez de o novo ser descartado", async () => {
    const r = await planejarElementos({ ...base, soAncoras: true, ancoras: [pedido("achava", { modelo: "palavra_chave", texto: "errado" }), pedido("impossível", { modelo: "riscado", texto: "nunca" })] });
    expect(r.elementos).toHaveLength(2);
    expect(r.elementos[0].fim_ms).toBeLessThanOrEqual(r.elementos[1].ini_ms - 300 + 1);
  });
  it("modo A: sem espaço ao lado do rosto, o elemento ganha o quadro inteiro na cor da marca (corte seco), com limite de tempo e distância entre telas cheias", async () => {
    const grande: RostoEmPixels = { rosto: { x: 40, y: 300, w: 1000, h: 1100 }, olhos: { x: 120, y: 450, w: 840, h: 260 }, boca: { x: 330, y: 1100, w: 420, h: 170 } };
    const todos: RostosNoFinal[] = Array.from({ length: 200 }, (_, k) => ({ t_ms: k * 250, rostos: [grande] }));
    const a = [pedido("impossível", { modelo: "riscado", texto: "impossível" }), pedido("crescer", { modelo: "palavra_chave", texto: "crescer" })];
    const sem = await planejarElementos({ ...base, rostos: todos, soAncoras: true, ancoras: a });
    expect(sem.descartados.map((d) => d.motivo)).toContain("sem_espaco_livre");
    const com = await planejarElementos({ ...base, rostos: todos, soAncoras: true, fundoCheio: true, ancoras: a });
    const f = com.elementos.filter((e) => e.fundo_cheio);
    expect(f.length).toBeGreaterThanOrEqual(1);
    expect(f[0]).toMatchObject({ estilo: "marca", rect: { x: 0, y: 0, w: 1080, h: 1920 } });
    expect(f.reduce((s, e) => s + e.fim_ms - e.ini_ms, 0)).toBeLessThanOrEqual(0.3 * 40_000);
    const html = elementoDeTela(0, f[0].elemento, f[0].rect, f[0].estilo, 3, 2, undefined, false, true);
    expect(html.html).toContain("fundo");
    expect(html.tweens.join("")).toContain("opacity");
  });
  it("modo B: não procura lugar (os cartões vão para o terço de cima depois)", async () => {
    const r = await planejarElementos({ ...base, soAncoras: true, modoB: true, ancoras: [pedido("impossível", { modelo: "riscado", texto: "nunca" })] });
    expect(r.elementos.some((e) => e.elemento.modelo === "riscado")).toBe(true);
  });
});

describe("banca 6: âncoras só de imagem e cena sem pessoa", () => {
  it("'no people visible' e o possessivo de profissão não derrubam a cena; rosto de verdade continua barrado", () => {
    expect(limpaCena("a white doctor's desk with a stethoscope, no people visible")).toBe("a white the desk with a stethoscope,");
    const ok = lerAncoras(JSON.stringify({ ancoras: [{ palavra_indice: 4, tipo: "cena", literal: "máquina de café", consulta: "doctor desk stethoscope", cena: "a white doctor's desk with a stethoscope and a clipboard, soft daylight, no people visible" }] }), palavras);
    expect(ok.ancoras).toHaveLength(1);
    const ruim = lerAncoras(JSON.stringify({ ancoras: [{ palavra_indice: 4, tipo: "cena", literal: "máquina de café", consulta: "doctor desk stethoscope", cena: "a smiling doctor face looking at the camera in a clinic" }] }), palavras);
    expect(ruim.ancoras).toHaveLength(0);
  });
  it("o prompt de imagens pede cobertura de todas as frases, cena em inglês sem rosto e proíbe conceito e o que a câmera já mostra", () => {
    const p = promptDeImagens({ palavras, duracaoFinalMs: 60_000, fimGanchoMs: 3000, perfil: "ui digitada" });
    expect(p).toMatch(/ao menos 20 âncoras/);
    expect(p).toMatch(/TODAS as frases/);
    expect(p).toMatch(/sem rosto/);
    expect(p).toMatch(/MOSTRA a coisa na câmera/);
    expect(p).toContain("ui digitada");
  });
});

describe("conferirSemRosto (imagem de IA da banca 6)", () => {
  it("aceita só sem rosto e sem texto; sem modelo de visão ou erro, recusa", async () => {
    const { conferirSemRosto } = await import("@/lib/video/broll/ancoras");
    const v = (r: object): LLM => ({ nome: "f", gerar: async () => "", gerarComAnexos: async () => JSON.stringify(r) });
    expect((await conferirSemRosto({ llm: v({ rosto: false, texto_ou_logo: false, o_que_ve: "mesa" }), quadro: Buffer.from("x") })).ok).toBe(true);
    expect((await conferirSemRosto({ llm: v({ rosto: true, texto_ou_logo: false, o_que_ve: "mulher" }), quadro: Buffer.from("x") })).ok).toBe(false);
    expect((await conferirSemRosto({ llm: v({ rosto: false, texto_ou_logo: true, o_que_ve: "logo" }), quadro: Buffer.from("x") })).ok).toBe(false);
    expect((await conferirSemRosto({ llm: null, quadro: Buffer.from("x") })).ok).toBe(false);
  });
});
