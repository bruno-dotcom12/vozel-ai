// Os avisos por e-mail da Rodada 8 e o nome de cada um, sem dependência de servidor (a página de descadastro usa).

export const TIPOS_AVISO = ["reuniao", "primeira_hora", "linkedin_comentarios", "perfis_alvo"] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number];

/** Como cada aviso aparece para o founder (descadastro e preferências). */
export const NOME_AVISO: Record<TipoAviso, string> = {
  reuniao: "a reunião de sexta",
  primeira_hora: "o aviso de comentários na primeira hora",
  linkedin_comentarios: "o aviso de comentários no LinkedIn",
  perfis_alvo: "o lembrete dos perfis do LinkedIn",
};

/** O tipo do aviso de um token ("a1.<ws>.<n>.<assinatura>"), sem conferir a assinatura (só para dizer o nome). */
export function tipoDoToken(t: string | null | undefined): TipoAviso | null {
  const p = (t ?? "").split(".");
  return p[0] === "a1" && p.length === 4 ? (TIPOS_AVISO[Number(p[2])] ?? null) : null;
}
