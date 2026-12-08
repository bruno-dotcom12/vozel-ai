// Rodada 15 (arte): as regras gerais da arte nova. Pares de fonte testados, hierarquia (o corpo abaixo do título), print
// grande, colagem só com a imagem da própria lâmina, título pintado quando o viral pinta o título e a foto genérica de
// tela que não vai para a capa. Sem IA, sem rede.
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import type { AnaliseMidia, MidiaGuardada } from "@/lib/midias/contrato";
import { escolherMidias, fotoGenerica, midiasParaContexto } from "@/lib/midias/escolha";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";
import { CORPO, CORPO_SOBRE_TITULO, PRINT_TEXTO } from "@/lib/render/pecas/composicoes";
import type { TextoDesenho } from "@/lib/render/pecas/diagrama";
import { comCorpoUnico, diagramaDaLamina } from "@/lib/render/pecas/lamina";
import { DNA_FIO, dnaDoPost, parDaFamilia, parDoViral, plantaDoPost, trechoDoResultado, type MarcaDaPlanta, type PostDaPlanta } from "@/lib/render/planta";
import { medidasDaImagem, resolucaoBasta } from "@/lib/render/medidas-imagem";
import { mede } from "@/lib/render/mede";
import { planejarImagens, tetoDoCarrossel } from "@/lib/imagem/dna";
import { reservarUsoImagem } from "@/lib/imagem";
import { acoesDasImagens } from "@/lib/creditos/contrato";
import { payloadSchema } from "@/lib/render/payload";
import { cenaDoDna } from "@/lib/render/pecas/cena";
import { reservaDoTitulo } from "@/lib/editor/desenhar";
import sharp from "sharp";
import { recusaVale } from "@/lib/imagem/conferir";

