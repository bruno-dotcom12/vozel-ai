import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { lerAnaliseMidia, recorteUtil, textoDoEmbedding } from "@/lib/midias/analise";
import { focoDoRecorte, idDoSrcMidia, marcaDeOutraEmpresa, midiaParaCapaAutomatica, midiaUsavel, pessoasDaMidia, type AnaliseMidia, type MidiaGuardada } from "@/lib/midias/contrato";
import { escolherMidias, midiasParaContexto, type PostParaFoto } from "@/lib/midias/escolha";
import { dHash, DISTANCIA_MESMA_FOTO, distanciaDhash, formatoDaImagem, prepararImagem, recortarImagem } from "@/lib/midias/imagem";
import { ideiaCitaAConta } from "@/lib/midias/analise";
import { nomeBase } from "@/lib/midias/contrato";
import { imagensDoHtml, maiorDoSrcset } from "@/lib/midias/importar";
import { corpoEmClose, montarPromptImagem, SISTEMA_DIRECAO } from "@/lib/imagem/direcao";

// As 3 fotos reais do founder ficam fora do git (validacao/fotos-founder): os testes que dependem delas só rodam
// na máquina que as tem.
const PASTA_FOTOS = path.join(process.cwd(), "validacao/fotos-founder");
const fotosReais = existsSync(PASTA_FOTOS) ? readdirSync(PASTA_FOTOS).filter((f) => /\.(png|jpe?g|heic|webp)$/i.test(f)).map((f) => path.join(PASTA_FOTOS, f)) : [];

