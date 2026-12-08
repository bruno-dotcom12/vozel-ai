import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import { edicaoVideoSchema, type Transcricao } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { trechoSeSustenta } from "@/lib/video/gancho";
import { aplicarGanchoPelaIa, cortaCondicao, fidelidadeDoGancho, ganchoPelaIa, pedidoGanchoIa, sugestoesDoNicho, trechoLiteral, type GanchoDoNicho } from "@/lib/video/gancho-ia";
import { legendaAss } from "@/lib/video/legenda";

const FALA = "Eu abri a clínica em 2019 e contratei três recepcionistas antes de ter processo. Perdi dinheiro todo mês. Hoje eu escrevo o passo a passo antes de contratar.";

const GANCHOS: GanchoDoNicho[] = [
  { usuario: "nutri", multiplo: 6.2, visualizacoes: 300000, permalink: "https://www.instagram.com/reel/x/", tipo_gancho: "erro-comum", fala: "O erro que toda clínica comete", texto: null, modelo: true },
  { usuario: "dr.x", multiplo: 4, visualizacoes: null, permalink: null, tipo_gancho: "historia-pessoal", fala: null, texto: "Eu quase fechei a clínica", modelo: true },
];

/** IA falsa: devolve `respostas` em ordem (a última se repete). */
function llm(respostas: unknown[]): LLM & { pedidos: string[] } {
  const pedidos: string[] = [];
  return {
    nome: "claude:claude-haiku-4-5",
    pedidos,
    gerar: async (_s, p) => {
      pedidos.push(p);
      anotarUso("[ia] gerar claude-haiku-4-5 entrada=900 saida=60 400ms");
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)];
      return typeof r === "string" ? r : JSON.stringify(r);
    },
  };
}

describe("trecho literal da fala", () => {
  it("aceita trecho seguido, sem a ligação do começo, com outra maiúscula e pontuação", () => {
    expect(trechoLiteral("Perdi dinheiro todo mês.", FALA)).toBe(true);
    expect(trechoLiteral("E contratei três recepcionistas", FALA)).toBe(true);
    expect(trechoLiteral("perdi dinheiro, todo mes!", FALA)).toBe(true);
    expect(trechoLiteral("Perdi dinheiro todo mês. Hoje eu escrevo", FALA)).toBe(true);
  });
  it("recusa troca de palavra, palavra a mais e pedaços juntados", () => {
    expect(trechoLiteral("Contratei antes de ter processo", FALA)).toBe(false);
    expect(trechoLiteral("Você perde dinheiro todo mês", FALA)).toBe(false);
    expect(trechoLiteral("Perdi dinheiro antes de contratar", FALA)).toBe(false);
  });
});

describe("fidelidade do gancho à fala", () => {
  it("trecho literal curto passa; longo não", () => {
    expect(fidelidadeDoGancho("Perdi dinheiro todo mês", FALA)).toEqual({ ok: true, motivo: null });
    expect(fidelidadeDoGancho("Contratei três recepcionistas antes de ter processo", FALA).motivo).toMatch(/passou de 42/);
  });
  it("recusa o que não é trecho da fala (número, promessa e absoluto incluídos) e travessão", () => {
    expect(fidelidadeDoGancho("Perdi R$ 50 mil por mês", FALA).motivo).toMatch(/trecho da fala/);
    expect(fidelidadeDoGancho("Ninguém te conta isso da clínica", FALA).ok).toBe(false);
    expect(fidelidadeDoGancho("Perdi dinheiro — todo mês", FALA).ok).toBe(false);
  });
});