const marca: MarcaDaPlanta = { nome: "Erva & Cuia", paleta: { primaria: "#2f4a2a", secundaria: "#c9a227", destaque: "#efe6d2", fundo: "#ffffff", texto: "#1a1a1a" }, fontes: { titulo: "Inter", corpo: "Inter" }, arroba: "@ervacuia" };
const lamina = (n: number, papel: LaminaDna["papel"], composicao: LaminaDna["composicao"], extra: Partial<LaminaDna> = {}): LaminaDna => ({
  n,
  papel,
  composicao,
  texto: { posicao: "topo", alinhamento: "esquerda", tamanho_titulo: "medio", palavras_titulo: 6, palavras_corpo: 20, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
  imagem: { tipo: "lugar", quem: "ninguem", enquadramento: null, ocupa: "metade", descricao: "" },
  proporcao: "equilibrado",
  funcao: "",
  texto_visivel: "",
  ...extra,
});
const dnaDe = (laminas: LaminaDna[], identidade: Partial<DnaVisual["identidade"]> = {}): DnaVisual => ({
  versao: 1,
  quadro: "4:5",
  identidade: { cores: { fundo: "#f6ead0", texto: "#1a1a1a", destaque: "#1a1a1a", apoio: null }, tom_fundo: "claro", cores_fortes: 1, fonte_titulo: { estilo: "serifa-editorial", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "lisa", ...identidade },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas,
  ritmo: "",
  exige: [],
});
const post = (slides: { titulo: string; texto: string }[], dna: DnaVisual, extra: Partial<PostDaPlanta> = {}): PostDaPlanta =>
  ({ template: "capa-gancho", gancho: slides[0]?.titulo ?? "", slides, rede_principal: "instagram", viral_origem: { capa: {}, dna } as unknown as PostDaPlanta["viral_origem"], ...extra }) as PostDaPlanta;
const textos = (els: { tipo: string }[]) => els.filter((e): e is TextoDesenho => e.tipo === "texto");

describe("pares de fonte", () => {
  it("o viral dá o tipo de letra; o par dá a fonte (manuscrita e máquina vão para o editorial)", () => {
    expect(parDoViral("sans-condensada", "black")).toBe("cartaz");
    // Volta 2: os pares 3 e 4 (os que o Bruno gostou) sempre que o viral permite.
    expect(parDoViral("sans-geometrica", "negrito")).toBe("editorial-pesado");
    expect(parDoViral("sans-grotesca", "regular")).toBe("editorial");
    expect(parDoViral("serifa-editorial", "regular")).toBe("editorial");
    expect(parDoViral("serifa-editorial", "medio")).toBe("editorial");
    expect(parDoViral("serifa-editorial", "black")).toBe("editorial-pesado");
    expect(parDoViral("manuscrita", "negrito")).toBe("editorial");
    expect(parDoViral("maquina", "regular")).toBe("editorial");
  });
  it("a fonte da marca cai no par do tipo dela; genérica não escolhe", () => {
    expect(parDaFamilia("Oswald")).toBe("cartaz");
    expect(parDaFamilia("Lora")).toBe("editorial");
    expect(parDaFamilia("Abril Fatface")).toBe("editorial-pesado");
    expect(parDaFamilia("Cormorant Garamond")).toBe("revista");
    expect(parDaFamilia("Caveat")).toBe("editorial");
    expect(parDaFamilia("Sora")).toBe("manchete");
    expect(parDaFamilia("Inter")).toBeNull();
    expect(parDaFamilia("")).toBeNull();
  });
});

describe("hierarquia: o corpo fica abaixo do título e nunca abaixo da letra mínima", () => {
  const dna = dnaDe([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "so-texto"), lamina(3, "fecho", "so-texto")]);
  const slides = [
    { titulo: "A assinatura mensal tinha um problema", texto: "Quem assinava e ainda tinha erva em casa só via uma saída: cancelar." },
    { titulo: "O que eu vi nos pedidos", texto: "Pelo que vi, o pessoal só queria dar um tempo. Pular o mês deu esse tempo." },
    { titulo: "Quer pular um mês ou começar?", texto: "Me chama no Instagram da Erva & Cuia e a gente acerta a sua assinatura." },
  ];
  const pl = plantaDoPost(post(slides, dna), dna, marca);
  for (const l of pl.laminas) {
    it(`lâmina ${l.i + 1}`, () => {
      const ts = textos(diagramaDaLamina(pl, l.i, 1080, 1350, { tem: () => false }).elementos);
      const t = ts.find((x) => x.campo === "titulo")!;
      const c = ts.find((x) => x.campo === "texto")!;
      expect(c.fs).toBeGreaterThanOrEqual(CORPO.min);
      // O corpo só passa de CORPO_SOBRE_TITULO do título quando bate na letra mínima.
      expect(c.fs <= t.fs * (CORPO_SOBRE_TITULO + 0.1) + 0.5 || c.fs <= CORPO.min).toBe(true);
      expect(t.fs).toBeGreaterThan(c.fs * 1.5);
    });
  }
});

describe("print grande", () => {
  it("o texto do print fica entre PRINT_TEXTO.min e .max, mesmo no tweet pequeno do viral", () => {
    const dna = dnaDe([lamina(1, "capa", "print-post", { imagem: { tipo: "print", quem: "ninguem", enquadramento: null, ocupa: "pequena", descricao: "" } })], { tom_fundo: "escuro" });
    const pl = plantaDoPost(post([{ titulo: "", texto: "Passei dois dias atrás dos R$ 312 que faltavam no fechamento do mês." }], dna, { template: "print-x", autor: { nome: "Raquel Drummond" } }), dna, marca);
    const corpo = textos(diagramaDaLamina(pl, 0, 1080, 1350, { tem: () => false }).elementos).find((x) => x.campo === "texto")!;
    expect(corpo.fs).toBeGreaterThanOrEqual(PRINT_TEXTO.min);
    expect(corpo.fs).toBeLessThanOrEqual(PRINT_TEXTO.max);
  });
});

describe("colagem", () => {
  it("só a imagem da própria lâmina (a das outras lâminas não se repete no carrossel)", () => {
    const dna = dnaDe([lamina(1, "capa", "colagem"), lamina(2, "miolo", "colagem"), lamina(3, "fecho", "colagem")]);
    const slides = [1, 2, 3].map((k) => ({ titulo: `Lâmina ${k}`, texto: "Um texto curto de apoio." }));
    const pl = plantaDoPost(post(slides, dna), dna, marca, { temFoto: () => true });
    for (const l of pl.laminas) {
      const imgs = diagramaDaLamina(pl, l.i, 1080, 1350, { tem: (c) => c.startsWith("lamina:") }).elementos.filter((e) => e.tipo === "imagem");
      expect(imgs.map((e) => (e as { chave: string }).chave)).toEqual([`lamina:${l.i}`]);
    }
  });
});

describe("título pintado", () => {
  it("o viral pinta o título: o título vai na cor viva da marca que dá contraste; sem cor no viral, na tinta", () => {
    const pintado = dnaDe([lamina(1, "capa", "so-texto")], { cores: { fundo: "#f6ead0", texto: "#e8461e", destaque: "#e8461e", apoio: null } });
    const pl = plantaDoPost(post([{ titulo: "Quando a água ferve, a erva queima", texto: "" }], pintado), pintado, marca);
    const l = pl.laminas[0];
    expect(l.cores.titulo).toBeDefined();
    expect(contrastRatio(l.cores.titulo!, l.cores.fundo)).toBeGreaterThanOrEqual(3);
    const t = textos(diagramaDaLamina(pl, 0, 1080, 1350, { tem: () => false }).elementos).find((x) => x.campo === "titulo")!;
    expect(t.cor).toBe(l.cores.titulo);
    const neutro = dnaDe([lamina(1, "capa", "so-texto")]);
    expect(plantaDoPost(post([{ titulo: "Título", texto: "" }], neutro), neutro, marca).laminas[0].cores.titulo).toBeUndefined();
  });
});

describe("foto genérica de tela", () => {
  const analise = (x: Partial<AnaliseMidia> = {}): AnaliseMidia => ({
    pessoas: "nenhuma", quantas_pessoas: 0, ambiente: "escritório", marca_visivel: false, clima: "neutro",
    descricao: "Notebook aberto com um painel de gráficos financeiros, ao lado de relatórios impressos sobre a mesa.", rosto: null, foco: { x: 0.5, y: 0.5 },
    serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "Fechamento do mês.", ...x,
  });
  let seq = 0;
  const midia = (x: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
    id: `bbbbbbbb-bbbb-4bbb-8bbb-${String(++seq).padStart(12, "0")}`, origem: "upload", caminho: "midias/w/x.jpg", url_origem: null,
    largura: 1080, altura: 720, status: "analisada", erro: null, analise: analise(), marcacao: null, usada_em: 0, ultimo_uso: null,
    criado_em: "2026-10-01T10:00:00Z", ...x,
  });
  it("notebook com gráfico sem ninguém é genérica; com a equipe ou o produto, não", () => {
    expect(fotoGenerica(midia())).toBe(true);
    expect(fotoGenerica(midia({ analise: analise({ pessoas: "publico", quantas_pessoas: 3, descricao: "Três pessoas da equipe reunidas numa mesa com notebooks." }) }))).toBe(false);
    expect(fotoGenerica(midia({ analise: analise({ descricao: "Mesa com comprovantes laranja, calculadora rosa e papéis." }) }))).toBe(false);
  });
  it("não vai para a capa, nem escolhida pelo modelo; também não entra no contexto do motor", () => {
    const tela = midia();
    const recibos = midia({ analise: analise({ descricao: "Mesa com comprovantes laranja, calculadora rosa e papéis, uma pessoa conferindo os recibos.", pessoas: "publico", quantas_pessoas: 1 }) });
    const sim = new Map([["p1", new Map([[tela.id, 0.6], [recibos.id, 0.49]])]]);
    expect(escolherMidias([{ id: "p1", template: "capa-gancho", midia_id: tela.id }], [tela, recibos], sim).get("p1")?.id).toBe(recibos.id);
    expect(midiasParaContexto([tela, recibos]).map((m) => m.id)).toEqual([recibos.id]);
  });
});

