import { afterEach, describe, expect, it, vi } from "vitest";
import { baixarMidiaComparativa, guardarMidiaComparativaCron, idsParaReaproveitar, selecionarMidiaComparativa } from "@/lib/radar/midia-comparativa-cron";
import { calcularLeitura, coletarRadar, lerUmPerfil, type PostCalculado } from "@/lib/radar/coleta";
import type { FonteRadar, LeituraPerfil, PostLido } from "@/lib/radar/contrato";
import { createR2 } from "@/lib/video/r2";
import { repositorioEmMemoria } from "./radar-memoria";
const AGORA = Date.parse("2026-10-10T12:00:00Z");
const perfil = { id: "perfil", nicho: "fintech" as const, usuario: "perfil_teste", primeira: false };
const post = (id: string, curtidas = 100, extra: Partial<PostLido> = {}): PostLido => ({ id, media_type: "IMAGE", media_product_type: "FEED", legenda: "Método útil para uma tarefa do trabalho", permalink: `https://www.instagram.com/p/${id}/`, publicado_em: new Date(AGORA - 10 * 86400000).toISOString(), curtidas, comentarios: 0, visualizacoes: null, media_url: "https://scontent.cdninstagram.com/imagem.jpg?secret=nao_logar", thumbnail_url: null, filhos_urls: [], ...extra });
const leitura = (posts: PostLido[]): LeituraPerfil => ({ usuario: perfil.usuario, ig_id: "1", nome: "Teste", seguidores: 10000, posts, chamadas: 1 });
const calculados = (posts: PostLido[]) => calcularLeitura(leitura(posts), "meta-business-discovery", AGORA).posts;
const nuvemMock = () => {
  const objetos = new Map<string, Buffer>();
  return { objetos, listar: vi.fn(async (prefixo: string) => [...objetos].filter(([k]) => k.startsWith(prefixo)).map(([key, b]) => ({ key, bytes: b.length }))), tamanho: vi.fn(async (key: string) => objetos.get(key)?.length ?? null), gravar: vi.fn(async (key: string, bytes: Uint8Array) => { objetos.set(key, Buffer.from(bytes)); }) };
};
const op = (nuvem: ReturnType<typeof nuvemMock>) => ({ nuvem, agora: () => AGORA, tetoGlobalBytes: 100000, tetoSemanalBytes: 100000, baixar: vi.fn(async () => ({ bytes: Buffer.from("imagem-completa"), tipo: "image/jpeg" })) });
const ligar = () => vi.stubEnv("RADAR_MIDIA_COMPARATIVA", "1");
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Mídia comparativa exclusiva do cron, sem serviços reais", () => {
  it.each([undefined, "0", "true", "on"])("OFF %s não lê, baixa nem grava R2", async (valor) => {
    vi.stubEnv("RADAR_MIDIA_COMPARATIVA", valor); const nuvem = nuvemMock(); const deps = op(nuvem);
    const r = await guardarMidiaComparativaCron(calculados([post("a")]), perfil, AGORA + 100000, deps);
    expect(r.posts).toBe(0); expect(nuvem.listar).not.toHaveBeenCalled(); expect(deps.baixar).not.toHaveBeenCalled(); expect(nuvem.gravar).not.toHaveBeenCalled();
  });
  it("só seleciona candidatos e faixa normal 0,7–1,3 do mesmo formato, não medianas de qualidade", () => {
    const p = (id: string, multiplo: number, viral = false, tipo: PostLido["media_type"] = "IMAGE") => ({ ...post(id, 100, { media_type: tipo }), fonte: "meta-business-discovery", engajamento: 100, tipo_medida: "feed", promocional: false, seguidores_na_leitura: 10000, multiplo, viral, idioma: "pt" }) as PostCalculado;
    expect(selecionarMidiaComparativa([p("v", 8, true), p("a", .7), p("b", 1.3), p("c", .69), p("d", 1.31), p("car", 1, false, "CAROUSEL_ALBUM")]).map((x) => x.id)).toEqual(["v", "a", "b"]);
    expect(selecionarMidiaComparativa([p("a", 1)])).toEqual([]);
  });
  it("limita reaproveitamento a 40 IDs, deduplica e não aceita caminho", () => {
    expect(idsParaReaproveitar(Array.from({ length: 80 }, (_, i) => `p${i}`).join(","))).toHaveLength(40);
    expect(idsParaReaproveitar("a,a,../b, c ")).toEqual(["a", "c"]);
  });
  it("falta de tetos ou R2 fecha antes de qualquer armazenamento", async () => {
    ligar(); const nuvem = nuvemMock();
    const r = await guardarMidiaComparativaCron(calculados([post("a")]), perfil, AGORA + 100000, { nuvem, agora: () => AGORA });
    expect(r.alertas.join(" ")).toContain("tetos"); expect(nuvem.listar).not.toHaveBeenCalled();
  });
  it("guarda todas as 20 lâminas recebidas, manifesto honesto e sem links CDN", async () => {
    ligar(); const nuvem = nuvemMock(); const deps = op(nuvem);
    const p = post("car", 100, { media_type: "CAROUSEL_ALBUM", filhos_urls: Array.from({ length: 20 }, (_, i) => `https://scontent.cdninstagram.com/${i}.jpg?secret=nao_logar`) });
    const r = await guardarMidiaComparativaCron(calculados([p]), perfil, AGORA + 100000, deps);
    expect(r.arquivos_novos).toBe(20); expect(r.completos).toBe(1); expect(nuvem.tamanho).toHaveBeenCalledTimes(21);
    const manifestos = [...nuvem.objetos].filter(([k]) => k.endsWith("manifesto.json")); const texto = manifestos[0][1].toString();
    expect(texto).not.toContain("secret"); const m = JSON.parse(texto);
    expect(m.completo_das_urls_recebidas).toBe(true); expect(m.cobertura_origem).toBe("nao_verificada"); expect(m.limite_atomico).toBe(false); expect(m.custo_storage_usd).toBeNull(); expect(m.arquivos).toHaveLength(20);
  });
  it("Reels guarda capa e vídeo inteiro, com limite de bytes", async () => {
    ligar(); const nuvem = nuvemMock(); const deps = op(nuvem);
    await guardarMidiaComparativaCron(calculados([post("reel", 100, { media_type: "VIDEO", media_product_type: "REELS", thumbnail_url: "https://scontent.cdninstagram.com/capa.jpg", media_url: "https://scontent.cdninstagram.com/video.mp4" })]), perfil, AGORA + 100000, deps);
    expect(deps.baixar.mock.calls).toHaveLength(2);
    expect(nuvem.gravar.mock.calls.some(([key]) => key.endsWith("02.mp4"))).toBe(true);
  });
  it("reutiliza mídia existente por HEAD, sem baixar de novo", async () => {
    ligar(); const nuvem = nuvemMock(); const deps = op(nuvem); const ps = calculados([post("a")]);
    await guardarMidiaComparativaCron(ps, perfil, AGORA + 100000, deps); deps.baixar.mockClear();
    const r = await guardarMidiaComparativaCron(ps, perfil, AGORA + 100000, deps);
    expect(r.arquivos_novos).toBe(0); expect(deps.baixar).not.toHaveBeenCalled();
  });
  it("quota considera objetos radar anteriores e interrompe gravação", async () => {
    ligar(); const nuvem = nuvemMock(); nuvem.objetos.set("radar/outro/video.mp4", Buffer.alloc(100000)); const deps = op(nuvem);
    const r = await guardarMidiaComparativaCron(calculados([post("a")]), perfil, AGORA + 100000, deps);
    expect(r.arquivos_novos).toBe(0); expect(nuvem.gravar).not.toHaveBeenCalled(); expect(r.uso_global_radar_bytes).toBe(100000);
  });
  it("falha parcial não certifica carrossel completo", async () => {
    ligar(); const nuvem = nuvemMock(); const deps = op(nuvem); deps.baixar.mockRejectedValueOnce(new Error("falha"));
    const r = await guardarMidiaComparativaCron(calculados([post("car", 100, { media_type: "CAROUSEL_ALBUM", filhos_urls: ["https://scontent.cdninstagram.com/a.jpg", "https://scontent.cdninstagram.com/b.jpg"] })]), perfil, AGORA + 100000, deps);
    expect(r.completos).toBe(0); expect(JSON.parse([...nuvem.objetos.values()][0].toString()).completo_das_urls_recebidas).toBe(false);
  });
  it("prazo expirado não lista nem escreve", async () => {
    ligar(); const nuvem = nuvemMock(); await guardarMidiaComparativaCron(calculados([post("a")]), perfil, AGORA, op(nuvem)); expect(nuvem.listar).not.toHaveBeenCalled();
  });
  it("download recusa bytes excedentes em vez de truncar, sem serviço real", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(11), { headers: { "content-type": "image/jpeg" } })));
    await expect(baixarMidiaComparativa("https://scontent.cdninstagram.com/imagem.jpg", { maxBytes: 10, timeoutMs: 1000, video: false })).rejects.toThrow("midia_grande");
  });
  it("download bloqueia domínio fora da CDN antes de fetch", async () => {
    const buscar = vi.fn(); vi.stubGlobal("fetch", buscar);
    await expect(baixarMidiaComparativa("https://127.0.0.1/", { maxBytes: 10, timeoutMs: 1000, video: false })).rejects.toThrow("fora_da_cdn"); expect(buscar).not.toHaveBeenCalled();
  });
  it("expansão comparativa reusa UM detalhe, OFF mantém argumentos originais", async () => {
    const repo = repositorioEmMemoria(); const posts = [post("viral", 1000), ...Array.from({ length: 6 }, (_, i) => post(`normal-${i}`))];
    const f: FonteRadar = { id: "simulada", verificada: false, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(), varrer: vi.fn(async () => leitura(posts.map((p) => ({ ...p, legenda: "", media_url: null })))), detalhar: vi.fn(async () => ({ chamadas: 1, detalhes: new Map(posts.map((p) => [p.id, { legenda: p.legenda, media_url: p.media_url, thumbnail_url: p.thumbnail_url, filhos_urls: p.filhos_urls }])) })) };
    await lerUmPerfil(f, repo, perfil, "simulada", AGORA, { chamadasRestantes: 4, midiaComparativa: true, ate: AGORA + 100000, agora: () => AGORA });
    expect(f.detalhar).toHaveBeenCalledTimes(1); expect(vi.mocked(f.detalhar!).mock.calls[0][1].limitePosts).toBe(3);
    vi.mocked(f.detalhar!).mockClear();
    await lerUmPerfil(f, repo, perfil, "simulada", AGORA, { chamadasRestantes: 4 });
    expect(f.detalhar).toHaveBeenCalledWith(perfil.usuario, { limitePosts: 1 });
  });
  it("cota 85 após varredura e orçamento sem reserva não fazem detalhe extra", async () => {
    const repo = repositorioEmMemoria(); const posts = [post("viral", 1000), ...Array.from({ length: 6 }, (_, i) => post(`normal-${i}`))];
    const detalhar = vi.fn(); const f: FonteRadar = { id: "simulada", verificada: false, disponivel: () => ({ ok: true }), lerPerfil: vi.fn(), varrer: vi.fn(async () => leitura(posts)), detalhar, ultimoUsoDaCota: () => 85 };
    await lerUmPerfil(f, repo, perfil, "simulada", AGORA, { chamadasRestantes: 4, midiaComparativa: true }); expect(detalhar).not.toHaveBeenCalled();
  });
  it("coleta preserva OFF e reserva chamadas ON antes de ler perfil", async () => {
    const repo = repositorioEmMemoria(); await repo.salvarPerfil({ nicho: "fintech", usuario: "perfil_teste", origem: "curadoria", status: "ativo" });
    const lerPerfil = vi.fn(async () => leitura([post("a")])); const f: FonteRadar = { id: "simulada", verificada: false, disponivel: () => ({ ok: true }), lerPerfil };
    const guardar = vi.fn(); const r = await coletarRadar({ fonte: f, repositorio: repo, orcamentoChamadas: 3, agora: () => AGORA, midiaComparativa: { guardar } });
    expect(r.chamadas).toBe(0); expect(lerPerfil).not.toHaveBeenCalled(); expect(guardar).not.toHaveBeenCalled();
    const desligada = await coletarRadar({ fonte: f, repositorio: repo, orcamentoChamadas: 3, agora: () => AGORA });
    expect(desligada.chamadas).toBe(1); expect(lerPerfil).toHaveBeenCalledWith("perfil_teste"); expect(desligada).not.toHaveProperty("midia_comparativa");
  });
});

