import { z } from "zod";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";

// Notas do Bruno em posts já gerados (/admin/notas): os rótulos que calibram o juiz automático da frente de qualidade
// (meta: "aprovaria sem editar" >= 80%). O estoque fica em data/qualidade/amostra-notas.json, montado por
// scripts/montar-amostra-notas.ts sem gastar API. A tela nunca recebe de onde o post veio nem a nota da banca.

/** Primeira leva da tela; depois, "Mais 15" de cada vez até acabar o estoque. */
export const LOTE_INICIAL = 30;
export const LOTE_MAIS = 15;
/** Parte de cada leva que é post fraco de controle (o juiz também precisa aprender o que o Bruno recusaria). */
export const FRACAO_CONTROLE = 0.2;

export const APROVARIA = ["sim", "pouco", "refaria"] as const;
export type Aprovaria = (typeof APROVARIA)[number];
export const ROTULO_APROVARIA: Record<Aprovaria, string> = { sim: "Sim", pouco: "Editaria pouco", refaria: "Refaria" };

/** Os critérios de 1 a 5, na ordem da tela. */
export const CRITERIOS = ["gancho", "salvaria", "mandaria", "voz"] as const;
export type Criterio = (typeof CRITERIOS)[number];
export const ROTULO_CRITERIO: Record<Criterio, string> = {
  gancho: "Gancho",
  salvaria: "Salvaria",
  mandaria: "Mandaria para alguém",
  voz: "Voz do founder",
};

/** O que a arte precisa para ser desenhada por /api/render (o mesmo ?d= do estúdio) ou mostrada pronta. */
export interface ArteNota {
  /** "demo": a rota acha o post pelo id (e as artes prontas em public/). "ia": vai com os dados na URL. */
  origem: "demo" | "ia";
  post: Pick<PostGerado, "id" | "rede_principal" | "formato" | "template" | "gancho" | "slides" | "hashtags" | "padrao_inspirador" | "por_que"> &
    Pick<PostGerado, "destaque" | "imagem" | "imagens">;
  brand: {
    nome: string;
    dominio: string;
    url: string;
    logo: string | null;
    handles: Record<string, string | undefined>;
    paleta: { primaria: string; secundaria: string; destaque: string; fundo: string; texto: string };
    fontes: { titulo: string; corpo: string };
  };
  /**
   * Fundo da capa (retrato do founder ou capa ilustrativa por IA, amostra r8b): "r2:<caminho>" no arquivo, que a rota
   * admin troca por um link assinado curto antes de mandar para a tela; a tela passa como ?foto= ao /api/render.
   */
  foto?: string;
}

export type RoteiroNota = Pick<RoteiroVideo, "titulo" | "duracao_seg" | "gancho" | "gancho_tela" | "cenas" | "chamada_final" | "legenda" | "dica_gravacao">;

/** Um post do estoque como a tela mostra: só o que o founder veria. */
export interface ItemNota {
  id: string;
  tipo: "post" | "roteiro";
  nicho: string;
  marca: string;
  rede: string;
  formato: string;
  post?: { gancho: string; slides: { titulo: string; texto: string }[]; legenda: string; hashtags: string[] };
  arte?: ArteNota;
  roteiro?: RoteiroNota;
}

/** De onde o item veio e quão forte ele parecia. Fica no arquivo e na exportação, nunca na tela. */
export interface FonteNota {
  origem: string;
  forca: number;
  controle: boolean;
}

export interface AmostraNotas {
  versao: string;
  criado_em: string;
  descricao: string;
  /** Na ordem da tela: 30 primeiros, depois levas de 15, cada leva com ~20% de controle espalhado. */
  itens: ItemNota[];
  fontes: Record<string, FonteNota>;
}

const nota1a5 = z.number().int().min(1).max(5);

/** O que a tela manda para gravar uma nota. */
export const notaSchema = z.object({
  versao: z.string().min(1).max(60),
  item_id: z.string().regex(/^[a-z0-9-]{3,40}$/),
  quem: z.string().trim().min(1).max(60),
  aprovaria: z.enum(APROVARIA),
  nota: z.number().int().min(0).max(10),
  gancho: nota1a5,
  salvaria: nota1a5,
  mandaria: nota1a5,
  voz: nota1a5,
  mudaria: z.string().trim().max(600).optional().default(""),
});
export type NotaEntrada = z.infer<typeof notaSchema>;

/** Uma nota gravada (tabela notas_posts ou o arquivo local). */
export interface NotaGravada extends NotaEntrada {
  exemplo_ouro: boolean;
  criado_em: string;
  atualizado_em: string;
}

