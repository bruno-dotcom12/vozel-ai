import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { definirRepositorioRadar, VERSAO_MINIMA_MODELO } from "@/lib/radar/banco";
import { calcularLeitura } from "@/lib/radar/coleta";
import { buscarVirais, curadoriaComoRadar, esquecerCuradoria, fraseDoNicho, linkDaRede, numeroForte, paraParecido, passaNoFiltro, viraisDoNicho, viraisParecidos } from "@/lib/radar/consultas";
import { filtroDaUrl, filtroRadarSchema, type ViralRadar } from "@/lib/radar/contrato";
import { definirFonteRadar } from "@/lib/radar/fontes";
import { respostaSimulada } from "@/lib/radar/fontes/simulada";
import { lerBusinessDiscovery } from "@/lib/radar/fontes/meta";
import { catalogoVivoDoNicho, notaDaProva, provaDoPadrao } from "@/lib/radar/catalogo-vivo";
import { comPorQueEste, ordenarParaOLote, padraoDeCadaPost, padroesFortes, revalidarProvas, umaNotaPorPauta } from "@/lib/radar/motor";
import { itensDoArquivo } from "@/lib/virais";
import { construirCatalogo, padroesDoNicho } from "@/lib/virais/catalogo";
import type { PostGerado } from "@/lib/types";
import { repositorioEmMemoria } from "./radar-memoria";

vi.mock("@/lib/radar/miniaturas", () => ({
  urlsDasMiniaturas: async (caminhos: (string | null)[]) =>
    Object.fromEntries(caminhos.filter((c): c is string => !!c).map((c) => [c, `https://assinado.exemplo/${c}?token=x`])),
}));

const AGORA = Date.now();
const itens = itensDoArquivo();

/**
 * Perfis de fintech coletados (respostas da fonte simulada, gravadas como fonte real: a prova com número só vale para
 * dado real desde o PR #31 do Artur Castro); os n posts de maior múltiplo (repartidos entre os perfis) viram modelos
 * analisados: carrossel com gancho de número, gatilho checklist. `fonte: "simulada"` grava como simulado.
 */
async function radarComViral(n = 4, perfis = ["conta.fin", "conta.dois"], fonte: "simulada" | "meta-business-discovery" = "meta-business-discovery") {
  const repo = repositorioEmMemoria();
  const porPerfil: Record<string, unknown>[][] = [];
  for (const u of perfis) {
    const perfil = await repo.salvarPerfil({ nicho: "fintech", usuario: u, origem: "curadoria", pais: "BR" });
    const leitura = lerBusinessDiscovery(respostaSimulada(u, 30, AGORA), u, 1);
    await repo.gravarLeitura(perfil.id, calcularLeitura(leitura, fonte, AGORA));
    porPerfil.push([...repo.m.posts.values()].filter((p) => p.perfil_id === perfil.id).sort((a, b) => Number(b.multiplo) - Number(a.multiplo)));
  }
  const top = Array.from({ length: n }, (_, i) => porPerfil[i % porPerfil.length][Math.floor(i / porPerfil.length)]);
  for (const p of top) {
    p.viral = true;
    p.multiplo = Math.max(Number(p.multiplo), 6);
    p.publicado_em = new Date(AGORA - (top.indexOf(p) + 8) * 86_400_000).toISOString();
    repo.analisar(String(p.id), {
      formato: "carrossel", tipo_gancho: "numero", texto_gancho: "5 erros que travam o caixa", estrutura: ["Capa com o número", "Um erro por lâmina"],
      gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem", emocao: "curiosidade", por_que: "Lista curta que dá vontade de conferir depois.",
      miniatura: `fintech/${p.id}.webp`, idioma: "pt",
    });
  }
  return { repo, top };
}

beforeEach(() => {
  esquecerCuradoria();
  definirFonteRadar(null);
});
afterEach(() => {
  definirRepositorioRadar(null);
  definirFonteRadar(undefined);
});

