// Rodada 15B: avaliador de 100 pontos, a parte objetiva (código puro, sem rede) e a ordem da reescrita.
// Rodada 15C (Fase 2): pesos pela régua do Bruno (compartilhável, utilidade e chamada no lugar de "gatilho"); pontuação,
// variação e cara de IA viram portão.
import { describe, expect, it } from "vitest";
import {
  checarChamada,
  checarGancho,
  checarUtilidade,
  checarHistoria,
  checarImagem,
  checarPontuacao,
  checarVariacao,
  checarVoz,
  batidasDe,
  formatoDoGancho,
  numerosSemOrigem,
  palavrasDe,
  temConcretoNoInicio,
  palavraRepetida,
} from "@/lib/qualidade/avaliador/objetivo";
import { avaliarObjetivo, combinar, ordemDaReescrita } from "@/lib/qualidade/avaliador";
import { PESOS, type EntradaAvaliacao } from "@/lib/qualidade/avaliador/tipos";
import { pontuarPost } from "@/lib/motor/pontuacao";
import type { PostGerado, SlidePost } from "@/lib/types";

const entrada = (x: Partial<EntradaAvaliacao> = {}): EntradaAvaliacao => ({
  fontes: [],
  arquetipos_recentes: [],
  nicho: "ecommerce-dtc",
  regionalismo: null,
  objetivo: null,
  so_codigo: true,
  ...x,
});

const post = (slides: SlidePost[], legenda = "", x: Partial<PostGerado> = {}): PostGerado => ({
  id: "t",
  rede_principal: "instagram",
  formato: "carrossel",
  template: "capa-gancho",
  gancho: slides[0]?.titulo ?? "",
  slides,
  legendas: { instagram: legenda } as PostGerado["legendas"],
  hashtags: [],
  padrao_inspirador: "",
  por_que: "",
  ...x,
});

const criterios = (ds: { criterio: string }[]) => ds.map((d) => d.criterio);

