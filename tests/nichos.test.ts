import { describe, expect, it } from "vitest";
import { IDS_NICHO, NICHOS, type BrandProfile } from "@/lib/types";
import { palpiteNicho } from "@/lib/engine/nicho";
import { nichoDoMotor, nichoParaMotor } from "@/lib/motor/mapa";
import { nichoSchema } from "@/lib/virais/schema";

const marca = (texto: string) =>
  ({ title: texto, description: texto, og: { title: null, description: null, image: null }, headings: { h1: [], h2: [] }, paragrafos: [] }) as unknown as BrandProfile;

describe("nichos", () => {
  it("os 45 nichos (8 de antes, 13 da Rodada 7, 14 da Rodada 8 e 10 da Rodada 9) estão no tipo, na lista e no esquema", () => {
    expect(IDS_NICHO).toHaveLength(45);
    expect(NICHOS.filter((n) => n.grupo).map((n) => n.id)).toEqual([
      "advocacia", "contabilidade", "arquitetura", "consultoria", "odontologia", "estetica", "nutricao", "psicologia", "fitness",
      "moda", "beleza", "alimentacao", "pets",
      "medicina", "fisioterapia", "seguros", "imobiliario", "fotografia", "turismo", "hotelaria", "escolas",
      "automotivo", "artesanato", "maternidade-infantil", "agro", "ti-servicos", "franquias",
      "farmacia", "financas-pessoais", "rh-carreira", "eventos", "autoescola", "musica", "construcao", "energia-solar", "industria", "logistica",
    ]);
    expect(NICHOS.map((n) => n.id)).toEqual([...IDS_NICHO]);
    for (const id of IDS_NICHO) expect(nichoSchema.safeParse(id).success).toBe(true);
  });

  it("o palpite reconhece os nichos novos", () => {
    expect(palpiteNicho(marca("Agência de marketing digital: tráfego pago, social media e branding para marcas")).nicho).toBe("marketing-agencias");
    // Clínica de estética de bairro: o nicho específico ganha de "serviços locais" (Rodada 7).
    expect(palpiteNicho(marca("Clínica de estética no seu bairro. Agende sua avaliação, horário de funcionamento estendido")).nicho).toBe("estetica");
    expect(palpiteNicho(marca("Chaveiro e encanador no seu bairro. Agende pelo WhatsApp, horário de funcionamento estendido")).nicho).toBe("servicos-locais");
    expect(palpiteNicho(marca("SDK open source para desenvolvedores criarem agentes com LLM")).nicho).toBe("ia-dev");
  });

  it("o palpite reconhece os nichos da Rodada 7 e o específico ganha do amplo", () => {
    const casos: [string, string][] = [
      ["Escritório de advocacia trabalhista e previdenciário: aposentadoria pelo INSS e direito de família", "advocacia"],
      ["Contabilidade para MEI e Simples Nacional: abertura de empresa, imposto de renda e folha de pagamento", "contabilidade"],
      ["Arquitetura e design de interiores: projeto de reforma, marcenaria e decoração de ambientes", "arquitetura"],
      ["Consultoria empresarial para pequenas empresas: diagnóstico empresarial e planejamento estratégico", "consultoria"],
      ["Clínica odontológica: dentista, implante, clareamento e ortodontia para o seu sorriso", "odontologia"],
      ["Nutricionista: plano alimentar, reeducação alimentar e emagrecimento com acompanhamento", "nutricao"],
      ["Psicóloga: psicoterapia online para ansiedade e saúde mental", "psicologia"],
      ["Academia com musculação, treino funcional, pilates e personal trainer", "fitness"],
      ["Moda feminina: vestidos, calças e acessórios da nova coleção", "moda"],
      ["Salão de beleza: cabelo, maquiagem, manicure e unhas", "beleza"],
      ["Confeitaria e cafeteria: bolo, doces e delivery pelo iFood", "alimentacao"],
      ["Pet shop com banho e tosa, ração e veterinário para cães e gatos", "pets"],
    ];
    for (const [texto, nicho] of casos) expect(palpiteNicho(marca(texto)).nicho, texto).toBe(nicho);
    // Loja online de skincare, cheia de palavras de loja, continua e-commerce.
    expect(palpiteNicho(marca("Loja online de skincare: frete, carrinho, cupom de desconto e kit para a pele")).nicho).toBe("ecommerce-dtc");
    // Plataforma de telemedicina continua healthtech.
    expect(palpiteNicho(marca("Plataforma de telemedicina: consulta com médico, prontuário e exames do paciente")).nicho).toBe("healthtech");
  });

  it("os nichos da Rodada 7 vão e voltam pelo motor, com apelidos", () => {
    for (const n of IDS_NICHO.filter((x) => !x.includes("-"))) expect(nichoDoMotor(nichoParaMotor(n))).toBe(n);
    expect(nichoDoMotor("Dentista")).toBe("odontologia");
    expect(nichoDoMotor("Pet shop")).toBe("pets");
    expect(nichoDoMotor("Restaurante")).toBe("alimentacao");
  });

  it("os ids do motor vão e voltam", () => {
    for (const id of IDS_NICHO) expect(nichoDoMotor(nichoParaMotor(id))).toBe(id);
  });
});
