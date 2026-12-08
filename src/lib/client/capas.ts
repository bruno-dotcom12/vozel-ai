import { criarImagemIA, fotosDasLaminasAtuais, gravarFoto } from "./artes";
import { chaveDaLamina } from "@/lib/imagem/chave-lamina";
import { listaAceitaFoto } from "@/lib/render/visual";
import type { Analise, BrandProfile, PostGerado, TemplateId } from "@/lib/types";

// Capas automáticas: cada post de carrossel, citação ou dado ganha a capa com imagem de IA sem a pessoa pedir. Vão
// marcadas (automatica): na primeira pauta, entram no custo único dela (reauditoria, A1).
// Um registro só para a página inteira: a tela ao vivo e o painel pedindo a mesma capa recebem a mesma promessa,
// então nenhuma imagem é paga duas vezes.

export type EstadoCapa = "pintando" | "pronta" | "erro";

// R15C (decisão do Bruno, 05/10: imagem sempre, pelo menos na capa): também a lista, o checklist e o print de tweet
// (o tweet com foto atrás, F6). Bastidor e antes e depois pedem foto real (a da biblioteca), nunca IA.
export const CAPA_AUTOMATICA: TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "lista", "checklist", "print-x"];
const MAX_SIMULTANEAS = 3;

const pedidos = new Map<string, Promise<string>>();
let ativos = 0;
const esperando: (() => void)[] = [];

async function naVez<T>(f: () => Promise<T>): Promise<T> {
  if (ativos >= MAX_SIMULTANEAS) await new Promise<void>((r) => esperando.push(r));
  ativos++;
  try {
    return await f();
  } finally {
    ativos--;
    esperando.shift()?.();
  }
}

/**
 * Foto real que o motor escolheu da biblioteca da conta para a capa ("midia:<id>"), ou null. Ela entra no lugar da
 * imagem por IA, sem custo: o desenho resolve a foto no servidor, só para o dono.
 */
export function fotoDaBiblioteca(post: PostGerado): string | null {
  return post.midia_id ? `midia:${post.midia_id}` : null;
}

export function precisaCapa(analise: Pick<Analise, "origem">, post: PostGerado, foto?: string | null): boolean {
  // Lista e checklist com mais itens do que cabem com a foto: a arte não desenha a capa, então ela não é pedida.
  if ((post.template === "lista" || post.template === "checklist") && !listaAceitaFoto(post)) return false;
  return analise.origem !== "demo" && CAPA_AUTOMATICA.includes(post.template) && !foto;
}

/** Pede a capa uma vez por post. `aoParcial` recebe a prévia borrada quando o servidor manda (E5). */
export function pedirCapa(analise: Analise, post: PostGerado, aoParcial?: (dataUrl: string) => void): Promise<string> {
  const k = `${analise.id}:${post.id}`;
  const ja = pedidos.get(k);
  if (ja) return ja;
  const p = naVez(() => criarImagemIA(analise, post, {}, 0, aoParcial, { automatica: true })).then((r) => {
    // Rodada 14: capa do viral sem imagem (só as internas ganharam): não pede de novo ao recarregar.
    if (!r.url) marcarSemCapa(analise.id, post.id);
    else gravarFoto(analise.id, post.id, r.url);
    return r.url;
  });
  pedidos.set(k, p);
  p.catch(() => pedidos.delete(k)); // falhou: um clique em "Criar imagem com IA" tenta de novo
  return p;
}

const CHAVE_REFEITAS = (analiseId: string) => `socialai:capa-refeita:${analiseId}`;