// ---------------------------------------------------------------- volta 2

describe("grifo no ponto uau (medido nos DNAs: 'o resultado' é o lugar mais grifado)", () => {
  it("a parte final da frase, em 2 a 4 palavras; nunca a frase inteira", () => {
    expect(trechoDoResultado("Seu cão tem frescura na creche ou é outra coisa?")).toBe("outra coisa");
    expect(trechoDoResultado("Depois de trabalhar no hospital, descobri novos medos")).toBe("descobri novos medos");
    expect(trechoDoResultado("Não, Lula.")).toBeNull();
  });
  it("a capa ganha o grifo quando o viral grifa em alguma lâmina; sem grifo no viral, não", () => {
    const grifa = dnaDe([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "so-texto", { texto: { ...lamina(1, "capa", "so-texto").texto, grifo: "sublinhado", onde_grifo: "o resultado" } })]);
    const slides = [{ titulo: "Depois de trabalhar no hospital, descobri novos medos", texto: "" }, { titulo: "O plantão", texto: "A noite inteira, sozinha." }];
    expect(plantaDoPost(post(slides, grifa), grifa, marca).laminas[0].texto.grifo).toMatchObject({ estilo: "sublinhado", trecho: "descobri novos medos" });
    const nao = dnaDe([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "so-texto")]);
    expect(plantaDoPost(post(slides, nao), nao, marca).laminas[0].texto.grifo).toBeNull();
  });
});

