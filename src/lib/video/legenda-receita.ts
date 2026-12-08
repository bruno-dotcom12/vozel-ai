// Rodada 22, banca 11 (análise de legendas da Prisma, 12/10, e decisão do Bruno de reabrir a legenda): a MARCA fixa 3 coisas (cor de acento, família tipográfica, tom) e cada VÍDEO escolhe 6 botões pelo
// CONTEXTO do conteúdo: posição, escala, entrada, política de destaque, fundo e frase de impacto. A escolha sorteia entre as opções que o contexto permite (semente da pauta) e VETA a combinação repetida das
// últimas 5 da conta; a cor de acento é corrigida para contraste >= 4,5:1 sobre o escuro. Puro (sem rede, sem Node).
import { createHash } from "./hash-puro";

export const CONTEXTOS = ["tutorial_tecnico", "dinheiro_oferta", "narrativa_intima", "relato_muito_elemento", "entrevista_reflexao", "cinematografico_premium", "estetica_editorial"] as const;
export type Contexto = (typeof CONTEXTOS)[number];

export type Posicao = "segue_o_rosto_ou_peito" | "peito" | "terco_inferior" | "terco_inferior_ou_lateral";
export type Escala = { nome: "discreta" | "normal" | "grande"; px: [number, number] };
export type Entrada = "bloco_de_2_a_3" | "bloco_de_3" | "bloco_de_3_a_4" | "acumula_a_frase" | "palavra_acende" | "lenta_4_a_5";
export type Destaque = "cor_de_acento" | "cor_e_pilula" | "cor_amarela_no_numero" | "itálico_serifado" | "peso_e_tamanho" | "nenhum" | "dourado";
export type Fundo = "sombra_suave" | "contorno_fino" | "contorno_grosso_caixa_alta" | "pilula_escura" | "contorno_forte_caixa_alta" | "sem_contorno_sombra_suave";

const DISCRETA: Escala = { nome: "discreta", px: [43, 49] };
const NORMAL: Escala = { nome: "normal", px: [60, 66] };
const GRANDE: Escala = { nome: "grande", px: [78, 100] };

/** A tabela de decisão da análise (seção 4): o que cada contexto PERMITE em cada botão. */
export const TABELA: Record<Contexto, { posicoes: Posicao[]; escalas: Escala[]; entradas: Entrada[]; destaques: Destaque[]; fundos: Fundo[] }> = {
  tutorial_tecnico: { posicoes: ["segue_o_rosto_ou_peito", "peito"], escalas: [{ nome: "normal", px: [60, 66] }], entradas: ["bloco_de_3"], destaques: ["cor_e_pilula", "cor_de_acento"], fundos: ["contorno_grosso_caixa_alta"] },
  dinheiro_oferta: { posicoes: ["terco_inferior"], escalas: [{ nome: "normal", px: [55, 60] }], entradas: ["bloco_de_2_a_3"], destaques: ["cor_amarela_no_numero", "cor_de_acento"], fundos: ["contorno_forte_caixa_alta"] },
  narrativa_intima: { posicoes: ["peito"], escalas: [{ nome: "grande", px: [90, 100] }], entradas: ["acumula_a_frase"], destaques: ["nenhum", "itálico_serifado"], fundos: ["sem_contorno_sombra_suave", "sombra_suave"] },
  relato_muito_elemento: { posicoes: ["peito"], escalas: [{ nome: "discreta", px: [43, 49] }], entradas: ["bloco_de_3_a_4"], destaques: ["nenhum"], fundos: ["contorno_fino"] },
  entrevista_reflexao: { posicoes: ["terco_inferior", "terco_inferior_ou_lateral"], escalas: [{ nome: "normal", px: [60, 66] }], entradas: ["bloco_de_3"], destaques: ["peso_e_tamanho"], fundos: ["sombra_suave"] },
  cinematografico_premium: { posicoes: ["terco_inferior"], escalas: [{ nome: "normal", px: [55, 60] }], entradas: ["lenta_4_a_5"], destaques: ["nenhum", "dourado"], fundos: ["pilula_escura", "contorno_fino"] },
  estetica_editorial: { posicoes: ["peito"], escalas: [{ nome: "grande", px: [78, 90] }], entradas: ["palavra_acende"], destaques: ["itálico_serifado"], fundos: ["sombra_suave"] },
};
void DISCRETA; void NORMAL; void GRANDE;

export interface Receita { contexto: Contexto; posicao: Posicao; escala: Escala; entrada: Entrada; destaque: Destaque; fundo: Fundo }
/** A "combinação de 4 botões" que a análise manda não repetir em dois vídeos seguidos da mesma marca. */
export const combinacao = (r: Pick<Receita, "posicao" | "escala" | "entrada" | "destaque">): string => `${r.posicao}|${r.escala.nome}|${r.entrada}|${r.destaque}`;

const sorteio = (semente: string, n: number): number => (n <= 1 ? 0 : parseInt(createHash(semente).slice(0, 8), 16) % n);