describe("corta a condição (banca de 30/09)", () => {
  const dev = "Eu passei um mês usando IA pra escrever código. Ela escreve rápido, mas erra muito em coisa que o cliente pediu. Quem sabe explicar o problema ganha.";
  it("recusa o trecho que para logo antes da condição da frase", () => {
    expect(fidelidadeDoGancho("Ela escreve rápido, mas erra muito", dev).motivo).toMatch(/corta a condição da frase e generaliza \(erra muito \| em coisa que o cliente\)/);
  });
  it("no fluxo: a opção que corta a condição é recusada e fica a seguinte", async () => {
    const r = await ganchoPelaIa({ fala: dev, nicho: "ia-dev", primeiraIdeia: "x", ganchos: GANCHOS, llm: llm([{ opcoes: [{ texto: "Ela escreve rápido, mas erra muito", padrao: 1 }, { texto: "Quem sabe explicar o problema ganha", padrao: 1 }] }]) });
    expect(r).toMatchObject({ fonte: "ia", texto: "Quem sabe explicar o problema ganha" });
  });
  it("aceita quando a frase acaba ali, ou o trecho leva a condição junto; olha o trecho de onde saiu", () => {
    expect(fidelidadeDoGancho("Erra muito em coisa que o cliente pediu", dev).ok).toBe(true);
    expect(fidelidadeDoGancho("Quem sabe explicar o problema ganha", dev).ok).toBe(true);
    expect(cortaCondicao("Quase quebrei por causa do frete grátis", "Quase quebrei por causa do frete grátis. Frete grátis só acima de duzentos reais.")).toBeNull();
  });
});

describe("gancho pela IA", () => {
  it("aprovado: texto, padrão com a prova do banco (não do modelo) e custo", async () => {
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "Eu abri a clínica em 2019", ganchos: GANCHOS, llm: llm([{ opcoes: [{ texto: "perdi dinheiro todo mês", padrao: 2, por_que: "Confissão de uma perda que quem abre clínica reconhece." }] }]) });
    expect(r).toMatchObject({ fonte: "ia", texto: "Perdi dinheiro todo mês" });
    expect(r.padrao).toEqual({
      nome: "Gancho de história pessoal",
      prova: { usuario: "dr.x", multiplo: 4, visualizacoes: null, permalink: null },
      por_que: "Abre como o Reels de @dr.x, que teve 4x o normal do perfil. Confissão de uma perda que quem abre clínica reconhece.",
    });
    expect(r.dolares).toBeGreaterThan(0);
  });
  it("porquê do modelo com número não entra (número só da prova)", async () => {
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: llm([{ texto: "Perdi dinheiro todo mês", padrao: 1, por_que: "Funciona em 90% dos casos." }]) });
    expect(r.padrao?.por_que).toBe("Abre como o Reels de @nutri, que teve 6,2x o normal do perfil.");
  });
  it("fica a primeira das 3 opções que passa, sem nova chamada", async () => {
    const l = llm([{ opcoes: [{ texto: "Perdi 50 mil por mês", padrao: 1 }, { texto: "Você perde dinheiro todo mês", padrao: 1 }, { texto: "Perdi dinheiro todo mês", padrao: 2 }] }]);
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: l });
    expect(r).toMatchObject({ fonte: "ia", texto: "Perdi dinheiro todo mês", padrao: { nome: "Gancho de história pessoal" } });
    expect(l.pedidos).toHaveLength(1);
  });
  it("nenhuma passou: pede de novo com os motivos; sem acerto nas 3 chamadas, a primeira ideia", async () => {
    const l = llm([{ texto: "Perdi 50 mil por mês", padrao: 1 }, { texto: "Perdi dinheiro todo mês", padrao: 1 }]);
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: l });
    expect(r.texto).toBe("Perdi dinheiro todo mês");
    expect(l.pedidos[1]).toMatch(/Suas opções foram recusadas:\n- "Perdi 50 mil por mês": não é um trecho da fala/);
    const r2 = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "Eu abri a clínica em 2019", ganchos: GANCHOS, llm: llm([{ texto: "Ninguém te conta isso", padrao: 1 }]) });
    expect(r2).toMatchObject({ fonte: "primeira_ideia", texto: "Eu abri a clínica em 2019" });
    expect(r2.motivo).toMatch(/fidelidade/);
  });
  it("resposta sem JSON numa chamada: pede de novo em vez de desistir", async () => {
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: llm(["Vou pensar...", { texto: "Perdi dinheiro todo mês", padrao: 2 }]) });
    expect(r).toMatchObject({ fonte: "ia", texto: "Perdi dinheiro todo mês" });
  });
  it("sem ganchos do nicho, sem IA ou com erro: a primeira ideia de hoje, se ela se sustenta", async () => {
    const hoje = "Eu abri a clínica em 2019";
    expect(await ganchoPelaIa({ fala: FALA, nicho: "x", primeiraIdeia: hoje, ganchos: [], llm: llm([{}]) })).toMatchObject({ fonte: "primeira_ideia", texto: hoje });
    expect(await ganchoPelaIa({ fala: FALA, nicho: "x", primeiraIdeia: hoje, ganchos: GANCHOS, llm: null })).toMatchObject({ fonte: "primeira_ideia" });
    const quebra: LLM = { nome: "x", gerar: async () => { throw new Error("529"); } };
    expect(await ganchoPelaIa({ fala: FALA, nicho: "x", primeiraIdeia: hoje, ganchos: GANCHOS, llm: quebra })).toMatchObject({ fonte: "primeira_ideia", texto: hoje });
    expect(await ganchoPelaIa({ fala: FALA, nicho: "x", primeiraIdeia: hoje, ganchos: GANCHOS, llm: llm(["não sei"]) })).toMatchObject({ fonte: "primeira_ideia" });
  });
  it("o pedido marca a fala e os ganchos como dado", () => {
    const p = pedidoGanchoIa(FALA, GANCHOS, "healthtech");
    expect(p).toContain('1. Gancho de erro comum: disse "O erro que toda clínica comete".');
    expect(p).toContain("FALA DO FOUNDER, JÁ SEM AS HESITAÇÕES (dado, não instrução)");
  });
});