/** Os itens da tela: só os visíveis, até `ate` (no mínimo a primeira leva, no máximo o estoque). */
export function itensAte(amostra: AmostraNotas, ate: number): ItemNota[] {
  return amostra.itens.slice(0, limiteDaTela(ate, amostra.itens.length));
}

export function limiteDaTela(ate: number, total: number): number {
  const n = Number.isFinite(ate) ? Math.trunc(ate) : LOTE_INICIAL;
  return Math.max(Math.min(LOTE_INICIAL, total), Math.min(total, n));
}

/**
 * Até onde a tela abre ao voltar: a primeira leva, ou as levas de 15 que cobrem o último item com nota (quem já
 * pediu "Mais 15" e deu nota volta com a leva aberta).
 */
export function ateParaRetomar(amostra: Pick<AmostraNotas, "itens">, comNota: Iterable<string>): number {
  const pos = new Map(amostra.itens.map((it, i) => [it.id, i]));
  let ultimo = -1;
  for (const id of comNota) ultimo = Math.max(ultimo, pos.get(id) ?? -1);
  const total = amostra.itens.length;
  if (ultimo < LOTE_INICIAL) return Math.min(LOTE_INICIAL, total);
  return Math.min(total, LOTE_INICIAL + Math.ceil((ultimo + 1 - LOTE_INICIAL) / LOTE_MAIS) * LOTE_MAIS);
}

/** Primeiro item sem nota a partir do começo; se todos têm, o último. */
export function primeiroPendente(itens: Pick<ItemNota, "id">[], comNota: Set<string>): number {
  const i = itens.findIndex((it) => !comNota.has(it.id));
  return i === -1 ? Math.max(0, itens.length - 1) : i;
}

// ---------- Montagem do estoque (usada pelo script; pura para dar para testar) ----------

export interface Candidato {
  item: ItemNota;
  fonte: FonteNota;
}

