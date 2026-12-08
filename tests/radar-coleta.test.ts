import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calcularLeitura, coletarRadar, ehPromocional, idiomaDoTexto, mediana, MINIMO_POSTS_DO_TIPO, passaDoPiso, PESO_COMENTARIO, PISO_ENGAJAMENTO_FEED,
  PISO_ENGAJAMENTO_FRACAO_SEGUIDORES, PISO_VISUALIZACOES_POR_SEGUIDOR, PISO_VISUALIZACOES_REELS, recalcularRadar, TETO_PISO_VISUALIZACOES,
} from "@/lib/radar/coleta";
import { ehViral, ErroFonte, faixaDeSeguidores, type FonteRadar, type LeituraPerfil, type PostLido } from "@/lib/radar/contrato";
import { camposBusinessDiscovery, camposDetalhe, camposVarredura, definirFetchMeta, erroDaMeta, fonteMeta, lerBusinessDiscovery, usoDaCota } from "@/lib/radar/fontes/meta";
import { fonteSimulada, respostaSimulada } from "@/lib/radar/fontes/simulada";
import { repositorioEmMemoria } from "./radar-memoria";

const DIA = 86_400_000;
const AGORA = Date.parse("2026-09-29T12:00:00Z");

const post = (id: string, curtidas: number | null, dias: number, extra: Partial<PostLido> = {}): PostLido => ({
  id,
  media_type: "CAROUSEL_ALBUM",
  media_product_type: "FEED",
  legenda: "Como montar o fluxo de caixa da sua empresa sem planilha complicada",
  permalink: `https://www.instagram.com/p/${id}/`,
  publicado_em: new Date(AGORA - dias * DIA).toISOString(),
  curtidas,
  comentarios: curtidas === null ? 3 : 10,
  visualizacoes: null,
  media_url: null,
  thumbnail_url: null,
  filhos_urls: [],
  ...extra,
});

const leitura = (posts: PostLido[], seguidores = 20_000): LeituraPerfil => ({ usuario: "perfil", ig_id: "1", nome: "Perfil", seguidores, posts, chamadas: 1 });

afterEach(() => {
  definirFetchMeta(null);
  vi.unstubAllEnvs();
});

