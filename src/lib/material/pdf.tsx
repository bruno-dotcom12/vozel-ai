// PDF do carrossel para o material por DM (Rodada 11, Onda C). Sem IA: cada slide pelos mesmos moldes da arte (R10),
// convertido em JPEG leve, e a página de fechamento com o contato do founder, com link clicável que leva a origem do
// post. Alvo: menos de 2 MB. Só servidor (Satori, sharp e pdf-lib).
import { createElement } from "react";
import { ImageResponse } from "next/og";
import { PDFDocument, PDFName, PDFString } from "pdf-lib";
import sharp from "sharp";
import { fontesDaArte, fontesDaMarca } from "@/lib/render/fonts";
import { carregarFotos, comDnaDoServidor, medirLuz } from "@/lib/render/fotos-arte";
import { fotosDoDna } from "@/lib/render/planta";
import { Arte, limpar, totalDeImagens, type ArteProps } from "@/lib/render/templates";
import { TAMANHOS, temaDaMarca } from "@/lib/render/tema";
import type { BrandProfile, PostGerado } from "@/lib/types";
import { linkDoContato, type ContatoMaterial } from "./dm";
import { botaoDoFechamento, Fechamento } from "./fechamento";

/** Largura final de cada página em px (o slide sai em 1080 e desce para isto) e qualidade do JPEG. */
const LARGURA_JPEG = 900;
const QUALIDADE_JPEG = 80;
/** px da arte por ponto do PDF: 1080 px viram 540 pt (uma página de celular confortável). */
const PX_POR_PT = 2;

export interface PedidoMaterial {
  post: PostGerado;
  brand: BrandProfile;
  contato: ContatoMaterial;
  tom?: string;
  /** Logo em data URI (ou null). */
  logo?: string | null;
  /** Foto da capa em data URI (a mesma da arte do post), ou null. */
  foto?: string | null;
  /** Medidas e rosto da foto da capa (foto da biblioteca), para o recorte seguir o rosto. */
  fotoInfo?: ArteProps["fotoInfo"];
}

async function jpeg(png: ArrayBuffer): Promise<Uint8Array> {
  return new Uint8Array(await sharp(Buffer.from(png)).resize({ width: LARGURA_JPEG }).flatten({ background: "#ffffff" }).jpeg({ quality: QUALIDADE_JPEG, mozjpeg: true }).toBuffer());
}

export async function pdfDoMaterial(p: PedidoMaterial): Promise<Uint8Array> {
  const { brand } = p;
  // Rodada 14: o DNA do viral resolvido como na rota (post sem o DNA no corpo acha pelo id do viral).
  const post = await comDnaDoServidor(p.post);
  const { w, h } = TAMANHOS.feed;
  const tema = temaDaMarca(brand);
  // Rodada 14: com o DNA, as famílias da planta (fontesDaArte); a página de fechamento usa as da marca.
  const [fontesArte, fontesFim] = await Promise.all([fontesDaArte(post, brand, p.tom ?? ""), fontesDaMarca(brand.fontes?.titulo ?? "Inter", brand.fontes?.corpo ?? "Inter", p.tom ?? "")]);
  const fonts = [...fontesArte, ...fontesFim.filter((f) => !fontesArte.some((a) => a.name === f.name && a.weight === f.weight))];
  const logo = p.logo ?? null;
  const link = linkDoContato(p.contato, post);
  const titulo = limpar(post.slides[0]?.titulo || post.gancho);

  const paginas: Uint8Array[] = [];
  for (let s = 0; s < totalDeImagens(post.template, post); s++) {
    // Rodada 14 (A5): as fotos de cada lâmina e a de quem fala, como na rota (a escolhida pelo founder ganha da gerada).
    const extras = await carregarFotos(fotosDoDna(post, s));
    const foto = s === 0 ? (p.foto ?? null) : null;
    // R18: a luz das fotos, como na rota (o véu do texto e o contador leem sobre foto clara).
    const luz = await medirLuz(extras.fotos, { w, h }, foto);
    const props: ArteProps = { post, template: post.template, slide: s, brand, tema, w, h, logo, foto, fotoInfo: s === 0 ? (p.fotoInfo ?? null) : null, fotos: extras.fotos, fotosInfo: extras.infos, luz };
    const png = await new ImageResponse(createElement(Arte, props), { width: w, height: h, fonts }).arrayBuffer();
    paginas.push(await jpeg(png));
  }
  const fim = await new ImageResponse(createElement(Fechamento, { brand, tema, titulo, contato: p.contato, w, h, logo }), { width: w, height: h, fonts }).arrayBuffer();
  paginas.push(await jpeg(fim));

  const doc = await PDFDocument.create();
  doc.setTitle(`${titulo} · ${limpar(brand.nome)}`);
  doc.setAuthor(limpar(brand.nome));
  doc.setCreator("vozel.ai");
  const larg = w / PX_POR_PT;
  const alt = h / PX_POR_PT;
  for (const bytes of paginas) {
    const img = await doc.embedJpg(bytes);
    const pagina = doc.addPage([larg, alt]);
    pagina.drawImage(img, { x: 0, y: 0, width: larg, height: alt });
  }
  // Link clicável em cima do botão do fechamento (o PDF conta de baixo para cima).
  const b = botaoDoFechamento(w, h);
  const ultima = doc.getPage(doc.getPageCount() - 1);
  const anotacao = doc.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [b.x / PX_POR_PT, (h - b.y - b.h) / PX_POR_PT, (b.x + b.w) / PX_POR_PT, (h - b.y) / PX_POR_PT],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(link) },
  });
  ultima.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(anotacao)]));
  return doc.save();
}