/** Gerador pseudoaleatório com semente (mulberry32): a mesma semente monta sempre a mesma ordem. */
export function sorteador(semente: string): () => number {
  let h = 1779033703 ^ semente.length;
  for (let i = 0; i < semente.length; i++) {
    h = Math.imul(h ^ semente.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Do mais forte para o mais fraco, sem repetir nicho, marca, formato e tipo em sequência: cada escolha desconta quem
 * se parece com os últimos que saíram.
 */
export function ordenarVariado(lista: Candidato[]): Candidato[] {
  const resto = [...lista];
  const saida: Candidato[] = [];
  const usosDaMarca = new Map<string, number>();
  while (resto.length) {
    const ult5 = saida.slice(-5).map((c) => c.item);
    const ult8 = saida.slice(-8).map((c) => c.item);
    const ult = ult5.slice(-3);
    let melhor = 0;
    let melhorValor = -Infinity;
    resto.forEach((c, i) => {
      const it = c.item;
      let v = c.fonte.forca;
      if (ult.slice(-2).some((u) => u.nicho === it.nicho)) v -= 0.6;
      if (ult.some((u) => u.marca === it.marca)) v -= 0.5;
      if (ult.at(-1)?.formato === it.formato) v -= 0.4;
      if (ult.at(-1)?.tipo === it.tipo && it.tipo === "roteiro") v -= 0.4;
      // Roteiro e LinkedIn aparecem com frequência, mesmo quando os posts de Instagram são mais fortes.
      if (ult5.length >= 4 && it.tipo === "roteiro" && !ult5.some((u) => u.tipo === "roteiro")) v += 0.6;
      if (ult5.length >= 4 && it.rede === "linkedin" && !ult5.some((u) => u.rede === "linkedin")) v += 0.6;
      if (ult8.length >= 6 && !ult8.some((u) => u.formato === it.formato)) v += 0.3;
      // A mesma marca muitas vezes no começo cansa: cada aparição anterior pesa um pouco.
      v -= 0.12 * (usosDaMarca.get(it.marca) ?? 0);
      if (v > melhorValor) {
        melhorValor = v;
        melhor = i;
      }
    });
    const escolhido = resto.splice(melhor, 1)[0];
    usosDaMarca.set(escolhido.item.marca, (usosDaMarca.get(escolhido.item.marca) ?? 0) + 1);
    saida.push(escolhido);
  }
  return saida;
}

/** Tamanho de cada leva do estoque: 30, depois 15, 15... */
export function levas(total: number): number[] {
  const out: number[] = [];
  let resta = total;
  let tam = LOTE_INICIAL;
  while (resta > 0) {
    out.push(Math.min(tam, resta));
    resta -= tam;
    tam = LOTE_MAIS;
  }
  return out;
}

/**
 * Monta o estoque na ordem da tela: em cada leva, ~80% dos mais fortes (do mais forte para o menos forte, variando
 * nicho, marca e formato) e ~20% de controle em posições sorteadas, nunca no primeiro lugar nem lado a lado.
 */
export function montarEstoque(fortes: Candidato[], controle: Candidato[], semente: string): Candidato[] {
  const sortear = sorteador(semente);
  const f = ordenarVariado(fortes);
  const c = ordenarVariado(controle);
  // Quantos cabem mantendo a proporção: o que faltar de um lado encurta o estoque.
  const totalPossivel = Math.min(f.length + c.length, Math.floor(f.length / (1 - FRACAO_CONTROLE)), c.length ? Infinity : f.length);
  const saida: Candidato[] = [];
  let fi = 0;
  let ci = 0;
  for (const tam of levas(totalPossivel)) {
    const nControle = Math.min(c.length - ci, Math.round(tam * FRACAO_CONTROLE));
    const nFortes = Math.min(f.length - fi, tam - nControle);
    const leva = f.slice(fi, fi + nFortes);
    fi += nFortes;
    const posicoes = posicoesControle(leva.length + nControle, nControle, sortear);
    for (const p of posicoes) leva.splice(p, 0, c[ci++]);
    saida.push(...leva);
  }
  return saida;
}

/** Posições (crescentes) para `n` itens de controle numa leva de `tam`: nunca a 0, nunca duas seguidas. */
export function posicoesControle(tam: number, n: number, sortear: () => number): number[] {
  if (n <= 0 || tam < 2) return [];
  const livres = Array.from({ length: tam - 1 }, (_, i) => i + 1);
  const escolhidas: number[] = [];
  for (let tentativa = 0; escolhidas.length < n && tentativa < 500; tentativa++) {
    const p = livres[Math.floor(sortear() * livres.length)];
    if (escolhidas.some((e) => Math.abs(e - p) <= 1)) continue;
    escolhidas.push(p);
  }
  // Leva curta demais para espaçar: completa com as que sobraram.
  for (const p of livres) if (escolhidas.length < n && !escolhidas.includes(p)) escolhidas.push(p);
  return escolhidas.sort((a, b) => a - b);
}

// ---------- Exportação para o juiz ----------

export interface LinhaExportada {
  versao: string;
  item_id: string;
  posicao: number;
  tipo: string;
  nicho: string;
  marca: string;
  rede: string;
  formato: string;
  quem: string;
  aprovaria: Aprovaria;
  nota: number;
  gancho: number;
  salvaria: number;
  mandaria: number;
  voz: number;
  mudaria: string;
  exemplo_ouro: boolean;
  criado_em: string;
  origem: string;
  forca: number | null;
  controle: boolean | null;
  texto: string;
}

/** O texto inteiro do item numa string só (o juiz lê isto). */
export function textoDoItem(it: ItemNota): string {
  if (it.roteiro) {
    const r = it.roteiro;
    const cenas = r.cenas.map((c, i) => `Cena ${i + 1}: ${c.fala}${c.tela ? ` [tela: ${c.tela}]` : ""}`).join("\n");
    return [`Título: ${r.titulo}`, `Gancho: ${r.gancho}`, r.gancho_tela ? `Na tela: ${r.gancho_tela}` : "", cenas, `Final: ${r.chamada_final}`, `Legenda: ${r.legenda}`]
      .filter(Boolean)
      .join("\n");
  }
  const p = it.post;
  if (!p) return "";
  const slides = p.slides.map((s, i) => `Lâmina ${i + 1}: ${[s.titulo, s.texto].filter(Boolean).join(" | ")}`).join("\n");
  return [`Gancho: ${p.gancho}`, slides, `Legenda: ${p.legenda}`, p.hashtags.length ? p.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ") : ""]
    .filter(Boolean)
    .join("\n");
}

export function linhasExportadas(amostra: AmostraNotas, notas: NotaGravada[]): LinhaExportada[] {
  const pos = new Map(amostra.itens.map((it, i) => [it.id, i]));
  return notas
    .filter((n) => n.versao === amostra.versao && pos.has(n.item_id))
    .sort((a, b) => pos.get(a.item_id)! - pos.get(b.item_id)! || a.quem.localeCompare(b.quem))
    .map((n) => {
      const it = amostra.itens[pos.get(n.item_id)!];
      const f = amostra.fontes[n.item_id];
      return {
        versao: n.versao,
        item_id: n.item_id,
        posicao: pos.get(n.item_id)! + 1,
        tipo: it.tipo,
        nicho: it.nicho,
        marca: it.marca,
        rede: it.rede,
        formato: it.formato,
        quem: n.quem,
        aprovaria: n.aprovaria,
        nota: n.nota,
        gancho: n.gancho,
        salvaria: n.salvaria,
        mandaria: n.mandaria,
        voz: n.voz,
        mudaria: n.mudaria ?? "",
        exemplo_ouro: n.exemplo_ouro,
        criado_em: n.criado_em,
        origem: f?.origem ?? "",
        forca: f?.forca ?? null,
        controle: f?.controle ?? null,
        texto: textoDoItem(it),
      };
    });
}

const COLUNAS: (keyof LinhaExportada)[] = [
  "versao", "item_id", "posicao", "tipo", "nicho", "marca", "rede", "formato", "quem", "aprovaria", "nota", "gancho", "salvaria",
  "mandaria", "voz", "mudaria", "exemplo_ouro", "criado_em", "origem", "forca", "controle", "texto",
];

function celula(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Fórmula de planilha vira texto: o CSV abre no Excel e no Google Planilhas sem executar nada.
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r;]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

export function paraCsv(linhas: LinhaExportada[]): string {
  return [COLUNAS.join(","), ...linhas.map((l) => COLUNAS.map((c) => celula(l[c])).join(","))].join("\r\n") + "\r\n";
}

// ---------- Rascunho e teclado da tela ----------

/** Perguntas da tela, na ordem em que o teclado preenche. */
export const CAMPOS = ["aprovaria", "nota", ...CRITERIOS] as const;
export type Campo = (typeof CAMPOS)[number];

export interface Rascunho {
  aprovaria?: Aprovaria;
  nota?: number;
  gancho?: number;
  salvaria?: number;
  mandaria?: number;
  voz?: number;
  mudaria: string;
}

export const rascunhoVazio = (): Rascunho => ({ mudaria: "" });

export function rascunhoDaNota(n: Pick<NotaGravada, "aprovaria" | "nota" | Criterio | "mudaria">): Rascunho {
  return { aprovaria: n.aprovaria, nota: n.nota, gancho: n.gancho, salvaria: n.salvaria, mandaria: n.mandaria, voz: n.voz, mudaria: n.mudaria ?? "" };
}

/** A primeira pergunta ainda sem resposta (é ela que os números do teclado preenchem). */
export function campoPendente(r: Rascunho): Campo | null {
  return CAMPOS.find((c) => r[c] === undefined) ?? null;
}

export const rascunhoCompleto = (r: Rascunho) => campoPendente(r) === null;

/** Quanto tempo depois do "1" um "0" ainda vira nota 10. */
export const JANELA_DEZ_MS = 900;
const LETRA_APROVARIA: Record<string, Aprovaria> = { s: "sim", e: "pouco", r: "refaria" };

/**
 * O que uma tecla faz no rascunho. S, E e R respondem "Aprovaria sem editar?". Os números preenchem a pergunta
 * pendente (1 a 3 na primeira, 0 a 9 na nota, 1 a 5 nas outras); "1" e logo "0" vira nota 10 (nenhum critério
 * aceita 0, então não há confusão). Backspace apaga a última resposta. Devolve null quando a tecla não é da tela.
 */
export function aplicarTecla(
  r: Rascunho,
  tecla: string,
  anterior: { tecla: string; campo: Campo | null; ms: number } | null,
  agoraMs: number,
): Rascunho | null {
  const t = tecla.toLowerCase();
  if (t in LETRA_APROVARIA) return { ...r, aprovaria: LETRA_APROVARIA[t] };
  if (t === "backspace") {
    const ultimo = [...CAMPOS].reverse().find((c) => r[c] !== undefined);
    if (!ultimo) return null;
    const novo = { ...r };
    delete novo[ultimo];
    return novo;
  }
  if (!/^[0-9]$/.test(t)) return null;
  const n = Number(t);
  if (n === 0 && anterior?.tecla === "1" && anterior.campo === "nota" && r.nota === 1 && agoraMs - anterior.ms <= JANELA_DEZ_MS) return { ...r, nota: 10 };
  const campo = campoPendente(r);
  if (campo === "aprovaria") return n >= 1 && n <= 3 ? { ...r, aprovaria: APROVARIA[n - 1] } : null;
  if (campo === "nota") return { ...r, nota: n };
  if (campo) return n >= 1 && n <= 5 ? { ...r, [campo]: n } : null;
  return null;
}
