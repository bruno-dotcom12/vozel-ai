// Resposta a uma pergunta do "Pedir ajuste" (Rodada 7). Sem dependência de servidor: a tela importa daqui.

/**
 * O texto que a tela manda quando o founder toca uma opção da pergunta: o pedido de antes, a pergunta, as opções e a
 * escolha. Sem isso "As duas" não diz duas de quê (conjunto de 30/09). Vai no mesmo campo `texto` do POST /ajuste.
 */
export function pedidoComEscolha(pedido: string, pergunta: { texto: string; opcoes: string[] }, escolha: string): string {
  return `${pedido.trim()}\n(Você perguntou: ${pergunta.texto.trim()} Opções: ${pergunta.opcoes.map((o) => `[${o}]`).join(" ")}. Ele escolheu: [${escolha.trim()}].)`.slice(0, 1000);
}