const analise = (x: Partial<AnaliseMidia> = {}): AnaliseMidia => ({
  pessoas: "desconhecido", quantas_pessoas: 1, ambiente: "estúdio", marca_visivel: false, clima: "alegre",
  descricao: "Retrato de uma mulher sorrindo em estúdio.", rosto: { x: 0.3, y: 0.1, w: 0.4, h: 0.3 }, foco: { x: 0.5, y: 0.25 },
  serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "Um post de apresentação.", ...x,
});
let seq = 0;
const midia = (x: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(++seq).padStart(12, "0")}`, origem: "upload", caminho: "midias/w/x.jpg", url_origem: null,
  largura: 1000, altura: 1500, status: "analisada", erro: null, analise: analise(), marcacao: null, usada_em: 0, ultimo_uso: null,
  criado_em: new Date().toISOString(), ...x,
});

describe("recorte pelo rosto (focoDoRecorte)", () => {
  /** Janela visível (fração da imagem) para um object-position. */
  const janela = (img: { w: number; h: number }, caixa: { w: number; h: number }, p: { x: number; y: number }) => {
    const e = Math.max(caixa.w / img.w, caixa.h / img.h);
    const jw = Math.min(1, caixa.w / e / img.w), jh = Math.min(1, caixa.h / e / img.h);
    return { x0: p.x * (1 - jw), x1: p.x * (1 - jw) + jw, y0: p.y * (1 - jh), y1: p.y * (1 - jh) + jh };
  };

  it("retrato numa faixa larga: o rosto inteiro fica dentro, com folga em cima", () => {
    const img = { w: 700, h: 950 };
    const rosto = { x: 0.3, y: 0.1, w: 0.35, h: 0.3 };
    for (const caixa of [{ w: 1080, h: 675 }, { w: 1080, h: 567 }, { w: 1080, h: 1350 }, { w: 1080, h: 1080 }]) {
      const j = janela(img, caixa, focoDoRecorte(img, { rosto, foco: { x: 0.475, y: 0.25 } }, caixa));
      expect(j.y0).toBeLessThanOrEqual(0.1);
      expect(j.y1).toBeGreaterThanOrEqual(0.4);
      expect(j.x0).toBeLessThanOrEqual(0.3);
      expect(j.x1).toBeGreaterThanOrEqual(0.65);
    }
  });

  it("rosto maior que a janela: fica o topo da cabeça, nunca o queixo sem a testa", () => {
    const img = { w: 500, h: 1000 };
    const p = focoDoRecorte(img, { rosto: { x: 0.2, y: 0.2, w: 0.6, h: 0.4 }, foco: { x: 0.5, y: 0.4 } }, { w: 1080, h: 400 });
    const j = janela(img, { w: 1080, h: 400 }, p);
    expect(j.y0).toBeLessThanOrEqual(0.2);
  });

  it("sem rosto, centra no foco; sem análise, no meio", () => {
    expect(focoDoRecorte({ w: 1000, h: 1000 }, { rosto: null, foco: { x: 0.5, y: 0.5 } }, { w: 1000, h: 500 })).toEqual({ x: 0.5, y: 0.5 });
    const p = focoDoRecorte({ w: 1000, h: 2000 }, { rosto: null, foco: { x: 0.5, y: 0.1 } }, { w: 1000, h: 500 });
    expect(p.y).toBe(0);
    expect(focoDoRecorte({ w: 0, h: 0 }, null, { w: 1, h: 1 })).toEqual({ x: 0.5, y: 0.5 });
  });

  it("idDoSrcMidia só aceita midia:<uuid>", () => {
    expect(idDoSrcMidia("midia:aaaaaaaa-aaaa-4aaa-8aaa-000000000001")).toBe("aaaaaaaa-aaaa-4aaa-8aaa-000000000001");
    expect(idDoSrcMidia("https://x/y.jpg")).toBeNull();
    expect(idDoSrcMidia("midia:../../x")).toBeNull();
  });
});

describe("leitura da análise por visão", () => {
  const bruto = (x: Record<string, unknown> = {}) => ({
    area_util: null, pessoas: "desconhecido", mesma_pessoa_da_referencia: null, quantas_pessoas: 1, ambiente: "evento", marca_visivel: true,
    clima: "alegre", descricao: "Mulher sorrindo segurando uma caneca da marca.", rosto: { x: 0.3, y: 0.05, w: 0.4, h: 0.3 }, foco: { x: 0.5, y: 0.2 },
    serve_para: ["capa", "bastidor", "inventado"], qualidade: 4, texto_na_imagem: "entre NOZ", ideia_de_post: "Bastidor do dia a dia.", ...x,
  });

  it("founder automático só em upload, com referência e 'mesma' pessoa com confiança alta; na dúvida, desconhecido", () => {
    const ler = (comparacao: unknown, op: { temReferencia: boolean; origem: string }) => lerAnaliseMidia(bruto({ comparacao }), op)!.analise.pessoas;
    const mesmaAlta = { veredito: "mesma", confianca: "alta", motivo: "traços iguais" };
    expect(lerAnaliseMidia(bruto({ pessoas: "founder" }), { temReferencia: false, origem: "upload" })!.analise.pessoas).toBe("desconhecido");
    expect(ler(mesmaAlta, { temReferencia: false, origem: "upload" })).toBe("desconhecido");
    expect(ler(mesmaAlta, { temReferencia: true, origem: "upload" })).toBe("founder");
    expect(ler({ veredito: "mesma", confianca: "media" }, { temReferencia: true, origem: "upload" })).toBe("desconhecido");
    expect(ler({ veredito: "incerto", confianca: "alta" }, { temReferencia: true, origem: "upload" })).toBe("desconhecido");
    expect(ler({ veredito: "outra", confianca: "alta" }, { temReferencia: true, origem: "upload" })).toBe("desconhecido");
    expect(ler(true, { temReferencia: true, origem: "upload" })).toBe("desconhecido");
    // O bug do ponta a ponta: foto do site (outra pessoa, com caneca) nunca vira founder sozinha.
    expect(ler(mesmaAlta, { temReferencia: true, origem: "site" })).toBe("desconhecido");
    expect(ler(mesmaAlta, { temReferencia: true, origem: "instagram" })).toBe("desconhecido");
  });

  it("foto do site ou do Instagram com leitura antiga de founder conta como desconhecido; marcação da pessoa vale", () => {
    const antiga = analise({ pessoas: "founder" });
    expect(pessoasDaMidia({ analise: antiga, marcacao: null, origem: "site" })).toBe("desconhecido");
    expect(pessoasDaMidia({ analise: antiga, marcacao: null, origem: "instagram" })).toBe("desconhecido");
    expect(pessoasDaMidia({ analise: antiga, marcacao: null, origem: "upload" })).toBe("founder");
    expect(pessoasDaMidia({ analise: antiga, marcacao: "founder", origem: "site" })).toBe("founder");
  });

  it("cabeça medida na grade vira a caixa do rosto e vale mais que uma caixa solta", () => {
    const l = lerAnaliseMidia(bruto({ cabeca: { topo: 0.05, queixo: 0.35, esquerda: 0.3, direita: 0.7 }, rosto: { x: 0, y: 0.5, w: 0.1, h: 0.1 }, foco: undefined }), { temReferencia: false, origem: "upload" })!;
    expect(l.analise.rosto).toEqual({ x: 0.3, y: 0.05, w: 0.4, h: 0.3 });
    expect(l.analise.foco).toEqual({ x: 0.5, y: 0.2 });
    // Queixo acima do topo: marcos trocados, não valem.
    expect(lerAnaliseMidia(bruto({ cabeca: { topo: 0.4, queixo: 0.1, esquerda: 0.3, direita: 0.7 } }), { temReferencia: false, origem: "upload" })!.analise.rosto).toEqual({ x: 0.3, y: 0.05, w: 0.4, h: 0.3 });
  });

  it("serve_para só com valores conhecidos; campo ruim vira padrão; sem descrição, nada", () => {
    const l = lerAnaliseMidia(bruto({ qualidade: "ótima", ambiente: 3 }), { temReferencia: false, origem: "upload" })!;
    expect(l.analise.serve_para).toEqual(["capa", "bastidor"]);
    expect(l.analise.qualidade).toBe(3);
    expect(l.analise.ambiente).toBe("");
    expect(lerAnaliseMidia(bruto({ descricao: "" }), { temReferencia: false, origem: "upload" })).toBeNull();
    expect(lerAnaliseMidia("texto", { temReferencia: false, origem: "upload" })).toBeNull();
  });

  it("captura de tela: recorta a interface e passa rosto e foco para as coordenadas da foto", () => {
    const l = lerAnaliseMidia(bruto({ area_util: { x: 0, y: 0.1, w: 1, h: 0.8 }, rosto: { x: 0.3, y: 0.2, w: 0.4, h: 0.2 } }), { temReferencia: false, origem: "upload" })!;
    expect(l.recorte).not.toBeNull();
    const r = l.recorte!;
    expect(r.y).toBeCloseTo(0.11, 2);
    expect(l.analise.rosto!.y).toBeCloseTo((0.2 - r.y) / r.h, 2);
    expect(l.analise.foco.y).toBeCloseTo(l.analise.rosto!.y + l.analise.rosto!.h / 2, 2);
  });

  it("recorte pequeno demais ou exagerado é ignorado", () => {
    expect(recorteUtil({ x: 0.01, y: 0.01, w: 0.98, h: 0.98 })).toBeNull();
    expect(recorteUtil({ x: 0, y: 0, w: 0.2, h: 0.2 })).toBeNull();
    expect(recorteUtil(null)).toBeNull();
    expect(recorteUtil({ x: 0, y: 0.08, w: 1, h: 0.85 })).not.toBeNull();
  });

  it("texto do embedding junta descrição, ideia, ambiente e uso", () => {
    const t = textoDoEmbedding(analise({ texto_na_imagem: "NOZ" }));
    expect(t).toContain("Retrato de uma mulher");
    expect(t).toContain("Serve para: capa");
    expect(t).toContain("Texto na foto: NOZ");
  });
});

describe("escolha da foto de cada post", () => {
  const posts: PostParaFoto[] = [
    { id: "p1", template: "capa-gancho", trilho: "founder" },
    { id: "p2", template: "capa-gancho", trilho: "empresa" },
    { id: "p3", template: "lista", trilho: "founder" },
    { id: "p4", template: "citacao", trilho: "founder" },
  ];

  it("vale a escolha do modelo quando a foto foi no CONTEXTO; a mesma foto não repete", () => {
    const a = midia(), b = midia();
    const escolha = escolherMidias([{ ...posts[0], midia_id: a.id }, { ...posts[1], midia_id: a.id }], [a, b], null, new Set([a.id]));
    expect(escolha.get("p1")?.id).toBe(a.id);
    expect(escolha.has("p2")).toBe(false);
    // Foto que não foi no CONTEXTO: o modelo inventou o id.
    expect(escolherMidias([{ ...posts[0], midia_id: b.id }], [a, b], null, new Set([a.id])).size).toBe(0);
  });

  it("pelo embedding: melhor par primeiro, limiar, e foto do founder no trilho founder", () => {
    const founder = midia({ marcacao: "founder" });
    const produto = midia({ analise: analise({ pessoas: "nenhuma", rosto: null }) });
    const sim = new Map([
      ["p1", new Map([[founder.id, 0.45], [produto.id, 0.47]])],
      ["p2", new Map([[founder.id, 0.46], [produto.id, 0.5]])],
      ["p4", new Map([[founder.id, 0.2], [produto.id, 0.2]])],
    ]);
    const e = escolherMidias(posts, [founder, produto], sim);
    expect(e.get("p1")?.id).toBe(founder.id);
    expect(e.get("p2")?.id).toBe(produto.id);
    expect(e.has("p3")).toBe(false); // lista não desenha foto
    expect(e.has("p4")).toBe(false); // abaixo do limiar
  });

  it("não usa foto com qualidade baixa, marcada como não usar ou ainda sem análise", () => {
    const ruins = [midia({ analise: analise({ qualidade: 2 }) }), midia({ marcacao: "nao_usar" }), midia({ status: "pendente", analise: null })];
    const sim = new Map([["p1", new Map(ruins.map((m) => [m.id, 0.9]))]]);
    expect(escolherMidias(posts, ruins, sim).size).toBe(0);
    expect(ruins.some(midiaUsavel)).toBe(false);
  });

  it("sem embedding, só o trilho founder recebe foto confirmada do founder, a melhor primeiro", () => {
    const boa = midia({ marcacao: "founder", analise: analise({ qualidade: 5 }) });
    const media = midia({ analise: analise({ pessoas: "founder", qualidade: 3 }) });
    const outra = midia();
    const e = escolherMidias(posts, [media, outra, boa], null);
    expect(e.get("p1")?.id).toBe(boa.id);
    expect(e.get("p4")?.id).toBe(media.id);
    expect(e.has("p2")).toBe(false);
  });

  it("CONTEXTO: até 8, founder primeiro, sem as inutilizáveis", () => {
    const lista = [...Array.from({ length: 9 }, () => midia({ origem: "site" })), midia({ marcacao: "founder" }), midia({ marcacao: "nao_usar" })];
    const ctx = midiasParaContexto(lista);
    expect(ctx).toHaveLength(8);
    expect(pessoasDaMidia(ctx[0])).toBe("founder");
    expect(ctx.some((m) => m.marcacao === "nao_usar")).toBe(false);
  });
});

describe("auditoria 10 a 12: assunto, negócio e marca", () => {
  it("marca de outra empresa: NOZ numa conta do Método Claro é de fora; a da própria conta não", () => {
    expect(marcaDeOutraEmpresa(["entre NOZ", "NOZ"], ["Método Claro"])).toBe("entre NOZ");
    expect(marcaDeOutraEmpresa(["MÉTODO CLARO"], ["Método Claro"])).toBeNull();
    expect(marcaDeOutraEmpresa(["metodoclaro"], ["Método Claro", "metodo-claro"])).toBeNull();
    expect(marcaDeOutraEmpresa(["NOZ"], [])).toBeNull(); // sem nome da conta não dá para comparar
    expect(marcaDeOutraEmpresa([], ["Método Claro"])).toBeNull();
  });

  it("a leitura grava marcas, cena e a marca de fora comparando com a conta", () => {
    const bruto = { pessoas: "desconhecido", quantas_pessoas: 1, descricao: "Mulher com caneca da NOZ.", marcas: ["entre NOZ", " "], cena: "negocio", qualidade: 4 };
    const l = lerAnaliseMidia(bruto, { temReferencia: false, origem: "upload", nomesDaConta: ["Método Claro"] })!;
    expect(l.analise).toMatchObject({ marcas: ["entre NOZ"], cena: "negocio", marca_outra: "entre NOZ" });
    expect(lerAnaliseMidia({ ...bruto, cena: "férias" }, { temReferencia: false, origem: "upload" })!.analise.cena).toBeUndefined();
  });

  it("foto com marca de fora não vai sozinha para a capa, a não ser que a pessoa libere; no editor continua usável", () => {
    const comMarca = midia({ analise: analise({ marca_outra: "NOZ", marcas: ["NOZ"] }) });
    expect(midiaUsavel(comMarca)).toBe(true);
    expect(midiaParaCapaAutomatica(comMarca)).toBe(false);
    expect(midiaParaCapaAutomatica(midia({ analise: analise({ marca_outra: "NOZ", marca_liberada: true }) }))).toBe(true);
    const sim = new Map([["p1", new Map([[comMarca.id, 0.9]])]]);
    expect(escolherMidias([{ id: "p1", template: "capa-gancho", trilho: "founder", midia_id: comMarca.id }], [comMarca], sim, new Set([comMarca.id])).size).toBe(0);
    expect(midiasParaContexto([comMarca])).toHaveLength(0);
  });

  it("foto de viagem não vai para post de negócio, nem escolhida pelo modelo; vai para bastidor", () => {
    const viagem = midia({ marcacao: "founder", analise: analise({ cena: "pessoal", descricao: "Mulher de óculos escuros em ruínas históricas." }) });
    const negocio = { id: "p1", template: "capa-gancho" as const, trilho: "founder" as const, midia_id: viagem.id };
    expect(escolherMidias([negocio], [viagem], null, new Set([viagem.id])).size).toBe(0);
    expect(escolherMidias([{ ...negocio, midia_id: undefined }], [viagem], new Map([["p1", new Map([[viagem.id, 0.6]])]])).size).toBe(0);
    expect(escolherMidias([{ ...negocio, midia_id: undefined }], [viagem], null).size).toBe(0);
    const bastidor = { id: "p2", template: "bastidor" as const, trilho: "founder" as const, midia_id: viagem.id };
    expect(escolherMidias([bastidor], [viagem], null, new Set([viagem.id])).get("p2")?.id).toBe(viagem.id);
  });

  it("escolha do modelo com assunto claramente diferente (abaixo do piso) é descartada", () => {
    const m = midia();
    const post = { id: "p1", template: "capa-gancho" as const, trilho: "founder" as const, midia_id: m.id };
    expect(escolherMidias([post], [m], new Map([["p1", new Map([[m.id, 0.1]])]]), new Set([m.id])).size).toBe(0);
    expect(escolherMidias([post], [m], new Map([["p1", new Map([[m.id, 0.2]])]]), new Set([m.id])).size).toBe(1);
  });
});

describe("auditoria 17 e 19: mesma foto e ideia com marca de fora", () => {
  /** Foto sintética com formas: gradiente e retângulos, para o dHash ter o que medir. */
  const sintetica = (cor: string, x: number) => sharp({ create: { width: 900, height: 1200, channels: 3, background: "#dddddd" } })
    .composite([{ input: Buffer.from(`<svg width="900" height="1200"><rect x="${x}" y="100" width="300" height="500" fill="${cor}"/><circle cx="600" cy="900" r="180" fill="#222"/></svg>`) }])
    .png().toBuffer();

  it("dHash: a mesma foto reduzida e em JPEG fica perto; outra foto fica longe", async () => {
    const a = await sintetica("#c0392b", 80);
    const reduzida = await sharp(a).resize({ width: 400 }).jpeg({ quality: 70 }).toBuffer();
    const outra = await sintetica("#2980b9", 520);
    expect(distanciaDhash(await dHash(a), await dHash(reduzida))).toBeLessThanOrEqual(DISTANCIA_MESMA_FOTO);
    expect(distanciaDhash(await dHash(a), await dHash(outra))).toBeGreaterThan(DISTANCIA_MESMA_FOTO);
    expect(distanciaDhash("ffffffffffffffff", "0000000000000000")).toBe(64);
    expect((await prepararImagem(a)).dhash).toMatch(/^[0-9a-f]{16}$/);
  });

  it.skipIf(!fotosReais.length)("fotos reais: cada uma reconhece a própria versão reduzida pelo navegador e não se confunde com as outras", async () => {
    const hashes = await Promise.all(fotosReais.map(async (f) => (await prepararImagem(readFileSync(f))).dhash));
    for (const [i, f] of fotosReais.entries()) {
      const reduzida = await sharp(readFileSync(f)).resize({ width: 300 }).jpeg({ quality: 75 }).toBuffer();
      const h = (await prepararImagem(reduzida)).dhash;
      expect(distanciaDhash(hashes[i], h)).toBeLessThanOrEqual(DISTANCIA_MESMA_FOTO);
      for (const [j, outro] of hashes.entries()) if (j !== i) expect(distanciaDhash(outro, h)).toBeGreaterThan(DISTANCIA_MESMA_FOTO);
    }
  });

  it("nome da conta sem domínio e ideia que atribui a foto à conta", () => {
    expect(nomeBase("metodo-claro.com")).toBe("metodoclaro");
    expect(nomeBase("https://www.metodo-claro.com.br/sobre")).toBe("metodoclaro");
    expect(ideiaCitaAConta("Dia de trabalho na Método Claro", ["metodo-claro.com"])).toBe(true);
    expect(ideiaCitaAConta("Pausa para o café entre um atendimento e outro", ["metodo-claro.com"])).toBe(false);
    expect(marcaDeOutraEmpresa(["Método Claro"], ["metodo-claro.com"])).toBeNull();
  });

  it("com marca de outra empresa, a ideia que diz que a foto é da conta sai; sem marca de fora, fica", () => {
    const bruto = { pessoas: "desconhecido", quantas_pessoas: 1, descricao: "Mulher com caneca.", qualidade: 4, marcas: ["entre NOZ"], ideia_de_post: "Dia de trabalho na Método Claro: rotina da equipe." };
    const op = { temReferencia: false, origem: "upload", nomesDaConta: ["metodo-claro.com"] };
    expect(lerAnaliseMidia(bruto, op)!.analise).toMatchObject({ marca_outra: "entre NOZ", ideia_de_post: "" });
    expect(lerAnaliseMidia({ ...bruto, marcas: [] }, op)!.analise.ideia_de_post).toBe("Dia de trabalho na Método Claro: rotina da equipe.");
  });
});

describe("imagens do site", () => {
  it("og:image primeiro, srcset pelo maior, sem ícone, logo, svg e imagem pequena", () => {
    const html = `<html><head><meta property="og:image" content="/img/capa.jpg"></head><body>
      <img src="/logo.png"><img src="/icons/whats.svg"><img src="/foto-equipe.jpg" width="1200">
      <img src="/mini.jpg" width="80" height="80"><img srcset="/a-480.jpg 480w, /a-1600.jpg 1600w">
      <img data-src="https://cdn.site.com/evento.webp"><img src="data:image/png;base64,xx"><img src="/foto-equipe.jpg"></body></html>`;
    expect(imagensDoHtml(html, "https://site.com.br/")).toEqual([
      "https://site.com.br/img/capa.jpg",
      "https://site.com.br/foto-equipe.jpg",
      "https://site.com.br/a-1600.jpg",
      "https://cdn.site.com/evento.webp",
    ]);
    expect(maiorDoSrcset("a.jpg 1x, b.jpg 2x")).toBe("b.jpg");
  });
});

describe("tratamento da imagem", () => {
  it("formato pelos bytes, não pelo nome", async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#f00" } }).png().toBuffer();
    expect(formatoDaImagem(png)).toBe("png");
    expect(formatoDaImagem(Buffer.from("GIF89a-------"))).toBeNull();
  });

  it("PNG vira JPEG com lado maior até 2048, sem metadados; pequena e ilegível são recusadas", async () => {
    const grande = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: "#3366aa" } })
      .withMetadata({ exif: { IFD0: { Copyright: "gps-teste" } } }).png().toBuffer();
    const p = await prepararImagem(grande);
    expect(formatoDaImagem(p.bytes)).toBe("jpeg");
    expect([p.largura, p.altura]).toEqual([2048, 1024]);
    expect((await sharp(p.bytes).metadata()).exif).toBeUndefined();
    expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
    const pequena = await sharp({ create: { width: 120, height: 120, channels: 3, background: "#000" } }).jpeg().toBuffer();
    await expect(prepararImagem(pequena)).rejects.toMatchObject({ codigo: "pequena" });
    await expect(prepararImagem(Buffer.from("isto não é imagem nenhuma"))).rejects.toMatchObject({ codigo: "formato" });
  });

  it("grade de medida: mesma imagem, com as linhas por cima", async () => {
    const { comGrade } = await import("@/lib/midias/imagem");
    const img = await sharp({ create: { width: 400, height: 800, channels: 3, background: "#000" } }).jpeg().toBuffer();
    const g = await comGrade(img);
    const meta = await sharp(g).metadata();
    expect([meta.width, meta.height]).toEqual([400, 800]);
    const { data } = await sharp(g).extract({ left: 40, top: 400, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(data[1]).toBeGreaterThan(100); // linha ciano em x = 10%
  });

  it("recorte devolve o pedaço pedido", async () => {
    const img = await sharp({ create: { width: 1000, height: 2000, channels: 3, background: "#fff" } }).jpeg().toBuffer();
    const r = await recortarImagem(img, { x: 0, y: 0.1, w: 1, h: 0.8 });
    expect([r.largura, r.altura]).toEqual([1000, 1600]);
  });

  it.skipIf(!fotosReais.length)("as fotos reais do founder (capturas de tela) viram JPEG", async () => {
    for (const f of fotosReais) {
      const p = await prepararImagem(readFileSync(f));
      expect(formatoDaImagem(p.bytes)).toBe("jpeg");
      expect(Math.min(p.largura, p.altura)).toBeGreaterThan(400);
    }
  });
});

describe("capa por IA nunca pede rosto de pessoa real", () => {
  it("a regra está na direção e no prompt final", () => {
    expect(SISTEMA_DIRECAO).toMatch(/Proibido pedir o rosto, a aparência ou um retrato de uma pessoa real/);
    const prompt = montarPromptImagem(
      { post: { id: "x", gancho: "g", slides: [], formato: "carrossel", rede_principal: "instagram", template: "capa-gancho" }, brand: { nome: "N", dominio: "n.com", paleta: { primaria: "#112233", secundaria: "#445566", destaque: "#778899", fundo: "#ffffff", texto: "#000000" } } },
      { estilo: "fotografia", cena: "A mug on a desk.", origem: "ia" },
    );
    expect(prompt).toMatch(/never depict, imitate or resemble a specific real person/);
  });

  it("cena que cita o founder ou alguém parecido volta para ser reescrita", () => {
    expect(corpoEmClose("A woman resembling the founder holding a mug")).toEqual(expect.arrayContaining(["resembling", "founder"]));
    expect(corpoEmClose("A seamless blue backdrop with a ceramic mug")).toEqual([]);
  });
});