describe("gancho", () => {
  it("conta palavras sem pontuação e com quebra de linha", () => {
    expect(palavrasDe("Sua planilha funcionava\nAté você ter vinte clientes")).toHaveLength(8);
    expect(palavrasDe("Achou um apê barato? Calma, antes do pix.")).toHaveLength(8);
  });

  it("acima de 12 palavras desconta, e o motivo diz quantas", () => {
    const d = checarGancho("A Solange tinha certeza de que perdia dinheiro na maquininha, mas não sabia por onde ela perdia.");
    const longo = d.find((x) => /palavras/.test(x.motivo));
    expect(longo?.motivo).toMatch(/17 palavras/);
    expect(longo?.criterio).toBe("gancho");
  });

  it("até 12 palavras não desconta tamanho", () => {
    expect(checarGancho("Ele mordeu no terceiro dia\nHoje é o mascote da creche").some((x) => /palavras/.test(x.motivo))).toBe(false);
  });

  it("print e fio: o 1º tweet vai até 20 palavras (decisão do Bruno, 05/10)", () => {
    const tweet = "Sua planilha funcionava muito bem no começo do ano, até você ter vinte clientes pagando em dias diferentes";
    expect(palavrasDe(tweet)).toHaveLength(18);
    expect(checarGancho(tweet, "", "print").some((x) => /palavras/.test(x.motivo))).toBe(false);
    expect(checarGancho(tweet, "", "capa").some((x) => /palavras/.test(x.motivo))).toBe(true);
    const longo = `${tweet} e o caixa nunca batia`;
    expect(checarGancho(longo, "", "print").find((x) => /palavras/.test(x.motivo))?.motivo).toMatch(/primeiro tweet tem 23 palavras; o teto é 20/);
    expect(formatoDoGancho({ formato: "print-tweet", template: "print-x" })).toBe("print");
    expect(formatoDoGancho({ formato: "carrossel", template: "print-x", fio: true })).toBe("print");
    expect(formatoDoGancho({ formato: "carrossel", template: "capa-gancho" })).toBe("capa");
  });

  it("capa: até 2 batidas (linhas, ou frases numa linha só)", () => {
    expect(batidasDe("Ele mordeu no terceiro dia\nHoje é o mascote")).toBe(2);
    expect(batidasDe("Ele mordeu. Ficou. Hoje é o mascote.")).toBe(3);
    expect(checarGancho("Ele mordeu\nNinguém quis\nHoje é o mascote").some((x) => /3 batidas/.test(x.motivo))).toBe(true);
    expect(checarGancho("Ele mordeu\nNinguém quis\nHoje é o mascote", "", "print").some((x) => /batidas/.test(x.motivo))).toBe(false);
  });

  it("acha algo concreto nas 7 primeiras: número, nome próprio, objeto, lugar", () => {
    expect(temConcretoNoInicio("Em 2018 eu vi uma mulher chorar")).toBe(true);
    expect(temConcretoNoInicio("O que mudou na escola da Vânia")).toBe(true);
    expect(temConcretoNoInicio("Sua planilha funcionava")).toBe(true);
    expect(temConcretoNoInicio("Toda segunda de manhã, três pacotes")).toBe(true);
    expect(temConcretoNoInicio("14% dos alunos não pagavam")).toBe(true);
    expect(temConcretoNoInicio("Ele mordeu no terceiro dia")).toBe(true);
  });

  it("gancho abstrato nas 7 primeiras desconta", () => {
    expect(temConcretoNoInicio("Você tá esperando ficar pior para ter permissão de cuidar de você?")).toBe(false);
    expect(checarGancho("Você tá esperando ficar pior para ter permissão?").some((x) => /concreto/.test(x.motivo))).toBe(true);
  });

  it("nome no começo da frase conta quando o post o usa no meio de outra frase", () => {
    expect(temConcretoNoInicio("Solange tinha certeza de tudo", "Ontem a Solange abriu a loja")).toBe(true);
  });

  it("palavra de conteúdo repetida no gancho desconta; artigo e preposição não", () => {
    expect(palavraRepetida("A Solange perdia dinheiro, mas não sabia por onde ela perdia")).toBe("perdia");
    expect(palavraRepetida("O cão e o gato de um vizinho e de outro")).toBeNull();
    expect(checarGancho("Cobrar dá vergonha\nE cobrar de novo dá mais").some((x) => /repete/.test(x.motivo))).toBe(true);
  });
});

