/**
 * Motivos que o founder marca ao recusar um post. A tela mostra os chips nesta ordem
 * e a rota `/api/conta/decisoes` só aceita estes códigos.
 */
export const MOTIVOS = [
  { codigo: "nao-soa-como-eu", rotulo: "não soa como eu" },
  { codigo: "assunto-errado", rotulo: "assunto errado" },
  { codigo: "fato-errado", rotulo: "fato errado" },
  { codigo: "visual", rotulo: "visual" },
  { codigo: "ja-falei-disso", rotulo: "já falei disso" },
  { codigo: "muito-formal", rotulo: "muito formal" },
  { codigo: "muito-informal", rotulo: "muito informal" },
  { codigo: "outro", rotulo: "outro" },
] as const;

export type Motivo = (typeof MOTIVOS)[number]["codigo"];

export const CODIGOS_MOTIVO: readonly Motivo[] = MOTIVOS.map((m) => m.codigo);

/** "outro" pede texto livre; sem ele o motivo não diz nada. */
export const MOTIVO_COM_TEXTO: Motivo = "outro";

/** Recusa com este motivo manda o tema para a lista de temas a evitar. */
export const MOTIVO_TEMA_REPETIDO: Motivo = "ja-falei-disso";

export const DECISOES = ["aprovado", "recusado", "editado"] as const;
export type DecisaoPost = (typeof DECISOES)[number];

export function ehMotivo(x: unknown): x is Motivo {
  return typeof x === "string" && (CODIGOS_MOTIVO as readonly string[]).includes(x);
}

export function rotuloMotivo(codigo: Motivo): string {
  return MOTIVOS.find((m) => m.codigo === codigo)?.rotulo ?? codigo;
}
