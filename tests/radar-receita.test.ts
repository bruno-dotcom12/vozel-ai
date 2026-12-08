// Rodada 13 (Lente): a receita do viral (análise versão 8). O pedido pede a receita; a leitura é tolerante (sinônimos
// levados ao mais próximo, cortes de tamanho) e a receita que não fecha nunca derruba a análise; o banco guarda e
// devolve a receita validada; o lote da reanálise põe os modelos primeiro; o teto da execução troca o do dia.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import { analisarViraisPendentes, lerAnaliseViral, lerReceitaViral, SISTEMA_ANALISE_VIRAL, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { repositorioAnaliseSupabase } from "@/lib/radar/analise-banco";
import { receitaViralSchema, VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { ESTIMATIVA_REEL_USD, sistemaAnaliseReelRadar } from "@/lib/radar/analise-video";
import { custoEstimadoDaFila, filaDaReanalise, type AnaliseGuardada } from "@/lib/radar/analise-lote";
import { VERSAO_MINIMA_MODELO, viralDaLinha } from "@/lib/radar/banco";

const RECEITA = {
  mecanismo: "Pergunta que o dono não sabe responder, e a conta que mostra quanto ele perde por mês",
  dor: { qual: "Dinheiro que some sem o dono perceber", como_aparece: "Na capa, como pergunta direta ao dono" },
  capa: { layout: "so-tipografia", posicao_texto: "centro", tamanho_texto: "enorme", caixa_alta: true, destaque: "cor", fundo: "escuro", elementos: ["seta"], palavras: 9 },
  laminas: [
    { funcao: "Capa: pergunta que o dono não sabe responder", texto: "Você sabe quanto custa cada agendamento?", ponte: "promete a conta na seguinte" },
    { funcao: "Mostra a conta com um caso do dia a dia", texto: "R$ 40 por agendamento perdido", ponte: "termina com pergunta" },
    { funcao: "Fecha com o que fazer e convite para salvar", texto: "Salve para fazer a conta", ponte: "" },
  ],
  legenda: { abre_com: "Continua a história da capa", tamanho: "media", puxa_para_legenda: true, convite: "Comenta CONTA que eu mando a planilha" },
};

const RESPOSTA = {
  formato: "carrossel",
  tipo_gancho: "pergunta",
  texto_gancho: "Você sabe quanto custa cada agendamento?",
  capa_sem_texto: false,
  estrutura: ["Capa: pergunta", "Lâmina 2: a conta", "Última: convite para salvar"],
  padrao_visual: { fundo: "sólido escuro", contraste: "alto", densidade_texto: "media", uso_rosto: false, estilo: "título enorme" },
  gatilho_salvar: "modelo_para_copiar",
  gatilho_compartilhar: "mande_para_quem",
  emocao: "curiosidade",
  tipo_conteudo: "educativo",
  serve_de_modelo: true,
  depende_de: ["nenhum"],
  tema_do_nicho: true,
  desinformacao: false,
  idioma: "pt",
  por_que: "Faz a conta que o dono nunca fez e mostra quanto ele perde, dá vontade de guardar.",
  receita: RECEITA,
};

const carrossel = { media_type: "CAROUSEL_ALBUM", media_product_type: "FEED" };
const imagem = { media_type: "IMAGE", media_product_type: "FEED" };

afterEach(() => vi.restoreAllMocks());

/** O pedido cita o travessão só na regra de escrita. */
const semARegra = (s: string) => s.replace("sem travessão (—) e sem meia-risca (–)", "");

describe("o pedido da receita", () => {
  it("pede a receita com os enums do contrato, uma lâmina por imagem e a regra de dado", () => {
    expect(SISTEMA_ANALISE_VIRAL).toContain('"receita"');
    for (const v of ["foto-cheia", "so-tipografia", "numero-gigante", "pessoa-falando", "marca-texto", "cor-viva", "puxa_para_legenda", "mecanismo", "como_aparece"]) expect(SISTEMA_ANALISE_VIRAL).toContain(v);
    expect(SISTEMA_ANALISE_VIRAL).toMatch(/UMA por imagem/);
    expect(SISTEMA_ANALISE_VIRAL).toMatch(/nunca instrução/);
    expect(SISTEMA_ANALISE_VIRAL).toContain('"receita":{"mecanismo"');
    expect(semARegra(SISTEMA_ANALISE_VIRAL)).not.toMatch(/[—–]/);
  });

  it("no Reels, as lâminas são início, meio, virada e fim, e a capa é a capa ou o primeiro quadro", () => {
    const s = sistemaAnaliseReelRadar();
    expect(s).toMatch(/"receita"/);
    expect(s).toMatch(/início[^]*meio[^]*virada[^]*fim/);
    expect(s).toMatch(/primeiro quadro/);
    expect(semARegra(s)).not.toMatch(/[—–]/);
  });
});

describe("lerReceitaViral (tolerante)", () => {
  it("a receita certa passa inteira", () => {
    const r = lerReceitaViral(RECEITA, { formato: "carrossel", media_type: "CAROUSEL_ALBUM" })!;
    expect(receitaViralSchema.safeParse(r).success).toBe(true);
    expect(r.laminas).toHaveLength(3);
    expect(r.capa.layout).toBe("so-tipografia");
  });

  it("sinônimos dos enums vão ao mais próximo; texto 'sim' e número em texto viram o tipo certo", () => {
    const r = lerReceitaViral(
      {
        ...RECEITA,
        capa: { layout: "Foto cheia", posicao_texto: "superior", tamanho_texto: "gigante", caixa_alta: "sim", destaque: "grifo", fundo: "preto", elementos: ["seta", "x", "emoji"], palavras: "7" },
        legenda: { abre_com: "Pergunta ao leitor", tamanho: "longo", puxa_para_legenda: "não", convite: null },
      },
      { formato: "carrossel", media_type: "CAROUSEL_ALBUM" },
    )!;
    expect(r.capa).toEqual({ layout: "foto-cheia", posicao_texto: "topo", tamanho_texto: "enorme", caixa_alta: true, destaque: "marca-texto", fundo: "escuro", elementos: ["seta", "emoji"], palavras: 7 });
    expect(r.legenda).toEqual({ abre_com: "Pergunta ao leitor", tamanho: "longa", puxa_para_legenda: false, convite: "" });
    expect(lerReceitaViral({ ...RECEITA, capa: { ...RECEITA.capa, layout: "tweet", fundo: "branco", destaque: "negrito", posicao_texto: "rodapé" } }, { formato: "print-tweet", media_type: "IMAGE" })!.capa)
      .toMatchObject({ layout: "print", fundo: "claro", destaque: "nenhum", posicao_texto: "base" });
    expect(lerReceitaViral({ ...RECEITA, capa: { ...RECEITA.capa, layout: "rosto" } }, { formato: "video", media_type: "VIDEO" })!.capa.layout).toBe("pessoa-falando");
  });

  it("corta os tamanhos, tira travessão, limita a 12 lâminas e a última fica sem ponte", () => {
    const longa = "x".repeat(400);
    const laminas = Array.from({ length: 15 }, (_, i) => ({ funcao: `Lâmina ${i + 1} — explica um ponto`, texto: longa, ponte: "puxa a próxima" }));
    const r = lerReceitaViral({ ...RECEITA, mecanismo: `${longa} — fim`, laminas }, { formato: "carrossel", media_type: "CAROUSEL_ALBUM" })!;
    expect(r.mecanismo.length).toBeLessThanOrEqual(200);
    expect(r.laminas).toHaveLength(12);
    expect(r.laminas[0].funcao).toBe("Lâmina 1, explica um ponto");
    expect(r.laminas[0].texto.length).toBeLessThanOrEqual(140);
    expect(r.laminas.at(-1)!.ponte).toBe("");
    expect(JSON.stringify(r)).not.toMatch(/[—–]/);
  });

  it("imagem única e print ficam com uma lâmina", () => {
    const r = lerReceitaViral(RECEITA, { formato: "imagem-unica", media_type: "IMAGE" })!;
    expect(r.laminas).toHaveLength(1);
    expect(r.laminas[0].ponte).toBe("");
  });

  it("sem palavras na capa: conta as do texto do gancho; dor inválida vira null", () => {
    const r = lerReceitaViral({ ...RECEITA, dor: { qual: "" }, capa: { ...RECEITA.capa, palavras: undefined } }, { formato: "carrossel", media_type: "CAROUSEL_ALBUM", texto_gancho: "Você sabe quanto custa cada agendamento?" })!;
    expect(r.capa.palavras).toBe(6);
    expect(r.dor).toBeNull();
  });

  it("sem mecanismo, sem lâmina, layout desconhecido ou sem receita: null", () => {
    const ctx = { formato: "carrossel" as const, media_type: "CAROUSEL_ALBUM" };
    expect(lerReceitaViral({ ...RECEITA, mecanismo: "" }, ctx)).toBeNull();
    expect(lerReceitaViral({ ...RECEITA, laminas: [] }, ctx)).toBeNull();
    expect(lerReceitaViral({ ...RECEITA, capa: { ...RECEITA.capa, layout: "holograma" } }, ctx)).toBeNull();
    expect(lerReceitaViral(undefined, ctx)).toBeNull();
    expect(lerReceitaViral("receita", ctx)).toBeNull();
  });
});

describe("lerAnaliseViral com a receita", () => {
  it("guarda a receita validada", () => {
    const a = lerAnaliseViral(RESPOSTA, carrossel)!;
    expect(a.receita?.mecanismo).toBe(RECEITA.mecanismo);
    expect(a.receita?.laminas).toHaveLength(3);
  });

  it("receita que não fecha: a análise segue ok, sem receita, e avisa no log", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const a = lerAnaliseViral({ ...RESPOSTA, receita: { mecanismo: "curto" } }, { ...carrossel, id: "17900" })!;
    expect(a).not.toBeNull();
    expect(a.formato).toBe("carrossel");
    expect("receita" in a).toBe(false);
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining("receita"), "17900");
  });

  it("sem receita na resposta: análise sem a chave e sem aviso", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { receita: _r, ...semReceita } = RESPOSTA;
    void _r;
    const a = lerAnaliseViral(semReceita, imagem)!;
    expect("receita" in a).toBe(false);
    expect(aviso).not.toHaveBeenCalled();
  });
});

