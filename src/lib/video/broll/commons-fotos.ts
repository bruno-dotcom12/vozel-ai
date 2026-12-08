// Rodada 22, banca 13 (Bruno: "imagens: mix Pixabay + web + IA literal; web só com licença aberta e crédito"): fotos de LUGARES, OBJETOS e OBRAS do Wikimedia Commons, só com licença livre (CC0, domínio público, CC BY,
// CC BY-SA), com autor, licença e página registrados para o crédito. Nunca foto de pessoa (categoria/título de pessoa, retrato). A visão confere cada foto como as do Pixabay. Rede por dependência (testável).
import type { FotoDeBanco } from "./banco-videos";

/** Banca 14 (Bruno): só licença que NÃO exige crédito; CC BY e CC BY-SA saem. */
const LICENCA_ABERTA = /^(CC0.*|Public domain.*|PD.*|Domínio público.*)$/i;
const PESSOA = /\b(people|person|portrait|man|men|woman|women|girl|boy|child|children|selfie|crowd|politician|actor|actress|singer|footballer|athlete|model|faces?)\b/i;
const semHtml = (t: string) => t.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

export interface RespostaCommons { status: number; json: () => Promise<unknown> }

export async function fotosDoCommons(consulta: string, buscar: (url: string) => Promise<RespostaCommons>, max = 8): Promise<FotoDeBanco[]> {
  const q = consulta.trim().slice(0, 80);
  if (!q) return [];
  const url = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrnamespace: "6", gsrsearch: `${q} filetype:bitmap`, gsrlimit: String(Math.min(20, max * 2)), prop: "imageinfo|categories", iiprop: "url|extmetadata|size|mime", iiurlwidth: "1024", cllimit: "30" }).toString()}`;
  let corpo: { query?: { pages?: Record<string, { pageid?: number; title?: string; categories?: { title?: string }[]; imageinfo?: { thumburl?: string; descriptionurl?: string; width?: number; height?: number; mime?: string; extmetadata?: Record<string, { value?: string }> }[] }> } };
  try {
    const r = await buscar(url);
    if (r.status !== 200) return [];
    corpo = (await r.json()) as typeof corpo;
  } catch { return []; }
  const out: FotoDeBanco[] = [];
  for (const p of Object.values(corpo.query?.pages ?? {})) {
    const info = p.imageinfo?.[0];
    if (!p.pageid || !info?.thumburl || !/^https:\/\/upload\.wikimedia\.org\//.test(info.thumburl)) continue;
    if (!/^image\/(jpeg|png)$/.test(info.mime ?? "")) continue;
    const licenca = info.extmetadata?.LicenseShortName?.value ? semHtml(info.extmetadata.LicenseShortName.value) : "";
    if (!licenca || !LICENCA_ABERTA.test(licenca)) continue;
    const textos = [p.title ?? "", ...(p.categories ?? []).map((c) => c.title ?? "")].join(" ");
    if (PESSOA.test(textos)) continue;
    const autor = info.extmetadata?.Artist?.value ? semHtml(info.extmetadata.Artist.value).slice(0, 80) : "autor não informado";
    if ((info.width ?? 0) < 700 || (info.height ?? 0) < 500) continue;
    out.push({ id: `commons:${p.pageid}`, pagina: info.descriptionurl ?? `https://commons.wikimedia.org/?curid=${p.pageid}`, autor, licenca, url: info.thumburl, tags: [(p.title ?? "").replace(/^File:/, "").replace(/\.\w+$/, "")], largura: info.width ?? 0, altura: info.height ?? 0 });
    if (out.length >= max) break;
  }
  return out;
}

/** O crédito que acompanha a foto no post (CC0 e domínio público não exigem, mas o registro fica). */
export const creditoDaFoto = (f: Pick<FotoDeBanco, "autor" | "licenca">): string => `Foto: ${f.autor} / ${f.licenca}`;
