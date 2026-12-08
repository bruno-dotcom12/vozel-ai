import { z } from "zod";
import { privateBody, privateError, privateJson, requireAppOrigin } from "@/lib/auth/http";
import { requireConta } from "@/lib/auth/scope";
import { corpoDecisaoSchema, listarRegras, MIN_EVIDENCIAS_MOTOR, registrarDecisao } from "@/lib/aprendizado";
import { cenaSchema } from "@/lib/editor/cena";
import { ajustarCena, LIMITE_INSTRUCAO_CENA } from "@/lib/editor/ajuste";
import { idPostSchema } from "@/lib/editor/cenas";
import { edicaoDosVinculos, postDaCena } from "@/lib/editor/vinculos";
import { demoPorId } from "@/lib/engine/demo";
import { criarImagemDoPost, ErroImagem, MSG_TETO_IMAGENS, reservarUsoImagem } from "@/lib/imagem";
import { provedorConfigurado } from "@/lib/llm";
import { emSegundoPlano } from "@/lib/memoria";
import { buscarMidia, listarMidias, pessoasDaMidia } from "@/lib/midias";
import type { InfoMidiaAjuste } from "@/lib/editor/ajuste";
import { store } from "@/lib/store";
import { reserveProviderFrequency } from "@/lib/workspace/frequency";
import { marcarCusto } from "@/lib/llm/medidor";
import { comCreditos, voltouPergunta } from "@/lib/creditos";

export const runtime = "nodejs";

/** Marca de outra empresa na foto que a pessoa não liberou: o ajuste avisa ao usar a foto. */
const marcaAvisada = (a: { marca_outra?: string | null; marca_liberada?: boolean }) => (a.marca_outra && !a.marca_liberada ? a.marca_outra : null);
// Uma chamada ao Claude (outra curta se sobrar tique) e, se o pedido trocar por imagem ilustrativa, a imagem (~15 s).
export const maxDuration = 90;

const corpoSchema = z.object({
  analise_id: idPostSchema,
  post_id: idPostSchema,
  cena: cenaSchema,
  lamina_atual: z.number().int().min(0).max(9).default(0),
  instrucao: z.string().trim().min(1).max(LIMITE_INSTRUCAO_CENA),
}).strict();

/**
 * Pedir ajuste dentro do editor: { analise_id, post_id, cena, lamina_atual, instrucao } -> { status: "ok", cena,
 * mudancas } ou { status: "pergunta", pergunta }. A cena volta alterada (o editor grava pelo salvamento automático).
 * Texto vinculado que mudou vai para as decisões como "editado", depois da resposta.
 */
export async function POST(request: Request) {
  try {
    requireAppOrigin(request);
    const scope = await requireConta();
    marcarCusto({ workspaceId: scope.workspaceId, rota: "conta/cenas/ajustar" });
    const parsed = corpoSchema.safeParse(await privateBody(request, 400_000));
    if (!parsed.success) return privateJson({ codigo: "invalid_adjust", erro: "Pedido de ajuste inválido." }, 400);
    const llm = provedorConfigurado("posts");
    if (!llm) return privateJson({ codigo: "ajuste_indisponivel", erro: "Ajustar por pedido não está disponível agora." }, 503);
    await reserveProviderFrequency(scope);
    const { analise_id, post_id, cena, lamina_atual, instrucao } = parsed.data;

    const analise = demoPorId(analise_id) ?? (await store.buscarAnalise(analise_id).catch(() => null));
    const post = analise?.posts.find((p) => p.id === post_id) ?? null;
    const perfil = post?.trilho ?? "founder";
    const [regras, midias] = await Promise.all([
      listarRegras(scope).then((rs) => rs.filter((r) => r.ativa && r.evidencias >= MIN_EVIDENCIAS_MOTOR && r.perfil === perfil).map((r) => r.regra)).catch(() => []),
      listarMidias(scope, { usaveis: true, limite: 12, para: instrucao })
        .then((ms) => ms.flatMap((m) => (m.analise?.descricao
          ? [{ id: m.id, descricao: m.analise.descricao, pessoas: pessoasDaMidia(m), serve: m.analise.serve_para, marca: marcaAvisada(m.analise) }]
          : [])))
        .catch(() => []),
    ]);
    const paleta = analise?.brand.paleta;
    // Medidas, rosto e quem aparece em cada foto da biblioteca: enquadrar pelo rosto e não trocar o founder por outra pessoa.
    const infos = new Map<string, Promise<InfoMidiaAjuste | null>>();
    const infoMidia = (id: string) => {
      if (!infos.has(id)) {
        infos.set(id, buscarMidia(scope, id).then((m): InfoMidiaAjuste => ({
          largura: m.largura, altura: m.altura, rosto: m.analise?.rosto ?? null, foco: m.analise?.foco ?? { x: 0.5, y: 0.5 },
          pessoas: pessoasDaMidia(m), descricao: m.analise?.descricao, marca: m.analise ? marcaAvisada(m.analise) : null,
        })).catch(() => null));
      }
      return infos.get(id)!;
    };
    // Créditos do piloto (Rodada 11): o ajuste debita antes e estorna se falhar ou voltar com pergunta; a imagem nova, quando há, é uma capa.
    const r = await comCreditos(scope, "ajuste_post", () => ajustarCena(cena, lamina_atual, instrucao, {
      llm,
      regras,
      midias,
      infoMidia,
      marca: { cores: paleta ? [paleta.primaria, paleta.secundaria, paleta.destaque, paleta.fundo, paleta.texto] : [], fontes: cena.fontes },
      // Imagem ilustrativa pela mesma rota das capas (direção sem texto nem rosto real). Rodada 20: paga em créditos, sem
      // limite por dia; só o teto global contra script.
      criarIlustrativa: analise && post
        ? async (descricao, estilo) =>
            comCreditos(scope, "capa_ia", async () => (await criarImagemDoPost({ post: { ...post, direcao_capa: { cena: descricao, estilo } }, brand: analise.brand }, { reservar: () => { if (!reservarUsoImagem(null)) throw new ErroImagem(MSG_TETO_IMAGENS, 503); return true; } })).url)
        : undefined,
    }), { estornarSe: voltouPergunta });
    if (r.status === "ok" && post) {
      const edicao = edicaoDosVinculos(r.cena, postDaCena(cena, post));
      if (edicao) {
        const corpo = corpoDecisaoSchema.safeParse({ analise_id, post_id, decisao: "editado", post, edicao });
        if (corpo.success) emSegundoPlano("decisão da cena", () => registrarDecisao(scope, corpo.data));
      }
    }
    return privateJson(r);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ajuste sem resposta válida")) {
      console.error("[ajuste] cena: resposta inválida duas vezes");
      return privateJson({ codigo: "ajuste_falhou", erro: "Não consegui ajustar agora. Tente de novo ou escreva o pedido de outro jeito." }, 502);
    }
    return privateError(error);
  }
}
