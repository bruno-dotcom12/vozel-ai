import { afterEach, describe, expect, it, vi } from "vitest";
import { provedorConfigurado, type LLM } from "@/lib/llm";
import { errosDeFidelidade, extrairMemoria, lerExtracao, SISTEMA_EXTRATOR, soCitada } from "@/lib/memoria/extrator";

// Rodada 9 (decisão do Bruno depois de docs/pesquisa/teste-modelo-extrator-memoria.md): o extrator vai para o Sonnet
// 5.5 por variável própria, e o pedido e o código cuidam do que o teste mostrou: a história principal inteira num item,
// a terceira pessoa mantida, a causa que a pessoa não ligou e a palavra só citada fora do estilo. Sem IA de verdade.

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("modelo do extrator", () => {
  it("Sonnet 5.5 por padrão, trocável por ANTHROPIC_MODEL_MEMORIA; o Haiku do 'rapido' não muda", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chave-de-teste");
    vi.stubEnv("LLM_PROVIDER", "");
    vi.stubEnv("DEMO_MODE", "");
    expect(provedorConfigurado("memoria")?.nome).toBe("claude:claude-sonnet-5-5");
    expect(provedorConfigurado("rapido")?.nome).toBe("claude:claude-haiku-4-5");
    vi.stubEnv("ANTHROPIC_MODEL_MEMORIA", "claude-haiku-4-5");
    expect(provedorConfigurado("memoria")?.nome).toBe("claude:claude-haiku-4-5");
  });

  it("extrairMemoria usa o modelo que recebe e o pedido novo", async () => {
    const sistemas: string[] = [];
    const llm: LLM = { nome: "falso", gerar: async (s) => (sistemas.push(s), JSON.stringify({ itens: [], estilo: null })) };
    await extrairMemoria({ texto: "Eu atendo 40 clínicas de fisioterapia em Campinas.", fonte: "fala" }, llm);
    expect(sistemas[0]).toBe(SISTEMA_EXTRATOR);
  });
});

describe("pedido do extrator", () => {
  it("história principal primeiro e inteira, terceira pessoa mantida, causa como ele disse, exemplo fora do estilo", () => {
    expect(SISTEMA_EXTRATOR).toMatch(/A história principal do TEXTO vem primeiro, inteira, num item só/);
    expect(SISTEMA_EXTRATOR).toMatch(/Nunca a parta em vários itens/);
    expect(SISTEMA_EXTRATOR).toMatch(/Nunca troque essa pessoa por "eu"/);
    expect(SISTEMA_EXTRATOR).toMatch(/Dizer com outras palavras não muda a causa/);
    expect(SISTEMA_EXTRATOR).toMatch(/só cita como exemplo do que outros dizem/);
    // Os nomes do teste da Prisma não entram no pedido (o reteste não fica viciado).
    expect(SISTEMA_EXTRATOR).not.toMatch(/Wilson|Marisol/);
  });
});

describe("terceira pessoa não vira 'eu'", () => {
  const fonte = "Pergunta: Conte uma história real.\nResposta do founder: O Rogério chegou no escritório com as notas fiscais numa caixa de sapato. Em três meses, organizou tudo e abriu a segunda loja.";

  it("o item que troca o personagem por 'eu' sai; na terceira pessoa fica", () => {
    expect(errosDeFidelidade("Eu cheguei no escritório com as notas numa caixa de sapato e abri a segunda loja.", "O Rogério chegou no escritório com as notas fiscais numa caixa de sapato.", fonte))
      .toEqual(expect.arrayContaining([expect.stringContaining("eu")]));
    expect(errosDeFidelidade("O Rogério chegou com as notas numa caixa de sapato e, em três meses, abriu a segunda loja.", "O Rogério chegou no escritório com as notas fiscais numa caixa de sapato.", fonte)).toEqual([]);
  });

  it("quando o founder fala na primeira pessoa, 'eu' vale", () => {
    const fala = "Eu atendi o Rogério quando ele chegou com as notas numa caixa de sapato.";
    expect(errosDeFidelidade("Eu atendi o Rogério, que chegou com as notas numa caixa de sapato.", fala, fala)).toEqual([]);
  });

  it("'disse' e 'quis' do personagem não contam como 'eu'", () => {
    const f = "A cliente disse que quis desistir no segundo mês.";
    expect(errosDeFidelidade("A cliente disse que quis desistir no segundo mês.", f, f)).toEqual([]);
  });
});

describe("paráfrase não muda a causa", () => {
  it("'por isso' e 'porque' que o texto não liga saem; com a ligação no texto, ficam", () => {
    const f = "A Joana travou no módulo dois. Um ano depois voltou e terminou o curso.";
    expect(errosDeFidelidade("A Joana travou no módulo dois e, por isso, voltou um ano depois.", f, f)).toEqual([expect.stringContaining("causa")]);
    const comCausa = "A Joana voltou porque o filho entrou na escola e ela teve tempo.";
    expect(errosDeFidelidade("A Joana voltou porque o filho entrou na escola.", comCausa, comCausa)).toEqual([]);
  });

  it("na leitura, o item com causa inventada sai e os fiéis ficam", () => {
    const f = "Eu fechei a loja do centro em 2022. Abri a loja do bairro em 2023 e hoje ela vende mais.";
    const r = lerExtracao({
      itens: [
        { tipo: "historia", perfil: "founder", texto: "Fechei a loja do centro em 2022 e, por isso, abri a do bairro em 2023.", texto_original: f },
        { tipo: "prova", perfil: "founder", texto: "A loja do bairro, aberta em 2023, hoje vende mais.", texto_original: "Abri a loja do bairro em 2023 e hoje ela vende mais." },
      ],
    }, f, { fonte: "fala" });
    expect(r.itens.map((i) => i.tipo)).toEqual(["prova"]);
    expect(r.descartados).toBe(1);
  });
});

describe("palavra só citada não é estilo", () => {
  it("entre aspas é o que os outros dizem; fora das aspas é dele", () => {
    const f = 'Quem promete "garantido" no consultório perde a confiança. Na real, eu explico com calma.';
    expect(soCitada("garantido", f)).toBe(true);
    expect(soCitada("na real", f)).toBe(false);
    expect(soCitada("garantido", `${f} Resultado garantido não existe.`)).toBe(false);
  });

  it("na leitura do estilo, a palavra citada sai", () => {
    const f = `${'Quem promete "garantido" no consultório perde a confiança, e eu vejo isso toda semana no consultório. '.repeat(6)}Na real, eu explico com calma, mostro o exame na tela e deixo a pessoa perguntar tudo antes de decidir qualquer coisa, sem pressa nenhuma.`;
    const r = lerExtracao({ itens: [], estilo: { tom: "Calmo", palavras_que_usa: ["garantido", "na real"] } }, f, { fonte: "fala" });
    expect(r.estilo?.palavras_que_usa).toEqual(["na real"]);
  });
});
