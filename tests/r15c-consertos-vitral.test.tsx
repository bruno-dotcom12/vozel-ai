// Rodada 15C, consertos da auditoria da Fase 2 (docs/rodada-15c/auditoria-fase2.md), parte do Vitral: imagem presa ao
// texto da lâmina (4), capa de lista que aparece na arte (5), capa da prova nunca vazia (6), grifo na continuação e no
// corpo da lâmina com foto (7), capa com prioridade no limite (8), e as lâminas com imagem para o avaliador (item 6 da
// auditoria).
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { chaveDaLamina, chavesDasLaminas, reencaixarFotos } from "@/lib/imagem/chave-lamina";
import { capaNuncaSemImagem, planoSemDna, type ItemPlano } from "@/lib/imagem/dna";
import { laminasComImagem } from "@/lib/imagem/estilo-do-post";
import { criarImagensDoPost } from "@/lib/imagem";
import { caixasDoMeio, geometria, type CaixaTexto } from "@/lib/render/caixas";
import { gerarIdentidade, type IdentidadeVisual } from "@/lib/render/identidade";
import { Arte } from "@/lib/render/templates";
import { temaDaMarca } from "@/lib/render/tema";
import { listaAceitaFoto } from "@/lib/render/visual";
import { precisaCapa, analiseProvisoria } from "@/lib/client/capas";
import { DEMOS } from "@/lib/engine/demo";
import type { BrandProfile, PostGerado } from "@/lib/types";