describe("pontuação (frase por linha)", () => {
  it("título de uma frase com ponto desconta", () => {
    const d = checarPontuacao(post([{ titulo: "Ele mordeu no terceiro dia.", texto: "" }]));
    expect(d).toHaveLength(1);
    expect(d[0].regra).toBe("pontuacao");
  });

  it("gancho em duas batidas com quebra de linha e sem ponto passa", () => {
    expect(checarPontuacao(post([{ titulo: "Ele mordeu no terceiro dia\nHoje é o mascote da creche", texto: "" }]))).toEqual([]);
  });

  it("duas batidas separadas por ponto na mesma linha descontam", () => {
    expect(checarPontuacao(post([{ titulo: "Ele mordeu no terceiro dia. Hoje é o mascote da creche.", texto: "" }]))).not.toEqual([]);
  });

  it("lâmina com várias frases: uma por linha, só a última com ponto", () => {
    expect(checarPontuacao(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Ele latia no portão\nNinguém chegava perto\nHoje ele recebe as visitas." }]))).toEqual([]);
    // Duas frases na mesma linha.
    expect(checarPontuacao(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Ele latia no portão. Ninguém chegava perto." }]))).toHaveLength(1);
    // Ponto no fim de uma linha que não é a última.
    expect(checarPontuacao(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Ele latia no portão.\nNinguém chegava perto." }]))).toHaveLength(1);
  });

  it("pergunta, reticências, decimal e abreviação não contam como erro", () => {
    expect(checarPontuacao(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "Pagou R$ 1.250,50 no dia 3 de jan. de 2024?\nEle ficou quieto..." }]))).toEqual([]);
  });

  it("a saída do pontuador nunca perde ponto: lista numerada, abreviação, sigla, fala entre aspas e endereço (revisão, item 9)", () => {
    const textos = [
      "1. Confira o RG. 2. Pague o sinal.",
      "- Confira o prazo\n- Pague o boleto",
      "A Dra. Ana atendeu. Ela riu.",
      "Virei Ltda. Agora pago menos imposto.",
      "Ela disse \"chega! vou embora\" e saiu. Ninguém viu.",
      "Siga @vozel.ai",
      "Comprei uma TV de 32\" na promoção. Valeu a pena.",
    ];
    for (const t of textos) {
      const p = pontuarPost(post([{ titulo: "Capa. Com ponto.", texto: "" }, { titulo: "Meio", texto: t }]));
      expect(checarPontuacao(p), t).toEqual([]);
    }
  });

  it("é portão, não ponto: uma regra só, com as lâminas (Fase 2)", () => {
    const muitas = Array.from({ length: 9 }, () => ({ titulo: "Uma frase só.", texto: "" }));
    const d = checarPontuacao(post(muitas));
    expect(d).toHaveLength(1);
    expect(d[0].motivo).toMatch(/lâminas 1, 2/);
    expect("pontuacao" in PESOS).toBe(false);
  });
});

describe("voz", () => {
  it("travessão desconta", () => {
    expect(criterios(checarVoz(post([{ titulo: "Capa", texto: "Ele veio — e ficou." }]), entrada()))).toContain("voz");
  });

  it("hífen de lista não é travessão; hífen solto entre palavras é", () => {
    expect(checarVoz(post([{ titulo: "Capa", texto: "Confira:\n- o RG\n- a matrícula" }]), entrada())).toEqual([]);
    expect(checarVoz(post([{ titulo: "Capa", texto: "Isso - aquilo" }]), entrada()).some((x) => /travessão/.test(x.motivo))).toBe(true);
  });

  it("exclamação fora de aspas desconta; dentro de fala literal, não", () => {
    expect(checarVoz(post([{ titulo: "Capa", texto: "Que dia incrível!" }]), entrada())).toHaveLength(1);
    expect(checarVoz(post([{ titulo: "Capa", texto: "Ela gritou \"sai daqui!\" e saiu." }]), entrada())).toEqual([]);
  });

  it("jargão de consultor desconta", () => {
    const d = checarVoz(post([{ titulo: "Capa", texto: "A ferramenta vai alavancar a sua jornada de vendas." }]), entrada());
    expect(d.some((x) => /alavancar/.test(x.motivo))).toBe(true);
  });

  it("regionalismo sem configuração desconta; configurado, não", () => {
    const p = post([{ titulo: "Toda segunda, três pacotes decidem o teu mate", texto: "" }], "Bah, que erva.");
    expect(checarVoz(p, entrada()).some((x) => /regional/i.test(x.motivo))).toBe(true);
    expect(checarVoz(p, entrada({ regionalismo: "gaúcho" }))).toEqual([]);
  });

  it("regionalismo configurado desconta quando a chamada fala com gente de fora da região", () => {
    const p = post([{ titulo: "Três pacotes decidem o teu mate", texto: "" }, { titulo: "Fim", texto: "Manda para quem procura erva boa fora do Sul." }]);
    expect(checarVoz(p, entrada({ regionalismo: "gaúcho" })).some((x) => /fora da região/.test(x.motivo))).toBe(true);
  });

  it("'fora do horário' não é gente de fora, e só a chamada conta (revisão, item 9)", () => {
    const meio = post([{ titulo: "Três pacotes decidem o teu mate", texto: "Atendo fora do horário." }, { titulo: "Fim", texto: "Salva este post." }]);
    expect(checarVoz(meio, entrada({ regionalismo: "gaúcho" }))).toEqual([]);
    const noMeio = post([{ titulo: "O teu mate", texto: "Muita gente fora do Sul toma." }, { titulo: "Fim", texto: "Salva este post." }]);
    expect(checarVoz(noMeio, entrada({ regionalismo: "gaúcho" }))).toEqual([]);
  });

  it("palavra comum não é fala regional: pia, visse, tu", () => {
    expect(checarVoz(post([{ titulo: "A pia da cozinha", texto: "Se você visse, tu ia rir." }]), entrada())).toEqual([]);
  });

  it("saúde: promessa de resultado desconta", () => {
    const p = post([{ titulo: "Capa", texto: "Resultado garantido em 30 dias." }]);
    expect(checarVoz(p, entrada({ nicho: "fitness" })).some((x) => /promessa/.test(x.motivo))).toBe(true);
    expect(checarVoz(p, entrada({ nicho: "pets" })).some((x) => /promessa/.test(x.motivo))).toBe(false);
  });
});

describe("história", () => {
  // Rodada 16, texto claro (Forja): o teto do motor passou a 15 (MAX_PALAVRAS_CORPO_LAMINA, a mesma constante).
  it("corpo de prosa acima de 15 palavras (o teto do motor) desconta e diz qual; lista vai até 25 (Fase 2, frases-a-fundo seção 7)", () => {
    const longo = "palavra ".repeat(31).trim();
    const d = checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: longo }]));
    expect(d[0].motivo).toMatch(/lâmina 2/);
    expect(d[0].criterio).toBe("historia");
    const quinze = "palavra ".repeat(15).trim();
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: quinze }]))).toEqual([]);
    const dezesseis = "palavra ".repeat(16).trim();
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: dezesseis }]))[0].pontos).toBeLessThan(d[0].pontos);
    const vinte = "palavra ".repeat(20).trim();
    expect(checarHistoria(post([{ titulo: "Capa", texto: "" }, { titulo: "1. Abra o app", texto: vinte }]))).toEqual([]);
  });

  it("número forte só na legenda desconta", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "A conta baixou." }], "A conta caiu 40% em três meses.");
    expect(checarHistoria(p).some((x) => /legenda/.test(x.motivo))).toBe(true);
    const ok = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "A conta caiu 40%." }], "A conta caiu 40% em três meses.");
    expect(checarHistoria(ok)).toEqual([]);
  });

  it("lista que repete o texto da lâmina anterior desconta", () => {
    const p = post([
      { titulo: "Capa", texto: "" },
      { titulo: "O que conferir", texto: "Confira a matrícula, a certidão e a dívida do condomínio." },
      { titulo: "Lista", texto: "", visual: { tipo: "checklist", itens: ["Matrícula", "Certidão", "Dívida do condomínio"] } },
    ]);
    expect(checarHistoria(p).some((x) => /repete/.test(x.motivo))).toBe(true);
  });
});

