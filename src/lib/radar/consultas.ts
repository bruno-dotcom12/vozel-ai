// Consultas do radar para o motor, as telas e o admin. Um filtro só (FiltroRadar) e uma linha só (ViralRadar), venha
// o viral da coleta automática (Meta ou simulada, no banco) ou da base curada (em memória). Sem banco ou com o radar
// vazio, tudo cai na curadoria e a resposta diz isso (origem "curadoria", radar_ligado false) para a tela explicar.
import { NICHOS, type Nicho, type ViralItem } from "@/lib/types";
import { todosOsVirais } from "@/lib/virais";
import { ROTULO_FORMATO, ROTULO_GATILHO_SALVAR } from "./analise-contrato";
import { bancoDoRadarConfigurado, repositorioRadar } from "./banco";
import { idiomaDoTexto } from "./coleta";
import {
  filtroRadarSchema,
  faixaDeSeguidores,
  type FiltroRadar,
  type FiltroRadarEntrada,
  type FormatoRadar,
  type RespostaVirais,
  type RotuloNumero,
  type ViralParecido,
  type ViralRadar,
} from "./contrato";
import { radarLigado } from "./fontes";
import { urlsDasMiniaturas } from "./miniaturas";

const DIA_MS = 86_400_000;

// ---------- Curadoria como fonte ----------

/** Usuário do Instagram no link da curadoria (instagram.com/<usuario>/...), quando houver. */
function usuarioDoLink(link: string | null): string | null {
  const m = link?.match(/instagram\.com\/(?!p\/|reel\/|tv\/)([a-z0-9._]{1,30})/i);
  return m ? m[1].toLowerCase() : null;
}

/** Um item da base curada como linha do radar. Sem data nem múltiplo: vale pelo padrão e pelos números lidos. */
export function curadoriaComoRadar(i: ViralItem): ViralRadar {
  return {
    id: i.id,
    fonte: "curadoria",
    nicho: i.nicho,
    rede: i.rede,
    perfil: { usuario: usuarioDoLink(i.link_fonte), nome: i.autor_ou_marca, seguidores: null, origem: "curadoria", pais: null },
    formato: i.formato,
    tipo_gancho: i.tipo_gancho,
    padrao_id: `${i.formato}--${i.tipo_gancho}`,
    texto_gancho: i.texto_gancho,
    estrutura: i.estrutura,
    padrao_visual: { ...i.padrao_visual, estilo: "" },
    gatilho_salvar: null,
    gatilho_compartilhar: null,
    emocao: null,
    porque: i.por_que_funciona || null,
    serve_de_modelo: true,
    modelo: false,
    legenda_curta: i.texto_gancho.slice(0, 280),
    link: i.link_fonte,
    publicado_em: null,
    lido_em: null,
    numeros: {
      curtidas: i.metricas.curtidas,
      comentarios: i.metricas.comentarios,
      visualizacoes: i.metricas.visualizacoes,
      compartilhamentos: i.metricas.compartilhamentos,
    },
    multiplo: null,
    viral: true,
    verificado: i.status === "verificado",
    idioma: idiomaDoTexto(`${i.texto_gancho} ${i.estrutura.join(" ")}`),
    miniatura_caminho: null,
  };
}

/**
 * O filtro aplicado em memória: vale para a curadoria e confere o que veio do banco. Item sem data (curadoria) não sai
 * pelo período; item sem múltiplo não passa por múltiplo mínimo; faixa de seguidores exige o número.
 */
export function passaNoFiltro(v: ViralRadar, f: FiltroRadar, agora = Date.now()): boolean {
  const em = <T>(lista: readonly T[] | undefined, valor: T | null) => !lista?.length || (valor !== null && lista.includes(valor));
  if (f.nicho && v.nicho !== f.nicho) return false;
  if (f.fontes?.length && !f.fontes.includes(v.fonte)) return false;
  if (f.ids?.length && !f.ids.includes(v.id)) return false;
  if (!em(f.rede, v.rede)) return false;
  if (!em(f.formato, v.formato)) return false;
  if (!em(f.tipo_gancho, v.tipo_gancho)) return false;
  if (!em(f.gatilho_salvar, v.gatilho_salvar)) return false;
  if (!em(f.gatilho_compartilhar, v.gatilho_compartilhar)) return false;
  if (!em(f.emocao, v.emocao)) return false;
  if (!em(f.idioma, v.idioma)) return false;
  if (!em(f.pais, v.perfil.pais)) return false;
  if (!em(f.origem_perfil, v.perfil.origem)) return false;
  if (!em(f.seguidores, faixaDeSeguidores(v.perfil.seguidores))) return false;
  if (f.padrao_id && v.padrao_id !== f.padrao_id) return false;
  if (f.multiplo_min !== undefined && (v.multiplo === null || v.multiplo < f.multiplo_min)) return false;
  if (f.so_verificados && !v.verificado) return false;
  if (f.so_virais && !v.viral) return false;
  if (!f.ids?.length && v.publicado_em) {
    const t = Date.parse(v.publicado_em);
    if (Number.isFinite(t) && agora - t > f.periodo_dias * DIA_MS) return false;
  }
  return true;
}

