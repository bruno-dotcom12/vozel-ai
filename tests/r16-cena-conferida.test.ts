// Rodada 16, Fase 2 (Vitral, item 2): a foto mostra a cena da lâmina. O juiz da 15C pegou mãos numa mesa no lugar do
// cachorro latindo, uma mulher no ônibus e um mecânico onde o texto falava de extrato, e fotos «com acabamento limpo e
// posado, cara de foto de IA realista». A conferência agora sabe o que a lâmina diz e recusa as duas coisas; a segunda
// chance pede o conserto certo; o prompt da imagem põe o assunto da cena como herói.
import { describe, expect, it, vi } from "vitest";
import {
  SISTEMA_CONFERIR,
  SISTEMA_CONFERIR_COM_GENTE,
  conferirImagem,
  pedidoDaConferencia,
  pedidoDaSegundaChance,
  recusaVale,
} from "@/lib/imagem/conferir";
import { HEROI_DA_CENA_EN, REGRAS_DA_CENA, poseDeEstudio, problemasDeCena } from "@/lib/imagem/cena";
import { lerCenas } from "@/lib/imagem/dna";
import { criarImagemDoPost, criarImagensDoPost, laminaParaConferir } from "@/lib/imagem";
import { DEMOS } from "@/lib/engine/demo";
import type { LLM } from "@/lib/llm";

const conferidor = (...respostas: string[]) => {
  const fila = [...respostas];
  return { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async () => fila.shift() ?? '{"ok": true, "motivo": ""}') } as unknown as LLM & { gerarComAnexos: ReturnType<typeof vi.fn> };
};
const LAMINA = { texto: "O Thor late para o interfone. Toda vez.", cena: "Candid phone photo: a medium-sized dog barking at the apartment intercom by the front door." };
const JPEG = Buffer.from("x");