describe("chamada e utilidade", () => {
  it("chamada genérica desconta a chamada", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Fim", texto: "Comente aqui o que achou." }]);
    const d = checarChamada(p);
    expect(d.some((x) => /genérica/.test(x.motivo))).toBe(true);
    expect(criterios(d)).toEqual(["chamada"]);
  });

  it("post sem chamada nenhuma no fim desconta", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Fim", texto: "Naquela noite eu abri o meu espaço." }], "Foi assim que tudo começou.");
    expect(checarChamada(p).some((x) => /sem chamada/.test(x.motivo))).toBe(true);
  });

  it("chamada de mandar para alguém passa", () => {
    const p = post([{ titulo: "Capa", texto: "" }, { titulo: "Fim", texto: "Manda este post para quem já ouviu que o cachorro é bravo." }]);
    expect(checarChamada(p)).toEqual([]);
  });

  it("pedir para salvar sem ter o que salvar desconta a utilidade", () => {
    const vazio = post([{ titulo: "Capa", texto: "" }, { titulo: "Fim", texto: "Salva este post." }]);
    expect(criterios(checarUtilidade(vazio))).toEqual(["utilidade"]);
    const comLista = post([
      { titulo: "Capa", texto: "" },
      { titulo: "Confira", texto: "", visual: { tipo: "checklist", itens: ["Matrícula", "Certidão"] } },
      { titulo: "Fim", texto: "Salva este post." },
    ]);
    expect(checarUtilidade(comLista)).toEqual([]);
    const passos = post([{ titulo: "Capa", texto: "" }, { titulo: "Passo 1", texto: "Abra o pacote" }, { titulo: "Fim", texto: "Guarde para usar." }]);
    expect(checarUtilidade(passos)).toEqual([]);
  });
});