describe("múltiplo e viral", () => {
  it("feed compara com feed por curtidas + meio comentário; viral pede 5x com 7 dias e o piso absoluto", () => {
    // 20 mil seguidores: piso de feed = max(200, 100) = 200.
    const posts = [post("a", 90, 10), post("b", 100, 12), post("c", 110, 14), post("f", 105, 15), post("g", 95, 16), post("d", 590, 9), post("e", 590, 3)];
    const c = calcularLeitura(leitura(posts), "meta-business-discovery", AGORA);
    // Comentário vale meia curtida (10 comentários = 5): mediana de 95, 100, 105, 110, 115, 595, 595.
    expect(c.perfil.mediana_engajamento).toBe(110);
    const d = c.posts.find((p) => p.id === "d")!;
    expect(d.multiplo).toBe(5.41);
    expect(d).toMatchObject({ viral: true, tipo_medida: "feed", promocional: false, engajamento: 600 });
    // Mesmo múltiplo com 3 dias de vida: ainda não conta (perfil com menos de 50 mil).
    expect(c.posts.find((p) => p.id === "e")!.viral).toBe(false);
  });

  it("caso amaro: Reels com poucas visualizações não viraliza contra a mediana do feed", () => {
    // Perfil grande de feed (curtidas altas) e só 2 Reels: sem 5 Reels, Reels não tem normal nem múltiplo.
    const feed = Array.from({ length: 8 }, (_, i) => post(`f${i}`, 3000 + i * 100, 20 + i));
    const reels = [
      post("r1", 56, 12, { media_type: "VIDEO", media_product_type: "REELS", visualizacoes: 4607 }),
      post("r2", 40, 13, { media_type: "VIDEO", media_product_type: "REELS", visualizacoes: 3000 }),
    ];
    const c = calcularLeitura(leitura([...feed, ...reels], 900_000), "meta-business-discovery", AGORA);
    const r1 = c.posts.find((p) => p.id === "r1")!;
    expect(r1).toMatchObject({ tipo_medida: "reels", multiplo: null, viral: false });
    expect(c.perfil.mediana_visualizacoes).toBeNull();
  });

  it("Reels com Reels pelas visualizações, com o piso de 10 mil ou 2x os seguidores", () => {
    const reel = (id: string, vis: number, dias = 10) => post(id, 100, dias, { media_type: "VIDEO", media_product_type: "REELS", visualizacoes: vis });
    const base = [reel("r1", 2000), reel("r2", 2100), reel("r3", 1900), reel("r4", 2000), reel("r5", 2050)];
    // 20 mil seguidores: piso = max(10 mil, 40 mil) = 40 mil.
    const c = calcularLeitura(leitura([...base, reel("fraco", 12_000), reel("forte", 45_000)], 20_000), "meta-business-discovery", AGORA);
    const fraco = c.posts.find((p) => p.id === "fraco")!;
    expect(fraco.multiplo).toBe(5.85);
    expect(fraco.viral).toBe(false);
    expect(c.posts.find((p) => p.id === "forte")!.viral).toBe(true);
    // Feed pequeno: mesmo com múltiplo alto, abaixo de 200 curtidas + comentários não é viral.
    const pequeno = [post("a", 10, 10), post("b", 12, 11), post("c", 11, 12), post("d", 9, 13), post("e", 10, 14), post("x", 150, 9)];
    const cp = calcularLeitura(leitura(pequeno, 3_000), "meta-business-discovery", AGORA);
    expect(cp.posts.find((p) => p.id === "x")!.multiplo).toBe(10);
    expect(cp.posts.find((p) => p.id === "x")!.viral).toBe(false);
  });

  it("caso e_commercebrasil: sorteio com milhares de comentários nunca é viral nem modelo", () => {
    const base = Array.from({ length: 6 }, (_, i) => post(`b${i}`, 300, 10 + i));
    const sorteio = post("s", 400, 9, { comentarios: 2555, legenda: "SORTEIO 🎁 Para concorrer: siga o perfil e marque 3 amigos. Regulamento no link." });
    const c = calcularLeitura(leitura([...base, sorteio], 40_000), "meta-business-discovery", AGORA);
    const s = c.posts.find((p) => p.id === "s")!;
    expect(s.promocional).toBe(true);
    expect(s.viral).toBe(false);
    for (const leg of ["Concorra a um kit completo", "Use o cupom VOLTA10", "Giveaway de aniversário", "20% OFF só hoje", "Outlet com até 60% nas peças"]) expect(ehPromocional(leg)).toBe(true);
    for (const leg of ["Como concorrer com grandes marcas sem verba", "Marque um amigo que precisa ver isso", "A promoção que mudou minha carreira"]) expect(ehPromocional(leg)).toBe(false);
    // Cupom no fim de um post de rotina não faz dele promoção; sorteio no fim, sim.
    const rotina = `As pessoas mais bem-sucedidas tomam menos decisões porque têm uma coisa em comum: rotina. ${"Eu começo o dia assim. ".repeat(8)}`;
    expect(ehPromocional(`${rotina} Use meu cupom CICI10.`)).toBe(false);
    expect(ehPromocional(`${rotina} Sorteio no último slide, regulamento na bio.`)).toBe(true);
  });

  it("os pisos e pesos estão nas constantes", () => {
    expect({ MINIMO_POSTS_DO_TIPO, PESO_COMENTARIO, PISO_ENGAJAMENTO_FEED, PISO_ENGAJAMENTO_FRACAO_SEGUIDORES, PISO_VISUALIZACOES_REELS, PISO_VISUALIZACOES_POR_SEGUIDOR }).toEqual({
      MINIMO_POSTS_DO_TIPO: 5, PESO_COMENTARIO: 0.5, PISO_ENGAJAMENTO_FEED: 200, PISO_ENGAJAMENTO_FRACAO_SEGUIDORES: 0.005, PISO_VISUALIZACOES_REELS: 10_000, PISO_VISUALIZACOES_POR_SEGUIDOR: 2,
    });
    expect(TETO_PISO_VISUALIZACOES).toBe(1_000_000);
    // Conta gigante: 2x os seguidores seria 26,8 milhões; o piso para em 1 milhão.
    expect(passaDoPiso({ curtidas: 20010, comentarios: 614, visualizacoes: 5_904_806 }, "reels_visualizacoes", 13_416_269)).toBe(true);
    expect(passaDoPiso({ curtidas: 1, comentarios: 0, visualizacoes: 999_999 }, "reels_visualizacoes", 13_416_269)).toBe(false);
    // Conta média: vale 2x os seguidores (488 mil seguidores: 977 mil visualizações).
    expect(passaDoPiso({ curtidas: 111, comentarios: 5, visualizacoes: 359_173 }, "reels_visualizacoes", 488_817)).toBe(false);
    expect(passaDoPiso({ curtidas: 600, comentarios: 0, visualizacoes: null }, "engajamento", 200_000)).toBe(false);
    expect(passaDoPiso({ curtidas: 1000, comentarios: 0, visualizacoes: null }, "engajamento", 200_000)).toBe(true);
  });

  it("recalcula os posts já coletados com as regras novas", async () => {
    const repo = repositorioEmMemoria();
    const p = await repo.salvarPerfil({ nicho: "ecommerce-dtc", usuario: "loja", origem: "curadoria" });
    const base = Array.from({ length: 6 }, (_, i) => post(`b${i}`, 300, 10 + i));
    const sorteio = post("s", 400, 9, { comentarios: 2555, legenda: "Sorteio! Para concorrer marque 2 amigos" });
    // Gravado com a regra antiga (viral) para ver o recálculo desfazer.
    const antiga = calcularLeitura(leitura([...base, sorteio], 40_000), "meta-business-discovery", AGORA);
    antiga.posts.find((x) => x.id === "s")!.viral = true;
    await repo.gravarLeitura(p.id, antiga);
    repo.m.perfis.get(p.id)!.seguidores = 40_000;
    const r = await recalcularRadar({ repositorio: repo, agora: AGORA });
    expect(r).toMatchObject({ perfis: 1, posts: 7, virais_depois: 0, promocionais: 1 });
    expect(repo.m.posts.get("s")!.viral).toBe(false);
  });

  it("perfil acima de 50 mil seguidores: 3x já é viral, sem esperar 7 dias", () => {
    expect(ehViral(3, 60_000, new Date(AGORA - DIA).toISOString(), AGORA)).toBe(true);
    expect(ehViral(3, 40_000, new Date(AGORA - 30 * DIA).toISOString(), AGORA)).toBe(false);
    expect(ehViral(null, 1e6, null, AGORA)).toBe(false);
  });

  it("curtidas escondidas não viram zero", () => {
    const posts = [...Array.from({ length: 5 }, (_, i) => post(`a${i}`, 100, 10 + i)), post("x", null, 10)];
    const c = calcularLeitura(leitura(posts), "simulada", AGORA);
    expect(c.posts.find((p) => p.id === "x")!).toMatchObject({ engajamento: null, multiplo: null, viral: false });
  });

  it("mediana, idioma e faixa de seguidores", () => {
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([])).toBeNull();
    expect(idiomaDoTexto("Como você organiza o caixa da sua empresa quando não tem tempo")).toBe("pt");
    expect(idiomaDoTexto("How to build the pipeline your team will actually use")).toBe("en");
    expect(idiomaDoTexto("ok")).toBeNull();
    expect(faixaDeSeguidores(9_999)).toBe("ate_10k");
    expect(faixaDeSeguidores(50_000)).toBe("50k_200k");
    expect(faixaDeSeguidores(null)).toBeNull();
  });
});

