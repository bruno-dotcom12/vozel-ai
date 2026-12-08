// Rodada 22, banca 12 (liberação do Bruno após o funil de imagens da banca 11): o roteiro aprovado da banca 11 ganha um DELTA — 2 a 4 imagens por vídeo para o substantivo concreto filmável (mesmo que a legenda o
// diga), metáfora concreta de 0,7 a 2 s no lugar do símbolo abstrato (Reel DeK988mxoYq), lista de 3 = 3 ícones com seta, e as palavras de impacto da legenda. O modelo propõe; este módulo (puro) CONFERE contra a fala e
// contra o roteiro, mescla e devolve as violações. A imagem prevalece sobre "densidade não aumenta" só nas imagens: o total de elementos nunca sobe (a metáfora e a trilha SUBSTITUEM elementos).
import { extrairJson } from "@/lib/engine/schema";
import type { PalavraFinal } from "../legenda";
import { acharTrecho } from "./ancoras";
import { ICONES, type Icone } from "./elementos";

export const FONTES_DO_DELTA = ["ia", "pixabay_clipe", "pixabay_foto", "web_aberta", "recorte_do_proprio_video", "print_real", "founder"] as const;
export const COTA_IMAGENS = { min: 2, max: 4 } as const;
/** Banca 12 (auditoria dos virais): imagens >= 3,5/min (alvo 4 a 6/min); nunca menos que a cota base de 2 a 4. */
export function cotaDeImagens(duracaoMs?: number, porMinuto = 3.5): { min: number; max: number; porMinutoMin: number } {
  if (!duracaoMs) return { ...COTA_IMAGENS, porMinutoMin: 0 };
  const m = duracaoMs / 60_000;
  const min = Math.max(COTA_IMAGENS.min, Math.ceil(porMinuto * m));
  return { min, max: Math.max(COTA_IMAGENS.max, min + 2, Math.ceil(6.5 * m)), porMinutoMin: porMinuto };
}
/** Banca 13: substantivos abstratos que o juiz recusa (a imagem não MOSTRA a coisa); só passam como metáfora concreta declarada. */
const ABSTRATOS = /^(pais|clima|tempo|candidato|partido|crise|confianca|lideranca|resultado|protocolo|seguranca|duvida|saude|venda|vendas|exclusao|convicção|convicao|negocio|politica|economia|educacao|futuro|sucesso|experiencia|programa|projeto|momento|jeito|forma|coisa|ideia|motivo|problema)$/;
/** Tipos de momento que uma imagem NÃO pode cobrir (a alternância do render atrasa a imagem, mas o roteiro já não propõe o choque). */
const PROTEGIDOS = new Set(["gancho", "cta", "entidade", "item", "numero", "data_hora"]);

export interface MomentoBase { palavra_indice: number; tipo: string; texto?: string; simbolo?: string; imagem?: { fonte: string; consulta?: string; cena?: string } | null; duracao_s?: number; porque?: string; [k: string]: unknown }
export interface ImagemDoDelta { palavra_indice: number; substantivo: string; fonte: (typeof FONTES_DO_DELTA)[number]; consulta: string; consulta2?: string; cena: string; duracao_s: number; porque: string; metafora?: boolean; substitui?: number }
export interface TrilhaDoDelta { palavra_indice: number; itens: string[]; icones: Icone[]; substitui: number[]; porque: string }
export interface ImpactoDoDelta { palavra_indice: number; escala: number; porque: string }
export interface Delta { imagens: ImagemDoDelta[]; trilhas: TrilhaDoDelta[]; impactos: ImpactoDoDelta[]; sem_imagem_porque?: string }
export interface RecusaDoDelta { tipo: string; palavra_indice?: number; motivo: string }

const limpa = (t: unknown) => (typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "");
const tempoDe = (palavras: readonly PalavraFinal[], indice: number) => palavras.find((p) => p.indice === indice)?.ini_ms;
const janela = (palavras: readonly PalavraFinal[], m: { palavra_indice: number; duracao_s?: number }, padraoS = 1.6): [number, number] | null => {
  const t = tempoDe(palavras, m.palavra_indice);
  return t === undefined ? null : [t, t + (m.duracao_s ?? padraoS) * 1000];
};
const bate = (a: [number, number], b: [number, number]) => a[0] < b[1] && a[1] > b[0];

