// "Veio de:" de cada post: de onde saiu (entrevista, fala, site, foto sua...). Posts novos já vêm com `veio_de` do
// motor; os antigos pedem a origem ao servidor (Lente), com as datas reais da memória.
import type { PostGerado } from "@/lib/types";
import { pedirConta } from "./conta";

export type TipoVeioDe = "entrevista" | "fala" | "cadastro" | "documento" | "whatsapp" | "escrito" | "site" | "foto" | "noticia" | "nicho" | "viral";

/** O formato de src/lib/motor/contrato.ts (VeioDe). */
export interface VeioDe {
  tipo: TipoVeioDe;
  /** Curto, pronto para a tela: "entrevista de 28/09", "seu site", "foto sua". */
  rotulo: string;
  data?: string;
  /** Onde o item está em Sobre você (âncora "memoria-<id>" ou "midia-<id>"). */
  item?: { aba: "memoria" | "fotos"; ancora: string };
}

/** O `veio_de` do post, quando o motor mandou. */
export function veioDoPost(post: PostGerado): VeioDe[] | null {
  const v = (post as { veio_de?: unknown }).veio_de;
  return Array.isArray(v) && v.length ? (v as VeioDe[]) : null;
}

/** Pede a origem dos posts que vieram sem `veio_de` (pautas antigas). Falhou ou não há rota: sem origem. */
export async function buscarOrigens(posts: PostGerado[]): Promise<Record<string, VeioDe[]>> {
  // A rota aceita até 60 por pedido.
  const faltando = posts.filter((p) => !veioDoPost(p)).slice(0, 60);
  if (!faltando.length) return {};
  const corpo = {
    posts: faltando.map((p) => {
      const x = p as PostGerado & { memoria_usada?: string[]; midia_id?: string };
      // R20: o viral de origem vai só com o que o rótulo usa (o múltiplo e de onde veio), nunca o @.
      const v = x.viral_origem;
      const viral = v ? { viral_origem: { numero: v.numero ?? null, ...(v.emprestado ? { emprestado: true } : {}), ...(v.so_forma ? { so_forma: true as const } : {}) } } : {};
      return { id: p.id, ...(x.memoria_usada?.length ? { memoria_usada: x.memoria_usada } : {}), ...(x.origem_tema ? { origem_tema: x.origem_tema } : {}), ...(x.midia_id ? { midia_id: x.midia_id } : {}), ...viral };
    }),
  };
  const r = await pedirConta<{ origens?: Record<string, VeioDe[]> }>("/api/conta/origens", { method: "POST", body: JSON.stringify(corpo) });
  return r.origens && typeof r.origens === "object" ? r.origens : {};
}
