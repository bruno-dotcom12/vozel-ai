// Rodada 14: a cadeia do texto. Casamento com vários virais (principal + apoios), empréstimo só com o mesmo público,
// recusa e troca do fato, viral que exige o que a empresa não tem, o bloco VIRAL DE ORIGEM com a construção do gancho,
// o DNA por lâmina e o vídeo lido, quem assina, a chamada única e as hashtags. Sem IA paga.
import { describe, expect, it } from "vitest";
import type { PostGerado, Rede } from "@/lib/types";
import type { DnaVisual, VideoLido } from "@/lib/radar/dna-contrato";
import {
  apoiosDe,
  escolherOrigens,
  faltasDoViral,
  mesmoPublico,
  pedidosDeMaterial,
  viraisParaOLote,
  viralOrigemDe,
  type CandidatoOrigem,
  type ViralComReceita,
} from "@/lib/radar/origem";
import { blocoDaOrigem, construcaoDoGancho, pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { autorDoFounder } from "@/lib/motor/autor";
import { comChamadaDoMaterial } from "@/lib/motor/chamada-material";
import { legendasPorRede, MAX_HASHTAGS } from "@/lib/motor/saida";
import { marcasDaPeca } from "@/lib/qualidade/marcas-ia";
import { AGORA_R13, receita, viral } from "./fixtures-r13";

/** Rodada 15, volta 2 (decisão do Bruno): o material por comentário só no post salvável que a pauta marcou (pode_lista). */
const doMaterial = <T extends object>(p: T): T => ({ ...p, pode_lista: true });

const cand = (v: ReturnType<typeof viral>, extra: Partial<CandidatoOrigem> = {}) => ({ viral: v as ViralComReceita, emprestado: false, ...extra }) as CandidatoOrigem;
const comDor = (id: string, nicho: NonNullable<Parameters<typeof viral>[1]>["nicho"], dor: string, extra: Parameters<typeof viral>[1] = {}) => {
  const v = viral(id, { nicho, ...extra });
  return { ...v, porque: "", texto_gancho: dor, receita: { ...v.receita!, dor: { qual: dor, como_aparece: "na capa" } } } as ReturnType<typeof viral>;
};

const lamina = (n: number, extra: Partial<DnaVisual["laminas"][number]> = {}): DnaVisual["laminas"][number] => ({
  n,
  papel: n === 1 ? "capa" : "miolo",
  composicao: "texto-sobre-foto",
  texto: { posicao: "base", alinhamento: "esquerda", tamanho_titulo: "grande", palavras_titulo: 7, palavras_corpo: 18, caixa_alta: false, grifo: "marca-texto", onde_grifo: "o número" },
  imagem: { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo", ocupa: "cheia", descricao: "pessoa no balcão" },
  proporcao: "mais-imagem",
  funcao: `função ${n}`,
  texto_visivel: "",
  ...extra,
});
const dna = (n: number, exige: DnaVisual["exige"] = []): DnaVisual => ({
  versao: 1,
  quadro: "4:5",
  identidade: { cores: { fundo: "#111111", texto: "#ffffff", destaque: "#ffcc00", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: "sans-condensada", peso: "black" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas: Array.from({ length: n }, (_, k) => lamina(k + 1)),
  ritmo: "capa com foto e texto embaixo",
  exige,
});
const videoLido: VideoLido = {
  versao: 1,
  duracao_s: 42,
  transcricao: "Os otimistas morrem primeiro. Tem uma história de um almirante.",
  primeiros_3s: { fala: "Os otimistas morrem primeiro.", texto_tela: "", imagem: "homem falando para a câmera" },
  cena: "pessoa-falando-camera",
  cortes_por_10s: 2,
  texto_na_tela: { tem: true, estilo: "legenda palavra por palavra", grifa_palavra: true },
  tom: "firme",
  viradas: [{ s: 2, o_que: "afirmação contra a intuição" }, { s: 30, o_que: "a lição prática" }],
  por_que_segura: "quebra uma crença no primeiro segundo",
};

describe("empréstimo só com o mesmo público", () => {
  const perfil = { publico: "tutores de cachorro", dores: "cachorro estressado no banho, medo de deixar o pet com estranhos" };
  it("o viral que fala com quem vive a mesma dor serve; o do outro setor, não", () => {
    expect(mesmoPublico(perfil, comDor("a", "maternidade-infantil", "o tutor que tem medo de deixar o cachorro estressado") as ViralComReceita)).toBe(true);
    expect(mesmoPublico(perfil, comDor("b", "agro", "a safra de soja perdida no campo") as ViralComReceita)).toBe(false);
  });
  it("sem texto do público, não dá para julgar: vale", () => {
    expect(mesmoPublico({}, comDor("b", "agro", "a safra de soja perdida") as ViralComReceita)).toBe(true);
  });
  it("viraisParaOLote: com poucos modelos próprios (< 3), o formato não trava o empréstimo; o público trava", async () => {
    const radar = [
      comDor("meu", "pets", "cachorro estressado no banho", { formato: "carrossel" }),
      comDor("fora-formato", "servicos-locais", "tutor com medo do cachorro estressado", { formato: "imagem-unica" }),
      comDor("fora-publico", "agro", "a safra de soja", { formato: "carrossel" }),
    ];
    const buscar = async (f: { nicho?: string }) => radar.filter((v) => !f.nicho || v.nicho === f.nicho);
    const dnas = async (ids: string[]) => new Map(ids.map((id) => [id, { dna: dna(4), video: null, midia: null }] as const));
    const r = await viraisParaOLote("pets", { buscar: buscar as never, agora: AGORA_R13, perfil, dnas });
    const ids = r.posts.map((c) => c.viral.id);
    expect(ids).toContain("fora-formato");
    expect(ids).not.toContain("fora-publico");
  });
  it("viraisParaOLote: o emprestado precisa do mesmo público e de um formato que o nicho já usa; o DNA vem junto", async () => {
    const radar = [
      comDor("meu", "pets", "cachorro estressado no banho", { formato: "carrossel" }),
      comDor("meu-2", "pets", "cachorro que late no banho", { formato: "carrossel" }),
      comDor("meu-3", "pets", "gato que foge do banho", { formato: "carrossel" }),
      comDor("fora-ok", "servicos-locais", "tutor com medo de deixar o cachorro", { formato: "carrossel" }),
      comDor("fora-formato", "servicos-locais", "tutor com medo do cachorro estressado", { formato: "imagem-unica" }),
      comDor("fora-publico", "agro", "a safra de soja", { formato: "carrossel" }),
    ];
    const buscar = async (f: { nicho?: string }) => radar.filter((v) => !f.nicho || v.nicho === f.nicho);
    const dnas = async (ids: string[]) => new Map(ids.map((id) => [id, { dna: dna(4), video: null, midia: null }] as const));
    const r = await viraisParaOLote("pets", { buscar: buscar as never, agora: AGORA_R13, perfil, dnas });
    const ids = r.posts.map((c) => c.viral.id);
    expect(ids).toContain("meu");
    expect(ids).toContain("fora-ok");
    expect(ids).not.toContain("fora-formato");
    expect(ids).not.toContain("fora-publico");
    expect(r.posts.every((c) => c.dna?.laminas.length === 4)).toBe(true);
  });
});

describe("viral que exige o que a empresa não tem", () => {
  // Rodada 19: o rosto do founder não corta mais (tests/r19-viral-some.test.ts); a prova que a IA não pode fingir, sim.
  const exige = cand(viral("depoimento", { multiplo: 30 }), { dna: dna(3, ["foto-cliente"]) });
  const livre = cand(viral("texto", { multiplo: 5 }));
  const material = { fotosReais: 0, temNumero: true, bastidores: 0, tem: { "foto-cliente": false } };
  it("sai da escolha e vira pedido ao founder", () => {
    expect(faltasDoViral(exige, material)).toEqual(["foto-cliente"]);
    const [o] = escolherOrigens([exige, livre], 1, { material });
    expect(o!.viral.id).toBe("texto");
    expect(pedidosDeMaterial([exige, livre], material)[0]).toMatch(/foto real de um cliente/);
  });
  it("com a foto, o viral volta", () => {
    const [o] = escolherOrigens([exige, livre], 1, { material: { ...material, tem: { "foto-cliente": true } } });
    expect(o!.viral.id).toBe("depoimento");
  });
  it("sem o material conferido (tem ausente), não filtra (como na R13)", () => {
    expect(faltasDoViral(exige, { tem: undefined })).toEqual([]);
  });
});

describe("principal + apoios", () => {
  const p = cand(viral("p", { multiplo: 20, tipo: "pergunta" }));
  const a1 = cand(viral("a1", { multiplo: 9, tipo: "pergunta" }));
  const a2 = cand(viral("a2", { multiplo: 8, tipo: "pergunta" }));
  const outro = cand(viral("o", { formato: "imagem-unica", tipo: "numero" as never, laminas: 1 }));
  it("os apoios confirmam o padrão (mesmo formato e mesma abertura ou capa) e nunca são um principal do lote", () => {
    const ap = apoiosDe(p, [p, a1, a2, outro], new Set(["a2"]));
    expect(ap.map((c) => c.viral.id)).toEqual(["a1"]);
  });
  it("a escolha devolve o principal com 2 ou 3 apoios e o viral_origem leva apoio, DNA e vídeo", () => {
    const extras = Array.from({ length: 4 }, (_, i) => cand(viral(`x${i}`, { multiplo: 3, tipo: "pergunta" })));
    const [o] = escolherOrigens([{ ...p, dna: dna(6) }, ...extras], 1, { material: { fotosReais: 0, temNumero: true, bastidores: 0 } });
    expect(o!.apoios!.length).toBeGreaterThanOrEqual(2);
    expect(o!.apoios!.length).toBeLessThanOrEqual(3);
    const vo = viralOrigemDe({ ...o!, video: videoLido });
    expect(vo.apoio!.length).toBe(o!.apoios!.length);
    expect(vo.apoio![0].confirma).toMatch(/abre do mesmo jeito/);
    expect(vo.dna!.laminas).toHaveLength(6);
    expect(vo.video!.duracao_s).toBe(42);
  });
  it("a recusa do casamento tira o viral da vaga", () => {
    const [o] = escolherOrigens([p, a1], 1, { material: { fotosReais: 0, temNumero: true, bastidores: 0 }, excluir: [new Set(["p"])] });
    expect(o!.viral.id).toBe("a1");
  });
});

describe("o bloco VIRAL DE ORIGEM", () => {
  it("lê a construção do gancho: tamanho, pessoa, registro e alvo", () => {
    expect(construcaoDoGancho("Perder a renda do mês dói né influencer de tigrinho?")).toMatch(/pergunta direta.*"né"/);
    expect(construcaoDoGancho("Eu perdi meu emprego em 2022.")).toMatch(/primeira pessoa/);
    expect(construcaoDoGancho("Você sabe quanto cada venda custa?")).toMatch(/fala direto com quem lê/);
    expect(construcaoDoGancho("COMO EU CONSEGUI MEU EMPREGO NO CANADÁ?")).toMatch(/caixa alta/);
  });
  it("leva o molde com lacunas, a construção e, por lâmina, o desenho e o orçamento de palavras do DNA", () => {
    const b = blocoDaOrigem(cand(viral("v", { laminas: 4 }), { dna: dna(4) }), "post").join("\n");
    expect(b).toMatch(/construção do gancho: \d+ palavras/);
    expect(b).toMatch(/molde_gancho/);
    expect(b).toMatch(/texto por cima de uma foto; título até 7 palavras, texto até 18/);
    expect(b).toMatch(/grifo \(marca-texto\) em o número/);
    expect(b).toMatch(/texto cabe no desenho do viral/);
  });
  it("nunca passa a ponte em forma de pergunta nem a isca do convite", () => {
    const v = viral("v", { receita: { ...receita({ laminas: 4, convite: "comenta SIM" }) } });
    const b = blocoDaOrigem(cand(v), "post").join("\n");
    expect(b).not.toMatch(/termina com pergunta que a próxima responde/);
    expect(b).not.toMatch(/convite: "comenta SIM"/);
    expect(b).toMatch(/; sem convite/);
    expect(b).toMatch(/No máximo uma pergunta retórica na peça inteira/);
  });
  it("o DNA com mais lâminas que a receita manda (a análise antiga parava em 3)", () => {
    const b = blocoDaOrigem(cand(viral("v", { laminas: 3 }), { dna: dna(8) }), "post").join("\n");
    expect(b).toMatch(/8 lâminas, em ordem/);
    expect(b).toMatch(/até 8 lâminas \(no mínimo 5\)/);
  });
  it("traz o padrão comum com os apoios", () => {
    const b = blocoDaOrigem(cand(viral("v"), { apoios: [cand(viral("a1")), cand(viral("a2"))] }), "post").join("\n");
    expect(b).toMatch(/o padrão se repete em mais 2 virais \(3 de 3 abrem do mesmo jeito/);
  });
  it("no Reels, o roteiro parte da leitura do vídeo", () => {
    const b = blocoDaOrigem(cand(viral("r", { formato: "video", laminas: 4 }), { video: videoLido }), "roteiro").join("\n");
    expect(b).toMatch(/os 3 primeiros segundos do vídeo: fala "Os otimistas morrem primeiro\."/);
    expect(b).toMatch(/2 s: afirmação contra a intuição/);
    expect(b).toMatch(/por que segura: quebra uma crença/);
    expect(b).toMatch(/a fala do vídeo \(para ler o ritmo/);
    expect(b).toMatch(/as viradas nos mesmos pontos/);
  });
  it("print de tweet: registro de quem digita no celular, quem assina é a pessoa, sem hashtag", () => {
    const v = viral("t", { formato: "print-tweet" as never, layout: "print", laminas: 1 });
    const b = blocoDaOrigem(cand(v), "post", false, { template: "print-x", trilho: "founder" }).join("\n");
    expect(b).toMatch(/como alguém digitaria no celular/);
    expect(b).toMatch(/o founder, com o nome e o @ dele/);
    expect(b).toMatch(/sem hashtag/);
  });
});

describe("pedido do post sem exemplo de founder de teste", () => {
  it("o 'assunto' não traz mais os casos dos fictícios", async () => {
    const { DEMOS } = await import("@/lib/engine/demo");
    const { preferenciasSchema } = await import("@/lib/motor/contrato");
    const { montarContexto } = await import("@/lib/motor/contexto");
    const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
    const ctx = montarContexto(cora, preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"] }), {});
    const pedido = pedidoDoPost(pautaDoLote(ctx, 2), 0);
    expect(pedido).not.toMatch(/acidez do solo|data de moagem/);
  });
});

describe("quem fala assina", () => {
  it("o autor é a pessoa: nome, @ dela e a foto da conta (a real primeiro)", () => {
    const a = autorDoFounder({
      founder: { nome: "Rodrigo Teixeira", arroba: { instagram: "@rodrigo.cobra", linkedin: "", x: "" }, transcricao_audio: null, instagram: null },
      midias_founder: [
        { id: "ia1", pessoas: "founder", gerada_ia: true, descricao: "", ideia_de_post: "", serve_para: [] },
        { id: "real1", pessoas: "founder", descricao: "", ideia_de_post: "", serve_para: [] },
      ],
    });
    expect(a).toEqual({ nome: "Rodrigo Teixeira", arroba: "@rodrigo.cobra", foto: "midia:real1", selo: false });
  });
  it("sem @ real, só o nome (o código nunca monta @ do nome); sem nome, sem autor", () => {
    expect(autorDoFounder({ founder: { nome: "Dr. Augusto Linhares", arroba: { instagram: "", linkedin: "", x: "" }, transcricao_audio: null, instagram: null } })?.arroba).toBe("");
    expect(autorDoFounder({ founder: { nome: "", arroba: { instagram: "", linkedin: "", x: "" }, transcricao_audio: null, instagram: null } })).toBeNull();
  });
});

describe("uma chamada só", () => {
  const post = (extra: Partial<PostGerado> = {}): PostGerado => ({
    id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Três perguntas antes de assinar",
    slides: [
      { titulo: "Três perguntas antes de assinar", texto: "" },
      { titulo: "A cliente quase assinou", texto: "Faltava a certidão do imóvel." },
      { titulo: "O que conferir", texto: "", visual: { tipo: "checklist", itens: ["Matrícula", "Certidão", "IPTU"] } },
      { titulo: "Qual você esquece?", texto: "Escreva MATRÍCULA ou IPTU aqui embaixo." },
    ],
    legendas: { instagram: "Três perguntas antes de assinar.\n\nA cliente quase assinou sem a certidão.\n\nMarque aqui quem vai comprar imóvel.\n\nConta aqui nos comentários.\n\n#imoveis" } as Record<Rede, string>,
    hashtags: ["imoveis"], padrao_inspirador: "", por_que: "", trilho: "founder", gatilho_salvar: "checklist", assunto: "certidões do imóvel", ...extra,
  });
  it("a chamada do material troca todo pedido de ação (legenda e último slide), nunca soma", () => {
    const p = comChamadaDoMaterial(doMaterial(post()));
    const leg = p.legendas.instagram;
    expect(leg).not.toMatch(/Marque aqui|Conta aqui/);
    expect(leg.match(/Comenta /g)).toHaveLength(1);
    expect(leg).toMatch(/A cliente quase assinou/);
    expect(p.slides.at(-1)!.texto).toMatch(/Comenta \S+ que eu te mando o PDF\.$/);
    expect(p.slides.at(-1)!.texto).not.toMatch(/Escreva/);
    expect(marcasDaPeca({ gancho: p.gancho, laminas: p.slides, legenda: leg }).some((m) => m.marca === "chamada-dupla")).toBe(false);
  });
  it("post que não salva por item não promete PDF", () => {
    const p = post({ gatilho_salvar: "nenhum" });
    expect(comChamadaDoMaterial(p)).toBe(p);
  });
  it("hashtags: no máximo 3 na legenda", () => {
    expect(MAX_HASHTAGS).toBe(3);
    const l = legendasPorRede("instagram", "Texto.\n\n#a #b", "Texto.", ["um", "dois", "tres", "quatro", "cinco"]);
    expect(l.instagram).toBe("Texto.\n\n#um #dois #tres");
  });
});
