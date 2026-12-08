import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarFiltroModelosDuraveis, motivoModeloNaoDuravel } from "@/lib/radar/modelos-duraveis";
import { lerAnaliseViral, lerReceitaViral, SISTEMA_ANALISE_VIRAL, sistemaAnaliseViral } from "@/lib/radar/analise";
import { ehModelo } from "@/lib/radar/contrato";
import { receitaDaLinha, viralDaLinha } from "@/lib/radar/banco";
import { comSegundaOpiniao } from "@/lib/radar/tema-do-nicho";

import { serveDeOrigem } from "@/lib/radar/origem";
import { catalogoVivoDoNicho, padroesDeVideo } from "@/lib/radar/catalogo-vivo";
import { AGORA_R13, viral } from "./fixtures-r13";

const qualidade = {
  versao: 2,
  criterios: {
    texto: { nota: 8, motivo: "Texto natural com sujeito e ação claros na primeira leitura", confianca: "confirmada", humano: true, claro: true, sem_jargao: true, sem_ambiguidade: true, sem_fragmentacao: true },
    gancho: { nota: 8, motivo: "Mostra uma tarefa reconhecível e o risco de esquecer uma etapa", confianca: "confirmada", tensao_ou_misterio_emocional: true, imagem_concreta: true, entrega_promessa: true, apenas_narra_fato: false },
    capricho: { nota: 8, motivo: "Texto e arte organizam as etapas melhor que as duas referências", confianca: "confirmada", acima_da_media_do_nicho: true, referencias_comparativas: [{ referencia: "referencia-1", evidencia: "Etapas e contraste mais claros do que a referência recebida" }, { referencia: "referencia-2", evidencia: "Texto mais compreensível e respiro maior entre as etapas" }] },
    transferencia: { nota: 8, motivo: "Risco reconhecível seguido de conferência aplicável em outra tarefa", confianca: "confirmada", mecanismo: "Tensão por erro evitável seguida de uma sequência de conferência", funciona_em_outro_nicho: true, sem_copiar_assunto_frase_ou_fato: true },
  },
  visual: { legivel: true, hierarquia_clara: true, composicao_cuidada: true, evidencia: "Título destacado, margens consistentes e etapas bem separadas" },
  durabilidade: { depende_de_evento: false, motivo_atencao: "utilidade_do_nicho", evidencia: "Método reutilizável para conferir o trabalho antes da entrega" },
  utilidade: { tema_do_nicho: true, entrega: "Checklist aplicável na próxima conferência de trabalho", motivo_salvar: "Consultar as etapas durante a conferência", motivo_compartilhar: null },
};
const receita = {
  comparacao_modelo: { versao: 1 as const, ids: ["referencia-1", "referencia-2", "referencia-3", "referencia-4"], alvo_id: "post-alvo" },
  qualidade_modelo: qualidade, mecanismo: "Conferência por etapas que evita esquecer tarefas",
  dor: null, capa: { layout: "so-tipografia", posicao_texto: "centro", tamanho_texto: "grande", caixa_alta: false, destaque: "cor", fundo: "claro", elementos: [], palavras: 5 },
  laminas: [{ funcao: "Apresenta o roteiro para conferência", texto: "Confira o trabalho por etapas", ponte: "" }],
  legenda: { abre_com: "Como conferir o trabalho", tamanho: "media", puxa_para_legenda: false, convite: "" },
};
const resposta = { formato: "lista", tipo_gancho: "numero", texto_gancho: "5 etapas para conferir o trabalho", estrutura: ["Apresenta as etapas de conferência"],
  padrao_visual: { fundo: "claro", contraste: "alto", densidade_texto: "media", uso_rosto: false, estilo: "Título grande e etapas separadas" },
  gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum", emocao: "curiosidade", tipo_conteudo: "educativo", serve_de_modelo: true,
  tema_do_nicho: true, desinformacao: false, idioma: "pt", por_que: "Entrega uma conferência por etapas para consultar depois", depende_de: ["nenhum"], receita };
const ctx = { id: "post-alvo", media_type: "IMAGE", media_product_type: "FEED" };
const ligado = () => vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
afterEach(() => vi.unstubAllEnvs());