describe("filtro único", () => {
  it("lê a URL com listas, números e booleanos, e recusa valor fora da lista", () => {
    const r = filtroDaUrl(new URLSearchParams("nicho=fintech&formato=carrossel,lista&gatilho_salvar=checklist&periodo_dias=30&multiplo_min=3&so_verificados=1&pais=br&padrao=carrossel--numero&limite=5"));
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ nicho: "fintech", formato: ["carrossel", "lista"], periodo_dias: 30, multiplo_min: 3, so_verificados: true, pais: ["BR"], padrao_id: "carrossel--numero", limite: 5, so_virais: true });
    expect(filtroDaUrl(new URLSearchParams("formato=video,podcast")).success).toBe(false);
    expect(filtroDaUrl(new URLSearchParams("periodo_dias=15")).success).toBe(false);
  });

  it("filtra em memória por gatilho, período, múltiplo e faixa de seguidores", () => {
    const v: ViralRadar = { ...curadoriaComoRadar(itens.find((i) => i.nicho === "fintech")!), fonte: "simulada", verificado: false, publicado_em: new Date(AGORA - 40 * 86_400_000).toISOString(), multiplo: 4, gatilho_salvar: "checklist", perfil: { usuario: "x", nome: null, seguidores: 30_000, origem: "curadoria", pais: "BR" } };
    const f = (x: object) => filtroRadarSchema.parse(x);
    expect(passaNoFiltro(v, f({ nicho: "fintech" }), AGORA)).toBe(true);
    expect(passaNoFiltro(v, f({ periodo_dias: 30 }), AGORA)).toBe(false);
    expect(passaNoFiltro(v, f({ multiplo_min: 5 }), AGORA)).toBe(false);
    expect(passaNoFiltro(v, f({ gatilho_salvar: ["passo_a_passo"] }), AGORA)).toBe(false);
    expect(passaNoFiltro(v, f({ seguidores: ["10k_50k"] }), AGORA)).toBe(true);
    expect(passaNoFiltro(v, f({ so_verificados: true }), AGORA)).toBe(false);
  });
});