/** Maior número lido no item (curadoria), para quando não há múltiplo. */
function maiorNumero(v: ViralRadar): ViralParecido["numero"] {
  const pares: [RotuloNumero, number | null][] = [
    ["visualizações", v.numeros.visualizacoes],
    ["compartilhamentos", v.numeros.compartilhamentos],
    ["curtidas", v.numeros.curtidas],
    ["comentários", v.numeros.comentarios],
  ];
  // Compartilhamento vale mais que curtida: aparece se existir, mesmo menor.
  const achado = pares.find(([r, n]) => r === "compartilhamentos" && n) ?? pares.filter(([, n]) => n).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  return achado && achado[1] ? { rotulo: achado[0], valor: achado[1] } : null;
}

/** O link abre o próprio post na rede (não um artigo sobre ele). */
export function linkDaRede(link: string | null): boolean {
  return !!link && /^https:\/\/(www\.|m\.)?(instagram\.com|linkedin\.com|x\.com|twitter\.com|facebook\.com|tiktok\.com|threads\.net)\//i.test(link);
}

/** Número que impressiona o founder: 1 mil curtidas, 100 comentários ou compartilhamentos, 10 mil visualizações. */
export function numeroForte(n: ViralRadar["numeros"]): boolean {
  return (n.curtidas ?? 0) >= 1000 || (n.comentarios ?? 0) >= 100 || (n.compartilhamentos ?? 0) >= 100 || (n.visualizacoes ?? 0) >= 10_000;
}

/**
 * Ordem da curadoria: link do próprio post na rede primeiro, depois número forte, depois verificado, depois o maior
 * número. Artigo sobre o post e número fraco vão para o fim (as telas escondem número fraco).
 */
const ordemCuradoria = (a: ViralRadar, b: ViralRadar) =>
  Number(linkDaRede(b.link)) - Number(linkDaRede(a.link)) ||
  Number(numeroForte(b.numeros)) - Number(numeroForte(a.numeros)) ||
  Number(b.verificado) - Number(a.verificado) ||
  (maiorNumero(b)?.valor ?? 0) - (maiorNumero(a)?.valor ?? 0) ||
  a.id.localeCompare(b.id);

export interface ResultadoBusca {
  virais: ViralRadar[];
  /** Quantos vieram do banco (coleta automática). */
  do_radar: number;
  radar_ligado: boolean;
}

let curadoriaEmCache: { em: number; itens: ViralRadar[] } | null = null;
async function curadoria(): Promise<ViralRadar[]> {
  if (curadoriaEmCache && Date.now() - curadoriaEmCache.em < 5 * 60_000) return curadoriaEmCache.itens;
  const itens = (await todosOsVirais()).map(curadoriaComoRadar);
  curadoriaEmCache = { em: Date.now(), itens };
  return itens;
}
/** Esquece a curadoria em cache (testes e admin depois de salvar um item). */
export function esquecerCuradoria(): void {
  curadoriaEmCache = null;
}

/**
 * Busca com o filtro único: radar (banco) primeiro, na ordem pedida, depois a curadoria (verificados e maiores números
 * primeiro). Falha do banco vira só curadoria (nunca lança por causa do radar).
 */
