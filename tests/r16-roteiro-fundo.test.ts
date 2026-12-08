// Rodada 16, depois da auditoria de cobertura (decisão do Bruno, 06/10): o roteiro aprofunda a história. A nota da v2 no
// roteiro SaaS: «Legal a história; aprofundaria mais para ter mais história, senão o roteiro do vídeo fica muito rápido».
// Mais cenas do caso real da memória, a dor dita por dentro, a causa e o que fazer, com a fluidez e o papel dos posts
// adaptados à fala. Sem chamada paga: o roteiro SaaS aprovado é a âncora (o que passou não pode piorar) e a versão
// aprofundada dele, escrita só com fatos da memória da conta, mostra a forma que o portão pede.
import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/r16-oito-textos/saas-b2b.json";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema, type RoteiroVideo } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { blocoDaEstrategia, pautaDoLote, pautaDosRoteiros, pedidoDoResto, pedidoDoRoteiro } from "@/lib/motor/paralelo";
import {
  comPapeisDasCenas,
  comOrigemNoRoteiro,
  DURACAO_HISTORIA,
  MAX_CENAS_HISTORIA,
  MAX_PALAVRAS_CAUSA,
  MAX_PALAVRAS_FALA,
  MIN_CENAS_CASO,
  MIN_CENAS_HISTORIA,
  REGRAS_FALA_ROTEIRO,
  REGRAS_HISTORIA_FUNDA,
} from "@/lib/motor/roteiro-regras";
import { duracaoDoRoteiro } from "@/lib/motor/roteiros-locais";
import { roteiroMotorSchema } from "@/lib/motor/saida";
import { acabamento } from "@/lib/motor/acabamento";
import { CLASSE_DO_CODIGO, palavras } from "@/lib/qualidade/portao";
import { portaoRoteiro } from "@/lib/qualidade/portao-roteiro";
import { aplicarPortaoRoteiros, SISTEMA_PORTAO_ROTEIRO } from "@/lib/qualidade/portao-roteiro-ia";
import type { LLM } from "@/lib/llm";

/** A memória da conta SaaS fictícia da amostra (data/qualidade/founders-ficticios/saas-b2b.json), os itens que o caso usa. */
const MEMORIA = [
  { id: "saas-b2b-m4", texto: "O Josué é financeiro de uma distribuidora de bebidas em Contagem. Fechava o mês em 8 dias, com ele e a Lari virando madrugada em planilha. Depois que implantou o Conciliaí, caiu para 3 dias úteis. Ele me disse que agora sobra tempo para olhar fluxo de caixa de verdade." },
  { id: "saas-b2b-m6", texto: "Contratar mais gente para o financeiro não resolve fechamento lento. Se o processo é manual, mais gente só deixa o processo manual mais caro. Primeiro arrume o fluxo, depois decida quantas pessoas precisa." },
  { id: "saas-b2b-m13", texto: "Nos clientes que a gente acompanha, o financeiro gastava em média 7,5 dias úteis por mês só conciliando. Depois de dois meses de uso, a média caiu para 3 dias. Foi só parar de procurar divergência que o sistema já achou." },
];

/** O roteiro SaaS que o Bruno aprovou na v2 (a âncora), como saiu do motor. */
const ancora = (): RoteiroVideo => structuredClone((fixture as unknown as { analise: { roteiros: RoteiroVideo[] } }).analise.roteiros[0]);
const ctxConta = { marca: { nome: "Conciliaí" } };
const codigos = (r: RoteiroVideo, ctx = {}) => portaoRoteiro(r, { ...ctxConta, ...ctx }).map((x) => x.codigo);

/**
 * A âncora aprofundada, à mão e só com fatos da memória: todas as cenas aprovadas ficam, palavra por palavra, e o caso
 * do Josué (m4) entra antes da virada, com a dor dita por dentro (a pergunta de quem confere a planilha). É a forma que
 * o prompt e o portão pedem; o teste prova que ela passa e que nada do que a âncora acertou piorou.
 */
function aprofundado(): RoteiroVideo {
  const a = ancora();
  const [media, braco, virada, causa, produto, fluxo] = a.cenas;
  const cenas = [
    media,
    { fala: "O Josué, financeiro de uma distribuidora de bebidas em Contagem, fechava o mês em 8 dias.", tela: "8 dias para fechar o mês", como_gravar: "Mostre de perto o calendário do mês com os 8 dias marcados.", papel: "historia" as const },
    { fala: "Ele e a Lari, que fecha o mês junto com ele, viravam madrugada conferindo o banco na planilha.", como_gravar: "Mostre a planilha impressa, com as linhas riscadas à caneta.", papel: "historia" as const },
    { fala: "E cada diferença que sobrava trazia a mesma pergunta: será que fui eu que lancei errado?", tela: "Será que fui eu?", papel: "dor" as const },
    braco,
    virada,
    causa,
    produto,
    fluxo,
  ];
  const r = { ...a, cenas, memoria_usada: ["saas-b2b-m4", "saas-b2b-m6", "saas-b2b-m13"] };
  return { ...r, duracao_seg: duracaoDoRoteiro(r) };
}

