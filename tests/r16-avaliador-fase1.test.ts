// Rodada 16 (Fase 1, Prisma): as perguntas novas da constituição v2 (história completa, chamada que vende, alvo do
// humor) e o portão do humor com citação. Tudo puro, sem rede.
import { describe, expect, it } from "vitest";
import { notasDasRespostas, PERGUNTAS, perguntasDaForma, type RespostaModelo } from "@/lib/qualidade/avaliador/perguntas";
import { RUBRICA, blocoDaForma } from "@/lib/qualidade/avaliador/subjetivo";
import { PESOS } from "@/lib/qualidade/avaliador/tipos";

const todas = (r: RespostaModelo["r"]): RespostaModelo[] => PERGUNTAS.map((p) => ({ id: p.id, r: p.ruim_se_sim ? (r === "sim" ? "nao" : r === "nao" ? "sim" : r) : r, motivo: "" }));
const troca = (rs: RespostaModelo[], id: string, r: RespostaModelo["r"], motivo = "") => rs.map((x) => (x.id === id ? { id, r, motivo } : x));
const pergunta = (id: string) => PERGUNTAS.find((p) => p.id === id);

describe("perguntas novas da constituição v2 (06/10)", () => {
  it("história completa (H11) entra na história e pergunta pela causa, pela virada e pelo que o leitor faz", () => {
    const p = pergunta("H11");
    expect(p?.criterio).toBe("historia");
    expect(p?.texto).toMatch(/causa/);
    expect(p?.texto).toMatch(/virada/);
    expect(p?.texto).toMatch(/leitor faz/);
    expect(p?.ruim_se_sim).toBeUndefined();
  });

  it("H11 pede a causa explicada (o mecanismo, uma causa clara) nas lâminas, não só nomeada ou deixada para a legenda", () => {
    const t = pergunta("H11")?.texto ?? "";
    expect(t).toMatch(/mecanismo/);
    expect(t).toMatch(/duas/);
    expect(t).toMatch(/legenda/);
  });

  it("H12 conta como alvo o próprio leitor da piada, mesmo em tom de carinho", () => {
    const t = pergunta("H12")?.texto ?? "";
    expect(t).toMatch(/leitor/);
    expect(t).toMatch(/carinho/);
  });

  it("H12 separa o defeito de caráter (ruim) da dificuldade que o grupo vive (a cena do grupo, boa)", () => {
    const t = pergunta("H12")?.texto ?? "";
    expect(t).toMatch(/caráter/);
    expect(t).toMatch(/dificuldade que o grupo vive/);
  });

  it("chamada que vende (U7) entra na chamada, ao lado da U4", () => {
    const p = pergunta("U7");
    expect(p?.criterio).toBe("chamada");
    expect(p?.texto).toMatch(/vende/);
    expect(pergunta("U4")?.criterio).toBe("chamada");
  });

  it("alvo do humor (H12) é pergunta ruim se sim, na história (contexto da marca)", () => {
    const p = pergunta("H12");
    expect(p?.criterio).toBe("historia");
    expect(p?.ruim_se_sim).toBe(true);
    expect(p?.texto).toMatch(/cliente/);
  });

  it("nenhuma pergunta nem a rubrica trazem a frase ou o nicho de um caso", () => {
    const casos = /creche|erva|fingindo|cachorro|academia|imobili|amarg|corretor/i;
    for (const p of PERGUNTAS) expect(p.texto, p.id).not.toMatch(casos);
    expect(RUBRICA).not.toMatch(casos);
  });

  it("os pesos da Fase 2 não mudam", () => {
    expect(PESOS).toEqual({ gancho: 25, compartilhavel: 20, utilidade: 15, historia: 15, imagem: 15, voz: 5, chamada: 5 });
  });

  it("a chamada passa a ser a média de U4 e U7: humana mas sem convidar para o que a marca vende fica em 5", () => {
    expect(notasDasRespostas(troca(todas("sim"), "U7", "nao", "Pergunta do leitor e não chama para o serviço.")).notas.chamada.nota).toBe(5);
  });

  it("na forma em série, a história completa pergunta pela dúvida que a série abre (não sei se não abre)", () => {
    const h11 = perguntasDaForma("cena_do_grupo_meme").find((p) => p.id === "H11");
    expect(h11?.texto).not.toBe(pergunta("H11")?.texto);
    expect(h11?.texto).toMatch(/dúvida/);
    expect(blocoDaForma("cena_do_grupo_meme")).toContain("H11");
  });
});

