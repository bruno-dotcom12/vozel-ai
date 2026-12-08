// Rodada 9, ajustes do Bruno antes do deploy: registro profissional pedido uma vez (o [PREENCHER] de registro vira o
// número salvo) e a última troca de frequência registrada (uma mudança por vez no ajuste de 4 semanas).
import { describe, expect, it } from "vitest";
import { comRegistro, ehItemDeRegistro, itemDeRegistro, pedeRegistro, preencherRegistro, registroDoNicho } from "@/lib/conhecimento/registro";
import { comRegistroDaConta } from "@/lib/pautas";
import { pecaPronta, textosVisiveis, type PecaRevisavel } from "@/lib/motor/revisao";
import { trocarNoPost } from "@/lib/motor/campos-visiveis";
import { comTrocaDeFrequencia } from "@/lib/workspace/contexto";
import { preferenciasSchema } from "@/lib/motor/contrato";
import type { Analise } from "@/lib/types";

describe("registro profissional pedido uma vez", () => {
  it("cada nicho regulado sabe o que pedir; nicho sem exigência, nada", () => {
    expect(registroDoNicho("odontologia")).toMatchObject({ sigla: "CRO", rotulo: "Número do CRO" });
    expect(registroDoNicho("advocacia")?.sigla).toBe("OAB");
    expect(registroDoNicho("estetica")?.sigla).toBeNull();
    expect(registroDoNicho("moda")).toBeNull();
  });

  it("troca só o [PREENCHER] de registro, sem repetir a sigla", () => {
    expect(preencherRegistro("Dra. Ana, [PREENCHER: número do CRO].", "CRO-SC 12345")).toBe("Dra. Ana, CRO-SC 12345.");
    expect(preencherRegistro("CRO: [PREENCHER: CRO-UF e número]", "CRO-SC 12345")).toBe("CRO-SC 12345");
    expect(preencherRegistro("Inscrição [PREENCHER: número de inscrição na OAB]", "OAB/SC 12.345")).toBe("Inscrição OAB/SC 12.345");
    expect(preencherRegistro("Candidate-se: [PREENCHER: e-mail]", "CRO-SC 12345")).toBe("Candidate-se: [PREENCHER: e-mail]");
    expect(preencherRegistro("[PREENCHER: número do CRO]", "")).toBe("[PREENCHER: número do CRO]");
    expect(pedeRegistro("x [PREENCHER: registro no conselho] y")).toBe(true);
    expect(pedeRegistro("x [PREENCHER: diga do seu jeito] y")).toBe(false);
  });

  const post = (legenda: string): PecaRevisavel & { id: string; slides: { titulo: string; texto: string }[]; legendas: Record<string, string> } =>
    ({ id: "p1", gancho: "Gancho.", slides: [{ titulo: "T", texto: "Texto." }], legendas: { instagram: legenda }, precisa_revisao: [] });

  it("com registro salvo, a peça sai preenchida e pronta; sem, ganha o item que pede uma vez e fica presa", () => {
    const p = post("Atendimento com a Dra. Ana, [PREENCHER: número do CRO].");
    const com = comRegistro(p, "CRO-SC 12345", "odontologia", trocarNoPost as never, (x) => textosVisiveis(x));
    expect(com.legendas.instagram).toBe("Atendimento com a Dra. Ana, CRO-SC 12345.");
    expect(pecaPronta(com)).toBe(true);
    const sem = comRegistro(p, null, "odontologia", trocarNoPost as never, (x) => textosVisiveis(x));
    expect(sem.precisa_revisao).toEqual([itemDeRegistro("odontologia")]);
    expect(itemDeRegistro("odontologia")).toBe("Falta o seu registro profissional (CRO). Preencha uma vez em Sobre você e ele entra sozinho nesta e nas próximas peças.");
    expect(pecaPronta(sem)).toBe(false);
    expect(ehItemDeRegistro(itemDeRegistro("advocacia"))).toBe(true);
    expect(ehItemDeRegistro("Confira o gancho.")).toBe(false);
    // Peça que não pede registro não muda.
    expect(comRegistro(post("Sem marcador."), null, "odontologia", trocarNoPost as never, (x) => textosVisiveis(x))).toEqual(post("Sem marcador."));
  });

  it("leitura da pauta antiga: o registro salvo entra e a revisão é recalculada", async () => {
    const analise = { id: "A", nicho: "odontologia", posts: [post("Dra. Ana, [PREENCHER: número do CRO].")], roteiros: [] } as unknown as Analise;
    const r = await comRegistroDaConta({ userId: "u", workspaceId: "w" } as never, analise, "CRO-SC 12345");
    expect((r.posts[0] as unknown as { legendas: Record<string, string> }).legendas.instagram).toBe("Dra. Ana, CRO-SC 12345.");
    expect(pecaPronta(r.posts[0] as PecaRevisavel)).toBe(true);
    const semRegistro = await comRegistroDaConta({ userId: "u", workspaceId: "w" } as never, analise, null);
    expect((semRegistro.posts[0] as PecaRevisavel).revisao?.[0]).toEqual({ texto: itemDeRegistro("odontologia"), nivel: "bloqueia" });
  });

  it("o campo existe nas preferências, com limite de tamanho", () => {
    expect(preferenciasSchema.parse({ registro_profissional: " CRO-SC 12345 " }).registro_profissional).toBe("CRO-SC 12345");
    expect(preferenciasSchema.safeParse({ registro_profissional: "x".repeat(61) }).success).toBe(false);
  });
});

describe("última troca de frequência (uma mudança por vez)", () => {
  const p = (o: object) => preferenciasSchema.parse(o);
  const agora = new Date("2026-10-30T12:00:00Z");

  it("grava quando a frequência muda e mantém o registro antigo quando a tela não manda", () => {
    expect(comTrocaDeFrequencia(p({ frequencia_escolhida: "constante" }), p({ frequencia_escolhida: "intenso" }), agora).troca_frequencia)
      .toEqual({ de: "constante", para: "intenso", em: agora.toISOString() });
    const antiga = { de: "leve" as const, para: "constante" as const, em: "2026-09-01T00:00:00.000Z" };
    expect(comTrocaDeFrequencia(p({ frequencia_escolhida: "constante", troca_frequencia: antiga }), p({ frequencia_escolhida: "constante" }), agora).troca_frequencia).toEqual(antiga);
    expect(comTrocaDeFrequencia(undefined, p({ frequencia_escolhida: "leve" }), agora).troca_frequencia).toBeUndefined();
  });
});