describe("a âncora: o roteiro SaaS aprovado não piora", () => {
  it("o portão de hoje só acrescenta o caso raso ao que a âncora já tinha (ritmo-de-ia); nenhuma regra antiga muda", () => {
    expect(codigos(ancora()).sort()).toEqual(["caso-raso", "ritmo-de-ia"]);
  });

  it("o caso raso é a nota do Bruno: pede mais cenas do caso e a dor por dentro, com os fatos do item, sem inventar", () => {
    const rep = portaoRoteiro(ancora(), { ...ctxConta, memoria: MEMORIA }).find((x) => x.codigo === "caso-raso");
    expect(rep?.corrigir).toMatch(/2 cenas do caso antes da virada/);
    expect(rep?.corrigir).toMatch(new RegExp(`pelo menos ${MIN_CENAS_CASO}`));
    expect(rep?.corrigir).toMatch(/dor/);
    expect(rep?.corrigir).toMatch(/sem fato novo/);
    // Os fatos vêm do item que o roteiro usou (memoria_usada), com as palavras da memória.
    expect(rep?.corrigir).toContain("7,5 dias úteis por mês");
    expect(CLASSE_DO_CODIGO["caso-raso"]).toBe("interno");
  });

  it("a âncora aprofundada passa: nenhum código novo, a história inteira e a duração na faixa nova", () => {
    const r = aprofundado();
    const antes = new Set(codigos(ancora()));
    const depois = codigos(r);
    expect(depois.filter((c) => !antes.has(c))).toEqual([]);
    expect(depois).not.toContain("caso-raso");
    expect(depois.filter((c) => c.startsWith("historia-") || c.startsWith("causa-") || c === "fala-longa")).toEqual([]);
    expect(r.cenas.length).toBeGreaterThanOrEqual(MIN_CENAS_HISTORIA);
    expect(r.cenas.length).toBeLessThanOrEqual(MAX_CENAS_HISTORIA);
    expect(r.duracao_seg).toBeGreaterThanOrEqual(DURACAO_HISTORIA.min);
    expect(r.duracao_seg).toBeLessThanOrEqual(DURACAO_HISTORIA.max);
    // O que a âncora acertou fica igual: gancho, virada, causa, o que fazer e chamada.
    const a = ancora();
    expect(r.gancho).toBe(a.gancho);
    expect(r.chamada_final).toBe(a.chamada_final);
    for (const c of a.cenas) expect(r.cenas.map((x) => x.fala)).toContain(c.fala);
  });

  it("a âncora aprofundada é história verdadeira: os fatos novos estão no item do Josué, e a origem é a memória", () => {
    const r = comOrigemNoRoteiro(aprofundado(), MEMORIA);
    expect(r.origem_caso?.memoria_id).toMatch(/^saas-b2b-m(4|6|13)$/);
    expect(r.precisa_revisao ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/não está no que você nos contou/)]));
    const m4 = MEMORIA[0].texto;
    for (const fato of ["Josué", "distribuidora de bebidas em Contagem", "8 dias", "Lari", "madrugada", "planilha"]) expect(m4).toContain(fato);
  });
});

describe("o caso raso no portão (princípio geral, pelos papéis das cenas)", () => {
  const base = (): RoteiroVideo => aprofundado();

  it(`a história precisa de ${MIN_CENAS_CASO} cenas do caso antes da virada, uma delas com a dor por dentro`, () => {
    const r = base();
    const semDor = { ...r, cenas: r.cenas.map((c) => (c.papel === "dor" ? { ...c, papel: "historia" as const } : c)) };
    const rep = portaoRoteiro(semDor, ctxConta).find((x) => x.codigo === "caso-raso");
    expect(rep?.corrigir).toMatch(/nenhuma cena diz a dor por dentro/);
    const curta = { ...r, cenas: r.cenas.filter((_, i) => i !== 1 && i !== 2 && i !== 4) };
    expect(portaoRoteiro(curta, ctxConta).find((x) => x.codigo === "caso-raso")?.corrigir).toMatch(/2 cenas do caso antes da virada/);
  });

  it("o curto escolhido pelo founder fica curto; o vídeo que não conta história não ganha a regra", () => {
    expect(codigos(ancora(), { duracaoCurta: true })).not.toContain("caso-raso");
    const semVirada = { ...ancora(), arquetipo: "numero" as const, cenas: ancora().cenas.map((c) => ({ fala: c.fala, tela: c.tela, como_gravar: c.como_gravar })) };
    expect(codigos(semVirada)).not.toContain("caso-raso");
  });

  it("sem item da memória, a reescrita não ganha fato: ela divide o caso que já está no roteiro", () => {
    const rep = portaoRoteiro({ ...ancora(), memoria_usada: [] }, ctxConta).find((x) => x.codigo === "caso-raso");
    expect(rep?.corrigir).toMatch(/divida/);
    expect(rep?.corrigir).not.toMatch(/fatos do caso/);
  });
});

