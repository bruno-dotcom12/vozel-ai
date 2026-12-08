// Rodada 10: o portão dos roteiros com uma reescrita única (regras de código e checagem por IA da Lente). O que sobrar
// vai para revisão com o item do portão, que bloqueia; sugestão da IA vira item que não bloqueia.
import { describe, expect, it } from "vitest";
import type { LLM } from "@/lib/llm";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { ResultadoChecagem } from "@/lib/qualidade/checagem-ia";
import { aplicarPortaoRoteiros } from "@/lib/qualidade/portao-roteiro-ia";
import { PREFIXO_PORTAO } from "@/lib/qualidade/portao";

const base = (gancho: string): RoteiroVideo => ({
  id: "v1", titulo: "Três sinais de filtro sujo", rede: "instagram", duracao_seg: 45,
  gancho, gancho_tela: "Seu ar pinga água?",
  cenas: [
    { fala: "Abri esse filtro ontem, olha a poeira.", tela: "Filtro de 6 meses", como_gravar: "Mostre o filtro sujo em close, na mão." },
    { fala: "Primeiro sinal: cheiro de mofo quando liga.", tela: "1. Cheiro de mofo" },
    { fala: "Segundo: o ar sai fraco mesmo no máximo.", tela: "2. Ar fraco" },
    { fala: "Terceiro: pinga água na parede.", tela: "3. Pinga água" },
  ],
  chamada_final: "Salve e confira o seu antes do verão.",
  legenda: "Quanto tempo faz que você não olha o filtro do ar?\n\nConta aqui embaixo.",
});
const ENCHIDO = "Pois é, todo mês alguém me pergunta isso. Seu ar pinga água?";
const LIMPO = "Seu ar pinga água? O filtro pede socorro.";

function llmQue(gancho: string) {
  const chamadas: string[] = [];
  const llm: LLM = {
    nome: "falso",
    gerar: async (_s, prompt) => {
      chamadas.push(prompt);
      const r = base(gancho);
      return JSON.stringify({ roteiros: [{ id: "v1", titulo: r.titulo, gancho, gancho_tela: r.gancho_tela, cenas: r.cenas, chamada_final: r.chamada_final, legenda: r.legenda }] });
    },
  };
  return { llm, chamadas };
}
const semIa = async (rs: RoteiroVideo[]): Promise<ResultadoChecagem[]> => rs.map((r) => ({ post_id: r.id, status: "pulado", problemas: [], ms: 0 }));