describe("consultas", () => {
  it("sem banco, tudo sai da curadoria e a resposta diz que o radar está desligado", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const r = await viraisDoNicho({ nicho: "fintech", limite: 4 });
    expect(r.origem).toBe("curadoria");
    expect(r.radar_ligado).toBe(false);
    expect(r.virais.length).toBeGreaterThan(0);
    expect(r.virais.every((v) => v.link.startsWith("https://") && v.miniatura === null && v.origem === "curadoria")).toBe(true);
    expect(r.frase_nicho).toMatch(/^Na nossa base de posts fortes de Fintech/);
    vi.unstubAllEnvs();
  });

  it("com radar, os virais vivos vêm primeiro, com múltiplo e miniatura assinada, e a frase do nicho usa o radar", async () => {
    const { repo, top } = await radarComViral(4);
    definirRepositorioRadar(repo);
    const r = await viraisDoNicho({ nicho: "fintech", dias: 30, limite: 6 });
    expect(r.origem).toBe("radar");
    expect(r.virais[0]).toMatchObject({ origem: "radar", formato: "carrossel", gatilho_salvar: "checklist", numero: null });
    expect(r.virais[0].perfil).toMatch(/^@conta\./);
    expect(r.virais[0].multiplo).toBeGreaterThanOrEqual(6);
    expect(r.virais[0].miniatura).toMatch(/^https:\/\/assinado\.exemplo\/fintech\//);
    expect(top.map((t) => t.id)).toContain(r.virais[0].id);
    expect(r.frase_nicho).toMatch(/^Checklist em carrossel é o que mais aparece entre os virais de Fintech nos últimos 30 dias \(4 posts, em média \d+(,\d)?x o normal do perfil\)\.$/);
  });

  it("parecidos: os ids do post primeiro, depois o mesmo padrão; sem padrão nem ids é o mesmo que viraisDoNicho", async () => {
    const { repo, top } = await radarComViral(3);
    definirRepositorioRadar(repo);
    const curado = itens.find((i) => i.nicho === "fintech" && i.link_fonte)!;
    const r = await viraisParecidos({ nicho: "fintech", padrao_id: "carrossel--numero", ids: [curado.id], limite: 3 });
    expect(r.virais[0].id).toBe(curado.id);
    expect(r.virais.slice(1).every((v) => top.some((t) => t.id === v.id))).toBe(true);
    const semNada = await viraisParecidos({ nicho: "fintech", limite: 2 });
    expect(semNada.virais).toHaveLength(2);
  });

  it("post que viralizou por sorteio (serve_de_modelo false) não vai para a tela; sem link https também não", async () => {
    const { repo, top } = await radarComViral(2);
    repo.m.analises.get(String(top[0].id))!.serve_de_modelo = false;
    definirRepositorioRadar(repo);
    const r = await viraisDoNicho({ nicho: "fintech", limite: 10 });
    expect(r.virais.some((v) => v.id === top[0].id)).toBe(false);
    expect(paraParecido({ ...curadoriaComoRadar(itens[0]), link: null })).toBeNull();
    expect(paraParecido(itens.find((i) => i.link_fonte)!)).toMatchObject({ origem: "curadoria" });
  });

  it("banco fora do ar cai para a curadoria sem lançar", async () => {
    const repo = repositorioEmMemoria();
    repo.buscarPosts = async () => {
      throw new Error("fora");
    };
    definirRepositorioRadar(repo);
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await buscarVirais({ nicho: "fintech", limite: 3 });
    expect(r.do_radar).toBe(0);
    expect(r.virais).toHaveLength(3);
    erro.mockRestore();
  });

  it("curadoria: link do próprio post na rede e número forte vêm antes de artigo e número fraco", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const r = await buscarVirais({ nicho: "fintech", fontes: ["curadoria"], limite: 100 });
    const chave = (v: ViralRadar) => [linkDaRede(v.link) ? 1 : 0, numeroForte(v.numeros) ? 1 : 0];
    const chaves = r.virais.map(chave);
    for (let i = 1; i < chaves.length; i++) expect(chaves[i - 1][0] * 2 + chaves[i - 1][1]).toBeGreaterThanOrEqual(chaves[i][0] * 2 + chaves[i][1]);
    expect(linkDaRede("https://www.instagram.com/p/abc/")).toBe(true);
    expect(linkDaRede("https://chatterbubble.co/post")).toBe(false);
    expect(numeroForte({ curtidas: 49, comentarios: 3, visualizacoes: null, compartilhamentos: null })).toBe(false);
    vi.unstubAllEnvs();
  });

  it("frase do nicho some sem dado bastante", () => {
    expect(fraseDoNicho("fintech", 30, [], [])).toBeNull();
  });
});

