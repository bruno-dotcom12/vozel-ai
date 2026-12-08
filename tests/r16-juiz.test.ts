// Rodada 16 (pedido-juiz-prisma.md): a regra do juiz às cegas r16 x r15c (scripts/r16-juiz.ts). Cada vaga é lida duas
// vezes, cada leitura nas duas ordens (compararPosts); a vaga vai para quem venceu alguma leitura sem perder nenhuma.
import { describe, expect, it } from "vitest";
import { compararPosts, placarDoJuiz, veredictoDaVaga } from "@/lib/qualidade/avaliador";
import type { ChamarPar } from "@/lib/qualidade/avaliador/pares";

const v = (...xs: ("a" | "b" | "empate")[]) => xs.map((vencedor) => ({ vencedor }));

describe("R16 juiz: o veredito da vaga em duas leituras", () => {
  it("vence quem ganhou as duas, ou uma e empatou a outra", () => {
    expect(veredictoDaVaga(v("b", "b"))).toBe("b");
    expect(veredictoDaVaga(v("b", "empate"))).toBe("b");
    expect(veredictoDaVaga(v("empate", "a"))).toBe("a");
  });

  it("uma vitória de cada lado, ou só empates, é empate", () => {
    expect(veredictoDaVaga(v("a", "b"))).toBe("empate");
    expect(veredictoDaVaga(v("empate", "empate"))).toBe("empate");
    expect(veredictoDaVaga([])).toBe("empate");
  });

  it("a leitura só é vitória quando as duas ordens concordam (o juiz que sempre escolhe o primeiro empata)", async () => {
    const primeiro: ChamarPar = async () => ({ escolha: "1", certeza: "alta", motivo: "", dolares: 0 });
    const r = await compararPosts({ id: "velha", formato: "carrossel" }, { id: "nova", formato: "carrossel" }, { chamar: primeiro });
    expect(r.vencedor).toBe("empate");
    expect(veredictoDaVaga([r, r])).toBe("empate");
  });
});

describe("R16 juiz: o placar das vagas para a versão nova", () => {
  it("ganha com mais vagas, empata com o mesmo número e perde com menos", () => {
    expect(placarDoJuiz(["b", "b", "a", "empate", "empate", "empate"])).toEqual({ novo: 2, antigo: 1, empates: 3, resultado: "ganha" });
    expect(placarDoJuiz(["b", "a", "empate"]).resultado).toBe("empata");
    expect(placarDoJuiz(["a", "a", "b"]).resultado).toBe("perde");
  });
});
