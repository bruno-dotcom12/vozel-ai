// Kit de marca do vídeo (pedido do Bruno, 13/10: a identidade da marca no vídeo sai 100 % automática de QUALQUER site ou @, com o mesmo leitor dos posts).
// Plano: docs/rodada-22-video/estudo-identidade-de-marca-no-video.md (seções 0, 2, 3 e 4). UMA função pura: `montarKitMarcaVideo` lê o que já está salvo
// (BrandProfile, identidade visual, ficha, contexto confirmado e a fala do founder) e devolve o `kit_marca_video`. Sem leitor novo, sem rede, sem IA.
// - Cada campo diz de onde veio (`de`) e quanto confia (`confianca`). Faltou dado: o padrão neutro bom, nunca um palpite por nicho.
// - Nada de tabela nicho -> preset nem regra por caso: tom e energia saem de SINAIS (ficha, arquétipo, paleta, feed e fala; kit-marca-tom.ts).
// - A receita de legenda vem do RANKING de compatibilidade com o catálogo (legenda-catalogo.ts): a marca escolhe a receita e a receita usa a cor, a letra e a forma da marca.
// - O que o Bruno proibiu entra como `limites` fixos: nunca tapar rosto, sem mídia com crédito, sem vídeo de IA, cartão sem fundo (banca 14).
// Não liga em nada: a integração (video/index.ts) é da Lente. Puro (sem Node, sem rede).
import { colorDistance, contrastRatio, ensureContrast, hexToRgb, isNeutral, mix, rgbToHsl, luminance } from "@/lib/color";
import type { BrandProfile, NivelConfianca } from "@/lib/types";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";
import type { FichaMarca } from "@/lib/brand/ficha";
import type { IdentidadeVisual } from "@/lib/render/identidade";
import type { Palavra } from "./contrato";
import { RECEITAS_DE_LEGENDA, RECEITAS_RECOMENDADAS, type IdDaReceitaDeLegenda, type MecanismoDoGrifo, type ReceitaDeLegenda } from "./legenda-catalogo";
import { FONTES_DO_SERVIDOR, PADRAO_SEM_DADO, classeDaLetra, escolherLetra, type ClasseDaLetra } from "./kit-marca-fontes";
import { medirFala, sinaisDoFeed, tomEEnergia, type Energia, type MedidaDaFala, type Nivel, type Registro } from "./kit-marca-tom";

export type { Energia, Nivel, Registro } from "./kit-marca-tom";

export const VERSAO_DO_KIT = 1 as const;
/** Fundo típico do vídeo escurecido sob a legenda: a cor de destaque tem de ler nele (4,5:1, o mínimo de texto normal do catálogo). */
const FUNDO_TIPICO = "#111111";
const MINIMO_CONTRASTE = 4.5;
const BRANCO = "#FFFFFF";

export interface CampoDeCor { hex: string; de: string; confianca: Nivel; /** true: a cor da marca foi clareada para ler sobre o vídeo (mesmo matiz). */ ajustada?: boolean }
export interface CampoDeLetra { familia: string; peso: number; de: string; confianca: Nivel; original: string | null; aproximada: boolean }

export interface OpcaoDoRanking { id: IdDaReceitaDeLegenda; pontos: number; /** true: só opção que o founder escolhe (o motor nunca a recomenda sozinho). */ somente_opcao: boolean; motivos: string[] }

