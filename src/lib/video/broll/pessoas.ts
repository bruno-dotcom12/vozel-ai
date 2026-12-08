// Rodada 22, banca 11 (resposta do Bruno, 12/10): FOTO de pessoa pública só quando (a) a frase sobre ela é neutra ou benéfica (nunca acusação, polêmica ou negativo: o Sonnet classifica) e (b) a pessoa é
// identificada SEM erro, e a identidade vem SÓ do metadado da fonte (Wikidata: uma única entidade humana com esse nome, com a propriedade P18 "imagem"; Commons: o arquivo e a licença), NUNCA por reconhecimento
// facial pela visão. Qualquer condição que falhe: o NOME em serifa com selo (o padrão da entidade sem logo). A fonte e a licença da foto ficam registradas. Dependências injetadas (rede, modelo, redução).
import { extrairJson } from "@/lib/engine/schema";
import type { LLM } from "@/lib/llm";
import { slugDaMarca, type RespostaDeLogo } from "./logos";

export type ClasseDaFrase = "neutra" | "beneficia" | "negativa" | "polemica";
export const CLASSES_QUE_LIBERAM: readonly ClasseDaFrase[] = ["neutra", "beneficia"];
/** Licenças livres que aceitamos (o nome vem do Commons, "LicenseShortName"). */
const LICENCA_LIVRE = /^(CC0.*|Public domain.*|PD.*|Domínio público.*)$/i; // banca 14 (Bruno): nada que exija crédito (CC BY etc.); sem foto liberada, o nome em selo
export const MAX_FOTO_BYTES = 60_000;

export interface VereditoDePessoa {
  nome: string;
  /** "foto" só se todas as condições passaram; senão "nome_selo". */
  veredito: "foto" | "nome_selo";
  /** Por que (a condição que falhou ou "todas as condições ok"). */
  motivo: string;
  /** É uma pessoa (Wikidata P31 = humano) com esse nome? Só então entra na tabela de pessoas públicas. */
  ehPessoa: boolean;
  classe?: ClasseDaFrase;
  motivoDaClasse?: string;
  wikidata?: string;
  arquivo?: string;
  licenca?: string;
  autor?: string;
  paginaDoArquivo?: string;
  foto?: { dataUri: string; mime: string };
}

export interface DependenciasDePessoa {
  buscar: (url: string) => Promise<RespostaDeLogo>;
  /** Classifica a frase sobre a pessoa (o Sonnet); sem modelo, nada é liberado. */
  llm: LLM | null;
  /** Reduz a foto para JPEG pequeno (até MAX_FOTO_BYTES); null = não deu. */
  reduzir?: (bytes: Buffer) => Promise<Buffer | null>;
}

export async function classificarFrase(llm: LLM | null, nome: string, frase: string): Promise<{ classe: ClasseDaFrase | null; motivo: string }> {
  if (!llm) return { classe: null, motivo: "sem modelo para classificar" };
  const pedido = `Uma pessoa pública, "${nome}", é citada neste trecho de um vídeo: "${frase.slice(0, 300)}".
Classifique o que o trecho diz SOBRE ${nome}: "neutra" (só cita, apresenta ou descreve), "beneficia" (elogia, reconhece, divulga de forma positiva), "negativa" (critica, culpa, diminui, associa a algo ruim) ou "polemica" (acusação, escândalo, briga, assunto controverso). Na dúvida, "polemica".
Responda só com JSON: {"classe":"neutra|beneficia|negativa|polemica","motivo":"uma frase"}`;
  try {
    const r = extrairJson(await llm.gerar("Você classifica trechos para um editor de vídeo. Responde só com JSON.", pedido)) as { classe?: unknown; motivo?: unknown };
    const c = (["neutra", "beneficia", "negativa", "polemica"] as const).find((x) => x === r?.classe) ?? null;
    return { classe: c, motivo: typeof r?.motivo === "string" ? r.motivo.slice(0, 160) : "" };
  } catch {
    return { classe: null, motivo: "o modelo falhou" };
  }
}

const json = <T>(r: RespostaDeLogo): T | null => { try { return JSON.parse(r.bytes.toString("utf8")) as T; } catch { return null; } };
const semHtml = (t: string) => t.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/** Wikidata: uma ÚNICA entidade com esse rótulo; humana (P31 = Q5) e com imagem (P18). Devolve o Q, o arquivo e se é pessoa. */
export async function entidadeHumanaNoWikidata(nome: string, d: Pick<DependenciasDePessoa, "buscar">): Promise<{ ehPessoa: boolean; q?: string; arquivo?: string; motivo: string }> {
  const q = encodeURIComponent(nome);
  const b = await d.buscar(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q}&language=pt&uselang=pt&limit=6&format=json&origin=*`).catch(() => null);
  const achados = b && b.status === 200 ? json<{ search?: { id?: string; label?: string }[] }>(b)?.search ?? [] : [];
  const mesmos = achados.filter((x) => x.id && slugDaMarca(x.label ?? "") === slugDaMarca(nome));
  if (!mesmos.length) return { ehPessoa: false, motivo: "o Wikidata não tem entidade com esse nome" };
  // todas as entidades com o MESMO nome: se mais de uma é humana, é ambíguo (risco de pôr a pessoa errada)
  const humanas: { q: string; arquivo?: string }[] = [];
  for (const x of mesmos.slice(0, 4)) {
    const c = await d.buscar(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${x.id}&format=json&origin=*`).catch(() => null);
    const claims = c && c.status === 200 ? json<{ claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]> }>(c)?.claims ?? {} : {};
    const ehHumano = (claims.P31 ?? []).some((s) => (s.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id === "Q5");
    if (ehHumano) humanas.push({ q: x.id!, arquivo: (claims.P18 ?? [])[0]?.mainsnak?.datavalue?.value as string | undefined });
  }
  if (!humanas.length) return { ehPessoa: false, motivo: "a entidade com esse nome não é uma pessoa (não é marca com rosto)" };
  if (humanas.length > 1) return { ehPessoa: true, motivo: "ambígua: há mais de uma pessoa com esse nome no Wikidata (risco de pôr a pessoa errada)" };
  if (!humanas[0].arquivo) return { ehPessoa: true, q: humanas[0].q, motivo: "o Wikidata não liga nenhuma imagem (P18) a esta pessoa" };
  return { ehPessoa: true, q: humanas[0].q, arquivo: humanas[0].arquivo, motivo: "ok" };
}