describe("fonte da Meta (Business Discovery)", () => {
  it("pede os campos oficiais, lê a resposta e nunca põe o token no erro", async () => {
    vi.stubEnv("META_GRAPH_TOKEN", "EAAtoken-secreto");
    vi.stubEnv("META_IG_USER_ID", "17841414350694178");
    const chamadas: string[] = [];
    definirFetchMeta(async (url) => {
      chamadas.push(String(url));
      return new Response(JSON.stringify(respostaSimulada("nubank", 5, AGORA)), { status: 200, headers: { "x-app-usage": '{"call_count":42,"total_time":3}' } });
    });
    const f = fonteMeta();
    expect(f.disponivel()).toEqual({ ok: true });
    const l = await f.lerPerfil("@NuBank");
    expect(l.usuario).toBe("nubank");
    expect(l.posts).toHaveLength(5);
    expect(l.bio).toContain("exemplo");
    expect(chamadas[0]).toContain("/v23.0/17841414350694178?");
    expect(decodeURIComponent(chamadas[0])).toContain("business_discovery.username(nubank){id,username,name,biography,followers_count,media_count");
    expect(f.ultimoUsoDaCota()).toBe(42);

    definirFetchMeta(async () => new Response(JSON.stringify({ error: { code: 190, message: "Error validating access token EAAtoken-secreto" } }), { status: 400 }));
    const erro = await f.lerPerfil("nubank").catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroFonte);
    expect((erro as ErroFonte).tipo).toBe("token_invalido");
    expect((erro as Error).message).not.toContain("EAAtoken");
  });

  it("varredura leve pede só números; detalhe pede legenda e mídias; o pico da cota fica por medida", async () => {
    vi.stubEnv("META_GRAPH_TOKEN", "t");
    vi.stubEnv("META_IG_USER_ID", "17841414350694178");
    const campos: string[] = [];
    const usos = ['{"call_count":10,"total_cputime":2,"total_time":30}', '{"call_count":12,"total_cputime":5,"total_time":28}'];
    definirFetchMeta(async (url) => {
      campos.push(new URL(String(url)).searchParams.get("fields")!);
      return new Response(JSON.stringify(respostaSimulada("conta", 12, AGORA)), { status: 200, headers: { "x-app-usage": usos[campos.length - 1] ?? usos[0] } });
    });
    const f = fonteMeta();
    const leve = await f.varrer!("conta", { limitePosts: 12, comPerfil: false });
    expect(campos[0]).toBe("business_discovery.username(conta){followers_count,media_count,media.limit(12){id,like_count,comments_count,view_count,media_type,media_product_type,timestamp,permalink}}");
    expect(leve.posts).toHaveLength(12);
    const d = await f.detalhar!("conta", { limitePosts: 4 });
    expect(campos[1]).toBe("business_discovery.username(conta){media.limit(4){id,caption,media_url,thumbnail_url,children{media_url,media_type,thumbnail_url}}}");
    expect(d.detalhes.size).toBe(12);
    expect(f.picoDaCota!()).toEqual({ call_count: 12, total_cputime: 5, total_time: 30 });
    expect(f.ultimoUsoDaCota()).toBe(28);
    expect(camposVarredura("conta", 30, true)).toContain("{id,username,name,biography,followers_count");
    expect(camposDetalhe("conta", 3, false)).not.toContain("children");
  });

  it("sem token ou sem a conta, fica desligada com o motivo", () => {
    vi.stubEnv("META_GRAPH_TOKEN", "");
    expect(fonteMeta().disponivel()).toMatchObject({ ok: false, motivo: expect.stringContaining("META_GRAPH_TOKEN") });
    vi.stubEnv("META_GRAPH_TOKEN", "x");
    vi.stubEnv("META_IG_USER_ID", "");
    expect(fonteMeta().disponivel()).toMatchObject({ ok: false, motivo: expect.stringContaining("META_IG_USER_ID") });
  });

  it("recusa de children aninhado: tenta de novo sem, uma vez", async () => {
    vi.stubEnv("META_GRAPH_TOKEN", "t");
    vi.stubEnv("META_IG_USER_ID", "17841414350694178");
    let n = 0;
    definirFetchMeta(async (url) => {
      n++;
      if (decodeURIComponent(String(url)).includes("children")) return new Response(JSON.stringify({ error: { code: 100, message: "(#100) Tried accessing nonexisting field (children)" } }), { status: 400 });
      return new Response(JSON.stringify(respostaSimulada("conta", 2, AGORA)), { status: 200 });
    });
    const l = await fonteMeta().lerPerfil("conta");
    expect(n).toBe(2);
    expect(l.chamadas).toBe(2);
  });

  it("traduz os erros da Graph API", () => {
    expect(erroDaMeta(400, { error: { code: 4 } }).tipo).toBe("limite");
    expect(erroDaMeta(400, { error: { code: 100, error_subcode: 2207013 } }).tipo).toBe("nao_profissional");
    expect(erroDaMeta(400, { error: { code: 110 } }).tipo).toBe("nao_profissional");
    expect(erroDaMeta(500, {}).tipo).toBe("rede");
    expect(camposBusinessDiscovery("x", 3, false)).not.toContain("children");
    expect(usoDaCota(new Headers({ "x-business-use-case-usage": '{"1":[{"call_count":10,"total_cputime":77}]}' }))).toBe(77);
    expect(usoDaCota(new Headers())).toBeNull();
  });

  it("a resposta sem business_discovery é inválida", () => {
    expect(() => lerBusinessDiscovery({ id: "1" }, "x", 1)).toThrow(ErroFonte);
  });
});

