import { describe, expect, it } from "vitest";
import { brandSemSite } from "@/lib/brand/sem-site";
import { IDS_NICHO, type BrandProfile } from "@/lib/types";
import { NICHO_SEM_PISTA, palpiteNicho } from "@/lib/engine/nicho";
import { IDS_NICHO_A_CHEGAR, NICHOS_A_CHEGAR } from "@/lib/engine/nichos-a-chegar";
import { draftBodySchema } from "@/lib/workspace/drafts";

const marca = (texto: string) =>
  ({ title: texto, description: texto, og: { title: null, description: null, image: null }, headings: { h1: [], h2: [] }, paragrafos: [] }) as unknown as BrandProfile;

describe("nichos a chegar (Rodada 8)", () => {
  it("nenhum nicho a chegar repete um nicho atual e todo mais próximo existe", () => {
    for (const id of IDS_NICHO_A_CHEGAR) {
      expect((IDS_NICHO as readonly string[]).includes(id), id).toBe(false);
      expect(IDS_NICHO).toContain(NICHOS_A_CHEGAR[id].proximo);
    }
  });

  it("sem nenhuma pista, o palpite não cai mais em SaaS", () => {
    const p = palpiteNicho(marca("Bem-vindo! Somos a família Souza, desde 1998 com você."));
    expect(p.nicho).toBe(NICHO_SEM_PISTA);
    expect(p.nicho).not.toBe("saas-b2b");
    expect(p.nicho_a_chegar).toBeUndefined();
  });

  it("Rodada 9: a lista a chegar ficou vazia, e os 10 que estavam nela são nicho próprio", () => {
    expect(IDS_NICHO_A_CHEGAR).toEqual([]);
    const casos: [string, string][] = [
      ["Integradora de energia solar: placas solares e sistema fotovoltaico para reduzir a conta de luz", "energia-solar"],
      ["Autoescola com aulas para tirar a CNH: habilitação, aula de direção e exame do Detran", "autoescola"],
      ["Construtora e engenharia civil: construção civil residencial, empreiteira de obras", "construcao"],
      ["Transportadora com transporte de cargas, armazenagem e logística para o e-commerce", "logistica"],
      ["Farmácia de manipulação com farmacêutico no balcão e medicamentos genéricos", "farmacia"],
      ["Planejamento financeiro e educação financeira para sair das dívidas e montar a reserva", "financas-pessoais"],
      ["Consultoria de recolocação: currículo, entrevista de emprego e transição de carreira", "rh-carreira"],
      ["Cerimonial e assessoria de casamento, buffet e decoração de festa", "eventos"],
      ["Escola de música com aula de violão, aula de canto e piano", "musica"],
      ["Indústria metalúrgica: usinagem, linha de produção e manutenção industrial", "industria"],
    ];
    for (const [texto, nicho] of casos) {
      const p = palpiteNicho(marca(texto));
      expect(p.nicho, texto).toBe(nicho);
      expect(p.nicho_a_chegar, texto).toBeUndefined();
    }
  });

  it("os 14 que entraram na Rodada 8 são reconhecidos como nicho próprio, não mais como a chegar", () => {
    const casos: [string, string][] = [
      ["Corretora de seguros: seguro de vida, seguro auto e seguro empresarial com a melhor apólice", "seguros"],
      ["Pousada pé na areia: hospedagem com café da manhã, suítes e chalé para casais", "hotelaria"],
      ["Fisioterapia ortopédica e RPG: reabilitação de lesão e dor nas costas", "fisioterapia"],
      ["Imobiliária com apartamentos para venda e aluguel, corretor de imóveis com CRECI", "imobiliario"],
      ["Oficina mecânica e centro automotivo: troca de óleo, funilaria e estética automotiva", "automotivo"],
      ["Clínica médica com dermatologista, pediatra e ginecologista no consultório", "medicina"],
      ["Franquia de alimentação: seja um franqueado, taxa de franquia e royalties", "franquias"],
    ];
    for (const [texto, nicho] of casos) {
      const p = palpiteNicho(marca(texto));
      expect(p.nicho, texto).toBe(nicho);
      expect(p.nicho_a_chegar, texto).toBeUndefined();
    }
  });

  it("regressão de 01/10: uma palavra só de um nicho novo, mesmo repetida no nome, não decide o nicho", () => {
    // "Ateliê, arranjos florais sob encomenda" virava artesanato (o nome sai no título e no og: 2 pontos).
    expect(palpiteNicho(brandSemSite({ nome: "Ateliê", descricao: "Arranjos florais sob encomenda" })).pontuacao.artesanato).toBe(0);
    const NOVOS = [
      "medicina", "fisioterapia", "seguros", "imobiliario", "fotografia", "turismo", "hotelaria", "escolas", "automotivo", "artesanato",
      "maternidade-infantil", "agro", "ti-servicos", "franquias",
      "farmacia", "financas-pessoais", "rh-carreira", "eventos", "autoescola", "musica", "construcao", "energia-solar", "industria", "logistica",
    ] as const;
    for (const n of NOVOS) {
      // Palavra solta da lista, repetida no nome e na descrição: nunca pontua o nicho novo. (Frase específica que casa
      // duas entradas, como "oficina mecânica", decide: é sinal forte, não genérico.)
      for (const palavra of ["artesanato", "pousada", "agro", "fotografia", "hotel", "turismo", "imóvel", "seguradora", "escola", "mecânico", "franquia", "backup", "gestante", "fisioterapia", "médico", "carreira", "eventos", "obra", "música", "farmácia", "logística", "indústria", "cnh", "dívidas"]) {
        const p = palpiteNicho(brandSemSite({ nome: palavra, descricao: `${palavra} ${palavra}` }));
        expect(p.pontuacao[n], `${n} com "${palavra}"`).toBe(0);
      }
    }
  });

  it("nicho atual bem marcado não é roubado por um nicho a chegar", () => {
    expect(palpiteNicho(marca("Clínica odontológica: dentista, implante, clareamento e ortodontia no consultório")).nicho).toBe("odontologia");
    expect(palpiteNicho(marca("Plataforma SaaS de CRM e automação de vendas para equipes B2B")).nicho).toBe("saas-b2b");
    expect(palpiteNicho(marca("Loja online de skincare: frete, carrinho, cupom de desconto e kit para a pele")).nicho).toBe("ecommerce-dtc");
  });

  it("o nicho escolhido pelo founder sem site vale para qualquer um dos 21 no rascunho", () => {
    expect(draftBodySchema.shape.brand.unwrap().shape.nicho_informado.safeParse("pets").success).toBe(true);
  });
});
