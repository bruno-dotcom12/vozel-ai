// Limite de uso da rota pública que desenha cena sem conta (POST /api/render/cena). Contagem em memória, por
// instância, como as outras rotas públicas (imagem, concorrentes): cada desenho gasta CPU e pode buscar imagens e
// fontes fora, então há teto por IP por hora e um teto global por dia.
const uso = { hora: "", dia: "", global: 0, porIp: new Map<string, number>() };

/**
 * Reserva um desenho: até LIMITE_CENA_POR_IP (padrão 120) por IP por hora e LIMITE_CENA_DIA (padrão 5000) no total
 * por dia. false quando passou.
 */
export function reservarDesenhoCena(ip: string, agora = new Date()): boolean {
  const hora = agora.toISOString().slice(0, 13);
  const dia = hora.slice(0, 10);
  if (uso.dia !== dia) Object.assign(uso, { dia, global: 0 });
  if (uso.hora !== hora) Object.assign(uso, { hora, porIp: new Map() });
  const porIp = Number(process.env.LIMITE_CENA_POR_IP || 120);
  const global = Number(process.env.LIMITE_CENA_DIA || 5000);
  const n = uso.porIp.get(ip) ?? 0;
  if (n >= porIp || uso.global >= global) return false;
  uso.porIp.set(ip, n + 1);
  uso.global++;
  return true;
}