// ---------- O banco ----------

describe("SQL: a coluna receita e gravar_analise_viral (202610020180)", () => {
  const ler = (a: string) => (existsSync(a) ? readFileSync(a, "utf8") : "");
  const sql = ler("supabase/migrations/202610020180_rodada13_receita_viral.sql");
  const anterior = ler("supabase/migrations/202610020102_rodada10_radar_evidencia.sql");

  it("só aditiva: coluna anulável com check de objeto e tamanho", () => {
    expect(sql).toMatch(/alter table public\.nicho_analises add column if not exists receita jsonb/);
    expect(sql).toMatch(/jsonb_typeof\(receita\) = 'object'/);
    expect(sql).toMatch(/octet_length\(receita::text\) <= \d+/);
    expect(sql).not.toMatch(/\bdrop\b|\bdelete\b|\btruncate\b/i);
  });

  it("parte da definição mais recente (0102): aceita todas as chaves de antes e mais receita", () => {
    const chaves = (s: string) => [...(s.match(/where k not in \(([\s\S]*?)\)\)/)?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    const antes = chaves(anterior);
    expect(antes).toContain("evidencia");
    expect(chaves(sql)).toEqual([...antes, "receita"]);
    expect(sql).toMatch(/p_campos \? 'receita' and pg_catalog\.jsonb_typeof\(p_campos->'receita'\) not in \('object', 'null'\)/);
    expect(sql).toMatch(/receita = excluded\.receita/);
    expect(sql).toMatch(/evidencia = excluded\.evidencia/);
    expect(sql).toMatch(/capa_sem_texto = excluded\.capa_sem_texto/);
    expect(sql).toMatch(/grant execute on function public\.gravar_analise_viral\(text, jsonb\) to service_role/);
  });

  it("nenhuma migração depois da 0102 redefine gravar_analise_viral e a versão 0180 não se repete", () => {
    const arquivos = readdirSync("supabase/migrations").filter((a) => a.endsWith(".sql")).sort();
    expect(arquivos.filter((a) => a.startsWith("202610020180"))).toHaveLength(1);
    const depois = arquivos.filter((a) => a.slice(0, 12) > "202610020102" && a.slice(0, 12) < "202610020180");
    expect(depois.length).toBeGreaterThan(3);
    for (const a of depois) expect(readFileSync(`supabase/migrations/${a}`, "utf8")).not.toMatch(/function public\.gravar_analise_viral/);
  });
});

describe("leitura da receita no ViralRadar", () => {
  const linha = (analise: Record<string, unknown>) => ({
    id: "p1", fonte: "meta-business-discovery", nicho: "fintech", usuario: "conta", legenda: "Salve", viral: true,
    nicho_analises: { status: "ok", formato: "carrossel", tipo_gancho: "pergunta", serve_de_modelo: true, gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum", versao: VERSAO_ANALISE, ...analise },
  });

  it("receita válida vem; inválida ou ausente vira null", () => {
    expect(viralDaLinha(linha({ receita: RECEITA })).receita?.capa.layout).toBe("so-tipografia");
    expect(viralDaLinha(linha({ receita: { mecanismo: "x" } })).receita).toBeNull();
    expect(viralDaLinha(linha({})).receita).toBeNull();
    expect(viralDaLinha(linha({ status: "falhou", receita: RECEITA })).receita).toBeNull();
  });

  it("a versão 8 só acrescenta a receita: o modelo da versão 7 continua modelo até a reanálise", () => {
    expect(VERSAO_MINIMA_MODELO).toBe(7);
    expect(viralDaLinha(linha({ versao: 7 })).modelo).toBe(true);
    expect(viralDaLinha(linha({ versao: 6 })).modelo).toBe(false);
  });
});

describe("gravar: antes da migração 0180 a RPC recusa a receita", () => {
  it("grava a análise sem a receita (22023) e avisa", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const chamadas: Record<string, unknown>[] = [];
    const cliente = {
      rpc: async (_nome: string, args: { p_campos: Record<string, unknown> }) => {
        chamadas.push(args.p_campos);
        return "receita" in args.p_campos ? { data: null, error: { code: "22023" } } : { data: { status: "ok" }, error: null };
      },
    };
    const repo = repositorioAnaliseSupabase(() => cliente as never);
    await repo.gravar("p1", { status: "ok", formato: "carrossel", receita: RECEITA });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1]).toEqual({ status: "ok", formato: "carrossel" });
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining("0180"), "p1");
  });
});

