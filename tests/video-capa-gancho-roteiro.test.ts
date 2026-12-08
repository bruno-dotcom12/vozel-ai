import { describe, expect, it } from "vitest";
import type { EdicaoVideo, Palavra } from "@/lib/video/contrato";
import { reguaSvg, rostoDaResposta } from "@/lib/video/capa-rosto";
import { corDaFaixa, filtroDaCapa, layoutDaCapa, linhasDaCapa, MAX_CARACTERES_CAPA, VISUAL_CAPA } from "@/lib/video/estilos-legenda";
import type { Transcricao } from "@/lib/video/contrato";
import { edicaoAutomatica } from "@/lib/video/edicao-auto";
import { ganchoDaEdicao, tituloDaCapa, tituloNaFala } from "@/lib/video/gancho";
import { capaAss } from "@/lib/video/legenda";

/** A fala como o whisper devolve: uma palavra a cada 350 ms. */
const fala = (texto: string): Palavra[] => texto.split(" ").map((t, i) => ({ texto: t, ini_ms: 700 + i * 350, fim_ms: 700 + i * 350 + 300 }));

describe("gancho do roteiro: só o que o founder disse (banca de vídeos 2)", () => {
  const roteiro1 = { gancho: "Perguntar se funciona de verdade é a coisa mais inteligente que você pode fazer.", cenas: [] };
  const falou1 = fala("Perguntar de verdade é a coisa mais inteligente que você pode fazer. E a dúvida que mais chega pra mim");

  it("disse com outras palavras: a tela mostra o que ele falou, cortado numa oração", () => {
    expect(ganchoDaEdicao(falou1, roteiro1)).toEqual({ texto: "Perguntar de verdade é a coisa mais inteligente", fonte: "fala_do_roteiro" });
  });
  it("disse igual: o texto do roteiro (o gancho_tela primeiro, se ele disse todas as palavras dele)", () => {
    const roteiro2 = { gancho: "Tá frio e você deixou pra depois o que é só pra você?", cenas: [] };
    expect(ganchoDaEdicao(fala("Tá frio e você deixou pra depois o que é só pra você? Eu percebi uma coisa"), roteiro2)).toEqual({ texto: "Tá frio e você deixou pra depois o que é só pra você?", fonte: "roteiro" });
    // Gancho de tela curto com palavras que ele disse (pulando "de verdade"): vale, é tudo fala dele.
    expect(ganchoDaEdicao(falou1, { ...roteiro1, gancho_tela: "Perguntar é a coisa mais inteligente" }).texto).toBe("Perguntar é a coisa mais inteligente");
  });
  it("a transcrição ouviu outra palavra: vale a da transcrição, a mesma da legenda", () => {
    const r = ganchoDaEdicao(fala("Tá frio e você deixa pra depois o que é só pra você? Eu percebi"), { gancho: "Tá frio e você deixou pra depois o que é só pra você?", cenas: [] });
    expect(r).toEqual({ texto: "Tá frio e você deixa pra depois o que é só pra você?", fonte: "fala_do_roteiro" });
  });
  it("não disse o gancho: fica a primeira ideia da fala (a edição passa pela trava do 'se sustenta')", () => {
    const r = ganchoDaEdicao(fala("Hoje eu vim mostrar o meu cantinho de trabalho novo"), roteiro1);
    expect(r.fonte).toBe("fala");
    expect(r.texto).not.toMatch(/funciona/i);
  });
  it("sem fala transcrita, o roteiro (não há o que conferir)", () => {
    expect(ganchoDaEdicao([], roteiro1)).toMatchObject({ fonte: "roteiro" });
  });
});

