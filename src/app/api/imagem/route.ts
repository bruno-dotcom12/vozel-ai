import { z } from "zod";
import { acoesDasImagens, capaIncluidaNaPrimeiraPauta, conferirSaldo, debitarCreditos, extrasSemCreditos, SemCreditos } from "@/lib/creditos";
import { CORS_HEADERS, erro, json, lerJson, options } from "@/lib/http";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { criacaoLiberada } from "@/lib/auth/acesso-sessao";
import { ErroImagem, criarImagemDoPost, criarImagensDoPost, MSG_TETO_IMAGENS, reservarUsoImagem, type ImagensDoPost } from "@/lib/imagem";
import { genteDaConta, postTemRosto } from "@/lib/imagem/gente";
import { quadroDoPost } from "@/lib/rosto/no-post";
import { postSalvoDaConta } from "@/lib/imagem/viral";
import { doPayload, payloadSchema } from "@/lib/render/payload";
import { marcarCusto } from "@/lib/llm/medidor";
import { contaLigada } from "@/lib/auth/conta";
import { requireConta } from "@/lib/auth/scope";
import { cabeNoLimite, MSG_IMAGENS_RAJADA } from "@/lib/workspace/frequency";

// Imagem do post com IA: o Claude escreve a direção de arte, a OpenAI gera a imagem sem texto e devolvemos a URL
// pública no bucket "posts". A arte final sai de /api/render com ?foto=<url>, que põe o texto da marca por cima.
// Rodada 14: post com DNA do viral ganha as imagens pelo DNA (lib/imagem/dna.ts): a capa e até 3 internas geradas, a
// foto real do founder onde o viral mostra o criador, e a resposta traz `fotos_laminas` (índice → URL ou midia:<id>) para
// a arte. A capa do viral sem imagem volta com url null. Cenas (uns 8 s) mais as imagens em paralelo (20 a 60 s cada,
// com referência um pouco mais) mais o upload: 300 s dá folga. Conserto R14: orçamento de 270 s dentro de criarImagensDoPost
// (cada chamada leva o tempo que sobra), o DNA e a mídia do viral vêm do servidor, de quem é o post vem do post salvo na
// conta, e capa + internas de um post são UMA ação (uma reserva, um débito).
export const runtime = "nodejs";
export const maxDuration = 300;

const Entrada = payloadSchema.extend({
  contexto: z
    .object({
      nicho: z.string().trim().max(40).optional(),
      publico: z.string().trim().max(600).optional(),
      tom: z.string().trim().max(400).optional(),
      resumo: z.string().trim().max(1200).optional(),
    })
    .optional(),
  // Rodada 14: de quem é o post e que tipo de pauta (o payload da arte não leva). Com conta, o servidor usa o post salvo
  // e ignora isto; sem conta (nada da conta em jogo), vale o que vier.
  perfil: z
    .object({
      trilho: z.enum(["founder", "empresa"]).optional(),
      tipo_pauta: z.string().trim().max(30).optional(),
      formato_motor: z.string().trim().max(40).optional(),
    })
    .optional(),
  // "Gerar outra" manda 1, 2, 3... para a direção de arte mudar de cena.
  variacao: z.number().int().min(0).max(50).default(0),
  // Tela ao vivo: pede a resposta em NDJSON, com a prévia borrada antes da capa final.
  aoVivo: z.boolean().optional(),
  // Capa que a tela pede sozinha (src/lib/client/capas.ts), não o clique do founder.
  automatica: z.boolean().optional(),
});

export const OPTIONS = options;