describe("chamada final e caixa alta", () => {
  it("serifa nunca vai em caixa alta (a chamada 'MARQUE AVALIAÇÃO' ficou feia); sem serifa, a do viral fica", () => {
    const serif = dnaDe([lamina(1, "capa", "so-texto", { texto: { ...lamina(1, "capa", "so-texto").texto, caixa_alta: true } })]);
    expect(plantaDoPost(post([{ titulo: "Marque avaliação", texto: "" }], serif), serif, marca).laminas[0].texto.caixaAlta).toBe(false);
    const cond = dnaDe([lamina(1, "capa", "so-texto", { texto: { ...lamina(1, "capa", "so-texto").texto, caixa_alta: true } })], { fonte_titulo: { estilo: "sans-condensada", peso: "black" } });
    expect(plantaDoPost(post([{ titulo: "Marque avaliação", texto: "" }], cond), cond, marca).laminas[0].texto.caixaAlta).toBe(true);
  });
});

describe("corpo único no carrossel", () => {
  it("todo corpo do miolo e do fecho sai na mesma letra, a maior que cabe em todos", () => {
    const dna = dnaDe([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "so-texto"), lamina(3, "miolo", "so-texto"), lamina(4, "fecho", "so-texto")]);
    const slides = [
      { titulo: "Capa", texto: "" },
      { titulo: "Curto", texto: "Uma frase." },
      { titulo: "Longo", texto: "Um texto bem mais comprido, que precisa de várias linhas para caber e que antes saía com outra letra." },
      { titulo: "Fim", texto: "Me chama no Instagram e a gente acerta." },
    ];
    const img = { tem: () => false };
    const pl = comCorpoUnico(plantaDoPost(post(slides, dna), dna, marca), 1080, 1350, img);
    expect(pl.corpoUnico).toBeGreaterThanOrEqual(CORPO.min);
    const fs = [1, 2, 3].map((i) => textos(diagramaDaLamina(pl, i, 1080, 1350, img).elementos).find((t) => t.campo === "texto")!.fs);
    expect(new Set(fs.map(Math.round)).size).toBe(1);
  });
});

describe("foto pequena não vai em foto cheia", () => {
  const png = (w: number, h: number) => {
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    b.set([(w >> 24) & 255, (w >> 16) & 255, (w >> 8) & 255, w & 255, (h >> 24) & 255, (h >> 16) & 255, (h >> 8) & 255, h & 255], 16);
    return `data:image/png;base64,${Buffer.from(b).toString("base64")}`;
  };
  it("lê as medidas do PNG; 720 px de altura não cobre 1350 sem borrar", () => {
    expect(medidasDaImagem(png(1080, 720))).toEqual({ w: 1080, h: 720 });
    expect(resolucaoBasta({ w: 1080, h: 720 }, { w: 1080, h: 1350 })).toBe(false);
    expect(resolucaoBasta({ w: 1600, h: 2000 }, { w: 1080, h: 1350 })).toBe(true);
    expect(resolucaoBasta(null, { w: 1080, h: 1350 })).toBe(true);
  });
  it("a lâmina de foto cheia com a foto pequena vai para a variante sem foto; a de meia foto fica", () => {
    const dna = dnaDe([lamina(1, "capa", "texto-sobre-foto"), lamina(2, "miolo", "foto-topo-texto-base")]);
    const slides = [{ titulo: "Capa", texto: "" }, { titulo: "Miolo", texto: "Texto." }];
    const pl = plantaDoPost(post(slides, dna), dna, marca, { temFoto: () => true, medidasDaFoto: () => ({ w: 1080, h: 720 }) });
    expect(pl.laminas[0].imagem).toBeNull();
    expect(pl.laminas[1].imagem?.tem).toBe(true);
  });
});

