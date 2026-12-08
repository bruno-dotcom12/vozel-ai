// Rodada 22, fechamento: o KIT DE MARCA (kit-marca.ts, da Forja) ligado ao vídeo ATRÁS DE UMA CHAVE, desligada por padrão (VIDEO_KIT_MARCA=1 liga).
// Desligada, nada muda: o vídeo sai idêntico ao aprovado na banca 14 (o teste prova: a edição com `kit: null` é igual à sem o campo).
// Ligada, o kit substitui o PRESET_DO_NICHO e a MARCA_PADRAO: cor de destaque, letra da legenda e do gancho (por papel), tom/energia (que escolhem o estilo) e a receita de legenda recomendada.
import type { EdicaoVideo, IdEstiloEdicao } from "./contrato";
import { FONTES_DO_SERVIDOR } from "./kit-marca-fontes";
import type { KitMarcaVideo } from "./kit-marca";

/** A chave: só "1" liga (qualquer outra coisa, ausente inclusive, deixa o vídeo como o aprovado). */
export const kitMarcaLigado = (env: Record<string, string | undefined> = process.env): boolean => env.VIDEO_KIT_MARCA === "1";

/** O estilo de edição pelo TOM da marca (energia e registro medidos por sinais), no lugar da tabela nicho -> preset. */
export function presetDoKit(kit: Pick<KitMarcaVideo, "tom">): IdEstiloEdicao {
  const { energia, registro } = kit.tom;
  if (energia === "alta") return "conversa-rapida";
  if (energia === "baixa") return registro === "sobrio" || registro === "elegante" ? "calmo-editorial" : "mentor-firme";
  return "mentor-firme";
}

export interface OpcoesDoKit {
  marca: { cor: string; fonte: string };
  fonte_marca: string | null;
  preset: IdEstiloEdicao;
  receita: { id: NonNullable<EdicaoVideo["legenda"]["receita"]>; motivo: string };
}

/** O que o kit entrega à edição automática (a cor com contraste garantido, a letra com arquivo no servidor, o estilo pelo tom e a receita recomendada). */
export function opcoesDoKit(kit: KitMarcaVideo): OpcoesDoKit {
  const gancho = kit.fontes.gancho.familia;
  const noServidor = Object.keys(FONTES_DO_SERVIDOR).includes(gancho);
  return {
    marca: { cor: kit.cores.destaque.hex, fonte: kit.fontes.legenda.familia },
    fonte_marca: noServidor && gancho.toLowerCase() !== kit.fontes.legenda.familia.toLowerCase() ? gancho : null,
    preset: presetDoKit(kit),
    receita: { id: kit.legenda.receita as OpcoesDoKit["receita"]["id"], motivo: kit.legenda.motivo.slice(0, 200) },
  };
}