export interface KitMarcaVideo {
  versao: typeof VERSAO_DO_KIT;
  /** "confirmado_pelo_founder": ele mexeu e confirmou. Uma nova leitura da marca não apaga o que ele escolheu. */
  origem: "gerado" | "confirmado_pelo_founder";
  nome: string;
  cores: {
    /** A palavra-chave grifada. */ destaque: CampoDeCor;
    /** A palavra já falada ou a base do texto. */ fala: CampoDeCor;
    /** A segunda cor da marca, para a palavra que importa quando a receita usa duas. */ chave: CampoDeCor;
    /** Cartão ou pílula, só se a receita pedir caixa. */ fundo: CampoDeCor;
    texto_escuro: string; texto_claro: string;
    /** O destaque lê sobre o fundo do vídeo com 4,5:1 ou mais. */ contraste_ok: boolean;
  };
  fontes: {
    legenda: CampoDeLetra;
    gancho: CampoDeLetra;
    numero: CampoDeLetra & { estilo: "italico" | "normal" };
    caixa_alta: { valor: boolean; de: string };
  };
  /** Só com confiança ALTA do leitor. Sem logo seguro: null (nada de selo). */
  logo: { url: string; confianca: Nivel; uso: "selo_no_fim"; cantinho: "inferior_direito"; de: string } | null;
  forma: {
    grifo: { valor: IdentidadeVisual["grifo"]; de: string };
    alinhamento: { valor: IdentidadeVisual["alinhamento"]; de: string };
    cartao: "sem_fundo";
    contorno: "nenhum" | "fino" | "grosso";
    cantos: "vivos" | "arredondados";
    /** true: sem cor de destaque que sirva, o grifo é só por peso (a cor fica na fala). */
    grifo_por_peso: boolean;
  };
  tom: { registro: Registro; energia: Energia; de: string[]; confianca_registro: Nivel; confianca_energia: Nivel; fala: MedidaDaFala | null };
  movimento: { ritmo: "calmo" | "normal" | "rapido"; entrada: "fade" | "sobe" | "corte_seco"; intensidade: "discreta" | "media" | "forte"; de: string };
  legenda: { receita: IdDaReceitaDeLegenda; recomendada: IdDaReceitaDeLegenda; motivo: string; tamanho: "M"; posicao: "area_segura"; ranking: OpcaoDoRanking[] };
  som: { clima: "calmo" | "emotivo" | "animado" | "dramatico"; energia: "baixa" | "media"; tique_na_legenda: false; de: string };
  idioma: { codigo: string; regional: string | null; de: string };
  limites: { cobrir_rosto: false; sem_midia_com_credito: true; sem_video_de_ia: true; cartao_sem_fundo: true };
  avisos: string[];
  /** Resumo para a tela: quanto o kit sabe da marca. "baixa": tudo padrão neutro (marca vazia ou @ pobre). */
  confianca_geral: Nivel;
}

export interface EntradaDoKit {
  /** O perfil lido por `readBrand` (site ou @). null: marca vazia, o kit sai todo no padrão. */
  brand?: BrandProfile | null;
  /** Ausente: usa `brand.identidade`. */
  identidade?: IdentidadeVisual | null;
  /** Ausente: usa `contexto.entendimento.ficha`. */
  ficha?: FichaMarca | null;
  contexto?: ContextoConfirmado | null;
  /** A fala do founder, com tempo por palavra: dá o ritmo quando a marca é pobre. */
  fala?: { palavras: readonly Palavra[]; idioma?: string | null } | null;
  /** O kit já gravado. Confirmado pelo founder: volta como está (a nova leitura não apaga o que ele mexeu). */
  anterior?: KitMarcaVideo | null;
}

// ---------------------------------------------------------------- cores
const hexValido = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
const maiusc = (c: string) => c.toUpperCase();
const nivel = (n: NivelConfianca | undefined, padrao: Nivel = "media"): Nivel => n ?? padrao;

/** Tom de pele (matiz laranja-avermelhado de saturação e luz médias): em foto de @ pessoal é a cor que mais aparece e não é a da marca. */
function tomDePele(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const { h, s, l } = rgbToHsl(rgb);
  return h >= 8 && h <= 42 && s >= 0.18 && s <= 0.62 && l >= 0.3 && l <= 0.82;
}

interface Candidata { hex: string; de: string; confianca: Nivel }