describe("a conferência sabe o que a lâmina diz", () => {
  it("o pedido leva o texto e a cena; o sistema fica fixo (o mesmo em toda chamada)", async () => {
    const c = conferidor();
    await conferirImagem(JPEG, c, { comGente: true, lamina: LAMINA });
    const [sistema, pedido] = c.gerarComAnexos.mock.calls[0];
    expect(sistema).toBe(SISTEMA_CONFERIR_COM_GENTE);
    expect(pedido).toContain("A lâmina diz: «O Thor late para o interfone. Toda vez.»");
    expect(pedido).toContain("barking at the apartment intercom");
    expect(pedidoDaConferencia(null)).toBe("Confira esta imagem.");
    for (const s of [SISTEMA_CONFERIR, SISTEMA_CONFERIR_COM_GENTE]) {
      expect(s).toMatch(/"mostra_a_cena"/);
      expect(s).toMatch(/"cara_de_ia"/);
      expect(s).not.toMatch(/cachorr|interfone|mec[aâ]nic|extrato/i); // princípio geral, sem o caso
    }
  });

  it("a foto que mostra outra coisa reprova pela cena, mesmo que o motivo fale só de mãos", async () => {
    const r = await conferirImagem(JPEG, conferidor('{"ok": false, "motivo": "mãos sobre uma mesa, sem cachorro", "mostra_a_cena": false, "cara_de_ia": false}'), { comGente: true, lamina: LAMINA });
    expect(r).toEqual({ ok: false, motivo: "mãos sobre uma mesa, sem cachorro", defeito: "cena" });
    // Sem a lâmina na mensagem, o campo da cena não vale (ninguém disse qual era a cena).
    expect(await conferirImagem(JPEG, conferidor('{"ok": true, "motivo": "", "mostra_a_cena": false}'))).toEqual({ ok: true, motivo: "" });
  });

  it("auditoria curta, B3: o campo decide a cena; detalhe no motivo não reabre a recusa (postura, rosto permitido, menção negada)", async () => {
    const resp = (motivo: string, extra = '"mostra_a_cena": true, "cara_de_ia": false') => conferidor(`{"ok": false, "motivo": "${motivo}", ${extra}}`);
    // Com gente: de frente em vez de costas e o rosto no lugar das mãos são detalhe (o rosto anônimo é permitido).
    expect(await conferirImagem(JPEG, resp("mostra a pessoa de frente em vez de costas"), { comGente: true, lamina: LAMINA })).toEqual({ ok: true, motivo: "" });
    expect(await conferirImagem(JPEG, resp("rosto em close no lugar das mãos"), { comGente: true, lamina: LAMINA })).toEqual({ ok: true, motivo: "" });
    // Sem gente (lâmina sem rosto), o rosto segue reprovando.
    expect(await conferirImagem(JPEG, resp("rosto em close no lugar das mãos"), { lamina: LAMINA })).toMatchObject({ ok: false });
    // A menção negada de texto não é texto.
    expect(await conferirImagem(JPEG, resp("não mostra texto, mas o cachorro está de lado"), { comGente: true, lamina: LAMINA })).toEqual({ ok: true, motivo: "" });
    // O motivo sozinho, sem o campo, não reabre: o campo mostra_a_cena é quem decide a cena.
    expect(recusaVale("mostra mãos numa mesa em vez do cachorro latindo", true)).toBe(false);
    expect(await conferirImagem(JPEG, conferidor('{"ok": false, "motivo": "mãos numa mesa em vez do cachorro latindo"}'), { comGente: true, lamina: LAMINA })).toEqual({ ok: true, motivo: "" });
    // O que o critério já aprovava continua aprovado (pessoa de costas sem rosto, bicho, mãos).
    expect(recusaVale("pessoa de costas, rosto não mostrado")).toBe(false);
    expect(recusaVale("mãos humanas visíveis")).toBe(false);
    expect(recusaVale("rosto do cachorro em close")).toBe(false);
  });

  it("auditoria curta, B3: texto ou logo vem antes da cena; a segunda chance pede zero letras", async () => {
    const r = await conferirImagem(JPEG, conferidor('{"ok": false, "motivo": "placa legível na parede e não mostra o cachorro", "mostra_a_cena": false, "cara_de_ia": true}'), { comGente: true, lamina: LAMINA });
    expect(r).toEqual({ ok: false, motivo: "placa legível na parede e não mostra o cachorro" });
    expect(pedidoDaSegundaChance(r)).toMatch(/zero letters/);
    // Criança também vem antes de tudo.
    expect(await conferirImagem(JPEG, conferidor('{"ok": false, "motivo": "uma criança no colo", "mostra_a_cena": false}'), { comGente: true, lamina: LAMINA })).toEqual({ ok: false, motivo: "uma criança no colo" });
  });

  it("cara de IA ou de banco de imagem reprova, com o defeito para a segunda chance", async () => {
    const r = await conferirImagem(JPEG, conferidor('{"ok": false, "motivo": "pele lisa de plástico e luz de propaganda", "mostra_a_cena": true, "cara_de_ia": true}'), { comGente: true, lamina: LAMINA });
    expect(r).toEqual({ ok: false, motivo: "pele lisa de plástico e luz de propaganda", defeito: "ia" });
    expect(recusaVale("tudo limpo demais, acabamento de imagem gerada", true)).toBe(true);
  });

  it("a segunda chance pede o conserto do defeito: a cena, o acabamento ou o texto", () => {
    expect(pedidoDaSegundaChance({ ok: false, motivo: "mãos numa mesa", defeito: "cena" })).toMatch(/did not show what this slide is about \(mãos numa mesa\).*hero/);
    expect(pedidoDaSegundaChance({ ok: false, motivo: "pele de plástico", defeito: "ia" })).toMatch(/AI render or a stock photo.*imperfect phone snapshot/);
    expect(pedidoDaSegundaChance({ ok: false, motivo: "letras na placa" })).toMatch(/showed letras na placa.*zero letters/);
  });

  it("a cena escrita e o prompt da imagem põem o assunto da lâmina como herói, sem substituto genérico", () => {
    expect(REGRAS_DA_CENA).toMatch(/é o herói da foto/);
    expect(HEROI_DA_CENA_EN).toMatch(/hero of the frame/);
    expect(laminaParaConferir({ titulo: "O Thor late", texto: "Toda vez." }, "c")).toEqual({ texto: "O Thor late. Toda vez.", cena: "c" });
    expect(laminaParaConferir(undefined, "c", "o gancho").texto).toBe("o gancho");
  });
});

describe("a cena com gente do escritor não cai no filtro (R16, item 1)", () => {
  it("«not posing» é o contrário da pose; «posing for the camera» segue recusado", () => {
    expect(problemasDeCena("a woman in her 40s caught mid-moment, not posing, at the shop counter")).toEqual([]);
    expect(problemasDeCena("a man never posing, leaning on the counter")).toEqual([]);
    expect(problemasDeCena("a woman posing at the counter")).toContain("gente sorrindo para a câmera");
    expect(poseDeEstudio("a man, not posing for the camera, at the counter")).toEqual([]);
    expect(poseDeEstudio("a man posing for the camera")).toEqual(["posing for the camera"]);
  });

  it("o escritor sabe que celular, planilha e boleto derrubam a cena, e o que mostrar no lugar", () => {
    expect(REGRAS_DA_CENA).toMatch(/Nunca cite na cena celular.*planilha.*a cena que cita um deles é descartada/);
    expect(REGRAS_DA_CENA).toMatch(/mensagem, conta, extrato ou cobrança, mostre a pessoa e o momento em volta/);
    // A cena da primeira volta da amostra (celular na mão) continua descartada; a da segunda (sem celular), aceita.
    const resposta = (fazendo: string) => JSON.stringify({ cenas: [{ i: 1, quem: "a Brazilian man in his 40s, seen from the side", onde: "a small auto repair shop in Recife", fazendo, luz: "cold ceiling light", angulo: "chest height" }] });
    expect(lerCenas(resposta("staring at his phone screen, thumb hovering over a message")).size).toBe(0);
    expect(lerCenas(resposta("leaning on the counter, rubbing his neck, not posing, putting off the conversation")).size).toBe(1);
  });
});

