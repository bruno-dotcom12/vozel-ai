import { adminOk, erro, json, lerJson, MSG_SENHA, options } from "@/lib/http";
import { ateParaRetomar, itensAte, limiteDaTela, linhasExportadas, notaSchema, paraCsv, type ItemNota } from "@/lib/qualidade/notas";
import { AMOSTRA, armazemNotas, SemTabela } from "@/lib/qualidade/notas-servidor";

export const runtime = "nodejs";
export const OPTIONS = options;

/** Validade do link da foto da capa (retrato ou capa por IA no R2): o bastante para uma sessão de notas. */
const SEGUNDOS_LINK_FOTO = 2 * 3600;

/**
 * A foto da capa fica no R2 ("r2:<caminho>", fora do git e do banco de clientes): vira um link assinado curto antes de
 * ir para a tela. Sem R2 configurado, o item vai sem a foto (a arte sai sem fundo). Rodada 14: o mesmo para a imagem de
 * cada lâmina (`arte.post.fotos_laminas`) e a foto de quem assina o print (`arte.post.autor.foto`).
 */
async function comFotosAssinadas(itens: ItemNota[]): Promise<ItemNota[]> {
  type PostR14 = { fotos_laminas?: Record<string, string>; autor?: { foto?: string } };
  const temR2 = (it: ItemNota) => {
    const p = it.arte?.post as PostR14 | undefined;
    return !!it.arte?.foto?.startsWith("r2:") || Object.values(p?.fotos_laminas ?? {}).some((v) => v.startsWith("r2:")) || !!p?.autor?.foto?.startsWith("r2:");
  };
  if (!itens.some(temR2)) return itens;
  const cliente = (await import("@/lib/video/r2")).r2();
  const assinar = (v: string | undefined) => (v?.startsWith("r2:") ? (cliente ? cliente.linkLeitura(v.slice(3), SEGUNDOS_LINK_FOTO) : undefined) : v);
  return itens.map((it) => {
    if (!it.arte || !temR2(it)) return it;
    const { foto, ...arte } = it.arte;
    const p = arte.post as typeof arte.post & PostR14;
    const fotosLaminas = p.fotos_laminas ? Object.fromEntries(Object.entries(p.fotos_laminas).flatMap(([k, v]) => (assinar(v) ? [[k, assinar(v)!]] : []))) : undefined;
    const autor = p.autor ? { ...p.autor, foto: assinar(p.autor.foto) } : undefined;
    const post = { ...p, ...(fotosLaminas ? { fotos_laminas: fotosLaminas } : {}), ...(autor ? { autor } : {}) } as typeof arte.post;
    const fotoAssinada = assinar(foto);
    return { ...it, arte: { ...arte, post, ...(fotoAssinada ? { foto: fotoAssinada } : {}) } };
  });
}

const MSG_SEM_TABELA = "A tabela de notas ainda não foi criada neste banco (migração 202610010075).";
const MSG_SEM_BANCO = "O banco não está configurado neste ambiente: as notas não teriam onde ficar.";

/**
 * GET ?quem=Bruno[&ate=45]: os itens da amostra até `ate` (sem a origem nem a força) e as notas de quem.
 * Sem `ate`, abre na leva que cobre a última nota dada. GET ?exportar=json|csv: todas as notas da versão, para o juiz.
 */
export async function GET(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const q = new URL(req.url).searchParams;
  const armazem = armazemNotas();
  const exportar = q.get("exportar");

  if (exportar === "json" || exportar === "csv") {
    if (!armazem) return erro(MSG_SEM_BANCO, 503);
    try {
      const linhas = linhasExportadas(AMOSTRA, await armazem.listar(AMOSTRA.versao));
      const nome = `notas-${AMOSTRA.versao}-${new Date().toISOString().slice(0, 10)}`;
      if (exportar === "json") {
        return new Response(JSON.stringify({ versao: AMOSTRA.versao, exportado_em: new Date().toISOString(), total: linhas.length, notas: linhas }, null, 1), {
          headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${nome}.json"`, "cache-control": "no-store" },
        });
      }
      // BOM: o Excel abre os acentos certos.
      return new Response("﻿" + paraCsv(linhas), {
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${nome}.csv"`, "cache-control": "no-store" },
      });
    } catch (e) {
      return erro(e instanceof SemTabela ? MSG_SEM_TABELA : "Não deu para ler as notas agora.", e instanceof SemTabela ? 404 : 503);
    }
  }

  const quem = (q.get("quem") ?? "").trim().slice(0, 60);
  let notas: Awaited<ReturnType<NonNullable<typeof armazem>["listar"]>> = [];
  let aviso = armazem ? "" : MSG_SEM_BANCO;
  if (armazem && quem) {
    try {
      notas = await armazem.listar(AMOSTRA.versao, quem);
    } catch (e) {
      aviso = e instanceof SemTabela ? MSG_SEM_TABELA : "Não deu para ler as notas já dadas agora.";
    }
  }
  const pedido = q.get("ate");
  const ate = pedido ? limiteDaTela(Number(pedido), AMOSTRA.itens.length) : ateParaRetomar(AMOSTRA, notas.map((n) => n.item_id));
  return json({
    versao: AMOSTRA.versao,
    total: AMOSTRA.itens.length,
    ate,
    itens: await comFotosAssinadas(itensAte(AMOSTRA, ate)),
    notas,
    armazenamento: armazem?.tipo ?? null,
    aviso,
  });
}

/** Grava (ou atualiza) a nota de um item. */
export async function POST(req: Request) {
  if (!adminOk(req)) return erro(MSG_SENHA, 401);
  const r = notaSchema.safeParse(await lerJson(req));
  if (!r.success) return erro("Nota incompleta: falta responder alguma pergunta.", 400);
  const n = r.data;
  if (n.versao !== AMOSTRA.versao) return erro("A amostra mudou desde que a tela abriu. Recarregue a página.", 409);
  const item = AMOSTRA.itens.find((it) => it.id === n.item_id);
  if (!item) return erro("Esse post não está na amostra.", 404);
  const armazem = armazemNotas();
  if (!armazem) return erro(MSG_SEM_BANCO, 503);
  try {
    await armazem.salvar(n, item);
    return json({ ok: true, exemplo_ouro: n.aprovaria === "sim" });
  } catch (e) {
    return erro(e instanceof SemTabela ? MSG_SEM_TABELA : "Não deu para salvar a nota agora. Tente de novo.", e instanceof SemTabela ? 404 : 503);
  }
}
