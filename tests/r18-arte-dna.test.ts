// Rodada 18 (Vitral, pedido-arte-notas-vitral.md): as notas de arte no caminho do DNA (a arte que segue o viral de origem), por
// princípio. A chamada final que pede o direct mostra o @ da página (nota do Bruno no pets); a lista de poucos itens enche o
// espaço com letra maior, sem sobrar o terço de baixo vazio (pets 7, letra em 32 px e espaço em branco). Sem IA.
import { describe, expect, it } from "vitest";
import type { DnaVisual, LaminaDna } from "@/lib/radar/dna-contrato";
import { diagramaDaLamina } from "@/lib/render/pecas/lamina";
import type { Diagrama, TextoDesenho } from "@/lib/render/pecas/diagrama";
import { plantaDoPost, type MarcaDaPlanta, type PostDaPlanta } from "@/lib/render/planta";

const marca: MarcaDaPlanta = { nome: "Creche Cão Feliz", paleta: { primaria: "#2f6f5e", secundaria: "#f2a541", destaque: "#2f6f5e", fundo: "#faf6ec", texto: "#16130f" }, fontes: { titulo: "Montserrat", corpo: "Inter" }, arroba: "@crechecaofeliz" };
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
const dnaBase = (laminas: LaminaDna[], extra: Partial<DnaVisual> = {}): DnaVisual => ({
  versao: 1,
  quadro: "1:1",
  identidade: { cores: { fundo: "#faf6ec", texto: "#16130f", destaque: "#2f6f5e", apoio: "#16130f" }, tom_fundo: "claro", cores_fortes: 1, fonte_titulo: { estilo: "sans-geometrica", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "lisa" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas,
  ritmo: "",
  exige: [],
  ...extra,
});
const post = (slides: { titulo: string; texto: string; visual?: unknown }[], dna: DnaVisual): PostDaPlanta =>
  ({ template: "capa-gancho", gancho: slides[0]?.titulo ?? "", slides, rede_principal: "instagram", viral_origem: { id: "v1", capa: {}, dna } as unknown as PostDaPlanta["viral_origem"] }) as PostDaPlanta;
const textos = (d: Diagrama) => d.elementos.filter((e): e is TextoDesenho => e.tipo === "texto" && e.paragrafos.some((p) => p.trim()));
const desenhar = (p: PostDaPlanta, dna: DnaVisual, i: number, w = 1080, h = 1080) => diagramaDaLamina(plantaDoPost(p, dna, marca), i, w, h, { tem: () => false });

describe("chamada final pelo DNA: o convite ao direct leva o @ da página", () => {
  const dna = dnaBase([lamina(1, "capa", "so-texto"), lamina(2, "fecho", "so-texto")]);
  const comFecho = (titulo: string, texto: string) => post([{ titulo: "Medo de briga", texto: "Tudo começou com um labrador." }, { titulo, texto }], dna);

  it("o texto chama no direct e a moldura do viral não tem rodapé: o @ entra no rodapé da lâmina", () => {
    const p = comFecho("Medo de briga", "Me chama no direct, conto como seria o grupo do seu cachorro.");
    const arroba = textos(desenhar(p, dna, 1)).filter((t) => t.campo === "arroba");
    expect(arroba.map((t) => t.paragrafos.join(" "))).toEqual(["@crechecaofeliz"]);
  });

  it("o @ do convite é a ação da lâmina: letra de 44 px ou mais em 1080, não o rodapé miúdo de sempre", () => {
    const p = comFecho("Medo de briga", "Me chama no direct, conto como seria o grupo do seu cachorro.");
    const [arroba] = textos(desenhar(p, dna, 1)).filter((t) => t.campo === "arroba");
    expect(arroba.fs).toBeGreaterThanOrEqual(44);
  });

  it("o @ do rodapé que o viral já tem (sem convite) segue do tamanho de sempre", () => {
    const comRodape = dnaBase([lamina(1, "capa", "so-texto"), lamina(2, "fecho", "so-texto")], { moldura: { cabecalho: "nenhum", rodape: "arroba", seta_deslize: false, numeracao: false, borda: "nenhuma" } });
    const p = post([{ titulo: "Capa", texto: "Texto." }, { titulo: "Fim", texto: "Pergunte à creche como ela separa os grupos." }], comRodape);
    const [arroba] = textos(desenhar(p, comRodape, 1)).filter((t) => t.campo === "arroba");
    expect(arroba.fs).toBeLessThanOrEqual(32);
  });

  it("o texto não pede mensagem: sem rodapé, como o viral (nada é acrescentado)", () => {
    const p = comFecho("Medo de briga", "Pergunte à creche como ela separa os grupos.");
    expect(textos(desenhar(p, dna, 1)).filter((t) => t.campo === "arroba")).toEqual([]);
  });

  it("só a chamada final: o convite numa lâmina do meio não ganha o @", () => {
    const meio = dnaBase([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "so-texto"), lamina(3, "fecho", "so-texto")]);
    const p = post([{ titulo: "Capa", texto: "Texto." }, { titulo: "Meio", texto: "Me chama no direct se ficou com dúvida." }, { titulo: "Fim", texto: "Pergunte à creche." }], meio);
    expect(textos(desenhar(p, meio, 1)).filter((t) => t.campo === "arroba")).toEqual([]);
  });
});

describe("lista de poucos itens enche o espaço: letra maior, sem o terço de baixo vazio", () => {
  const dna = dnaBase([lamina(1, "capa", "so-texto"), lamina(2, "miolo", "lista")]);
  const itens = ["Como vocês separam os grupos?", "Quantos cachorros cada monitor cuida?", "Tem dia de avaliação, quando a equipe observa o cachorro antes de escolher o grupo?"];
  const p = post([{ titulo: "Capa", texto: "Texto." }, { titulo: "Pergunte à creche:", texto: "“Como vocês separam os grupos e quantos cachorros cada monitor cuida?”", visual: { tipo: "checklist", itens } }], dna);

  it("os itens saem com letra de corpo legível (44 ou mais em 1080), a mesma nos três", () => {
    const fs = textos(desenhar(p, dna, 1)).filter((t) => t.campo === "item" && t.paragrafos.join(" ").length > 3).map((t) => t.fs);
    expect(fs).toHaveLength(3);
    expect(Math.min(...fs)).toBeGreaterThanOrEqual(44);
    expect(Math.max(...fs) - Math.min(...fs)).toBeLessThan(1);
  });

  it("a frase de apoio acima dos itens também fica no mínimo de leitura (44): os itens cedem altura para ela, não ela para eles", () => {
    const corpos = textos(desenhar(p, dna, 1)).filter((t) => t.campo === "texto");
    expect(corpos.length).toBeGreaterThan(0);
    for (const t of corpos) expect(t.fs, t.paragrafos.join(" ")).toBeGreaterThanOrEqual(44);
  });

  it("com o corpo mais comprido (duas frases em três linhas), os itens ainda saem legíveis e o corpo não encolhe", () => {
    const longo = "“Como vocês separam os grupos e quantos cachorros cada monitor cuida? E o que acontece quando um cachorro não se dá bem com os outros do grupo?”";
    const pl = post([{ titulo: "Capa", texto: "Texto." }, { titulo: "Pergunte à creche:", texto: longo, visual: { tipo: "checklist", itens } }], dna);
    const d = desenhar(pl, dna, 1);
    for (const t of textos(d).filter((x) => x.campo === "texto")) expect(t.fs).toBeGreaterThanOrEqual(44);
    for (const t of textos(d).filter((x) => x.campo === "item" && x.paragrafos.join(" ").length > 3)) expect(t.fs).toBeGreaterThanOrEqual(36);
  });

  it("o último item termina perto do fim da área útil: a sobra de baixo é menor que 18% da altura", () => {
    const d = desenhar(p, dna, 1);
    const util = d.util ?? { x: 0, y: 0, w: d.w, h: d.h };
    const fim = Math.max(...d.elementos.map((e) => e.y + e.h));
    expect((util.y + util.h - fim) / d.h).toBeLessThan(0.18);
  });
});