function candidatas(brand: BrandProfile | null, contexto: ContextoConfirmado | null, identidade: IdentidadeVisual | null): { lista: Candidata[]; paletaPobre: boolean } {
  const confCor = nivel(brand?.confianca?.cor, brand ? "media" : "baixa");
  const doContexto = contexto?.paleta;
  const confirmada = contexto?.origem_cor === "confirmada" || contexto?.origem_cor === "declarada";
  const lista: Candidata[] = [];
  const poe = (hex: unknown, de: string, confianca: Nivel) => { if (hexValido(hex)) lista.push({ hex: maiusc(hex), de, confianca }); };
  poe(doContexto?.destaque, "contexto.paleta.destaque", confirmada ? "alta" : "media");
  poe(brand?.paleta.destaque, "brand.paleta.destaque", confCor);
  poe(identidade?.paleta.destaque, "identidade.paleta.destaque", identidade?.origem === "marca" ? "alta" : "media");
  poe(doContexto?.primaria, "contexto.paleta.primaria", confirmada ? "alta" : "media");
  poe(brand?.paleta.primaria, "brand.paleta.primaria", confCor);
  poe(doContexto?.secundaria, "contexto.paleta.secundaria", confirmada ? "alta" : "media");
  poe(brand?.paleta.secundaria, "brand.paleta.secundaria", confCor);
  poe(identidade?.paleta.primaria, "identidade.paleta.primaria", "media");
  poe(identidade?.paleta.secundaria, "identidade.paleta.secundaria", "media");

  const todas = brand?.paleta.todas ?? [];
  const soDeFoto = todas.length > 0 && todas.every((c) => c.fonte === "instagram-print" || c.fonte === "fallback");
  const semDados = !!brand && todas.length > 0 && todas.every((c) => c.fonte === "fallback");
  // Cor insegura sem o founder ter confirmado: o padrão neutro vale mais que uma cor de pelagem, de roupa ou de objeto grande.
  const paletaPobre = !confirmada && (confCor === "baixa" || semDados);
  const doFeedOuSemSite = soDeFoto || brand?.sem_site === true;
  const filtrada = lista.filter((c) => !isNeutral(c.hex) && !(doFeedOuSemSite && c.de.startsWith("brand.") && tomDePele(c.hex)));
  return { lista: filtrada, paletaPobre };
}

/** A cor da marca que lê sobre o vídeo: ela mesma, ou a mesma cor clareada (mesmo matiz). Sem nenhuma que sirva: null. */
function legivel(c: Candidata): CampoDeCor | null {
  if (contrastRatio(c.hex, FUNDO_TIPICO) >= MINIMO_CONTRASTE) return { hex: c.hex, de: c.de, confianca: c.confianca };
  const clara = maiusc(ensureContrast(c.hex, FUNDO_TIPICO, MINIMO_CONTRASTE));
  if (isNeutral(clara) || contrastRatio(clara, FUNDO_TIPICO) < MINIMO_CONTRASTE) return null;
  const rgb = hexToRgb(clara);
  if (!rgb || rgbToHsl(rgb).s < 0.25) return null;
  return { hex: clara, de: c.de, confianca: c.confianca === "alta" ? "media" : c.confianca, ajustada: true };
}

function escolherCores(brand: BrandProfile | null, contexto: ContextoConfirmado | null, identidade: IdentidadeVisual | null, energia: Energia, avisos: string[]): KitMarcaVideo["cores"] & { grifoPorPeso: boolean } {
  const { lista, paletaPobre } = candidatas(brand, contexto, identidade);
  const usaveis = paletaPobre ? [] : lista.flatMap((c) => { const l = legivel(c); return l ? [{ ...l, origem: c.hex }] : []; });
  const destaque = usaveis[0] ?? null;
  const fala: CampoDeCor = { hex: BRANCO, de: "padrao", confianca: "alta" };

  let d: CampoDeCor;
  let grifoPorPeso = false;
  if (destaque) d = { hex: destaque.hex, de: destaque.de, confianca: destaque.confianca, ...(destaque.ajustada ? { ajustada: true } : {}) };
  else if (energia === "alta") d = { hex: "#FFD400", de: "padrao_por_energia", confianca: "baixa" };
  else { d = { hex: BRANCO, de: "padrao", confianca: "baixa" }; grifoPorPeso = true; }
  if (!destaque && brand) avisos.push(paletaPobre ? "Li poucas cores da marca; usei um destaque neutro. Confirme a cor." : "Nenhuma cor da marca lê bem sobre o vídeo; usei um destaque neutro.");

  const diferente = usaveis.find((u) => u.hex !== d.hex && colorDistance(u.hex, d.hex) > 80);
  const chave: CampoDeCor = diferente ? { hex: diferente.hex, de: diferente.de, confianca: diferente.confianca, ...(diferente.ajustada ? { ajustada: true } : {}) } : { ...d };

  const prim = [brand?.paleta.fundo, brand?.paleta.primaria].find((c): c is string => hexValido(c) && !paletaPobre);
  let fundo: CampoDeCor;
  if (hexValido(brand?.paleta.fundo) && !paletaPobre && luminance(brand!.paleta.fundo) < 0.2) fundo = { hex: maiusc(brand!.paleta.fundo), de: "brand.paleta.fundo", confianca: nivel(brand?.confianca?.cor) };
  else if (prim && !isNeutral(prim)) fundo = { hex: maiusc(mix(prim, "#000000", 0.72)), de: "brand.paleta.primaria escurecida", confianca: nivel(brand?.confianca?.cor) };
  else fundo = { hex: FUNDO_TIPICO, de: "padrao", confianca: "alta" };

  return {
    destaque: d, fala, chave, fundo, texto_escuro: FUNDO_TIPICO, texto_claro: BRANCO,
    contraste_ok: contrastRatio(d.hex, FUNDO_TIPICO) >= MINIMO_CONTRASTE && contrastRatio(BRANCO, fundo.hex) >= MINIMO_CONTRASTE,
    grifoPorPeso,
  };
}