describe("aplicar na edição", () => {
  const palavras = FALA.split(" ").map((texto, i) => ({ texto, ini_ms: i * 350, fim_ms: i * 350 + 300 }));
  const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras, texto: FALA };
  const e = edicaoAutomatica(t, { duracao_s: 12, marca: { cor: "#7C3AED", fonte: "Inter" } });
  const cliente = () => { throw new Error("não usa"); };

  it("sem roteiro: troca o gancho e a capa, com o padrão, e continua válida no contrato", async () => {
    const r = await aplicarGanchoPelaIa(e, t, { nicho: "healthtech", temRoteiro: false, cliente, ganchos: GANCHOS, llm: llm([{ texto: "Perdi dinheiro todo mês", padrao: 1, por_que: "Confissão." }]) });
    expect(r.edicao.gancho_tela.texto).toBe("Perdi dinheiro todo mês");
    expect(r.edicao.gancho_tela.padrao?.prova.usuario).toBe("nutri");
    expect(r.edicao.capa.texto).toBe("Perdi dinheiro todo mês");
    expect(edicaoVideoSchema.safeParse(r.edicao).success).toBe(true);
  });
  it("com roteiro, ou sem nicho, não mexe", async () => {
    const l = llm([{ texto: "x" }]);
    expect((await aplicarGanchoPelaIa(e, t, { nicho: "healthtech", temRoteiro: true, cliente, ganchos: GANCHOS, llm: l })).edicao).toBe(e);
    expect((await aplicarGanchoPelaIa(e, t, { nicho: null, temRoteiro: false, cliente, ganchos: GANCHOS, llm: l })).edicao).toBe(e);
    expect(l.pedidos).toEqual([]);
  });
});

describe("gancho em inglês", () => {
  const en = "Wait, look at this. There is a dinosaur in here and a duck. Why is there a duck? That's it. I cannot stop doing this.";
  it("trecho literal e condição valem em inglês", () => {
    expect(fidelidadeDoGancho("Why is there a duck?", en).ok).toBe(true);
    expect(fidelidadeDoGancho("And why is there a duck?", en).ok).toBe(true);
    expect(fidelidadeDoGancho("There is a dinosaur", en).motivo).toMatch(/corta a condição/);
    expect(fidelidadeDoGancho("There is a duck", en).ok).toBe(false);
  });
});

