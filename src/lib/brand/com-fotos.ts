import { comDescritorVisual } from "./descritor-visual";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import type { BrandProfile } from "@/lib/types";
import { fetchLimited, normalizeUrl, type Buscar } from "./fetch";
import { extrairFotosDoSite, fotosSiteLigadas, reunirFotosDoSite } from "./fotos-site";

/** Marca salva sem inventário: enriquece só fotos, preservando as correções confirmadas pelo founder. */
export async function comAcervoDeFotos(brand: BrandProfile, buscar: Buscar = fetchLimited): Promise<BrandProfile> {
  if (decisoesBrunoR21Ligada() && brand.fotos_site !== undefined) return comDescritorVisual(brand, { buscar });
  if (!fotosSiteLigadas() || brand.fotos_site !== undefined || brand.sem_site || brand.instagram || !brand.url || brand.url.startsWith("@")) return brand;
  try {
    const url = normalizeUrl(brand.url);
    const pagina = await buscar(url, { timeoutMs: 3500, maxBytes: 1_500_000, accept: "text/html" });
    if (!/html/i.test(pagina.contentType)) return { ...brand, fotos_site: [] };
    return await comDescritorVisual({ ...brand, fotos_site: reunirFotosDoSite(extrairFotosDoSite(pagina.body.toString("utf8"), pagina.finalUrl), ...(brand.paginas ?? []).map(p => p.fotos_site)) }, { buscar });
  } catch {
    return { ...brand, fotos_site: [], avisos: [...brand.avisos, "Não consegui ler as fotos do site. Você pode enviar fotos reais dos produtos ou serviços."] };
  }
}