// ---------------------------------------------------------------- letras
function escolherFontes(brand: BrandProfile | null, identidade: IdentidadeVisual | null, energia: Energia, registro: Registro, avisos: string[]): KitMarcaVideo["fontes"] {
  const confFonte = nivel(brand?.confianca?.fonte, brand ? "media" : "baixa");
  const confCor = nivel(brand?.confianca?.cor, brand ? "media" : "baixa");
  const sugerida = !!brand?.fontes.sugeridas;
  const doSite = !!brand && !sugerida && confFonte !== "baixa";
  // A leitura serve mesmo com a fonte só sugerida (o par que os posts já escolhem); sem fonte e sem cor confiáveis, vale o padrão (Inter 800, boa em tela pequena).
  const usaLeitura = !!brand && !(confFonte === "baixa" && confCor === "baixa");
  const peso = energia === "alta" ? 800 : energia === "media" ? 700 : 600;
  const avisar = (usada: string, pedido: string | null, papel: string) => { if (pedido && doSite) avisos.push(`Usei ${usada} no ${papel}, no lugar de ${pedido}, que o site usa.`); };

  const corpo = usaLeitura ? (brand?.fontes.original?.corpo ?? brand?.fontes.corpo) || null : null;
  const titulo = identidade?.fonte_titulo ?? (usaLeitura ? (brand?.fontes.original?.titulo ?? brand?.fontes.titulo) || null : null);
  // Legenda de 2 a 3 palavras na tela pequena: só sans (uma serifa fina perde a leitura).
  const l = escolherLetra(corpo, ["sans"], peso);
  const g = escolherLetra(titulo, ["sans", "serifa", "display"], 800);
  if (l.aproximada) avisar(l.familia, l.original, "texto do vídeo");
  if (g.aproximada && identidade?.origem !== "gerada") avisar(g.familia, g.original, "título do vídeo");

  const nivelDaLeitura: Nivel = sugerida ? "baixa" : confFonte;
  const legenda: CampoDeLetra = corpo
    ? { ...l, de: brand?.fontes.original?.corpo ? "fontes.corpo (original)" : "fontes.corpo", confianca: l.aproximada ? "media" : nivelDaLeitura }
    : { familia: PADRAO_SEM_DADO.familia, peso: PADRAO_SEM_DADO.peso, de: "padrao", confianca: "baixa", original: null, aproximada: false };
  const gancho: CampoDeLetra = titulo
    ? { ...g, de: identidade?.fonte_titulo ? "identidade.fonte_titulo" : "fontes.titulo", confianca: g.aproximada ? "media" : identidade?.fonte_titulo && identidade.origem === "marca" ? "alta" : nivelDaLeitura }
    : { ...legenda, peso: 800, de: "padrao" };
  const elegante = registro === "elegante";
  const numero = elegante
    ? { familia: "Instrument Serif", peso: 400, estilo: "italico" as const, de: "tom.registro", confianca: "media" as Nivel, original: null, aproximada: false }
    : { ...gancho, estilo: "normal" as const };
  const caixaAlta = energia === "alta" && registro !== "sobrio" && registro !== "elegante";
  return { legenda, gancho, numero, caixa_alta: { valor: caixaAlta, de: "tom.energia" } };
}