const slides = [
  { titulo: "Ela pagava taxa a mais", texto: "Uma dona de ótica em Betim" },
  { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais" },
  { titulo: "O extrato contou outra história", texto: "Cada venda tinha a sua taxa" },
  { titulo: "Manda para quem tem maquininha", texto: "" },
];

describe("4. a imagem fica presa ao texto da lâmina, não à posição", () => {
  it("a chave ignora acento, caixa, pontuação e espaço, e muda com o texto", () => {
    expect(chaveDaLamina({ titulo: "Três óticas", texto: "Ela achava." })).toBe(chaveDaLamina({ titulo: "tres oticas", texto: "ela  achava" }));
    expect(chaveDaLamina({ titulo: "Três óticas", texto: "Ela achava" })).not.toBe(chaveDaLamina({ titulo: "Três óticas", texto: "Ela sabia" }));
  });

  it("o divisor inseriu uma lâmina: a imagem vai para a lâmina com o mesmo texto; a de texto mudado sai e conta como perdida", () => {
    const fotos = { "0": "https://cdn/capa.jpg", "1": "https://cdn/l1.jpg", "2": "https://cdn/l2.jpg" };
    const chaves = chavesDasLaminas(slides, fotos);
    const dividido = [slides[0], slides[1], { titulo: "", texto: "E cobrava duas vezes no débito" }, slides[2], slides[3]];
    expect(reencaixarFotos(dividido, fotos, chaves)).toEqual({ fotos: { "0": "https://cdn/capa.jpg", "1": "https://cdn/l1.jpg", "3": "https://cdn/l2.jpg" }, perdidas: 0 });
    const mudou = [slides[0], { ...slides[1], texto: "Outro texto final" }, slides[2], slides[3]];
    expect(reencaixarFotos(mudou, fotos, chaves)).toEqual({ fotos: { "0": "https://cdn/capa.jpg", "2": "https://cdn/l2.jpg" }, perdidas: 1 });
    // Guardada antes do conserto (sem chave): fica pela posição.
    expect(reencaixarFotos(slides, { "2": "https://cdn/x.jpg" }, undefined).fotos).toEqual({ "2": "https://cdn/x.jpg" });
  });

  it("o servidor devolve a chave de cada lâmina com imagem", async () => {
    const arm = { urlPublica: (c: string) => `https://cdn/${c}`, existe: async () => true, subir: async () => undefined };
    const post = { id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never;
    const r = await criarImagensDoPost({ post, brand: { nome: "C", dominio: "c.com", paleta: DEMOS[0].brand.paleta } } as never, { armazenamento: arm, chaveOpenAI: "sk", reserva: null, llm: null, conferidor: null });
    expect(Object.keys(r.fotos_laminas).sort()).toEqual(["0", "1", "2"]);
    expect(r.chaves_laminas).toEqual({ "0": chaveDaLamina(slides[0]), "1": chaveDaLamina(slides[1]), "2": chaveDaLamina(slides[2]) });
  });
});

describe("5. a capa da lista aparece na arte, ou não é pedida", () => {
  const lista = (itens: number) => ({ ...DEMOS[0].posts[0], template: "lista", slides: [{ titulo: "Três papéis antes do sinal", texto: "" }, ...Array.from({ length: itens }, (_, k) => ({ titulo: `Item ${k + 1}`, texto: "" }))] }) as PostGerado;
  it("até 4 itens: pedida e desenhada numa faixa em cima; acima disso, não é pedida", async () => {
    const a = analiseProvisoria({ id: "x", brand: DEMOS[0].brand, posts: [] });
    expect(listaAceitaFoto(lista(4))).toBe(true);
    expect(precisaCapa(a, lista(4))).toBe(true);
    expect(precisaCapa(a, lista(6))).toBe(false);
    expect(precisaCapa(a, { ...lista(6), template: "checklist" })).toBe(false);
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 40, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
    const html = (p: PostGerado) => renderToStaticMarkup(<Arte post={p} template="lista" slide={0} brand={DEMOS[0].brand} tema={temaDaMarca(DEMOS[0].brand)} w={1080} h={1350} logo={null} foto={foto} />);
    expect(html(lista(4))).toContain(foto.slice(0, 60));
    expect(html(lista(6))).not.toContain(foto.slice(0, 60));
  });
});

describe("6. a capa do post de prova ou bastidor nunca fica sem imagem", () => {
  const post = (extra: object = {}) => ({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram", tipo_pauta: "prova", ...extra }) as never;
  it("sem foto real: o lugar, sem ninguém, e o post pede a foto ao founder; o meio segue sem IA", () => {
    const p = planoSemDna(post())!;
    expect(p.itens[0]).toMatchObject({ fonte: "gerar", gente: "nenhuma" });
    expect(p.pedirFoto).toBe(true);
    expect(p.itens.filter((x) => x.i > 0).every((x) => x.fonte === "sem-foto")).toBe(true);
    expect(p.estilo).toBe("foto_ia_realista");
  });
  it("com foto real do founder (a criada com IA não serve), ela vai na capa", () => {
    const p = planoSemDna(post(), { fotosFounder: [{ src: "midia:ia", gerada_ia: true }, { src: "midia:real" }] })!;
    expect(p.itens[0]).toMatchObject({ fonte: "founder", src: "midia:real" });
    expect(p.pedirFoto).toBe(false);
    expect(p.estilo).toBe("foto_real");
  });
  it("só mexe na capa que ficaria sem imagem", () => {
    const l = planoSemDna(post({ tipo_pauta: undefined }))!.itens[0].lamina;
    const itens: ItemPlano[] = [{ i: 0, lamina: l, fonte: "gerar", gente: "sem-rosto", referencia: false, tamanho: { openai: "1024x1280", aspecto: "4:5", largura: 1024, altura: 1280 }, motivo: "x" }];
    expect(capaNuncaSemImagem(itens, {}, {})).toBe(false);
    expect(itens[0]).toMatchObject({ gente: "sem-rosto" });
  });
});

describe("7 e 8. o grifo não some", () => {
  it("a continuação só com título leva o título para a caixa grande do grifo", () => {
    const cx = caixasDoMeio(geometria(1080, 1350), { tipo: "grifo", trecho: "duas vezes" }, { titulo: "E cobrava duas vezes no débito", texto: "" }) as Record<string, CaixaTexto>;
    expect(cx.titulo.texto).toBe("");
    expect(cx.texto.texto).toBe("E cobrava duas vezes no débito");
    const html = renderToStaticMarkup(<Arte post={{ ...DEMOS[0].posts[0], template: "capa-gancho", slides: [slides[0], { titulo: "E cobrava duas vezes no débito", texto: "", visual: { tipo: "grifo", trecho: "duas vezes" } }, slides[3]] } as PostGerado} template="capa-gancho" slide={1} brand={DEMOS[0].brand} tema={temaDaMarca(DEMOS[0].brand)} w={1080} h={1350} logo={null} foto={null} />);
    expect(html).toMatch(/>duas<\/div>/);
    expect(html).toMatch(/50%/); // o marca-texto do grifo
  });

  it("na lâmina com foto, o grifo vai para o corpo quando o trecho está no corpo", async () => {
    const b = { ...DEMOS[0].brand, dominio: "c.com", fontes: { ...DEMOS[0].brand.fontes, titulo: "Inter" } } as BrandProfile;
    const marca = (extra: Partial<IdentidadeVisual>) => ({ ...b, identidade: { ...gerarIdentidade(b, "saas-b2b"), ...extra } }) as BrandProfile;
    const foto = `data:image/jpeg;base64,${(await sharp({ create: { width: 64, height: 80, channels: 3, background: "#3366aa" } }).jpeg().toBuffer()).toString("base64")}`;
    const p = { ...DEMOS[0].posts[0], template: "capa-gancho", slides: [slides[0], { ...slides[1], visual: { tipo: "grifo", trecho: "cobrava demais" } }, slides[3]] } as PostGerado;
    for (const composicao of ["foto_atras", "foto_faixa"] as const) {
      const html = renderToStaticMarkup(<Arte post={p} template="capa-gancho" slide={1} brand={marca({ composicao, grifo: "sublinhado" })} tema={temaDaMarca(marca({ composicao }))} w={1080} h={1350} logo={null} foto={null} fotos={{ "lamina:1": foto }} />);
      expect(html, composicao).toMatch(/>cobrava<\/div>/);
      expect(html, composicao).toMatch(/84%/);
    }
  });
});

describe("8. no limite do dia, a capa tem prioridade sobre as internas", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("openai") ? new Response(JSON.stringify({ data: [{ b64_json: Buffer.from("x".repeat(400)).toString("base64") }] })) : new Response("{}")))));
  afterEach(() => vi.unstubAllGlobals());
  it("sem vaga para todas, sai só a capa; sem vaga nem para a capa, o erro sobe", async () => {
    const subidas: string[] = [];
    const arm = { urlPublica: (c: string) => `https://cdn/${c}`, existe: async () => false, subir: async (c: string) => void subidas.push(c) };
    const post = { id: "p2", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never;
    const vagas: number[] = [];
    const r = await criarImagensDoPost({ post, brand: { nome: "C", dominio: "c.com", paleta: DEMOS[0].brand.paleta } } as never, {
      armazenamento: arm, chaveOpenAI: "sk", reserva: null, llm: null, conferidor: null,
      reservar: async (n = 1) => (vagas.push(n), n <= 1),
    });
    expect(vagas).toEqual([3, 1]);
    expect(Object.keys(r.fotos_laminas)).toEqual(["0"]);
    expect(r.capa).not.toBeNull();
    await expect(criarImagensDoPost({ post: { ...(post as object), id: "p3" } as never, brand: { nome: "C", dominio: "c.com", paleta: DEMOS[0].brand.paleta } } as never, { armazenamento: arm, chaveOpenAI: "sk", reserva: null, llm: null, conferidor: null, reservar: async () => false })).rejects.toMatchObject({ status: 429 });
  });
});

