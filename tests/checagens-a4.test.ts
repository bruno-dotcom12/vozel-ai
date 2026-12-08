import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import {
  checagensA4, ehDeTerceiro, iscasDeEngajamento, marcaDaguaNoTexto, palavrasAutorais, palavrasDeBusca, primeiraLinhaTemPalavra,
} from "@/lib/publicacao/checagens";
import { checarPublicacao } from "@/lib/publicacao/regras";
import { falaDoVideoFinal, guardarTextoDoVideo, temaBate, textoLinkedinDoVideo } from "@/lib/publicacao/texto-do-video";
import { escolherQuadroDaCapa } from "@/lib/video/capa";
import type { PostGerado } from "@/lib/types";

describe("isca de engajamento", () => {
  it.each([
    "Comente SIM que eu te mando o PDF.",
    "Comenta \"EU QUERO\" aqui embaixo.",
    "Digite GUIA para receber.",
    "Escreva 'planilha' nos comentários.",
    "Curta se você concorda.",
    "Compartilhe se isso te ajudou.",
    "Marque 3 amigos que precisam ler isso.",
    "Quem concorda curte aqui.",
  ])("acha: %s", (frase) => {
    expect(iscasDeEngajamento(`Texto do post.\n${frase}`)).toEqual([frase]);
  });

  it.each([
    "Comente aqui qual é a sua maior dúvida sobre o INSS?",
    "Responda aqui: qual sua dúvida sobre o INSS?",
    "Me mande uma DM se quiser conversar.",
    "Mande DM que eu te explico.",
    "Deixa eu te contar o que aconteceu.",
    "Compartilhe com quem está nessa fase.",
    "O que você faria no lugar dela?",
  ])("não acha: %s", (frase) => {
    expect(iscasDeEngajamento(frase)).toEqual([]);
  });
});

describe("primeira linha do Instagram", () => {
  const post = { hashtags: ["menopausa", "saudedamulher"] } as Pick<PostGerado, "hashtags">;

  it("as palavras vêm das hashtags e do público", () => {
    const p = palavrasDeBusca(post, "mulheres de 45 a 60 anos na menopausa");
    expect(p).toContain("menopausa");
    expect(p).toContain("saudedamulher");
  });

  it("casa por raiz e dentro da hashtag colada; olha só a primeira linha", () => {
    expect(primeiraLinhaTemPalavra("Três sinais da menopáusica que ninguém liga\nresto", ["menopausa"])).toBe(true);
    expect(primeiraLinhaTemPalavra("O que a saúde da mulher pede depois dos 45", ["saudedamulher"])).toBe(true);
    expect(primeiraLinhaTemPalavra("Três sinais que ninguém liga\nmenopausa aqui", ["menopausa"])).toBe(false);
  });

  it("vira aviso, não bloqueio, e só roda com as palavras", () => {
    const sem = checagensA4({ rede: "instagram", legenda: "Três sinais que ninguém liga", palavras: ["menopausa"] });
    expect(sem).toEqual([expect.objectContaining({ codigo: "primeira_linha", bloqueia: false })]);
    expect(checagensA4({ rede: "instagram", legenda: "Três sinais que ninguém liga" })).toEqual([]);
  });
});

describe("terceiro e marca d'água", () => {
  it("crédito sem camada autoral bloqueia; com camada, passa", () => {
    expect(ehDeTerceiro("Vídeo de @fulano. Créditos ao autor.")).toBe(true);
    expect(ehDeTerceiro("Gravei hoje no consultório.")).toBe(false);
    const so = checagensA4({ rede: "instagram", legenda: "Muito bom! Créditos: @fulano #saude" });
    expect(so).toEqual([expect.objectContaining({ codigo: "sem_camada_autoral", bloqueia: true })]);
    const camada = `${"Eu vejo isso toda semana no consultório e quero explicar por que acontece com tanta gente. ".repeat(3)}\nCréditos: @fulano`;
    expect(palavrasAutorais(camada)).toBeGreaterThanOrEqual(40);
    expect(checagensA4({ rede: "instagram", legenda: camada })).toEqual([]);
  });

  it("marca d'água pelo texto lido na mídia, e o bloqueio", () => {
    expect(marcaDaguaNoTexto("@fulano TikTok", null)).toBe("tiktok");
    expect(marcaDaguaNoTexto("Clínica Sorriso")).toBeNull();
    expect(checagensA4({ rede: "instagram", legenda: "Oi", marcaDagua: "TikTok" })).toEqual([expect.objectContaining({ codigo: "marca_dagua", bloqueia: true })]);
  });
});

