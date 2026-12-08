// Rodada 13 (defeito 3 da auditoria da cadeia, docs/pesquisa/r13-auditoria-cadeia.md): carrosséis coletados antes da
// migração 202610010100 guardaram só 3 lâminas, a análise viu 3 e a receita ficou cortada (um carrossel de 10 virou
// esqueleto de 3). A coleta do cron pede o detalhe desses modelos de novo (uma vez, marcado em laminas_relidas_em),
// dentro do orçamento de chamadas da Meta e com prioridade ao maior múltiplo; vindo mais de 3 lâminas, a fila de
// análise reanalisa o post uma vez com todas.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { analisarViraisPendentes, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { filaDaReanalise, filaDoLote, laminasCortadas, precisaReanaliseLaminas, type AnaliseGuardada } from "@/lib/radar/analise-lote";
import { calcularLeitura, coletarRadar, FRACAO_ORCAMENTO_LAMINAS } from "@/lib/radar/coleta";
import type { DetalhePost, FonteRadar, LeituraPerfil, PostLido } from "@/lib/radar/contrato";
import { repositorioEmMemoria } from "./radar-memoria";

const DIA = 86_400_000;
const AGORA = Date.parse("2026-10-02T12:00:00Z");
const hex = (ms: number) => Math.floor(ms / 1000).toString(16).toUpperCase();
const cdn = (n: number, ms = AGORA + 3 * DIA) => `https://scontent.cdninstagram.com/v/${n}_n.jpg?_nc_cat=1&oe=${hex(ms)}`;
const lam = (n: number) => Array.from({ length: n }, (_, i) => cdn(i + 1));

const analiseCortada: AnaliseGuardada = {
  status: "ok", tentativas: 1, erro: null, versao: VERSAO_ANALISE, modelo: true, receita_laminas: 3,
  evidencia: { cobertura: "carrossel_completo", imagens: { quantidade: 3, posicoes: [1, 2, 3], total: 3 } },
};
const carrossel = { media_type: "CAROUSEL_ALBUM" as const, filhos_urls: lam(3), laminas_relidas_em: null };

describe("lâminas cortadas (a coleta relê o carrossel uma vez)", () => {
  it("carrossel modelo, análise ok, receita de até 3 lâminas e exatamente 3 lâminas guardadas, ainda não relido", () => {
    expect(laminasCortadas({ ...carrossel, analise: analiseCortada })).toBe(true);
    expect(laminasCortadas({ ...carrossel, analise: { ...analiseCortada, receita_laminas: 2 } })).toBe(true);
  });

  it("não relê: já relido, outras quantidades de lâminas, receita longa, não é modelo, sem análise ok ou sem receita, ou não é carrossel", () => {
    expect(laminasCortadas({ ...carrossel, laminas_relidas_em: "2026-10-02T10:00:00Z", analise: analiseCortada })).toBe(false);
    expect(laminasCortadas({ ...carrossel, filhos_urls: lam(4), analise: analiseCortada })).toBe(false);
    expect(laminasCortadas({ ...carrossel, filhos_urls: lam(2), analise: analiseCortada })).toBe(false);
    expect(laminasCortadas({ ...carrossel, analise: { ...analiseCortada, receita_laminas: 5 } })).toBe(false);
    expect(laminasCortadas({ ...carrossel, analise: { ...analiseCortada, receita_laminas: null } })).toBe(false);
    expect(laminasCortadas({ ...carrossel, analise: { ...analiseCortada, modelo: false } })).toBe(false);
    expect(laminasCortadas({ ...carrossel, analise: { ...analiseCortada, status: "falhou" } })).toBe(false);
    expect(laminasCortadas({ ...carrossel, analise: null })).toBe(false);
    expect(laminasCortadas({ ...carrossel, media_type: "IMAGE", analise: analiseCortada })).toBe(false);
  });
});

