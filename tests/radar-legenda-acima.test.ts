// Rodada 15 (F1, item 6 do pedido do acervo; correções da auditoria, itens 4 e 5): o cron guarda a legenda dos posts
// acima da média do perfil (múltiplo >= 1,5) para o acervo de escrita. Só com RADAR_LEGENDA_ACIMA=1 (desligada por
// padrão), numa consulta só de legenda (id e caption), uma vez por post (quando ele passa do corte), dentro de 15% do
// orçamento e com a cota abaixo de 70. Nunca aprofunda o detalhe dos candidatos a viral.
import { describe, expect, it, vi } from "vitest";
import { calcularLeitura, coletarRadar, COTA_MAXIMA_LEGENDAS, FRACAO_ORCAMENTO_LEGENDAS, legendaAcimaLigada, lerUmPerfil, MULTIPLO_LEGENDA } from "@/lib/radar/coleta";
import type { DetalhePost, FonteRadar, LeituraPerfil, PostLido } from "@/lib/radar/contrato";
import { camposLegendas, legendasDaResposta } from "@/lib/radar/fontes/meta";
import { repositorioEmMemoria } from "./radar-memoria";

const DIA = 86_400_000;
const AGORA = Date.parse("2026-10-04T12:00:00Z");
const post = (id: string, curtidas: number, dias: number, extra: Partial<PostLido> = {}): PostLido => ({
  id, media_type: "IMAGE", media_product_type: "FEED", legenda: "", permalink: `https://www.instagram.com/p/${id}/`,
  publicado_em: new Date(AGORA - dias * DIA).toISOString(), curtidas, comentarios: 10, visualizacoes: null,
  media_url: null, thumbnail_url: null, filhos_urls: [], ...extra,
});
const leitura = (posts: PostLido[], seguidores = 20_000): LeituraPerfil => ({ usuario: "perfil", ig_id: "1", nome: "Perfil", seguidores, posts, chamadas: 1 });

/**
 * Perfil com 30 posts antigos guardados (com legenda, 100 curtidas) e uma varredura de 12 posts novos sem legenda.
 * `acima`: posição -> curtidas (190 curtidas ~ 1,8x, abaixo do piso de viral de 200). `legenda`: o que a Meta devolve.
 */
async function cenario(acima: Record<number, number>, legenda = (id: string) => `legenda de ${id}`) {
  const repo = repositorioEmMemoria();
  const perfil = await repo.salvarPerfil({ nicho: "pets", usuario: "conta", origem: "curadoria" });
  const antigos = Array.from({ length: 30 }, (_, i) => post(`antigo-${i}`, 100, 20 + i, { legenda: "rotina antiga" }));
  await repo.gravarLeitura(perfil.id, calcularLeitura(leitura(antigos), "meta-business-discovery", AGORA));
  const varredura = Array.from({ length: 12 }, (_, i) => post(`novo-${i}`, acima[i] ?? 100, i + 1));
  const detalhe = new Map<string, DetalhePost>(varredura.map((p) => [p.id, { legenda: `legenda de ${p.id}`, media_url: null, thumbnail_url: null, filhos_urls: [] }]));
  // Como a Meta: só os N posts mais recentes.
  const detalhar = vi.fn(async (_u: string, o: { limitePosts: number }) => ({ detalhes: new Map([...detalhe].slice(0, o.limitePosts)), chamadas: 1 }));
  const legendas = vi.fn<(u: string, o: { limitePosts: number }) => Promise<{ legendas: Map<string, string>; chamadas: number }>>(async () => ({
    legendas: new Map(varredura.map((p) => [p.id, legenda(p.id)])),
    chamadas: 1,
  }));
  const varrer = vi.fn(async () => ({ ...leitura(varredura), chamadas: 1 }));
  const fonte: FonteRadar = { id: "meta-business-discovery", verificada: true, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(), varrer, detalhar, legendas };
  const alvo = { id: perfil.id, nicho: "pets" as const, usuario: "conta", primeira: false };
  return { repo, fonte, detalhar, legendas, alvo, perfil };
}
const ler = (c: Awaited<ReturnType<typeof cenario>>, op: { chamadasRestantes?: number; legendaAcima?: boolean } = { chamadasRestantes: 10, legendaAcima: true }) =>
  lerUmPerfil(c.fonte, c.repo, c.alvo, "meta-business-discovery", AGORA, op);

