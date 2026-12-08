import { describe, expect, it } from "vitest";
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { LIMITE_TEXTO_LONGO, montarContexto, redesDoMotor } from "@/lib/motor/contexto";
import { montarPromptMotor, SISTEMA_MOTOR } from "@/lib/llm/prompt-motor";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const semRedes = { ...cora, handles: {} };

describe("perfis no motor", () => {
  it("sem perfis, o CONTEXTO não ganha a chave (fluxo sem conta e demo iguais)", () => {
    const c = montarContexto(cora, preferenciasSchema.parse({ founder: { nome: "Ana" } }));
    expect("perfis" in c).toBe(false);
    expect(c.founder.nome).toBe("Ana");
  });

  it("perfis entram compactos no CONTEXTO e o nome do perfil vale quando o founder não digitou", () => {
    const p = preferenciasSchema.parse({
      perfil_alvo: "ambos",
      perfis: {
        founder: { nome: "Ana Souza", instagram: "anasouza", linkedin_url: "https://linkedin.com/in/ana", pilares: [" bastidor — da loja ", "vendas"],
          tom: { formal_descontraido: 0.9 } },
        empresa: { nome: "Loja Boa", instagram: "@lojaboa", pilares: ["produto"], marca: { cores: ["#112233"], fontes: ["Inter"] } },
      },
    });
    const c = montarContexto(cora, p);
    expect(c.founder.nome).toBe("Ana Souza");
    expect(c.perfis).toEqual({
      founder: { nome: "Ana Souza", instagram: "@anasouza", linkedin_url: "https://linkedin.com/in/ana", x: "",
        tom: { formal_descontraido: 0.9, tecnico_simples: 0.5, serio_humor: 0.3, cauteloso_provocador: 0.4 }, pilares: ["bastidor, da loja", "vendas"] },
      empresa: { nome: "Loja Boa", instagram: "@lojaboa", linkedin_url: "", tom: null, pilares: ["produto"], marca: { cores: ["#112233"], fontes: ["Inter"] } },
    });
    expect(montarPromptMotor(c)).toContain('"perfis":{"founder"');
  });

  it("nome digitado no onboarding tem prioridade sobre o do perfil", () => {
    const c = montarContexto(cora, preferenciasSchema.parse({ founder: { nome: "Ana" }, perfis: { founder: { nome: "Ana Souza" } } }));
    expect(c.founder.nome).toBe("Ana");
    expect(c.perfis?.founder?.nome).toBe("Ana Souza");
  });

  it("redes dos perfis entram no plano", () => {
    const p = preferenciasSchema.parse({ perfis: { founder: { x: "@ana" }, empresa: { linkedin_url: "https://linkedin.com/company/boa" } } });
    expect(redesDoMotor(semRedes, p)).toEqual(["linkedin", "x"]);
    expect(redesDoMotor(semRedes, preferenciasSchema.parse({}))).toEqual(["linkedin", "instagram"]);
  });

  it("brand book e fala do founder chegam até 6000 caracteres", () => {
    expect(LIMITE_TEXTO_LONGO).toBe(6000);
    const c = montarContexto(cora, preferenciasSchema.parse({
      brand_book_texto: "palavra ".repeat(2500).trim(),
      founder: { transcricao_audio: "fala ".repeat(1200).trim() },
    }));
    expect(c.empresa.brand_book_extraido!.length).toBeLessThanOrEqual(6000);
    expect(c.empresa.brand_book_extraido!.length).toBeGreaterThan(5900);
    expect(c.founder.transcricao_audio!.length).toBe("fala ".repeat(1200).trim().length);
  });

  it("o prompt usa os perfis e exige material do founder nos posts dele", () => {
    expect(SISTEMA_MOTOR).toContain("perfis.founder.nome");
    expect(SISTEMA_MOTOR).toContain("perfis.founder.pilares");
    expect(SISTEMA_MOTOR).toMatch(/Todo post do trilho founder carrega pelo menos um fato, história ou opinião/);
    expect(SISTEMA_MOTOR).toMatch(/gere menos posts de founder[^.]*"precisa_revisao" a pergunta que falta/);
  });
});