export async function buscarVirais(entrada: FiltroRadarEntrada = {}, op: { agora?: number; enxuto?: boolean } = {}): Promise<ResultadoBusca> {
  const f = filtroRadarSchema.parse(entrada);
  const agora = op.agora ?? Date.now();
  let doBanco: ViralRadar[] = [];
  const querBanco = !f.fontes?.length || f.fontes.some((x) => x !== "curadoria");
  if (querBanco && bancoDoRadarConfigurado()) {
    try {
      doBanco = (await repositorioRadar().buscarPosts(f, agora, op.enxuto ? { enxuto: true } : undefined)).filter((v) => passaNoFiltro(v, f, agora));
    } catch (e) {
      console.error(`[radar] consulta caiu para a curadoria: ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`);
    }
  }
  const querCuradoria = !f.fontes?.length || f.fontes.includes("curadoria");
  const daCuradoria = querCuradoria ? (await curadoria()).filter((v) => passaNoFiltro(v, f, agora)).sort(ordemCuradoria) : [];
  // Pedido por ids: devolve na ordem dos ids.
  const todos = [...doBanco, ...daCuradoria];
  const virais = f.ids?.length
    ? f.ids.map((id) => todos.find((v) => v.id === id)).filter((v): v is ViralRadar => !!v)
    : todos;
  return { virais: virais.slice(0, f.limite), do_radar: Math.min(doBanco.length, f.limite), radar_ligado: radarLigado() };
}

// ---------- Para as telas ----------

function formatoParaTela(v: ViralRadar): FormatoRadar {
  return v.formato ?? (/reel|video/i.test(v.link ?? "") ? "video" : "carrossel");
}

