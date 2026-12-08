// R18 (Vitral, nota do Bruno no pets: "no último post, talvez eu colocasse o @ da nossa página, para me chamar no direct"): a
// chamada final que convida a mandar mensagem tem de mostrar ONDE mandar. O convite está no texto (a Forja escreve); o @ é da
// arte. Puro (sem Node, sem React): a arte pelos modelos, a arte pelo DNA e o editor leem a mesma regra.

/**
 * O texto da chamada final convida a mandar mensagem (direct, DM, privado, inbox)? Pelo imperativo ou convite de quem fala:
 * "me chama no direct", "manda um DM", "chama no privado", "me manda uma mensagem". A frase que só conta que alguém mandou
 * mensagem ("a cliente mandou uma mensagem") não conta: o verbo tem de convidar.
 */
const CANAL = String.raw`(?:direct|d\.?m\.?|privado|inbox|mensagem|mensagens)`;
const CONVITE = new RegExp(
  String.raw`(?:\bme\s+(?:chama|chame|manda|mande|envia|envie|escreve|escreva|fala|fale|procura|procure)\b[^.!?\n]{0,40}\b${CANAL}\b)` +
    String.raw`|(?:\b(?:chama|chame|manda|mande|envia|envie|escreve|escreva)\s+(?:um|uma|no|na|aqui|pelo|pela|por)\b[^.!?\n]{0,30}\b${CANAL}\b)` +
    String.raw`|(?:\b(?:direct|dm)\s+(?:aberto|liberado)\b)`,
  "i",
);

export function pedeMensagem(texto: string): boolean {
  return CONVITE.test((texto ?? "").replace(/\s+/g, " "));
}
