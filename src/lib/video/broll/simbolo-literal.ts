// Rodada 22, banca 13 (Bruno: "escudo com check sem sentido sai; só elemento que torna a ideia mais clara") e auditoria (a urna da estética caiu junto): o símbolo abstrato só entra se for o OBJETO
// que a palavra falada nomeia. Cada símbolo literal tem a conferência da palavra que o nomeia; "política" não é "urna", "voto" é. Puro.
import { iconeDaPalavra } from "./receitas-lista";

const NOMEIA: Record<string, RegExp> = {
  dinheiro: /dinheir|grana|pre[çc]o|pagament|custo|reais|\breal\b/i,
  relogio: /hora|tempo|prazo|rel[óo]gio/i,
  local: /local|lugar|endere|cidade/i,
  telefone: /telefone|zap|whats|celular/i,
  calendario: /data|calend|agenda|dia\b/i,
  urna: /\bvot|urna|elei[çc]|eleitor|candidat/i,
};

/** Verdadeiro se o símbolo é um objeto que a palavra falada nomeia (a conferência é por símbolo; o resto é metáfora e fica fora). */
export function simboloEhLiteral(simbolo: string | undefined, falada: string): boolean {
  if (!simbolo || !(simbolo in NOMEIA)) return false;
  const f = falada.toLowerCase();
  return NOMEIA[simbolo].test(f) && (iconeDaPalavra(f) === simbolo || simbolo === "urna");
}