describe("portão do humor contra o cliente (com citação, como o de cara de IA)", () => {
  const texto = "Capa\nO aluno novo olhando o aparelho.\nVocê fingindo que entende de tudo.";
  const citado = 'Ri do aluno que a marca quer atrair: "Você fingindo que entende de tudo".';

  it("abre com H12 sim e a frase do post citada", () => {
    const r = notasDasRespostas(troca(todas("sim"), "H12", "sim", citado), null, texto);
    expect(r.portao).toEqual([{ regra: "humor_contra_cliente", motivo: citado }]);
    expect(r.notas.historia.nota).toBeLessThan(10);
  });

  it("sem citação, ou com citação que não está no post, tira ponto mas não abre", () => {
    expect(notasDasRespostas(troca(todas("sim"), "H12", "sim", "O humor ri do cliente."), null, texto).portao).toEqual([]);
    expect(notasDasRespostas(troca(todas("sim"), "H12", "sim", 'Frase "que não existe neste post"'), null, texto).portao).toEqual([]);
  });

  it("H12 não (o humor ri da situação, ou não há humor) não abre nem tira ponto", () => {
    const r = notasDasRespostas(todas("sim"), null, texto);
    expect(r.portao).toEqual([]);
    expect(r.notas.historia.nota).toBe(10);
  });

  it("os dois portões do modelo convivem", () => {
    const ia = 'Se anuncia: "O aluno novo olhando o aparelho".';
    let rs = troca(todas("sim"), "H12", "sim", citado);
    rs = troca(troca(rs, "V1", "sim", ia), "V5", "sim", ia);
    expect(notasDasRespostas(rs, null, texto).portao.map((p) => p.regra).sort()).toEqual(["humor_contra_cliente", "voz_ia"]);
  });
});

describe("H11 na cena do grupo em imagem única (decisão do Maestro, prova de texto da R16)", () => {
  const umaImagem = { imagemUnica: true } as const;

  it("a cena do grupo em imagem única não responde H11: a forma é a própria cena, sem lâmina para a causa", () => {
    expect(perguntasDaForma("cena_do_grupo_meme", umaImagem).some((p) => p.id === "H11")).toBe(false);
    expect(blocoDaForma("cena_do_grupo_meme", umaImagem)).toMatch(/Não responda[^\n]*H11/);
  });

  it("H11 'não' não tira ponto da história nessa forma; a chamada (U4, U7) e o humor (H12) seguem valendo", () => {
    const rs = troca(todas("sim"), "H11", "nao", "A causa e a saída ficaram só na legenda.");
    expect(notasDasRespostas(rs, "cena_do_grupo_meme", undefined, umaImagem).notas.historia.nota).toBe(10);
    const ruins = troca(troca(troca(rs, "U4", "nao", "Pedido genérico."), "U7", "nao", "Não chama para o serviço."), "H12", "sim", "Ri do cliente.");
    const n = notasDasRespostas(ruins, "cena_do_grupo_meme", undefined, umaImagem).notas;
    expect(n.chamada.nota).toBe(0);
    expect(n.historia.nota).toBeLessThan(10);
    expect(perguntasDaForma("cena_do_grupo_meme", umaImagem).some((p) => p.id === "U4" || p.id === "U7" || p.id === "H12")).toBe(true);
  });

  it("o carrossel da cena do grupo e as outras formas em imagem única seguem com H11", () => {
    expect(perguntasDaForma("cena_do_grupo_meme").some((p) => p.id === "H11")).toBe(true);
    expect(perguntasDaForma("cena_do_grupo_meme", { imagemUnica: false }).some((p) => p.id === "H11")).toBe(true);
    expect(perguntasDaForma("frase_sobre_foto", umaImagem).some((p) => p.id === "H11")).toBe(true);
    expect(perguntasDaForma(null, umaImagem).some((p) => p.id === "H11")).toBe(true);
    const rs = troca(todas("sim"), "H11", "nao", "Sem causa nas lâminas.");
    expect(notasDasRespostas(rs, "cena_do_grupo_meme").notas.historia.nota).toBeLessThan(10);
  });
});

describe("o post do motor diz ao avaliador quando é imagem única", () => {
  it("imagem-unica ou uma lâmina só liga a regra; carrossel não", async () => {
    const { pecaDoPost } = await import("@/lib/qualidade/avaliador/subjetivo");
    const base = { id: "p1", rede_principal: "instagram", gancho: "g", legendas: { instagram: "l" }, forma: "cena_do_grupo_meme" } as never as Record<string, unknown>;
    expect(pecaDoPost({ ...base, formato: "imagem-unica", slides: [{ titulo: "t", texto: "x" }] } as never, {} as never).imagemUnica).toBe(true);
    expect(pecaDoPost({ ...base, formato: "carrossel", slides: [{ titulo: "t", texto: "x" }, { titulo: "", texto: "y" }] } as never, {} as never).imagemUnica).toBe(false);
  });
});
