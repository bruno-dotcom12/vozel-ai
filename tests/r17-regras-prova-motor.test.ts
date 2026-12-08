import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";

const criado = vi.hoisted(() => ({ pensarNaEscrita: [] as (string | undefined)[], llm: null as unknown }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => {
    criado.pensarNaEscrita.push(process.env.ANTHROPIC_PENSAR_ESCRITA);
    return criado.llm as import("@/lib/llm").LLM | null;
  },
}));
afterEach(() => {
  criado.pensarNaEscrita = [];
  criado.llm = null;
  vi.unstubAllEnvs();
});
import { SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DOS_PRINCIPIOS } from "@/lib/regras-motor/principios";
import { custoEstimadoDaProva, ESTIMATIVA_DO_MOTOR_FRIO_USD, ESTIMATIVA_DO_MOTOR_USD, ProvaSemEfeito, rodarMotorComRegras, type FounderDaProva, type PautaDaProva } from "@/lib/regras-motor/prova-motor";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const founder = JSON.parse(readFileSync(path.join(__dirname, "__fixtures__/r17-prova/founder-pets.json"), "utf8")) as FounderDaProva;
const comFounder = { founder: (n: string) => (n === "pets" ? founder : null), kit: () => null };

const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const P_ROTEIRO = "A fala do vídeo entra no assunto na primeira frase e não promete o que o vídeo não vai mostrar.";
const P_ESTRATEGIA = "A escolha do assunto parte de um fato que o founder viveu, e não de uma ideia geral do ramo dele.";

const ligada = (principio: string, etapas: Etapa[], formatos: string[] = [], estado: RegraMotor["estado"] = "ligada") =>
  novaRegra({ estado, principio, alcance: { etapas, formatos }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });

const carrossel = {
  id: "abc-p1",
  formato: "carrossel",
  formato_motor: "carrossel",
  gancho: "Você busca o cachorro na creche e ele foi mordido por outro",
  estrategia_assunto: "Juntar mais cachorro brincando não deixa o cachorro mais feliz, e um grupo pequeno e calmo resolve.",
  fio_da_historia: "Um labrador mordeu outro cachorro porque a brincadeira agitada no calor o deixava no limite, e um grupo menor com pausa resolveu.",
  termos: [{ termo: "dia de avaliação", explicacao: "Um dia de teste antes de começar, para ver com quais cachorros ele fica bem." }],
  personagens: [{ quem: "Thor", papel: "Um labrador que chegou na creche" }],
  dor: { pensa: "E se meu cachorro morder alguém ou for mordido sem eu ver?", perde: "A tranquilidade de trabalhar sem pensar no cachorro" },
  chamada_tipo: "direct",
  arquetipo: "cena_do_grupo",
  forma: "frase_sobre_foto",
  leitor: "cliente_final",
  objetivo: "gerar_clientes",
  enderecamento: { objetivo: "gerar_clientes", publico: "Tutor de cachorro que trabalha fora o dia todo e está escolhendo creche" },
  memoria_usada: ["pets-m2"],
  origem_caso: { memoria_id: "pets-m2", trecho: "O Thor mordeu de leve outro cachorro." },
  outra_historia: "O Bidu parou de latir no apartamento porque passou a chegar cansado da creche.",
  slides: [{ titulo: "x", texto: "y" }],
};

const roteiro = {
  id: "R1f-v1",
  titulo: "Mais gente no mesmo processo",
  arquetipo: "confronto",
  chamada_tipo: "direct",
  estrategia_assunto: "Mais gente num processo manual só deixa o fechamento mais caro.",
  memoria_usada: ["pets-m2"],
  rede: "instagram",
  enderecamento: { objetivo: "gerar_clientes", publico: "Dona de loja que fecha o caixa à mão" },
  gancho: "Seu fechamento demora porque tem gente demais nele",
  cenas: [{ fala: "x", tela: "y" }],
  chamada_final: "z",
  legenda: "w",
};

const pautaCarrossel: PautaDaProva = { id: "r16-pets", nicho: "pets", formato: "carrossel", fio: false, amostra: "r16", post_id: "abc-p1", post_original: carrossel };
const pautaRoteiro: PautaDaProva = { id: "r16-pets-roteiro", nicho: "pets", formato: "roteiro", fio: false, amostra: "r16", post_id: "R1f-v1", post_original: roteiro };

const postDoModelo = (extra: Record<string, unknown> = {}) => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Seu cachorro volta da creche com a pata marcada?",
  slides_ou_arte: [{ titulo: "Abertura da prova", texto: "Texto um." }, { titulo: "O meio", texto: "Texto dois." }],
  legenda: "Legenda da prova.", hashtags: [], origem_tema: "founder",
  ...extra,
});
const roteiroDoModelo = () => ({ titulo: "Vídeo da prova", rede: "instagram", gancho: "Todo mês alguém me pergunta isso.", gancho_tela: "Todo mês", cenas: [{ fala: "Primeira fala da prova.", tela: "Primeira" }, { fala: "Segunda fala da prova." }], chamada_final: "Salve e teste.", legenda: "Legenda do vídeo." });

