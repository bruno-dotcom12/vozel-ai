// Cobertura da análise do radar e bloqueio do dado simulado como prova. Ideia e desenho de Artur Castro (PR #31,
// "Proposta complementar: evidências e cobertura do radar"), trazidos para a R10 só no que o Bruno aceitou: o registro
// do que a IA viu (imagem, carrossel inteiro ou parcial, só a capa do vídeo, vídeo inteiro) com as limitações, e
// número e múltiplo de fonte simulada fora das provas.
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import { anotarUso } from "@/lib/llm/medidor";
import { analisarViraisPendentes, evidenciaDasImagens, imagensDoPostComCobertura, type PostPendente, type RepositorioAnalise } from "@/lib/radar/analise";
import { evidenciaSchema, lerEvidencia, resumoCobertura } from "@/lib/radar/evidencia";
import { paraTela } from "@/lib/radar/consultas";
import { provaDoPadrao, provaDoVideo } from "@/lib/radar/catalogo-vivo";
import type { ViralRadar } from "@/lib/radar/contrato";

async function jpeg(): Promise<Buffer> {
  return sharp({ create: { width: 600, height: 750, channels: 3, background: "#333" } }).jpeg().toBuffer();
}

function post(extra: Partial<PostPendente> = {}): PostPendente {
  return {
    id: "p1", nicho: "fintech", usuario: "conta", media_type: "IMAGE", media_product_type: "FEED", legenda: "Salve", media_url: "https://cdn.exemplo/capa.jpg",
    thumbnail_url: null, filhos_urls: [], curtidas: 900, comentarios: 30, visualizacoes: null, multiplo: 6, seguidores_na_leitura: 20_000,
    fonte: "meta-business-discovery", publicado_em: "2026-09-20T12:00:00Z", lido_em: "2026-10-01T12:00:00Z", ...extra,
  };
}
const lam = (n: number) => Array.from({ length: n }, (_, i) => `https://cdn.exemplo/l${i + 1}.jpg`);

describe("evidência: o contrato", () => {
  it("carrossel completo exige o total igual ao que foi visto e as posições", () => {
    const base = { versao: 1, fonte: "meta-business-discovery", publicado_em: null, coletado_em: null, analisado_em: null, limitacoes: [], metricas: { curtidas: 1, comentarios: 0, visualizacoes: null, salvamentos: null, compartilhamentos: null } };
    expect(evidenciaSchema.safeParse({ ...base, cobertura: "carrossel_completo", imagens: { quantidade: 3, posicoes: [1, 2, 3], total: 3 } }).success).toBe(true);
    expect(evidenciaSchema.safeParse({ ...base, cobertura: "carrossel_completo", imagens: { quantidade: 3, posicoes: null, total: 5 } }).success).toBe(false);
    expect(lerEvidencia({ versao: 2 })).toBeNull();
    expect(resumoCobertura(null)).toMatch(/não registrada/);
  });
});