describe("reanálise das lâminas relidas (uma vez)", () => {
  const relido = { media_type: "CAROUSEL_ALBUM", media_product_type: "FEED", filhos_urls: lam(10) };

  it("a análise viu até 3 lâminas e agora há mais guardadas: reanalisa", () => {
    expect(precisaReanaliseLaminas(relido, analiseCortada)).toBe(true);
    // Análise de antes do registro da cobertura: vale a receita.
    expect(precisaReanaliseLaminas(relido, { ...analiseCortada, evidencia: null })).toBe(true);
  });

  it("não reanalisa: já viu as lâminas todas (a reanálise grava a cobertura nova), continua com 3, não é modelo, ou já falhou de novo", () => {
    const viuDez = { ...analiseCortada, evidencia: { cobertura: "carrossel_completo", imagens: { quantidade: 10, posicoes: null, total: 10 } } };
    expect(precisaReanaliseLaminas(relido, viuDez)).toBe(false);
    // Viu 10 de 14 (teto da análise): a cobertura registra o total de 14; não volta.
    expect(precisaReanaliseLaminas({ ...relido, filhos_urls: lam(14) }, { ...analiseCortada, evidencia: { cobertura: "carrossel_parcial", imagens: { quantidade: 10, posicoes: null, total: 14 } } })).toBe(false);
    expect(precisaReanaliseLaminas({ ...relido, filhos_urls: lam(3) }, analiseCortada)).toBe(false);
    expect(precisaReanaliseLaminas(relido, { ...analiseCortada, modelo: false })).toBe(false);
    expect(precisaReanaliseLaminas(relido, { ...analiseCortada, tentativas: 3 })).toBe(false);
    expect(precisaReanaliseLaminas(relido, { ...analiseCortada, evidencia: null, receita_laminas: null })).toBe(false);
    expect(precisaReanaliseLaminas(relido, null)).toBe(false);
  });

  const viral = (extra: Partial<PostPendente>): PostPendente => ({
    id: "x", nicho: "fintech", usuario: "conta", media_type: "IMAGE", media_product_type: "FEED", legenda: "Salve", media_url: cdn(0),
    thumbnail_url: null, filhos_urls: [], curtidas: 900, comentarios: 30, visualizacoes: null, multiplo: 6, seguidores_na_leitura: 20_000, ...extra,
  });

  it("filaDoLote: depois dos pendentes, antes das versões antigas, mesmo sem a reanálise de versão", () => {
    const analises = new Map<string, AnaliseGuardada>([
      ["relido", analiseCortada],
      ["ok-atual", { status: "ok", tentativas: 1, erro: null, versao: VERSAO_ANALISE, modelo: true }],
      ["ok-antiga", { status: "ok", tentativas: 1, erro: null, versao: 3 }],
    ]);
    const virais = [
      viral({ id: "ok-atual" }), viral({ id: "ok-antiga", multiplo: 50 }), viral({ id: "novo", multiplo: 2 }),
      viral({ id: "relido", media_type: "CAROUSEL_ALBUM", filhos_urls: lam(10), multiplo: 9 }),
    ];
    expect(filaDoLote(virais, analises, {}, { reanalisar: true }).map((p) => p.id)).toEqual(["novo", "relido", "ok-antiga"]);
    expect(filaDoLote(virais, analises, {}, { reanalisar: false }).map((p) => p.id)).toEqual(["novo", "relido"]);
  });

  it("filaDaReanalise (scripts/radar/r13-reanalisar.ts): entra junto dos modelos, pelo múltiplo", () => {
    const analises = new Map<string, AnaliseGuardada>([
      ["relido", analiseCortada],
      ["modelo-v7", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true }],
      ["ok-atual", { status: "ok", tentativas: 1, erro: null, versao: VERSAO_ANALISE, modelo: true }],
    ]);
    const virais = [
      viral({ id: "modelo-v7", multiplo: 5 }), viral({ id: "ok-atual" }), viral({ id: "novo", multiplo: 2 }),
      viral({ id: "relido", media_type: "CAROUSEL_ALBUM", filhos_urls: lam(10), multiplo: 9 }),
    ];
    expect(filaDaReanalise(virais, analises, {}).map((p) => p.id)).toEqual(["relido", "modelo-v7", "novo"]);
  });
});

