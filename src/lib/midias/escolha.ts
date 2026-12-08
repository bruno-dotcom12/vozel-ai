// Escolha da foto real de cada post do lote (função pura). Ordem:
// 1. a mídia que o próprio modelo pôs no post (midia_id), quando é uma das que foram no CONTEXTO, está livre e não é
//    claramente de outro assunto (similaridade abaixo do piso, quando há embedding);
// 2. para os demais posts que aceitam foto, o melhor par post x mídia pela similaridade do embedding (gancho e direção
//    de capa contra a descrição da mídia), acima do limiar, com bônus para foto do founder no trilho do founder, para
//    foto que serve de capa e para qualidade, e desconto para foto já muito usada;
// 3. sem embedding, só o trilho do founder recebe foto confirmada do founder, na ordem da qualidade.
// Sempre: foto pessoal (lazer, viagem) só em post de bastidor; foto com marca de outra empresa nunca, a não ser que a
// pessoa tenha liberado; foto genérica de tela sem ninguém (notebook com gráfico) nunca (R15, fotoGenerica). A mesma foto não repete no lote. Post sem foto que combine segue com a capa ilustrativa.
// Rodada 8 (B2 da auditoria): foto importada do site ou do Instagram que não é do founder só entra se combina com o
// negócio da conta (combinaComNegocio, antes da escolha); e, escolhida pelo modelo, precisa do mesmo limiar de assunto
// da escolha pelo embedding. Antes, fotos de modelo de roupa de um site de catálogo entravam em posts de menopausa.
import type { TemplateId } from "@/lib/types";
import { fotoDeIAPodeIr } from "@/lib/rosto/uso";
import { midiaParaCapaAutomatica, pessoasDaMidia, type MidiaGuardada } from "./contrato";

/** Modelos que desenham foto (a capa automática por IA não entra no bastidor; a foto real, sim). */
export const MODELOS_COM_FOTO: TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "bastidor"];
/** Abaixo disso, a foto que o modelo escolheu é de outro assunto (viagem num post sobre decisão de negócio). */
export const PISO_SIMILARIDADE_MODELO = 0.15;
/**
 * Similaridade mínima para a escolha pelo embedding. Medido com voyage-4 nas fotos reais (descrição da foto contra
 * gancho do post): o gancho que fala da foto dá perto de 0,33; ganchos sem relação ficam abaixo de 0,18.
 */
export const LIMIAR_SIMILARIDADE = 0.22;
/**
 * Similaridade mínima entre a foto importada (descrição e ideia) e o NEGÓCIO da conta (o que faz e os pilares). Abaixo,
 * a foto é de outro ramo e não vai para a capa sozinha. Medido na conta de teste (01/10, voyage-4): as 6 fotos de
 * modelo de roupa da loja ficaram entre 0,20 e 0,24 contra o negócio de saúde da menopausa; a foto do negócio, 0,43.
 * O 0,20 de antes deixava passar.
 */
export const LIMIAR_NEGOCIO = 0.3;

/** Veio do site ou do Instagram da marca (não foi a pessoa que escolheu e enviou). */
export const importada = (m: Pick<MidiaGuardada, "origem">) => m.origem === "site" || m.origem === "instagram";

/**
 * A foto pode ir sozinha para a capa pelo negócio da conta. Enviada pela pessoa, criada com IA ou do founder: sempre.
 * A pessoa liberou ("Usar mesmo assim"): sempre. Importada: precisa da ideia de post da análise (vazia quando a foto não liga com o negócio) e, quando há embedding do
 * negócio, da similaridade acima de LIMIAR_NEGOCIO. `simNegocio` null: o negócio foi comparado, mas a foto ficou sem
 * embedding (não dá para saber, fica fora). undefined: não houve comparação (vale só a ideia).
 */
export function combinaComNegocio(m: MidiaGuardada, simNegocio?: number | null): boolean {
  if (!importada(m) || pessoasDaMidia(m) === "founder" || m.analise?.negocio_liberado === true) return true;
  if (!m.analise?.ideia_de_post?.trim() || simNegocio === null) return false;
  return simNegocio === undefined || simNegocio >= LIMIAR_NEGOCIO;
}

/**
 * Rodada 15 (Bruno, 04/10: "que computador é esse? Feio"): a foto genérica de tela (notebook, computador, monitor,
 * teclado, painel de gráficos) sem ninguém nela é cara de banco de imagem e não diz nada do assunto. Ela não vai para a
 * capa sozinha: nem pela escolha do modelo, nem pelo embedding. Com gente (o founder, a equipe, o cliente), a cena é de
 * trabalho de verdade e pode ir. O founder ainda pode escolher a foto à mão na lâmina.
 */
const TELA_GENERICA = /\b(notebook|laptop|computador|monitor|desktop|teclado|tela (do|de) (computador|notebook)|painel de (gr[aá]ficos|m[eé]tricas|indicadores)|dashboard)\b/i;
export function fotoGenerica(m: Pick<MidiaGuardada, "analise" | "marcacao" | "origem">): boolean {
  const a = m.analise;
  if (!a) return false;
  const pessoas = pessoasDaMidia(m);
  const semGente = (pessoas === "nenhuma" || pessoas === null) && (a.quantas_pessoas ?? 0) === 0;
  return semGente && TELA_GENERICA.test(`${a.descricao} ${a.ambiente ?? ""}`);
}

export interface PostParaFoto {
  id: string;
  template: TemplateId;
  trilho?: "founder" | "empresa";
  midia_id?: string;
  formato_motor?: string;
  /** Rodada 10: tipo de pauta do post (caso, tutorial, opinião, bastidor, prova). */
  tipo_pauta?: string;
}