describe("evidência: o que a IA viu (montada pelo servidor, nunca pelo modelo)", () => {
  it("imagem única; carrossel inteiro (até 10 lâminas) ou parcial (mais de 10, ou lâmina que não baixou); capa de vídeo", async () => {
    const img = await jpeg();
    const baixar = async () => img;
    const e1 = evidenciaDasImagens(post(), await imagensDoPostComCobertura(post(), baixar));
    expect(e1).toMatchObject({ cobertura: "imagem", imagens: { quantidade: 1 }, limitacoes: [], metricas: { curtidas: 900, salvamentos: null } });

    const c3 = post({ media_type: "CAROUSEL_ALBUM", filhos_urls: lam(3) });
    expect(evidenciaDasImagens(c3, await imagensDoPostComCobertura(c3, baixar))).toMatchObject({ cobertura: "carrossel_completo", imagens: { quantidade: 3, total: 3, posicoes: [1, 2, 3] }, limitacoes: [] });

    const c14 = post({ media_type: "CAROUSEL_ALBUM", filhos_urls: lam(14) });
    expect(evidenciaDasImagens(c14, await imagensDoPostComCobertura(c14, baixar))).toMatchObject({ cobertura: "carrossel_parcial", imagens: { quantidade: 10, total: 14 }, limitacoes: ["limite_amostra"] });

    const falha = async (u: string) => { if (u.endsWith("l2.jpg")) throw new Error("403"); return img; };
    expect(evidenciaDasImagens(c3, await imagensDoPostComCobertura(c3, falha))).toMatchObject({ cobertura: "carrossel_parcial", imagens: { quantidade: 2, total: 3 }, limitacoes: ["midia_indisponivel"] });

    const reel = post({ media_type: "VIDEO", media_product_type: "REELS", thumbnail_url: "https://cdn.exemplo/capa.jpg", media_url: "https://cdn.exemplo/v.mp4" });
    expect(evidenciaDasImagens(reel, await imagensDoPostComCobertura(reel, baixar))).toMatchObject({ cobertura: "capa_de_video", imagens: { quantidade: 1 } });
  });

  it("a fila grava a evidência junto da análise; Reels pela capa leva o motivo (vídeo desligado)", async () => {
    const gravados: Record<string, Record<string, unknown>> = {};
    const repo: RepositorioAnalise = {
      pendentes: async () => [post(), post({ id: "r1", media_type: "VIDEO", media_product_type: "REELS", thumbnail_url: "https://cdn.exemplo/capa.jpg", media_url: "https://cdn.exemplo/v.mp4" })],
      custoDesde: async () => 0,
      gravar: async (id, c) => void (gravados[id] = c),
      guardarMiniatura: async () => undefined,
    };
    const llm: LLM = {
      nome: "claude:claude-haiku-4-5",
      gerar: async () => "",
      gerarComAnexos: async () => {
        anotarUso("[ia] anexos claude-haiku-4-5 entrada=3000 saida=400 ms=900");
        return JSON.stringify({
          formato: "imagem-unica", tipo_gancho: "numero", texto_gancho: "3 contas que todo MEI esquece", capa_sem_texto: false, estrutura: ["Capa: o número"],
          padrao_visual: { fundo: "sólido", contraste: "alto", densidade_texto: "baixa", uso_rosto: false, estilo: "título grande" },
          gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum", emocao: "curiosidade", tipo_conteudo: "educativo", depende_de: ["nenhum"],
          serve_de_modelo: true, motivo_nao_modelo: null, tema_do_nicho: true, desinformacao: false, idioma: "pt", por_que: "Lista curta para conferir depois.",
        });
      },
    };
    const img = await jpeg();
    await analisarViraisPendentes({ llm, repositorio: repo, baixar: async () => img, fonteImagem: null, fonteVideo: null });
    expect(lerEvidencia(gravados.p1.evidencia)).toMatchObject({ cobertura: "imagem", fonte: "meta-business-discovery" });
    expect(lerEvidencia(gravados.r1.evidencia)).toMatchObject({ cobertura: "capa_de_video", limitacoes: ["recurso_desativado"] });
  });

  it("antes da migração (RPC recusa 'evidencia', 22023): grava a análise sem ela e avisa no log, nunca perde a análise", async () => {
    const { repositorioAnaliseSupabase } = await import("@/lib/radar/analise-banco");
    const chamadas: Record<string, unknown>[] = [];
    const cliente = {
      rpc: async (_n: string, a: { p_campos: Record<string, unknown> }) => {
        chamadas.push(a.p_campos);
        return "evidencia" in a.p_campos ? { data: null, error: { code: "22023" } } : { data: { status: "ok" }, error: null };
      },
    };
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    await repositorioAnaliseSupabase(() => cliente as never).gravar("p1", { status: "ok", formato: "imagem-unica", evidencia: { versao: 1 } });
    expect(chamadas).toHaveLength(2);
    expect("evidencia" in chamadas[1]).toBe(false);
    expect(aviso).toHaveBeenCalled();
    aviso.mockRestore();
  });
});

describe("dado simulado nunca vira prova (número e múltiplo de fonte 'simulada' não aparecem)", () => {
  const vivo = (extra: Partial<ViralRadar> = {}): ViralRadar => ({
    id: "1", fonte: "meta-business-discovery", nicho: "fintech", rede: "instagram",
    perfil: { usuario: "conta", nome: "Conta", seguidores: 9000, origem: "curadoria", pais: "BR" },
    formato: "lista", tipo_gancho: "numero", padrao_id: "lista--numero", texto_gancho: "5 gastos que somem", estrutura: ["Capa"], padrao_visual: null,
    gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem", emocao: "identificacao", porque: "Lista os gastos pequenos.", serve_de_modelo: true,
    legenda_curta: "", link: "https://www.instagram.com/p/A/", publicado_em: "2026-09-20T12:00:00Z", lido_em: "2026-09-29T12:00:00Z",
    numeros: { curtidas: 40000, comentarios: 900, visualizacoes: null, compartilhamentos: null }, multiplo: 6.2, viral: true, verificado: true, idioma: "pt",
    miniatura_caminho: null, ...extra,
  });

  it("na tela: sem múltiplo nem número quando a fonte é simulada", () => {
    expect(paraTela(vivo())).toMatchObject({ multiplo: 6.2 });
    expect(paraTela(vivo({ fonte: "simulada" }))).toMatchObject({ multiplo: null, numero: null });
    expect(paraTela(vivo({ fonte: "simulada", multiplo: null }))).toMatchObject({ multiplo: null, numero: null });
  });

  it("na frase de prova do padrão e do vídeo: com algum simulado no grupo, não há frase com número", () => {
    const forca = { nota: 1, comprovado: true, virais_90d: 4, perfis: 3, multiplo_medio: 6.1, na_base: 0, gatilho_salvar: null, gatilho_compartilhar: null };
    expect(provaDoPadrao({ forca, vivos: [vivo()] }, "fintech")).toMatch(/4 posts de 3 perfis/);
    expect(provaDoPadrao({ forca, vivos: [vivo(), vivo({ id: "2", fonte: "simulada" })] }, "fintech")).toBeUndefined();
    expect(provaDoPadrao({ forca: { ...forca, comprovado: false }, vivos: [vivo({ fonte: "simulada" })] }, "fintech")).toBeUndefined();
    expect(provaDoVideo({ forca, vivos: [vivo({ fonte: "simulada", formato: "video" })] }, "fintech")).toBeUndefined();
  });
});
