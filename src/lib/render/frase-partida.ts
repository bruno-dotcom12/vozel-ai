// Rodada 16, depois da auditoria de cobertura (M1; decisão do Bruno, 06/10: "a frase que continua vale; só a frase cortada
// sem sentido é barrada"): uma regra só para a frase partida entre o título e o texto da lâmina, combinada entre a Forja
// e a Vitral. A arte (caixas.ts, fraseInteira) junta só a frase que continua, numa letra só; o portão do motor
// (qualidade/portao-claro.ts, "titulo-cortado") barra só a sem sentido. Antes as duas regras discordavam no aposto e no
// "e"/"que" final, e o motor reescrevia o que a arte aceitava. Puro (sem Node).
//
// - título ou texto vazio: inteira (o título com dois-pontos antes da lista, na lâmina seguinte);
// - título que fecha em . ! ? … (com aspas ou parêntese depois): inteira;
// - aspas abertas no título: continua quando o texto fecha as aspas; senão, sem sentido;
// - título que termina em , ; – - ou numa palavra que não fecha frase ("e", "que", preposição, artigo): continua com o
//   texto em minúscula; sem sentido com maiúscula ("Ele parou e" / "Ela respondeu");
// - título que termina em dois-pontos: continua com minúscula; inteira com maiúscula (rótulo, fala, lista);
// - texto que abre com artigo solto depois do título sem pontuação, o aposto ("Esse preço é a multa de rescisão" / "o
//   valor pago pra sair"): sem sentido (a arte deixa separado; o motor pede o verbo ou os dois-pontos);
// - outro texto em minúscula: continua; em maiúscula: inteira.

export type FrasePartida = "inteira" | "continua" | "sem-sentido";

/** Palavra que não fecha frase: conjunção, preposição, artigo, relativo, possessivo (com o acento: "é" fecha, "e" não). */
const NAO_FECHA = new Set(
  ("e ou mas que se quando porque como onde enquanto sem com de do da dos das em no na nos nas num numa por pelo pela pelos pelas " +
    "para pra pro pros pras a o as os um uma uns umas ao aos meu minha seu sua teu tua nosso nossa cujo cuja entre sobre após desde contra até")
    .split(/\s+/),
);

const aspasAbertas = (t: string) => (t.match(/"/g) ?? []).length % 2 === 1 || (t.match(/“/g) ?? []).length > (t.match(/”/g) ?? []).length;

/** Como o título e o texto da lâmina se ligam, e o motivo (para o pedido de reescrita do portão). */
export function frasePartidaComMotivo(titulo: string, texto: string): { tipo: FrasePartida; motivo: string } {
  const t = (titulo ?? "").trim();
  const x = (texto ?? "").trim();
  if (!t || !x) return { tipo: "inteira", motivo: "" };
  const minuscula = /^["“'(]?\p{Ll}/u.test(x);
  if (aspasAbertas(t)) {
    return aspasAbertas(`${t} ${x}`)
      ? { tipo: "sem-sentido", motivo: "o título abre aspas que o texto não fecha" }
      : { tipo: "continua", motivo: "a fala entre aspas começa no título e termina no texto" };
  }
  if (/[.!?…]["”’')\]]*$/.test(t)) return { tipo: "inteira", motivo: "" };
  if (/:$/.test(t)) return minuscula ? { tipo: "continua", motivo: "o título termina em dois-pontos e o texto segue" } : { tipo: "inteira", motivo: "" };
  const ultima = t.toLowerCase().match(/\p{L}+$/u)?.[0] ?? "";
  const pede = /[,;–-]$/.test(t) ? `o título termina em "${t.slice(-1)}"` : NAO_FECHA.has(ultima) ? `o título termina em "${ultima}"` : "";
  if (pede) return minuscula ? { tipo: "continua", motivo: `${pede} e o texto segue` } : { tipo: "sem-sentido", motivo: `${pede} e o texto começa outra frase` };
  if (/^(o|a|os|as|um|uma)\s/.test(x)) return { tipo: "sem-sentido", motivo: "o texto é um pedaço sem verbo (abre com artigo) colado ao título" };
  return minuscula ? { tipo: "continua", motivo: "o texto em minúscula termina a frase do título" } : { tipo: "inteira", motivo: "" };
}

export const frasePartida = (titulo: string, texto: string): FrasePartida => frasePartidaComMotivo(titulo, texto).tipo;