const umaCasa = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** Linha do radar para a tela. Sem link https, não vai para a tela (o founder precisa poder abrir o original). */
export function paraTela(v: ViralRadar, miniaturas: Record<string, string> = {}): ViralParecido | null {
  if (!v.link || !/^https:\/\//i.test(v.link)) return null;
  const perfil = v.perfil.usuario ? `@${v.perfil.usuario}` : v.perfil.nome;
  return {
    id: v.id,
    origem: v.fonte === "curadoria" ? "curadoria" : "radar",
    perfil: perfil ?? null,
    rede: v.rede,
    formato: formatoParaTela(v),
    gancho: v.texto_gancho || v.legenda_curta.slice(0, 200),
    miniatura: (v.miniatura_caminho && miniaturas[v.miniatura_caminho]) || null,
    // Dado simulado nunca vira prova: sem múltiplo nem número (Artur Castro, PR #31).
    multiplo: v.fonte === "simulada" ? null : umaCasa(v.multiplo),
    numero: v.fonte !== "simulada" && v.multiplo === null ? maiorNumero(v) : null,
    link: v.link,
    data: v.publicado_em ? v.publicado_em.slice(0, 10) : null,
    por_que: v.porque,
    gatilho_salvar: v.gatilho_salvar,
    gatilho_compartilhar: v.gatilho_compartilhar,
  };
}

/**
 * Um viral (do radar ou item da curadoria) no formato da tela, igual em todas as telas (cartão, Resultados, mockups).
 * miniaturas: saída de assinarMiniaturas. null sem link https.
 */
export function paraParecido(v: ViralRadar | ViralItem, miniaturas: Record<string, string> = {}): ViralParecido | null {
  return paraTela("metricas" in v ? curadoriaComoRadar(v) : v, miniaturas);
}

/** Links assinados das miniaturas destes virais ({ caminho: url }). Nunca lança. */
export function assinarMiniaturas(virais: ViralRadar[]): Promise<Record<string, string>> {
  return urlsDasMiniaturas(virais.map((v) => v.miniatura_caminho));
}

async function paraTelaLista(virais: ViralRadar[], limite: number): Promise<ViralParecido[]> {
  // Nas telas, do radar só modelos (nível 2); a curadoria entra como base.
  const escolhidos = virais.filter((v) => (v.fonte === "curadoria" ? v.serve_de_modelo : v.modelo));
  const miniaturas = await urlsDasMiniaturas(escolhidos.slice(0, limite * 2).map((v) => v.miniatura_caminho));
  const out: ViralParecido[] = [];
  const vistos = new Set<string>();
  for (const v of escolhidos) {
    if (out.length >= limite) break;
    const t = paraTela(v, miniaturas);
    // O mesmo post nunca duas vezes (mesmo link em fontes diferentes).
    if (!t || vistos.has(t.link)) continue;
    vistos.add(t.link);
    out.push(t);
  }
  return out;
}

const nomeNicho = (n: Nicho) => NICHOS.find((x) => x.id === n)?.nome ?? n;
const baixa = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const decimal = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");

/**
 * "O que salva no seu nicho": o formato (e o gatilho de salvar, quando a análise diz) que mais aparece entre os virais
 * do radar no período, com a contagem e o múltiplo médio. Sem 3 virais analisados, usa a base curada e diz isso.
 */
export function fraseDoNicho(nicho: Nicho, dias: number, radar: ViralRadar[], base: ViralRadar[]): string | null {
  const grupos = new Map<string, { formato: FormatoRadar; gatilho: string | null; n: number; soma: number; comMultiplo: number }>();
  for (const v of radar) {
    if (!v.formato || !v.modelo) continue;
    const gatilho = v.gatilho_salvar && v.gatilho_salvar !== "nenhum" ? v.gatilho_salvar : null;
    const k = `${v.formato}|${gatilho ?? ""}`;
    const g = grupos.get(k) ?? { formato: v.formato, gatilho, n: 0, soma: 0, comMultiplo: 0 };
    g.n++;
    if (v.multiplo !== null) { g.soma += v.multiplo; g.comMultiplo++; }
    grupos.set(k, g);
  }
  const melhor = [...grupos.values()].sort((a, b) => b.n - a.n || b.soma / Math.max(1, b.comMultiplo) - a.soma / Math.max(1, a.comMultiplo))[0];
  if (melhor && melhor.n >= 3) {
    const formato = baixa(ROTULO_FORMATO[melhor.formato]);
    const oque = melhor.gatilho ? `${ROTULO_GATILHO_SALVAR[melhor.gatilho as keyof typeof ROTULO_GATILHO_SALVAR]} em ${formato}` : ROTULO_FORMATO[melhor.formato];
    const media = melhor.comMultiplo ? `, em média ${decimal(melhor.soma / melhor.comMultiplo)}x o normal do perfil` : "";
    return `${oque} é o que mais aparece entre os virais de ${nomeNicho(nicho)} nos últimos ${dias} dias (${melhor.n} posts${media}).`;
  }
  const porPadrao = new Map<string, { formato: FormatoRadar; n: number }>();
  for (const v of base) if (v.formato) porPadrao.set(v.formato, { formato: v.formato, n: (porPadrao.get(v.formato)?.n ?? 0) + 1 });
  const top = [...porPadrao.values()].sort((a, b) => b.n - a.n)[0];
  if (!top || top.n < 3) return null;
  return `Na nossa base de posts fortes de ${nomeNicho(nicho)}, ${baixa(ROTULO_FORMATO[top.formato])} é o formato que mais se repete (${top.n} posts).`;
}

/** Nota para "o que está salvando agora": múltiplo, com peso para quem tem gatilho claro de salvar e de compartilhar. */
function notaAgora(v: ViralRadar): number {
  const salvar = v.gatilho_salvar && v.gatilho_salvar !== "nenhum" ? 1.3 : 1;
  const compartilhar = v.gatilho_compartilhar && v.gatilho_compartilhar !== "nenhum" ? 1.15 : 1;
  return (v.multiplo ?? 1) * salvar * compartilhar;
}

/**
 * "O que está salvando no seu nicho agora": virais do radar no período (gatilho de salvar pesa), completados pela
 * base curada. Mesmo formato de resposta da rota /api/virais/parecidos.
 */
export async function viraisDoNicho(op: { nicho: Nicho; dias?: 7 | 30 | 90; limite?: number; filtro?: FiltroRadarEntrada; agora?: number }): Promise<RespostaVirais> {
  const dias = op.dias ?? 30;
  const limite = Math.min(Math.max(op.limite ?? 6, 1), 24);
  const [radar, base] = await Promise.all([
    buscarVirais({ ...op.filtro, nicho: op.nicho, periodo_dias: dias, fontes: ["meta-business-discovery", "simulada"], limite: 100 }, { agora: op.agora }),
    buscarVirais({ ...op.filtro, nicho: op.nicho, periodo_dias: dias, fontes: ["curadoria"], limite: 100 }, { agora: op.agora }),
  ]);
  const doRadar = [...radar.virais].sort((a, b) => notaAgora(b) - notaAgora(a));
  const virais = await paraTelaLista([...doRadar, ...base.virais], limite);
  return {
    virais,
    origem: virais.some((v) => v.origem === "radar") ? "radar" : "curadoria",
    radar_ligado: radar.radar_ligado,
    frase_nicho: fraseDoNicho(op.nicho, dias, radar.virais, base.virais),
  };
}

/**
 * "Ver virais parecidos", só do nicho do post (auditoria B2: exemplo de outro mercado nunca aparece como "do seu
 * nicho"): os virais que o post usou e são do nicho, depois o mesmo padrão (radar, depois base curada do nicho) e,
 * faltando, os melhores do nicho (radar, depois base). Por cima disso, mesmo formato antes dos outros e vídeo por
 * último. Radar e base são buscados separados, cada um com o seu limite:
 * virais do radar que não são modelo não tiram a base da lista (A6). Vazio só quando o nicho não tem nada. Sem padrão
 * nem ids, é viraisDoNicho.
 */
export async function viraisParecidos(op: { nicho: Nicho; padrao_id?: string; ids?: string[]; excluir?: string[]; limite?: number; agora?: number }): Promise<RespostaVirais> {
  const limite = Math.min(Math.max(op.limite ?? 3, 1), 12);
  // Revisão da R13: o viral de origem do post nunca aparece aqui (a lista mostra o @ e o link do post).
  const fora = new Set(op.excluir ?? []);
  if (fora.size) {
    const ids = op.ids?.filter((x) => !fora.has(x));
    const r = await viraisParecidos({ ...op, ids: ids?.length ? ids : undefined, excluir: undefined, limite: Math.min(12, limite + fora.size) });
    return { ...r, virais: r.virais.filter((v) => !fora.has(v.id)).slice(0, limite) };
  }
  if (!op.padrao_id && !op.ids?.length) return viraisDoNicho({ nicho: op.nicho, limite, agora: op.agora });
  const agora = op.agora;
  const radar = ["meta-business-discovery", "simulada"] as const;
  const [porId, radarPadrao, basePadrao, radarNicho, baseNicho] = await Promise.all([
    op.ids?.length ? buscarVirais({ ids: op.ids.slice(0, 12), so_virais: false, limite: 12 }, { agora }) : null,
    op.padrao_id ? buscarVirais({ nicho: op.nicho, padrao_id: op.padrao_id, periodo_dias: 90, fontes: [...radar], limite: 50 }, { agora }) : null,
    op.padrao_id ? buscarVirais({ nicho: op.nicho, padrao_id: op.padrao_id, fontes: ["curadoria"], limite: 50 }, { agora }) : null,
    buscarVirais({ nicho: op.nicho, periodo_dias: 90, fontes: [...radar], limite: 100 }, { agora }),
    buscarVirais({ nicho: op.nicho, fontes: ["curadoria"], limite: 100 }, { agora }),
  ]);
  const doNichoPorId = (porId?.virais ?? []).filter((v) => v.nicho === op.nicho);
  const radarDoNicho = [...radarNicho.virais].sort((a, b) => notaAgora(b) - notaAgora(a));
  const fila = [...doNichoPorId, ...(radarPadrao?.virais ?? []), ...(basePadrao?.virais ?? []), ...radarDoNicho, ...baseNicho.virais];
  const unicos = fila.filter((v, i) => v.nicho === op.nicho && fila.findIndex((x) => x.id === v.id) === i);
  // Os virais que o post usou primeiro, depois o mesmo formato do post, depois os outros; vídeo sempre por último (o
  // catálogo vivo ignora vídeo até a Rodada 7). A ordem dentro de cada grupo não muda.
  const formato = op.padrao_id?.split("--")[0] ?? null;
  const doPost = new Set(doNichoPorId.map((v) => v.id));
  const grupo = (v: ViralRadar) => (v.formato === "video" ? 3 : doPost.has(v.id) ? 0 : formato && v.formato === formato ? 1 : 2);
  const ordenados = unicos.map((v, i) => ({ v, i })).sort((a, b) => grupo(a.v) - grupo(b.v) || a.i - b.i).map((x) => x.v);
  const virais = await paraTelaLista(ordenados, limite);
  return {
    virais,
    origem: virais.some((v) => v.origem === "radar") ? "radar" : "curadoria",
    radar_ligado: radarNicho.radar_ligado,
    frase_nicho: fraseDoNicho(op.nicho, 90, [...(radarPadrao?.virais ?? []), ...radarNicho.virais], baseNicho.virais),
  };
}
