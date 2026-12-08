// Rodada 19, Onda 5 (Forja): as mudanças de texto que o Bruno aprovou depois das notas (T1, T2, T3 e T5), todas atrás de NOTAS_R19=1.
// Sem a chave o texto é o de antes, byte a byte (o gabarito guarda os hashes; aqui, a igualdade direta). Com a chave, cada mudança é um
// princípio geral: nenhuma frase de caso, de nicho ou de exemplo das notas entra no prompt.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { DESCRICAO_FONTE, descricaoDaFonte, LINHA_DA_PREVENCAO, linhaDaPrevencao, SISTEMA_ALTERNANCIA, sistemaDaAlternancia } from "@/lib/motor/alternancia";
import { SISTEMA_ESTRATEGISTA, sistemaBaseDoEstrategista } from "@/lib/motor/estrategista";
import { blocoDaEstrategia } from "@/lib/motor/paralelo";
import { REGRA_DO_GANCHO_DIRETO, REGRA_DO_PAPEL } from "@/lib/motor/regua";
import { blocoDaForma, FORMAS_APROVADAS, semExemplos } from "@/lib/motor/formas";
import { aplicarNotasAosPrincipios, estruturaDaForma, principiosDaV2, regraDoGanchoDireto, regraDoPapel, trocar } from "@/lib/motor/notas-r19-texto";
import { SISTEMA_TIQUES } from "@/lib/aprendizado/tiques";
import { PRINCIPIOS_DA_V2 } from "@/lib/motor/regua";
import { tirarAspasSemFonte } from "@/lib/motor/falas-sem-fonte";
import { euNaFrente, termoSemExplicacao } from "@/lib/qualidade/portao-claro";
import { ocorrenciasDaPeca } from "@/lib/qualidade/marcas-ia";

const chave = process.env.NOTAS_R19;
beforeEach(() => {
  delete process.env.NOTAS_R19;
});
afterEach(() => {
  if (chave === undefined) delete process.env.NOTAS_R19;
  else process.env.NOTAS_R19 = chave;
});

const vaga = (extra: Record<string, unknown> = {}) =>
  ({
    objetivo: "x", leitor: "y", sente: "z", teste_do_leitor: "", assunto: "a", fatos: [], memoria_usada: [],
    viral: { tipo: "nenhum", id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 },
    formato: "carrossel", ganchos: [], gancho: "g", por_que_gancho: "", fora: [], pensa_da_marca: "", venda: "",
    dor: { pensa: "Vou perder tudo e ninguém vai me avisar.", perde: "a entrada guardada" },
    termos: [{ termo: "balancete", explicacao: "o resumo do mês que mostra se as contas batem" }],
    ...extra,
  }) as Parameters<typeof blocoDaEstrategia>[0];

describe("sem NOTAS_R19=1, o texto é o de antes", () => {
  it("as funções devolvem os textos de hoje, byte a byte", () => {
    expect(sistemaBaseDoEstrategista(false)).toBe(SISTEMA_ESTRATEGISTA);
    expect(regraDoPapel(false)).toBe(REGRA_DO_PAPEL);
    expect(regraDoGanchoDireto(false)).toBe(REGRA_DO_GANCHO_DIRETO);
    for (const f of Object.keys(DESCRICAO_FONTE) as (keyof typeof DESCRICAO_FONTE)[]) expect(descricaoDaFonte(f, false)).toBe(DESCRICAO_FONTE[f]);
    for (const f of FORMAS_APROVADAS) expect(estruturaDaForma(f, false)).toBe(f.estrutura);
  });
  it("sem argumento, a função lê o ambiente: sem a chave é o texto de antes", () => {
    expect(sistemaBaseDoEstrategista()).toBe(SISTEMA_ESTRATEGISTA);
    expect(regraDoPapel()).toBe(REGRA_DO_PAPEL);
    const b = blocoDaEstrategia(vaga()).join("\n");
    expect(b).toContain('o que pensa: "Vou perder tudo e ninguém vai me avisar."');
    expect(b).toContain("dita como a pessoa diria");
    expect(b).toContain(`- ${REGRA_DO_PAPEL};`);
  });
});

