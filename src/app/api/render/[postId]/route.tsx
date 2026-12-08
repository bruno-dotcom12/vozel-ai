import { templateDaSequencia } from "@/lib/render/lista-carrossel";
import { ImageResponse } from "next/og";
import { demoPorId } from "@/lib/engine/demo";
import { TEMPLATES, templateValido } from "@/lib/engine/schema";
import { CORS_HEADERS, erro } from "@/lib/http";
import { idDoSrcMidia } from "@/lib/midias";
import { pngComMetadadoIA } from "@/lib/rosto/provedor";
import { adaptarSlides } from "@/lib/render/adaptar";
import { carregarFotos, comDnaDoServidor, fotoDaBiblioteca, medirLuz } from "@/lib/render/fotos-arte";
import { comoDataUri } from "@/lib/render/imagens";
import { doPayload, payloadSchema } from "@/lib/render/payload";
import { fontesDaArte } from "@/lib/render/fonts";
import { dnaDoPost, fotoGeradaDaLamina, fotosDoDna, origemDaContinuacao } from "@/lib/render/planta";
import { Arte, totalDeImagens } from "@/lib/render/templates";
import { planoDoCarrossel } from "@/lib/render/visual";
import { TAMANHOS, tamanhoPadrao, temaDaMarca, type Tamanho } from "@/lib/render/tema";
import { store } from "@/lib/store";
import type { BrandProfile, PostGerado, TemplateId } from "@/lib/types";

export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Fotos extras da arte (Rodada 10), como src: o slide de foto do carrossel (`visual.foto`, só o slide pedido) e as
 * duas do antes e depois (`visual.foto` dos slides 0 e 1, ou os parâmetros `antes` e `depois`, que valem mais).
 * Rodada 14: com o DNA, a imagem da lâmina pedida (a foto que o founder escolheu ganha da gerada) e a de quem fala.
 */
function fotosPedidas(post: PostGerado, template: TemplateId, slide: number, q: URLSearchParams): Record<string, string> {
  const doVisual = (i: number) => {
    const v = post.slides[i]?.visual;
    return v?.tipo === "foto" && UUID.test(v.midia_id) ? `midia:${v.midia_id}` : null;
  };
  if (template === "antes-depois") {
    const antes = q.get("antes") ?? doVisual(0);
    const depois = q.get("depois") ?? doVisual(1);
    return { ...(antes ? { antes } : {}), ...(depois ? { depois } : {}) };
  }
  if (dnaDoPost({ ...post, template })) return fotosDoDna({ ...post, template }, slide);
  if (process.env.DECISOES_BRUNO_R20 === "1") {
    const registrada = fotoGeradaDaLamina(post, slide);
    if (registrada && !doVisual(slide)) return { [`lamina:${slide}`]: registrada };
  }
  if (template === "capa-gancho") {
    const v = planoDoCarrossel(post)[slide];
    if (v?.tipo === "foto" && UUID.test(v.midia_id)) return { [v.midia_id]: `midia:${v.midia_id}` };
    // R15C: a foto gerada da lâmina do meio do carrossel sem DNA (a capa vem pela ?foto=).
    // A continuação do divisor mostra a imagem da lâmina de origem (a mesma cena).
    const origem = post.slides[slide]?.continua ? origemDaContinuacao(post.slides, slide) : slide;
    const gerada = slide > 0 ? (fotoGeradaDaLamina(post as never, slide) ?? (origem > 0 && origem !== slide ? fotoGeradaDaLamina(post as never, origem) : null)) : null;
    if (gerada) return { [`lamina:${slide}`]: gerada };
  }
  return {};
}

function lerPayload(d: string | null): { post: PostGerado; brand: BrandProfile; tom: string } | null {
  if (!d || d.length > 16_000) return null;
  try {
    const r = payloadSchema.safeParse(JSON.parse(Buffer.from(d, "base64url").toString("utf8")));
    return r.success ? { ...doPayload(r.data), tom: "" } : null;
  } catch {
    return null;
  }
}

async function acharPost(postId: string): Promise<{ post: PostGerado; brand: BrandProfile; tom: string } | null> {
  const analiseId = postId.replace(/-p\d+$/, "");
  const a = demoPorId(analiseId) ?? (await store.buscarAnalise(analiseId).catch(() => null));
  const post = a?.posts.find((p) => p.id === postId);
  return a && post ? { post, brand: a.brand, tom: a.tom_de_voz ?? "" } : null;
}