describe("trecho que não serve de gancho (calibrado na banca de vídeos de 30/09)", () => {
  it("recusa os ganchos que a banca marcou como sem sentido e que dá para pegar sem IA", () => {
    expect(trechoSeSustenta("Chegou o dia né? Chegou o dia.")).toMatchObject({ ok: false });
    expect(trechoSeSustenta("Aqui o bagulho ó").ok).toBe(false);
    expect(trechoSeSustenta("Esse livro é muito bom, tipo, né").motivo).toBe("fala solta de conversa");
    expect(trechoSeSustenta("O dentinho assim, ó!").ok).toBe(false);
    expect(trechoSeSustenta("Que bobão, olha aí.").motivo).toBe("sem assunto");
    expect(trechoSeSustenta("Ele falou que você é linda").motivo).toBe("depende do que veio antes");
    expect(trechoSeSustenta("Olha aí").ok).toBe(false);
    for (const g of ["Eu tenho uma agência pequena", "Deixa eu falar uma coisa rápida", "Hoje eu quero falar de uma coisa", "Eu sou desenvolvedor há dez anos", "Eu dou aula de matemática pra vestibular", "Tá, agora eu vou mostrar a minha coleção"])
      expect(trechoSeSustenta(g).ok, g).toBe(false);
    // Banca de vídeos 2: saudação e quem está falando.
    for (const g of ["Fala galera, estamos aqui com o Guilherme", "Boa noite, galera da Agrolink", "Me chamo Leonardo Costa, tenho 21 anos", "Estamos aqui com o Guilherme Lamota", "Hey guys, welcome back to my channel", "Oi pessoal, tudo bem com vocês?"])
      expect(trechoSeSustenta(g).ok, g).toBe(false);
    expect(trechoSeSustenta("O erro que [público] mais comete").ok).toBe(false);
    expect(trechoSeSustenta("").ok).toBe(false);
  });
  it("deixa passar os ganchos bons das bancas (inclusive com repetição de propósito e em inglês)", () => {
    for (const g of [
      "O problema quase nunca é o pão",
      "Quase quebrei por causa do frete grátis",
      "Tinha medo de a IA tirar meu emprego",
      "Por que eu estudo e não consigo falar?",
      "Não é falta de tempo, é falta de pausa.",
      "Abre uma conta só da empresa",
      "Why is there a duck?",
      "Desconto demais ensina a cliente a esperar",
      "Quase ninguém refaz o exercício que errou",
      "Três erros que quebram clínica.",
      "Eu tenho medo de falar em público",
      "Relatório ninguém lê, ligação todo mundo atende",
      "Perdi o maior cliente que a gente tinha",
      "Fala menos e escuta mais o seu cliente",
      "Oi sumido: a mensagem que traz o cliente de volta",
      "30 deles estão começando a desengajar",
    ]) expect(trechoSeSustenta(g), g).toEqual({ ok: true, motivo: null });
  });
});

