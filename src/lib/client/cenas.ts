// A cena da arte no navegador: ler e gravar na conta, a URL do PNG salvo e o PNG de uma cena que só existe aqui
// (sem conta). As rotas são /api/conta/cenas e /api/render/cena.
import type { Cena } from "@/lib/editor/cena";
import type { FotoInfo } from "@/lib/editor/do-modelo";
import type { MarcaCena } from "@/lib/editor/LaminaCena";
import { pedirConta } from "./conta";

export interface CenaNaConta {
  cena: Cena | null;
  versao: number;
  atualizado_em?: string;
}

const q = (analiseId: string) => `analise_id=${encodeURIComponent(analiseId)}`;

export function lerCenaDaConta(analiseId: string, postId: string): Promise<CenaNaConta> {
  return pedirConta<CenaNaConta>(`/api/conta/cenas/${encodeURIComponent(postId)}?${q(analiseId)}`);
}

/** Grava e devolve a versão nova. Com `versao` (a lida), outra aba que gravou antes dá ErroConta 409 scene_conflict. */
export function gravarCenaNaConta(analiseId: string, postId: string, cena: Cena, versao?: number): Promise<{ versao: number; atualizado_em: string }> {
  return pedirConta(`/api/conta/cenas/${encodeURIComponent(postId)}?${q(analiseId)}`, { method: "PUT", body: JSON.stringify({ cena, ...(versao !== undefined ? { versao } : {}) }) });
}

export function apagarCenaDaConta(analiseId: string, postId: string): Promise<{ ok: true }> {
  return pedirConta(`/api/conta/cenas/${encodeURIComponent(postId)}?${q(analiseId)}`, { method: "DELETE" });
}

/** Cenas salvas da análise (post, versão e quantas lâminas). */
export function listarCenasDaConta(analiseId: string): Promise<{ cenas: { post_id: string; versao: number; laminas: number }[] }> {
  return pedirConta(`/api/conta/cenas?${q(analiseId)}`);
}

/** URL do PNG de uma lâmina salva. Com a versão, o navegador guarda a imagem até a próxima gravação. */
export function urlPngDaCena(analiseId: string, postId: string, versao: number, lamina = 0, largura?: number): string {
  return `/api/conta/cenas/${encodeURIComponent(postId)}/png?${q(analiseId)}&lamina=${lamina}&v=${versao}${largura ? `&largura=${Math.round(largura)}` : ""}`;
}

/** PNG de uma cena que só existe no navegador (sem conta). A cena não pode ter mídia da biblioteca. */
export async function pngDaCenaLocal(cena: Cena, lamina: number, marca: MarcaCena, largura?: number): Promise<Blob> {
  const logo = marca.logo && /^(https:\/\/|\/[\w./-]+$)/.test(marca.logo) ? marca.logo : null;
  const res = await fetch("/api/render/cena", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cena, lamina, ...(largura ? { largura: Math.round(largura) } : {}), marca: { nome: marca.nome, handle: marca.handle, logo, dominio: marca.dominio } }),
  });
  if (!res.ok) throw new Error(`arte ${res.status}`);
  return res.blob();
}

/**
 * Medidas, rosto e foco de uma foto da biblioteca (`midia:<id>`), para a cena nascer com o mesmo recorte do cartão:
 * cenaDoModelo(..., foto, { fotoInfo: await infoDaFoto(foto) }). Outra imagem, ou falha: null (recorte no centro).
 */
export async function infoDaFoto(src: string | null | undefined): Promise<FotoInfo | null> {
  const id = /^midia:([0-9a-f-]{36})$/.exec(src ?? "")?.[1];
  if (!id) return null;
  try {
    const { midia } = await pedirConta<{ midia: { largura: number; altura: number; analise: { rosto: FotoInfo["rosto"]; foco: FotoInfo["foco"] } | null } }>(`/api/conta/midias/${id}`);
    if (!midia?.analise || !(midia.largura > 0 && midia.altura > 0)) return null;
    return { largura: midia.largura, altura: midia.altura, rosto: midia.analise.rosto, foco: midia.analise.foco };
  } catch {
    return null;
  }
}