describe("portão dos roteiros com reescrita", () => {
  it("roteiro reprovado volta uma vez com os motivos; limpo, sai sem o item", async () => {
    const { llm, chamadas } = llmQue(LIMPO);
    const r = await aplicarPortaoRoteiros([base(ENCHIDO)], llm, {}, { checar: semIa });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatch(/enchimento/);
    expect(r.roteiros[0].gancho).toBe(LIMPO);
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect(r.primeiraPassada.get("v1")).toEqual(expect.arrayContaining(["gancho-enchimento"]));
  });

  // Pauta de verificação da R13: enchimento é régua interna (segue sem aviso); o bloqueio da IA (fato, promessa,
  // privacidade) que sobra é do founder e vira o item do portão.
  it("reprovado de novo: régua interna segue sem aviso; bloqueio da IA vira item do portão", async () => {
    const { llm } = llmQue(ENCHIDO);
    const r = await aplicarPortaoRoteiros([base(ENCHIDO)], llm, {}, { checar: semIa });
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    const checar = async (rs: RoteiroVideo[]): Promise<ResultadoChecagem[]> => rs.map((x) => ({
      post_id: x.id, status: "ok", ms: 1,
      problemas: [{ tipo: "fato", gravidade: "bloqueio", onde: "cena 2", trecho: "cheiro de mofo", motivo: "mofo não vem do filtro sujo", corrigir: "corrija a causa" }],
    }));
    const f = await aplicarPortaoRoteiros([base(ENCHIDO)], llmQue(ENCHIDO).llm, {}, { checar });
    const item = (f.roteiros[0].precisa_revisao ?? []).find((x) => x.startsWith(PREFIXO_PORTAO));
    expect(item).toMatch(/mofo não vem do filtro sujo/);
    expect(item).not.toMatch(/enchimento/);
  });

  it("resposta fora do formato não entra; sem modelo, só marca", async () => {
    const quebrado: LLM = { nome: "f", gerar: async () => JSON.stringify({ roteiros: [{ id: "v1", gancho: "x", cenas: [] }] }) };
    const r = await aplicarPortaoRoteiros([base(ENCHIDO)], quebrado, {}, { checar: semIa });
    expect(r.roteiros[0].gancho).toBe(ENCHIDO);
    const s = await aplicarPortaoRoteiros([base(ENCHIDO), { ...base(LIMPO), id: "v2" }], null, {}, { checar: semIa });
    // Sem modelo, o enchimento (régua interna) não vira aviso.
    expect((s.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect(s.roteiros[1].precisa_revisao ?? []).toEqual([]);
  });

  it("bloqueio da IA entra na reescrita e é conferido de novo; sugestão vira item que não bloqueia", async () => {
    const checadas: string[][] = [];
    const checar = async (rs: RoteiroVideo[]): Promise<ResultadoChecagem[]> => {
      checadas.push(rs.map((r) => r.gancho));
      return rs.map((r) => ({
        post_id: r.id, status: "ok", ms: 1,
        problemas: r.gancho.includes("socorro")
          ? [{ tipo: "fato", gravidade: "sugestao", onde: "gancho", trecho: "socorro", motivo: "confira se o filtro é o único motivo", corrigir: "" }]
          : [{ tipo: "gancho", gravidade: "bloqueio", onde: "gancho", trecho: r.gancho, motivo: "o gancho entrega a resposta antes da curiosidade", corrigir: "abra pela pergunta, sem dar a resposta" }],
      }));
    };
    const { llm, chamadas } = llmQue(LIMPO);
    const r = await aplicarPortaoRoteiros([base("Seu ar pinga água? É o filtro.")], llm, {}, { checar });
    expect(chamadas[0]).toMatch(/sem dar a resposta/);
    expect(checadas).toHaveLength(2);
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
    expect(r.roteiros[0].precisa_revisao).toContain("confira se o filtro é o único motivo");
  });
});

describe("reescrita troca o assunto", () => {
  it("assunto esgotado: o roteiro reescrito com assunto novo sai limpo", async () => {
    const llm: LLM = {
      nome: "f",
      gerar: async () => {
        const r = base(LIMPO);
        return JSON.stringify({ roteiros: [{ id: "v1", titulo: r.titulo, gancho: LIMPO, gancho_tela: r.gancho_tela, cenas: r.cenas, chamada_final: r.chamada_final, legenda: r.legenda, assunto: "filtro do ar" }] });
      },
    };
    const r = await aplicarPortaoRoteiros([{ ...base(LIMPO), assunto: "acidez do solo" }], llm, { assuntosEsgotados: ["solo ácido"] }, { checar: semIa });
    expect(r.roteiros[0].assunto).toBe("filtro do ar");
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });
});

describe("segunda volta dos roteiros", () => {
  it("o que a reescrita não resolve e dá em código sai consertado; o resto vai a uma 2ª tentativa", async () => {
    const pedidos: string[] = [];
    const llm: LLM = {
      nome: "f",
      gerar: async (_s, prompt) => {
        pedidos.push(prompt);
        const r = base(LIMPO);
        // 1ª: devolve com plateia genérica e sem a tela do gancho; 2ª: com caso concreto.
        const fala = pedidos.length === 1 ? "Todo tutor me pergunta isso." : "Abri esse filtro ontem, olha a poeira.";
        return JSON.stringify({ roteiros: [{ id: "v1", titulo: r.titulo, gancho: LIMPO, gancho_tela: "", cenas: [{ ...r.cenas[0], fala }, ...r.cenas.slice(1)], chamada_final: r.chamada_final, legenda: r.legenda }] });
      },
    };
    const r = await aplicarPortaoRoteiros([base(ENCHIDO)], llm, {}, { checar: semIa });
    expect(pedidos).toHaveLength(2);
    expect(pedidos[1]).toMatch(/plateia genérica/);
    expect(pedidos[1]).not.toMatch(/enchimento/);
    expect(r.roteiros[0].gancho_tela).toBe("Seu ar pinga água?");
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });

  it("3ª volta (tempo): o mesmo motivo que a 1ª reescrita não resolveu não volta ao modelo", async () => {
    const { llm, chamadas } = llmQue(ENCHIDO);
    const r = await aplicarPortaoRoteiros([base(ENCHIDO)], llm, {}, { checar: semIa });
    expect(chamadas).toHaveLength(1);
    expect((r.roteiros[0].precisa_revisao ?? []).some((x) => x.startsWith(PREFIXO_PORTAO))).toBe(false);
  });
});