// ---------------------------------------------------------------- ranking da legenda
const GRIFO_QUE_CASA: Record<IdentidadeVisual["grifo"], readonly MecanismoDoGrifo[]> = {
  marcador: ["pilula"],
  palavra_cor: ["cor", "cor_escala", "peso_cor"],
  caixa_invertida: ["pilula"],
  sublinhado: ["peso", "opacidade", "acende"],
};
const NIVEL_ENERGIA: Record<Energia, number> = { baixa: 0, media: 1, alta: 2 };
const PREFERIDAS = new Set<string>(RECEITAS_RECOMENDADAS);

const familiaDaReceita = (r: ReceitaDeLegenda): string | null =>
  Object.keys(FONTES_DO_SERVIDOR).filter((f) => r.fonte.ass.toLowerCase().startsWith(f.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? null;
const classeDaReceita = (r: ReceitaDeLegenda): ClasseDaLetra => { const f = familiaDaReceita(r); return f ? FONTES_DO_SERVIDOR[f].classe : classeDaLetra(r.fonte.ass); };

/** A energia da receita lida dos próprios campos dela (tempo de tela, caixa alta, tipo de grifo, tamanho): sem rótulo à mão. */
export function energiaDaReceita(r: ReceitaDeLegenda): Energia {
  let s = 0;
  s += r.permanenciaS <= 0.3 ? 0.6 : r.permanenciaS <= 0.4 ? 0.3 : r.permanenciaS >= 0.9 ? -0.8 : 0;
  if (r.caixaAlta) s += 0.4;
  s += (["pilula", "cor_escala", "escala_peso"] as MecanismoDoGrifo[]).includes(r.grifo.mecanismo) ? 0.4 : (["acende", "acumula", "opacidade"] as MecanismoDoGrifo[]).includes(r.grifo.mecanismo) ? -0.4 : 0;
  s += r.linhaPx > 80 ? 0.2 : r.linhaPx < 80 ? -0.2 : 0;
  return s > 0.35 ? "alta" : s < -0.25 ? "baixa" : "media";
}

export function rankearLegendas(kit: { cores: KitMarcaVideo["cores"]; fontes: KitMarcaVideo["fontes"]; forma: Pick<KitMarcaVideo["forma"], "grifo">; tom: { registro: Registro; energia: Energia } }): OpcaoDoRanking[] {
  const letraGancho = kit.fontes.gancho;
  const classeDoGancho = FONTES_DO_SERVIDOR[letraGancho.familia]?.classe ?? classeDaLetra(letraGancho.familia);
  const serioOuElegante = kit.tom.registro === "sobrio" || kit.tom.registro === "elegante";
  const ordem = RECEITAS_DE_LEGENDA.filter((r) => r.papel === "base");
  const pontuadas = ordem.map((r, i) => {
    const motivos: string[] = [];
    let p = 0;
    const familia = familiaDaReceita(r);
    const classe = classeDaReceita(r);
    // (a) a letra: a mesma família da legenda, ou o mesmo tipo; marca de letra serifada puxa as receitas serifadas.
    if (familia && familia === kit.fontes.legenda.familia) { p += 3; motivos.push("usa a letra da sua marca"); }
    else if (classe === FONTES_DO_SERVIDOR[kit.fontes.legenda.familia]?.classe) p += 1;
    if (classe === "serifa" && classeDoGancho === "serifa") { p += 1.5; motivos.push("combina com a letra do seu título"); }
    // (b) o grifo da marca.
    if (GRIFO_QUE_CASA[kit.forma.grifo.valor].includes(r.grifo.mecanismo)) { p += 2; motivos.push("grifa a palavra do jeito da sua marca"); }
    // (c) a energia da receita com a da marca.
    const dif = Math.abs(NIVEL_ENERGIA[energiaDaReceita(r)] - NIVEL_ENERGIA[kit.tom.energia]);
    p += 2 - dif;
    if (dif === 0) motivos.push(`tem o ritmo ${kit.tom.energia === "media" ? "médio" : kit.tom.energia} do seu vídeo`);
    // (d) o tom: sério e elegante pedem caixa ou serifa e calma; direto e jovem pedem caixa alta e ritmo.
    const calma = energiaDaReceita(r) !== "alta";
    if (serioOuElegante && (r.caixa || classe === "serifa") && calma) { p += 1; motivos.push("tem o ar sóbrio da marca"); }
    if ((kit.tom.registro === "jovem" || kit.tom.registro === "direto") && (r.caixaAlta || r.grifo.mecanismo === "cor_escala") && !calma) { p += 1; motivos.push("tem a pegada direta da marca"); }
    if (kit.tom.registro === "caloroso" && !r.caixa && !r.caixaAlta) { p += 0.5; motivos.push("tem o jeito próximo da marca"); }
    // (e) o contraste da cor de destaque na receita: sobre a caixa dela, ou sobre o vídeo.
    if (r.grifo.usaCorDaMarca) {
      const fundo = r.caixa ? r.caixa.cor : FUNDO_TIPICO;
      if (contrastRatio(kit.cores.destaque.hex, fundo) >= MINIMO_CONTRASTE) p += 1;
      else { p -= 2; motivos.push("a cor de destaque não lê bem nela"); }
    }
    // A que o Bruno preferiu na banca 13 desempata a favor (frase que se completa e acende).
    if (PREFERIDAS.has(r.id)) p += 0.75;
    return { id: r.id, pontos: Math.round(p * 100) / 100, somente_opcao: !r.automatica, motivos, i };
  });
  return pontuadas.sort((a, b) => b.pontos - a.pontos || a.i - b.i).map((o) => ({ id: o.id, pontos: o.pontos, somente_opcao: o.somente_opcao, motivos: o.motivos }));
}

// ---------------------------------------------------------------- movimento e som
const RITMO_DA_ENERGIA: Record<Energia, KitMarcaVideo["movimento"]["ritmo"]> = { baixa: "calmo", media: "normal", alta: "rapido" };
const INTENSIDADE_DA_ENERGIA: Record<Energia, KitMarcaVideo["movimento"]["intensidade"]> = { baixa: "discreta", media: "media", alta: "forte" };
const ENTRADA_DO_REGISTRO: Record<Registro, KitMarcaVideo["movimento"]["entrada"]> = { sobrio: "fade", elegante: "fade", caloroso: "sobe", jovem: "sobe", direto: "corte_seco" };
const CLIMA: Record<Energia, Record<Registro, KitMarcaVideo["som"]["clima"]>> = {
  baixa: { sobrio: "calmo", elegante: "emotivo", caloroso: "emotivo", direto: "calmo", jovem: "calmo" },
  media: { sobrio: "calmo", elegante: "emotivo", caloroso: "animado", direto: "animado", jovem: "animado" },
  alta: { sobrio: "dramatico", elegante: "dramatico", caloroso: "animado", direto: "animado", jovem: "animado" },
};

// ---------------------------------------------------------------- a função
const LIMITES = { cobrir_rosto: false, sem_midia_com_credito: true, sem_video_de_ia: true, cartao_sem_fundo: true } as const;

export function montarKitMarcaVideo(entrada: EntradaDoKit = {}): KitMarcaVideo {
  if (entrada.anterior?.origem === "confirmado_pelo_founder") return entrada.anterior;
  const brand = entrada.brand ?? null;
  const contexto = entrada.contexto ?? null;
  const identidade = entrada.identidade ?? brand?.identidade ?? null;
  const ficha = entrada.ficha ?? contexto?.entendimento.ficha ?? null;
  const avisos: string[] = [];

  // Tom e energia: sinais da marca e da fala. As cores só entram como sinal quando o leitor confia nelas.
  const corConfiavel = !!brand && brand.confianca?.cor !== "baixa";
  const coresDoTom = [contexto?.paleta?.destaque, contexto?.paleta?.primaria, ...(corConfiavel ? [brand?.paleta.destaque, brand?.paleta.primaria] : [])].filter(hexValido);
  const fala = medirFala(entrada.fala?.palavras ?? null);
  const tom = tomEEnergia({
    tomDaFicha: ficha?.tom, arquetipo: identidade?.arquetipo, cores: coresDoTom,
    feed: sinaisDoFeed(brand?.instagram?.posts.map((p) => p.legenda)), fala,
  });

  const c = escolherCores(brand, contexto, identidade, tom.energia, avisos);
  const { grifoPorPeso, ...cores } = c;
  const fontes = escolherFontes(brand, identidade, tom.energia, tom.registro, avisos);

  const logo: KitMarcaVideo["logo"] = brand?.logo && brand.confianca?.logo === "alta"
    ? { url: brand.logo, confianca: "alta", uso: "selo_no_fim", cantinho: "inferior_direito", de: "brand.logo" } : null;

  const forma: KitMarcaVideo["forma"] = {
    grifo: identidade?.grifo ? { valor: identidade.grifo, de: "identidade.grifo" } : { valor: "marcador", de: "padrao" },
    alinhamento: identidade?.alinhamento ? { valor: identidade.alinhamento, de: "identidade.alinhamento" } : { valor: "centro", de: "padrao" },
    cartao: "sem_fundo",
    contorno: tom.energia === "alta" ? "grosso" : tom.energia === "media" || grifoPorPeso ? "fino" : "nenhum",
    cantos: tom.registro === "caloroso" || tom.registro === "jovem" ? "arredondados" : "vivos",
    grifo_por_peso: grifoPorPeso,
  };

  const ranking = rankearLegendas({ cores, fontes, forma, tom });
  const recomendada = ranking.find((o) => !o.somente_opcao) ?? ranking[0];
  const motivo = recomendada.motivos.length ? `Combina com a marca: ${recomendada.motivos.slice(0, 2).join(" e ")}.` : "A mais segura para o ritmo e as cores da marca.";

  const de = tom.de.length ? tom.de.join(", ") : "padrao";
  const movimento = { ritmo: RITMO_DA_ENERGIA[tom.energia], entrada: ENTRADA_DO_REGISTRO[tom.registro], intensidade: (tom.registro === "sobrio" || tom.registro === "elegante") && tom.energia === "alta" ? "media" as const : INTENSIDADE_DA_ENERGIA[tom.energia], de };
  const clima = CLIMA[tom.energia][tom.registro];
  const regional = ficha?.fala_regional?.usa ? (ficha.fala_regional.jeito ?? "regional") : null;
  const codigo = ficha?.idioma?.trim() || entrada.fala?.idioma?.trim() || "pt-BR";

  const sabe = [cores.destaque.confianca, fontes.legenda.confianca, tom.confianca_registro].filter((n) => n !== "baixa").length;
  const confianca_geral: Nivel = !brand ? "baixa" : sabe >= 3 ? "alta" : sabe >= 1 ? "media" : "baixa";
  if (!brand && !fala) avisos.push("Sem dados da marca nem da fala: o kit saiu no padrão neutro.");

  return {
    versao: VERSAO_DO_KIT, origem: "gerado", nome: brand?.nome || contexto?.empresa || "",
    cores, fontes, logo, forma,
    tom: { registro: tom.registro, energia: tom.energia, de: tom.de, confianca_registro: tom.confianca_registro, confianca_energia: tom.confianca_energia, fala },
    movimento,
    legenda: { receita: recomendada.id, recomendada: recomendada.id, motivo, tamanho: "M", posicao: "area_segura", ranking },
    som: { clima, energia: tom.energia === "baixa" ? "baixa" : "media", tique_na_legenda: false, de },
    idioma: { codigo, regional, de: ficha?.idioma ? "ficha.idioma" : entrada.fala?.idioma ? "fala" : "padrao" },
    limites: LIMITES, avisos, confianca_geral,
  };
}
