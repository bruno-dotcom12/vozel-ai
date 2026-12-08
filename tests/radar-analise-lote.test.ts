// Rodada 10 (Lente, C2): o lote que analisa os virais já guardados sem análise ok, nichos com menos modelos primeiro,
// com o teto da prova, e o link vencido da Meta que não gasta IA nem tentativa (o cron recoleta).
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import { analisarViraisPendentes, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { expiraEm, filaDoLote, linkVencido, precisaMidiaNova, type AnaliseGuardada } from "@/lib/radar/analise-lote";

const AGORA = new Date("2026-10-02T00:30:00Z");
const hex = (ms: number) => Math.floor(ms / 1000).toString(16).toUpperCase();
const cdn = (ms: number) => `https://scontent-gru1-1.cdninstagram.com/v/t51.2885-15/1_n.jpg?stp=dst-jpg&_nc_cat=1&oh=00_AY&oe=${hex(ms)}&_nc_sid=8b3546`;
const DIA = 86_400_000;

function post(extra: Partial<PostPendente> = {}): PostPendente {
  return {
    id: "1", nicho: "fintech", usuario: "conta", media_type: "IMAGE", media_product_type: "FEED", legenda: "Salve para depois",
    media_url: cdn(AGORA.getTime() + 3 * DIA), thumbnail_url: null, filhos_urls: [], curtidas: 900, comentarios: 30, visualizacoes: null,
    multiplo: 6, seguidores_na_leitura: 20_000, ...extra,
  };
}

describe("link da Meta vencido (parâmetro oe da URL)", () => {
  it("lê a validade do oe em hexadecimal", () => {
    expect(expiraEm(cdn(Date.parse("2026-10-06T10:00:00Z")))).toBe(Date.parse("2026-10-06T10:00:00Z"));
    expect(expiraEm("https://cdn.exemplo/capa.jpg")).toBeNull();
    expect(expiraEm(null)).toBeNull();
    expect(expiraEm("não é url")).toBeNull();
  });

  it("vencido com 1 hora de folga; sem oe não se sabe, então tenta", () => {
    expect(linkVencido(cdn(AGORA.getTime() - DIA), AGORA)).toBe(true);
    expect(linkVencido(cdn(AGORA.getTime() + 30 * 60_000), AGORA)).toBe(true);
    expect(linkVencido(cdn(AGORA.getTime() + 3 * DIA), AGORA)).toBe(false);
    expect(linkVencido("https://cdn.exemplo/capa.jpg", AGORA)).toBe(false);
  });
});

describe("precisaMidiaNova (marca para o cron recoletar)", () => {
  const vencido = { media_type: "IMAGE", media_product_type: "FEED", media_url: cdn(AGORA.getTime() - DIA), thumbnail_url: null, filhos_urls: [] };
  it("viral sem análise ok com a capa vencida pede o detalhe de novo", () => {
    expect(precisaMidiaNova({ ...vencido, analise: null }, AGORA)).toBe(true);
    expect(precisaMidiaNova({ ...vencido, analise: { status: "falhou", tentativas: 3, erro: "resposta fora do formato" } }, AGORA)).toBe(true);
  });
  it("análise ok ou falha definitiva: não gasta chamada da Meta", () => {
    expect(precisaMidiaNova({ ...vencido, analise: { status: "ok", tentativas: 1, erro: null } }, AGORA)).toBe(false);
    expect(precisaMidiaNova({ ...vencido, analise: { status: "falhou", tentativas: 100, erro: "post sem ideia legível para aprender" } }, AGORA)).toBe(false);
  });
  it("link no prazo, mas a capa não baixou (403): a falha 'capa indisponível' também marca", () => {
    const valido = { ...vencido, media_url: cdn(AGORA.getTime() + 3 * DIA) };
    expect(precisaMidiaNova({ ...valido, analise: null }, AGORA)).toBe(false);
    expect(precisaMidiaNova({ ...valido, analise: { status: "falhou", tentativas: 1, erro: "capa indisponível (link expirado?)" } }, AGORA)).toBe(true);
    expect(precisaMidiaNova({ ...valido, analise: { status: "falhou", tentativas: 2, erro: "vídeo indisponível (link expirado?)" } }, AGORA)).toBe(true);
  });
});

describe("filaDoLote", () => {
  const analises = new Map<string, AnaliseGuardada>([
    ["ok-atual", { status: "ok", tentativas: 1, erro: null, versao: VERSAO_ANALISE }],
    ["ok-antiga", { status: "ok", tentativas: 1, erro: null, versao: 3 }],
    ["falhou-3", { status: "falhou", tentativas: 3, erro: "ia: 400 credit balance is too low", versao: 1 }],
    ["definitiva", { status: "falhou", tentativas: 100, erro: "post sem ideia legível para aprender", versao: 1 }],
  ]);
  const posts = [
    post({ id: "ok-atual", nicho: "turismo" }),
    post({ id: "ok-antiga", nicho: "turismo", multiplo: 50 }),
    post({ id: "falhou-3", nicho: "fintech", multiplo: 9 }),
    post({ id: "definitiva", nicho: "turismo" }),
    post({ id: "fin-novo", nicho: "fintech", multiplo: 20 }),
    post({ id: "tur-a", nicho: "turismo", multiplo: 7 }),
    post({ id: "tur-b", nicho: "turismo", multiplo: 30 }),
    post({ id: "seg", nicho: "seguros", multiplo: 6 }),
  ];
  // Fintech tem 4 modelos; turismo 0; seguros 1.
  const modelos = { fintech: 4, turismo: 0, seguros: 1 };

  it("sem análise ok (inclui as 3 falhas seguidas, fora a definitiva), nicho com menos modelos primeiro e maior múltiplo dentro dele", () => {
    const fila = filaDoLote(posts, analises, modelos, { reanalisar: false });
    expect(fila.map((p) => p.id)).toEqual(["tur-b", "tur-a", "seg", "fin-novo", "falhou-3"]);
  });

  it("reanálise das versões antigas só no fim, depois de todos os pendentes", () => {
    const fila = filaDoLote(posts, analises, modelos, { reanalisar: true });
    expect(fila.map((p) => p.id)).toEqual(["tur-b", "tur-a", "seg", "fin-novo", "falhou-3", "ok-antiga"]);
  });
});

// ---------- A fila do cron não gasta tentativa com link vencido ----------

async function jpeg(): Promise<Buffer> {
  return sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#222" } }).jpeg().toBuffer();
}

describe("analisarViraisPendentes com link vencido", () => {
  it("pula o post sem chamar a IA nem gravar falha (fica para o cron recoletar) e conta à parte", async () => {
    const gravados: string[] = [];
    const repo: RepositorioAnalise = {
      pendentes: async () => [post({ id: "vencido", media_url: cdn(AGORA.getTime() - DIA) }), post({ id: "bom" })],
      custoDesde: async () => 0,
      gravar: async (id) => void gravados.push(id),
      guardarMiniatura: async () => undefined,
    };
    const chamadas: string[] = [];
    const llm: LLM = {
      nome: "claude:claude-haiku-4-5",
      gerar: async () => "",
      gerarComAnexos: async (_s, prompt) => {
        chamadas.push(prompt);
        anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
        return JSON.stringify({
          formato: "imagem-unica", tipo_gancho: "numero", texto_gancho: "3 contas que todo MEI esquece", capa_sem_texto: false, estrutura: ["Capa: o número"],
          padrao_visual: { fundo: "sólido", contraste: "alto", densidade_texto: "baixa", uso_rosto: false, estilo: "título grande" },
          gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum", emocao: "curiosidade", tipo_conteudo: "educativo", depende_de: ["nenhum"],
          serve_de_modelo: true, motivo_nao_modelo: null, tema_do_nicho: true, desinformacao: false, idioma: "pt", por_que: "Lista curta para conferir depois.",
        });
      },
    };
    const imagem = await jpeg();
    const r = await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => imagem, fonteImagem: null, fonteVideo: null, agora: AGORA });
    expect(r).toMatchObject({ analisados: 1, falhas: 0, aguardando_recoleta: 1 });
    expect(chamadas).toHaveLength(1);
    expect(gravados).toEqual(["bom"]);
  });
});

// ---------- saas-b2b nunca teve análise ok: a pasta da miniatura tem dígito ----------

describe("gravar com a miniatura de nicho com dígito (saas-b2b)", () => {
  it("o banco recusa a miniatura (23514, regra ^[a-z-]+/ da 0051): grava a análise sem ela", async () => {
    const { repositorioAnaliseSupabase } = await import("@/lib/radar/analise-banco");
    const chamadas: Record<string, unknown>[] = [];
    const cliente = {
      rpc: async (_nome: string, args: { p_campos: Record<string, unknown> }) => {
        chamadas.push(args.p_campos);
        if (typeof args.p_campos.miniatura === "string" && !/^[a-z-]+\//.test(args.p_campos.miniatura)) return { data: null, error: { code: "23514" } };
        return { data: { status: "ok" }, error: null };
      },
    };
    const repo = repositorioAnaliseSupabase(() => cliente as never);
    await repo.gravar("1", { status: "ok", formato: "carrossel", miniatura: "saas-b2b/1.webp" });
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1].miniatura).toBeNull();
    // Outro 23514 (sem miniatura para tirar) continua erro.
    await expect(repo.gravar("2", { status: "ok", formato: "carrossel", miniatura: null })).resolves.toBeUndefined();
  });
});