/**
 * Escolhe a receita do vídeo: todas as combinações que o contexto permite, tira as que repetem uma das ÚLTIMAS 5 da conta e sorteia entre as restantes com a semente da pauta. Se o contexto tem uma
 * combinação só e ela foi vetada, cai no contexto vizinho mais próximo (o motor não pode devolver a mesma legenda).
 */
export function escolherReceita(contexto: Contexto, semente: string, ultimas: readonly string[], op: { /** Banca 11 (Bruno): não forçar o contexto vizinho (um "tutorial técnico" no lugar de "entrevista" quebra o tom da marca): tudo vetado, repete a combinação do contexto e avisa. */ semVizinho?: boolean } = {}): { receita: Receita; vetadas: number; contextoUsado: Contexto; trocouDeContexto: boolean; repetida?: boolean } {
  const veto = new Set(ultimas.slice(-5));
  const combos = (c: Contexto): Receita[] => {
    const t = TABELA[c];
    const out: Receita[] = [];
    for (const posicao of t.posicoes) for (const escala of t.escalas) for (const entrada of t.entradas) for (const destaque of t.destaques) for (const fundo of t.fundos) out.push({ contexto: c, posicao, escala, entrada, destaque, fundo });
    return out;
  };
  const vizinhos: Record<Contexto, Contexto[]> = {
    tutorial_tecnico: ["entrevista_reflexao", "dinheiro_oferta"], dinheiro_oferta: ["tutorial_tecnico", "entrevista_reflexao"], narrativa_intima: ["estetica_editorial", "relato_muito_elemento"],
    relato_muito_elemento: ["narrativa_intima", "entrevista_reflexao"], entrevista_reflexao: ["tutorial_tecnico", "cinematografico_premium"], cinematografico_premium: ["estetica_editorial", "entrevista_reflexao"], estetica_editorial: ["narrativa_intima", "cinematografico_premium"],
  };
  for (const c of op.semVizinho ? [contexto] : [contexto, ...vizinhos[contexto]]) {
    const livres = combos(c).filter((r) => !veto.has(combinacao(r)));
    if (livres.length) return { receita: livres[sorteio(`${semente}|${c}`, livres.length)], vetadas: combos(c).length - livres.length, contextoUsado: c, trocouDeContexto: c !== contexto };
  }
  const todas = combos(contexto);
  return { receita: todas[sorteio(semente, todas.length)], vetadas: todas.length, contextoUsado: contexto, trocouDeContexto: false, repetida: true };
}

// ---------- cor de acento com contraste ----------
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const lum = (hex: string): number => { const [r, g, b] = rgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrasteDeCores = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
/** As correções que a análise mediu e escolheu (a marca fica; só o tom do TEXTO de destaque muda). */
export const ACENTOS_CORRIGIDOS: Record<string, { claro: string; pilula: string }> = {
  "#E4071C": { claro: "#FF4D5E", pilula: "#D62A0F" },
  "#FD0118": { claro: "#FF4D5E", pilula: "#D62A0F" }, // o vermelho da marca dos pets como está no marca.json
  "#7C3AED": { claro: "#A78BFA", pilula: "#7C3AED" },
  "#E74B23": { claro: "#FF7A30", pilula: "#E74B23" },
};
export interface AcentoLegivel { marca: string; texto: string; pilula: { fundo: string; texto: string }; contrasteSobreEscuro: number; mudou: boolean }
/** O acento para TEXTO sobre escuro (#1A1A1A): >= 4,5:1; senão o tom corrigido (tabela) ou a cor clareada até passar; a alternativa em pílula tem texto branco >= 4,5:1. */
export function acentoLegivel(cor: string): AcentoLegivel {
  const marca = cor.toUpperCase();
  const escuro = "#1A1A1A";
  let texto = marca;
  if (contrasteDeCores(marca, escuro) < 4.5) {
    const t = ACENTOS_CORRIGIDOS[marca]?.claro;
    if (t) texto = t;
    else { let [r, g, b] = rgb(marca); for (let k = 0; k < 40 && contrasteDeCores(`#${hex2(r)}${hex2(g)}${hex2(b)}`, escuro) < 4.5; k++) { r += (255 - r) * 0.08; g += (255 - g) * 0.08; b += (255 - b) * 0.08; } texto = `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase(); }
  }
  const pil = ACENTOS_CORRIGIDOS[marca]?.pilula ?? marca;
  const pilulaFundo = contrasteDeCores("#FFFFFF", pil) >= 4.5 ? pil : "#" + [0, 1, 2].map((i) => hex2(rgb(pil)[i] * 0.78)).join("");
  return { marca, texto, pilula: { fundo: pilulaFundo.toUpperCase(), texto: "#FFFFFF" }, contrasteSobreEscuro: Math.round(contrasteDeCores(texto, escuro) * 10) / 10, mudou: texto !== marca };
}