describe("imagem e variação", () => {
  it("foto e ilustração no mesmo carrossel descontam", () => {
    const p = post([
      { titulo: "Capa", texto: "", cena: "Foto realista de um labrador no pátio da creche" },
      { titulo: "Meio", texto: "", cena: "Ilustração cartoon de dois cachorros" },
    ]);
    expect(criterios(checarImagem(p))).toEqual(["imagem"]);
    const so = post([{ titulo: "Capa", texto: "", cena: "Foto de um labrador" }, { titulo: "Meio", texto: "" }]);
    expect(checarImagem(so)).toEqual([]);
  });

  it("capa sem imagem desconta (decisão do Bruno: imagem sempre na capa)", () => {
    const tipografia = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "" }], "", { estilo_visual: "tipografia" });
    expect(checarImagem(tipografia).some((x) => /capa/.test(x.motivo))).toBe(true);
    const comFoto = post([{ titulo: "Capa", texto: "" }, { titulo: "Meio", texto: "" }], "", { estilo_visual: "foto_ia_realista" });
    expect(checarImagem(comFoto)).toEqual([]);
  });

  it("cena só em poucas lâminas desconta: a maioria precisa de imagem", () => {
    const pouca = post([
      { titulo: "Capa", texto: "", cena: "Foto de um labrador" },
      { titulo: "2", texto: "" },
      { titulo: "3", texto: "" },
      { titulo: "4", texto: "" },
    ]);
    expect(checarImagem(pouca).some((x) => /metade/.test(x.motivo))).toBe(true);
  });

  it("arquétipo igual ao último da marca é portão de variação", () => {
    const p = post([{ titulo: "Capa", texto: "" }], "", { arquetipo: "historia" });
    expect(checarVariacao(p, entrada({ arquetipos_recentes: ["historia", "numero"] }))[0].regra).toBe("variacao");
    expect(checarVariacao(p, entrada({ arquetipos_recentes: ["numero", "historia"] }))).toEqual([]);
  });
});

describe("número sem origem zera", () => {
  const fontes = ["A escola tinha 14% de inadimplência e caiu para 8% em quatro meses. Atendemos desde 2019."];

  it("número que está nas fontes não zera; ano e número de estrutura também não", () => {
    const p = post([{ titulo: "14% não pagavam", texto: "Em 2021 caiu para 8%\nSão 3 passos." }]);
    expect(numerosSemOrigem(p, entrada({ fontes }))).toEqual([]);
  });

  it("número inventado zera o post, independente da nota", () => {
    const p = post([{ titulo: "14% não pagavam", texto: "Hoje são 312 alunos." }], "Mais 40% de receita.");
    expect(numerosSemOrigem(p, entrada({ fontes }))).toEqual(["312", "40%"]);
    const r = avaliarObjetivo(p, entrada({ fontes }));
    expect(r.zerado).toBe(true);
    expect(r.nota).toBe(0);
    expect(r.motivo_zero).toMatch(/312/);
  });

  it("origem gravada só vale se o trecho estiver nas fontes", () => {
    const p = post([{ titulo: "Capa", texto: "Hoje são 312 alunos." }], "", {
      origem_numeros: [{ numero: "312", fonte: "site", trecho: "temos 312 alunos" }],
    });
    expect(numerosSemOrigem(p, entrada({ fontes }))).toEqual(["312"]);
    expect(numerosSemOrigem(p, entrada({ fontes: [...fontes, "Hoje temos 312 alunos matriculados."] }))).toEqual([]);
  });

  it("quantidade por extenso sem fonte também zera", () => {
    const p = post([{ titulo: "Capa", texto: "As vendas dobraram." }]);
    expect(numerosSemOrigem(p, entrada({ fontes }))).toEqual(["dobraram"]);
  });
});