describe("fio (carrossel de prints, contrato-fio.md)", () => {
  const tweets = [
    { titulo: "", texto: "Ninguém me avisou disso antes de assinar." },
    { titulo: "", texto: "Antes de fechar, achei uma penhora na matrícula.", cena: "Keys on a closed folder on a kitchen table, warm light, no people." },
    { titulo: "", texto: "Ela ficou brava comigo na hora. Achou que eu estava atrapalhando a compra dos sonhos dela, e eu entendi." },
    { titulo: "", texto: "Três meses depois, comprou outro." },
  ];
  const fio = { template: "print-x", gancho: tweets[0].texto, slides: tweets, rede_principal: "instagram", fio: true, autor: { nome: "Simone Rangel" } } as unknown as PostDaPlanta;
  it("usa a estrutura do fio (print do app), com ou sem viral de origem", () => {
    expect(dnaDoPost(fio)).toBe(DNA_FIO);
    expect(dnaDoPost({ ...fio, fio: undefined } as never)).toBeNull();
  });
  it("a mesma letra em todas as lâminas, tweet com cena leva a imagem embaixo, contador i/n, sem o logo do X", () => {
    // Volta final (Bruno: "essa fonte que vai mudando ao longo dos posts"): no fio, a letra é uma só, como no app.
    const img = { tem: (k: string) => k === "lamina:1" };
    const pl = comCorpoUnico(plantaDoPost(fio, DNA_FIO, marca, { temFoto: (i) => i === 1 }), 1080, 1350, img);
    const d = (i: number) => diagramaDaLamina(pl, i, 1080, 1350, img);
    const corpo = (i: number) => textos(d(i).elementos).find((t) => t.campo === "texto")!;
    const tamanhos = tweets.map((_, i) => corpo(i).fs);
    expect(new Set(tamanhos).size).toBe(1);
    expect(tamanhos[0]).toBeGreaterThanOrEqual(CORPO.min);
    expect(tweets.every((_, i) => corpo(i).cabe)).toBe(true);
    for (let i = 0; i < tweets.length; i++) {
      expect(d(i).elementos.some((e) => e.tipo === "svg" && e.nome === "x")).toBe(false);
      expect(d(i).elementos.some((e) => e.tipo === "svg" && e.nome === "menu")).toBe(true);
    }
    expect(d(1).elementos.some((e) => e.tipo === "imagem" && e.chave === "lamina:1")).toBe(true);
    expect(textos(d(2).elementos).some((t) => t.paragrafos.join("") === "3/4")).toBe(true);
  });
  it("a imagem do fio sai da cena do escritor, com gente anônima (R15C, pedido-pessoas), em todo tweet (R16: o primeiro também)", () => {
    const p = planejarImagens({ ...fio, slides: tweets.map((t, i) => ({ ...t, cena: `Scene ${i}, no people.` })) } as never)!;
    const gerar = p.itens.filter((x) => x.fonte === "gerar");
    expect(gerar.map((x) => x.i)).toEqual([0, 1, 2, 3]);
    expect(gerar.every((x) => x.fonte === "gerar" && x.gente === "generica" && !x.referencia && !!x.cena)).toBe(true);
    // R16 (Bruno, amostra v2: "a série de tweets com imagem em cada tweet"): o tweet sem cena também ganha imagem, pela
    // direção (sem cena pronta no item).
    const semCena = planejarImagens({ ...fio, slides: tweets.map((t) => ({ ...t, cena: undefined })) } as never)!;
    expect(semCena.itens.filter((x) => x.fonte === "gerar").map((x) => [x.i, !!x.cena])).toEqual([[0, false], [1, false], [2, false], [3, false]]);
    // R15C (decisão do Bruno, 05/10): o teto do carrossel é ele inteiro (limitado pelo teto de internas por custo).
    expect(tetoDoCarrossel(4)).toBe(4);
  });
});

