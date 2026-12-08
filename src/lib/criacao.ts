/**
 * Criação para site novo: fechada por padrão, para ninguém gastar IA nem crédito de imagem.
 * Fechada, a página inicial e o /app levam para a lista de espera (next.config.ts), os botões da landing apontam para ela
 * e as rotas que chamam IA respondem 503. Só as páginas dos jurados continuam, porque vêm prontas.
 * Para reabrir: NEXT_PUBLIC_CRIACAO_ABERTA=1 na Vercel e deploy novo (o valor entra no build).
 */
export const criacaoAberta = () => process.env.NEXT_PUBLIC_CRIACAO_ABERTA === "1";

export const MSG_CRIACAO_FECHADA = "A criação para novos sites está pausada por enquanto. Entre na lista de espera e avisamos quando abrir.";

export const LINK_ESPERA = "/lista-de-espera#inscricao";