describe("a capa sem DNA: a segunda chance também é conferida (B3)", () => {
  const entrada = { post: { id: "capa-b3", gancho: "O Thor late para o interfone", slides: [{ titulo: "O Thor late para o interfone", texto: "" }], template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" }, brand: { nome: "Patamansa", dominio: "patamansa.com.br", paleta: DEMOS[0].brand.paleta } } as never;
  const deps = (c: LLM, prompts: string[], subidas: string[]) => ({
    armazenamento: { urlPublica: (x: string) => `https://cdn/${x}`, existe: async () => false, subir: async (x: string) => void subidas.push(x) },
    chaveOpenAI: "sk", reserva: null, llm: null, conferidor: c,
    geradores: { openai: (async (prompt: string) => (prompts.push(prompt), { bytes: Buffer.from(`img${prompts.length}`), tipo: "image/jpeg" })) as never },
  });

  it("letra legível duas vezes: a capa não é gravada (erro para Gerar outra), e a segunda pediu zero letras", async () => {
    const c = conferidor('{"ok": false, "motivo": "letras legíveis na placa"}', '{"ok": false, "motivo": "número na porta"}');
    const prompts: string[] = [];
    const subidas: string[] = [];
    await expect(criarImagemDoPost(entrada, deps(c, prompts, subidas))).rejects.toMatchObject({ status: 502 });
    expect(c.gerarComAnexos).toHaveBeenCalledTimes(2);
    expect(prompts[1]).toMatch(/zero letters/);
    expect(subidas).toEqual([]);
  });

  it("a segunda passa: ela é a capa gravada", async () => {
    const c = conferidor('{"ok": false, "motivo": "letras legíveis na placa"}', '{"ok": true, "motivo": ""}');
    const prompts: string[] = [];
    const subidas: string[] = [];
    const r = await criarImagemDoPost(entrada, deps(c, prompts, subidas));
    expect(c.gerarComAnexos).toHaveBeenCalledTimes(2);
    expect(subidas).toHaveLength(1);
    expect(r.cache).toBe(false);
  });

  it("a segunda erra só a cena ou o acabamento (sem texto): ela fica, melhor que capa nenhuma", async () => {
    const c = conferidor('{"ok": false, "motivo": "letras na placa"}', '{"ok": false, "motivo": "mãos na mesa", "mostra_a_cena": false}');
    const subidas: string[] = [];
    await criarImagemDoPost(entrada, deps(c, [], subidas));
    expect(subidas).toHaveLength(1);
  });
});

describe("de ponta a ponta: a lâmina recusada pela cena volta com o pedido certo", () => {
  it("criarImagensDoPost confere com o texto de cada lâmina e refaz pedindo a cena", async () => {
    const slides = [
      { titulo: "O Thor late para o interfone", texto: "Toda vez que alguém chega." },
      { titulo: "O vizinho reclamou", texto: "Bilhete na porta." },
      { titulo: "Manda para quem tem um Thor", texto: "" },
    ];
    const post = { id: "r16-cena", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never;
    const subidas: string[] = [];
    const arm = { urlPublica: (c: string) => `https://cdn/${c}`, existe: async () => false, subir: async (c: string) => void subidas.push(c) };
    const prompts: string[] = [];
    const openai = vi.fn(async (prompt: string) => (prompts.push(prompt), { bytes: Buffer.from("img"), tipo: "image/jpeg" }));
    // A capa passa; a lâmina 1 sai com mãos numa mesa e é recusada pela cena; a segunda tentativa passa.
    const c = { nome: "c", gerar: vi.fn(), gerarComAnexos: vi.fn(async (_s: string, pedido: string) => (pedido.includes("O vizinho reclamou") && c.gerarComAnexos.mock.calls.filter((k) => String(k[1]).includes("O vizinho reclamou")).length === 1 ? '{"ok": false, "motivo": "mãos sobre a mesa", "mostra_a_cena": false}' : '{"ok": true, "motivo": ""}')) };
    const r = await criarImagensDoPost({ post, brand: { nome: "Patamansa", dominio: "patamansa.com.br", paleta: DEMOS[0].brand.paleta } } as never, {
      armazenamento: arm, chaveOpenAI: "sk", reserva: null, llm: null, conferidor: c as unknown as LLM, geradores: { openai: openai as never },
    });
    const pedidos = c.gerarComAnexos.mock.calls.map((k) => String(k[1]));
    expect(pedidos.some((p) => p.includes("A lâmina diz: «O Thor late para o interfone. Toda vez que alguém chega.»"))).toBe(true);
    expect(pedidos.filter((p) => p.includes("O vizinho reclamou"))).toHaveLength(2);
    expect(prompts.some((p) => p.includes("did not show what this slide is about (mãos sobre a mesa)"))).toBe(true);
    expect(prompts.every((p) => p.includes(HEROI_DA_CENA_EN))).toBe(true);
    expect(Object.keys(r.fotos_laminas).sort()).toEqual(["0", "1"]);
  });
});
