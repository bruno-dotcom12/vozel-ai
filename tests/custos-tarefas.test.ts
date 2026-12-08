import { describe, expect, it } from "vitest";
import { extrairRegra } from "@/lib/aprendizado/regras";
import type { LLM } from "@/lib/llm";
import { tarefaDaLinha } from "@/lib/llm/livro";
import { comContaDoCusto, contextoDoCusto } from "@/lib/llm/medidor";
import { legendaNoTamanho } from "@/lib/publicacao/peca";
import { escolherQuadroDaCapa } from "@/lib/video/capa";
import { ganchoPelaIa, TAREFA_GANCHO, type GanchoDoNicho } from "@/lib/video/gancho-ia";

/** LLM falso que anota a tarefa do livro de custos no momento da chamada. */
function espiao(resposta: string) {
  const tarefas: (string | undefined)[] = [];
  const llm: LLM = {
    nome: "falso",
    gerar: async () => { tarefas.push(contextoDoCusto()?.tarefa); return resposta; },
    gerarComAnexos: async () => { tarefas.push(contextoDoCusto()?.tarefa); return resposta; },
  };
  return { llm, tarefas };
}

const GANCHOS: GanchoDoNicho[] = [
  { usuario: "nutri", multiplo: 6.2, visualizacoes: 300000, permalink: null, tipo_gancho: "erro-comum", fala: "O erro que toda clínica comete", texto: null, modelo: true },
];

describe("nome da tarefa no livro de custos (custos_ia)", () => {
  it("cada chamada leva o nome dela, por cima da rota de onde veio", async () => {
    await comContaDoCusto({ rota: "conta/videos" }, async () => {
      const g = espiao('{"opcoes":[]}');
      await ganchoPelaIa({ fala: "Eu abri a clínica em 2019 e perdi dinheiro todo mês.", nicho: "healthtech", primeiraIdeia: "x", ganchos: GANCHOS, llm: g.llm });
      expect(g.tarefas[0]).toBe(TAREFA_GANCHO);
      const c = espiao('{"escolhido":1,"motivo":"rosto"}');
      await escolherQuadroDaCapa(c.llm, [new Uint8Array([1])]);
      expect(c.tarefas).toEqual(["video_capa"]);
    });
    const p = espiao('{"legenda":"curta"}');
    await legendaNoTamanho(p.llm, "uma legenda longa", "linkedin");
    expect(p.tarefas[0]).toBe("peca_rede");
    const r = espiao('{"acao":"nenhuma"}');
    await extrairRegra({ analise_id: "a", post_id: "p", tipo: "post", perfil: "founder", decisao: "recusado", motivos: ["assunto-errado"], motivo_livre: null, post: {}, edicao: null } as never, [], r.llm);
    expect(r.tarefas).toEqual(["regras"]);
  });

  it("o que roda no cron dos avisos sem rótulo próprio soma em 'avisos'", () => {
    expect(tarefaDaLinha({ tipo: "gerar" }, { rota: "cron/avisos" })).toBe("avisos");
    // Rótulo explícito continua valendo por cima da rota.
    expect(tarefaDaLinha({ tipo: "gerar" }, { rota: "cron/avisos", tarefa: "perfis_alvo" })).toBe("perfis_alvo");
    // A transcrição das gravações leva o rótulo "transcricao" (gravacoes/index.ts), por cima de "memoria".
    expect(tarefaDaLinha({ tipo: "transcricao" }, { rota: "conta/gravacoes", tarefa: "transcricao" })).toBe("transcricao");
    expect(tarefaDaLinha({ tipo: "transcricao" }, { rota: "conta/gravacoes" })).toBe("memoria");
  });
});
