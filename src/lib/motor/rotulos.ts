// Rótulos em português para a tela, no lugar dos valores internos que o motor e a análise das fotos guardam
// (prova_social, "hipótese do nicho", origem "local"). Os valores guardados não mudam; só o que o founder lê.

/** Para que a foto serve (serve_para da análise da mídia). */
export const ROTULO_USO_DA_FOTO: Record<string, string> = {
  capa: "capa",
  bastidor: "bastidores",
  citacao: "frase de destaque",
  prova_social: "depoimento de cliente",
  evento: "evento",
  produto: "produto",
  equipe: "equipe",
  fundo: "fundo para texto",
};

/** De onde veio o horário do calendário e do roteiro (fonte do slot). */
export const ROTULO_FONTE_HORARIO: Record<string, string> = {
  "sua audiência": "da sua audiência",
  "hipótese do nicho": "estimativa para o seu mercado",
  teste: "teste",
};

/** Como a pauta foi feita (origem da análise). */
export const ROTULO_ORIGEM_PAUTA: Record<string, string> = {
  ia: "feita com IA",
  cache: "feita com IA",
  local: "feita sem IA",
  demo: "exemplo pronto",
};

/** Rótulo em português de um valor interno; valor sem rótulo vira palavras soltas ("prova_social" → "prova social"). */
export function rotulo(mapa: Record<string, string>, valor: string | null | undefined): string {
  const v = (valor ?? "").trim();
  return mapa[v] ?? mapa[v.toLowerCase()] ?? v.replace(/_/g, " ");
}
