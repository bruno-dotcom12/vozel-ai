// Integração R21 x R22 (auditoria): o juiz de fidelidade carrega as regras das duas frentes, cada uma só com a sua chave.
import { afterEach, describe, expect, it, vi } from "vitest";
import { REGRAS_AUDITORIA_R22 } from "@/lib/auditoria-r22/fidelidade";
import { REGRA_SIGLA_DO_JUIZ_R21, SISTEMA_FIDELIDADE, sistemaDoJuiz } from "@/lib/qualidade/fidelidade-juiz";

afterEach(() => vi.unstubAllEnvs());

describe("sistema do juiz de fidelidade com R21 e R22", () => {
  it("sem chaves, é o texto de sempre", () => {
    vi.stubEnv("DECISOES_BRUNO_R21", "0"); vi.stubEnv("R22_AUDITORIA", "0");
    expect(sistemaDoJuiz()).toBe(SISTEMA_FIDELIDADE);
  });
  it("só R21: ganha a regra da sigla, não a da auditoria", () => {
    vi.stubEnv("DECISOES_BRUNO_R20", "1"); vi.stubEnv("DECISOES_BRUNO_R21", "1"); vi.stubEnv("R22_AUDITORIA", "0");
    expect(sistemaDoJuiz()).toContain(REGRA_SIGLA_DO_JUIZ_R21);
    expect(sistemaDoJuiz()).not.toContain(REGRAS_AUDITORIA_R22);
  });
  it("só R22: ganha a auditoria, não a sigla", () => {
    vi.stubEnv("DECISOES_BRUNO_R21", "0"); vi.stubEnv("R22_AUDITORIA", "1");
    expect(sistemaDoJuiz()).toContain(REGRAS_AUDITORIA_R22);
    expect(sistemaDoJuiz()).not.toContain(REGRA_SIGLA_DO_JUIZ_R21);
  });
  it("as duas ligadas: carrega as duas intenções", () => {
    vi.stubEnv("DECISOES_BRUNO_R20", "1"); vi.stubEnv("DECISOES_BRUNO_R21", "1"); vi.stubEnv("R22_AUDITORIA", "1");
    const s = sistemaDoJuiz();
    expect(s.startsWith(SISTEMA_FIDELIDADE)).toBe(true);
    expect(s).toContain(REGRA_SIGLA_DO_JUIZ_R21); expect(s).toContain(REGRAS_AUDITORIA_R22);
  });
});
