// Rodada 15B (Lente): as regras do prompt do Bruno no roteiro de vídeo. O roteiro do SaaS era a única vaga em que a r14
// ainda ganhava (falas de 28 a 40 palavras, didático, a mesma explicação duas vezes, jargão, "!" de anúncio).
import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema, type RoteiroVideo } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pautaDosRoteiros, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import { chamadaDoRoteiro, comPlanoNosRoteiros, MAX_PALAVRAS_FALA, pontuarRoteiro } from "@/lib/motor/roteiro-regras";
import { roteiroMotorSchema } from "@/lib/motor/saida";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

/** Um roteiro do jeito que a amostra final saiu (o do SaaS): falas longas, "!" de anúncio, jargão. */
export const roteiroDaAmostra = (): RoteiroVideo => ({
  id: "a-v1",
  titulo: "O número do seu sistema e o que o banco recebeu",
  rede: "instagram",
  duracao_seg: 60,
  gancho: "Você confia no número do seu sistema? Eu não confiaria.",
  gancho_tela: "Você confia no número do seu sistema?",
  cenas: [
    { fala: "Quando um dono me diz que já tem sistema e que ele resolve tudo, eu respondo que o sistema só registra o que você lançou, não o que o banco recebeu.", tela: "Lançado não é recebido", como_gravar: "Mostre de perto o extrato do banco e a tela do sistema." },
    { fala: "São dois números que parecem o mesmo, só que vêm de lugares diferentes: um é o que alguém digitou, o outro é o que caiu na conta. E quando ninguém compara os dois, você acaba confiando no seu próprio lançamento!", tela: "Dois números, duas origens", como_gravar: "Mostre de perto o extrato e a tela do sistema, apontando uma linha de cada lado." },
    { fala: "A conciliação é a ponte entre os dois números, porque ela cruza o que você lançou com o que o banco recebeu.", tela: "Conciliação: cruza o lançado com o recebido", como_gravar: "Una os dois papéis na frente da câmera, lado a lado." },
  ],
  chamada_final: "Se você ainda não compara o que o sistema diz com o que o banco recebeu, salve este vídeo para lembrar de conferir os dois.",
  legenda: "Seu sistema mostra o que alguém lançou. Quem mostra o que de fato entrou na conta é o banco!",
});

describe("a pauta do roteiro (arquétipo e chamada)", () => {
  it("o vídeo ganha arquétipo na rotação da marca, sem repetir o do último post do lote nem o do outro vídeo", () => {
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 3);
    const rs = pautaDosRoteiros(ctx, pauta, 2);
    const ultimo = [...pauta].reverse().find((p) => p.arquetipo)?.arquetipo;
    expect(rs.every((r) => r.arquetipo)).toBe(true);
    expect(rs[0].arquetipo).not.toBe(ultimo);
    expect(rs[1].arquetipo).not.toBe(rs[0].arquetipo);
    // Sem caso reservado ao vídeo, nunca "história" (o motor não inventa caso).
    for (const r of rs) if (!r.memoria.length) expect(r.arquetipo).not.toBe("historia");
  });

  it("o pedido do roteiro leva o arquétipo, o teto da fala e a chamada do plano no lugar da chamada do leitor", () => {
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    const plano = { chamadas: [{ tipo: "compartilhar" as const, quantidade: 1 }, { tipo: "salvar" as const, quantidade: 1 }], livres: 0, modo: "recomendado" as const };
    const rs = comPlanoNosRoteiros(pautaDosRoteiros(ctx, pauta, 1), plano);
    const pedido = pedidoDoRoteiro(pauta, rs, 0);
    expect(pedido).toMatch(/- arquétipo: /);
    expect(pedido).toContain(`Cada fala até ${MAX_PALAVRAS_FALA} palavras`);
    expect(pedido).toMatch(/chamada final deste vídeo \(o plano de chamadas do founder\)/);
    expect(pedido).not.toMatch(/- chamada final: uma só, no fim do vídeo/);
  });

  it("a chamada do vídeo é o tipo que o plano mais pede, nunca material no direct nem sem chamada", () => {
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "salvar", quantidade: 1 }, { tipo: "direct", quantidade: 2 }] })).toBe("direct");
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "compartilhar", quantidade: 1 }, { tipo: "salvar", quantidade: 1 }] })).toBe("compartilhar");
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "material_dm", quantidade: 1 }, { tipo: "sem_chamada", quantidade: 2 }, { tipo: "salvar", quantidade: 1 }] })).toBe("salvar");
    expect(chamadaDoRoteiro({ chamadas: [{ tipo: "material_dm", quantidade: 1 }] })).toBeUndefined();
    expect(chamadaDoRoteiro(null)).toBeUndefined();
  });

  it("a saída guarda o arquétipo e o tipo de chamada que o código pôs no roteiro", () => {
    const r = roteiroMotorSchema.parse({ gancho: "Ela pagava taxa a mais", cenas: [{ fala: "a" }, { fala: "b" }], arquetipo: "confronto", chamada_tipo: "salvar" });
    expect([r.arquetipo, r.chamada_tipo]).toEqual(["confronto", "salvar"]);
    const ruim = roteiroMotorSchema.parse({ gancho: "Ela pagava taxa a mais", cenas: [{ fala: "a" }, { fala: "b" }], arquetipo: "aula", chamada_tipo: "siga" });
    expect([ruim.arquetipo, ruim.chamada_tipo]).toEqual([undefined, undefined]);
  });
});