/** Lê e confere o delta do modelo. Cada item recusado vira uma recusa com o motivo (nada é descartado em silêncio). */
export function lerDelta(texto: string, palavras: readonly PalavraFinal[], momentos: readonly MomentoBase[], op: { fimGanchoMs: number; duracaoFinalMs?: number; /** Banca 13: vídeo sem faixa para o elemento da entidade (rosto no quadro): a imagem cheia curta pode cobrir o momento da entidade. */ liberarEntidades?: boolean }): { delta: Delta; recusas: RecusaDoDelta[] } {
  const recusas: RecusaDoDelta[] = [];
  let bruto: Record<string, unknown> = {};
  try { bruto = extrairJson(texto) as Record<string, unknown>; } catch { recusas.push({ tipo: "delta", motivo: "json_invalido" }); }
  const delta: Delta = { imagens: [], trilhas: [], impactos: [] };
  const protegidas: [number, number][] = [];
  for (const m of momentos) if (PROTEGIDOS.has(m.tipo) && !(op.liberarEntidades && m.tipo === "entidade")) { const j = janela(palavras, m, m.tipo === "gancho" ? 3 : 1.8); if (j) protegidas.push(j); }
  const ocupadas: [number, number][] = [];
  const lista = (k: string) => (Array.isArray(bruto[k]) ? (bruto[k] as Record<string, unknown>[]) : []);
  for (const x of lista("imagens")) {
    const idx = Number.isInteger(x?.palavra_indice) ? (x.palavra_indice as number) : -1;
    const nao = (motivo: string) => void recusas.push({ tipo: "imagem", palavra_indice: idx, motivo });
    const w = palavras.find((p) => p.indice === idx);
    if (!w) { nao("palavra_fora"); continue; }
    const subst = limpa(x.substantivo);
    const pos = subst ? acharTrecho(subst, palavras, palavras.findIndex((p) => p.indice === idx), 4) : null;
    if (pos === null) { nao("substantivo_fora_da_fala"); continue; }
    if (ABSTRATOS.test(subst.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()) && !x.metafora) { nao("substantivo_abstrato_nao_se_filma"); continue; }
    const fonte = FONTES_DO_DELTA.find((f) => f === x.fonte);
    if (!fonte) { nao("fonte_desconhecida"); continue; }
    const consulta = limpa(x.consulta).toLowerCase().split(/\s+/).slice(0, 4).join(" ");
    const cena = limpa(x.cena).slice(0, 300);
    if (!consulta || cena.length < 12) { nao("sem_consulta_ou_cena"); continue; }
    const duracao_s = Math.min(2.2, Math.max(0.7, Number(x.duracao_s) || 1.6));
    const ini = palavras[pos].ini_ms;
    if (ini < op.fimGanchoMs) { nao("no_gancho"); continue; }
    const j: [number, number] = [ini, ini + duracao_s * 1000];
    if (protegidas.some((p) => bate(j, p))) { nao("cobre_cta_gancho_ou_elemento_principal"); continue; }
    if (ocupadas.some((p) => bate([j[0] - 800, j[1] + 800], p))) { nao("colada_em_outra_imagem"); continue; }
    ocupadas.push(j);
    const metafora = x.metafora === true;
    const substitui = Number.isInteger(x.substitui) ? (x.substitui as number) : undefined;
    delta.imagens.push({ palavra_indice: palavras[pos].indice, substantivo: subst, fonte, consulta, ...(limpa(x.consulta2) ? { consulta2: limpa(x.consulta2).toLowerCase().split(/\s+/).slice(0, 4).join(" ") } : {}), cena, duracao_s: metafora ? Math.min(2, duracao_s) : duracao_s, porque: limpa(x.porque).slice(0, 200), ...(metafora ? { metafora: true } : {}), ...(substitui !== undefined ? { substitui } : {}) });
  }
  const cota = cotaDeImagens(op.duracaoFinalMs);
  if (delta.imagens.length > cota.max) {
    for (const x of delta.imagens.slice(cota.max)) recusas.push({ tipo: "imagem", palavra_indice: x.palavra_indice, motivo: "acima_da_cota" });
    delta.imagens = delta.imagens.slice(0, cota.max);
  }
  for (const x of lista("trilhas")) {
    const idx = Number.isInteger(x?.palavra_indice) ? (x.palavra_indice as number) : -1;
    const nao = (motivo: string) => void recusas.push({ tipo: "trilha", palavra_indice: idx, motivo });
    const itens = (Array.isArray(x.itens) ? x.itens : []).map(limpa);
    const icones = (Array.isArray(x.icones) ? x.icones : []) as string[];
    if (itens.length !== 3 || icones.length !== 3) { nao("precisa_de_3_itens_e_3_icones"); continue; }
    if (icones.some((i) => !(ICONES as readonly string[]).includes(i))) { nao("icone_desconhecido"); continue; }
    if (itens.some((i) => !i || i.length > 13 || i.split(" ").length > 2)) { nao("item_comprido"); continue; }
    const pos = itens.map((i) => acharTrecho(i, palavras, palavras.findIndex((p) => p.indice === idx), palavras.length));
    if (pos.some((p) => p === null) || (pos as number[]).some((p, k, a) => k > 0 && p <= a[k - 1])) { nao("itens_fora_da_fala_ou_da_ordem"); continue; }
    const substitui = (Array.isArray(x.substitui) ? x.substitui : []).filter((n): n is number => Number.isInteger(n));
    if (substitui.length < 2) { nao("trilha_tem_de_substituir_2_ou_mais_elementos"); continue; }
    delta.trilhas.push({ palavra_indice: palavras[(pos as number[])[0]].indice, itens, icones: icones as Icone[], substitui, porque: limpa(x.porque).slice(0, 200) });
  }
  for (const x of lista("impactos")) {
    const idx = Number.isInteger(x?.palavra_indice) ? (x.palavra_indice as number) : -1;
    const w = palavras.find((p) => p.indice === idx);
    if (!w) { recusas.push({ tipo: "impacto", palavra_indice: idx, motivo: "palavra_fora" }); continue; }
    delta.impactos.push({ palavra_indice: idx, escala: Math.min(5, Math.max(2, Number(x.escala) || 2.4)), porque: limpa(x.porque).slice(0, 160) });
  }
  if (limpa(bruto.sem_imagem_porque)) delta.sem_imagem_porque = limpa(bruto.sem_imagem_porque).slice(0, 300);
  return { delta, recusas };
}