function falso(respostas: (string | Error)[]) {
  const chamadas: { sistema: string; prefixo: string; pedido: string }[] = [];
  let i = 0;
  const llm = {
    nome: "falso",
    gerar: async () => "",
    gerarComPrefixo: async (sistema: string, prefixo: string, pedido: string) => {
      chamadas.push({ sistema, prefixo, pedido });
      const r = respostas[Math.min(i++, respostas.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
  } as unknown as LLM;
  return { llm, chamadas };
}
const umPost = () => JSON.stringify({ posts: [postDoModelo()], avisos: [] });
const umRoteiro = () => JSON.stringify({ roteiros: [roteiroDoModelo()] });

describe("rodarMotorComRegras: um post a partir do briefing guardado", () => {
  it("o briefing da amostra vira o pedido do escritor, com o contexto do founder no prefixo", async () => {
    const { llm, chamadas } = falso([umPost()]);
    const r = await rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].sistema).toBe(SISTEMA_MOTOR);
    expect(chamadas[0].prefixo).toContain("Pata Mansa");
    const pedido = chamadas[0].pedido;
    for (const trecho of [carrossel.estrategia_assunto, carrossel.gancho, carrossel.fio_da_historia, "dia de avaliação", "Thor", "E se meu cachorro morder alguém", carrossel.outra_historia, "pets-m2", "direct"]) expect(pedido, trecho).toContain(trecho);
    expect(pedido).toContain("O Thor, um labrador, mordeu"); // o texto do item da memória reservado ao post
    expect(pedido).not.toContain(CABECALHO_DOS_PRINCIPIOS);
    expect(r.post.slides.map((s) => s.titulo)).toEqual(["Abertura da prova", "O meio"]);
    expect(r.post.legendas.instagram).toContain("Legenda da prova.");
  });

  it("com e sem a regra a pauta é a mesma: o pedido muda só pelo bloco dos princípios", async () => {
    const sem = falso([umPost()]);
    const com = falso([umPost()]);
    await rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm: sem.llm });
    await rodarMotorComRegras(pautaCarrossel, [ligada(P_ESCRITOR, ["escritor"])], { ...comFounder, llm: com.llm });
    expect(com.chamadas[0].prefixo).toBe(sem.chamadas[0].prefixo);
    expect(com.chamadas[0].pedido).toContain(P_ESCRITOR);
    const linhas = com.chamadas[0].pedido.split("\n");
    const i = linhas.findIndex((l) => l === CABECALHO_DOS_PRINCIPIOS);
    expect(i).toBeGreaterThan(0);
    expect([...linhas.slice(0, i), ...linhas.slice(i + 2)].join("\n")).toBe(sem.chamadas[0].pedido);
  });

  it("a regra de outra etapa não entra, e a que só vale em outro formato também não", async () => {
    const { llm, chamadas } = falso([umPost()]);
    await rodarMotorComRegras(pautaCarrossel, [ligada(P_ESCRITOR, ["escritor"]), ligada(P_ROTEIRO, ["roteiro"]), ligada(P_ESTRATEGIA, ["estrategista"]), ligada("A legenda não repete as lâminas, só a chamada final repete.", ["legenda"], ["roteiro"])], { ...comFounder, llm });
    expect(chamadas[0].pedido).toContain(P_ESCRITOR);
    for (const fora of [P_ROTEIRO, P_ESTRATEGIA, "A legenda não repete"]) expect(chamadas[0].pedido).not.toContain(fora);
  });

  it("recusa a prova que não mediria nada: nenhuma regra da lista entra no pedido (nunca um empate falso)", async () => {
    const { llm, chamadas } = falso([umPost()]);
    for (const regras of [[ligada(P_ESTRATEGIA, ["estrategista"])], [ligada(P_ROTEIRO, ["roteiro"])], [ligada(P_ESCRITOR, ["escritor"], [], "aprovada")], [ligada(P_ESCRITOR, ["escritor"], ["citacao"])]]) {
      await expect(rodarMotorComRegras(pautaCarrossel, regras, { ...comFounder, llm })).rejects.toBeInstanceOf(ProvaSemEfeito);
    }
    expect(chamadas).toHaveLength(0);
  });

  it("o fio (carrossel de prints) segue o formato da pauta", async () => {
    const { llm, chamadas } = falso([umPost()]);
    await rodarMotorComRegras({ ...pautaCarrossel, fio: true, post_original: { ...carrossel, formato_motor: "print_de_tweet" } }, [ligada(P_ESCRITOR, ["escritor"], ["carrossel"])], { ...comFounder, llm });
    expect(chamadas[0].pedido).toContain("carrossel de prints");
    expect(chamadas[0].pedido).toContain(P_ESCRITOR);
  });
});