describe("capa P2", () => {
  it("texto: o título do roteiro, a primeira frase quando tem duas", () => {
    expect(tituloDaCapa("Funciona de verdade? Perguntar é o certo")).toBe("Funciona de verdade?");
    expect(tituloDaCapa("Tá frio e você deixou pra depois?")).toBe("Tá frio e você deixou pra depois?");
    expect(tituloDaCapa("O erro — que quebra clínica").length).toBeLessThanOrEqual(MAX_CARACTERES_CAPA);
  });
  it("linhas: quebra equilibrada na largura segura (como a proposta aprovada); título longo diminui a letra; muito longo não cabe", () => {
    expect(linhasDaCapa("Funciona de verdade?")).toEqual({ linhas: ["Funciona", "de verdade?"], tamanho: VISUAL_CAPA.tamanho, cabe: true });
    expect(linhasDaCapa("Tá frio e você deixou pra depois?").linhas).toEqual(["Tá frio e você", "deixou pra depois?"]);
    const longo = linhasDaCapa("O que ninguém te conta sobre abrir uma clínica pequena no interior do estado");
    expect(longo.tamanho).toBeLessThan(VISUAL_CAPA.tamanho);
    expect(linhasDaCapa("palavra ".repeat(30)).cabe).toBe(false);
  });
  it("faixa na cor da marca, texto escuro ou claro; sem cor, o amarelo", () => {
    expect(corDaFaixa("#FFD400")).toEqual({ faixa: "#FFD400", texto: "#16130F" });
    expect(corDaFaixa("#1A2B6D").texto).toBe("#FFFFFF");
    expect(corDaFaixa(null).faixa).toMatch(/^#FFD/);
  });
  it("o .ass: uma linha por evento, Montserrat 900, faixa opaca (BorderStyle 3), centrado a 24% da altura", () => {
    const e = { capa: { quadro_ms: 0, texto: "Funciona de verdade?" }, legenda: { cor_destaque: "#FFD400" } } as unknown as EdicaoVideo;
    const ass = capaAss(e);
    expect(ass).toMatch(/Style: Capa,Montserrat,113,/);
    expect(ass).toMatch(/,-1,0,0,0,100,100,0,0,3,22,0,5,/);
    const eventos = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    expect(eventos.length).toBe(linhasDaCapa("Funciona de verdade?").linhas.length);
    expect(eventos[0]).toMatch(/\\an5\\pos\(540,\d+\)\\b900\}/);
    // Sem texto ou com lacuna do modelo: nenhuma linha.
    expect(capaAss({ ...e, capa: { quadro_ms: 0, texto: "" } }).includes("Dialogue:")).toBe(false);
    expect(capaAss({ ...e, capa: { quadro_ms: 0, texto: "O erro que [público] comete" } }).includes("Dialogue:")).toBe(false);
  });
  it("filtro do quadro: 15% mais fechado pelo topo, contraste, cor e vinheta", () => {
    expect(filtroDaCapa()).toBe("scale=1242:2208,crop=1080:1920:81:40,eq=contrast=1.08:saturation=1.2:brightness=0.01,vignette=0.6283");
  });
  it("posição do título pelo rosto medido (banca da capa): acima da cabeça quando cabe; senão na testa, sem cobrir os olhos", () => {
    // Roteiros: cabeça a 38%, olhos a 55% (quadro sem recorte): título acima da cabeça, na posição padrão.
    expect(layoutDaCapa("Funciona de verdade?", { topo_cabeca: 38, olhos: 55, queixo: 68 })).toMatchObject({ lugar: "acima", centro_pct: 24 });
    // Gravação de tela: cabeça no alto, título de uma linha cabe na testa, 6% acima dos olhos.
    const g = layoutDaCapa("Why is there a duck?", { topo_cabeca: 12, olhos: 28, queixo: 42 });
    expect(g.lugar).toBe("testa");
    const alturaDoTitulo = ((g.linhas.length * g.tamanho * VISUAL_CAPA.entrelinha + 2 * VISUAL_CAPA.faixa.folga) * 10.8) / 19.2;
    expect(g.centro_pct + alturaDoTitulo / 2).toBeLessThanOrEqual(28 * VISUAL_CAPA.recorte.zoom - VISUAL_CAPA.recorte.origem_y_pct * (VISUAL_CAPA.recorte.zoom - 1) - 6);
    // Demoday: título de duas linhas não cabe na testa sem encostar nos óculos: embaixo do queixo (banca da capa).
    expect(layoutDaCapa("Quem está quase desistindo?", { topo_cabeca: 8, olhos: 28, queixo: 42 }).lugar).toBe("abaixo");
    // Sem medida: a posição padrão.
    expect(layoutDaCapa("Funciona de verdade?", null)).toMatchObject({ lugar: "padrao", centro_pct: VISUAL_CAPA.centro_pct });
  });
  it("o .ass usa o rosto só do quadro em que foi medido", () => {
    const base = { capa: { quadro_ms: 1000, texto: "Quem está quase desistindo?", rosto: { quadro_ms: 1000, topo_cabeca: 8, olhos: 28, queixo: 42 } }, legenda: { cor_destaque: "#FFD400" } } as unknown as EdicaoVideo;
    const y = (ass: string) => Number(/\\pos\(540,(\d+)\)/.exec(ass)?.[1]);
    const comRosto = y(capaAss(base));
    const outroQuadro = y(capaAss({ ...base, capa: { ...base.capa, quadro_ms: 5000 } }));
    expect(comRosto).not.toBe(outroQuadro);
  });
  it("medida do Haiku: números de 0 a 100 em ordem; senão null. A régua tem 9 linhas numeradas", () => {
    expect(rostoDaResposta({ topo_cabeca: 38, olhos: 55, queixo: 68 })).toEqual({ topo_cabeca: 38, olhos: 55, queixo: 68 });
    expect(rostoDaResposta({ topo_cabeca: 60, olhos: 55, queixo: 68 })).toBeNull();
    expect(rostoDaResposta({ topo_cabeca: null, olhos: null, queixo: null })).toBeNull();
    expect(rostoDaResposta({ topo_cabeca: 10, olhos: 30, queixo: 140 })).toBeNull();
    const svg = reguaSvg(360, 640);
    expect(svg.match(/<text /g)).toHaveLength(9);
    expect(svg).toContain(">50</text>");
  });
});