export interface MesclaDoDelta { momentos: MomentoBase[]; removidos: { indice: number; tipo: string; texto?: string; motivo: string }[]; violacoes: string[]; cota: { imagens: number; metaforas: number; ok: boolean } }

/** Mescla o delta nos momentos do roteiro: a metáfora e a trilha REMOVEM os elementos que substituem; as imagens entram nas janelas livres. Elementos nunca sobem. */
export function mesclarDelta(momentos: readonly MomentoBase[], delta: Delta, palavras: readonly PalavraFinal[], duracaoMs?: number): MesclaDoDelta {
  const removidos: MesclaDoDelta["removidos"] = [];
  const sai = new Set<number>();
  const violacoes: string[] = [];
  const novos: MomentoBase[] = [];
  const elementos = (ms: readonly MomentoBase[]) => ms.filter((m) => !["gancho", "prova", "nada", "imagem"].includes(m.tipo)).length;
  for (const im of delta.imagens) {
    if (im.substitui !== undefined) {
      const alvo = momentos[im.substitui];
      if (alvo && ["abstrato", "enfase"].includes(alvo.tipo)) { sai.add(im.substitui); removidos.push({ indice: im.substitui, tipo: alvo.tipo, ...(alvo.texto ? { texto: alvo.texto } : {}), motivo: "metáfora concreta no lugar do símbolo" }); }
      else violacoes.push(`metáfora ${im.palavra_indice}: o momento que ela diz substituir (${im.substitui}) não é abstrato nem ênfase`);
    }
    novos.push({ palavra_indice: im.palavra_indice, tipo: "imagem", beat: "explicacao", texto: im.substantivo, imagem: { fonte: im.fonte, consulta: im.consulta, cena: im.cena }, duracao_s: im.duracao_s, ganho: "clareza", porque: im.porque, ...(im.consulta2 ? { consulta2: im.consulta2 } : {}), ...(im.metafora ? { metafora: true } : {}) });
  }
  for (const tr of delta.trilhas) {
    const alvos = tr.substitui.filter((i) => momentos[i] && ["item", "enfase", "abstrato"].includes(momentos[i].tipo));
    if (alvos.length < 2) { violacoes.push(`trilha ${tr.palavra_indice}: só substitui ${alvos.length} elemento(s)`); continue; }
    for (const i of alvos) { sai.add(i); removidos.push({ indice: i, tipo: momentos[i].tipo, ...(momentos[i].texto ? { texto: momentos[i].texto } : {}), motivo: "trilha de 3 ícones no lugar" }); }
    novos.push({ palavra_indice: tr.palavra_indice, tipo: "trilha", beat: "explicacao", itens: tr.itens, icones: tr.icones, duracao_s: 2.4, ganho: "clareza", porque: tr.porque });
  }
  // momentos "nada" que a imagem cobre saem (a imagem é o movimento daquele trecho)
  const finais: MomentoBase[] = [];
  momentos.forEach((m, i) => { if (!sai.has(i)) finais.push(m); });
  for (const n of novos) finais.push(n);
  finais.sort((a, b) => (tempoDe(palavras, a.palavra_indice) ?? 0) - (tempoDe(palavras, b.palavra_indice) ?? 0));
  const antes = elementos(momentos);
  const depois = elementos(finais.filter((m) => m.tipo !== "trilha")) + finais.filter((m) => m.tipo === "trilha").length;
  if (depois > antes) violacoes.push(`os elementos subiram (${antes} → ${depois}): só imagens podem somar`);
  const imagens = finais.filter((m) => m.tipo === "imagem").length;
  const metaforas = finais.filter((m) => m.metafora === true).length;
  const cota = cotaDeImagens(duracaoMs);
  const ok = imagens >= cota.min && imagens <= cota.max;
  return { momentos: finais, removidos, violacoes, cota: { imagens, metaforas, ok } };
}