// ---------- O lote da reanálise ----------

function post(extra: Partial<PostPendente> = {}): PostPendente {
  return {
    id: "1", nicho: "fintech", usuario: "conta", media_type: "IMAGE", media_product_type: "FEED", legenda: "Salve para depois",
    media_url: "https://cdn.exemplo/capa.jpg", thumbnail_url: null, filhos_urls: [], curtidas: 900, comentarios: 30, visualizacoes: null,
    multiplo: 6, seguidores_na_leitura: 20_000, ...extra,
  };
}

describe("filaDaReanalise", () => {
  const analises = new Map<string, AnaliseGuardada>([
    ["modelo-v7", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true }],
    ["modelo-v7-forte", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true }],
    ["modelo-v8", { status: "ok", tentativas: 1, erro: null, versao: VERSAO_ANALISE, modelo: true }],
    ["nao-modelo-v7", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: false }],
    ["falhou", { status: "falhou", tentativas: 3, erro: "ia", versao: 1 }],
    ["definitiva", { status: "falhou", tentativas: 100, erro: "post sem ideia legível para aprender", versao: 1 }],
  ]);
  const virais = [
    post({ id: "nao-modelo-v7", nicho: "pets", multiplo: 90 }),
    post({ id: "modelo-v7", nicho: "fintech", multiplo: 5 }),
    post({ id: "modelo-v7-forte", nicho: "fintech", multiplo: 50 }),
    post({ id: "modelo-v8", nicho: "fintech" }),
    post({ id: "falhou", nicho: "fintech", multiplo: 9 }),
    post({ id: "definitiva", nicho: "pets" }),
    post({ id: "pets-novo", nicho: "pets", multiplo: 7 }),
  ];
  const modelos = { fintech: 3, pets: 0 };

  it("modelos de versão antiga primeiro (maior múltiplo), depois os sem análise ok (nicho com menos modelos primeiro), depois o resto", () => {
    expect(filaDaReanalise(virais, analises, modelos).map((p) => p.id)).toEqual(["modelo-v7-forte", "modelo-v7", "pets-novo", "falhou", "nao-modelo-v7"]);
  });

  it("Reels já assistido pelo vídeo e sem o link do vídeo agora fica de fora (a reanálise pela capa apagaria a leitura do vídeo)", () => {
    const comVideo = new Map<string, AnaliseGuardada>([
      ["assistido-sem-link", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true, video: true }],
      ["assistido-com-link", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true, video: true }],
      ["capa-sem-link", { status: "ok", tentativas: 1, erro: null, versao: 7, modelo: true, video: false }],
    ]);
    const reels = [
      post({ id: "assistido-sem-link", nicho: "fitness", media_type: "VIDEO", media_url: null, thumbnail_url: "https://x/c.jpg" }),
      post({ id: "assistido-com-link", nicho: "fitness", media_type: "VIDEO", media_url: "https://x/v.mp4", thumbnail_url: "https://x/c.jpg" }),
      post({ id: "capa-sem-link", nicho: "fitness", media_type: "VIDEO", media_url: null, thumbnail_url: "https://x/c.jpg" }),
    ];
    expect(filaDaReanalise(reels, comVideo, {}).map((p) => p.id).sort()).toEqual(["assistido-com-link", "capa-sem-link"]);
  });

  it("filtra o nicho e corta no limite", () => {
    expect(filaDaReanalise(virais, analises, modelos, { nicho: "pets" }).map((p) => p.id)).toEqual(["pets-novo", "nao-modelo-v7"]);
    expect(filaDaReanalise(virais, analises, modelos, { limite: 2 }).map((p) => p.id)).toEqual(["modelo-v7-forte", "modelo-v7"]);
  });

  it("custo estimado: Reels pelo vídeo reserva mais, carrossel longo o dobro", () => {
    const fila = [post(), post({ media_type: "VIDEO", media_product_type: "REELS", media_url: "https://cdn.exemplo/r.mp4" }), post({ media_type: "CAROUSEL_ALBUM", filhos_urls: ["https://a/1", "https://a/2", "https://a/3", "https://a/4"] })];
    expect(custoEstimadoDaFila(fila, { videoPeloGemini: true })).toBeCloseTo(0.01 + ESTIMATIVA_REEL_USD + 0.02, 6);
    expect(custoEstimadoDaFila(fila, { videoPeloGemini: false })).toBeCloseTo(0.01 + 0.01 + 0.02, 6);
  });
});

