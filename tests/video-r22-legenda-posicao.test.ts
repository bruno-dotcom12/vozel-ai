// Rodada 22, banca 3 do Bruno: a legenda fica sempre ABAIXO do queixo, ajustada pelo detector de rosto; sem espaço embaixo, vai para CIMA da cabeça; nunca sobre olhos e boca. E a
// métrica "rosto coberto" passa a contar a legenda.
import { describe, expect, it } from "vitest";
import { medirRostoCoberto } from "@/lib/video/broll/metricas";
import { intersecta, partesSagradas } from "@/lib/video/layout-rosto";
import { alturaDaLegenda, bandaDaLegenda, posicaoDaLegenda } from "@/lib/video/legenda-posicao";
import { legendaAss, posicoesDaLegenda } from "@/lib/video/legenda";
import type { RostoEmPixels, RostosNoFinal } from "@/lib/video/rosto-quadros";
import { fixtureReal } from "./helpers-r22";

const rosto = (y: number, h: number, w = 420): RostoEmPixels => ({
  rosto: { x: 330, y, w, h },
  olhos: { x: 360, y: y + h * 0.28, w: w * 0.8, h: h * 0.25 },
  boca: { x: 440, y: y + h * 0.7, w: w * 0.45, h: h * 0.2 },
});
const sempre = (r: RostoEmPixels): RostosNoFinal[] => Array.from({ length: 100 }, (_, k) => ({ t_ms: k * 500, rostos: [r] }));
const CENTRAL: RostoEmPixels = { rosto: { x: 359, y: 799, w: 512, h: 512 }, olhos: { x: 393, y: 848, w: 402, h: 143 }, boca: { x: 519, y: 1165, w: 217, h: 102 } };
const op = { estilo: "destaque" as const };

describe("posicaoDaLegenda", () => {
  it("sem dado de rosto: a posição de sempre", () => {
    const p = posicaoDaLegenda(undefined, op);
    expect(p.onde).toBe("padrao");
    expect(posicaoDaLegenda([], op).onde).toBe("padrao");
  });
  it("regra de área segura (12/10): a banda de sempre (77 a 84% da altura) invade a interface do Reels e deixa de ser usada; vai para a faixa livre abaixo do queixo, dentro dos 1500 px", () => {
    const p = posicaoDaLegenda(sempre(rosto(500, 400)), op);
    expect(p.onde).toBe("abaixo_do_queixo");
    expect(p.y1).toBeLessThanOrEqual(1920 - 420);
    expect(p.y0).toBeGreaterThan(500 + 400 * 1.5); // abaixo do fundo da caixa ampliada (queixo e pescoço)
  });
  it("rosto centralizado grande (nenhuma faixa livre dentro da área segura): fica logo abaixo do queixo, invade a interface só o necessário e marca interface_parcial; nunca toca o rosto", () => {
    const p = posicaoDaLegenda(sempre(CENTRAL), op);
    expect(p.onde).toBe("abaixo_do_queixo");
    expect(p.interface_parcial).toBe(true);
    const queixo = CENTRAL.rosto.y + CENTRAL.rosto.h;
    expect(p.y0).toBeGreaterThanOrEqual(queixo + 20);
    expect(p.y1).toBeLessThanOrEqual(1920 - 120);
    const banda = bandaDaLegenda(p);
    for (const s of partesSagradas(CENTRAL)) expect(intersecta(banda, s)).toBe(false);
    expect(p.margemV).toBe(1920 - p.y1);
  });
  it("queixo muito embaixo (não cabe abaixo): vai para cima da cabeça, abaixo do gancho", () => {
    const r = rosto(1080, 420);
    const p = posicaoDaLegenda(sempre(r), op);
    expect(p.onde).toBe("acima_da_cabeca");
    expect(p.y1).toBeLessThan(r.rosto.y);
    expect(p.y0).toBeGreaterThan(300);
    for (const s of partesSagradas(r)) expect(intersecta(bandaDaLegenda(p), s)).toBe(false);
  });
  it("rosto enorme (sem espaço em cima nem embaixo): marca sem_espaco e fica o mais abaixo possível, sem tocar olhos e boca quando dá", () => {
    const r = rosto(300, 1300, 800);
    const p = posicaoDaLegenda(sempre(r), op);
    expect(p.onde).toBe("sem_espaco");
    expect(p.y1).toBeLessThanOrEqual(1920 - 420);
  });
  it("a altura da banda cabe duas linhas", () => {
    expect(alturaDaLegenda("destaque", 1)).toBeGreaterThan(180);
    expect(alturaDaLegenda("destaque", 1)).toBeLessThan(300);
  });
});

describe("a margem chega ao .ass", () => {
  it("legendaAss usa a margemV da posição no estilo Legenda", () => {
    const { transcricao, edicao } = fixtureReal("bruno-img2613");
    const p = posicaoDaLegenda(sempre(CENTRAL), { estilo: edicao.legenda.estilo });
    const ass = legendaAss(edicao, transcricao, { margemV: p.margemV });
    const linha = ass.split("\n").find((l) => l.startsWith("Style: Legenda,"))!;
    expect(linha.split(",")[21]).toBe(String(p.margemV));
    expect(legendaAss(edicao, transcricao)).not.toBe(ass);
  });
});