describe("nota e reescrita", () => {
  it("post limpo só por código fica com 100", () => {
    const p = post(
      [
        { titulo: "Ele mordeu no terceiro dia\nHoje é o mascote da creche", texto: "" },
        { titulo: "O Thor só se estressava no calor", texto: "Fora disso ficava tranquilo." },
        { titulo: "Manda para quem ouviu que o cachorro é bravo", texto: "" },
      ],
      "",
      { arquetipo: "historia" },
    );
    const r = avaliarObjetivo(p, entrada({ fontes: ["O Thor ficou na creche."] }));
    expect(r.descontos).toEqual([]);
    expect(r.portao).toEqual([]);
    expect(r.nota).toBe(100);
    expect(r.reescrever).toEqual([]);
    expect(r.dolares).toBe(0);
  });

  it("pontuação e variação aparecem no portão, não na nota", () => {
    const p = post([{ titulo: "Ele mordeu no terceiro dia.", texto: "" }, { titulo: "Manda para quem ouviu que o cachorro é bravo", texto: "" }], "", { arquetipo: "historia" });
    const r = avaliarObjetivo(p, entrada({ arquetipos_recentes: ["historia"] }));
    expect(r.portao.map((x) => x.regra).sort()).toEqual(["pontuacao", "variacao"]);
    expect(r.nota).toBe(100);
  });

  it("combina o modelo e o código no peso de cada critério e ordena a reescrita pelo maior desconto", () => {
    const r = combinar(
      [
        { criterio: "chamada", pontos: 2, motivo: "chamada genérica", por: "codigo" },
        { criterio: "gancho", pontos: 4, motivo: "gancho longo", por: "codigo" },
      ],
      {
        gancho: { nota: 8, motivo: "a virada é fraca" },
        compartilhavel: { nota: 5, motivo: "ninguém pensa em para quem mandar" },
        utilidade: { nota: 10, motivo: "" },
        historia: { nota: 10, motivo: "" },
        imagem: { nota: 10, motivo: "" },
        voz: { nota: 6, motivo: "não fala em primeira pessoa" },
        chamada: { nota: 10, motivo: "" },
      },
      [],
      0.01,
      [{ regra: "pontuacao", motivo: "título com ponto" }],
    );
    // gancho: 25 * 0,8 = 20, menos 4 = 16; compartilhável: 20 * 0,5 = 10; voz: 5 * 0,6 = 3; chamada 5 - 2 = 3.
    expect(r.criterios.gancho).toBe(16);
    expect(r.criterios.compartilhavel).toBe(10);
    expect(r.criterios.voz).toBe(3);
    expect(r.criterios.chamada).toBe(3);
    expect(r.nota).toBe(16 + 10 + 15 + 15 + 15 + 3 + 3);
    expect(r.reescrever).toEqual(["compartilhavel", "gancho", "voz", "chamada"]);
    expect(r.portao).toEqual([{ regra: "pontuacao", motivo: "título com ponto" }]);
    expect(r.descontos.find((d) => d.por === "modelo" && d.criterio === "compartilhavel")?.pontos).toBe(10);
  });

  it("a ordem da reescrita põe o maior desconto primeiro (empate: o critério de mais peso) e deixa de fora quem não perdeu", () => {
    expect(ordemDaReescrita({ gancho: 20, compartilhavel: 15, utilidade: 15, historia: 10, imagem: 15, voz: 5, chamada: 2 })).toEqual([
      "gancho",
      "compartilhavel",
      "historia",
      "chamada",
    ]);
  });
});
