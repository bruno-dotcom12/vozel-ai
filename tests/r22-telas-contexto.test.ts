// R22 telas: o @ no topo dos posts (brand.mostrar_arroba, padrão sem @) e o tipo da conta no Instagram e no TikTok
// viajam no contexto confirmado e chegam à marca que o motor lê.
import { describe, expect, it } from "vitest";
import { contextoConfirmadoSchema, TIPOS_CONTA } from "@/lib/contexto/contrato";
import { aplicarContextoMarca } from "@/lib/contexto/revisao";
import { brandSemSite } from "@/lib/brand/sem-site";

const entendimento = { negocio: "Ensino de inglês", segmento: "Idiomas", publico: "Adultos", nicho: "edtech", evidencias: [], duvidas: [], fonte: "manual" };
const marca = () => brandSemSite({ nome: "Teste", descricao: "Ensino de inglês" });
const contexto = (extra: object = {}) =>
  contextoConfirmadoSchema.parse({ versao: 1, empresa: marca().dominio, revisao: 1, entendimento, materiais: [], ...extra });

describe("mostrar_arroba", () => {
  it("sem a escolha, a marca segue sem o campo (o padrão é sem @)", () => {
    const out = aplicarContextoMarca(marca(), contexto());
    expect(out.mostrar_arroba).toBeUndefined();
    expect(out.mostrar_arroba ?? false).toBe(false);
  });

  it("com a escolha, vai para brand.mostrar_arroba sem mexer na marca original", () => {
    const b = marca();
    expect(aplicarContextoMarca(b, contexto({ mostrar_arroba: true })).mostrar_arroba).toBe(true);
    expect(aplicarContextoMarca(b, contexto({ mostrar_arroba: false })).mostrar_arroba).toBe(false);
    expect(b.mostrar_arroba).toBeUndefined();
  });

  it("só aceita verdadeiro ou falso", () => {
    expect(contextoConfirmadoSchema.safeParse({ versao: 1, empresa: "x.com", revisao: 1, entendimento, materiais: [], mostrar_arroba: "sim" }).success).toBe(false);
  });
});

describe("tipo da conta", () => {
  it("são três tipos, em palavras simples", () => {
    expect(TIPOS_CONTA).toEqual(["pessoal", "criador", "empresa"]);
  });

  it("guarda o tipo por rede e entrega na marca", () => {
    const out = aplicarContextoMarca(marca(), contexto({ tipo_conta: { instagram: "empresa", tiktok: "criador" } }));
    expect(out.tipo_conta).toEqual({ instagram: "empresa", tiktok: "criador" });
  });

  it("uma rede só vale; a outra fica sem resposta", () => {
    const out = aplicarContextoMarca(marca(), contexto({ tipo_conta: { tiktok: "pessoal" } }));
    expect(out.tipo_conta).toEqual({ tiktok: "pessoal" });
  });

  it("recusa tipo fora da lista", () => {
    expect(contextoConfirmadoSchema.safeParse({ versao: 1, empresa: "x.com", revisao: 1, entendimento, materiais: [], tipo_conta: { instagram: "agencia" } }).success).toBe(false);
  });

  it("a paleta continua funcionando junto", () => {
    const out = aplicarContextoMarca(marca(), contexto({ paleta: { primaria: "#0055AA", secundaria: "#113355", destaque: "#BB7700" }, mostrar_arroba: true }));
    expect(out.paleta.primaria).toBe("#0055AA");
    expect(out.mostrar_arroba).toBe(true);
  });
});
