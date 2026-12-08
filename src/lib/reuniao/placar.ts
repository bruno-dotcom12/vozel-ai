// Placar semanal com quatro números (Rodada 8, onda D): gancho (skip rate e retenção), ressonância (envios e
// salvamentos por alcance), conversas (comentários, DMs e visitas ao perfil) e negócio (leads e clientes). Curtida não
// entra. Puro, sem servidor: a aba Resultados chama no navegador com as leituras de GET /api/conta/publicacoes/metricas,
// e a reunião de sexta usa o mesmo cálculo.

/** O que o placar lê de cada post publicado (os campos da MetricaPublicada da Forja; os novos podem faltar). */
export interface MetricaParaPlacar {
  publicado_em: string | null;
  rede: string;
  alcance: number | null;
  comentarios: number | null;
  salvamentos: number | null;
  /** Envios (compartilhamentos). */
  compartilhamentos: number | null;
  visitas_perfil?: number | null;
  /** Reels: quem pulou nos 3 primeiros segundos, de 0 a 1. */
  skip_rate?: number | null;
  /** Tempo médio assistido dividido pela duração, de 0 a 1. */
  retencao_aprox?: number | null;
  /** Leitura de 24 h do Instagram: ainda vai mudar. */
  parcial?: boolean | null;
}

/** Sinal de negócio ("Chegou algo?"), só o tipo e a data. */
export interface SinalParaPlacar {
  tipo: string;
  criado_em: string;
}

export interface NumerosPlacar {
  publicados: number;
  /** Alguma leitura do período é a parcial de 24 h. */
  parcial: boolean;
  /** Médias dos vídeos com leitura; null sem vídeo medido. */
  gancho: { skip_rate: number | null; retencao: number | null; videos: number };
  /** Salvamentos + envios a cada 100 pessoas alcançadas; null sem alcance. */
  ressonancia: { a_cada_100: number | null; salvamentos: number; envios: number; alcance: number };
  /** dms e visitas_perfil null quando nenhuma fonte deu o número (a Zernio não dá visitas por post no Instagram). */
  conversas: { total: number; comentarios: number; dms: number | null; visitas_perfil: number | null };
  negocio: { total: number; leads: number; clientes: number };
}

export interface Placar extends NumerosPlacar {
  /** Período (AAAA-MM-DD, inclusive), em Brasília. */
  de: string;
  ate: string;
  /** Os mesmos números nos dias anteriores de igual tamanho, para a seta de subiu ou caiu. */
  anterior: NumerosPlacar;
}

const DIA_MS = 86_400_000;
const diaBr = (t: number) => new Date(t - 3 * 3600e3).toISOString().slice(0, 10);
const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const n = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
const fracao = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1 ? x : null);

function numeros(ms: MetricaParaPlacar[], sinais: SinalParaPlacar[], dms: number | null): NumerosPlacar {
  const skips = ms.map((m) => fracao(m.skip_rate)).filter((x): x is number => x !== null);
  const rets = ms.map((m) => fracao(m.retencao_aprox)).filter((x): x is number => x !== null);
  const videos = ms.filter((m) => fracao(m.skip_rate) !== null || fracao(m.retencao_aprox) !== null).length;
  const alcance = ms.reduce((s, m) => s + n(m.alcance), 0);
  const salvamentos = ms.reduce((s, m) => s + n(m.salvamentos), 0);
  const envios = ms.reduce((s, m) => s + n(m.compartilhamentos), 0);
  const comentarios = ms.reduce((s, m) => s + n(m.comentarios), 0);
  const comVisitas = ms.filter((m) => typeof m.visitas_perfil === "number");
  const visitas = comVisitas.length ? comVisitas.reduce((s, m) => s + n(m.visitas_perfil), 0) : null;
  const leads = sinais.filter((s) => s.tipo === "lead").length;
  const clientes = sinais.filter((s) => s.tipo === "cliente").length;
  return {
    publicados: ms.length,
    parcial: ms.some((m) => m.parcial === true),
    gancho: { skip_rate: media(skips), retencao: media(rets), videos },
    ressonancia: { a_cada_100: alcance > 0 ? ((salvamentos + envios) / alcance) * 100 : null, salvamentos, envios, alcance },
    conversas: { total: comentarios + (dms ?? 0) + (visitas ?? 0), comentarios, dms, visitas_perfil: visitas },
    negocio: { total: leads + clientes, leads, clientes },
  };
}

/**
 * O placar dos últimos `dias` (padrão 7) até `agora`, pela data de publicação, e o do período anterior. `dms`: as DMs
 * recebidas no período (da caixa de entrada), se a tela tiver; senão fica null.
 */
export function placarSemanal(
  metricas: MetricaParaPlacar[],
  op: { agora?: Date; dias?: number; sinais?: SinalParaPlacar[]; dms?: number | null; dmsAnterior?: number | null } = {},
): Placar {
  const agora = (op.agora ?? new Date()).getTime();
  const dias = Math.max(1, op.dias ?? 7);
  const ini = agora - dias * DIA_MS;
  const iniAnterior = ini - dias * DIA_MS;
  const entre = (t: number, a: number, b: number) => t > a && t <= b;
  const quando = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
  const doPeriodo = (a: number, b: number) => metricas.filter((m) => entre(quando(m.publicado_em), a, b));
  const sinaisDo = (a: number, b: number) => (op.sinais ?? []).filter((s) => entre(Date.parse(s.criado_em), a, b));
  return {
    de: diaBr(ini + 1),
    ate: diaBr(agora),
    ...numeros(doPeriodo(ini, agora), sinaisDo(ini, agora), op.dms ?? null),
    anterior: numeros(doPeriodo(iniAnterior, ini), sinaisDo(iniAnterior, ini), op.dmsAnterior ?? null),
  };
}