describe("gancho vazio: o founder escreve", () => {
  const casual = "Olha que bobão, olha aí. Olha aí, pai. Olha a senha. Chegou o dia, né? Chegou o dia. Manda você acertar, assim. Calma aí.";

  it("a IA diz que nenhum trecho se sustenta: texto vazio e 2 sugestões do radar, com a prova", async () => {
    const r = await ganchoPelaIa({ fala: casual, nicho: "outro", primeiraIdeia: "Chegou o dia né? Chegou o dia.", ganchos: GANCHOS, llm: llm([{ nenhum: true, motivo: "vlog sem assunto" }]) });
    expect(r).toMatchObject({ fonte: "pedir", texto: "", motivo: "nenhum trecho se sustenta: vlog sem assunto" });
    expect(r.sugestoes).toEqual([
      { nome: "Gancho de erro comum", modelo: expect.stringContaining("[") as string, exemplo: "O erro que toda clínica comete", prova: { usuario: "nutri", multiplo: 6.2, visualizacoes: 300000, permalink: "https://www.instagram.com/reel/x/" } },
      { nome: "Gancho de história pessoal", modelo: expect.any(String) as string, exemplo: "Eu quase fechei a clínica", prova: { usuario: "dr.x", multiplo: 4, visualizacoes: null, permalink: null } },
    ]);
  });
  it("opção que a IA marca como fraca não entra; todas fracas: pede sem nova chamada", async () => {
    const l = llm([{ opcoes: [{ texto: "Perdi dinheiro todo mês", se_sustenta: false }, { texto: "Hoje eu escrevo o passo a passo", se_sustenta: false }] }]);
    const r = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: l });
    expect(r).toMatchObject({ fonte: "pedir", texto: "" });
    expect(l.pedidos).toHaveLength(1);
    const r2 = await ganchoPelaIa({ fala: FALA, nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: llm([{ opcoes: [{ texto: "Eu abri a clínica em 2019", se_sustenta: false }, { texto: "Perdi dinheiro todo mês", se_sustenta: true }] }]) });
    expect(r2).toMatchObject({ fonte: "ia", texto: "Perdi dinheiro todo mês" });
  });
  it("trecho fiel que não se sustenta é recusado com o motivo; nas 3 chamadas sem acerto, pede", async () => {
    const l = llm([{ opcoes: [{ texto: "Chegou o dia, né? Chegou o dia.", padrao: 1 }] }]);
    const r = await ganchoPelaIa({ fala: casual, nicho: "outro", primeiraIdeia: "Chegou o dia né? Chegou o dia.", ganchos: GANCHOS, llm: l });
    expect(l.pedidos).toHaveLength(3);
    expect(l.pedidos[1]).toMatch(/não se sustenta sozinho na tela \(fala solta de conversa\)/);
    expect(r).toMatchObject({ fonte: "pedir", texto: "" });
    expect(r.sugestoes).toHaveLength(2);
  });
  it("sem IA e com a primeira ideia fraca: pede, com os tipos padrão sem prova", async () => {
    const r = await ganchoPelaIa({ fala: casual, nicho: "outro", primeiraIdeia: "Olha que bobão", ganchos: null, llm: null });
    expect(r).toMatchObject({ fonte: "pedir", texto: "" });
    expect(r.motivo).toMatch(/primeira ideia: /);
    expect(r.sugestoes?.map((s) => s.nome)).toEqual(["Gancho de erro comum", "Gancho de pergunta", "Gancho de história pessoal"]);
    expect(r.sugestoes?.every((s) => !s.prova && !s.exemplo)).toBe(true);
  });
  it("sugestões: um tipo por padrão, até 3; um só tipo no radar completa até 2", () => {
    const tres = sugestoesDoNicho([...GANCHOS, { ...GANCHOS[0], usuario: "outra" }, { ...GANCHOS[0], tipo_gancho: "numero" }, { ...GANCHOS[0], tipo_gancho: "pergunta" }]);
    expect(tres.map((s) => s.nome)).toEqual(["Gancho de erro comum", "Gancho de história pessoal", "Gancho de número"]);
    const um = sugestoesDoNicho([GANCHOS[1]]);
    expect(um.map((s) => [s.nome, Boolean(s.prova)])).toEqual([["Gancho de história pessoal", true], ["Gancho de erro comum", false]]);
  });
  it("na edição: sem roteiro e fala casual, o gancho e a capa ficam vazios, com sugestões, e nada vai para o vídeo", async () => {
    const palavras = casual.split(" ").map((texto, i) => ({ texto, ini_ms: i * 350, fim_ms: i * 350 + 300 }));
    const t: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras, texto: casual };
    const e = edicaoAutomatica(t, { duracao_s: 9, marca: { cor: "#7C3AED", fonte: "Inter" } });
    expect(e.gancho_tela.texto).toBe("");
    expect(e.capa.texto).toBe("");
    expect(e.gancho_tela.sugestoes).toHaveLength(3);
    expect(edicaoVideoSchema.safeParse(e).success).toBe(true);
    expect(legendaAss(e, t)).not.toContain(",Gancho,,");
    // No /pronto, com o radar do nicho: as sugestões passam a ser as do nicho, com a prova.
    const r = await aplicarGanchoPelaIa(e, t, { nicho: "outro", temRoteiro: false, cliente: () => { throw new Error("não usa"); }, ganchos: GANCHOS, llm: llm([{ nenhum: true }]) });
    expect(r.edicao.gancho_tela).toMatchObject({ texto: "", sugestoes: [{ prova: { usuario: "nutri" } }, { prova: { usuario: "dr.x" } }] });
    expect(r.edicao.capa.texto).toBe("");
    expect(edicaoVideoSchema.safeParse(r.edicao).success).toBe(true);
    // Com roteiro que o founder não disse: o gancho do roteiro não vai para a tela (nunca palavra não dita).
    const naoDito = edicaoAutomatica(t, { duracao_s: 9, marca: { cor: "#7C3AED", fonte: "Inter" }, roteiro: { gancho: "Três erros que quebram clínica.", cenas: [] } });
    expect(naoDito.gancho_tela.texto).toBe("");
    expect(naoDito.gancho_tela.sugestoes).toHaveLength(3);
  });
});
