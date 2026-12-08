import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
// Imagens para o Satori: logo e foto pública viram data URI (o Satori não pode depender de rede nem ler WebP).
// Mesma regra de /api/render: arquivo de public/ lido do disco; URL de fora só pelo fetchLimited (SSRF), até 1,5 MB.
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { fetchLimited } from "@/lib/brand/fetch";

// Cache pequeno de imagens baixadas, só com sucessos, para não crescer sem limite.
const LIMITE_CACHE = 60;
const imagens = new Map<string, string>();

const TIPOS_LOCAIS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml", webp: "image/webp" };

/** Arquivo da pasta public (ex.: a logo local de um jurado da banca), sem depender de internet. */
async function dePublic(caminho: string): Promise<{ body: Buffer; contentType: string }> {
  const body = await readFile(path.join(process.cwd(), "public", caminho));
  if (body.length > 1_500_000) throw new Error("imagem grande demais");
  return { body, contentType: TIPOS_LOCAIS[caminho.split(".").pop()!.toLowerCase()] ?? "" };
}

/** Data URI da imagem (public/, https ou já data URI), ou null se não der para usar. Nunca lança erro. */
export async function comoDataUri(url: string | null | undefined): Promise<string | null> {
  if (!url || url.length > 2000 || /\.ico(\?|$)/i.test(url)) return null;
  if (url.startsWith("data:image/")) return url.length < 1_500_000 ? url : null;
  const chave = decisoesBrunoR21Ligada() ? `r21:${url}` : url;
  const salvo = imagens.get(chave);
  if (salvo) return salvo;
  try {
    const { body, contentType } = /^\/[\w./-]+$/.test(url) && !url.includes("..") ? await dePublic(url) : await fetchLimited(url, { timeoutMs: decisoesBrunoR21Ligada() ? 8000 : 3500, maxBytes: decisoesBrunoR21Ligada() ? 12_000_000 : 1_500_000, accept: "image/*" });
    const tipo = contentType.split(";")[0].trim() || (url.endsWith(".svg") ? "image/svg+xml" : "image/png");
    if (!/^image\/(png|jpe?g|svg\+xml|webp|gif)$/.test(tipo) || body.length < 50) return null;
    // O Satori não lê WebP (quebra a arte inteira): vira JPEG antes.
    let normalizada: string | null = null;
    if (decisoesBrunoR21Ligada() && body.length > 1_500_000 && tipo !== "image/svg+xml") {
      const img = sharp(body, { limitInputPixels: 40_000_000 }); const meta = await img.metadata();
      const pipeline = img.rotate().resize({ width:2048,height:2048,fit:"inside",withoutEnlargement:true });
      const bytes = await (meta.hasAlpha ? pipeline.png() : pipeline.jpeg({quality:90})).toBuffer();
      normalizada = `data:image/${meta.hasAlpha ? "png" : "jpeg"};base64,${bytes.toString("base64")}`;
    }
    const uri = normalizada ?? (
      tipo === "image/webp"
        ? `data:image/jpeg;base64,${(await sharp(body).jpeg({ quality: 88 }).toBuffer()).toString("base64")}`
        : `data:${tipo};base64,${body.toString("base64")}`);
    if (imagens.size >= LIMITE_CACHE) imagens.delete(imagens.keys().next().value!);
    imagens.set(chave, uri);
    return uri;
  } catch {
    return null;
  }
}