export type Similaridades = Map<string, Map<string, number>>;

export function aceitaFoto(p: Pick<PostParaFoto, "template">): boolean {
  return MODELOS_COM_FOTO.includes(p.template);
}

/** Post pessoal ou de bastidor: o único lugar de foto de lazer ou viagem. */
const ehBastidor = (p: PostParaFoto) => p.template === "bastidor" || p.formato_motor === "bastidor";

/**
 * A foto pode ir neste post pelo assunto: foto pessoal só em bastidor; foto criada com IA só onde a regra deixa
 * (rosto/uso.ts: nunca em caso, prova, bastidor nem antes e depois; ali vale a foto real).
 */
export function combinaPeloAssunto(p: PostParaFoto, m: MidiaGuardada): boolean {
  if (m.origem === "gerada_ia" && !fotoDeIAPodeIr(p)) return false;
  return m.analise?.cena !== "pessoal" || ehBastidor(p);
}

function bonus(post: PostParaFoto, m: MidiaGuardada): number {
  const pessoas = pessoasDaMidia(m);
  const a = m.analise!;
  let b = (a.qualidade - 3) * 0.03 - Math.min(m.usada_em, 3) * 0.03;
  // A foto real continua preferida: a criada com IA só ganha quando combina claramente mais.
  if (m.origem === "gerada_ia") b -= 0.06;
  if (a.serve_para.includes("capa")) b += 0.04;
  if (post.template === "citacao" && a.serve_para.includes("citacao")) b += 0.04;
  if (post.trilho === "founder") {
    if (pessoas === "founder") b += 0.12;
    else if (pessoas === "desconhecido" && m.origem === "upload") b += 0.04;
    else if (pessoas === "cliente" || pessoas === "publico") b -= 0.04;
  } else if (pessoas === "founder") {
    b += 0.02;
  }
  return b;
}

/** post id → mídia escolhida. */
export function escolherMidias(posts: PostParaFoto[], midias: MidiaGuardada[], sim: Similaridades | null, enviadas?: Set<string>): Map<string, MidiaGuardada> {
  const usaveis = new Map(midias.filter((m) => midiaParaCapaAutomatica(m) && !fotoGenerica(m)).map((m) => [m.id, m]));
  const escolha = new Map<string, MidiaGuardada>();
  const usadas = new Set<string>();
  const candidatos = posts.filter(aceitaFoto);

  for (const p of candidatos) {
    const m = p.midia_id ? usaveis.get(p.midia_id) : undefined;
    if (!m || usadas.has(m.id) || (enviadas && !enviadas.has(m.id)) || !combinaPeloAssunto(p, m)) continue;
    const s = sim?.get(p.id)?.get(m.id);
    if (s !== undefined && s < (importada(m) && pessoasDaMidia(m) !== "founder" ? LIMIAR_SIMILARIDADE : PISO_SIMILARIDADE_MODELO)) continue;
    escolha.set(p.id, m);
    usadas.add(m.id);
  }

  const livres = candidatos.filter((p) => !escolha.has(p.id));
  if (sim) {
    const pares: { post: PostParaFoto; m: MidiaGuardada; nota: number }[] = [];
    for (const p of livres) {
      const doPost = sim.get(p.id);
      if (!doPost) continue;
      for (const m of usaveis.values()) {
        const s = doPost.get(m.id);
        if (s === undefined || s < LIMIAR_SIMILARIDADE || !combinaPeloAssunto(p, m)) continue;
        pares.push({ post: p, m, nota: s + bonus(p, m) });
      }
    }
    pares.sort((a, b) => b.nota - a.nota);
    for (const { post, m } of pares) {
      if (escolha.has(post.id) || usadas.has(m.id)) continue;
      escolha.set(post.id, m);
      usadas.add(m.id);
    }
    return escolha;
  }

  const doFounder = [...usaveis.values()]
    .filter((m) => pessoasDaMidia(m) === "founder" && m.analise?.cena !== "pessoal" && !usadas.has(m.id))
    .sort((a, b) => Number(a.origem === "gerada_ia") - Number(b.origem === "gerada_ia") || b.analise!.qualidade - a.analise!.qualidade || a.usada_em - b.usada_em);
  for (const p of livres) {
    if (p.trilho !== "founder") continue;
    const k = doFounder.findIndex((m) => combinaPeloAssunto(p, m));
    const m = k >= 0 ? doFounder.splice(k, 1)[0] : undefined;
    if (!m) break;
    escolha.set(p.id, m);
    usadas.add(m.id);
  }
  return escolha;
}

/** Texto do post que vai para o embedding de consulta: gancho, primeiro slide e a direção de capa. */
export function textoDoPostParaFoto(p: { gancho: string; slides?: { titulo: string; texto: string }[]; direcao_capa?: { cena: string } }): string {
  const s = p.slides?.[0];
  return [p.gancho, s ? `${s.titulo} ${s.texto}` : "", p.direcao_capa?.cena ?? ""].filter((x) => x.trim()).join("\n").slice(0, 1500);
}

/** Até 8 mídias para o CONTEXTO: as que podem ir sozinhas para a capa, founder primeiro, depois qualidade e menos uso. */
export function midiasParaContexto(midias: MidiaGuardada[], limite = 8): MidiaGuardada[] {
  const peso = (m: MidiaGuardada) => (pessoasDaMidia(m) === "founder" ? 2 : m.origem === "upload" ? 1 : 0);
  return midias
    .filter((m) => midiaParaCapaAutomatica(m) && !fotoGenerica(m))
    .sort((a, b) => peso(b) - peso(a) || b.analise!.qualidade - a.analise!.qualidade || a.usada_em - b.usada_em)
    .slice(0, limite);
}