describe("T1: a dor é contada por quem narra, sem aspas", () => {
  it("o estrategista pede a dor como sentimento narrado, e a fala só se vier escrita igual nas fontes", () => {
    const s = sistemaBaseDoEstrategista(true);
    expect(s).not.toContain('como ela diria ("pensa")');
    // Volta na voz (Onda 5B): a dor é só o que as fontes trazem; o sentimento de terceiro que elas não trazem fica vazio.
    expect(s).toMatch(/Em "dor": só o que as fontes trazem[^.]*contado por quem narra[^.]*sem aspas/);
    expect(s).toMatch(/deixe vazio se elas não dizem/);
    expect(s).toMatch(/o que o founder sentiu pode entrar se a memória traz/);
    expect(s).toMatch(/só vira fala entre aspas se estiver escrita igual nas fontes/);
  });
  it("o pedido ao escritor entrega a dor sem aspas e sem mandar dizer como a pessoa diria", () => {
    process.env.NOTAS_R19 = "1";
    const b = blocoDaEstrategia(vaga()).join("\n");
    expect(b).not.toContain('o que pensa: "');
    expect(b).not.toContain("dita como a pessoa diria");
    expect(b).toContain("contada por quem narra, sem aspas, só com o que as fontes trazem");
    expect(b).toContain("o que sentiu: Vou perder tudo e ninguém vai me avisar.");
    expect(b).toContain("o que perde: a entrada guardada");
  });
  it("a fala entre aspas só escrita igual nas fontes; o sentimento de outra pessoa só se a memória ou as fontes trazem", () => {
    const r = regraDoPapel(true);
    expect(r).not.toContain("a primeira pessoa fica só na fala entre aspas e na chamada");
    expect(r).toMatch(/escrita igual nas fontes/);
    expect(r).toMatch(/o que outra pessoa pensou ou sentiu só entra se a memória ou as fontes trazem/);
    expect(r).toMatch(/o founder pode dizer o que ele mesmo sentiu, se a memória traz/);
  });
});

describe("T2: a capa se entende sozinha e o corpo paga a promessa", () => {
  it("o gancho usa as palavras do leitor, só afirma o que as fontes contam e o post entrega o que ele promete", () => {
    const g = regraDoGanchoDireto(true);
    expect(g.startsWith(REGRA_DO_GANCHO_DIRETO)).toBe(true);
    expect(g).toMatch(/palavras que o leitor da marca usa/);
    expect(g).toMatch(/só afirma o que as fontes contam/);
    expect(g).toMatch(/o que ele promete, o post entrega/);
  });
  it("o estrategista recebe as mesmas exigências na lista do gancho bom", () => {
    const s = sistemaBaseDoEstrategista(true);
    expect(s).toMatch(/cena inteira/);
    expect(s).toMatch(/nenhum desfecho, tempo, número ou detalhe que elas não tragam/);
  });
});

describe("T3: termo técnico trocado pela palavra comum, ou explicado em frase própria na lâmina 2", () => {
  it("o estrategista lista as palavras do gancho e da lâmina 1, troca antes de definir e explica na lâmina 2", () => {
    const s = sistemaBaseDoEstrategista(true);
    expect(s).toMatch(/incluindo toda palavra do gancho e da lâmina 1/);
    expect(s).toMatch(/palavra comum/);
    expect(s).toMatch(/lâmina 2 \(nunca na capa\)/);
    expect(s).toMatch(/no cartão único[^.]*legenda/);
  });
  it("a regra do papel manda trocar o termo pela palavra comum e explicar em frase própria na lâmina 2", () => {
    const r = regraDoPapel(true);
    expect(r).toMatch(/trocado pela palavra comum/);
    expect(r).toMatch(/lâmina 2, nunca na capa/);
  });
  it("o pedido ao escritor repete a regra dos termos", () => {
    process.env.NOTAS_R19 = "1";
    const b = blocoDaEstrategia(vaga()).join("\n");
    expect(b).toMatch(/termos que alguém de fora pode não conhecer \(troque pela palavra comum[^)]*lâmina 2, nunca na capa[^)]*legenda\)/);
    expect(b).toContain("balancete (o resumo do mês que mostra se as contas batem)");
  });
});