describe("checarPublicacao com a A4", () => {
  const limpo = { gancho: "Um gancho direto", slides: [{ titulo: "Um", texto: "Dois" }], legendas: {}, hashtags: ["menopausa"], precisa_revisao: [] } as unknown as PostGerado;
  const base = { post: limpo, aprovado: true, conta: { id: "c", nome: "C" }, laminas: 1, jaPublicado: false };

  it("LinkedIn: isca na legenda ou na lâmina bloqueia", () => {
    expect(checarPublicacao({ ...base, rede: "linkedin", legenda: "Post bom. Comente SIM que eu mando." }).map((p) => p.codigo)).toEqual(["isca_engajamento"]);
    const naLamina = { ...limpo, slides: [{ titulo: "Curta se concorda", texto: "" }] } as PostGerado;
    expect(checarPublicacao({ ...base, post: naLamina, rede: "linkedin", legenda: "Post bom." }).map((p) => p.codigo)).toEqual(["isca_engajamento"]);
    // No Instagram a isca não é checada aqui.
    expect(checarPublicacao({ ...base, rede: "instagram", legenda: "Post bom. Comente SIM." })).toEqual([]);
  });

  it("Instagram: primeira linha só com o público passado", () => {
    expect(checarPublicacao({ ...base, rede: "instagram", legenda: "Post bom #menopausa" })).toEqual([]);
    expect(checarPublicacao({ ...base, rede: "instagram", legenda: "Post bom #menopausa", a4: { publico: "mulheres na menopausa" } }).map((p) => p.codigo)).toEqual(["primeira_linha"]);
  });

  it("LinkedIn: tema do vídeo que não bate é aviso", () => {
    expect(checarPublicacao({ ...base, rede: "linkedin", legenda: "Texto", a4: { temaBate: false } })).toEqual([expect.objectContaining({ codigo: "tema_do_video", bloqueia: false })]);
  });
});

describe("texto do vídeo no LinkedIn", () => {
  const fala = "Hoje eu quero falar de sono na menopausa. O calor da madrugada acorda muita mulher, e a rotina da noite muda tudo. Quarto frio, horário fixo e menos tela antes de deitar.";

  it("tema bate quando o texto usa as palavras da fala", () => {
    expect(temaBate("Sono na menopausa: o calor da madrugada acorda, e a rotina da noite com quarto frio e horário fixo ajuda.", fala).bate).toBe(true);
    expect(temaBate("Cinco erros de marketing digital que derrubam vendas de empresas pequenas no varejo.", fala).bate).toBe(false);
    expect(temaBate("Curto.", fala).bate).toBeNull();
  });

  it("a fala final usa só os trechos que ficaram", () => {
    const t = { texto: "a b c", palavras: [{ texto: "a", ini_ms: 0, fim_ms: 100 }, { texto: "b", ini_ms: 200, fim_ms: 300 }, { texto: "c,", ini_ms: 400, fim_ms: 500 }] };
    expect(falaDoVideoFinal(t, { trechos: [{ ini_ms: 0, fim_ms: 150 }, { ini_ms: 350, fim_ms: 600 }], aparar: { inicio_ms: 0, fim_ms: 600 } } as never)).toBe("a c,");
    expect(falaDoVideoFinal(t, null)).toBe("a b c");
  });

  it("guardas: travessão, link, saúde e isca", () => {
    const r = guardarTextoDoVideo("O calor da madrugada — e o sono. Isso cura o fogacho. Comente SIM. Leia https://x.com", { fala, saude: true });
    expect(r.texto).not.toMatch(/—|https/);
    expect(r.texto).toContain("[PREENCHER");
    expect(r.avisos.join(" ")).toMatch(/saúde/);
    expect(r.avisos.join(" ")).toMatch(/comentário ou curtida/);
  });

  it("chama o modelo uma vez e devolve o texto guardado", async () => {
    const gerar = vi.fn().mockResolvedValue('{"texto":"O calor da madrugada acorda muita mulher na menopausa.\\n\\nA rotina da noite ajuda: quarto frio, horário fixo e menos tela antes de deitar."}');
    const r = await textoLinkedinDoVideo({ nome: "x", gerar } as unknown as LLM, { fala, titulo: "Sono" });
    expect(gerar).toHaveBeenCalledTimes(1);
    expect(String(gerar.mock.calls[0][1])).toContain("FALA DO VÍDEO");
    expect(r.tema.bate).toBe(true);
    expect(r.avisos).toEqual([]);
  });
});

describe("marca d'água na escolha da capa", () => {
  const llm = (resposta: string) => ({ nome: "x", gerar: vi.fn(), gerarComAnexos: vi.fn().mockResolvedValue(resposta) }) as unknown as LLM;
  const img = [new Uint8Array([1]), new Uint8Array([2])];

  it("lê a marca e trata null escrito como nenhuma", async () => {
    expect(await escolherQuadroDaCapa(llm('{"escolhido":2,"motivo":"rosto","marca_dagua":"TikTok"}'), img)).toEqual({ indice: 1, motivo: "rosto", marca_dagua: "TikTok" });
    expect(await escolherQuadroDaCapa(llm('{"escolhido":1,"motivo":"ok","marca_dagua":"null"}'), img)).toEqual({ indice: 0, motivo: "ok" });
    expect(await escolherQuadroDaCapa(llm('{"escolhido":1,"motivo":"ok"}'), img)).toEqual({ indice: 0, motivo: "ok" });
  });
});