describe("IA em mais lâminas (decisão do Bruno)", () => {
  it("post de caso ganha imagem da cena; o cliente e o resultado continuam fora", () => {
    const l = (n: number, extra: Partial<LaminaDna["imagem"]> = {}, funcao = "") => ({ ...lamina(n, n === 1 ? "capa" : "miolo", "foto-topo-texto-base"), funcao, imagem: { tipo: "lugar" as const, quem: "ninguem" as const, enquadramento: null, ocupa: "metade" as const, descricao: "", ...extra } });
    const ls = [l(1), l(2, { tipo: "pessoa", quem: "cliente" }), l(3, {}, "mostra o resultado depois de 30 dias"), l(4), l(5), l(6)];
    const p = planejarImagens({ ...post(ls.map((_, k) => ({ titulo: `L${k}`, texto: "t" })), dnaDe(ls)), tipo_pauta: "caso" } as never)!;
    const fonte = Object.fromEntries(p.itens.map((x) => [x.i, x.fonte]));
    expect(fonte[0]).toBe("gerar");
    expect(fonte[1]).toBe("sem-foto");
    expect(fonte[2]).toBe("sem-foto");
    // R15C: alta chance em todas as lâminas (a capa e as 3 que não são cliente nem resultado).
    expect(p.itens.filter((x) => x.fonte === "gerar").length).toBe(4);
  });
});

describe("conferência da imagem", () => {
  it("na dúvida recusa; só cai a recusa que fala apenas de bicho, mão ou papel em branco (auditoria, itens 1 e 2)", () => {
    expect(recusaVale("Rosto de animal em close (cachorro)")).toBe(false);
    expect(recusaVale("Mãos segurando a cuia")).toBe(false);
    expect(recusaVale("Papel em branco na mesa")).toBe(false);
    // Rosto humano vale na lâmina sem gente (inclusive a "sem rosto"), mesmo com mão no motivo.
    expect(recusaVale("Rosto humano em close (dedos/mão de pessoa visível)")).toBe(true);
    expect(recusaVale("Rosto humano em close (mão visível)")).toBe(true);
    expect(recusaVale("Rosto humano em close", true)).toBe(false);
    // Criança, inglês, QR code e o que a lista não conhece: valem (na dúvida, recusa).
    for (const m of ["Menino em primeiro plano", "There is a child in the image", "QR code visível", "Caderno com linhas visíveis e legíveis", "Tela legível com checklist no smartphone", "Logotipo no canto", "Algo estranho no fundo", ""]) expect(recusaVale(m), m).toBe(true);
    expect(recusaVale("Menina sorrindo", true)).toBe(true);
  });
});

describe("cabeçalho do print pelo DNA também é medido", () => {
  it("nome ou @ que não cabe nem na letra mínima avisa", () => {
    const dna = dnaDe([lamina(1, "capa", "print-post")]);
    const p = { ...post([{ titulo: "", texto: "Um tweet curto." }], dna, { template: "print-x" }), autor: { nome: "Nome", arroba: "@" + "a".repeat(90) } } as never;
    expect(mede(p, "print-x")).toContainEqual(expect.objectContaining({ slide: -1, campo: "arroba", motivo: "estoura" }));
  });
});

// ---------------------------------------------------------------- auditoria (Prisma)