describe("capa: o título só quando foi dito (decisão do Bruno, banca curta final)", () => {
  const falou1 = "Perguntar de verdade é a coisa mais inteligente que você pode fazer. E a dúvida que mais chega pra mim sobre o meu produto. Se vocês têm dúvidas se funciona pra você, me manda uma pergunta.";
  const falou2 = "Tá frio e você deixa pra depois o que é só pra você? Eu percebi uma coisa no meu negócio.";
  it("aparece na fala: na ordem, perto, mesma raiz vale; fora de ordem ou longe não", () => {
    expect(tituloNaFala("Tá frio e você deixou pra depois?", fala(falou2))).toBe(true);
    expect(tituloNaFala("Funciona de verdade?", fala(falou1))).toBe(false);
    expect(tituloNaFala("A dúvida que mais chega", fala(falou1))).toBe(true);
  });
  it("na edição: roteiro1 (título não dito) usa o gancho da tela; roteiro2 (dito) usa o título", () => {
    const t = (texto: string): Transcricao => ({ provedor: "whisper-1", idioma: "pt", palavras: fala(texto), texto });
    const r1 = edicaoAutomatica(t(falou1), { duracao_s: 30, marca: { cor: "#FFD400", fonte: "Inter" }, roteiro: { titulo: "Funciona de verdade? Perguntar é o certo", gancho: "Perguntar se funciona de verdade é a coisa mais inteligente que você pode fazer.", cenas: [] } });
    expect(r1.capa.texto).toBe(r1.gancho_tela.texto);
    expect(r1.capa.texto).toBe("Perguntar de verdade é a coisa mais inteligente");
    const r2 = edicaoAutomatica(t(falou2), { duracao_s: 30, marca: { cor: "#FFD400", fonte: "Inter" }, roteiro: { titulo: "Tá frio e você deixou pra depois?", gancho: "Tá frio e você deixou pra depois o que é só pra você?", cenas: [] } });
    expect(r2.capa.texto).toBe("Tá frio e você deixou pra depois?");
  });
});