export async function GET(req: Request, ctx: RouteContext<"/api/render/[postId]">) {
  const { postId } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const doArquivo = await acharPost(postId);
  // Arte pronta da demo dos jurados (imagem única ou lâminas do carrossel, a capa primeiro): enquanto o pedido não
  // personaliza nada, a rota entrega o próprio arquivo de public/, como a interface já faz.
  const prontas = doArquivo ? (doArquivo.post.imagens?.length ? doArquivo.post.imagens : doArquivo.post.imagem ? [doArquivo.post.imagem] : []) : [];
  const laminaPedida = Math.max(0, Math.floor(Number(q.get("slide") ?? 0)) || 0);
  const templatePedido = q.get("template");
  if (prontas.length && templateDaSequencia(doArquivo!.post.template, doArquivo!.post) === doArquivo!.post.template && !q.get("cor") && !q.get("foto") && (!templatePedido || templatePedido === doArquivo!.post.template) && laminaPedida < prontas.length) {
    return Response.redirect(new URL(prontas[laminaPedida], req.url), 307);
  }
  const achado = doArquivo ?? lerPayload(q.get("d"));
  if (!achado) return erro("Post não encontrado.", 404);
  const { brand, tom } = achado;
  // Rodada 14: o ?d= leva só o id do viral de origem; o DNA vem do radar aqui no servidor (A6).
  let post: PostGerado = await comDnaDoServidor({ ...achado.post, template: templateValido(achado.post.template, achado.post.formato) });

  const daSequencia = templateDaSequencia(post.template, post);
  if (daSequencia !== post.template) post = { ...post, template: daSequencia };

  const templateQ = q.get("template") as TemplateId | null;
  const template: TemplateId = templateQ && TEMPLATES.includes(templateQ) ? templateQ : post.template;
  const slidesBase = post.slides.length ? post.slides : [{ titulo: post.gancho, texto: "" }];
  const postAdaptado: PostGerado =
    template === post.template ? { ...post, slides: slidesBase } : { ...post, template, slides: adaptarSlides({ ...post, slides: slidesBase }, template) };
  const total = Math.max(1, totalDeImagens(template, postAdaptado));
  const slide = Math.min(Math.max(0, Math.floor(Number(q.get("slide") ?? 0)) || 0), total - 1);
  const tamanhoQ = q.get("tamanho");
  const tamanho: Tamanho = tamanhoQ && Object.hasOwn(TAMANHOS, tamanhoQ) ? (tamanhoQ as Tamanho) : tamanhoPadrao(post.rede_principal, template === "capa-gancho", (post.viral_origem as { dna?: { quadro?: string } } | undefined)?.dna?.quadro);
  const { w, h } = TAMANHOS[tamanho];

  try {
    const idMidia = idDoSrcMidia(q.get("foto"));
    const [fontes, logo, fotoPublica, daBiblioteca, extras] = await Promise.all([
      fontesDaArte(postAdaptado, brand, tom),
      comoDataUri(brand.logo),
      idMidia ? null : comoDataUri(q.get("foto")),
      idMidia ? fotoDaBiblioteca(idMidia) : null,
      carregarFotos(fotosPedidas(postAdaptado, template, slide, q)),
    ]);
    const foto = daBiblioteca?.uri ?? fotoPublica ?? (process.env.DECISOES_BRUNO_R20 === "1" && slide === 0 ? extras.fotos["lamina:0"] ?? null : null);
    const fotoInfo = daBiblioteca ? { largura: daBiblioteca.largura, altura: daBiblioteca.altura, rosto: daBiblioteca.rosto, foco: daBiblioteca.foco } : null;
    // R18: a luz das fotos no recorte da lâmina: o texto branco sobre foto clara ganha véu e o contador troca de cor até ler.
    const luz = await medirLuz(extras.fotos, { w, h }, foto);
    // O ImageResponse desenha em stream; gerar o PNG aqui dentro deixa qualquer falha cair no catch.
    const desenho = await new ImageResponse(
      <Arte post={postAdaptado} template={template} slide={slide} brand={brand} tema={temaDaMarca(brand, q.get("cor"))} w={w} h={h} logo={logo} foto={foto} fotoInfo={fotoInfo} fotos={extras.fotos} fotosInfo={extras.infos} luz={luz} />,
      { width: w, height: h, fonts: fontes },
    ).arrayBuffer();
    // Foto do founder criada com IA: o PNG baixado só leva o metadado de imagem criada por IA com ROTULAR_ARQUIVO_COMO_IA (hoje desligada, decisão do Bruno).
    const png = daBiblioteca?.gerada_ia || extras.geradaIA ? new Uint8Array(await pngComMetadadoIA(desenho)) : desenho;
    // Arte com foto da biblioteca é da conta: nada de cache público nem CORS aberto.
    return new Response(png, {
      headers: idMidia || extras.daConta
        ? { "content-type": "image/png", "cache-control": "private, max-age=3600" }
        : { ...CORS_HEADERS, "content-type": "image/png", "cache-control": "public, max-age=3600, s-maxage=86400" },
    });
  } catch (e) {
    console.error("[render]", postId, (e as Error).message);
    return erro("Falha ao desenhar a arte.", 500);
  }
}