// ---------- A coleta do cron ----------

const post = (id: string, curtidas: number, dias: number, extra: Partial<PostLido> = {}): PostLido => ({
  id, media_type: "IMAGE", media_product_type: "FEED", legenda: "rotina", permalink: `https://www.instagram.com/p/${id}/`,
  publicado_em: new Date(AGORA - dias * DIA).toISOString(), curtidas, comentarios: 10, visualizacoes: null,
  media_url: cdn(900), thumbnail_url: null, filhos_urls: [], ...extra,
});
const leitura = (posts: PostLido[], seguidores = 20_000): LeituraPerfil => ({ usuario: "perfil", ig_id: "1", nome: "Perfil", seguidores, posts, chamadas: 1 });
const RECEITA_3 = { laminas: [{ funcao: "capa" }, { funcao: "meio" }, { funcao: "fim" }] };

/** Um perfil com 30 posts guardados; o carrossel cortado está na 16ª posição (fora da varredura leve de 12). */
async function perfilComCortado(repo: ReturnType<typeof repositorioEmMemoria>, usuario: string, multiplo = 20, nicho: "fintech" | "pets" = "fintech") {
  const perfil = await repo.salvarPerfil({ nicho, usuario, origem: "curadoria" });
  const id = `cortado-${usuario}`;
  const posts = Array.from({ length: 30 }, (_, i) =>
    i === 15 ? post(id, 100 * multiplo, 16, { media_type: "CAROUSEL_ALBUM", legenda: "5 passos", filhos_urls: lam(3) }) : post(`${usuario}-${i}`, 100, i + 1),
  );
  await repo.gravarLeitura(perfil.id, calcularLeitura(leitura(posts), "meta-business-discovery", AGORA));
  repo.m.posts.get(id)!.multiplo = multiplo;
  repo.m.posts.get(id)!.viral = true;
  repo.analisar(id, { formato: "carrossel", tipo_gancho: "numero", gatilho_salvar: "passo_a_passo", receita: RECEITA_3, evidencia: analiseCortada.evidencia });
  // Lido há 2 h: ainda não está na vez da rotação (20 h).
  repo.m.perfis.get(perfil.id)!.ultima_coleta = new Date(AGORA - 2 * 3_600_000).toISOString();
  return { perfil, id, varredura: posts.slice(0, 12).map((p) => ({ ...p, legenda: "", media_url: null, filhos_urls: [] })) };
}

function fonteCom(varreduras: Map<string, PostLido[]>, detalhe: (usuario: string) => Map<string, DetalhePost>) {
  const detalhar = vi.fn(async (u: string, _o: { limitePosts: number }) => ({ detalhes: detalhe(u), chamadas: 1 }));
  const varrer = vi.fn(async (u: string) => ({ ...leitura(varreduras.get(u) ?? []), usuario: u, chamadas: 1 }));
  const fonte: FonteRadar = { id: "meta-business-discovery", verificada: true, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(), varrer, detalhar };
  return { fonte, detalhar, varrer };
}

