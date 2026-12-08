// Rodada 19 (pesquisa a cada lote): os fatos da pesquisa nos lugares onde o motor lê. Só funções puras, sem rede nem IA,
// para o contexto (ctx.noticias, que a Forja lê na fonte "notícia" da alternância) e as fontes do portão de números e do
// juiz de fidelidade importarem sem puxar a pesquisa inteira.
import type { AcervoDaConta } from "@/lib/acervo/no-motor";
import type { FatoPesquisado, PesquisaDaConta } from "./contrato";

const corte = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** O endereço do site de um link, sem www e sem número (o número do host não vira "número de fonte"). */
export function veiculoDoLink(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").replace(/\d+/g, "");
  } catch {
    return "";
  }
}

/**
 * Os fatos da pesquisa no formato de ctx.noticias ({titulo, resumo, url, data}), que a Forja lê: só o que veio da busca
 * (o post da própria conta já é a fonte "post_que_rendeu" dela, não notícia).
 */
export function fatosComoNoticias(p: Pick<PesquisaDaConta, "fatos"> | null | undefined): { titulo: string; resumo: string; url: string; data: string }[] {
  return (p?.fatos ?? []).filter((f) => f.tipo !== "post_da_conta").map((f) => ({ titulo: f.titulo, resumo: f.resumo, url: f.url, data: f.data }));
}

/**
 * Cada fato como texto de fonte (portão de números e juiz de fidelidade): título, resumo e o veículo. O endereço da página
 * e a data ficam de fora de propósito: os dígitos de um link ("/2026/09/") não podem virar número que o post pode citar.
 */
export function textosDosFatos(fatos: readonly Pick<FatoPesquisado, "titulo" | "resumo" | "url">[]): string[] {
  return fatos.map((f) => {
    const veiculo = veiculoDoLink(f.url);
    return `${f.titulo}. ${f.resumo}${veiculo ? ` (fonte: ${veiculo})` : ""}`;
  });
}

const vezes = (m: number | null | undefined) => String(Math.round((m ?? 0) * 10) / 10).replace(".", ",");

/** Até quantos posts de cada conta (empresa e founder) viram fato. */
export const MAX_POSTS_DA_CONTA = 3;

/**
 * Os posts da própria conta acima da média dela, do que o cron já coletou e a análise do acervo guardou (nunca a Graph API
 * da Meta aqui), cada um com o link do post. Vão às fontes da fidelidade para o post poder falar "o nosso post sobre X
 * rendeu Nx a média"; a ideia do post a partir dele é a fonte "post_que_rendeu" da Forja. Sem acervo, vazio.
 */
export function fatosDoInstagram(acervo: Pick<AcervoDaConta, "conta" | "founder"> | null | undefined): FatoPesquisado[] {
  const da = (c: AcervoDaConta["conta"], sobre: FatoPesquisado["sobre"]): FatoPesquisado[] =>
    (c?.acima_da_media ?? [])
      .filter((p) => typeof p.url === "string" && /^https:\/\/(www\.)?instagram\.com\//.test(p.url) && (p.gancho || p.assunto))
      .slice(0, MAX_POSTS_DA_CONTA)
      .map((p) => ({
        titulo: corte(`Post da conta @${c!.usuario}: ${(p.gancho || p.assunto).replace(/\s+/g, " ").trim()}`, 200),
        resumo: corte(`Post de ${p.formato} da própria conta, ${vezes(p.multiplo)}x a média dela. Assunto: ${p.assunto.replace(/\s+/g, " ").trim()}.`, 400),
        url: p.url!,
        data: "",
        tipo: "post_da_conta" as const,
        sobre,
      }));
  return [...da(acervo?.conta, "empresa"), ...da(acervo?.founder, "founder")];
}
