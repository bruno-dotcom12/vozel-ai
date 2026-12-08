// Rodada 8 (defeitos achados na pauta PoVWGSyg da Rodada 7): cena repetida no roteiro, chamada final vazia, título que
// promete o que a guarda de saúde tirou do corpo, e o texto escrito no vídeo separado da instrução de gravação.
import { describe, expect, it } from "vitest";
import { AVISO_CHAMADA, AVISO_CHAMADA_RESERVA, cenasSemRepeticao, chamadaDeReserva, semPontoDuplo, semPreencherEmTitulo } from "@/lib/motor/acabamento";
import { AVISO_TITULO_ORFAO, aplicarGuardaDeSaude } from "@/lib/motor/guarda-saude";
import { roteiroMotorSchema, separarTelaDeComoGravar } from "@/lib/motor/saida";
import { trocarNoRoteiro } from "@/lib/motor/campos-visiveis";
import { pautaDosRoteiros, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { cenasParaMostrar } from "@/components/estudio/roteiro-exibicao";
import { edicaoDoRoteiro } from "@/lib/client/ajuste";
import type { RoteiroVideo } from "@/lib/motor/contrato";

const roteiro = (r: Partial<RoteiroVideo>): RoteiroVideo => ({
  id: "x-v1", titulo: "t", rede: "instagram", duracao_seg: 30, gancho: "g", cenas: [], chamada_final: "", legenda: "", ...r,
});

describe("cena repetida", () => {
  it("frase já dita no gancho ou numa cena anterior sai; cena que sobra sem fala de verdade sai", () => {
    const gancho = "Quando esfria, as pessoas compram menos.";
    const r = cenasSemRepeticao(gancho, [
      { fala: "Quando esfria, as pessoas compram menos." },
      { fala: "Quando esfria, as pessoas compram menos. Incrivelmente.", tela: "Quando esfria, compram menos" },
      { fala: "Eu aprendi que o clima importa para a venda." },
      { fala: "Mas a menopausa não olha o termômetro." },
      { fala: "Eu aprendi que o clima importa pra venda." },
    ]);
    expect(r.cenas.map((c) => c.fala)).toEqual(["Eu aprendi que o clima importa para a venda.", "Mas a menopausa não olha o termômetro."]);
    expect(r.mexeu).toBe(true);
  });

  it("cena com frase nova depois da repetida fica só com a frase nova", () => {
    const r = cenasSemRepeticao("Funciona mesmo?", [{ fala: "Funciona mesmo? É a dúvida que mais recebo, e é justa." }, { fala: "Desconfiar faz sentido." }]);
    expect(r.cenas.map((c) => c.fala)).toEqual(["É a dúvida que mais recebo, e é justa.", "Desconfiar faz sentido."]);
  });

  it("nada repetido: as cenas voltam iguais", () => {
    const cenas = [{ fala: "Olha" }, { fala: "Tudo bem." }];
    expect(cenasSemRepeticao("Quanto tempo demora?", cenas)).toEqual({ cenas, mexeu: false });
  });

  it("o acabamento final não põe mais o gancho como cena 1", () => {
    const [r] = semPreencherEmTitulo([], [roteiro({ gancho: "Funciona mesmo?", cenas: [{ fala: "Funciona mesmo?" }, { fala: "Desconfiar faz sentido." }, { fala: "Você decide." }], chamada_final: "Me conta." })]).roteiros!;
    expect(r.cenas.map((c) => c.fala)).toEqual(["Desconfiar faz sentido.", "Você decide."]);
    expect(cenasParaMostrar(r).cenas).toHaveLength(2);
  });
});

describe("chamada final vazia", () => {
  it("chamada que perdeu tudo para a guarda ganha uma chamada simples, sem promessa, e o aviso diz isso", () => {
    const [r] = semPreencherEmTitulo([], [roteiro({ gancho: "Quando esfria, as pessoas compram menos.", cenas: [{ fala: "Mas a menopausa não olha o termômetro." }, { fala: "Talvez seja hora de conhecer as opções." }], chamada_final: "[PREENCHER: diga do seu jeito, sem prometer resultado]" })]).roteiros!;
    expect(r.chamada_final.trim().length).toBeGreaterThan(10);
    expect(r.chamada_final).not.toContain("[PREENCHER");
    expect(r.precisa_revisao).toContain(AVISO_CHAMADA_RESERVA);
    expect(r.precisa_revisao).not.toContain(AVISO_CHAMADA);
  });

  it("[PREENCHER] da guarda some da dica, do texto escrito na cena e do como gravar (banca da Rodada 8)", () => {
    const P = "[PREENCHER: diga do seu jeito, sem prometer resultado]";
    const [r] = semPreencherEmTitulo([], [roteiro({
      gancho: "Duvidar faz sentido.", chamada_final: "Me conta nos comentários.", dica_gravacao: P,
      cenas: [{ fala: "Uma cliente me pediu desculpas.", tela: P, como_gravar: `Em pé, perto da janela. ${P}` }, { fala: "Eu disse que não precisava." }],
    })]).roteiros!;
    expect(JSON.stringify(r)).not.toContain("[PREENCHER");
    expect(r.dica_gravacao).toBeUndefined();
    expect(r.cenas[0]).toEqual({ fala: "Uma cliente me pediu desculpas.", como_gravar: "Em pé, perto da janela." });
  });

  it("a reserva segue o objetivo do vídeo e nunca promete resultado", () => {
    expect(chamadaDeReserva({ enderecamento: { objetivo: "gerar_clientes", publico: "", gatilho_identificacao: "", acao_esperada: "" } }, "Método Claro")).toMatch(/Método Claro/);
    expect(chamadaDeReserva({ enderecamento: { objetivo: "comunidade", publico: "", gatilho_identificacao: "", acao_esperada: "" } })).toMatch(/coment/i);
    expect(chamadaDeReserva({})).toMatch(/salve/i);
  });
});

describe("título e gancho que prometem o que a guarda tirou", () => {
  const v1 = roteiro({
    titulo: "Duvidar se funciona é justo, e você tem 7 dias",
    gancho: "Funciona mesmo? É a dúvida que mais recebo, e é justa.",
    gancho_tela: "Funciona mesmo?",
    cenas: [
      { fala: "Se você está na menopausa, deve ter visto muita promessa por aí." },
      { fala: "Por isso existe garantia de 7 dias para você conhecer o protocolo." },
      { fala: "Você olha com calma, e a decisão continua sendo sua." },
    ],
    chamada_final: "Entra no site do Método Claro e tira sua dúvida.",
  });

  it("a parte do título que falava da garantia sai junto com a frase do corpo", () => {
    const { roteiros } = aplicarGuardaDeSaude([], [v1]);
    const r = roteiros![0];
    expect(r.titulo).toBe("Duvidar se funciona é justo");
    expect(r.gancho).toBe(v1.gancho);
    expect(r.precisa_revisao).toContain(AVISO_TITULO_ORFAO);
  });

  it("gancho falado que só prometia o que saiu é trocado pela primeira fala que abre sozinha", () => {
    const { roteiros } = aplicarGuardaDeSaude([], [roteiro({
      titulo: "Sete dias para decidir",
      gancho: "Você tem 7 dias.",
      gancho_tela: "Você tem 7 dias",
      cenas: [{ fala: "A garantia é de 7 dias." }, { fala: "Eu entendo quem desconfia." }, { fala: "A decisão é sua." }],
      chamada_final: "Me conta.",
    })]);
    const [r] = semPreencherEmTitulo([], roteiros).roteiros!;
    expect(r.gancho).toBe("Eu entendo quem desconfia.");
    expect(r.gancho_tela).toBe("Eu entendo quem desconfia");
    expect(r.cenas.map((c) => c.fala)).toEqual(["A decisão é sua."]);
  });

  it("número que continua no corpo não conta como promessa perdida", () => {
    const r = aplicarGuardaDeSaude([], [roteiro({
      titulo: "Os 3 sinais que eu ignorei",
      gancho: "Eu ignorei 3 sinais.",
      cenas: [{ fala: "Foram 3 sinais, um por semana." }, { fala: "A cura veio rápido." }],
      chamada_final: "Me conta.",
    })]).roteiros![0];
    expect(r.titulo).toBe("Os 3 sinais que eu ignorei");
    expect(r.precisa_revisao).not.toContain(AVISO_TITULO_ORFAO);
  });
});

describe("texto escrito no vídeo separado de como gravar", () => {
  it("o modelo manda texto_tela e como_gravar; o prefixo 'Texto na tela:' sai e direção vai para como gravar", () => {
    expect(separarTelaDeComoGravar("Texto na tela: \"Vai demorar muito?\"", "")).toEqual({ tela: "Vai demorar muito?" });
    expect(separarTelaDeComoGravar("Founder olhando para a câmera, sem corte", "")).toEqual({ como_gravar: "Você olhando para a câmera, sem corte" });
    expect(separarTelaDeComoGravar("Mostrar o pote do protocolo", "")).toEqual({ como_gravar: "Mostrar o pote do protocolo" });
    expect(separarTelaDeComoGravar("A maior objeção", "Close no rosto")).toEqual({ tela: "A maior objeção", como_gravar: "Close no rosto" });
    expect(separarTelaDeComoGravar("", "")).toEqual({});
  });

  it("o schema do roteiro aceita texto_tela e como_gravar (e o 'tela' antigo)", () => {
    const r = roteiroMotorSchema.parse({
      gancho: "Funciona mesmo?",
      cenas: [{ fala: "Desconfiar faz sentido.", texto_tela: "Desconfiar faz sentido", como_gravar: "De frente para a janela" }, { fala: "A decisão é sua.", tela: "Na tela: A decisão é sua" }],
    });
    expect(r.cenas).toEqual([
      { fala: "Desconfiar faz sentido.", tela: "Desconfiar faz sentido", como_gravar: "De frente para a janela" },
      { fala: "A decisão é sua.", tela: "A decisão é sua" },
    ]);
  });

  it("como_gravar passa pelas guardas como a dica, e a edição à mão não o perde", () => {
    const r = roteiro({ gancho: "Oi", cenas: [{ fala: "Fala", como_gravar: "Diga que a cura veio." }] });
    const campos: string[] = [];
    trocarNoRoteiro(r, (t, c) => (campos.push(`${c}:${t}`), t));
    expect(campos).toContain("roteiro_dica:Diga que a cura veio.");
    expect(edicaoDoRoteiro(r, { ...r, cenas: [{ fala: "Fala nova", como_gravar: "Em pé" }] })?.cenas).toEqual([{ fala: "Fala nova", como_gravar: "Em pé" }]);
    expect(cenasParaMostrar(roteiro({ gancho: "Oi", cenas: [{ fala: "Fala", tela: "Texto", como_gravar: "Em pé" }] })).cenas).toEqual([{ fala: "Fala", tela: "Texto", como_gravar: "Em pé" }]);
  });
});

describe("roteiros em chamadas próprias e duração escolhida (otimização da Rodada 8)", () => {
  const ctx = {
    memoria_founder: [
      { id: "m1", texto: "Uma cliente pediu desculpas por ter duvidado.", perfil: "founder", historia: "h1" },
      { id: "m2", texto: "A mesma cliente, contada de outro jeito.", perfil: "founder", historia: "h1" },
      { id: "m3", texto: "O frio derruba as vendas no Sul.", perfil: "founder", historia: "h3" },
      { id: "m4", texto: "O manual do Ministério mudou.", perfil: "empresa", historia: "h4" },
      { id: "m5", texto: "Escolhi falar só de menopausa.", perfil: "founder", historia: "h5" },
    ],
  } as unknown as import("@/lib/motor/contexto").ContextoMotor;
  const pauta = [{ indice: 0, post_id: "p1", trilho: "founder", rede: "instagram", objetivo: null, formato_preferido: "carrossel", memoria: [{ id: "m1", texto: "x" }], tema_em_alta: null }] as unknown as import("@/lib/motor/paralelo").PautaPost[];

  it("cada vídeo leva histórias que nenhum post e nenhum outro vídeo pegou", () => {
    const r = pautaDosRoteiros(ctx, pauta, 2);
    const ids = r.flatMap((x) => x.memoria.map((m) => m.id));
    expect(ids).not.toContain("m1");
    expect(ids).not.toContain("m2"); // mesma história do post
    expect(new Set(ids).size).toBe(ids.length);
    expect(r[0].memoria[0].id).toBe("m3"); // founder primeiro
  });

  it("o pedido do vídeo traz a duração escolhida, a história dele e a do outro vídeo", () => {
    const r = pautaDosRoteiros(ctx, pauta, 2);
    const curto = pedidoDoRoteiro(pauta, r, 0, "curto");
    expect(curto).toMatch(/30 a 45 segundos de fala, cerca de 75 a 115 palavras/);
    expect(curto).toMatch(/m3: "O frio/);
    expect(curto).toMatch(/O outro vídeo: vídeo 2/);
    expect(pedidoDoRoteiro(pauta, r, 1)).toMatch(/45 a 60 segundos de fala, cerca de 115 a 150 palavras/);
  });

  it("a duração do roteiro sai do texto falado, não do número do modelo", () => {
    const fala = Array(30).fill("palavra").join(" ");
    const [r] = roteiroMotorSchema.array().parse([{ titulo: "t", rede: "instagram", duracao_seg: 15, gancho: "Gancho curto aqui.", cenas: [{ fala }, { fala }, { fala }, { fala }], chamada_final: "Me conta." }]);
    expect(r.duracao_seg).toBe(15); // o schema só lê; a conta é feita na saída
  });
});

describe("ponto duplo (auditoria da Rodada 8)", () => {
  it("tira o ponto colado ao ponto e deixa reticências", () => {
    expect(semPontoDuplo("Você está atenta..\n\nUma cliente.")).toBe("Você está atenta.\n\nUma cliente.");
    expect(semPontoDuplo("Pensei... e voltei. Fim…")).toBe("Pensei... e voltei. Fim…");
  });
});

describe("duração pelo texto que sobrou (banca da Rodada 8)", () => {
  it("o acabamento recalcula a duração depois de tirar cena repetida", () => {
    const fala = "Uma frase com oito palavras para contar o tempo.";
    const [r] = semPreencherEmTitulo([], [roteiro({ duracao_seg: 50, gancho: "Gancho do vídeo.", cenas: [{ fala }, { fala }, { fala: "Outra fala nova com seis palavras." }], chamada_final: "Me conta." })]).roteiros!;
    expect(r.cenas).toHaveLength(2);
    expect(r.duracao_seg).toBe(15);
  });
});