/** As janelas (s) que uma imagem não pode cobrir: o gancho e os momentos protegidos (CTA, entidade, item, número, data), com o nome, para o modelo ver o que evitar. */
export function janelasProtegidas(palavras: readonly PalavraFinal[], momentos: readonly MomentoBase[]): { de_s: number; ate_s: number; tipo: string; texto?: string }[] {
  const out: { de_s: number; ate_s: number; tipo: string; texto?: string }[] = [];
  for (const m of momentos) {
    if (!PROTEGIDOS.has(m.tipo)) continue;
    const j = janela(palavras, m, m.tipo === "gancho" ? 3 : 1.8);
    if (j) out.push({ de_s: Math.round(j[0] / 100) / 10, ate_s: Math.round(j[1] / 100) / 10, tipo: m.tipo, ...(m.texto ? { texto: m.texto } : {}) });
  }
  return out;
}

/** O pedido ao modelo: só o delta, com as regras do Bruno (banca 11 e funil de imagens). */
export function promptDoDelta(op: { palavras: readonly PalavraFinal[]; momentos: readonly MomentoBase[]; fimGanchoMs: number; duracaoFinalMs: number; temAcervo: boolean; /** 2ª rodada: o que o código aceitou e recusou na 1ª. */ rodada2?: { aceitas: { palavra_indice: number; substantivo: string; fonte: string; consulta: string; consulta2?: string; cena: string; duracao_s: number; porque: string }[]; recusas: { palavra: string; palavra_indice: number; motivo: string }[]; faltam: number }; /** Banca 13: instruções extras (só objetos concretos, mix de fontes, entidades). */ extra?: string }): string {
  const base = promptDaRodada1(op);
  if (!op.rodada2) return op.extra ? `${base}\n\n${op.extra}` : base;
  const r = op.rodada2;
  const janelas = janelasProtegidas(op.palavras, op.momentos).map((j) => `${j.de_s} s a ${j.ate_s} s (${j.tipo}${j.texto ? ` “${j.texto}”` : ""})`).join("; ");
  return `${base}

2ª RODADA. Na 1ª rodada o código ACEITOU estas imagens (repita-as em "imagens", iguais, e acrescente as novas): ${JSON.stringify(r.aceitas)}.
E RECUSOU estas, com o motivo: ${r.recusas.map((x) => `[${x.palavra_indice}] “${x.palavra}”: ${x.motivo === "cobre_cta_gancho_ou_elemento_principal" ? "cobria CTA, gancho, entidade, item ou número" : x.motivo === "colada_em_outra_imagem" ? "ficava a menos de 0,8 s de outra imagem" : x.motivo}`).join("; ") || "nenhuma"}.
Faltam pelo menos ${r.faltam} imagem(ns) para chegar à cota. Janelas PROIBIDAS (a imagem não pode começar nem passar por elas): ${janelas}. Procure OUTROS substantivos concretos e filmáveis da fala, fora dessas janelas, a pelo menos 0,8 s das imagens já aceitas (some a duração delas ao início); a imagem pode ser curta (0,7 a 1,2 s) para caber entre dois momentos protegidos. Não repita uma recusada no mesmo lugar. Se de verdade não houver, devolva só as aceitas e "sem_imagem_porque" explicando.${op.extra ? `\n\n${op.extra}` : ""}`;
}