export async function POST(req: Request) {
  marcarCusto({ rota: "imagem" });
  // Criação fechada: só quem tem acesso liberado (convite) passa.
  if (!(await criacaoLiberada())) return erro(MSG_CRIACAO_FECHADA, 503);
  const body = Entrada.safeParse(await lerJson(req));
  if (!body.success) {
    return erro("Entrada inválida. Envie { post, brand } no mesmo formato da arte e, se quiser, { contexto, variacao }.", 400, {
      detalhes: body.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`),
    });
  }
  const { contexto, variacao, perfil } = body.data;
  const { post: base, brand } = doPayload(body.data);
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  // Com conta: sem limite por dia nem por IP, só os créditos, o freio de rajada por hora e o teto global (Rodada 20).
  // Só conta a que é gerada de verdade (não a do cache).
  const conta = contaLigada() ? await requireConta().catch(() => null) : null;
  if (conta) marcarCusto({ workspaceId: conta.workspaceId, rota: "imagem" });
  // De quem é o post, o tipo de pauta e o viral de origem: do post salvo na conta, nunca do navegador (auditoria R14,
  // achado 11). Com conta e sem o post salvo (ou salvo sem trilho), o caminho conservador: trilho do founder (nada de rosto
  // inventado no lugar dele); o tipo de pauta do pedido aí só pode deixar a regra mais estrita (sem ele vale o padrão).
  // R17 (Frente C): o post que traz o rosto gravado pelo engine também é conferido contra o salvo (os valores mais estritos
  // valem). Ao vivo o lote ainda não está salvo: aí vale o pedido, que só pode deixar a regra mais estrita.
  const salvo = conta && (base.viral_origem?.dna || postTemRosto(base)) ? await postSalvoDaConta(conta, base.id) : null;
  const perfilDoPost = salvo
    ? { trilho: salvo.trilho ?? ("founder" as const), tipo_pauta: salvo.tipo_pauta, formato_motor: salvo.formato_motor, template_salvo: salvo.template }
    : conta
      ? { trilho: "founder" as const, tipo_pauta: perfil?.tipo_pauta, formato_motor: perfil?.formato_motor }
      : { trilho: perfil?.trilho, tipo_pauta: perfil?.tipo_pauta, formato_motor: perfil?.formato_motor };
  const viralSalvo = salvo?.viral && base.viral_origem ? { viral_origem: { ...base.viral_origem, id: salvo.viral.id, nicho: salvo.viral.nicho } } : {};
  const post = {
    ...base,
    ...viralSalvo,
    ...Object.fromEntries(Object.entries(perfilDoPost).filter(([, v]) => v !== undefined)),
  } as typeof base;
  // A segunda tentativa (quando a conferência recusa a capa) não gasta o freio da conta de novo.
  let contou = false;
  // Créditos do piloto (Rodada 11). Reauditoria (A1): a capa automática da primeira pauta entra nos 15 anunciados (só a
  // cena 0 e a refeita pela checagem, 1); a do founder e a das pautas seguintes custam 2. O saldo é conferido antes de
  // pintar e o débito só vem com a capa entregue: a recusada ou falha não vira cobrança e estorno.
  const incluida = !!conta && !!body.data.automatica && variacao <= 1 && (await capaIncluidaNaPrimeiraPauta(conta, post.id));
  const cobrar = !!conta && !incluida;
  // `imagens`: quantas imagens novas o post vai gerar. O teto global conta imagens e o saldo cobre a faixa de preço
  // (capa e até 3 imagens = uma ação; 5 ou mais = duas; acoesDasImagens).
  const reservar = async (imagens = 1) => {
    if (!conta) return reservarUsoImagem(ip, new Date(), imagens);
    if (!contou) {
      if (!(await cabeNoLimite("capa_ilustrativa", conta))) throw new ErroImagem(MSG_IMAGENS_RAJADA, 429);
      if (cobrar) await conferirSaldo(conta, "capa_ia", { vezes: acoesDasImagens(imagens) });
    }
    if (!reservarUsoImagem(null, new Date(), imagens)) throw new ErroImagem(MSG_TETO_IMAGENS, 503);
    contou = true;
    return true;
  };
  // Quem aparece e as fotos reais do founder (só com conta; sem conta, o automático sem fotos).
  // R15C: o carrossel sem DNA também ganha imagem por lâmina (capa e meio pela cena; decisão do Bruno, 05/10).
  const porLamina = !!post.viral_origem?.dna || post.template === "capa-gancho";
  // R15C (pedido-pessoas): a capa de sempre também segue "quem aparece" (gente anônima com rosto no automático).
  const gente = conta ? await genteDaConta(conta, { post, quadro: quadroDoPost((post.viral_origem as { dna?: { quadro?: string } } | undefined)?.dna?.quadro) }).catch(() => ({})) : {};
  // Sem DNA, a capa de sempre (direção de arte + gpt-image-2); com DNA, as imagens do post pelo viral.
  // Pelo DNA, capa e internas são uma ação: `reservar` roda uma vez por post (limite por IP, do dia da conta e saldo).
  const criar = async (aoParcial?: (dataUrl: string) => void, aoLamina?: (i: number) => void): Promise<ImagensDoPost> => {
    if (porLamina) return criarImagensDoPost({ post: post as never, brand, contexto, variacao, gente }, { reservar, ...(aoLamina ? { aoLamina } : {}) }, aoParcial);
    const capa = await criarImagemDoPost({ post, brand, contexto, variacao, gente }, { reservar }, aoParcial);
    return { capa, fotos_laminas: {}, plano: null, pedirFoto: false, novas: capa.cache ? 0 : 1 };
  };
  const resposta = (r: ImagensDoPost) => ({
    url: r.capa?.url ?? null,
    direcao: r.capa?.direcao.cena ?? "",
    estilo: r.capa?.direcao.estilo ?? null,
    origem_direcao: r.capa?.direcao.origem ?? null,
    cache: r.capa?.cache ?? true,
    ...(r.plano ? { fotos_laminas: r.fotos_laminas, chaves_laminas: r.chaves_laminas ?? {}, pedir_foto: r.pedirFoto } : {}),
    ...(r.capaRecusada ? { capa_recusada: true } : {}),
  });
  /**
   * Alguma imagem nova (capa ou interna) foi entregue: debita UMA ação por post, ao preço da capa (a mesma capa pedida de
   * novo não cobra outra vez). Cache e foto da biblioteca não cobram.
   */
  const debitarEntregue = async (novas: number) => {
    if (!conta || !cobrar || novas <= 0 || !contou) return;
    try {
      await debitarCreditos(conta, "capa_ia", { referencia: `capa:${post.id}:${variacao ?? 0}` });
      // Faixa grande (5 imagens novas ou mais): a segunda ação, com referência própria (não cobra duas vezes se repetir).
      if (acoesDasImagens(novas) === 2) await debitarCreditos(conta, "capa_ia", { referencia: `capa:${post.id}:${variacao ?? 0}:faixa-2` });
    } catch (e) {
      // A capa já foi pintada e entregue: falta de saldo entre a conferência e aqui só fica no log.
      console.error("[imagem] capa entregue sem débito:", (e as Error).message);
    }
  };

  if (body.data.aoVivo) {
    const cod = new TextEncoder();
    const corpo = new ReadableStream<Uint8Array>({
      async start(c) {
        const enviar = (x: unknown) => {
          try {
            c.enqueue(cod.encode(JSON.stringify(x) + "\n"));
          } catch {
            /* fechou */
          }
        };
        try {
          // A prévia borrada da capa e uma linha por lâmina pronta (a tela ignora a de progresso; o proxy vê bytes andando).
          const r = await criar(
            (imagem) => enviar({ tipo: "parcial", imagem }),
            (lamina) => enviar({ tipo: "progresso", lamina }),
          );
          await debitarEntregue(r.novas);
          enviar({ tipo: "pronta", ...resposta(r) });
        } catch (e) {
          if (e instanceof SemCreditos) {
            enviar({ tipo: "erro", status: 402, mensagem: e.message, ...extrasSemCreditos(e) });
            return;
          }
          const status = e instanceof ErroImagem ? e.status : 500;
          if (!(e instanceof ErroImagem)) console.error("[imagem]", (e as Error).message);
          enviar({ tipo: "erro", status, mensagem: e instanceof ErroImagem ? e.message : "Não deu para criar a imagem agora. Tente de novo." });
        } finally {
          c.close();
        }
      },
    });
    return new Response(corpo, { headers: { ...CORS_HEADERS, "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
  }

  try {
    const r = await criar();
    await debitarEntregue(r.novas);
    return json(resposta(r));
  } catch (e) {
    if (e instanceof SemCreditos) return erro(e.message, 402, extrasSemCreditos(e));
    if (e instanceof ErroImagem) return erro(e.message, e.status);
    console.error("[imagem]", (e as Error).message);
    return erro("Não deu para criar a imagem agora. Tente de novo.", 500);
  }
}