describe("coleta: legenda dos posts acima da média (R15)", () => {
  it("desligada por padrão: só RADAR_LEGENDA_ACIMA=1 liga; desligada, nenhuma consulta a mais", async () => {
    expect(legendaAcimaLigada({})).toBe(false);
    expect(legendaAcimaLigada({ RADAR_LEGENDA_ACIMA: "0" })).toBe(false);
    expect(legendaAcimaLigada({ RADAR_LEGENDA_ACIMA: "1" })).toBe(true);
    const c = await cenario({ 4: 190 });
    const r = await ler(c, { chamadasRestantes: 10 });
    expect(c.legendas).not.toHaveBeenCalled();
    expect(c.detalhar).not.toHaveBeenCalled();
    expect(r.chamadas).toBe(1);
  });

  it("ligada: consulta só de legenda (id e caption) até a posição do post, que ganha a legenda sem virar viral", async () => {
    expect(camposLegendas("conta", 5)).toBe("business_discovery.username(conta){media.limit(5){id,caption}}");
    const c = await cenario({ 4: 190 });
    const r = await ler(c);
    expect(c.detalhar).not.toHaveBeenCalled();
    expect(c.legendas).toHaveBeenCalledTimes(1);
    expect(c.legendas.mock.calls[0][1].limitePosts).toBe(5);
    const p = r.calc.posts.find((x) => x.id === "novo-4")!;
    expect(p.multiplo).toBeGreaterThanOrEqual(MULTIPLO_LEGENDA);
    expect(p.viral).toBe(false);
    expect(p.legenda).toBe("legenda de novo-4");
    expect(r).toMatchObject({ chamadas: 2, detalhes: 0, legendas: 1 });
  });

  it("uma vez por post: na releitura ele já está guardado acima do corte e não pede de novo, nem com a legenda vazia de verdade", async () => {
    const c = await cenario({ 4: 190 }, () => "");
    const r1 = await ler(c);
    expect(c.legendas).toHaveBeenCalledTimes(1);
    await c.repo.gravarLeitura(c.perfil.id, r1.calc);
    await ler(c);
    await ler(c);
    expect(c.legendas).toHaveBeenCalledTimes(1);
  });

  it("sem orçamento para mais uma chamada, abaixo de 1,5x ou com legenda já guardada: sem consulta", async () => {
    const semOrcamento = await cenario({ 4: 190 });
    await ler(semOrcamento, { chamadasRestantes: 1, legendaAcima: true });
    expect(semOrcamento.legendas).not.toHaveBeenCalled();

    const normal = await cenario({ 4: 130 });
    await ler(normal);
    expect(normal.legendas).not.toHaveBeenCalled();

    const guardado = await cenario({ 4: 190 });
    await guardado.repo.gravarLeitura(guardado.alvo.id, calcularLeitura(leitura([post("novo-4", 190, 5, { legenda: "já tenho" })]), "meta-business-discovery", AGORA));
    await ler(guardado);
    expect(guardado.legendas).not.toHaveBeenCalled();
  });

  it("com candidato a viral, o detalhe não vai mais fundo por causa das legendas", async () => {
    // Posição 8: viral (5000 curtidas, publicado há 9 dias); posição 10: acima da média.
    const c = await cenario({ 8: 5000, 10: 190 });
    const r = await ler(c);
    expect(c.detalhar).toHaveBeenCalledTimes(1);
    expect(c.detalhar.mock.calls[0][1].limitePosts).toBe(9);
    expect(r.calc.posts.find((x) => x.id === "novo-8")!.viral).toBe(true);
    // O acima da média fora do alcance do detalhe vem pela consulta leve de legenda.
    expect(c.legendas.mock.calls[0][1].limitePosts).toBe(11);
  });

  it("a resposta só de legenda vira um mapa id -> legenda", () => {
    const m = legendasDaResposta({ business_discovery: { media: { data: [{ id: "1", caption: "oi" }, { id: "2" }, { caption: "sem id" }] } } });
    expect([...m]).toEqual([["1", "oi"], ["2", ""]]);
  });
});

describe("coleta: freio da consulta de legenda (R15)", () => {
  /** n perfis prontos para ler, cada um com um post novo acima da média e sem legenda. */
  async function varios(n: number, cotaDe: () => number | null = () => null) {
    const repo = repositorioEmMemoria();
    const varreduras = new Map<string, PostLido[]>();
    for (let k = 0; k < n; k++) {
      const u = `perfil${k}`;
      const perfil = await repo.salvarPerfil({ nicho: "pets", usuario: u, origem: "curadoria" });
      const antigos = Array.from({ length: 30 }, (_, i) => post(`${u}-antigo-${i}`, 100, 20 + i, { legenda: "rotina" }));
      await repo.gravarLeitura(perfil.id, calcularLeitura(leitura(antigos), "meta-business-discovery", AGORA));
      // Lido há 40 h: na vez da rotação (pets é nicho da R7, relido a cada 36 h).
      repo.m.perfis.get(perfil.id)!.ultima_coleta = new Date(AGORA - 40 * 3_600_000).toISOString();
      varreduras.set(u, Array.from({ length: 12 }, (_, i) => post(`${u}-novo-${i}`, i === 2 ? 190 : 100, i + 1)));
    }
    const legendas = vi.fn(async (u: string) => ({ legendas: new Map(varreduras.get(u)!.map((p) => [p.id, "texto"])), chamadas: 1 }));
    const fonte: FonteRadar = {
      id: "meta-business-discovery", verificada: true, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(),
      varrer: vi.fn(async (u: string) => ({ ...leitura(varreduras.get(u)!), usuario: u, chamadas: 1 })),
      detalhar: vi.fn(async () => ({ detalhes: new Map(), chamadas: 1 })),
      legendas, ultimoUsoDaCota: cotaDe,
    };
    return { repo, fonte, legendas };
  }

  it("no máximo 15% do orçamento da hora vai para legendas", async () => {
    const { repo, fonte, legendas } = await varios(12);
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 40, legendaAcima: true });
    expect(Math.floor(40 * FRACAO_ORCAMENTO_LEGENDAS)).toBe(6);
    expect(legendas).toHaveBeenCalledTimes(6);
    expect(r.legendas_acima).toBe(6);
    expect(r.perfis_lidos).toBe(12);
  });

  it("com a cota do app em 70 ou mais, nenhuma consulta de legenda (a leitura segue)", async () => {
    const { repo, fonte, legendas } = await varios(3, () => COTA_MAXIMA_LEGENDAS);
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 40, legendaAcima: true });
    expect(legendas).not.toHaveBeenCalled();
    expect(r.perfis_lidos).toBe(3);
  });

  it("sem a variável, a coleta inteira não faz nenhuma consulta de legenda", async () => {
    const { repo, fonte, legendas } = await varios(3);
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 40 });
    expect(legendas).not.toHaveBeenCalled();
  });
});