describe("a pontuação do roteiro (determinística, no fim da cadeia)", () => {
  it("tira a exclamação fora de fala literal e o travessão, e o ponto final da tela", () => {
    const r = pontuarRoteiro({
      ...roteiroDaAmostra(),
      gancho_tela: "Três formatos de data.",
      cenas: [
        { fala: "Ela me disse: \"Não acredito!\" e eu ri — foi assim!", tela: "Foi assim!" },
        { fala: "Só que o saldo não fechava.", tela: "O saldo não fechava." },
      ],
    });
    expect(r.cenas[0].fala).toBe("Ela me disse: \"Não acredito!\" e eu ri, foi assim.");
    expect(r.cenas[0].tela).toBe("Foi assim");
    expect(r.cenas[1].tela).toBe("O saldo não fechava");
    expect(r.gancho_tela).toBe("Três formatos de data");
    expect(r.legenda).not.toContain("!");
    // Pergunta fica com o "?"; idempotente.
    expect(pontuarRoteiro(r)).toEqual(r);
    expect(pontuarRoteiro({ ...r, gancho_tela: "Você confia no seu sistema?" }).gancho_tela).toBe("Você confia no seu sistema?");
  });
});

describe("o portão do roteiro com as regras do prompt do Bruno", () => {
  const codigos = (r: RoteiroVideo) => portaoRoteiro(r, { marca: { nome: "Conciliaí" } }).map((x) => x.codigo);

  it("o roteiro do SaaS da amostra final reprova pelo que o juiz apontou: fala longa, jargão e termo do ramo", () => {
    const cods = codigos(roteiroDaAmostra());
    expect(cods).toEqual(expect.arrayContaining(["fala-longa", "jargao-consultor", "sigla-na-tela"]));
    const longa = portaoRoteiro(roteiroDaAmostra()).find((x) => x.codigo === "fala-longa")!;
    expect(longa.corrigir).toMatch(/a fala da cena 1 tem 31 palavras; a fala da cena 2 tem 40 palavras/);
    expect(longa.corrigir).toMatch(/a chamada final tem 25 palavras/);
  });

  it("\"lançado x recebido\" e \"seu lançamento\" são termo do sistema; o lançamento de produto não", () => {
    const so = (fala: string) => codigos({ ...roteiroCurto(), cenas: [{ fala }, ...roteiroCurto().cenas.slice(1)] });
    expect(so("O sistema mostra o lançado, não o recebido.")).not.toContain("sigla-na-tela");
    expect(so("Lançado não é recebido, e ninguém confere.")).toContain("sigla-na-tela");
    expect(so("Você acaba confiando no seu próprio lançamento.")).toContain("sigla-na-tela");
    expect(so("O lançamento do curso foi num sábado.")).not.toContain("sigla-na-tela");
  });

  it("um roteiro curto, sem jargão e com a chamada do plano passa nas regras novas", () => {
    const cods = codigos(roteiroCurto());
    expect(cods.filter((c) => ["fala-longa", "jargao-consultor", "chamada-fora-do-tipo", "gancho-longo", "gancho-repete-palavra", "gancho-pergunta-longa"].includes(c))).toEqual([]);
  });

  it("gancho: até 12 palavras em 2 batidas, sem palavra repetida e pergunta só curta, com estratégia ou sem", () => {
    const g = (gancho: string, estrategia = true) => codigos({ ...roteiroCurto(), gancho, ...(estrategia ? { estrategia_assunto: "x" } : {}) });
    expect(g("A Solange tinha certeza de que perdia dinheiro na maquininha, mas não sabia por onde ela perdia.")).toEqual(expect.arrayContaining(["gancho-longo", "gancho-repete-palavra"]));
    expect(g("Você sabe quem, na sua agência, olhou o seu resultado essa semana?")).toContain("gancho-pergunta-longa");
    expect(g("Ela pagava taxa a mais na maquininha.\nE nem sabia.")).not.toContain("gancho-longo");
    expect(g("Ela pagava taxa a mais. Na maquininha. E nem sabia.", false)).toContain("gancho-longo");
  });

  it("a chamada final é a do plano: outro tipo reprova, o tipo certo passa", () => {
    expect(codigos({ ...roteiroCurto(), chamada_tipo: "compartilhar" })).toContain("chamada-fora-do-tipo");
    expect(codigos({ ...roteiroCurto(), chamada_tipo: "compartilhar", chamada_final: "Manda para a amiga que tem loja e nunca confere a maquininha." })).not.toContain("chamada-fora-do-tipo");
    expect(codigos({ ...roteiroCurto(), chamada_tipo: undefined })).not.toContain("chamada-fora-do-tipo");
  });

  it("a pontuação tira o \"!\" de anúncio do roteiro da amostra", () => {
    const r = pontuarRoteiro(roteiroDaAmostra());
    expect(JSON.stringify(r)).not.toContain("!");
  });
});