describe("o papel da dor nas cenas e as reescritas", () => {
  it("a saída do motor e a reescrita guardam o papel dor; a história cabe em até MAX_CENAS_HISTORIA cenas na reescrita", async () => {
    const r = roteiroMotorSchema.parse({ gancho: "g", cenas: [{ fala: "a", papel: "dor" }, { fala: "b", papel: "historia" }] });
    expect((r.cenas[0] as { papel?: string }).papel).toBe("dor");
    expect(comPapeisDasCenas([{ fala: "será que fui eu que lancei errado?" }], [{ fala: "E cada diferença trazia a pergunta: será que fui eu que lancei errado?", papel: "dor" }])[0].papel).toBe("dor");
    expect(SISTEMA_PORTAO_ROTEIRO).toMatch(/historia, dor, virada, causa ou o_que_fazer/);
    expect(SISTEMA_PORTAO_ROTEIRO).toMatch(/fatos_do_caso/);
  });

  it("a reescrita do caso raso recebe os fatos do item que o roteiro usou, e a resposta com 9 cenas entra", async () => {
    let entrada: Record<string, unknown> = {};
    const fundo = aprofundado();
    const llm: LLM = {
      nome: "falso",
      gerar: async (_s, prompt) => {
        entrada = JSON.parse(prompt.slice(prompt.indexOf("{")));
        return JSON.stringify({ roteiros: [{ id: fundo.id, titulo: fundo.titulo, gancho: fundo.gancho, gancho_tela: fundo.gancho_tela, cenas: fundo.cenas.map((c) => ({ fala: c.fala, tela: c.tela ?? "", como_gravar: c.como_gravar ?? "", papel: c.papel })), chamada_final: fundo.chamada_final, legenda: fundo.legenda }] });
      },
    };
    const semIa = async (rs: RoteiroVideo[]) => rs.map((r) => ({ post_id: r.id, status: "pulado" as const, problemas: [], ms: 0 }));
    const out = await aplicarPortaoRoteiros([ancora()], llm, { ...ctxConta, memoria: MEMORIA }, { checar: semIa, segundaVolta: false });
    expect(entrada.fatos_do_caso).toEqual(expect.arrayContaining([MEMORIA[2].texto, MEMORIA[1].texto]));
    expect(out.roteiros[0].cenas).toHaveLength(9);
    expect(out.roteiros[0].cenas.map((c) => c.papel)).toContain("dor");
  });
});

describe("a fala que se liga: o conectivo de quem conta fica, a muleta sai", () => {
  it("na fala da cena, 'Aí', 'E aí' e 'Então' que fazem a história andar ficam; 'Olha,' e 'Bom,' saem; no gancho, como antes", () => {
    const r: RoteiroVideo = { ...ancora(), gancho: "Então contratar mais gente deixou o fechamento mais lento.", cenas: [
      { fala: "Aí a Lari abriu o extrato do banco de novo.", papel: "historia" },
      { fala: "E aí ela achou a taxa da maquininha.", papel: "virada" },
      { fala: "Então o caderno contava um valor que nunca chegava.", papel: "causa" },
      { fala: "Olha, ninguém tinha anotado a taxa.", papel: "historia" },
      { fala: "Bom, desde então eu anoto o que caiu.", papel: "o_que_fazer" },
    ] };
    const out = acabamento([], [r], "").roteiros![0];
    expect(out.cenas.map((c) => c.fala)).toEqual([
      "Aí a Lari abriu o extrato do banco de novo.",
      "E aí ela achou a taxa da maquininha.",
      "Então o caderno contava um valor que nunca chegava.",
      "Ninguém tinha anotado a taxa.",
      "Desde então eu anoto o que caiu.",
    ]);
    expect(out.gancho).toBe("Contratar mais gente deixou o fechamento mais lento.");
  });
});

