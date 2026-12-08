// Rodada 22, banca 13 (auditoria: "numerou só alguns livros"): a lista falada vem do TEXTO da fala, item por item, cada um no instante em que o título é dito; a capa lida por visão só COMPLETA o título
// em quadros tirados nesses instantes (nunca cria item e nunca vale mais que a fala). O modelo entra por quem chama (Haiku, ~US$ 0,003 por vídeo); o código confere tudo. Puro.
import { extrairJson } from "@/lib/engine/schema";
import type { PalavraFinal } from "../legenda";
import type { ItemDaEnumeracao } from "./enumeracao";

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const MAX_ITENS = 7;
const MAX_PALAVRAS_DO_TITULO = 7;
const LIGACAO_INICIAL = new Set(["de", "da", "do", "das", "dos", "o", "a", "os", "as", "um", "uma", "e", "em", "no", "na"]);

export function promptDoMapaDeItens(fala: PalavraFinal[]): string {
  const texto = fala.map((p) => `${p.indice}:${p.texto}`).join(" ");
  return `Abaixo está a transcrição de um vídeo, cada palavra com seu número (indice:palavra). Se a pessoa ENUMERA coisas faladas uma a uma (livros, produtos, condições, passos, nomes), liste TODAS, na ordem em que são ditas.
Regras duras:
- Cada item é um trecho de 1 a ${MAX_PALAVRAS_DO_TITULO} palavras COPIADO da transcrição, o nome do item (ex.: o título do livro como foi dito), sem o encaixe ("tem esse que é").
- "indice" é o número da PRIMEIRA palavra do item na transcrição.
- Só itens que a pessoa de fato nomeia; nunca invente título, autor ou número. Se ela diz "esse aqui" sem nomear, não é item.
- Se não há enumeração de 3 ou mais itens, responda {"itens":[]}.
Responda só com JSON: {"itens":[{"indice":0,"texto":"..."}]}
TRANSCRIÇÃO: ${texto.slice(0, 6000)}`;
}

/** Lê a resposta do modelo e confere: o trecho existe na fala a partir do índice dado, os índices crescem, sem item repetido; 3 a ${MAX_ITENS} itens ou nada. */
export function lerMapaDeItens(resposta: string, fala: readonly PalavraFinal[]): { itens: ItemDaEnumeracao[]; recusados: { texto: string; motivo: string }[] } {
  const recusados: { texto: string; motivo: string }[] = [];
  let bruto: { itens?: unknown } = {};
  try { bruto = extrairJson(resposta) as { itens?: unknown }; } catch { return { itens: [], recusados: [{ texto: "", motivo: "json inválido" }] }; }
  const porIndice = new Map(fala.map((p, k) => [p.indice, k]));
  const itens: ItemDaEnumeracao[] = [];
  const vistos = new Set<string>();
  let ultimo = -1;
  for (const x of (Array.isArray(bruto.itens) ? bruto.itens : []) as Record<string, unknown>[]) {
    const texto = typeof x?.texto === "string" ? x.texto.trim().replace(/\s+/g, " ") : "";
    const indice = typeof x?.indice === "number" ? x.indice : -1;
    const nao = (motivo: string) => void recusados.push({ texto, motivo });
    const k = porIndice.get(indice);
    if (!texto || k === undefined) { nao("índice fora da fala"); continue; }
    const ps = texto.split(/\s+/);
    if (ps.length > MAX_PALAVRAS_DO_TITULO || texto.length > 48) { nao("título longo demais"); continue; }
    // o trecho tem de aparecer na fala logo a partir do índice (até 3 palavras de folga para o encaixe)
    const alvo = ps.map(norm);
    let achou = -1;
    // o modelo erra o índice por poucas palavras: procura o trecho de 2 palavras antes a 10 depois, o mais perto
    for (const d of [0, 1, -1, 2, -2, 3, 4, 5, 6, 7, 8, 9, 10]) if (achou < 0 && k + d >= 0 && alvo.every((w, i) => fala[k + d + i] && norm(fala[k + d + i].texto) === w)) achou = k + d;
    if (achou < 0) { nao("o trecho não está na fala nesse ponto (título inventado)"); continue; }
    if (achou <= ultimo) { nao("fora de ordem"); continue; }
    const chave = alvo.join("");
    if (vistos.has(chave)) { nao("repetido"); continue; }
    vistos.add(chave); ultimo = achou;
    // sem ligação na frente ("de empreendedorismo" -> "empreendedorismo"): o item nasce na primeira palavra de conteúdo
    let corte = 0;
    while (corte < ps.length - 1 && LIGACAO_INICIAL.has(norm(ps[corte]))) corte++;
    itens.push({ palavra_indice: fala[achou + corte].indice, texto: ps.slice(corte).join(" "), numero: 0 });
  }
  const bons = itens.slice(0, MAX_ITENS).map((x, i) => ({ ...x, numero: i + 1 }));
  return { itens: bons.length >= 3 ? bons : [], recusados };
}