describe("Modelos úteis e duráveis, sem IA nem banco", () => {
  it.each([undefined, "0", "true", "on"])("OFF (%s) preserva prompt byte a byte e análise sem novas evidências", (valor) => {
    vi.stubEnv("RADAR_MODELOS_DURAVEIS", valor);
    expect(sistemaAnaliseViral()).toBe(SISTEMA_ANALISE_VIRAL);
    const a = lerAnaliseViral({ ...resposta, receita: { ...receita, qualidade_modelo: undefined } }, ctx)!;
    expect(a.serve_de_modelo).toBe(true);
    expect(aplicarFiltroModelosDuraveis(a)).toBe(a);
    expect(a.receita).not.toHaveProperty("qualidade_modelo");
  });
  it("OFF continua lendo receita v1 persistida sem remover provas legadas", () => {
    vi.stubEnv("RADAR_MODELOS_DURAVEIS", "0");
    const { criterios: _criterios, ...anterior } = qualidade;
    const qualidadeV1 = { ...anterior, versao: 1 };
    expect(receitaDaLinha({ ...receita, qualidade_modelo: qualidadeV1 })?.qualidade_modelo).toEqual(qualidadeV1);
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: qualidadeV1 } })).toBeNull();
  });
  it("aceita checklist útil legível e persiste provas na receita existente", () => {
    ligado(); const a = lerAnaliseViral(resposta, ctx, receita.comparacao_modelo)!;
    expect(a.serve_de_modelo).toBe(true);
    expect(receitaDaLinha(a.receita)?.qualidade_modelo).toEqual(qualidade);
    expect(lerReceitaViral(receita, { formato: "lista", media_type: "IMAGE", comparacao_modelo: receita.comparacao_modelo })?.qualidade_modelo).toEqual(qualidade);
  });
  it.each(["evento_passageiro", "misto", "incerto"])("recusa motivo de atenção %s mesmo com voto positivo", (motivo_atencao) => {
    ligado(); const a = lerAnaliseViral({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, durabilidade: { ...qualidade.durabilidade, motivo_atencao } } } }, ctx)!;
    expect(a.serve_de_modelo).toBe(false);
    expect(a.motivo_nao_modelo).toContain("evento");
  });
  it("recusa dependência de evento mesmo declarada como utilidade", () => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, durabilidade: { ...qualidade.durabilidade, depende_de_evento: true } } } })).toContain("evento");
  });
  it("não usa blacklist: orientação reutilizável pode mencionar eleição e acidente", () => {
    ligado(); expect(lerAnaliseViral({ ...resposta, texto_gancho: "Como preparar a equipe para eleição ou acidente" }, ctx, receita.comparacao_modelo)?.serve_de_modelo).toBe(true);
  });
  it.each(["legivel", "hierarquia_clara", "composicao_cuidada"])("recusa arte sem %s confirmado", (campo) => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, visual: { ...qualidade.visual, [campo]: false } } } })).toContain("Arte");
  });
  it("contraste baixo contradiz confirmação de legibilidade", () => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, padrao_visual: { contraste: "baixo" } })).toContain("Arte");
  });
  it("CTA vazio de utilidade não basta e gatilho sem justificativa não basta", () => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, utilidade: { ...qualidade.utilidade, motivo_salvar: null } } } })).toContain("utilidade");
    expect(motivoModeloNaoDuravel({ ...resposta, gatilho_salvar: "nenhum" })).toContain("utilidade");
  });
  it("foto bonita fora do tema não basta", () => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, utilidade: { ...qualidade.utilidade, tema_do_nicho: false } } } })).toContain("utilidade");
  });
  it("aceita envio útil justificado sem exigir checklist ou salvamento", () => {
    ligado(); expect(motivoModeloNaoDuravel({ ...resposta, gatilho_salvar: "nenhum", gatilho_compartilhar: "mande_para_quem", receita: { ...receita, qualidade_modelo: { ...qualidade, utilidade: { ...qualidade.utilidade, motivo_salvar: null, motivo_compartilhar: "Ajuda um colega a conferir o trabalho antes de entregar" } } } })).toBeNull();
  });
  it("sem metadados, inválidos ou sem receita não aprova silenciosamente", () => {
    ligado(); for (const r of [undefined, { ...receita, qualidade_modelo: undefined }, { ...receita, qualidade_modelo: { ...qualidade, visual: { legivel: "true" } } }]) {
      expect(lerAnaliseViral({ ...resposta, receita: r }, ctx)?.serve_de_modelo).toBe(false);
    }
  });
  it("notícia permanece recusada mesmo bonita e rotulada útil", () => {
    ligado(); expect(lerAnaliseViral({ ...resposta, tipo_conteudo: "noticia" }, ctx)?.serve_de_modelo).toBe(false);
  });
  it("segunda opinião de tema não ressuscita recusa sem evidências", () => {
    ligado(); const a = lerAnaliseViral({ ...resposta, receita: undefined, tema_do_nicho: false }, ctx)!;
    expect(comSegundaOpiniao(a, { modelo_ia: true, motivo_ia: null, fe: false }, { dentro: true, motivo: "Relaciona-se ao nicho" }).serve_de_modelo).toBe(false);
  });
  it("catálogo antigo deixa de servir até revisão, sem disparar reanálise", () => {
    ligado(); const v = { fonte: "meta-business-discovery" as const, viral: true, serve_de_modelo: true, gatilho_salvar: "checklist" as const, gatilho_compartilhar: "nenhum" as const };
    expect(ehModelo(v)).toBe(false);
    expect(ehModelo({ ...v, receita: receita as never })).toBe(true);
    const linha = { id: "1", fonte: "meta-business-discovery", viral: true, legenda: "Checklist útil", nicho_analises: { status: "ok", versao: 8, serve_de_modelo: true, gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum" } };
    expect(viralDaLinha(linha).serve_de_modelo).toBe(false);
  });
  it("origem e catálogo ignoram modelo=true legado e conservam referência aprovada", async () => {
    ligado();
    const antigo = viral("antigo", { modelo: true, salvar: "checklist" });
    const aprovado = viral("aprovado", { modelo: true, salvar: "checklist", receita: receita as never });
    expect(serveDeOrigem(antigo)).toBe(false);
    expect(serveDeOrigem(aprovado)).toBe(true);
    const vazio = await catalogoVivoDoNicho("fintech", 10, { vivos: [antigo], itens: [], clientes: [], agora: AGORA_R13 });
    expect(vazio).toEqual([]);
    const refs = await catalogoVivoDoNicho("fintech", 10, { vivos: [antigo, aprovado], itens: [], clientes: [], agora: AGORA_R13 });
    expect(refs.flatMap((r) => r.vivos).map((v) => v.id)).toEqual(["aprovado"]);
  });
  it("catálogo de vídeo aplica o mesmo portão a aprovação prévia", () => {
    ligado(); const antigo = viral("reel", { formato: "video", modelo: true, salvar: "checklist" });
    expect(padroesDeVideo([antigo])).toEqual([]);
  });
  it.each(["texto", "gancho", "capricho", "transferencia"] as const)("corte é 8 por critério, nunca média: %s", (nome) => {
    ligado();
    const criterios = { ...qualidade.criterios, [nome]: { ...qualidade.criterios[nome], nota: 7 } };
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios } } })).toContain(`Critério ${nome} abaixo do corte (7/8)`);
    expect(motivoModeloNaoDuravel(resposta)).toBeNull();
  });
  it.each(["texto", "gancho", "capricho", "transferencia"] as const)("nota 10 não compensa confiança incerta ou ausente: %s", (nome) => {
    ligado();
    for (const confianca of ["incerta", undefined, "alta"]) {
      const criterios = { ...qualidade.criterios, [nome]: { ...qualidade.criterios[nome], nota: 10, confianca } };
      expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios } } })).not.toBeNull();
    }
  });
  it.each([-1, 11, 8.5, "10"])("recusa nota inválida %s", (nota) => {
    ligado();
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, texto: { ...qualidade.criterios.texto, nota } } } } })).not.toBeNull();
  });
  it("versão 1 e critérios/motivos ausentes fecham sem incrementar versão global", () => {
    ligado();
    for (const q of [{ ...qualidade, versao: 1 }, { ...qualidade, criterios: undefined }, { ...qualidade, criterios: { ...qualidade.criterios, texto: { ...qualidade.criterios.texto, motivo: "" } } }]) {
      expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: q } })).not.toBeNull();
    }
  });
  it.each(["humano", "claro", "sem_jargao", "sem_ambiguidade", "sem_fragmentacao"])("recusa texto sem %s, mesmo nota alta", (campo) => {
    ligado();
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, texto: { ...qualidade.criterios.texto, [campo]: false } } } } })).toContain("Texto");
  });
  it.each(["tensao_ou_misterio_emocional", "imagem_concreta", "entrega_promessa"])("gancho exige %s sem compensar com alcance", (campo) => {
    ligado();
    const alcanceAlto = { ...resposta, seguidores: 10000000, multiplicador: 100, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, gancho: { ...qualidade.criterios.gancho, nota: 10, [campo]: false } } } } };
    expect(motivoModeloNaoDuravel(alcanceAlto)).toContain("Gancho");
  });
  it("narração factual não passa só porque o perfil é grande e deu alcance", () => {
    ligado();
    const altoAlcance = { ...resposta, seguidores: 10000000, texto_gancho: "A empresa abriu hoje", receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, gancho: { ...qualidade.criterios.gancho, nota: 10, apenas_narra_fato: true } } } } };
    expect(motivoModeloNaoDuravel(altoAlcance)).toContain("Gancho");
  });
  it("não presume média do nicho sem referências distintas", () => {
    ligado();
    const r = qualidade.criterios.capricho.referencias_comparativas[0];
    for (const referencias_comparativas of [[], [r], [r, { ...r, referencia: " referencia-1 " }]]) {
      expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, capricho: { ...qualidade.criterios.capricho, referencias_comparativas } } } } })).toContain("comparação");
    }
  });
  it("não confia em referências inventadas pelo analista nem no próprio alvo", () => {
    ligado();
    for (const referencia of ["referencia-inventada", "post-alvo"]) {
      const referencias_comparativas = [{ ...qualidade.criterios.capricho.referencias_comparativas[0], referencia }, qualidade.criterios.capricho.referencias_comparativas[1]];
      expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, capricho: { ...qualidade.criterios.capricho, referencias_comparativas } } } } })).toContain("não fornecida");
    }
  });
  it("comparação sem proveniência do servidor, inválida ou insuficiente fecha", () => {
    ligado();
    for (const comparacao_modelo of [undefined, { versao: 1, ids: [], alvo_id: "post-alvo" }, { versao: 1, ids: ["referencia-1", "referencia-2", "referencia-2"], alvo_id: "post-alvo" }, { versao: 1, ids: ["referencia-1", "referencia-2", "post-alvo"], alvo_id: "post-alvo" }, { versao: 1, ids: [1, 2, 3], alvo_id: "post-alvo" }]) {
      expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, comparacao_modelo } })).toContain("fornecidas pelo servidor");
    }
  });
  it("motivo de recusa cabe no limite persistido de 160 caracteres", () => {
    ligado();
    const criterios = { ...qualidade.criterios, texto: { ...qualidade.criterios.texto, nota: 7, motivo: "x".repeat(240) } };
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios } } })?.length).toBeLessThanOrEqual(160);
  });
  it("não aprova capricho declarado abaixo da média apesar de comparações", () => {
    ligado();
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, capricho: { ...qualidade.criterios.capricho, acima_da_media_do_nicho: false } } } } })).toContain("Capricho");
  });
  it.each(["funciona_em_outro_nicho", "sem_copiar_assunto_frase_ou_fato"])("transferência exige %s", (campo) => {
    ligado();
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, transferencia: { ...qualidade.criterios.transferencia, [campo]: false } } } } })).toContain("transferência");
  });
  it("limita justificativas para não estourar a receita", () => {
    ligado();
    expect(motivoModeloNaoDuravel({ ...resposta, receita: { ...receita, qualidade_modelo: { ...qualidade, criterios: { ...qualidade.criterios, texto: { ...qualidade.criterios.texto, motivo: "x".repeat(241) } } } } })).not.toBeNull();
    expect(Buffer.byteLength(JSON.stringify(receita))).toBeLessThan(12000);
  });
  it("prompt distingue métricas indisponíveis e julgamento, sem alegar salvamentos reais", () => {
    ligado(); expect(sistemaAnaliseViral()).toContain("NÃO prova salvamentos");
    expect(sistemaAnaliseViral()).toContain("Uma menção a evento");
  });
});
