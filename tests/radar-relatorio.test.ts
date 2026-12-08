// Rodada 10 (Lente, C2): o relatório "o que viraliza hoje" por nicho (docs/pesquisa/radar-o-que-viraliza.md).
import { describe, expect, it } from "vitest";
import { montarRelatorio, type AnaliseDoRelatorio, type LinhaRelatorio } from "@/lib/radar/relatorio";

const AGORA = Date.parse("2026-10-02T12:00:00Z");
const DIA = 86_400_000;

function linha(extra: Omit<Partial<LinhaRelatorio>, "analise"> & { analise?: Partial<AnaliseDoRelatorio> | null } = {}): LinhaRelatorio {
  const { analise, ...resto } = extra;
  return {
    id: Math.random().toString(36).slice(2), nicho: "contabilidade", usuario: "perfil.a", viral: true, multiplo: 8, curtidas: 900, comentarios: 40,
    publicado_em: new Date(AGORA - 10 * DIA).toISOString(), legenda: "Salve para a próxima reunião", media_type: "CAROUSEL_ALBUM", filhos: 4,
    analise: analise === null ? null : {
      status: "ok", formato: "carrossel", tipo_gancho: "numero", texto_gancho: "5 erros que travam o seu caixa", estrutura: ["Capa: número e promessa", "Lâmina 2: o primeiro erro"],
      gatilho_salvar: "checklist", gatilho_compartilhar: "mande_para_quem", tipo_conteudo: "educativo", serve_de_modelo: true, motivo_nao_modelo: null,
      por_que: "Lista curta de erros que todo dono de empresa comete, boa de guardar.", emocao: "curiosidade", video: false, versao: 7, evidencia: null, ...analise,
    },
    ...resto,
  };
}

describe("montarRelatorio", () => {
  const linhas: LinhaRelatorio[] = [
    linha({ usuario: "perfil.a" }),
    linha({ usuario: "perfil.a", multiplo: 12 }),
    linha({ usuario: "perfil.b", analise: { texto_gancho: "7 impostos que o MEI esquece" } }),
    // Promoção analisada: viral, mas não serve.
    linha({ usuario: "perfil.c", analise: { tipo_conteudo: "promocao", serve_de_modelo: false, motivo_nao_modelo: "desconto da própria marca", gatilho_salvar: "nenhum", gatilho_compartilhar: "nenhum" } }),
    // Sorteio barrado na coleta: múltiplo alto, não viral, legenda de sorteio.
    linha({ usuario: "perfil.d", viral: false, multiplo: 30, legenda: "SORTEIO! Para concorrer siga e marque 3 amigos", analise: null }),
    // Viral ainda sem análise.
    linha({ usuario: "perfil.e", analise: null }),
    linha({ nicho: "pets", usuario: "pet.a", analise: { formato: "video", tipo_gancho: "historia-pessoal", serve_de_modelo: false, gatilho_salvar: "nenhum", gatilho_compartilhar: "identidade", tipo_conteudo: "humor" } }),
  ];
  const md = montarRelatorio(linhas, { agora: AGORA, nichos: ["contabilidade", "pets", "advocacia"], postsPorNicho: { contabilidade: 400, pets: 120, advocacia: 0 } });

  it("abre com a limitação: a Business Discovery não dá salvamentos nem compartilhamentos", () => {
    expect(md).toMatch(/salvamentos/);
    expect(md).toMatch(/compartilhamentos/);
    expect(md.indexOf("salvamentos")).toBeLessThan(md.indexOf("## "));
  });

  it("por nicho: virais, analisados, modelos e o padrão comprovado (3 modelos de 2 perfis em 90 dias)", () => {
    const sec = md.slice(md.indexOf("## Contabilidade"), md.indexOf("## ", md.indexOf("## Contabilidade") + 3));
    expect(sec).toMatch(/Virais: 5/);
    expect(sec).toMatch(/analisados: 4/);
    expect(sec).toMatch(/modelos: 3/);
    expect(sec).toMatch(/Padrões comprovados: 1/);
    expect(sec).toMatch(/carrossel \+ número/);
    expect(sec).toContain("7 impostos que o MEI esquece");
    expect(sec).toContain("Lista curta de erros");
  });

  it("separa o que é só promoção ou sorteio (analisado e barrado na coleta)", () => {
    const sec = md.slice(md.indexOf("## Contabilidade"));
    expect(sec).toMatch(/Promoção ou sorteio: 2/);
    expect(sec).toContain("desconto da própria marca");
  });

  it("nicho sem post coletado vai para a lista do fim; sem travessão no texto", () => {
    expect(md).toMatch(/Sem dados[\s\S]*Advocacia/);
    expect(md).not.toMatch(/[—–]/);
  });
});

describe("cobertura no relatório (registro de Artur Castro, PR #31)", () => {
  const ev = (cobertura: string, quantidade = 1, total: number | null = null) => ({
    versao: 1, fonte: "meta-business-discovery", publicado_em: null, coletado_em: null, analisado_em: null, cobertura,
    imagens: { quantidade, posicoes: cobertura === "carrossel_completo" ? Array.from({ length: quantidade }, (_, i) => i + 1) : null, total }, limitacoes: [],
    metricas: { curtidas: 1, comentarios: 0, visualizacoes: null, salvamentos: null, compartilhamentos: null },
  });
  const linhas: LinhaRelatorio[] = [
    // Registrada: vídeo inteiro, capa de vídeo e carrossel parcial.
    linha({ usuario: "a", media_type: "VIDEO", analise: { formato: "video", evidencia: ev("video_enviado_com_audio") } }),
    linha({ usuario: "b", media_type: "VIDEO", analise: { formato: "video", evidencia: ev("capa_de_video") } }),
    linha({ usuario: "c", media_type: "CAROUSEL_ALBUM", filhos: 14, analise: { evidencia: ev("carrossel_parcial", 10, 14) } }),
    // Antiga, sem evidência: estimada pelo registro (vídeo assistido x só capa; lâminas guardadas na versão atual).
    linha({ usuario: "d", media_type: "VIDEO", analise: { formato: "video", video: true } }),
    linha({ usuario: "e", media_type: "VIDEO", analise: { formato: "video", video: false } }),
    linha({ usuario: "f", media_type: "CAROUSEL_ALBUM", filhos: 6, analise: { versao: 7 } }),
    linha({ usuario: "g", media_type: "IMAGE", analise: {} }),
  ];
  const md = montarRelatorio(linhas, { agora: AGORA, nichos: ["contabilidade"], postsPorNicho: { contabilidade: 100 } });

  it("por nicho: vistos inteiros x só pela capa ou parcial, e quantos são estimados pelo registro", () => {
    expect(md).toMatch(/Cobertura dos 7 analisados: 4 vistos inteiros, 3 só pela capa ou em parte \(4 estimados pelo registro\)/);
  });

  it("no total: quantos modelos se sustentam só com análise completa", () => {
    expect(md).toMatch(/Modelos com análise completa: 4 de 7/);
  });
});