/** Os instantes (relógio do vídeo final) em que vale ler a capa de cada item: quando o título é dito e logo depois (a pessoa mostra o livro ao falar dele), sem passar para o item seguinte. */
export function instantesDeCapa(itens: readonly ItemDaEnumeracao[], fala: readonly PalavraFinal[], duracaoMs: number): { palavra_indice: number; t_ms: number[] }[] {
  const por = new Map(fala.map((p) => [p.indice, p]));
  return itens.map((it, i) => {
    const ini = por.get(it.palavra_indice)?.ini_ms ?? 0;
    const prox = itens[i + 1] ? (por.get(itens[i + 1].palavra_indice)?.ini_ms ?? duracaoMs) : duracaoMs;
    const fim = Math.min(prox - 100, ini + 3000, duracaoMs - 300);
    // o livro aparece e some rápido: um quadro a cada 300 ms (até 10 por item) em vez de 4
    const t_ms = [0, 300, 600, 900, 1200, 1500, 1800, 2100, 2400, 2700].map((d) => ini + d).filter((t) => t <= fim);
    return { palavra_indice: it.palavra_indice, t_ms: t_ms.length ? t_ms : [Math.max(0, ini)] };
  });
}

export interface CapaLida { t_ms: number; titulo: string; autor: string }

/** Capa lida em caixa alta ou mista ("DIÁRIO de um BANANA") vira Título Normal ("Diário de um Banana"): mais estreito e legível no cartão. */
export function normalizaTitulo(t: string): string {
  const ps = t.trim().replace(/\s+/g, " ").split(" ");
  const maiusculas = ps.filter((w) => w.length > 1 && w === w.toUpperCase() && /[A-ZÀ-Ú]/.test(w)).length;
  if (!maiusculas) return ps.join(" ");
  const lig = new Set(["de", "da", "do", "das", "dos", "e", "um", "uma", "o", "a", "os", "as", "em", "no", "na", "para", "com"]);
  return ps.map((w, i) => { const l = w.toLowerCase(); return i > 0 && lig.has(l) ? l : l.charAt(0).toUpperCase() + l.slice(1); }).join(" ");
}
const tokens = (t: string) => new Set(t.split(/\s+/).map(norm).filter((w) => w.length >= 3));
/** A capa só COMPLETA o título falado quando os dois dizem a mesma coisa (metade ou mais das palavras do falado está na capa); a fala vale sempre, e capa sem item falado é descartada. */
export function completarComCapas(itens: readonly ItemDaEnumeracao[], capas: readonly CapaLida[]): { itens: ItemDaEnumeracao[]; usadas: { item: string; capa: string }[]; descartadas: string[]; confirmados: number[] } {
  const confirmados: number[] = [];
  const usadas: { item: string; capa: string }[] = [];
  const emUso = new Set<number>();
  const out = itens.map((it) => {
    const falado = tokens(it.texto);
    if (!falado.size) return it;
    let melhor = -1, nota = 0;
    capas.forEach((c, k) => {
      if (emUso.has(k)) return;
      const t = tokens(c.titulo);
      const comum = [...falado].filter((w) => t.has(w)).length;
      const n = comum / falado.size;
      if (n >= 0.5 && n > nota) { nota = n; melhor = k; }
    });
    if (melhor < 0) return it;
    emUso.add(melhor);
    const titulo = normalizaTitulo(capas[melhor].titulo);
    if (titulo.length > 28 || titulo.length < it.texto.length) { confirmados.push(it.palavra_indice); return it; } // título de capa longo demais para o cartão: fica o falado (a capa o CONFIRMA)
    usadas.push({ item: it.texto, capa: titulo });
    confirmados.push(it.palavra_indice);
    return { ...it, texto: titulo };
  });
  return { itens: out, usadas, descartadas: capas.filter((_, k) => !emUso.has(k)).map((c) => c.titulo), confirmados };
}