describe("coleta leve (cota do app)", () => {
  it("primeira leitura: 12 posts com nome e bio, só números; detalhe só nos perfis com candidato, até o candidato", async () => {
    const repo = repositorioEmMemoria();
    for (const u of ["conta.a", "conta.b", "conta.c", "conta.d", "conta.e", "conta.f"]) await repo.salvarPerfil({ nicho: "fintech", usuario: u, origem: "curadoria" });
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    const r = await coletarRadar({ fonte, repositorio: repo });
    expect(r.perfis_lidos).toBe(6);
    expect(fonte.contagem.completas).toBe(0);
    expect(fonte.contagem.leves).toBe(6);
    expect(varrer.mock.calls.every(([, o]) => o.limitePosts === 12 && o.comPerfil)).toBe(true);
    // Detalhe só de quem tem candidato, e nunca os 30 posts de todos.
    expect(fonte.contagem.detalhes).toBe(r.detalhes);
    expect(fonte.contagem.detalhes).toBeLessThanOrEqual(6);
    expect(fonte.contagem.posts_detalhados).toBeLessThanOrEqual(12 * r.detalhes);
    expect(r.chamadas).toBe(6 + r.detalhes);
    // Todo viral gravado tem a legenda (o sorteio foi checado antes de marcar).
    const virais = [...repo.m.posts.values()].filter((p) => p.viral);
    expect(virais.every((p) => String(p.legenda).length > 0)).toBe(true);
  });

  it("releitura: 12 posts sem nome e bio, o normal usa o histórico do banco e a legenda guardada não se perde", async () => {
    const repo = repositorioEmMemoria();
    const perfil = await repo.salvarPerfil({ nicho: "fintech", usuario: "conta.a", origem: "curadoria" });
    await coletarRadar({ fonte: fonteSimulada({ agora: AGORA }), repositorio: repo });
    const legendas = new Map([...repo.m.posts.values()].filter((p) => p.legenda).map((p) => [p.id, p.legenda]));
    const mediana = repo.m.perfis.get(perfil.id)!.mediana_engajamento;
    repo.m.perfis.get(perfil.id)!.ultima_coleta = new Date(AGORA - 30 * 3_600_000).toISOString();
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    const r = await coletarRadar({ fonte, repositorio: repo });
    expect(r.perfis_lidos).toBe(1);
    expect(varrer.mock.calls[0][1]).toMatchObject({ limitePosts: 12, comPerfil: false });
    // Os virais de ontem já têm legenda e continuam virais: nada a detalhar de novo.
    expect(fonte.contagem.detalhes).toBe(0);
    expect(repo.m.perfis.get(perfil.id)!.mediana_engajamento).toBe(mediana);
    expect(repo.m.perfis.get(perfil.id)!.posts_lidos).toBe(12);
    for (const [id, leg] of legendas) expect(repo.m.posts.get(String(id))!.legenda).toBe(leg);
  });

  it("o normal se forma com os posts já guardados: com 20 de ontem e 12 de hoje, o post forte de hoje vira candidato", async () => {
    const repo = repositorioEmMemoria();
    const perfil = await repo.salvarPerfil({ nicho: "fintech", usuario: "acumula", origem: "curadoria" });
    // Ontem: 20 posts de feed no normal (100 curtidas), já gravados.
    const ontem = Array.from({ length: 20 }, (_, i) => post(`o${i}`, 100, 12 + i, { legenda: "post antigo" }));
    await repo.gravarLeitura(perfil.id, calcularLeitura(leitura(ontem, 20_000), "meta-business-discovery", AGORA));
    repo.m.perfis.get(perfil.id)!.ultima_coleta = new Date(AGORA - 30 * 3_600_000).toISOString();
    // Hoje: a varredura de 12 posts traz um post de 900 curtidas (sem legenda na varredura leve).
    const hoje = [post("forte", 900, 8, { legenda: "" }), ...Array.from({ length: 11 }, (_, i) => post(`h${i}`, 100, 9 + i, { legenda: "" }))];
    const detalhar = vi.fn(async (_u: string, o: { limitePosts: number }) => ({
      detalhes: new Map([["forte", { legenda: "5 erros que travam o seu caixa", media_url: "https://cdn/x.jpg", thumbnail_url: null, filhos_urls: [] }]]),
      chamadas: 1,
      limite: o.limitePosts,
    }));
    const fonte: FonteRadar = {
      id: "meta-business-discovery",
      verificada: true,
      disponivel: () => ({ ok: true }),
      lerPerfil: vi.fn(),
      varrer: async () => ({ ...leitura(hoje, 20_000), chamadas: 1 }),
      detalhar,
    };
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(r).toMatchObject({ perfis_lidos: 1, detalhes: 1, chamadas: 2 });
    // O detalhe pede só até o candidato (a primeira posição).
    expect(detalhar.mock.calls[0][1]).toMatchObject({ limitePosts: 1 });
    expect(repo.m.posts.get("forte")).toMatchObject({ viral: true, legenda: "5 erros que travam o seu caixa", media_url: "https://cdn/x.jpg" });
    expect(repo.m.perfis.get(perfil.id)!.posts_lidos).toBe(30);
  });

  it("R10: viral sem análise ok com o link da mídia vencido pede o detalhe de novo; com análise ok, não", async () => {
    const repo = repositorioEmMemoria();
    const perfil = await repo.salvarPerfil({ nicho: "fintech", usuario: "link.vencido", origem: "curadoria" });
    const vencido = `https://scontent.cdninstagram.com/v/1_n.jpg?_nc_cat=1&oe=${Math.floor((AGORA - DIA) / 1000).toString(16).toUpperCase()}`;
    const forte = post("forte", 900, 8, { legenda: "5 erros que travam o seu caixa", media_type: "IMAGE", media_url: vencido });
    const base = Array.from({ length: 11 }, (_, i) => post(`h${i}`, 100, 9 + i, { legenda: "rotina", media_type: "IMAGE" }));
    await repo.gravarLeitura(perfil.id, calcularLeitura(leitura([forte, ...base], 20_000), "meta-business-discovery", AGORA));
    expect(repo.m.posts.get("forte")!.viral).toBe(true);
    // A varredura leve vem sem legenda nem mídias.
    const leve = [forte, ...base].map((p) => ({ ...p, legenda: "", media_url: null }));
    const detalhar = vi.fn(async (_u: string, o: { limitePosts: number }) => ({
      detalhes: new Map([["forte", { legenda: "5 erros que travam o seu caixa", media_url: "https://cdn/novo.jpg", thumbnail_url: null, filhos_urls: [] }]]),
      chamadas: 1,
      limite: o.limitePosts,
    }));
    const fonte: FonteRadar = {
      id: "meta-business-discovery", verificada: true, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(),
      varrer: async () => ({ ...leitura(leve, 20_000), chamadas: 1 }), detalhar,
    };
    const relida = () => { repo.m.perfis.get(perfil.id)!.ultima_coleta = new Date(AGORA - 30 * 3_600_000).toISOString(); };
    relida();
    const r = await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(r.detalhes).toBe(1);
    expect(detalhar.mock.calls[0][1]).toMatchObject({ limitePosts: 1 });
    expect(repo.m.posts.get("forte")!.media_url).toBe("https://cdn/novo.jpg");
    // Analisado (ok) com o link vencendo de novo: a coleta não gasta chamada com ele.
    repo.m.posts.get("forte")!.media_url = vencido;
    repo.analisar("forte", { formato: "imagem-unica", tipo_gancho: "numero" });
    relida();
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA });
    expect(detalhar).toHaveBeenCalledTimes(1);
  });

  it("R10: perfil que nunca foi lido com sucesso volta na frente da rotação (nichos sem posts depois da queda da Meta)", async () => {
    const repo = repositorioEmMemoria();
    const lido = await repo.salvarPerfil({ nicho: "fintech", usuario: "ja.lido", origem: "curadoria" });
    const caiu = await repo.salvarPerfil({ nicho: "advocacia", usuario: "caiu.na.queda", origem: "curadoria" });
    // ja.lido: 25 h atrás com posts (vence em 20 h). caiu: falhou na queda 10 h atrás e ficou sem nenhum post (os nichos
    // novos esperariam 36 h).
    Object.assign(repo.m.perfis.get(lido.id)!, { ultima_coleta: new Date(AGORA - 25 * 3_600_000).toISOString(), posts_lidos: 12 });
    Object.assign(repo.m.perfis.get(caiu.id)!, { ultima_coleta: new Date(AGORA - 10 * 3_600_000).toISOString(), posts_lidos: 0 });
    const fonte = fonteSimulada({ agora: AGORA });
    const varrer = vi.spyOn(fonte, "varrer");
    await coletarRadar({ fonte, repositorio: repo, agora: () => AGORA, orcamentoChamadas: 1 });
    expect(varrer.mock.calls.map(([u]) => u)).toEqual(["caiu.na.queda"]);
    // Lido há menos de 3 h: não volta toda hora.
    const outro = repositorioEmMemoria();
    const recente = await outro.salvarPerfil({ nicho: "advocacia", usuario: "tentou.agora", origem: "curadoria" });
    Object.assign(outro.m.perfis.get(recente.id)!, { ultima_coleta: new Date(AGORA - 2 * 3_600_000).toISOString(), posts_lidos: 0 });
    const r = await coletarRadar({ fonte: fonteSimulada({ agora: AGORA }), repositorio: outro, agora: () => AGORA });
    expect(r.perfis_lidos).toBe(0);
  });

  it("registra o tempo médio que cada consulta somou na cota", async () => {
    const repo = repositorioEmMemoria();
    for (let i = 0; i < 4; i++) await repo.salvarPerfil({ nicho: "edtech", usuario: `t.${i}`, origem: "curadoria" });
    const fonte = fonteSimulada({ agora: AGORA, custoCota: { completa: 5, leve: 1.5, detalhe: 3 } });
    const r = await coletarRadar({ fonte, repositorio: repo });
    expect(r.tempo_por_consulta).toBeGreaterThanOrEqual(1.5);
    expect(r.tempo_por_consulta).toBeLessThanOrEqual(3);
    expect(repo.m.coletas[0].tempo_por_consulta).toBe(r.tempo_por_consulta);
  });

  it("candidato com legenda de sorteio no detalhe não vira viral", async () => {
    const repo = repositorioEmMemoria();
    await repo.salvarPerfil({ nicho: "fintech", usuario: "conta.a", origem: "curadoria" });
    const repo0 = repositorioEmMemoria();
    await repo0.salvarPerfil({ nicho: "fintech", usuario: "conta.a", origem: "curadoria" });
    await coletarRadar({ fonte: fonteSimulada({ agora: AGORA }), repositorio: repo0 });
    const viral = [...repo0.m.posts.values()].find((p) => p.viral)!;
    const comSorteio = fonteSimulada({ agora: AGORA, legendas: { [String(viral.id)]: "SORTEIO! Para concorrer, siga e marque 3 amigos" } });
    await coletarRadar({ fonte: comSorteio, repositorio: repo });
    expect(repo.m.posts.get(String(viral.id))!.viral).toBe(false);
    expect(repo.m.posts.get(String(viral.id))!.legenda).toMatch(/^SORTEIO/);
  });

  it("para em 85% do maior uso da cota e registra o pico da execução", async () => {
    const repo = repositorioEmMemoria();
    for (let i = 0; i < 40; i++) await repo.salvarPerfil({ nicho: "edtech", usuario: `perfil.${i}`, origem: "curadoria" });
    const fonte = fonteSimulada({ agora: AGORA, custoCota: { completa: 5, leve: 2, detalhe: 4 } });
    const r = await coletarRadar({ fonte, repositorio: repo });
    expect(r.parou).toMatch(/^cota da Meta em (8[5-9]|9\d)%$/);
    expect(r.perfis_lidos).toBeLessThan(40);
    expect(r.cota!.total_time).toBeGreaterThanOrEqual(85);
    expect(repo.m.coletas[0]).toMatchObject({ cota: r.cota, detalhes: r.detalhes });
  });
});