const slide = (texto: string, titulo = "") => ({ titulo, texto });
const leg = (t: string) => ({ instagram: t, linkedin: t, x: t, facebook: t });
const post = (p: Partial<PostGerado> & { slides: ReturnType<typeof slide>[] }): PostGerado =>
  ({ id: "t1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: p.slides[0].texto, legendas: leg("Legenda."), hashtags: [], ...p }) as unknown as PostGerado;
const BALANCETE = { termo: "balancete", explicacao: "o resumo do mês que mostra se as contas batem" };

describe("T3: o portão do termo enxerga a capa e o cartão único", () => {
  const capaExplicada = post({
    termos: [BALANCETE],
    slides: [slide("Dois dias atrás o balancete não fechava, ou seja, o resumo do mês que mostra se as contas batem"), slide("A analista conferiu cada venda."), slide("Era a taxa de cartão.")],
  });
  const lamina2Explica = post({
    termos: [BALANCETE],
    slides: [slide("Dois dias atrás o balancete não fechava"), slide("Balancete é o resumo do mês que mostra se as contas batem."), slide("Era a taxa de cartão.")],
  });
  it("sem a chave, a explicação na própria capa vale (como sempre valeu)", () => {
    expect(termoSemExplicacao(capaExplicada)).toEqual([]);
  });
  it("com a chave, termo da capa explicado na própria capa é acusado; explicado na lâmina 2, não", () => {
    process.env.NOTAS_R19 = "1";
    const r = termoSemExplicacao(capaExplicada);
    expect(r).toHaveLength(1);
    expect(r[0].codigo).toBe("termo-sem-explicacao");
    expect(r[0].laminas).toEqual([0]);
    expect(r[0].corrigir).toMatch(/lâmina 2/);
    expect(termoSemExplicacao(lamina2Explica)).toEqual([]);
  });
  it("com a chave, o termo da capa sem nenhuma explicação continua acusado", () => {
    process.env.NOTAS_R19 = "1";
    const semExplicar = post({ termos: [BALANCETE], slides: [slide("Dois dias atrás o balancete não fechava"), slide("A analista conferiu cada venda."), slide("Era a taxa de cartão.")] });
    expect(termoSemExplicacao(semExplicar)).toHaveLength(1);
  });
  const cartaoComDefinicao = post({
    formato: "imagem-unica",
    termos: [BALANCETE],
    slides: [slide("O balancete, ou seja, o resumo do mês que mostra se as contas batem, não fechava")],
  });
  const cartaoLimpo = (legenda: string) =>
    post({ formato: "imagem-unica", termos: [BALANCETE], slides: [slide("O fechamento do mês não batia por R$ 312")], legendas: leg(legenda) });
  it("com a chave, o termo do ramo no cartão único é acusado: o cartão é a capa, e a palavra comum entra no lugar", () => {
    process.env.NOTAS_R19 = "1";
    const r = termoSemExplicacao(cartaoComDefinicao);
    expect(r).toHaveLength(1);
    expect(r[0].laminas).toEqual([0]);
    expect(r[0].corrigir).toMatch(/cartão único, que é a capa/);
    expect(r[0].corrigir).toMatch(/palavra comum/);
  });
  it("com a chave, o termo no cartão único é acusado mesmo com a explicação na legenda (a explicação não salva o termo na capa)", () => {
    process.env.NOTAS_R19 = "1";
    const cartaoComTermo = post({
      formato: "imagem-unica",
      termos: [BALANCETE],
      slides: [slide("O balancete não fechava e eu passei dois dias procurando")],
      legendas: leg("O balancete é o resumo do mês que mostra se as contas batem. Em 2022 ele não fechava."),
    });
    const r = termoSemExplicacao(cartaoComTermo);
    expect(r).toHaveLength(1);
    expect(r[0].corrigir).toMatch(/nem explicado na legenda/);
    // Sem a chave, o cartão único segue como era.
    delete process.env.NOTAS_R19;
    expect(termoSemExplicacao(cartaoComTermo)).toHaveLength(1);
  });
  it("o termo que fica só na legenda (não está no cartão) continua explicado lá, sem acusação", () => {
    process.env.NOTAS_R19 = "1";
    const cartao = post({ formato: "imagem-unica", termos: [BALANCETE], slides: [slide("O fechamento do mês não batia por R$ 312")], legendas: leg("Em 2022 o balancete, o resumo do mês que mostra se as contas batem, não fechava.") });
    expect(termoSemExplicacao(cartao)).toEqual([]);
  });
  it("com a chave, o cartão único com palavra comum e o termo explicado na legenda passa", () => {
    process.env.NOTAS_R19 = "1";
    expect(termoSemExplicacao(cartaoLimpo("O balancete é o resumo do mês que mostra se as contas batem. Faltavam R$ 312."))).toEqual([]);
  });
  it("sem a chave, o cartão único segue como era (a definição no cartão vale)", () => {
    expect(termoSemExplicacao(cartaoComDefinicao)).toEqual([]);
  });
});

describe("T5: quem é quem, a forma em série e o ritmo", () => {
  it("o post do founder é contado por ele, em primeira pessoa; os outros entram uma vez e ficam com o mesmo nome", () => {
    const r = regraDoPapel(true);
    expect(r).not.toContain("na terceira pessoa, inclusive quem conta");
    expect(r).not.toContain('nenhuma frase das lâminas nem da legenda abre com "eu"');
    expect(r).toMatch(/o post do founder é contado por ele, em primeira pessoa, com a voz dele/);
    expect(r).toMatch(/o founder não entra na lista de personagens: ele é o "eu"/);
    expect(r).toMatch(/entram uma vez, pelo nome ou pelo papel como a fonte traz/);
    expect(r).toMatch(/a mesma pessoa fica com o mesmo nome do começo ao fim, nunca dois nomes para a mesma pessoa/);
    expect(r).toMatch(/o post da marca é contado pela marca/);
  });
  it("o estrategista lista só quem age além do founder, cada um com um nome só", () => {
    const s = sistemaBaseDoEstrategista(true);
    expect(s).not.toContain(", incluindo quem conta.");
    expect(s).toMatch(/sem quem conta \(o founder é o "eu" e não entra na lista\), cada pessoa com um nome só do começo ao fim/);
  });
  it("o pedido ao escritor repete: quem age além de quem conta, uma vez, com o mesmo nome", () => {
    process.env.NOTAS_R19 = "1";
    const b = blocoDaEstrategia(vaga({ personagens: [{ quem: "Vânia", papel: "dona de uma escola" }] })).join("\n");
    expect(b).toMatch(/quem age na história além de quem conta \(o founder é o "eu"\)/);
    expect(b).toContain("Vânia (dona de uma escola)");
    expect(b).toMatch(/mesmo nome até o fim/);
    delete process.env.NOTAS_R19;
    expect(blocoDaEstrategia(vaga({ personagens: [{ quem: "Vânia", papel: "dona de uma escola" }] })).join("\n")).toContain("quem age na história, sempre pelo papel");
  });
  it("a prevenção do pedido não manda mais 'dizer o que se sente em termos gerais': sentimento de terceiro só das fontes", () => {
    expect(linhaDaPrevencao(false)).toBe(LINHA_DA_PREVENCAO);
    expect(LINHA_DA_PREVENCAO).toMatch(/em termos gerais/);
    const l = linhaDaPrevencao(true);
    expect(l).not.toMatch(/em termos gerais/);
    expect(l).toMatch(/só entra se as fontes trazem, nunca por dedução/);
    expect(l.startsWith(LINHA_DA_PREVENCAO.slice(0, 80))).toBe(true);
  });
  it("a fonte vivência é contada pelo founder em primeira pessoa, sem trocar de voz nem de nome no meio", () => {
    const d = descricaoDaFonte("vivencia", true);
    expect(d.startsWith(DESCRICAO_FONTE.vivencia)).toBe(true);
    expect(d).toMatch(/em primeira pessoa/);
    expect(d).toMatch(/sem trocar de voz nem de nome no meio/);
    for (const f of ["post_que_rendeu", "noticia", "crenca_contraria", "viral_radar"] as const) expect(descricaoDaFonte(f, true)).toBe(DESCRICAO_FONTE[f]);
  });
  it("a emoção em série deixa de repetir a mesma abertura curta; as outras formas ficam iguais", () => {
    const emocao = FORMAS_APROVADAS.find((f) => f.id === "emocao_em_serie")!;
    expect(emocao.estrutura).toMatch(/repetem a mesma abertura/);
    const nova = estruturaDaForma(emocao, true);
    expect(nova).not.toMatch(/repetem a mesma abertura/);
    expect(nova).toMatch(/frase completa e ligada à anterior/);
    for (const f of FORMAS_APROVADAS.filter((x) => x.id !== "emocao_em_serie")) expect(estruturaDaForma(f, true)).toBe(f.estrutura);
  });
  it("o bloco da forma no pedido muda só com a chave, e a dica para a arte também", () => {
    const emocao = FORMAS_APROVADAS.find((f) => f.id === "emocao_em_serie")!;
    const antes = blocoDaForma(emocao).join("\n");
    expect(antes).toContain(semExemplos(emocao.estrutura));
    expect(antes).toContain("a mesma abertura em cada lâmina");
    process.env.NOTAS_R19 = "1";
    const depois = blocoDaForma(emocao).join("\n");
    expect(depois).not.toMatch(/repetem a mesma abertura/);
    expect(depois).not.toContain("a mesma abertura em cada lâmina");
    expect(depois).toContain("em frase completa e ligada à anterior");
  });
  const maquina = (lam: string[]) => ({ gancho: "Capa", laminas: [{ texto: "Capa" }, ...lam.map((texto) => ({ texto }))], legenda: "Uma legenda corrida, com vírgula, e que respira como gente fala em voz alta" });
  const LAMINAS_DE_PONTO = ["Ela abriu a loja cedo.", "Os clientes chegaram na hora.", "O caixa da manhã dobrou.", "Ela contou os números.", "Ficou feliz com o resultado.", "Agora abre sempre cedo."];
  it("o ritmo de IA nas lâminas é marca sem a chave e deixa de ser com a chave; na legenda continua", () => {
    const peca = maquina(LAMINAS_DE_PONTO);
    expect(ocorrenciasDaPeca(peca).map((m) => m.marca)).toContain("ritmo-de-ia");
    process.env.NOTAS_R19 = "1";
    expect(ocorrenciasDaPeca(peca).map((m) => m.marca)).not.toContain("ritmo-de-ia");
    const legendaDeMaquina = { ...peca, legenda: LAMINAS_DE_PONTO.join(" ") };
    expect(ocorrenciasDaPeca(legendaDeMaquina).map((m) => m.marca)).toContain("ritmo-de-ia");
  });
});

describe("T1: o código tira as aspas da fala sem fonte", () => {
  const fontes = ["A dona da creche conta: Às 6h40 eu chego e lavo o pátio. Ela disse: \"Eu fico olhando antes de decidir quem vai para o grupo\"."];
  const p = (slides: string[], legenda = "Legenda."): PostGerado => post({ slides: slides.map((t) => slide(t)), legendas: leg(legenda) });
  it("tira as aspas da fala que as fontes não trazem e mantém as palavras", () => {
    const { post: novo, tiradas } = tirarAspasSemFonte(p(["Capa", "Em casa ele pensa: \"Não vou cobrar de novo, vai parecer desespero.\"", "Meio", "Fim"]), fontes);
    expect(novo.slides[1].texto).toBe("Em casa ele pensa: Não vou cobrar de novo, vai parecer desespero.");
    expect(tiradas).toEqual(["Não vou cobrar de novo, vai parecer desespero."]);
  });
  it("a fala que as fontes trazem escrita igual passa (a fala real)", () => {
    const original = p(["Capa", "Ela disse: \"Eu fico olhando antes de decidir quem vai para o grupo\".", "Meio", "Fim"]);
    const { post: novo, tiradas } = tirarAspasSemFonte(original, fontes);
    expect(tiradas).toEqual([]);
    expect(novo).toEqual(original);
  });
  it("termo entre aspas (menos de 4 palavras) e a chamada da última lâmina ficam como estão", () => {
    const original = p(["Capa", "O chamado \"sinal de pausa\" combina antes.", "Meio", "Peça assim: \"me manda a matrícula atualizada do cartório\"."]);
    const { post: novo, tiradas } = tirarAspasSemFonte(original, fontes);
    expect(tiradas).toEqual([]);
    expect(novo).toEqual(original);
  });
  it("cobre o gancho, e na legenda poupa o último parágrafo (a chamada)", () => {
    const original = post({
      slides: [slide("Ele pensa \"não vou cobrar de novo agora\""), slide("Meio"), slide("Fim")],
      gancho: "Ele pensa \"não vou cobrar de novo agora\"",
      legendas: leg("Ele repetia \"não vou cobrar de novo agora\" todo mês.\n\nPeça assim: \"me manda a matrícula atualizada hoje\"."),
    });
    const { post: novo } = tirarAspasSemFonte(original, fontes);
    expect(novo.gancho).toBe("Ele pensa não vou cobrar de novo agora");
    expect(novo.slides[0].texto).toBe("Ele pensa não vou cobrar de novo agora");
    expect(novo.legendas.instagram).toBe("Ele repetia não vou cobrar de novo agora todo mês.\n\nPeça assim: \"me manda a matrícula atualizada hoje\".");
  });
  it("sem fontes não há o que conferir: o post fica igual", () => {
    const original = p(["Capa", "Ele pensa: \"Não vou cobrar de novo, vai parecer desespero.\"", "Meio", "Fim"]);
    expect(tirarAspasSemFonte(original, []).post).toEqual(original);
  });
});

describe("os prompts de reescrita e a alternância seguem a chave", () => {
  it("o sistema da alternância só muda na descrição da vivência", () => {
    expect(sistemaDaAlternancia(false)).toBe(SISTEMA_ALTERNANCIA);
    const novo = sistemaDaAlternancia(true);
    expect(novo).toContain("sem trocar de voz nem de nome no meio");
    expect(novo.replace(descricaoDaFonte("vivencia", true), DESCRICAO_FONTE.vivencia)).toBe(SISTEMA_ALTERNANCIA);
  });
  it("os princípios da v2 e o sistema dos tiques levam o papel e o gancho novos, e só eles", () => {
    expect(principiosDaV2(false)).toBe(PRINCIPIOS_DA_V2);
    const novos = principiosDaV2(true);
    expect(novos).toHaveLength(PRINCIPIOS_DA_V2.length);
    expect(novos).toContain(regraDoPapel(true));
    expect(novos).toContain(regraDoGanchoDireto(true));
    const t = aplicarNotasAosPrincipios(SISTEMA_TIQUES);
    expect(t).toContain(regraDoPapel(true).slice(1));
    expect(t).not.toContain("a primeira pessoa fica só na fala entre aspas e na chamada");
    expect(t).toContain("o post do founder é contado por ele, em primeira pessoa");
  });
  it("trocar falha alto quando o texto-base mudou (a variante nunca fica muda)", () => {
    expect(() => trocar("um texto qualquer", "outro trecho", "x")).toThrow(/não está mais no texto-base/);
    expect(trocar("a b a", "a", "c")).toBe("c b c");
  });
});

describe("Onda 5B: o portão do 'eu' deixa de punir a voz do founder", () => {
  const eu = (trilho: string) =>
    ({ id: "e1", trilho, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Uma senhora chorou", hashtags: [], legendas: leg("Legenda."),
      slides: [{ titulo: "Uma senhora chorou", texto: "" }, { titulo: "", texto: "Eu fiquei olhando antes de decidir o que fazer." }, { titulo: "", texto: "Ela saiu sem terminar a consulta." }, { titulo: "Me chama", texto: "Me chama no direct." }] }) as unknown as PostGerado;
  it("sem a chave, a lâmina que abre com 'eu' é achado (a narração pelo papel de antes)", () => {
    expect(euNaFrente(eu("founder")).map((r) => r.codigo)).toEqual(["eu-na-frente"]);
  });
  it("com a chave, o post do founder pode abrir com 'eu'; o da marca continua sem", () => {
    process.env.NOTAS_R19 = "1";
    expect(euNaFrente(eu("founder"))).toEqual([]);
    expect(euNaFrente(eu("empresa")).map((r) => r.codigo)).toEqual(["eu-na-frente"]);
  });
});
