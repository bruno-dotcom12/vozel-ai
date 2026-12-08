// Rodada 10 (A3): quem lê cada post, decidido no código antes de escrever, e a rede que sai desse leitor (fim do
// rodízio de redes). Calibrado nas notas do Bruno: público final (pais, noivos, pet, saúde, bairro, primeiro imóvel,
// dono de pequeno negócio) está no Instagram; o LinkedIn fica para público de empresa, vaga e investidor.
import type { Rede } from "@/lib/types";

export type Leitor = "cliente_final" | "decisor_empresa" | "candidato" | "investidor";

/** Como o pedido de cada post descreve o leitor e a ação que a chamada final pede a ele. */
export const DESCRICAO_LEITOR: Record<Leitor, { quem: string; chamada: string }> = {
  cliente_final: {
    quem: "a pessoa que compra e vive o problema (cliente final), não outro dono de negócio",
    chamada: "salvar, mandar para alguém, comentar ou chamar a marca para comprar ou agendar; nada de lição de gestão para outro empreendedor",
  },
  decisor_empresa: {
    quem: "quem decide a compra na empresa cliente (gestor, diretoria, dono de empresa)",
    chamada: "salvar, comentar, mandar para o time ou pedir uma conversa",
  },
  candidato: { quem: "quem pode se candidatar à vaga", chamada: "se candidatar ou indicar alguém" },
  investidor: { quem: "investidor", chamada: "pedir uma conversa" },
};

/** Nichos em que o cliente é uma empresa (sem pista no público). */
const NICHOS_EMPRESA = new Set(["saas_b2b", "ia_dev", "ti_servicos", "industria", "logistica", "consultoria", "marketing_agencias", "rh_carreira", "franquias"]);
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/**
 * Público que é gente comprando para si ou para a família, ou dono de negócio (Instagram). "Donos de clínicas,
 * restaurantes, lojas" é público final mesmo em nicho de empresa (banca da R10: a agência saiu no LinkedIn).
 */
const PUBLICO_FINAL = /\b(maes?|pais|tutor(es|as)?|noiv[oa]s?|pacientes?|alun[oa]s?|familias?|moradores?|bairro|consumidor(es|as)?|mulheres|homens|criancas|idosos|motoristas?|gestantes|casais?|don[oa]s? de|empreendedor(es|as)?|lojistas?|comerciantes?|pequen\w* (negocio|empresa)\w*|autonom\w*|mei)\b/;
/** Público que é uma empresa ou quem decide por ela (LinkedIn): gerente, financeiro, RH, B2B, dono de empresa com
 * funcionários. Vem antes do público final (3ª volta da R10: "Donos de empresa e gerentes financeiros... 20 a 300
 * funcionários" saiu no Instagram). */
const PUBLICO_EMPRESA = /\b(rh|recursos humanos|gestor(es|as)?|diretor(es|as)?|diretoria|ceo|cfo|cto|c-level|liderancas?|time comercial|equipe comercial|empresas? de (medio|grande) porte|industrias?|b2b|corporativ\w*|startups?|times? de vendas|gerentes?|(analistas?|equipes?|times?|setor|area|departamento|diretor\w*) financeir\w*|don[oa]s? de empresas?(?! pequen)|\d+ (a \d+ )?(funcionarios|colaboradores)|mais de \d+ (funcionarios|colaboradores))\b/;

/** O cliente desta marca é uma empresa (quem decide por ela)? O público escrito pelo founder manda; sem pista, o nicho. */
export function publicoEhEmpresa(nicho: string | null | undefined, publico: string | null | undefined): boolean {
  const p = semAcento(publico ?? "");
  if (PUBLICO_EMPRESA.test(p)) return true;
  if (PUBLICO_FINAL.test(p)) return false;
  return NICHOS_EMPRESA.has((nicho ?? "").replace(/-/g, "_"));
}

const PUBLICO_DONO = /\b(don[oa]s? de|empreendedor(es|as)?|lojistas?|comerciantes?|pequen\w* (negocio|empresa)\w*|autonom\w*|mei|profissionais liberais)\b/;

/**
 * O cliente final desta marca é dono de negócio pequeno (padaria, clínica, loja)? Aí margem, faturamento e equipe são
 * o problema de quem lê, e o gancho pode falar deles (3ª volta da R10).
 */
export function publicoEhDono(publico: string | null | undefined): boolean {
  return PUBLICO_DONO.test(semAcento(publico ?? ""));
}

/** O leitor de um post pelo objetivo da pauta e pelo cliente da marca. */
export function leitorDoPost(p: { objetivo?: string | null; vaga?: boolean }, publicoEmpresa: boolean): Leitor {
  if (p.vaga || p.objetivo === "contratar") return "candidato";
  if (p.objetivo === "atrair_investidor") return "investidor";
  return publicoEmpresa ? "decisor_empresa" : "cliente_final";
}

const ORDEM_REDES: Record<Leitor, Rede[]> = {
  cliente_final: ["instagram", "facebook", "x", "linkedin"],
  decisor_empresa: ["linkedin", "instagram", "x", "facebook"],
  candidato: ["linkedin", "instagram", "x", "facebook"],
  investidor: ["linkedin", "x", "instagram", "facebook"],
};

/** A rede do vídeo pelo leitor: cliente final no Instagram; empresa, vaga e investidor no LinkedIn (se estiver no plano). */
export function redeDeVideoDoLeitor<R extends string>(leitor: Leitor, redesVideo: readonly R[]): R {
  const ordem = leitor === "cliente_final" ? ["instagram", "tiktok", "youtube", "linkedin"] : ["linkedin", "instagram", "youtube", "tiktok"];
  return (ordem.find((r) => redesVideo.includes(r as R)) as R | undefined) ?? redesVideo[0];
}

/** A rede do post: a primeira do leitor entre as redes do plano (só LinkedIn no plano, fica nele). */
export function redeDoLeitor(leitor: Leitor, redes: readonly string[]): Rede {
  const ok = redes.length ? redes : ["instagram"];
  return ORDEM_REDES[leitor].find((r) => ok.includes(r)) ?? (ok[0] as Rede);
}