describe("rodarMotorComRegras: o roteiro", () => {
  it("escreve o roteiro com as regras do roteiro e devolve como post, pelo postDoRoteiro", async () => {
    const { llm, chamadas } = falso([umRoteiro()]);
    const r = await rodarMotorComRegras(pautaRoteiro, [ligada(P_ROTEIRO, ["roteiro"]), ligada(P_ESCRITOR, ["escritor"])], { ...comFounder, llm });
    expect(chamadas[0].pedido).toContain("escreva só o roteiro do vídeo 1");
    expect(chamadas[0].pedido).toContain(P_ROTEIRO);
    expect(chamadas[0].pedido).not.toContain(P_ESCRITOR);
    expect(chamadas[0].pedido).toContain(roteiro.estrategia_assunto);
    expect(r.post.padrao_inspirador).toBe("roteiro-de-video");
    expect(r.post.slides.map((s) => s.texto)).toEqual(["Todo mês alguém me pergunta isso.", "Primeira fala da prova.", "Segunda fala da prova.", "Salve e teste."]);
  });

  it("regra de roteiro numa pauta de carrossel, ou de escritor numa de roteiro, é prova sem efeito", async () => {
    const { llm } = falso([umRoteiro()]);
    await expect(rodarMotorComRegras(pautaRoteiro, [ligada(P_ESCRITOR, ["escritor"])], { ...comFounder, llm })).rejects.toBeInstanceOf(ProvaSemEfeito);
  });
});

describe("rodarMotorComRegras: falhas e custo", () => {
  it("resposta fora do formato na primeira vez: tenta de novo, com o erro no pedido", async () => {
    const { llm, chamadas } = falso(["isto não é JSON", umPost()]);
    const r = await rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1].pedido).toMatch(/resposta anterior veio inválida/i);
    expect(r.post.gancho).toBeTruthy();
  });

  it("duas respostas ruins: erro claro, sem inventar post", async () => {
    const { llm } = falso(["nada", "{ \"posts\": [] }"]);
    await expect(rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm })).rejects.toThrow(/não devolveu um post válido/i);
  });

  it("soma o custo das chamadas, e o custo estimado é o da meta da prova", async () => {
    const { llm } = falso(["nada", umPost()]);
    let n = 0;
    const medir = async <T>(fn: () => Promise<T>) => ({ valor: await fn(), dolares: ++n === 1 ? 0.03 : 0.04 });
    const r = await rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm, medir });
    expect(r.dolares).toBeCloseTo(0.07, 5);
    expect(custoEstimadoDaProva(pautaCarrossel, [])).toBe(ESTIMATIVA_DO_MOTOR_USD);
    expect(ESTIMATIVA_DO_MOTOR_USD).toBeLessThanOrEqual(0.07);
    // uma prova de quatro chamadas (a primeira com o cache frio) cabe no teto de US$ 0,45 junto de um juiz de ~US$ 0,1
    expect(ESTIMATIVA_DO_MOTOR_FRIO_USD + 3 * ESTIMATIVA_DO_MOTOR_USD).toBeLessThan(0.45 - 0.1);
  });

  it("sem modelo dado, cria o provedor SEM raciocínio na escrita (a prova cabe no teto), e devolve o ambiente como estava", async () => {
    criado.llm = falso([umPost()]).llm;
    vi.stubEnv("ANTHROPIC_PENSAR_ESCRITA", "");
    process.env.ANTHROPIC_PENSAR_ESCRITA = "1";
    await rodarMotorComRegras(pautaCarrossel, [], comFounder);
    expect(criado.pensarNaEscrita).toEqual(["0"]);
    expect(process.env.ANTHROPIC_PENSAR_ESCRITA).toBe("1");
    delete process.env.ANTHROPIC_PENSAR_ESCRITA;
    await rodarMotorComRegras(pautaCarrossel, [], comFounder);
    expect(process.env.ANTHROPIC_PENSAR_ESCRITA).toBeUndefined();
  });

  it("com pensar: true, o provedor sai como o do motor de produção (raciocínio adaptativo)", async () => {
    criado.llm = falso([umPost()]).llm;
    vi.stubEnv("ANTHROPIC_PENSAR_ESCRITA", "");
    delete process.env.ANTHROPIC_PENSAR_ESCRITA;
    await rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, pensar: true });
    expect(criado.pensarNaEscrita).toEqual([undefined]);
  });

  it("sem modelo, sem founder ou modelo que falha: erro claro", async () => {
    await expect(rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm: null })).rejects.toThrow(/sem chave/i);
    await expect(rodarMotorComRegras({ ...pautaCarrossel, nicho: "outro-nicho" }, [], { ...comFounder, llm: falso([umPost()]).llm })).rejects.toThrow(/founder fictício/i);
    await expect(rodarMotorComRegras(pautaCarrossel, [], { ...comFounder, llm: falso([new Error("Claude recusou a solicitação")]).llm })).rejects.toThrow(/recusou/i);
  });
});