describe("coleta: relê as lâminas cortadas", () => {
  it("pede o detalhe até a posição do carrossel, guarda todas as lâminas e marca o post como relido (não volta)", async () => {
    const repo = repositorioEmMemoria();
    const { id, varredura } = await perfilComCortado(repo, "dez.laminas");
    const { fonte, detalhar } = fonteCom(new Map([["dez.laminas", varredura]]), () => new Map([[id, { legenda: "5 passos", media_url: null, thumbnail_url: null, filhos_urls: lam(10) }]]));
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 150 });
    expect(detalhar).toHaveBeenCalledTimes(1);
    const limite = detalhar.mock.calls[0][1].limitePosts;
    expect(limite).toBeGreaterThanOrEqual(16);
    expect(limite).toBeLessThanOrEqual(50);
    expect(r).toMatchObject({ chamadas: 2, laminas_relidas: 1 });
    expect(repo.m.posts.get(id)!.filhos_urls).toHaveLength(10);
    expect(repo.m.posts.get(id)!.laminas_relidas_em).toBeTruthy();
    // A próxima hora: já relido, sem detalhe nem leitura fora da vez.
    const r2 = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 150 });
    expect(detalhar).toHaveBeenCalledTimes(1);
    expect(r2.chamadas).toBe(0);
  });

  it("carrossel que tem mesmo 3 lâminas: marca e não pede de novo (sem laço)", async () => {
    const repo = repositorioEmMemoria();
    const { id, varredura } = await perfilComCortado(repo, "tres.mesmo");
    const { fonte, detalhar } = fonteCom(new Map([["tres.mesmo", varredura]]), () => new Map([[id, { legenda: "5 passos", media_url: null, thumbnail_url: null, filhos_urls: lam(3) }]]));
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(r.laminas_relidas).toBe(0);
    expect(repo.m.posts.get(id)!.laminas_relidas_em).toBeTruthy();
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(detalhar).toHaveBeenCalledTimes(1);
  });

  it("dentro do orçamento: no máximo a fração reservada das chamadas, o maior múltiplo primeiro", async () => {
    const repo = repositorioEmMemoria();
    const perfis = [await perfilComCortado(repo, "fraco", 6), await perfilComCortado(repo, "forte", 60), await perfilComCortado(repo, "medio", 25)];
    const varreduras = new Map(perfis.map((p, i) => [["fraco", "forte", "medio"][i], p.varredura]));
    const { fonte, detalhar, varrer } = fonteCom(varreduras, (u) => new Map([[`cortado-${u}`, { legenda: "x", media_url: null, thumbnail_url: null, filhos_urls: lam(8) }]]));
    // 8 chamadas na hora: a fração reservada cabe 1 perfil (varredura + detalhe).
    const orcamento = 8;
    expect(Math.floor((orcamento * FRACAO_ORCAMENTO_LAMINAS) / 2)).toBe(1);
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: orcamento });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["forte"]);
    expect(detalhar).toHaveBeenCalledTimes(1);
    expect(r.chamadas).toBeLessThanOrEqual(orcamento);
    expect(repo.m.posts.get("cortado-forte")!.filhos_urls).toHaveLength(8);
    expect(repo.m.posts.get("cortado-fraco")!.laminas_relidas_em ?? null).toBeNull();
    // Na hora seguinte, o próximo pelo múltiplo.
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: orcamento });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["forte", "medio"]);
  });

  it("coletar agora de um nicho: só os cortados dele", async () => {
    const repo = repositorioEmMemoria();
    const a = await perfilComCortado(repo, "do.nicho", 10, "pets");
    const b = await perfilComCortado(repo, "de.fora", 90, "fintech");
    const { fonte, varrer } = fonteCom(new Map([["do.nicho", a.varredura], ["de.fora", b.varredura]]), (u) => new Map([[`cortado-${u}`, { legenda: "x", media_url: null, thumbnail_url: null, filhos_urls: lam(6) }]]));
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, nicho: "pets" });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["do.nicho"]);
  });

  it("repositório sem o recurso (antes da migração) ou com erro: coleta como antes", async () => {
    const repo = repositorioEmMemoria();
    const { varredura } = await perfilComCortado(repo, "sem.migracao");
    const { fonte, varrer } = fonteCom(new Map([["sem.migracao", varredura]]), () => new Map());
    const r = await coletarRadar({ fonte, repositorio: { ...repo, carrosseisCortados: async () => { throw new Error("42883"); } }, agora: () => AGORA });
    expect(varrer).not.toHaveBeenCalled();
    expect(r.parou).toBeNull();
    const semRecurso = { ...repo };
    delete semRecurso.carrosseisCortados;
    expect((await coletarRadar({ fonte, repositorio: semRecurso, agora: () => AGORA })).chamadas).toBe(0);
  });
});

// ---------- A fila de análise do cron ----------

