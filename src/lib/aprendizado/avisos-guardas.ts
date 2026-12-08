// Os avisos das guardas de nicho regulado (saúde, OAB, Susep, imóveis), num módulo sem dependência: a guarda
// (aprendizado/tiques.ts) escreve, e o nível da revisão (motor/revisao.ts, que roda também na tela) reconhece cada aviso
// pela própria constante (Rodada 16, suíte da Fase 2).

export const AVISO_SAUDE = "Tirei uma frase que prometia resultado de saúde (cura, rapidez, prazo ou garantia). Reescreva do seu jeito, falando de cuidado e da experiência de quem usa.";
export const AVISO_JURIDICO = "Tirei uma frase que a OAB não permite na publicidade (promessa ou resultado de causa, caso de cliente, honorário do escritório como atrativo, autopromoção, convite para contratar). Reescreva do seu jeito, informando como funciona o direito.";
export const AVISO_SEGUROS = "Tirei uma frase que prometia cobertura ou indenização garantida, o que as regras da Susep não permitem. Explique a cobertura do seu jeito, sem garantir o resultado.";
export const AVISO_IMOVEIS = "Tirei uma frase que prometia valorização ou rentabilidade do imóvel. Fale do imóvel e do mercado sem prometer ganho.";