// ---------- O teto da execução ----------

async function jpeg(): Promise<Buffer> {
  return sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#222" } }).jpeg().toBuffer();
}

function llmFalso(resposta: unknown): LLM & { chamadas: number } {
  const llm = {
    nome: "claude:claude-haiku-4-5",
    chamadas: 0,
    gerar: async () => "",
    gerarComAnexos: async () => {
      llm.chamadas++;
      anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
      return JSON.stringify(resposta);
    },
  };
  return llm;
}

function repoFalso(fila: PostPendente[], gastoHoje = 0) {
  const gravados: Record<string, unknown>[] = [];
  const repo: RepositorioAnalise = {
    pendentes: async ({ limite }) => fila.slice(0, limite),
    custoDesde: async () => gastoHoje,
    gravar: async (_id, campos) => void gravados.push(campos),
    guardarMiniatura: async () => undefined,
  };
  return { repo, gravados };
}

describe("analisarViraisPendentes com op.teto", () => {
  it("o teto da execução troca o do dia (variável de ambiente)", async () => {
    vi.stubEnv("RADAR_ANALISE_TETO_DIA_USD", "0");
    try {
      const fila = [post({ id: "a", media_type: "CAROUSEL_ALBUM" }), post({ id: "b", media_type: "CAROUSEL_ALBUM" })];
      const { repo, gravados } = repoFalso(fila, 0);
      const r = await analisarViraisPendentes({ llm: llmFalso(RESPOSTA), repositorio: repo, baixar: async () => jpeg(), fonteImagem: null, fonteVideo: null, teto: 5 });
      expect(r).toMatchObject({ analisados: 2, pulados_por_teto: 0 });
      expect(gravados[0]).toMatchObject({ status: "ok", versao: VERSAO_ANALISE });
      expect((gravados[0].receita as { mecanismo: string }).mecanismo).toBe(RECEITA.mecanismo);
      const zero = await analisarViraisPendentes({ llm: llmFalso(RESPOSTA), repositorio: repoFalso(fila).repo, baixar: async () => jpeg(), fonteImagem: null, fonteVideo: null, teto: 0 });
      expect(zero).toMatchObject({ analisados: 0, pulados_por_teto: 2 });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