/** A licença do arquivo no Commons (metadado, não a foto). Só licença livre passa. */
export async function licencaDoArquivo(arquivo: string, d: Pick<DependenciasDePessoa, "buscar">): Promise<{ ok: boolean; licenca?: string; autor?: string; pagina?: string; motivo: string }> {
  const titulo = encodeURIComponent(`File:${arquivo}`);
  const r = await d.buscar(`https://commons.wikimedia.org/w/api.php?action=query&titles=${titulo}&prop=imageinfo&iiprop=extmetadata|url&format=json&origin=*`).catch(() => null);
  const pagina = r && r.status === 200 ? Object.values(json<{ query?: { pages?: Record<string, { imageinfo?: { descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }> } }>(r)?.query?.pages ?? {})[0] : undefined;
  const info = pagina?.imageinfo?.[0];
  const licenca = info?.extmetadata?.LicenseShortName?.value ? semHtml(info.extmetadata.LicenseShortName.value) : "";
  if (!info || !licenca) return { ok: false, motivo: "sem metadado de licença no Commons" };
  if (!LICENCA_LIVRE.test(licenca)) return { ok: false, licenca, motivo: `licença "${licenca}" exige crédito (só CC0/domínio público passam)` };
  return { ok: true, licenca, autor: info.extmetadata?.Artist?.value ? semHtml(info.extmetadata.Artist.value).slice(0, 120) : "autor não informado", pagina: info.descriptionurl, motivo: "ok" };
}

/** O veredito de UMA pessoa: classe da frase → identidade por metadado → licença → foto (reduzida). */
export async function resolverPessoa(nome: string, frase: string, d: DependenciasDePessoa): Promise<VereditoDePessoa> {
  const base: VereditoDePessoa = { nome, veredito: "nome_selo", motivo: "", ehPessoa: false };
  const w = await entidadeHumanaNoWikidata(nome, d);
  base.ehPessoa = w.ehPessoa;
  if (!w.ehPessoa) return { ...base, motivo: w.motivo };
  const c = await classificarFrase(d.llm, nome, frase);
  const comClasse = { ...base, ehPessoa: true, ...(c.classe ? { classe: c.classe } : {}), motivoDaClasse: c.motivo };
  if (!c.classe || !CLASSES_QUE_LIBERAM.includes(c.classe)) return { ...comClasse, motivo: c.classe ? `a frase não é neutra nem benéfica (${c.classe}: ${c.motivo})` : `não deu para classificar a frase (${c.motivo})` };
  if (!w.q || !w.arquivo) return { ...comClasse, motivo: w.motivo };
  const lic = await licencaDoArquivo(w.arquivo, d);
  if (!lic.ok) return { ...comClasse, wikidata: w.q, arquivo: w.arquivo, motivo: lic.motivo, ...(lic.licenca ? { licenca: lic.licenca } : {}) };
  const f = await d.buscar(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(w.arquivo)}?width=360`).catch(() => null);
  const mime = f?.contentType.split(";")[0].trim().toLowerCase();
  if (!f || f.status !== 200 || !(mime === "image/jpeg" || mime === "image/png")) return { ...comClasse, wikidata: w.q, arquivo: w.arquivo, licenca: lic.licenca, motivo: "não deu para baixar a foto" };
  const bytes = f.bytes.length <= MAX_FOTO_BYTES ? f.bytes : d.reduzir ? await d.reduzir(f.bytes) : null;
  if (!bytes || bytes.length > MAX_FOTO_BYTES) return { ...comClasse, wikidata: w.q, arquivo: w.arquivo, licenca: lic.licenca, motivo: "foto grande demais e sem como reduzir" };
  return { ...comClasse, veredito: "foto", motivo: "todas as condições ok: frase neutra/benéfica, uma única pessoa com esse nome no Wikidata, foto ligada a ela (P18), licença livre", wikidata: w.q, arquivo: w.arquivo, licenca: lic.licenca, autor: lic.autor, paginaDoArquivo: lic.pagina, foto: { dataUri: `data:${mime === "image/png" ? "image/png" : "image/jpeg"};base64,${bytes.toString("base64")}`, mime: mime === "image/png" ? "image/png" : "image/jpeg" } };
}