describe("Listagem R2 completa somente quando exigida pelo cron", () => {
  const cred = { accountId: "conta-teste", accessKeyId: "id-teste", secretAccessKey: "segredo-ficticio", bucket: "bucket-teste" };
  it("pagina truncada sem token fecha modo estrito e conserva modo antigo", async () => {
    const nuvem = createR2(cred, { agora: () => new Date(AGORA), fetch: vi.fn(async () => new Response("<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>radar/a</Key><Size>10</Size></Contents></ListBucketResult>")) });
    await expect(nuvem.listar("radar/", { exigirCompleta: true })).rejects.toThrow("incompleta");
    await expect(nuvem.listar("radar/")).resolves.toEqual([{ key: "radar/a", bytes: 10 }]);
  });
  it("sem confirmação de completude também fecha", async () => {
    const nuvem = createR2(cred, { agora: () => new Date(AGORA), fetch: vi.fn(async () => new Response("<ListBucketResult/>")) });
    await expect(nuvem.listar("radar/", { exigirCompleta: true })).rejects.toThrow("incompleta");
  });
  it("lista confirmada completa permite conferir a quota", async () => {
    const nuvem = createR2(cred, { agora: () => new Date(AGORA), fetch: vi.fn(async () => new Response("<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>radar/a</Key><Size>10</Size></Contents></ListBucketResult>")) });
    await expect(nuvem.listar("radar/", { exigirCompleta: true })).resolves.toEqual([{ key: "radar/a", bytes: 10 }]);
  });
});