/** Posts desta pauta que já ganharam a capa nova depois do "refazer_capa" (não pede de novo ao recarregar). */
export function lerRefeitas(analiseId: string): Set<string> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_REFEITAS(analiseId)) ?? "[]") as unknown;
    return new Set(Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function marcarRefeita(analiseId: string, postId: string) {
  try {
    const atual = lerRefeitas(analiseId);
    atual.add(postId);
    localStorage.setItem(CHAVE_REFEITAS(analiseId), JSON.stringify([...atual]));
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
}

/**
 * A checagem do lote reescreveu o post com outra história depois que a capa foi pintada ao vivo (`refazer_capa`):
 * pede uma cena nova (variação 1), uma vez. Espera a capa antiga terminar, para ela não gravar por cima da nova.
 */
export function refazerCapa(analise: Analise, post: PostGerado): Promise<string> {
  const k = `${analise.id}:${post.id}:refeita`;
  const ja = pedidos.get(k);
  if (ja) return ja;
  const antiga = pedidos.get(`${analise.id}:${post.id}`)?.catch(() => undefined);
  const p = Promise.resolve(antiga)
    .then(() => naVez(() => criarImagemIA(analise, post, {}, 1, undefined, { automatica: true })))
    .then((r) => {
      gravarFoto(analise.id, post.id, r.url);
      marcarRefeita(analise.id, post.id);
      return r.url;
    });
  pedidos.set(k, p);
  p.catch(() => pedidos.delete(k));
  return p;
}

// R15C (consertos da auditoria da Fase 2): as imagens das lâminas nasceram da prévia ao vivo; depois do portão, do ciclo e
// do divisor, o texto final pode ser outro. A imagem cuja lâmina não existe mais (texto mudou) sai da arte e o painel pede
// de novo, do texto final, uma vez por versão do texto. As lâminas que não mudaram voltam do cache (mesmo arquivo, sem custo).
const CHAVE_INTERNAS = (analiseId: string) => `socialai:internas-refeitas:${analiseId}`;

/** A versão do texto do post (as chaves das lâminas): muda quando qualquer lâmina muda. */
const versaoDoTexto = (post: Pick<PostGerado, "id" | "slides">) => `${post.id}:${post.slides.map(chaveDaLamina).join("")}`;

/** O post tem imagem guardada que perdeu a lâmina dela e ainda não foi refeito nesta versão do texto? */
export function precisaRefazerInternas(analiseId: string, post: Pick<PostGerado, "id" | "slides">): boolean {
  if (fotosDasLaminasAtuais(analiseId, post).perdidas === 0) return false;
  try {
    const feitas = JSON.parse(localStorage.getItem(CHAVE_INTERNAS(analiseId)) ?? "[]") as unknown;
    return !(Array.isArray(feitas) && feitas.includes(versaoDoTexto(post)));
  } catch {
    return true;
  }
}

/** Pede as imagens do post de novo, do texto final (a capa e as lâminas que não mudaram saem do cache). Uma vez. */
export function refazerInternas(analise: Analise, post: PostGerado): Promise<string> {
  const k = `${analise.id}:${post.id}:internas:${versaoDoTexto(post)}`;
  const ja = pedidos.get(k);
  if (ja) return ja;
  try {
    const feitas = JSON.parse(localStorage.getItem(CHAVE_INTERNAS(analise.id)) ?? "[]") as unknown;
    const lista = Array.isArray(feitas) ? feitas.filter((x): x is string => typeof x === "string").slice(-200) : [];
    localStorage.setItem(CHAVE_INTERNAS(analise.id), JSON.stringify([...lista, versaoDoTexto(post)]));
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
  const p = naVez(() => criarImagemIA(analise, post, {}, 0, undefined, { automatica: true })).then((r) => r.url);
  pedidos.set(k, p);
  p.catch(() => pedidos.delete(k));
  return p;
}

const CHAVE_SEM = (analiseId: string) => `socialai:sem-capa:${analiseId}`;

/** A pessoa tirou a imagem de um post: a capa automática não volta sozinha. */
export function marcarSemCapa(analiseId: string, postId: string) {
  try {
    const atual = lerSemCapa(analiseId);
    atual.add(postId);
    localStorage.setItem(CHAVE_SEM(analiseId), JSON.stringify([...atual]));
  } catch {
    /* sem armazenamento: vale só nesta visita */
  }
}

export function lerSemCapa(analiseId: string): Set<string> {
  try {
    const j = JSON.parse(localStorage.getItem(CHAVE_SEM(analiseId)) ?? "[]") as unknown;
    return new Set(Array.isArray(j) ? j.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

/** Análise mínima enquanto a real não chega: o que a URL da arte e o pedido de capa precisam. */
export function analiseProvisoria(x: { id: string; brand: BrandProfile; posts: PostGerado[]; nicho?: string; publico?: string }): Analise {
  return {
    id: x.id,
    url: x.brand.url,
    nicho: (x.nicho ?? "saas-b2b") as Analise["nicho"],
    resumo_negocio: "",
    publico: x.publico ?? "",
    tom_de_voz: "",
    posicionamento: "",
    pilares: [],
    diagnostico: [],
    estrategia: [],
    posts: x.posts,
    calendario: [],
    brand: x.brand,
    origem: "ia",
    provedor: null,
    avisos: [],
    criadoEm: "",
  };
}