describe("o prompt pede a história funda (princípio, nunca a frase do caso)", () => {
  const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
  const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });

  it("a seção 12 traz as regras da história funda e da fala, com a faixa e as cenas novas", async () => {
    const { SISTEMA_MOTOR } = await import("@/lib/llm/prompt-motor");
    const s12 = SISTEMA_MOTOR.slice(SISTEMA_MOTOR.indexOf("## 12. Roteiros de vídeo"), SISTEMA_MOTOR.indexOf("## Saída (JSON)"));
    expect(s12).toContain(REGRAS_HISTORIA_FUNDA);
    expect(s12).toContain(REGRAS_FALA_ROTEIRO);
    expect(s12).toMatch(new RegExp(`a história, ${MIN_CENAS_HISTORIA} a ${MAX_CENAS_HISTORIA}`));
    expect(s12).toMatch(/historia, dor, virada, causa ou o_que_fazer/);
    for (const s of [REGRAS_HISTORIA_FUNDA, REGRAS_FALA_ROTEIRO]) expect(s).not.toMatch(/Josué|Conciliaí|distribuidora|planilha|R\$ 312|maquininha/i);
    expect(REGRAS_HISTORIA_FUNDA).toMatch(/dor por dentro/);
    expect(REGRAS_HISTORIA_FUNDA).toMatch(/sem fato que o item não diz/);
    expect(REGRAS_FALA_ROTEIRO).toMatch(/pelo papel/);
    expect(REGRAS_FALA_ROTEIRO).toMatch(/"aí", "só que", "foi quando"/);
  });

  it("a faixa da história sobe: mais tempo para o caso, sem passar do que um Reels falado segura", () => {
    expect(DURACAO_HISTORIA).toEqual({ min: 65, max: 90 });
    // 65 a 90 s a 2,5 palavras por segundo: de 165 a 225 palavras, que cabem nas cenas da história (8 a 10 de 17 a 19).
    const maxPalavras = 12 + MAX_PALAVRAS_FALA + (MAX_CENAS_HISTORIA - 1) * MAX_PALAVRAS_FALA + MAX_PALAVRAS_CAUSA;
    expect(maxPalavras / 2.5).toBeGreaterThanOrEqual(DURACAO_HISTORIA.max);
    expect(MIN_CENAS_HISTORIA * 17 + 12 + 18).toBeGreaterThanOrEqual(DURACAO_HISTORIA.min * 2.5);
  });

  it("o pedido do vídeo de história pede as cenas novas, e a fala ligada deixa de ser proibida", () => {
    const ctx = montarContexto(cora, pref, { redes: ["instagram"] });
    const pauta = pautaDoLote(ctx, 2);
    const rs = pautaDosRoteiros(ctx, pauta, 1).map((r) => ({ ...r, arquetipo: "historia" as const }));
    const pedido = pedidoDoRoteiro(pauta, rs, 0);
    expect(pedido).toMatch(new RegExp(`${MIN_CENAS_HISTORIA} a ${MAX_CENAS_HISTORIA} cenas`));
    expect(pedido).toMatch(/pelo menos 3 cenas do caso antes da virada/);
    for (const p of [pedido, pedidoDoResto(pauta, "roteiros")]) {
      expect(p).not.toMatch(/conectivo \(Enfim, Então, Olha, Bom, Aí\)/);
      expect(p).toMatch(/muleta \(Enfim, Olha, Bom\)/);
    }
  });

  it("a estratégia do vídeo passa o fio, os termos, quem age pelo papel, a outra história e a dor por dentro", () => {
    const b = blocoDaEstrategia({
      objetivo: "x", leitor: "y", sente: "z", teste_do_leitor: "", assunto: "a", fatos: [], memoria_usada: [], viral: { tipo: "nenhum", id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 },
      formato: "carrossel", ganchos: [], gancho: "g", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "",
      fio: "a dona da loja achou a taxa", termos: [{ termo: "antecipação", explicacao: "quando a maquininha paga antes e cobra por isso" }],
      personagens: [{ quem: "Vânia", papel: "dona de uma escola de inglês" }], outra_historia: "a outra história",
      dor: { pensa: "será que fui eu?", perde: "dois dias" },
    }, "roteiro").join("\n");
    expect(b).toContain("Vânia (dona de uma escola de inglês)");
    expect(b).toMatch(/fica para outro vídeo.*a outra história/);
    expect(b).toMatch(/a dor por dentro, numa cena[^\n]*será que fui eu\?/);
    expect(b).toMatch(/antecipação \(quando a maquininha/);
    expect(b).toMatch(/o fio[^\n]*a dona da loja achou a taxa/);
    expect(b).not.toMatch(/lâmina/);
    expect(b).toContain(REGRAS_FALA_ROTEIRO);
  });
});

it("a régua de palavras da fala segue a mesma (a duração vem de mais cenas, nunca de fala longa)", () => {
  expect(MAX_PALAVRAS_FALA).toBe(20);
  expect(palavras(aprofundado().cenas[2].fala).length).toBeLessThanOrEqual(MAX_PALAVRAS_FALA);
});