describe("rosto coberto conta a legenda", () => {
  const rostos = sempre(CENTRAL);
  const base = { duracao_ms: 20_000, rostos, insercoes: [], elementos: [] };
  it("a banda de sempre cobre a boca de um rosto centralizado; a nova posição, não", () => {
    const antiga = posicaoDaLegenda(undefined, op);
    const nova = posicaoDaLegenda(rostos, op);
    const a = medirRostoCoberto({ ...base, legenda: bandaDaLegenda(antiga) });
    const n = medirRostoCoberto({ ...base, legenda: bandaDaLegenda(nova) });
    expect(a.cobertos).toBeGreaterThan(0);
    expect(n.cobertos).toBe(0);
    expect(n.quadros).toBeGreaterThan(0);
  });
  it("sem legenda informada, a conta é a de antes", () => {
    expect(medirRostoCoberto(base).cobertos).toBe(0);
  });
});

describe("a posição segue o rosto bloco a bloco (o punch-in e o movimento mudam onde ele está)", () => {
  const { transcricao, edicao } = fixtureReal("bruno-img2613");
  const baixo = rosto(1000, 380); // queixo em 1380: só cabe em cima da cabeça? não; cabe abaixo? 1380+24+211 > 1620 não
  const alto = rosto(380, 380); // queixo em 760: a banda de sempre já está abaixo
  const duracao = 26_000;
  const rostos: RostosNoFinal[] = Array.from({ length: duracao / 200 }, (_, k) => ({ t_ms: k * 200, rostos: [k * 200 < duracao / 2 ? alto : baixo] }));
  it("cada bloco da legenda ganha a margem do rosto na janela dele", () => {
    const blocos = posicoesDaLegenda(edicao, transcricao, rostos);
    expect(blocos.length).toBeGreaterThan(3);
    const inicio = blocos.filter((b) => b.fim_ms < duracao / 2 - 400);
    const fim = blocos.filter((b) => b.ini_ms > duracao / 2 + 400);
    expect(inicio.every((b) => b.pos.y1 <= 1920 - 420)).toBe(true); // nunca na zona da interface do Reels (regra de área segura)
    expect(fim.every((b) => b.pos.onde !== "padrao")).toBe(true);
  });
  it("o .ass leva a margem de cada bloco no evento (MarginV por linha), e sem rostos não muda nada", () => {
    const ass = legendaAss(edicao, transcricao, { rostos });
    const margens = ass.split("\n").filter((l) => l.startsWith("Dialogue:") && /,Legenda,/.test(l)).map((l) => l.split(",")[7]);
    expect(new Set(margens).size).toBeGreaterThan(1);
    expect(legendaAss(edicao, transcricao)).toBe(legendaAss(edicao, transcricao, { rostos: [] }));
  });
  it("a métrica de rosto coberto confere a legenda no tempo de cada bloco", () => {
    const blocos = posicoesDaLegenda(edicao, transcricao, rostos);
    const certo = medirRostoCoberto({ duracao_ms: duracao, rostos, insercoes: [], elementos: [], legendaBlocos: blocos.map((b) => ({ ini_ms: b.ini_ms, fim_ms: b.fim_ms, ...bandaDaLegenda(b.pos) })) });
    const fixa = medirRostoCoberto({ duracao_ms: duracao, rostos, insercoes: [], elementos: [], legenda: bandaDaLegenda(posicaoDaLegenda(undefined, op)) });
    expect(certo.cobertos).toBeLessThanOrEqual(fixa.cobertos);
    expect(certo.cobertos).toBe(0);
  });
});

describe("depois do gancho (3 s) a legenda pode subir mais, acima da cabeça", () => {
  it("rosto grande: durante o gancho não cabe em cima (o gancho ocupa o alto), depois dele cabe", () => {
    const r = rosto(1000, 640, 600); // queixo em 1640: embaixo não cabe (nem logo abaixo do queixo); a caixa ampliada da cabeça começa perto de 630
    const durante = posicaoDaLegenda(sempre(r), { ...op, duranteOGancho: true });
    const depois = posicaoDaLegenda(sempre(r), { ...op, duranteOGancho: false });
    // durante o gancho a banda vai para o alto depois dele (y >= 560), sobre testa e cabelo mas longe de olhos e boca; depois do gancho sobe mais
    expect(durante.onde).toBe("acima_da_cabeca");
    expect(durante.y0).toBeGreaterThanOrEqual(560);
    expect(depois.onde).toBe("acima_da_cabeca");
    expect(depois.y0).toBeGreaterThanOrEqual(260);
    for (const s of partesSagradas(r)) expect(intersecta(bandaDaLegenda(depois), s)).toBe(false);
  });
});