describe("'Por que este post' sem frase interna nem desmentido (B4)", () => {
  it("nenhuma prova, nota ou frase de reserva tem 'Ainda não há', viral, prometer ou jargão, em qualquer nicho", async () => {
    const proibido = /ainda não há|viral|viraliz|promet|garant|gancho|padrão comprovado|sem prometer/i;
    for (const nicho of ["fintech", "healthtech", "edtech", "ecommerce-dtc", "saas-b2b", "marketing-agencias", "servicos-locais", "ia-dev"] as const) {
      const refs = await catalogoVivoDoNicho(nicho, 12, { itens, vivos: [], clientes: [] });
      for (const r of refs) {
        const post = { id: "p", padrao_inspirador: r.padrao.id, formato: r.padrao.formato } as unknown as PostGerado;
        const p = comPorQueEste(post, refs, nicho);
        const texto = [p.por_que_este?.frase, p.por_que_este?.prova, p.por_que_este?.nota_prova].join(" | ");
        expect(texto).not.toMatch(proibido);
      }
    }
    const { repo } = await radarComViral(4, ["conta.fin"]);
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    for (const r of await catalogoVivoDoNicho("fintech", 12, { itens, vivos, clientes: [] })) {
      expect(`${provaDoPadrao(r, "fintech")} ${notaDaProva(r) ?? ""}`).not.toMatch(proibido);
    }
  });

  it("sem exemplo de radar, a prova é o sinal da base do nicho, sem nome de fora nem número solto", async () => {
    const refs = await catalogoVivoDoNicho("fintech", 20, { itens, vivos: [], clientes: [] });
    const provas = refs.map((r) => provaDoPadrao(r, "fintech")).filter((x): x is string => !!x);
    expect(provas.length).toBeGreaterThan(0);
    for (const p of provas) {
      expect(p).toMatch(/^Aparece \d+ vezes entre os posts fortes de Fintech que acompanhamos\.$/);
      expect(p).not.toMatch(/curtidas|visualizações|Mark Cuban|@/);
    }
  });

  it("a nota da prova aparece no máximo uma vez por pauta", () => {
    const post = (id: string, nota?: string) => ({ id, por_que_este: { frase: "f", prova: "p", ...(nota ? { nota_prova: nota } : {}) } }) as unknown as PostGerado;
    const r = umaNotaPorPauta([post("a"), post("b", "n"), post("c", "n"), post("d", "n")]);
    expect(r.map((p) => p.por_que_este?.nota_prova ?? null)).toEqual([null, "n", null, null]);
  });
});

