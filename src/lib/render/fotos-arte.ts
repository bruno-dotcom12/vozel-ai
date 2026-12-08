// Rodada 14 (só servidor): o que a arte pelo DNA precisa buscar antes de desenhar. A rota /api/render e o PDF do
// material usam as mesmas funções, para os dois saírem iguais:
// - o DNA do viral de origem resolvido pelo id (o ?d= leva só o id, nunca o DNA inteiro: auditoria A6);
// - as fotos de cada lâmina e de quem fala em data URI, com as medidas e o rosto das fotos da biblioteca.
import { contaLigada } from "@/lib/auth/conta";
import { requireConta } from "@/lib/auth/scope";
import { dataUriDaMidia, idDoSrcMidia } from "@/lib/midias";
import { dnaVisualSchema } from "@/lib/radar/dna-contrato";
import type { PostGerado } from "@/lib/types";
import { comoDataUri } from "./imagens";
import type { LuzDaFoto } from "./luz";
import { luzDaFoto } from "./luz-servidor";
import { TEMPLATES_COM_DNA } from "./planta";
import type { FotoInfoArte } from "./templates";

/**
 * Foto real da biblioteca ("midia:<uuid>"): só para o dono, pela sessão de quem pediu a arte. Vem com as medidas e o
 * rosto, para o recorte não cortar a cabeça. Sem sessão ou de outra conta: sem foto.
 */
export async function fotoDaBiblioteca(id: string) {
  if (!contaLigada()) return null;
  const scope = await requireConta().catch(() => null);
  if (!scope) return null;
  return dataUriDaMidia(scope, id, { lado: 1600 }).catch(() => null);
}

export interface FotosCarregadas {
  /** Data URI por chave ("lamina:<i>", "autor", midia_id, "antes", "depois"). */
  fotos: Record<string, string>;
  /** Medidas e rosto das que vieram da biblioteca, pela mesma chave. */
  infos: Record<string, FotoInfoArte>;
  /** Alguma veio da biblioteca da conta (a arte não pode ter cache público). */
  daConta: boolean;
  /** Alguma é foto do founder criada com IA (marca interna; o PNG só leva metadado de IA com ROTULAR_ARQUIVO_COMO_IA, hoje desligada). */
  geradaIA: boolean;
}

/** Cada foto pedida em data URI: da biblioteca (só do dono) ou pública. A que não carregar fica de fora. */
export async function carregarFotos(pedidas: Record<string, string>): Promise<FotosCarregadas> {
  // A mesma foto em duas chaves é buscada uma vez.
  const porSrc = new Map<string, Promise<{ uri: string | null; conta: boolean; ia: boolean; info: FotoInfoArte | null }>>();
  const buscar = (src: string) => {
    let p = porSrc.get(src);
    if (!p) {
      const id = idDoSrcMidia(src);
      p = id
        ? fotoDaBiblioteca(id).then((b) => ({ uri: b?.uri ?? null, conta: true, ia: !!b?.gerada_ia, info: b ? { largura: b.largura, altura: b.altura, rosto: b.rosto, foco: b.foco } : null }))
        : comoDataUri(src).then((uri) => ({ uri, conta: false, ia: false, info: null }));
      porSrc.set(src, p);
    }
    return p;
  };
  const pares = await Promise.all(Object.entries(pedidas).map(async ([chave, src]) => [chave, await buscar(src)] as const));
  const ok = pares.filter(([, r]) => r.uri);
  return {
    fotos: Object.fromEntries(ok.map(([k, r]) => [k, r.uri!])),
    infos: Object.fromEntries(ok.filter(([, r]) => r.info).map(([k, r]) => [k, r.info!])),
    daConta: ok.some(([, r]) => r.conta),
    geradaIA: ok.some(([, r]) => r.ia),
  };
}

/**
 * R18: a luz de cada foto da arte no recorte da lâmina (`quadro`), para o véu do texto branco e o contador do rodapé lerem sobre foto
 * clara. Mede só as fotos das lâminas ("lamina:<i>") e a da capa (`foto`, chave "foto"); a que não mede fica de fora (a arte sai
 * como antes). A mesma foto em duas chaves é medida uma vez. Nunca lança.
 */
export async function medirLuz(fotos: Record<string, string | null | undefined>, quadro: { w: number; h: number }, foto?: string | null): Promise<Record<string, LuzDaFoto>> {
  const pedidas = Object.entries(fotos).filter((par): par is [string, string] => /^lamina:\d+$/.test(par[0]) && typeof par[1] === "string");
  if (foto) pedidas.push(["foto", foto]);
  const porSrc = new Map<string, Promise<LuzDaFoto | null>>();
  const medir = (src: string) => porSrc.get(src) ?? porSrc.set(src, luzDaFoto(src, quadro)).get(src)!;
  const pares = await Promise.all(pedidas.map(async ([chave, src]) => [chave, await medir(src)] as const));
  return Object.fromEntries(pares.filter((par): par is [string, LuzDaFoto] => par[1] !== null));
}

/** O DNA de um viral pelo carregador do radar (banco com Supabase; senão o arquivo do repo). Nunca lança. */
async function dnaPorId(id: string) {
  try {
    const { carregarDnas } = await import("@/lib/radar/dna-banco");
    let cliente: Parameters<typeof carregarDnas>[1] = null;
    if (process.env.NODE_ENV !== "test" && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      cliente = await import("@/lib/radar/analise-banco").then((m) => m.clienteRadar()).catch(() => null);
    }
    return (await carregarDnas([id], cliente)).get(id)?.dna ?? null;
  } catch {
    return null;
  }
}

// DNA já resolvido, por id do viral (o DNA de um viral não muda dentro de uma instância; teto pequeno).
const dnas = new Map<string, Promise<Awaited<ReturnType<typeof dnaPorId>>>>();
const LIMITE_DNAS = 100;

/**
 * O post com o DNA do viral de origem resolvido no servidor. O ?d= da arte (post editado, análise fora do servidor)
 * leva só o `viral_origem.id`: o DNA vem daqui. Post que já traz o DNA (análise salva, ?d= antigo) fica como está;
 * template que não segue o DNA ou viral sem DNA também.
 */
export async function comDnaDoServidor<P extends Pick<PostGerado, "template" | "viral_origem">>(post: P): Promise<P> {
  const vo = post.viral_origem;
  if (!vo || !TEMPLATES_COM_DNA.includes(post.template)) return post;
  if (vo.dna && dnaVisualSchema.safeParse(vo.dna).success) return post;
  const id = typeof vo.id === "string" ? vo.id.trim() : "";
  if (!/^[\w-]{1,40}$/.test(id)) return post;
  let p = dnas.get(id);
  if (!p) {
    if (dnas.size >= LIMITE_DNAS) dnas.delete(dnas.keys().next().value!);
    p = dnaPorId(id);
    dnas.set(id, p);
  }
  const dna = await p;
  if (!dna) dnas.delete(id); // tenta de novo no próximo pedido (o banco pode ter voltado)
  return dna ? { ...post, viral_origem: { ...vo, dna } } : post;
}
