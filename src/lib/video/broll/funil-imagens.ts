// Rodada 22, banca 13 (auditoria: "5 imagens planejadas somem sem registro"): o destino de TODA imagem planejada, etapa por etapa, com o motivo. Nada some sem uma linha dizendo onde e por quê. Puro.

export type DestinoDaImagem =
  | "no_video"
  | "recorte_do_proprio_video"
  | "nao_virou_ancora"
  | "recusada_pelo_juiz"
  | "sem_resolucao"
  | "fora_do_plano"
  | "removida_na_alternancia";

export interface LinhaDoFunil { palavra_indice: number; literal: string; fonte_planejada: string; destino: DestinoDaImagem; motivo: string }

export interface EntradaDoFunil {
  /** Os momentos de imagem do roteiro (o delta incluído). */
  planejadas: readonly { palavra_indice: number; literal: string; fonte: string }[];
  /** Os índices que viraram âncora de imagem na tradução (os de recorte do vídeo viram zoom e ficam de fora). */
  ancoras: readonly { palavra_indice: number; literal: string }[];
  resolvidas: readonly { palavra_indice: number; literal: string; via: string }[];
  recusadas: readonly { literal: string; motivo: string }[];
  /** Os índices que o plano de B-roll aceitou e os que sobraram depois da alternância com os elementos. */
  noPlano: readonly number[];
  final: readonly number[];
  descartadasNaAlternancia: readonly { palavra_indice: number; motivo: string }[];
}

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function funilDasImagens(e: EntradaDoFunil): LinhaDoFunil[] {
  return e.planejadas.map((p) => {
    const base = { palavra_indice: p.palavra_indice, literal: p.literal, fonte_planejada: p.fonte };
    if (p.fonte === "recorte_do_proprio_video") return { ...base, destino: "recorte_do_proprio_video" as const, motivo: "vira zoom no próprio vídeo (a pessoa mostra o objeto); não é imagem de banco, IA ou web" };
    const ancora = e.ancoras.find((a) => a.palavra_indice === p.palavra_indice);
    if (!ancora) return { ...base, destino: "nao_virou_ancora" as const, motivo: "a tradução do roteiro não gerou âncora de imagem para este momento" };
    const recusa = e.recusadas.find((r) => norm(r.literal) === norm(ancora.literal));
    if (recusa) return { ...base, destino: "recusada_pelo_juiz" as const, motivo: recusa.motivo.slice(0, 200) };
    const res = e.resolvidas.find((r) => r.palavra_indice === p.palavra_indice);
    if (!res) return { ...base, destino: "sem_resolucao" as const, motivo: "banco, foto da web e IA não entregaram uma imagem que passasse (ou a cota de imagens de IA acabou)" };
    if (!e.noPlano.includes(p.palavra_indice)) return { ...base, destino: "fora_do_plano" as const, motivo: `resolvida (${res.via}) mas o plano de B-roll não a encaixou (janela do gancho, outra imagem colada ou limite de tempo em tela cheia)` };
    if (!e.final.includes(p.palavra_indice)) {
      const d = e.descartadasNaAlternancia.find((x) => x.palavra_indice === p.palavra_indice);
      return { ...base, destino: "removida_na_alternancia" as const, motivo: d ? `a alternância com os elementos a tirou (${d.motivo})` : "a alternância com os elementos a tirou (cortada para não empilhar com um elemento)" };
    }
    return { ...base, destino: "no_video" as const, motivo: `entrou (${res.via})` };
  });
}