describe("análise do cron: os carrosséis relidos voltam uma vez", () => {
  const relido = (extra: Partial<PostPendente> = {}): PostPendente => ({
    id: "relido", nicho: "fintech", usuario: "conta", media_type: "CAROUSEL_ALBUM", media_product_type: "FEED", legenda: "5 passos",
    media_url: null, thumbnail_url: null, filhos_urls: lam(10), curtidas: 900, comentarios: 30, visualizacoes: null, multiplo: 9, seguidores_na_leitura: 20_000, ...extra,
  });
  const haiku = (): LLM => ({ nome: "claude:claude-haiku-4-5", gerar: async () => "", gerarComAnexos: async () => "{}" });

  function repoFalso(pendentes: PostPendente[], relidos: PostPendente[]) {
    const gravados: string[] = [];
    const pedidos: unknown[] = [];
    const repo: RepositorioAnalise = {
      pendentes: async () => pendentes,
      laminasRelidas: async (op) => (pedidos.push(op), relidos),
      custoDesde: async () => 0,
      gravar: async (id) => void gravados.push(id),
      guardarMiniatura: async () => undefined,
    };
    return { repo, gravados, pedidos };
  }

  it("depois dos pendentes, pelo nicho da coleta, com o link fresco", async () => {
    const { repo, gravados, pedidos } = repoFalso([], [relido()]);
    await analisarViraisPendentes({ llm: haiku(), repositorio: repo, baixar: async () => Buffer.from("x"), fonteImagem: null, fonteVideo: null, nicho: "fintech", agora: new Date(AGORA) });
    expect(pedidos).toEqual([{ lidosDesde: new Date(AGORA - 2 * DIA).toISOString(), limite: 30, nicho: "fintech" }]);
    expect(gravados).toEqual(["relido"]);
  });

  it("com a fila cheia de pendentes, não busca; link vencido espera a recoleta", async () => {
    const cheio = repoFalso([relido({ id: "pendente" })], [relido()]);
    await analisarViraisPendentes({ llm: haiku(), repositorio: cheio.repo, baixar: async () => Buffer.from("x"), fonteImagem: null, fonteVideo: null, limite: 1, agora: new Date(AGORA) });
    expect(cheio.pedidos).toEqual([]);
    const vencido = repoFalso([], [relido({ filhos_urls: [cdn(1, AGORA - DIA), ...lam(9)] })]);
    const r = await analisarViraisPendentes({ llm: haiku(), repositorio: vencido.repo, baixar: async () => Buffer.from("x"), fonteImagem: null, fonteVideo: null, agora: new Date(AGORA) });
    expect(vencido.gravados).toEqual([]);
    expect(r.aguardando_recoleta).toBe(1);
  });
});

describe("SQL 202610020190: só aditiva", () => {
  const ler = () => readFileSync("supabase/migrations/202610020190_rodada13_radar_laminas_cortadas.sql", "utf8");

  it("coluna anulável, funções novas só para a service role, nada apagado nem redefinido", () => {
    const sql = ler();
    expect(sql).toMatch(/alter table public\.nicho_posts add column if not exists laminas_relidas_em timestamptz;/);
    for (const f of ["radar_carrosseis_cortados(integer, text)", "radar_gravar_laminas_relidas(jsonb)", "carrosseis_relidos_para_analisar(timestamptz, integer, text)"]) {
      expect(sql).toContain(`revoke all on function public.${f} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${f} to service_role;`);
    }
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b|\btruncate\b|create or replace/i);
  });

  it("os critérios: 3 lâminas, receita de até 3, modelo, ainda não relido; reanálise só com mais de 3 e a análise que viu até 3", () => {
    const sql = ler();
    expect(sql).toMatch(/jsonb_array_length\(p\.filhos_urls\) = 3/);
    expect(sql).toMatch(/p\.laminas_relidas_em is null/);
    expect(sql).toMatch(/jsonb_array_length\(a\.receita->'laminas'\) <= 3/);
    expect(sql).toMatch(/order by p\.multiplo desc nulls last/);
    expect(sql).toMatch(/jsonb_array_length\(p\.filhos_urls\) > 3/);
    expect(sql).toMatch(/a\.tentativas < 3/);
  });
});
