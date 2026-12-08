// Como as escolhas dos mockups ("gostei" / "não quero") mudam a pauta, sem IA: padrões marcados "gostei" sobem na
// biblioteca do nicho que vai para o motor, os de "não quero" saem; formatos com algum "gostei" vêm primeiro na pauta e
// formato só com "não quero" sai do rodízio padrão (nunca de formatos_permitidos, que a pessoa escolheu antes).
import { MOTOR_DO_FORMATO } from "@/lib/motor/mapa";
import type { FormatoMotor } from "@/lib/motor/constantes";
import type { Formato, PadraoViral } from "@/lib/types";
import { FORMATOS, GANCHOS } from "@/lib/virais/catalogo";
import type { EscolhasMockups } from "./contrato";

const formatoMotorDe = (f: string): FormatoMotor | null => MOTOR_DO_FORMATO[f as Formato] ?? null;

/** Formatos que só levaram "não quero" nos mockups (Rodada 13: o viral de origem também não sai neles). */
export function formatosRecusados(e: EscolhasMockups | null | undefined): FormatoMotor[] {
  if (!e?.nao_quero.length) return [];
  const aceitos = new Set(e.gostei.map((x) => formatoMotorDe(x.formato)));
  return [...new Set(e.nao_quero.map((x) => formatoMotorDe(x.formato)).filter((f): f is FormatoMotor => !!f && !aceitos.has(f)))];
}

/** Ordena itens da biblioteca pelas escolhas: "gostei" primeiro, depois quem divide formato ou abertura com eles; "não quero" sai. */
export function ordenarPelasEscolhas<T>(itens: T[], padraoDe: (t: T) => PadraoViral, e: EscolhasMockups | null | undefined): T[] {
  if (!e || (!e.gostei.length && !e.nao_quero.length)) return itens;
  const fora = new Set(e.nao_quero.map((x) => x.padrao_id));
  const gostei = new Set(e.gostei.map((x) => x.padrao_id));
  const formatos = new Set(e.gostei.map((x) => x.formato));
  const aberturas = new Set(e.gostei.map((x) => x.tipo_gancho));
  const peso = (p: PadraoViral) => (gostei.has(p.id) ? 3 : formatos.has(p.formato) ? 2 : aberturas.has(p.tipo_gancho) ? 1 : 0);
  return itens
    .map((t, i) => ({ t, i, p: padraoDe(t) }))
    .filter(({ p }) => !fora.has(p.id))
    .sort((a, b) => peso(b.p) - peso(a.p) || a.i - b.i)
    .map(({ t }) => t);
}

/**
 * Rodízio de formatos da pauta: os formatos com "gostei" na frente (na ordem em que a pessoa marcou), depois o padrão;
 * formato que só levou "não quero" sai. Sem escolhas, o padrão como veio.
 */
export function formatosPelasEscolhas(padrao: FormatoMotor[], e: EscolhasMockups | null | undefined): FormatoMotor[] {
  if (!e || (!e.gostei.length && !e.nao_quero.length)) return padrao;
  const gostei = [...new Set(e.gostei.map((x) => formatoMotorDe(x.formato)).filter((f): f is FormatoMotor => !!f))];
  const aceitos = new Set(gostei);
  const recusados = new Set(e.nao_quero.map((x) => formatoMotorDe(x.formato)).filter((f): f is FormatoMotor => !!f && !aceitos.has(f)));
  const resto = padrao.filter((f) => !recusados.has(f));
  const ordem = [...gostei, ...resto];
  return ordem.length ? ordem : padrao;
}

const NOME_DO_MOLDE: Record<string, string> = {
  passo: "Passo a passo", checklist: "Checklist", comparacao: "Comparação", numero: "Número em destaque", opiniao: "Opinião curta",
  frase: "Frase em destaque", bastidor: "Bastidores", "antes-depois": "Antes e depois", roteiro: "Vídeo curto",
};

/** O que vai no CONTEXTO do motor: os tipos de post que a pessoa marcou, com nome legível. */
export function estilosParaContexto(e: EscolhasMockups | null | undefined): { preferidos: string[]; evitar: string[] } | null {
  if (!e || (!e.gostei.length && !e.nao_quero.length)) return null;
  // R10: pelo molde que a pessoa viu ("Passo a passo", "Vídeo curto"); escolha antiga, pelo formato.
  const tipo = (x: { formato: string; molde?: string }) =>
    (x.molde && NOME_DO_MOLDE[x.molde]) || (x.formato === "video" ? "Vídeo curto" : FORMATOS[x.formato as Formato]?.nome ?? x.formato);
  const nome = (x: { formato: string; tipo_gancho: string; molde?: string }) =>
    `${tipo(x)} com abertura de ${(GANCHOS[x.tipo_gancho as keyof typeof GANCHOS]?.nome ?? x.tipo_gancho).toLowerCase()}`;
  return { preferidos: e.gostei.map(nome).slice(0, 8), evitar: e.nao_quero.map(nome).slice(0, 8) };
}

/** Aberturas preferidas, na ordem das escolhas, para a pauta sugerir uma por post. */
export function aberturasPreferidas(e: EscolhasMockups | null | undefined): string[] {
  return [...new Set((e?.gostei ?? []).map((x) => GANCHOS[x.tipo_gancho as keyof typeof GANCHOS]?.nome ?? x.tipo_gancho))];
}