describe("auditoria R15", () => {
  it("item 8: preço por faixa e o limite do dia conta imagens", () => {
    expect([1, 2, 3, 4, 5, 6].map(acoesDasImagens)).toEqual([1, 1, 1, 1, 2, 2]);
    const dia = new Date("2026-10-05T12:00:00Z");
    const antes = process.env.LIMITE_IMAGENS_POR_IP;
    process.env.LIMITE_IMAGENS_POR_IP = "6";
    try {
      expect(reservarUsoImagem("ip-faixa", dia, 5)).toBe(true);
      expect(reservarUsoImagem("ip-faixa", dia, 2)).toBe(false);
      expect(reservarUsoImagem("ip-faixa", dia, 1)).toBe(true);
    } finally {
      if (antes === undefined) delete process.env.LIMITE_IMAGENS_POR_IP;
      else process.env.LIMITE_IMAGENS_POR_IP = antes;
    }
  });

  const brandPayload = { nome: "Loja", paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#ff6600", fundo: "#ffffff", texto: "#111111" } };
  it("item 9: o payload das rotas leva o fio e a cena; o fio de prova não ganha IA e 'só objetos' tira a gente", () => {
    const p = payloadSchema.parse({ post: { id: "p", rede_principal: "instagram", formato: "carrossel", template: "print-x", fio: true, slides: [{ titulo: "", texto: "um" }, { titulo: "", texto: "dois", cena: "Keys on a table." }] }, brand: brandPayload });
    expect(p.post.fio).toBe(true);
    expect(p.post.slides[1].cena).toBe("Keys on a table.");
    const fio = { template: "print-x", fio: true, gancho: "um", rede_principal: "instagram", slides: [{ titulo: "", texto: "um" }, { titulo: "", texto: "dois", cena: "Keys on a table." }, { titulo: "", texto: "três" }, { titulo: "", texto: "quatro" }] } as never;
    expect(planejarImagens({ ...(fio as object), tipo_pauta: "prova" } as never)!.itens.every((x) => x.fonte === "sem-foto")).toBe(true);
    expect(planejarImagens({ ...(fio as object), template_salvo: "bastidor" } as never)!.itens.every((x) => x.fonte === "sem-foto")).toBe(true);
    expect(planejarImagens(fio, { preferencia: "objetos" })!.itens[0]).toMatchObject({ fonte: "gerar", gente: "nenhuma" });
    expect(planejarImagens(fio)!.itens[0]).toMatchObject({ fonte: "gerar", gente: "generica" });
    // Fio de caso (a história de um cliente real): sem rosto.
    expect(planejarImagens({ ...(fio as object), tipo_pauta: "caso" } as never)!.itens[0]).toMatchObject({ fonte: "gerar", gente: "sem-rosto" });
  });

  it("item 10: o editor tira a foto pequena da foto cheia, como a arte final", () => {
    const dna = dnaDe([lamina(1, "capa", "texto-sobre-foto"), lamina(2, "miolo", "so-texto")]);
    const postCena = { ...post([{ titulo: "Capa", texto: "" }, { titulo: "Miolo", texto: "Texto." }], dna), id: "p", formato: "carrossel", legendas: { instagram: "", linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "", por_que: "" } as never;
    const brand = { ...brandPayload, dominio: "", url: "", logo: null, handles: {}, fontes: { titulo: "Inter", corpo: "Inter" }, paleta: { ...brandPayload.paleta, todas: [] } } as never;
    const comFoto = (largura: number, altura: number) =>
      cenaDoDna({ post: postCena, brand, template: "capa-gancho", dna, tamanho: "feed", foto: "https://exemplo.test/capa.jpg", vincular: true, cor: null, focoFoto: null, fotoInfo: { largura, altura, rosto: null, foco: null } as never }).laminas[0];
    const temImagem = (l: ReturnType<typeof comFoto>) => l.fundo.tipo === "imagem" || l.camadas.some((c) => c.tipo === "imagem");
    expect(temImagem(comFoto(1080, 720))).toBe(false);
    expect(temImagem(comFoto(1600, 2000))).toBe(true);
  });

  it("EXIF: a foto de celular de pé guardada deitada mede de pé", async () => {
    const jpeg = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#888888" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(medidasDaImagem(`data:image/jpeg;base64,${jpeg.toString("base64")}`)).toEqual({ w: 200, h: 300 });
    const reta = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#888888" } }).jpeg().toBuffer();
    expect(medidasDaImagem(`data:image/jpeg;base64,${reta.toString("base64")}`)).toEqual({ w: 300, h: 200 });
  });

  it("fonte da marca fora dos pares: a reserva é o título do par do mesmo tipo (arte e editor)", () => {
    expect(reservaDoTitulo("Playfair Display")).toBe("DM Serif Display");
    expect(reservaDoTitulo("Oswald")).toBe("Barlow Condensed");
    expect(reservaDoTitulo("Newsreader")).toBeNull();
    expect(reservaDoTitulo("Inter")).toBeNull();
  });
});