describe("para o avaliador: as lâminas que vão ter imagem", () => {
  it("o carrossel sem DNA: a capa e o meio (inclusive sem cena); a chamada final não", () => {
    const post = { id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as unknown as PostGerado;
    expect([...laminasComImagem(post)].sort()).toEqual([0, 1, 2]);
    expect([...laminasComImagem({ ...post, template: "citacao" } as PostGerado)]).toEqual([0]);
  });
});

describe("aviso da Forja: a continuação do divisor (continua: true)", () => {
  const origem = { titulo: "Três óticas e uma suspeita", texto: "Ela achava que a maquininha cobrava demais", cena: "Candid phone photo: a woman seen from behind at the counter of a small optical shop. Camera: phone at chest height." };
  const continuacao = { ...origem, texto: "E cobrava duas vezes no débito", continua: true as const };
  const dividido = [slides[0], origem, continuacao, slides[2], slides[3]];
  const post = { id: "p", gancho: slides[0].titulo, slides: dividido, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as unknown as PostGerado;

  it("não gera imagem própria (a mesma cena da origem) e conta como lâmina com imagem para o avaliador", async () => {
    const { CONTINUACAO, origemDaContinuacao } = { ...(await import("@/lib/imagem/dna")), ...(await import("@/lib/render/planta")) };
    const p = planoSemDna(post as never)!;
    expect(p.itens.find((x) => x.i === 2)).toMatchObject({ fonte: "sem-foto", motivo: CONTINUACAO });
    expect(p.itens.filter((x) => x.fonte === "gerar").map((x) => x.i)).toEqual([0, 1, 3]);
    expect(origemDaContinuacao(dividido as { continua?: true }[], 2)).toBe(1);
    expect([...laminasComImagem(post)].sort()).toEqual([0, 1, 2, 3]);
  });

  it("na arte pelo DNA, a continuação recebe a foto da origem", async () => {
    const { fotosDoDna } = await import("@/lib/render/planta");
    const dna = { versao: 1, quadro: "4:5", identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "claro", cores_fortes: 1, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "lisa" }, moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" }, motivo_recorrente: null, laminas: [], ritmo: "", exige: [] };
    const comDna = { ...post, viral_origem: { id: "1", nicho: "fintech", capa: {}, dna: { ...dna, laminas: [{ n: 1, papel: "capa", composicao: "texto-sobre-foto", texto: { posicao: "base", alinhamento: "esquerda", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" }, imagem: { tipo: "lugar", quem: "ninguem", enquadramento: null, ocupa: "cheia", descricao: "" }, proporcao: "mais-imagem", funcao: "", texto_visivel: "" }] } }, fotos_laminas: { 1: "https://cdn/origem.jpg" } };
    expect(fotosDoDna(comDna as never, 2)).toMatchObject({ "lamina:2": "https://cdn/origem.jpg" });
  });

  it("o desenho: a continuação sem rótulo pequeno e, desde a opção A do Bruno (R16, prova 2), sem o título da origem; o corpo na letra do corpo", () => {
    const desenho = (i: number, fotos?: Record<string, string>) => renderToStaticMarkup(<Arte post={post} template="capa-gancho" slide={i} brand={DEMOS[0].brand} tema={temaDaMarca(DEMOS[0].brand)} w={1080} h={1350} logo={null} foto={null} fotos={fotos} />);
    for (const fotos of [undefined, { "lamina:2": "https://cdn/o.jpg" }]) {
      const html = desenho(2, fotos);
      expect(html).not.toMatch(/font-size:28px[^"]*">Três óticas e uma suspeita<\/div>/);
      expect(html).not.toMatch(/>suspeita<\/div>|Três óticas e uma suspeita/);
      expect(html).toMatch(/E cobrava duas vezes no débito|>débito\.?<\/div>/);
    }
    // A origem segue com o título.
    expect(desenho(1, { "lamina:1": "https://cdn/o.jpg" })).toMatch(/>Três<\/div>/);
  });
});

describe("amostra da Fase 3: a conferência recusava tela e rosto", () => {
  it("a cena do escritor com tela, celular ou planilha não vai direto (a direção escreve outra)", async () => {
    const { cenaDoSlide, montarPromptDna } = await import("@/lib/imagem/dna");
    const comTela = { slides: [{ titulo: "a", texto: "b", cena: "Candid phone photo: hands typing on a laptop with a spreadsheet open on the screen, office desk." }] };
    const semTela = { slides: [{ titulo: "a", texto: "b", cena: "Candid phone photo: hands folding paper bags at a small bakery counter, morning light." }] };
    expect(cenaDoSlide(comTela as never, 0)).toBeNull();
    expect(cenaDoSlide(semTela as never, 0)).not.toBeNull();
    // Sem rosto ("eu" sem foto real): a cabeça fica fora do quadro (de costas ainda saía com perfil, cabelo e nuca).
    const p = planoSemDna({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never, { preferencia: "eu" })!;
    const it1 = p.itens.find((x) => x.i === 1) as Extract<ItemPlano, { fonte: "gerar" }>;
    const prompt = montarPromptDna({ post: { gancho: "g", slides, formato: "carrossel", rede_principal: "instagram" }, brand: { nome: "C", dominio: "c", paleta: DEMOS[0].brand.paleta } } as never, it1, { estilo: "fotografia", cena: "Candid phone photo: x", origem: "ia" }, false);
    expect(prompt).toMatch(/head out of the frame/);
    expect(prompt).toMatch(/Never a profile, the back of a head, hair or a neck/);
  });
});

describe("amostra da Fase 3: nada de tela nem papel escrito na imagem", () => {
  it("o prompt da lâmina proíbe celular, notebook, planilha e maquininha; a direção não aceita cena com eles", async () => {
    const { SEM_TELAS_EN, lerCenas, montarPromptDna } = await import("@/lib/imagem/dna");
    const p = planoSemDna({ id: "p", gancho: slides[0].titulo, slides, template: "capa-gancho", formato: "carrossel", rede_principal: "instagram" } as never)!;
    const it1 = p.itens.find((x) => x.i === 1) as Extract<ItemPlano, { fonte: "gerar" }>;
    const prompt = montarPromptDna({ post: { gancho: "g", slides, formato: "carrossel", rede_principal: "instagram" }, brand: { nome: "C", dominio: "c", paleta: DEMOS[0].brand.paleta } } as never, it1, { estilo: "fotografia", cena: "Candid phone photo: x", origem: "ia" }, false);
    expect(prompt).toContain(SEM_TELAS_EN);
    const lidas = lerCenas(JSON.stringify({ cenas: [
      { i: 1, quem: "a shop owner seen from behind", onde: "a small optical shop counter in Betim", fazendo: "checking the card machine screen after a sale", luz: "afternoon light", angulo: "phone at chest height" },
      { i: 2, quem: "no one", onde: "a small optical shop counter in Betim", fazendo: "glasses lined up on a velvet tray waiting for customers", luz: "afternoon light", angulo: "phone held above" },
    ] }));
    expect([...lidas.keys()]).toEqual([2]);
  });
});

describe("amostra da Fase 3: cena do escritor com gente de frente na lâmina sem rosto", () => {
  it("vai para a direção (que escreve pela regra de gente); só mãos ou 'no people' servem", async () => {
    const { cenaDoSlide, temGenteDeFrente } = await import("@/lib/imagem/dna");
    const casal = { slides: [{ titulo: "a", texto: "b", cena: "Candid phone photo: a tired couple sitting on the steps of an apartment building in Maceió, afternoon light." }] };
    expect(cenaDoSlide(casal as never, 0, "sem-rosto")).toBeNull();
    expect(cenaDoSlide(casal as never, 0, "generica")).not.toBeNull();
    expect(temGenteDeFrente("hands of a woman folding a towel on a bed")).toBe(false);
    expect(temGenteDeFrente("an empty living room in Maceió, no people, morning light")).toBe(false);
    expect(temGenteDeFrente("a real estate agent and a young couple at a small table")).toBe(true);
  });
});

describe("amostra da Fase 3: objeto com dígitos não vai direto na foto", () => {
  it("a cena com calculadora vai para a direção; a mesa sem ela fica", async () => {
    const { objetosComTexto } = await import("@/lib/imagem/direcao");
    const { cenaDoSlide } = await import("@/lib/imagem/dna");
    expect(objetosComTexto("a mechanic's hands resting on a counter next to a calculator and loose sheets")).toContain("calculator");
    const cena = (c: string) => ({ slides: [{ titulo: "", texto: "", cena: c }] });
    expect(cenaDoSlide(cena("Candid phone photo: a mechanic's hands on a workshop counter next to a calculator. Light: dusk."), 0, "sem-rosto")).toBeNull();
    expect(cenaDoSlide(cena("Candid phone photo: a mechanic's hands on a workshop counter next to a greasy rag. Light: dusk."), 0, "sem-rosto")).not.toBeNull();
  });
});

describe("amostra da Fase 3: mão de pessoa não é rosto", () => {
  it("'Mãos de pessoas em close' e 'Mãos humanas visíveis' passam; rosto citado continua recusando", async () => {
    const { recusaVale } = await import("@/lib/imagem/conferir");
    expect(recusaVale("Mãos de pessoas em close visível na imagem")).toBe(false);
    expect(recusaVale("Mãos humanas visíveis em close no primeiro plano")).toBe(false);
    expect(recusaVale("Mãos de uma pessoa segurando a cuia")).toBe(false);
    expect(recusaVale("Mãos e braço humano em primeiro plano")).toBe(false);
    expect(recusaVale("Braços humanos apoiados no balcão")).toBe(false);
    expect(recusaVale("Mãos em close visível demais, além de rostos de pessoas parcialmente visíveis")).toBe(true);
    expect(recusaVale("Rosto humano em close (mão visível)")).toBe(true);
    expect(recusaVale("Mãos de pessoa e tela legível do celular")).toBe(true);
    expect(recusaVale("Pessoas com rostos visíveis em close")).toBe(true);
  });
});