describe("catálogo vivo e seleção antes de escrever", () => {
  it("sem radar nem clientes, a ordem é exatamente a de padroesDoNicho", async () => {
    const vivo = await catalogoVivoDoNicho("fintech", 10, { itens, vivos: [], clientes: [] });
    expect(vivo.map((r) => r.padrao.id)).toEqual(padroesDoNicho(construirCatalogo(itens), "fintech", 10).map((p) => p.id));
    expect(vivo.every((r) => r.vivos.length === 0)).toBe(true);
  });

  it("um padrão com virais recentes sobe, traz os vivos e a prova com número real", async () => {
    const { repo } = await radarComViral(4);
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    // O padrão mais raro da base no nicho, para ver que o radar o empurra para cima.
    const vivo = await catalogoVivoDoNicho("fintech", 10, { itens, vivos, clientes: [] });
    const ref = vivo.find((r) => r.padrao.id === "carrossel--numero")!;
    expect(vivo.indexOf(ref)).toBeLessThan(2);
    expect(ref.vivos).toHaveLength(3);
    expect(ref.forca).toMatchObject({ comprovado: true, virais_90d: 4, perfis: 2, gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem" });
    expect(provaDoPadrao(ref, "fintech")).toMatch(/^Deu certo em 4 posts de 2 perfis diferentes de Fintech nos últimos 90 dias, em média \d+(,\d)?x o normal de cada perfil\.$/);
    // O mesmo grupo vindo da fonte simulada nunca vira prova com número (Artur Castro, PR #31).
    const simulado = await radarComViral(4, ["conta.fin", "conta.dois"], "simulada");
    const vivosSim = await simulado.repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const refSim = (await catalogoVivoDoNicho("fintech", 10, { itens, vivos: vivosSim, clientes: [] })).find((r) => r.padrao.id === "carrossel--numero")!;
    expect(refSim.forca.tem_simulados).toBe(true);
    expect(provaDoPadrao(refSim, "fintech")).toBeUndefined();
  });

  it("nível 3: modelos de um perfil só, ou menos de 3, não comprovam; o motor cai para base e modelos e diz isso", async () => {
    const umPerfil = await radarComViral(4, ["conta.fin"]);
    const vivos1 = await umPerfil.repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const refs1 = await catalogoVivoDoNicho("fintech", 10, { itens, vivos: vivos1, clientes: [] });
    const ref1 = refs1.find((r) => r.padrao.id === "carrossel--numero")!;
    expect(ref1.forca).toMatchObject({ comprovado: false, virais_90d: 4, perfis: 1 });
    // Sem padrão comprovado, a prova abre pelo melhor exemplo real; a limitação vai para a nota à parte.
    expect(provaDoPadrao(ref1, "fintech", null, AGORA)).toMatch(/^Um post assim teve \d+(,\d)?x o normal do perfil, há \d+ dias\.$/);
    expect(notaDaProva(ref1)).toBe("Ainda estamos juntando mais casos como este no seu nicho.");
    const fortes = padroesFortes(refs1, "fintech");
    expect(fortes.every((f) => !f.comprovado)).toBe(true);

    const poucos = await radarComViral(2);
    const vivos2 = await poucos.repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const ref2 = (await catalogoVivoDoNicho("fintech", 10, { itens, vivos: vivos2, clientes: [] })).find((r) => r.padrao.id === "carrossel--numero")!;
    expect(ref2.forca.comprovado).toBe(false);

    // Com um comprovado no nicho, só ele guia o motor.
    const dois = await radarComViral(4);
    const vivos3 = await dois.repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const refs3 = await catalogoVivoDoNicho("fintech", 10, { itens, vivos: vivos3, clientes: [] });
    expect(refs3[0].padrao.id).toBe("carrossel--numero");
    expect(padroesFortes(refs3, "fintech").map((f) => f.id)).toEqual(["carrossel--numero"]);
  });

  it("viral sem análise, com análise de versão anterior à atual ou sem gatilho fica só no radar (fora das telas e do motor)", async () => {
    const { repo, top } = await radarComViral(5);
    repo.m.analises.delete(String(top[0].id));
    repo.m.analises.get(String(top[4].id))!.versao = VERSAO_MINIMA_MODELO - 1;
    Object.assign(repo.m.analises.get(String(top[1].id))!, { gatilho_salvar: "nenhum", gatilho_compartilhar: "nenhum" });
    definirRepositorioRadar(repo);
    const r = await viraisDoNicho({ nicho: "fintech", limite: 20 });
    expect(r.virais.some((v) => [top[0].id, top[1].id, top[4].id].includes(v.id))).toBe(false);
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const ref = (await catalogoVivoDoNicho("fintech", 10, { itens, vivos, clientes: [] })).find((x) => x.padrao.id === "carrossel--numero")!;
    expect(ref.forca).toMatchObject({ virais_90d: 2, comprovado: false });
  });

  it("legenda de sorteio fica fora do motor, do Nicho agora e dos parecidos, mesmo antes da análise", async () => {
    const { repo, top } = await radarComViral(4);
    const sorteio = repo.m.posts.get(String(top[0].id))!;
    sorteio.legenda = "SORTEIO! Para concorrer, siga e marque 3 amigos";
    repo.m.analises.delete(String(top[0].id));
    definirRepositorioRadar(repo);
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    expect(vivos.find((v) => v.id === top[0].id)!.serve_de_modelo).toBe(false);
    const catalogo = await catalogoVivoDoNicho("fintech", 20, { itens, vivos, clientes: [] });
    expect(catalogo.flatMap((r) => r.vivos).some((v) => v.id === top[0].id)).toBe(false);
    expect((await viraisDoNicho({ nicho: "fintech", limite: 20 })).virais.some((v) => v.id === top[0].id)).toBe(false);
    expect((await viraisParecidos({ nicho: "fintech", ids: [String(top[0].id)], limite: 5 })).virais.some((v) => v.id === top[0].id)).toBe(false);
  });

  it("vídeo e sorteio não ensinam padrão de post", async () => {
    const { repo, top } = await radarComViral(2);
    repo.m.analises.get(String(top[0].id))!.formato = "video";
    repo.m.analises.get(String(top[1].id))!.serve_de_modelo = false;
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const vivo = await catalogoVivoDoNicho("fintech", 20, { itens, vivos, clientes: [] });
    expect(vivo.every((r) => r.vivos.length === 0)).toBe(true);
    expect(vivo.some((r) => r.padrao.id.startsWith("video"))).toBe(false);
  });

  it("'Um post assim' só com modelo do mesmo formato e do mesmo gancho do post (reauditoria N1)", () => {
    const vivo = (formato: string, tipo_gancho: string) => ({ id: `v-${formato}`, fonte: "meta", formato, tipo_gancho, multiplo: 13.6, publicado_em: null, perfil: { usuario: "conta.x", nome: null } });
    const ref = {
      padrao: { id: "carrossel--numero", formato: "carrossel", tipo_gancho: "numero" },
      exemplos: [],
      vivos: [vivo("imagem-unica", "numero")],
      forca: { comprovado: false, virais_90d: 1, perfis: 1, multiplo_medio: null, na_base: 0 },
    } as never;
    const post = { id: "p", padrao_inspirador: "carrossel--numero", formato: "carrossel" } as unknown as PostGerado;
    expect(comPorQueEste(post, [ref], "healthtech").por_que_este?.prova).toBeUndefined();
    const igual = { ...(ref as object), vivos: [vivo("carrossel", "numero")] } as never;
    expect(comPorQueEste(post, [igual], "healthtech").por_que_este?.prova).toBe("Um post assim teve 13,6x o normal do perfil.");
  });

  it("pauta guardada: a prova que cita um modelo que deixou de ser modelo é refeita pelo radar de hoje ou sai (F1)", async () => {
    const vivo = (usuario: string, multiplo: number) => ({ id: `v-${usuario}`, fonte: "meta", formato: "carrossel", tipo_gancho: "numero", multiplo, publicado_em: null, perfil: { usuario, nome: null } });
    const ref = (vivos: unknown[]) => ({
      padrao: { id: "carrossel--numero", formato: "carrossel", tipo_gancho: "numero" },
      exemplos: [{ id: "base-1" }],
      vivos,
      forca: { comprovado: false, virais_90d: vivos.length, perfis: vivos.length, multiplo_medio: null, na_base: 0 },
    }) as never;
    const antiga = { frase: "Carrossel que abre com um número.", prova: "Um post assim de @vera.iaconelli teve 13,6x o normal do perfil.", nota_prova: "Ainda estamos juntando mais casos como este no seu nicho." };
    const post = (id: string, por_que_este: object, padrao = "carrossel--numero") =>
      ({ id, formato: "carrossel", padrao_inspirador: padrao, por_que_este, virais_ref: ["v-vera.iaconelli"] }) as unknown as PostGerado;
    const pauta = { nicho: "healthtech" as const, posts: [post("p1", antiga), post("p2", antiga), post("p3", { frase: "Outro.", prova: "Deu certo em 4 posts de 3 perfis diferentes de Healthtech nos últimos 90 dias." }), post("p4", antiga, "citacao--pergunta")] };

    // Outro modelo válido hoje: a prova e os virais de referência passam a ser os de hoje; a nota fica só no primeiro.
    const hoje = await revalidarProvas(pauta, { refs: [ref([vivo("conta.nova", 4.2)])] });
    expect(hoje.posts[0].por_que_este).toEqual({ frase: antiga.frase, prova: "Um post assim teve 4,2x o normal do perfil.", nota_prova: antiga.nota_prova });
    expect(hoje.posts[0].virais_ref).toEqual(["v-conta.nova", "base-1"]);
    expect(hoje.posts[1].por_que_este?.nota_prova).toBeUndefined();
    // Prova que não cita modelo fica como está.
    expect(hoje.posts[2]).toBe(pauta.posts[2]);
    // Padrão que o radar não conhece mais: sai a prova, fica a frase.
    expect(hoje.posts[3].por_que_este).toEqual({ frase: antiga.frase });
    expect(hoje.posts[3].virais_ref).toBeUndefined();

    // Nenhum modelo hoje: sai a prova e a nota, fica só a frase.
    const semModelo = await revalidarProvas(pauta, { refs: [ref([])] });
    expect(semModelo.posts[0].por_que_este).toEqual({ frase: antiga.frase });
    expect(JSON.stringify(semModelo.posts.slice(0, 2))).not.toContain("vera.iaconelli");

    // Pauta sem prova de modelo: nem consulta o radar.
    const limpa = { nicho: "healthtech" as const, posts: [pauta.posts[2]] };
    expect(await revalidarProvas(limpa)).toBe(limpa);
  });

  it("padrão forte por formato, sem repetir; e o 'Por que este post' com a prova do servidor", async () => {
    const { repo } = await radarComViral(4);
    const vivos = await repo.buscarPosts(filtroRadarSchema.parse({ nicho: "fintech" }));
    const refs = ordenarParaOLote(await catalogoVivoDoNicho("fintech", 10, { itens, vivos, clientes: [] }), {});
    const fortes = padroesFortes(refs, "fintech");
    expect(fortes[0]).not.toHaveProperty("nota");
    const escolhidos = padraoDeCadaPost(fortes, ["carrossel", "carrossel", "citacao"]);
    // Só um comprovado no nicho: até 2 posts do lote dividem o padrão; formato sem comprovado fica sem padrão imposto.
    expect(escolhidos.map((e) => e?.id ?? null)).toEqual(["carrossel--numero", "carrossel--numero", null]);
    expect(padraoDeCadaPost(fortes, ["carrossel", "carrossel", "carrossel"])[2]).toBeNull();

    const post = { id: "p1", padrao_inspirador: "carrossel--numero", formato: "carrossel", por_que_este: { frase: "Checklist com o seu caso: 80% de chance" } } as unknown as PostGerado;
    const p = comPorQueEste(post, refs, "fintech");
    // "80% de chance" é promessa: a frase do modelo sai e entra a de reserva, sem jargão.
    expect(p.por_que_este!.frase).toBe("Carrossel que abre com um número que chama atenção, com um checklist que dá vontade de salvar.");
    expect(p.por_que_este!.prova).toMatch(/^Deu certo em \d+ posts de 2 perfis/);
    expect(p.por_que_este!.nota_prova).toBeUndefined();
    expect(p.gatilho_salvar).toBe("checklist");
    expect(p.virais_ref!.length).toBeGreaterThan(0);
    // Sem frase do modelo: a de reserva, curta e sem número inventado.
    const semFrase = comPorQueEste({ ...post, por_que_este: undefined }, refs, "fintech");
    expect(semFrase.por_que_este!.frase.length).toBeLessThanOrEqual(140);
    expect(semFrase.por_que_este!.frase).toMatch(/^Carrossel que abre com um número/);
    // Frase boa do modelo fica; a parte com promessa ou instrução interna sai.
    const boa = comPorQueEste({ ...post, por_que_este: { frase: "Começa com o caso do cliente que você contou, sem prometer viralização." } }, refs, "fintech");
    expect(boa.por_que_este!.frase).toBe("Começa com o caso do cliente que você contou.");
    // Padrão desconhecido: fica como está.
    expect(comPorQueEste({ ...post, padrao_inspirador: "x--y", por_que_este: undefined }, refs, "fintech").por_que_este).toBeUndefined();
  });

  it("o que funcionou com o founder e os mockups mudam a ordem", async () => {
    const refs = await catalogoVivoDoNicho("fintech", 10, { itens, vivos: [], clientes: [] });
    const ultimo = refs.at(-1)!;
    const comNota = ordenarParaOLote(refs, { notaFounder: (p) => (p.padrao_inspirador === ultimo.padrao.id ? 2 : 0) });
    expect(comNota[0].padrao.id).toBe(ultimo.padrao.id);
    const semNaoQuero = ordenarParaOLote(refs, { escolhas: { gostei: [], nao_quero: [{ padrao_id: refs[0].padrao.id, formato: refs[0].padrao.formato, tipo_gancho: refs[0].padrao.tipo_gancho }] } as never });
    expect(semNaoQuero.some((r) => r.padrao.id === refs[0].padrao.id)).toBe(false);
  });
});
