// Limites das rotas públicas do radar e das que leem dado público sem conta (a demo usa). Contagem em memória, por
// instância, como as outras rotas públicas: teto por IP por hora e teto global por dia. Cada rota tem a sua cota
// (revisão da R13: a miniatura do "Por que este post" dividia a cota com "Ver virais parecidos").

/** Um contador por IP por hora e global por dia; os tetos vêm do ambiente (lidos a cada pedido). */
function limitePorIp(envIp: string, padraoIp: number, envDia: string, padraoDia: number) {
  const uso = { hora: "", dia: "", global: 0, porIp: new Map<string, number>() };
  return (ip: string, agora = new Date()): boolean => {
    const hora = agora.toISOString().slice(0, 13);
    const dia = hora.slice(0, 10);
    if (uso.dia !== dia) Object.assign(uso, { dia, global: 0 });
    if (uso.hora !== hora) Object.assign(uso, { hora, porIp: new Map() });
    const porIp = Number(process.env[envIp] || padraoIp);
    const global = Number(process.env[envDia] || padraoDia);
    const n = uso.porIp.get(ip) ?? 0;
    if (n >= porIp || uso.global >= global) return false;
    uso.porIp.set(ip, n + 1);
    uso.global++;
    return true;
  };
}

/** "Ver virais parecidos": até LIMITE_VIRAIS_POR_IP (padrão 120) por IP por hora e LIMITE_VIRAIS_DIA (padrão 20000) por dia. */
export const reservarConsultaVirais = limitePorIp("LIMITE_VIRAIS_POR_IP", 120, "LIMITE_VIRAIS_DIA", 20000);

/**
 * A miniatura do viral de origem ("Por que este post"): uma por cartão, então mais folga. Até LIMITE_MINIATURAS_POR_IP
 * (padrão 600) por IP por hora e LIMITE_MINIATURAS_DIA (padrão 100000) por dia.
 */
export const reservarMiniatura = limitePorIp("LIMITE_MINIATURAS_POR_IP", 600, "LIMITE_MINIATURAS_DIA", 100000);

/**
 * As cores do feed do Instagram (/api/brand/cores-feed): abre o perfil e baixa as imagens do feed. Até
 * LIMITE_CORES_FEED_POR_IP (padrão 20) por IP por hora e LIMITE_CORES_FEED_DIA (padrão 2000) por dia.
 */
export const reservarCoresFeed = limitePorIp("LIMITE_CORES_FEED_POR_IP", 20, "LIMITE_CORES_FEED_DIA", 2000);

/** O IP de quem pede (o da Vercel primeiro). */
export const ipDoPedido = (req: Request) => req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
