import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
import type { BrandProfile, FotoSiteMarca, PostGerado } from "@/lib/types";
import { fotosSiteLigadas, urlFotoDoSite } from "@/lib/brand/fotos-site";
import { chaveDaLamina } from "./chave-lamina";

const COMUNS = new Set("outra outro outras outros mesmo mesma mesmos mesmas depois antes quando onde tambem ainda sempre nunca porque assim entao quanto algum alguma alguns algumas tudo nada muito muita muitos muitas pouco pouca para como mais uma seu sua seus suas com que por dos das esse essa aqui cada voce foto imagem imagens produto produtos link bio marca empresa escolha veja passo etapa nome real site feito feita todo toda pode nao ser tem sao esta isso voce quando onde".split(" "));
function palavras(texto: string): Set<string> {
  return new Set(texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]{3,}/g)?.filter(p => !COMUNS.has(p)).map(p => p.length > 4 ? p.replace(/s$/, "") : p) ?? []);
}
/**
 * R21 (decisão do Bruno, 11/10): foto do site com texto de modelo, selo, faixa ou banner de oferta sobreposto não vira arte
 * ("SUA FRASE/NOME PREFERIDO AQUI!" saiu como se fosse texto nosso). Regra geral: lê o descritor visual já feito (e o alt),
 * sem OCR e sem chamada nova. O nome gravado no produto (peça personalizada) não conta: é o produto, não uma sobreposição.
 */
const SOBREPOSTO = /\b(?:sobrepost[oa]s?|sobreposi[cç][aã]o|marca d['’]?[aá]gua)\b|\b(?:faixa|selo|banner|etiqueta|adesivo|carimbo|tarja|bal[aã]o)\b[^.;]{0,45}(?:texto|escrit|['"“‘’”])|\bseta\b[^.;]{0,25}(?:aponta|sobre)/i;
const TEXTO_DE_MODELO = /\b(?:(?:sua|seu)\s+(?:frase|nome|texto|logo|marca)|(?:nome|frase|texto)\s+(?:aqui|do cliente)|lorem ipsum|placeholder|insira|digite aqui|exemplo de (?:texto|frase))\b|\baqui!?\s*$/i;
export function fotoComTextoSobreposto(foto: Pick<FotoSiteMarca, "alt" | "legenda" | "descricao_visual">): boolean {
  const d = foto.descricao_visual;
  if (d?.sobreposto) return true;
  return SOBREPOSTO.test(d?.descricao ?? "") || TEXTO_DE_MODELO.test(`${foto.alt ?? ""} ${foto.legenda ?? ""} ${d?.descricao ?? ""}`);
}
function intersecao(a: Set<string>, b: Set<string>): string[] { return [...a].filter(p => b.has(p)); }

/** Candidato do DOM não é prova de cliente, resultado, aparência nem licença. */
export interface OrigemFotoSitePost {
  url: string; pagina: string; evidencia: string; criterio: string; chave: string;
}

/** Seleção conservadora pelo assunto da lâmina; não conhece domínios, marcas ou nichos. */
export function comFotosDoSite(post: PostGerado, brand: BrandProfile): PostGerado {
  if (!fotosSiteLigadas() || !brand.fotos_site?.length || post.fio || post.trilho === "founder"
    || ["bastidor", "antes-depois"].includes(post.template) || ["prova", "bastidor", "antes-depois"].includes(post.tipo_pauta ?? "")) return post;
  const fotos = { ...post.fotos_laminas };
  const origens = { ...post.fotos_site_origens };
  let mudou = false;
  // Só descartamos associações automáticas cujo texto mudou; uma foto escolhida pela pessoa prevalece.
  for (const [k, origem] of Object.entries(origens)) {
    if (origem.url === fotos[k] && origem.chave !== chaveDaLamina(post.slides[Number(k)])) {
      delete fotos[k]; delete origens[k]; mudou = true;
    }
  }
  const usadas = new Set(Object.values(fotos));
  // R21: a mesma foto (pela URL ou pelo conteúdo) nunca aparece duas vezes no mesmo post.
  const sha = (url: string) => brand.fotos_site?.find(f => f.url === url)?.verificacao?.sha256;
  const jaUsada = (f: FotoSiteMarca) => usadas.has(f.url) || [...usadas].some(u => { const h = sha(u); return !!h && h === f.verificacao?.sha256; });
  const conjunto = post.slides.map(s => `${s.titulo} ${s.texto}`).join(" ");
  for (let i = 0; i < post.slides.length; i++) {
    const s = post.slides[i];
    if (fotos[String(i)] || (i === 0 && (post.midia_id || post.rosto_midia_id)) || s.visual?.tipo === "foto") continue;
    if (/\b(?:depoimento|antes e depois|cliente real|resultado comprovado)\b/i.test(`${s.titulo} ${s.texto}`)) continue;
    const texto = `${i === 0 ? post.gancho : s.titulo} ${s.texto} ${s.cena ?? ""}`;
    const alvo = palavras(texto);
    const candidatos = brand.fotos_site.map(f => pontuar(f, alvo, i === 0 ? palavras(conjunto) : null))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .filter(r => !decisoesBrunoR21Ligada() || !jaUsada(r.foto))
      .sort((a, b) => b.pontos - a.pontos || Number(usadas.has(a.foto.url)) - Number(usadas.has(b.foto.url)));
    const melhor = candidatos[0];
    if (!melhor) continue;
    fotos[String(i)] = melhor.foto.url;
    origens[String(i)] = { url: melhor.foto.url, pagina: melhor.foto.pagina, evidencia: melhor.foto.evidencia,
      criterio: `${decisoesBrunoR21Ligada() ? "Descrição visual e assunto" : "Correspondência de assunto"}: ${melhor.termos.join(", ")}; ${decisoesBrunoR21Ligada() ? "download validado; candidata do site, sem certificar atributos ou autoria" : "candidata do site, sem certificação visual"}.`, chave: chaveDaLamina(s) };
    usadas.add(melhor.foto.url); mudou = true;
  }
  return mudou ? { ...post, fotos_laminas: fotos, fotos_site_origens: origens } : post;
}
function pontuar(foto: FotoSiteMarca, alvo: Set<string>, capa: Set<string> | null) {
  if (decisoesBrunoR21Ligada() && (!foto.verificacao?.disponivel || foto.descricao_visual?.classe !== "foto" || foto.descricao_visual.borrada || fotoComTextoSobreposto(foto))) return null;
  if (foto.natureza !== "nao_rotulada" || !urlFotoDoSite(foto.url, foto.pagina) || (foto.largura && foto.largura < 400) || (foto.altura && foto.altura < 400)) return null;
  const descricao = palavras(`${foto.alt} ${foto.legenda} ${decisoesBrunoR21Ligada() ? foto.descricao_visual?.descricao ?? "" : ""}`), contexto = palavras(foto.contexto);
  let termos = intersecao(alvo, descricao), secundarios = intersecao(alvo, contexto), fallback = false;
  if (!termos.length && secundarios.length < 2 && capa) {
    termos = intersecao(capa, descricao); secundarios = intersecao(capa, contexto); fallback = true;
  }
  if (!termos.some(t => t.length >= 5) && termos.length < 2 && secundarios.length < 2) return null;
  return { foto, termos: [...new Set([...termos, ...secundarios])], pontos: termos.length * 4 + secundarios.length - (fallback ? 2 : 0) };
}
