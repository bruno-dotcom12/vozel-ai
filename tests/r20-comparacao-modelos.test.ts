import { afterEach, expect, it, vi } from "vitest";
import { prepararComparacaoModelo, type ReferenciaComparativa } from "@/lib/radar/comparacao-modelos";
import { analisarViral, analisarViralComGemini, lerReceitaViral, type PostPendente } from "@/lib/radar/analise";
import type { LLM } from "@/lib/llm";

afterEach(() => vi.unstubAllEnvs());
const alvo: PostPendente = { id: "alvo", nicho: "fintech", media_type: "IMAGE", media_product_type: "FEED", publicado_em: "2026-10-01T12:00:00Z", usuario: null, legenda: "Texto do alvo", media_url: null, thumbnail_url: null, filhos_urls: null, curtidas: 1000, comentarios: 20, visualizacoes: null, multiplo: 8, seguidores_na_leitura: 10000 };
const imagem = Buffer.from("imagem simulada, nunca baixada");
const refs = (): ReferenciaComparativa[] => Array.from({ length: 4 }, (_, i) => ({ id: `ref-${i}`, nicho: alvo.nicho, media_type: "IMAGE", publicado_em: alvo.publicado_em!, viral: i < 2, multiplo: i < 2 ? 8 : 1, legenda: `Referência ${i}`, imagens: [imagem] }));
const receita = { mecanismo: "Tensão concreta seguida de ações aplicáveis", dor: null, capa: { layout: "so-tipografia", posicao_texto: "centro", tamanho_texto: "grande", caixa_alta: false, destaque: "cor", fundo: "claro", elementos: [], palavras: 4 }, laminas: [{ funcao: "Abre com uma pergunta", texto: "Como conferir o trabalho?", ponte: "" }], legenda: { abre_com: "Apresenta uma conferência", tamanho: "media", puxa_para_legenda: false, convite: "" } };
const resposta = { formato: "imagem-unica", tipo_gancho: "pergunta", texto_gancho: "Como conferir o trabalho?", estrutura: ["Uma conferência aplicável"], padrao_visual: { fundo: "claro", contraste: "alto", densidade_texto: "baixa", uso_rosto: false, estilo: "Título legível" }, gatilho_salvar: "checklist", gatilho_compartilhar: "nenhum", emocao: "curiosidade", tipo_conteudo: "educativo", serve_de_modelo: true, tema_do_nicho: true, desinformacao: false, idioma: "pt", por_que: "Oferece ações para conferir o trabalho", depende_de: ["nenhum"], receita };

it("OFF ignora pares, preserva pedido e não anexa imagens extras", async () => {
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "0");
  expect(prepararComparacaoModelo(alvo, refs())).toEqual({ pedido: "", imagens: [], comparacao: undefined });
  const gerarComAnexos = vi.fn(async (_s: string, _p: string, _a: unknown) => JSON.stringify(resposta));
  const r = await analisarViral(alvo, { nome: "simulado", gerar: async () => "", gerarComAnexos } as LLM, async () => { throw Error("rede proibida"); }, [imagem], refs());
  expect(gerarComAnexos.mock.calls[0][2]).toHaveLength(1);
  expect(r.analise.receita).not.toHaveProperty("comparacao_modelo");
});
it("ON anexa pares reais depois do alvo e registra só IDs fornecidos no servidor", async () => {
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
  const gerarComAnexos = vi.fn(async (_s: string, _p: string, _a: unknown) => JSON.stringify({ ...resposta, receita: { ...receita, comparacao_modelo: { versao: 1, alvo_id: "forjado", ids: ["inventado"] } } }));
  const r = await analisarViral(alvo, { nome: "simulado", gerar: async () => "", gerarComAnexos } as LLM, async () => { throw Error("rede proibida"); }, [imagem], refs());
  expect(gerarComAnexos.mock.calls[0][2]).toHaveLength(5);
  expect(gerarComAnexos.mock.calls[0][1]).toContain('"id":"ref-0"');
  expect(r.analise.receita?.comparacao_modelo).toEqual({ versao: 1, alvo_id: alvo.id, ids: refs().map(r => r.id) });
  expect(r.analise.serve_de_modelo).toBe(false); // Sem notas v2, não concede aprovação.
});
it("Gemini também recebe pares e a proveniência é do servidor, com fetch simulado", async () => {
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
  const corpos: string[] = [];
  const f = async (_url: unknown, init?: RequestInit) => {
    corpos.push(String(init?.body));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(resposta) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 0, candidatesTokenCount: 0 } }), { headers: { "content-type": "application/json" } });
  };
  const r = await analisarViralComGemini(alvo, { chave: "simulada", modelo: "gemini-3.8-flash" }, { imagens: [imagem], referenciasComparativas: refs(), fetch: f as typeof fetch });
  expect(corpos.join()).toContain("ref-0");
  expect(r.analise.receita?.comparacao_modelo?.ids).toHaveLength(4);
});
it.each(["outro_nicho", "outro_formato", "sem_imagem", "periodo_distante", "duplicadas", "alvo", "so_virais"])("não confirma comparação inválida: %s", motivo => {
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
  const r = refs().map(v => motivo === "outro_nicho" ? { ...v, nicho: "outro" } : motivo === "outro_formato" ? { ...v, media_type: "VIDEO" } : motivo === "sem_imagem" ? { ...v, imagens: [] } : motivo === "periodo_distante" ? { ...v, publicado_em: "2025-01-01T12:00:00Z" } : motivo === "duplicadas" ? { ...v, id: "mesmo" } : motivo === "alvo" ? { ...v, id: alvo.id } : { ...v, viral: true });
  expect(prepararComparacaoModelo(alvo, r).comparacao).toBeUndefined();
});
it("receita não aceita proveniência inventada na resposta", () => {
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
  expect(lerReceitaViral({ ...receita, comparacao_modelo: { versao: 1, alvo_id: "alvo", ids: ["1", "2", "3"] } }, { formato: "imagem-unica", media_type: "IMAGE" })).not.toHaveProperty("comparacao_modelo");
});
it("ON recusa receita acima de 12.000 bytes UTF-8; OFF conserva o limite anterior", () => {
  const longo = { ...receita, mecanismo: "界".repeat(90), laminas: Array.from({ length: 12 }, () => ({ funcao: "界".repeat(140), texto: "界".repeat(140), ponte: "界".repeat(120) })) };
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "0");
  expect(lerReceitaViral(longo, { formato: "carrossel", media_type: "CAROUSEL_ALBUM" })).not.toBeNull();
  vi.stubEnv("RADAR_MODELOS_DURAVEIS", "1");
  expect(lerReceitaViral(longo, { formato: "carrossel", media_type: "CAROUSEL_ALBUM" })).toBeNull();
});