function promptDaRodada1(op: { palavras: readonly PalavraFinal[]; momentos: readonly MomentoBase[]; fimGanchoMs: number; duracaoFinalMs: number; temAcervo: boolean }): string {
  const fala = op.palavras.map((w) => `[${w.indice}] ${w.texto} (${(w.ini_ms / 1000).toFixed(1)} s)`).join("\n");
  const roteiro = op.momentos.map((m, i) => `${i}: [${m.palavra_indice}] ${m.tipo}${m.texto ? ` “${m.texto}”` : ""}${m.simbolo ? ` símbolo ${m.simbolo}` : ""}${m.imagem ? ` imagem ${m.imagem.fonte}` : ""}`).join("\n");
  return `Você é o editor de um Reels vertical de uma pessoa falando para a câmera. O roteiro abaixo foi APROVADO; você propõe só um DELTA, sem mexer no que já está certo (CTA, gancho nos 2 primeiros segundos, entidades, itens, números, o rosto livre).
LIBERADO PELO DONO: (a) entre ${cotaDeImagens(op.duracaoFinalMs).min} e ${cotaDeImagens(op.duracaoFinalMs).max} IMAGENS neste vídeo (os virais têm pelo menos 3,5 por minuto; sem acervo do founder use recorte_do_proprio_video, Pixabay e IA literal). Todo substantivo concreto e FILMÁVEL dito na fala (objeto, lugar, ação com as mãos) ganha imagem NA PALAVRA, mesmo que a legenda já o diga. Isso vale só para imagens: o número de elementos NÃO sobe.
(b) METÁFORA CONCRETA: no lugar de um símbolo abstrato (momento "abstrato" ou "enfase" listado abaixo) você pode propor uma imagem concreta de 0,7 a 2 s com "metafora": true e "substitui": o número do momento que ela troca. A metáfora é uma COISA visível (chuva na janela para tristeza; porta para recomeço), nunca um conceito escrito.
(c) TRILHA: se a fala lista 3 itens curtos (1 ou 2 palavras cada, do que ela disse, na ordem), proponha 1 trilha de 3 ícones com seta entre eles ("itens", "icones" da lista: ${ICONES.join(", ")}, e "substitui": os números de 2 ou mais momentos do roteiro que ela troca). Sem lista de 3, nenhuma trilha.
(d) FRASES DE IMPACTO DA LEGENDA: 1 a 4 palavras da fala (substantivo ou verbo forte, com 4 letras ou mais, nunca no gancho, espaçadas por pelo menos 10 s). O código monta a frase com essa palavra e as seguintes (até 3 palavras, 0,8 a 1,2 s), em OUTRA camada e altura, de 1,5 a 2,7 vezes a legenda, e a legenda comum continua rodando com o grifo. Dê "escala" de 2 a 2,7. A última palavra do vídeo já é impacto por regra do código.
FONTES, nesta ordem de preferência: ${op.temAcervo ? "founder (o acervo existe), " : ""}recorte_do_proprio_video (a pessoa segura ou mostra o objeto), print_real (produto, venda, interface), pixabay_clipe, pixabay_foto, ia. O código faz a queda: se a fonte não tiver material, tenta outra consulta no banco e, por fim, IA literal sem rosto. Para cada imagem dê "consulta" (inglês, 2 a 4 palavras, só o objeto/lugar/ação) e "consulta2" (outro ângulo do MESMO substantivo) e "cena" (inglês, fotográfica, SEM pessoa de frente: mãos, costas, objeto ou lugar; sem texto, sem logo, sem símbolo de outro país; é um vídeo do Brasil).
REGRAS: "substantivo" é copiado da fala; "palavra_indice" é o índice da palavra dele; a imagem não pode cobrir CTA, entidade, item, número nem os ${(op.fimGanchoMs / 1000).toFixed(1)} s do gancho; duas imagens não ficam coladas (mínimo de 0,8 s entre elas); "duracao_s" de 0,7 a 2,2. Nada que a fala não diga. Se NÃO houver nenhum substantivo filmável honesto, devolva "imagens": [] e "sem_imagem_porque" com o motivo.
FALA (${(op.duracaoFinalMs / 1000).toFixed(0)} s):
${fala}
ROTEIRO APROVADO (número: [palavra] tipo):
${roteiro}
Responda só com JSON: {"imagens":[{"palavra_indice":0,"substantivo":"...","fonte":"pixabay_clipe","consulta":"...","consulta2":"...","cena":"...","duracao_s":1.6,"porque":"...","metafora":false,"substitui":null}],"trilhas":[],"impactos":[{"palavra_indice":0,"escala":4,"porque":"..."}],"sem_imagem_porque":""}`;
}