describe("coleta", () => {
  it("lê os perfis ativos atrasados, grava posts e virais e registra a coleta", async () => {
    const repo = repositorioEmMemoria();
    await repo.salvarPerfil({ nicho: "fintech", usuario: "conta.um", origem: "curadoria" });
    await repo.salvarPerfil({ nicho: "fintech", usuario: "conta.dois", origem: "curadoria" });
    await repo.salvarPerfil({ nicho: "edtech", usuario: "sugerida", origem: "admirado", status: "sugerido" });
    const analisados: (string | null)[] = [];
    const r = await coletarRadar({
      fonte: fonteSimulada({ agora: AGORA }),
      repositorio: repo,
      depoisDoNicho: async (n) => {
        analisados.push(n);
        return { analisados: 2, custo_usd: 0.02 };
      },
    });
    expect(r.perfis_lidos).toBe(2);
    expect(r.posts_novos).toBe(24);
    expect(r.nichos).toEqual(["fintech"]);
    expect(analisados).toEqual(["fintech"]);
    expect(r.analisados).toBe(2);
    expect(repo.m.coletas[0]).toMatchObject({ perfis_lidos: 2, posts_novos: 24, analisados: 2, custo_usd: 0.02 });
    // O sugerido não é lido até o time aprovar.
    expect([...repo.m.posts.values()].every((p) => p.nicho === "fintech")).toBe(true);
    // Na mesma hora, ninguém é lido de novo.
    const de_novo = await coletarRadar({ fonte: fonteSimulada({ agora: AGORA }), repositorio: repo });
    expect(de_novo.perfis_lidos).toBe(0);
  });

  it("conta que a API oficial diz não ser profissional é pausada na hora; limite da Meta para a execução", async () => {
    const repo = repositorioEmMemoria();
    const a = await repo.salvarPerfil({ nicho: "fintech", usuario: "pessoal", origem: "curadoria" });
    await repo.salvarPerfil({ nicho: "fintech", usuario: "outra", origem: "curadoria" });
    const r = await coletarRadar({ fonte: fonteSimulada({ inexistentes: ["pessoal"], agora: AGORA }), repositorio: repo });
    expect(r.falhas).toBe(1);
    expect(repo.m.perfis.get(a.id)).toMatchObject({ status: "pausado", ultimo_erro: expect.stringContaining("profissional") });

    const repo2 = repositorioEmMemoria();
    await repo2.salvarPerfil({ nicho: "fintech", usuario: "um", origem: "curadoria" });
    await repo2.salvarPerfil({ nicho: "fintech", usuario: "dois", origem: "curadoria" });
    const limitada: FonteRadar = {
      id: "meta-business-discovery",
      verificada: true,
      disponivel: () => ({ ok: true }),
      lerPerfil: async () => {
        throw new ErroFonte("limite", "Limite de chamadas da Meta atingido.");
      },
    };
    const r2 = await coletarRadar({ fonte: limitada, repositorio: repo2 });
    expect(r2.parou).toContain("Limite");
    expect(r2.chamadas).toBe(1);
    expect([...repo2.m.perfis.values()].every((p) => p.status === "ativo")).toBe(true);
  });

  it("app bloqueado pela Meta (código 200, 30/09/2026) para a coleta sem marcar falha nos perfis", async () => {
    const e = erroDaMeta(400, { error: { code: 200, message: "API access blocked.", type: "OAuthException" } });
    expect(e.tipo).toBe("app_bloqueado");
    expect(e.message).toContain("API access blocked");
    expect(erroDaMeta(400, { error: { code: 10, message: "Application does not have permission" } }).tipo).toBe("app_bloqueado");
    const repo = repositorioEmMemoria();
    await repo.salvarPerfil({ nicho: "fintech", usuario: "um", origem: "curadoria" });
    await repo.salvarPerfil({ nicho: "fintech", usuario: "dois", origem: "curadoria" });
    const bloqueada: FonteRadar = {
      id: "meta-business-discovery",
      verificada: true,
      disponivel: () => ({ ok: true }),
      lerPerfil: async () => { throw e; },
    };
    const r = await coletarRadar({ fonte: bloqueada, repositorio: repo });
    expect(r.parou).toContain("bloqueou");
    expect(r.falhas).toBe(0);
    expect(r.chamadas).toBe(1);
    expect([...repo.m.perfis.values()].every((p) => p.status === "ativo" && !p.falhas_seguidas)).toBe(true);
  });

  it("respeita o orçamento de chamadas e não roda com a fonte desligada", async () => {
    const repo = repositorioEmMemoria();
    for (const u of ["a1", "a2", "a3", "a4"]) await repo.salvarPerfil({ nicho: "saas-b2b", usuario: u, origem: "curadoria" });
    const r = await coletarRadar({ fonte: fonteSimulada({ agora: AGORA }), repositorio: repo, orcamentoChamadas: 2 });
    // Cada perfil gasta 1 consulta leve e, com candidato a viral, mais 1 de detalhe.
    expect(r.perfis_lidos).toBeGreaterThanOrEqual(1);
    expect(r.perfis_lidos).toBeLessThan(4);
    expect(r.parou).toBe("orçamento de chamadas da hora");
    const desligada: FonteRadar = { id: "meta-business-discovery", verificada: true, disponivel: () => ({ ok: false, motivo: "Radar desligado." }), lerPerfil: vi.fn() };
    const r2 = await coletarRadar({ fonte: desligada, repositorio: repo });
    expect(r2.parou).toBe("Radar desligado.");
    expect(desligada.lerPerfil).not.toHaveBeenCalled();
  });
});