/** Vocabulário para a transcrição (Whisper `termos`): títulos já lidos nas capas e o nome da marca, para o modelo não trocar "o Hobbit" por "o velho de vestidor". */
export function termosParaTranscricao(op: { capas?: readonly CapaLida[]; marca?: string; produto?: string }): string[] {
  const t = [...(op.capas ?? []).flatMap((c) => [c.titulo, c.autor]), op.marca ?? "", op.produto ?? ""].map((x) => x.trim()).filter((x) => x.length >= 3);
  return [...new Set(t)].slice(0, 20);
}

/**
 * v3 (auditoria: o ASR ouviu "velho de vestidor" para "O jeito Warren Buffett de investir"): quando a MESMA capa é lida em 2 ou mais quadros dos instantes do item e o título dela não tem nada em comum com o
 * que o ASR ouviu (menos de 1/3 das palavras), o que está na tela vale mais que o ASR e o item passa a ter o título da capa. Se a capa não repete ou combina com a fala, fica a fala.
 */
export function corrigirPelaCapa(itens: readonly ItemDaEnumeracao[], instantes: readonly { palavra_indice: number; t_ms: number[] }[], capas: readonly CapaLida[]): { itens: ItemDaEnumeracao[]; trocados: { falado: string; capa: string }[]; confirmados: number[] } {
  const confirmados: number[] = [];
  const trocados: { falado: string; capa: string }[] = [];
  const out = itens.map((it) => {
    const inst = instantes.find((x) => x.palavra_indice === it.palavra_indice);
    if (!inst) return it;
    const ini = Math.min(...inst.t_ms) - 300, fim = Math.max(...inst.t_ms) + 300;
    const lidas = capas.filter((c) => c.t_ms >= ini && c.t_ms <= fim);
    const contagem = new Map<string, { n: number; titulo: string }>();
    for (const c of lidas) { const k = norm(c.titulo); const v = contagem.get(k) ?? { n: 0, titulo: c.titulo.trim().replace(/\s+/g, " ") }; v.n++; contagem.set(k, v); }
    const melhor = [...contagem.values()].sort((a, b) => b.n - a.n)[0];
    if (!melhor || melhor.n < 2) return it;
    const falado = tokens(it.texto), capaT = tokens(melhor.titulo);
    const comum = [...falado].filter((w) => capaT.has(w)).length;
    if (falado.size && comum / falado.size >= 1 / 3) return it;
    trocados.push({ falado: it.texto, capa: normalizaTitulo(melhor.titulo) });
    confirmados.push(it.palavra_indice);
    return { ...it, texto: normalizaTitulo(melhor.titulo) };
  });
  return { itens: out, trocados, confirmados };
}

/**
 * v3.2 (auditoria: o item falso "02 chinês" deslocava a lista): em vídeo de livros (as capas foram lidas), só entra item que a CAPA confirmou; sem capa lida o item não vale, mesmo dito. Prefere lista menor e certa: com 2 itens
 * confirmados a lista tem 2; com 1 ou nenhum, não há lista numerada (a fala segue sem item). Sem leitura de capas nenhuma (o vídeo não é de livros), os itens ditos valem como estão.
 */
export function soConfirmadosPelaCapa(itens: readonly ItemDaEnumeracao[], confirmados: readonly number[], capasLidas: number): { itens: ItemDaEnumeracao[]; barrados: string[]; indicesBarrados: number[] } {
  if (capasLidas === 0) return { itens: [...itens], barrados: [], indicesBarrados: [] };
  const ok = itens.filter((i) => confirmados.includes(i.palavra_indice));
  const barrados = itens.filter((i) => !confirmados.includes(i.palavra_indice)).map((i) => i.texto);
  const lista = ok.length >= 2;
  return { itens: lista ? ok.map((x, k) => ({ ...x, numero: k + 1 })) : [], barrados: lista ? barrados : itens.map((i) => i.texto), indicesBarrados: (lista ? itens.filter((i) => !confirmados.includes(i.palavra_indice)) : itens).map((i) => i.palavra_indice) };
}