/** O mesmo assunto contado do jeito das regras: falas curtas, uma ideia por cena, chamada de salvar. */
function roteiroCurto(): RoteiroVideo {
  return {
    ...roteiroDaAmostra(),
    gancho: "Ela pagava taxa a mais na maquininha.\nE nem sabia.",
    gancho_tela: "Ela pagava taxa a mais na maquininha",
    cenas: [
      { fala: "A dona de uma ótica me mostrou o extrato do mês.", tela: "O extrato do mês", como_gravar: "Mostre o extrato impresso de perto, com uma linha grifada." },
      { fala: "Cada venda no cartão tinha um desconto que ninguém tinha combinado.", tela: "1. O desconto que ninguém combinou", como_gravar: "Aponte a linha do desconto no extrato." },
      { fala: "Ela foi linha por linha, com uma caneta na mão.", tela: "2. Linha por linha", como_gravar: "Segure a caneta sobre o papel." },
      { fala: "No fim do mês, a diferença pagava a conta de luz da loja.", tela: "3. A diferença do mês", como_gravar: "Mostre a conta de luz ao lado do extrato." },
    ],
    chamada_final: "Salve este vídeo e confira o seu extrato no fim do mês.",
    legenda: "Quanto você paga de taxa de verdade?\n\nA conta da ótica fechou quando ela olhou linha por linha.",
    chamada_tipo: "salvar",
  };
}

describe("as regras no prompt do roteiro (princípio, nunca a frase do caso)", () => {
  it("a seção 12 traz gancho concreto em duas batidas, arquétipo, história com prova, fala curta, sem jargão e a chamada do plano", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const s12 = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"));
    expect(s12).toMatch(/Nas 7 primeiras palavras, algo concreto/);
    expect(s12).toMatch(/a segunda vira a primeira de ponta-cabeça/);
    expect(s12).toMatch(/arquétipo do vídeo \(história, número, erro comum ou confronto\)/);
    expect(s12).toMatch(/o problema, a virada e a prova/);
    expect(s12).toContain(`Cada fala até ${MAX_PALAVRAS_FALA} palavras`);
    expect(s12).toMatch(/a mesma explicação nunca aparece duas vezes/);
    expect(s12).toMatch(/Exclamação só dentro de fala de alguém entre aspas/);
    expect(s12).toMatch(/nunca "comente aqui" nem "siga para mais"/);
    // Nada do caso do SaaS no prompt (motor automático): nem a marca, nem o termo dele.
    expect(s12).not.toMatch(/concilia|lançado|Solange/i);
  });

  it("o estrategista recebe o arquétipo da vaga de vídeo", async () => {
    const { pedidoDoEstrategista, SISTEMA_ESTRATEGISTA } = await import("@/lib/motor/estrategista");
    expect(SISTEMA_ESTRATEGISTA).toMatch(/As regras do gancho do item 6 valem para ela/);
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    const roteiros = pautaDosRoteiros(ctx, pauta, 1);
    const pedido = pedidoDoEstrategista({ ctx, pauta, candidatos: [], servem: [], roteiros, concorrentes: [] } as never);
    expect(pedido).toMatch(/v1: roteiro de Reels[^\n]*\n(?:[^\n]*\n)*?\s+arquétipo desta vaga/);
  });
});
