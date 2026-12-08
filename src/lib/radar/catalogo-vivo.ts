import { motivoModeloNaoDuravel } from "./modelos-duraveis";
// Catálogo vivo do nicho: os padrões (formato + tipo de gancho) da base curada e os que aparecem nos virais do radar,
// cada um com a força no nicho. A nota é interna (ordena e escolhe o que o motor escreve) e nunca aparece para o
// founder: ele vê a prova, uma frase com número real ("9 virais em fintech nos últimos 90 dias, em média 6x o normal
// do perfil"). Força = virais recentes do radar (peso para os últimos 30 dias e para o múltiplo), presença na base
// curada e, quando houver 3 contas ou mais no nicho, o que salvou e compartilhou nos posts dos clientes.
// Sem radar e sem números de clientes, a ordem é exatamente a de padroesDoNicho (o motor não muda).
import { NICHOS, type Formato, type Nicho, type PadraoViral, type TipoGancho, type ViralItem } from "@/lib/types";
import { construirCatalogo, FORMATOS, GANCHOS, padroesDoNicho } from "@/lib/virais/catalogo";
import { buscarVirais } from "./consultas";
import {
  ehModelo,
  MIN_MODELOS_COMPROVADO,
  MIN_PERFIS_COMPROVADO,
  type FiltroRadarEntrada,
  type ForcaPadrao,
  type GatilhoCompartilhar,
  type GatilhoSalvar,
  type ReferenciaNicho,
  type ViralRadar,
} from "./contrato";

const DIA_MS = 86_400_000;

/** Números dos posts dos clientes do nicho por padrão (agregado anônimo). */
export interface SinalClientes {
  padrao_id: string | null;
  formato: string | null;
  posts: number;
  taxa_salvar_compartilhar: number;
}

export interface OpcoesCatalogoVivo {
  filtro?: FiltroRadarEntrada;
  agora?: number;
  /** Itens da curadoria (testes); padrão: todosOsVirais(). */
  itens?: ViralItem[];
  /** Virais do radar já buscados (testes); padrão: buscarVirais no nicho, 90 dias. */
  vivos?: ViralRadar[];
  /** Agregado dos clientes do nicho (padrão: metricasDoNicho). */
  clientes?: SinalClientes[];
}

const maisComum = <T extends string>(xs: (T | null)[]): T | null => {
  const conta = new Map<T, number>();
  for (const x of xs) if (x && x !== "nenhum") conta.set(x, (conta.get(x) ?? 0) + 1);
  return [...conta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
};

/** Padrão que só existe no radar (sem item na curadoria): montado do mesmo jeito que construirCatalogo. */
export function padraoDoRadar(formato: Formato, tipo: TipoGancho, nicho: Nicho, virais: ViralRadar[]): PadraoViral {
  const f = FORMATOS[formato];
  const g = GANCHOS[tipo];
  const porque = virais.find((v) => v.porque)?.porque ?? "";
  return {
    id: `${formato}--${tipo}`,
    nome: `${f.nome} com gancho de ${g.nome.toLowerCase()}`,
    formato,
    tipo_gancho: tipo,
    descricao: `${f.descricao[0].toUpperCase()}${f.descricao.slice(1)}. ${porque}`.slice(0, 420),
    modelo_gancho: g.modelo,
    nichos: [nicho],
    frequencia: 0,
    exemplos: [],
    template_sugerido: f.template,
  };
}

/** Modelo do radar (nível 2) que ensina um padrão de post estático ou carrossel. */
function ensinaPadrao(v: ViralRadar): v is ViralRadar & { formato: Formato; tipo_gancho: TipoGancho; padrao_id: string } {
  return (v.modelo ?? ehModelo(v)) && motivoModeloNaoDuravel(v) === null && !!v.formato && v.formato !== "video" && !!v.tipo_gancho && !!v.padrao_id;
}

/**
 * Força de cada padrão. Radar (só modelos): cada um conta 1 nos últimos 30 dias e 0,6 de 30 a 90, vezes um fator do
 * múltiplo (log, para um 40x não apagar o resto). Base: frequência no nicho sobre o maior do nicho. Clientes do nicho
 * (3 contas ou mais): taxa de salvamentos + compartilhamentos sobre a mediana dos padrões do nicho, que sobe ou
 * derruba. Padrão comprovado (3+ modelos de 2+ perfis): a nota vem do radar e dos clientes, e ele fica sempre acima dos
 * não comprovados na ordem.
 */
export function calcularForcas(
  padroes: PadraoViral[],
  doNicho: Map<string, number>,
  vivos: ViralRadar[],
  clientes: SinalClientes[],
  agora = Date.now(),
): Map<string, ForcaPadrao> {
  const porPadrao = new Map<string, ViralRadar[]>();
  for (const v of vivos) if (ensinaPadrao(v)) porPadrao.set(v.padrao_id, [...(porPadrao.get(v.padrao_id) ?? []), v]);
  const pontosRadar = new Map<string, number>();
  for (const [id, vs] of porPadrao) {
    pontosRadar.set(
      id,
      vs.reduce((s, v) => {
        const idade = v.publicado_em ? (agora - Date.parse(v.publicado_em)) / DIA_MS : 60;
        const recencia = idade <= 30 ? 1 : 0.6;
        const mult = v.multiplo ? 1 + Math.log2(Math.max(1, v.multiplo)) / 4 : 1;
        return s + recencia * mult;
      }, 0),
    );
  }
  const maxRadar = Math.max(0, ...pontosRadar.values());
  const maxBase = Math.max(1, ...doNicho.values());
  const taxas = clientes.filter((c) => c.padrao_id && c.posts >= 3).map((c) => c.taxa_salvar_compartilhar);
  const medTaxa = taxas.length ? [...taxas].sort((a, b) => a - b)[Math.floor(taxas.length / 2)] : 0;
  const out = new Map<string, ForcaPadrao>();
  for (const p of padroes) {
    const vs = porPadrao.get(p.id) ?? [];
    const comMult = vs.filter((v) => v.multiplo !== null);
    const r = maxRadar ? (pontosRadar.get(p.id) ?? 0) / maxRadar : 0;
    const b = (doNicho.get(p.id) ?? 0) / maxBase;
    const cli = clientes.find((c) => c.padrao_id === p.id && c.posts >= 3);
    const c = cli && medTaxa > 0 ? Math.min(1, cli.taxa_salvar_compartilhar / (2 * medTaxa)) : null;
    const gatilhoClaro = vs.some((v) => v.gatilho_salvar && v.gatilho_salvar !== "nenhum") ? 0.05 : 0;
    const perfis = new Set(vs.map((v) => v.perfil.usuario ?? v.id)).size;
    const comprovado = vs.length >= MIN_MODELOS_COMPROVADO && perfis >= MIN_PERFIS_COMPROVADO;
    // Comprovado: radar e clientes (0,65 + 0,35). Não comprovado, com radar: radar 0,5 + base 0,25 + clientes 0,25
    // (sem clientes, o peso deles vai para o radar e a base). Sem radar: base e clientes.
    const nota = comprovado
      ? c !== null
        ? 0.65 * r + 0.35 * c
        : r
      : maxRadar
        ? c !== null
          ? 0.5 * r + 0.25 * b + 0.25 * c
          : 0.65 * r + 0.35 * b
        : c !== null
          ? 0.6 * b + 0.4 * c
          : b;
    out.set(p.id, {
      nota: Math.round(Math.min(1, nota + gatilhoClaro) * 1000) / 1000,
      comprovado,
      perfis,
      virais_90d: vs.length,
      multiplo_medio: comMult.length ? Math.round((comMult.reduce((s, v) => s + (v.multiplo ?? 0), 0) / comMult.length) * 10) / 10 : null,
      na_base: doNicho.get(p.id) ?? 0,
      gatilho_salvar: maisComum<GatilhoSalvar>(vs.map((v) => v.gatilho_salvar)),
      gatilho_compartilhar: maisComum<GatilhoCompartilhar>(vs.map((v) => v.gatilho_compartilhar)),
      ...(vs.some((v) => v.fonte === "simulada") ? { tem_simulados: true as const } : {}),
    });
  }
  return out;
}

/**
 * Ordena os comprovados primeiro, depois pela nota, mantendo variedade de formato: nos 8 primeiros, no máximo 2 do
 * mesmo formato (sobra vai para o fim). Empate mantém a ordem de padroesDoNicho.
 */
export function ordenarComVariedade(refs: ReferenciaNicho[]): ReferenciaNicho[] {
  const ordenados = refs
    .map((r, i) => ({ r, i }))
    .sort((a, b) => Number(b.r.forca.comprovado) - Number(a.r.forca.comprovado) || b.r.forca.nota - a.r.forca.nota || a.i - b.i)
    .map((x) => x.r);
  const primeiros: ReferenciaNicho[] = [];
  const depois: ReferenciaNicho[] = [];
  const porFormato = new Map<string, number>();
  for (const r of ordenados) {
    const n = porFormato.get(r.padrao.formato) ?? 0;
    if (primeiros.length < 8 && n >= 2) depois.push(r);
    else {
      primeiros.push(r);
      porFormato.set(r.padrao.formato, n + 1);
    }
  }
  return [...primeiros, ...depois];
}

async function clientesDoNicho(nicho: Nicho): Promise<SinalClientes[]> {
  try {
    const { metricasDoNicho } = await import("@/lib/publicacao/metricas");
    return await metricasDoNicho(nicho, 90);
  } catch {
    return [];
  }
}

/**
 * Os padrões do nicho com exemplos da curadoria, virais vivos do radar (até 3, maior múltiplo) e a força, do mais
 * forte para o mais fraco. Nunca lança: sem banco, é a curadoria na ordem de sempre.
 */
export async function catalogoVivoDoNicho(nicho: Nicho, max = 10, op: OpcoesCatalogoVivo = {}): Promise<ReferenciaNicho[]> {
  const agora = op.agora ?? Date.now();
  const itens: ViralItem[] = op.itens ?? (await (await import("@/lib/virais")).todosOsVirais());
  const [vivos, clientes] = await Promise.all([
    op.vivos ??
      buscarVirais({ ...op.filtro, nicho, periodo_dias: 90, fontes: ["meta-business-discovery", "simulada"], limite: 100 }, { agora })
        .then((r) => r.virais)
        .catch(() => [] as ViralRadar[]),
    op.clientes ?? clientesDoNicho(nicho),
  ]);
  const catalogo = construirCatalogo(itens);
  // Todos os padrões do nicho (a ordem de sempre) e os que só o radar mostrou.
  const base = padroesDoNicho(catalogo, nicho, catalogo.length);
  const ids = new Set(base.map((p) => p.id));
  const soRadar: PadraoViral[] = [];
  for (const v of vivos) {
    if (!ensinaPadrao(v) || ids.has(v.padrao_id)) continue;
    ids.add(v.padrao_id);
    soRadar.push(padraoDoRadar(v.formato, v.tipo_gancho, nicho, vivos.filter((x) => x.padrao_id === v.padrao_id)));
  }
  const padroes = [...base, ...soRadar];
  const doNicho = new Map<string, number>();
  for (const i of itens) if (i.nicho === nicho) doNicho.set(`${i.formato}--${i.tipo_gancho}`, (doNicho.get(`${i.formato}--${i.tipo_gancho}`) ?? 0) + 1);
  const forcas = calcularForcas(padroes, doNicho, vivos, clientes, agora);
  const porId = new Map(itens.map((i) => [i.id, i]));
  const refs: ReferenciaNicho[] = padroes.map((padrao) => ({
    padrao,
    exemplos: padrao.exemplos.map((id) => porId.get(id)).filter((x): x is ViralItem => !!x).slice(0, 3),
    vivos: vivos
      .filter((v) => ensinaPadrao(v) && v.padrao_id === padrao.id)
      .sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0))
      .slice(0, 3),
    forca: forcas.get(padrao.id)!,
  }));
  const semSinalNovo = !vivos.some(ensinaPadrao) && !clientes.some((c) => c.posts >= 3);
  // Sem radar nem clientes: a ordem de padroesDoNicho (com variedade), igual ao motor de antes.
  const ordem = semSinalNovo ? padroesDoNicho(catalogo, nicho, max).map((p) => refs.find((r) => r.padrao.id === p.id)!) : ordenarComVariedade(refs);
  return ordem.slice(0, max);
}

const nomeNicho = (n: Nicho) => NICHOS.find((x) => x.id === n)?.nome ?? n;
const decimal = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");


/**
 * A prova do "Por que este post": sempre positiva, com número real e o recorte dito. Padrão comprovado primeiro;
 * depois os clientes do nicho; depois o melhor modelo do radar no nicho ("Nx o normal do perfil"); por último,
 * quantas vezes aparece na base curada do nicho. A limitação (ainda não é padrão
 * comprovado) vai à parte, em notaDaProva. Radar simulado avisa. undefined sem nada a dizer.
 */
export function provaDoPadrao(ref: Pick<ReferenciaNicho, "forca" | "vivos"> & { exemplos?: ViralItem[] }, nicho: Nicho, clientes?: SinalClientes | null, agora = Date.now()): string | undefined {
  const f = ref.forca;
  // Dado simulado nunca vira prova: com algum simulado no grupo, nenhuma frase com número (Artur Castro, PR #31).
  if (f.tem_simulados || ref.vivos.some((v) => v.fonte === "simulada")) return undefined;
  const nome = nomeNicho(nicho);
  if (f.comprovado) {
    const media = f.multiplo_medio ? `, em média ${decimal(f.multiplo_medio)}x o normal de cada perfil` : "";
    return `Deu certo em ${f.virais_90d} posts de ${f.perfis} perfis diferentes de ${nome} nos últimos 90 dias${media}.`;
  }
  if (clientes && clientes.posts >= 3 && clientes.taxa_salvar_compartilhar > 0) {
    const por100 = clientes.taxa_salvar_compartilhar * 100;
    return `Nos posts de outros clientes de ${nome}, ${decimal(por100)} salvamentos e compartilhamentos a cada 100 pessoas alcançadas.`;
  }
  const vivo = ref.vivos.find((v) => v.multiplo);
  if (vivo?.multiplo) {
    const dias = vivo.publicado_em ? Math.max(1, Math.round((agora - Date.parse(vivo.publicado_em)) / DIA_MS)) : null;
    return `Um post assim teve ${decimal(vivo.multiplo)}x o normal do perfil${dias ? `, há ${dias} ${dias === 1 ? "dia" : "dias"}` : ""}.`;
  }
  // Base curada: só o sinal principal (quantas vezes o padrão aparece no nicho). Nada de nome de pessoa ou marca de
  // fora nem número solto (a banca cega leu "Mark Cuban teve 679.203 visualizações" como prova de outro mundo).
  if (f.na_base >= 2) return `Aparece ${f.na_base} vezes entre os posts fortes de ${nome} que acompanhamos.`;
  return undefined;
}

/** A limitação da prova, numa nota curta à parte (só quando ainda não é padrão comprovado e há prova). */
export function notaDaProva(ref: Pick<ReferenciaNicho, "forca">): string | undefined {
  return ref.forca.comprovado ? undefined : "Ainda estamos juntando mais casos como este no seu nicho.";
}

// ---------- Padrões de vídeo (Reels) ----------

/** Um padrão de vídeo do nicho (tipo de gancho em Reels), com a força e os modelos. Guia os roteiros de vídeo. */
export interface PadraoVideo {
  id: string;
  nome: string;
  tipo_gancho: TipoGancho;
  forca: ForcaPadrao;
  /** Modelos do radar com este padrão, maior múltiplo primeiro (até 3). */
  vivos: ViralRadar[];
}

/** Modelo do radar em vídeo que ensina um padrão de vídeo. */
function ensinaVideo(v: ViralRadar): v is ViralRadar & { tipo_gancho: TipoGancho; padrao_id: string } {
  return (v.modelo ?? ehModelo(v)) && motivoModeloNaoDuravel(v) === null && v.formato === "video" && !!v.tipo_gancho && !!v.padrao_id;
}

/**
 * Padrões de vídeo do nicho pelos modelos do radar (90 dias): comprovado com 3+ modelos de 2+ perfis, como os de post.
 * Ordem: comprovados primeiro, depois mais modelos, depois maior múltiplo médio.
 */
export function padroesDeVideo(vivos: ViralRadar[]): PadraoVideo[] {
  const grupos = new Map<string, (ViralRadar & { tipo_gancho: TipoGancho })[]>();
  for (const v of vivos) if (ensinaVideo(v)) grupos.set(v.padrao_id, [...(grupos.get(v.padrao_id) ?? []), v]);
  const maior = Math.max(1, ...[...grupos.values()].map((g) => g.length));
  const out: PadraoVideo[] = [...grupos.entries()].map(([id, vs]) => {
    const perfis = new Set(vs.map((v) => v.perfil.usuario ?? v.id)).size;
    const comMult = vs.filter((v) => v.multiplo !== null);
    const multiplo_medio = comMult.length ? Math.round((comMult.reduce((s, v) => s + (v.multiplo ?? 0), 0) / comMult.length) * 10) / 10 : null;
    const tipo = vs[0].tipo_gancho;
    return {
      id,
      nome: `Vídeo com gancho de ${GANCHOS[tipo].nome.toLowerCase()}`,
      tipo_gancho: tipo,
      forca: {
        nota: Math.round((vs.length / maior) * 1000) / 1000,
        comprovado: vs.length >= MIN_MODELOS_COMPROVADO && perfis >= MIN_PERFIS_COMPROVADO,
        virais_90d: vs.length,
        perfis,
        multiplo_medio,
        na_base: 0,
        gatilho_salvar: maisComum<GatilhoSalvar>(vs.map((v) => v.gatilho_salvar)),
        gatilho_compartilhar: maisComum<GatilhoCompartilhar>(vs.map((v) => v.gatilho_compartilhar)),
        ...(vs.some((v) => v.fonte === "simulada") ? { tem_simulados: true as const } : {}),
      },
      vivos: [...vs].sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0)).slice(0, 3),
    };
  });
  return out.sort(
    (a, b) => Number(b.forca.comprovado) - Number(a.forca.comprovado) || b.forca.virais_90d - a.forca.virais_90d || (b.forca.multiplo_medio ?? 0) - (a.forca.multiplo_medio ?? 0),
  );
}

/** Padrões de vídeo do nicho no banco (90 dias). Nunca lança: sem banco, lista vazia. */
export async function padroesDeVideoDoNicho(nicho: Nicho, op: { vivos?: ViralRadar[]; agora?: number } = {}): Promise<PadraoVideo[]> {
  const vivos =
    op.vivos ??
    (await buscarVirais({ nicho, periodo_dias: 90, formato: ["video"], fontes: ["meta-business-discovery", "simulada"], limite: 200 }, { agora: op.agora })
      .then((r) => r.virais)
      .catch(() => [] as ViralRadar[]));
  return padroesDeVideo(vivos);
}

/** A prova de um padrão de vídeo, positiva e com número real (a limitação fica em notaDaProva). */
export function provaDoVideo(p: Pick<PadraoVideo, "forca" | "vivos">, nicho: Nicho, agora = Date.now()): string | undefined {
  const f = p.forca;
  // Dado simulado nunca vira prova (Artur Castro, PR #31).
  if (f.tem_simulados || p.vivos.some((v) => v.fonte === "simulada")) return undefined;
  if (f.comprovado) {
    const media = f.multiplo_medio ? `, em média ${decimal(f.multiplo_medio)}x o normal de cada perfil` : "";
    return `Deu certo em ${f.virais_90d} vídeos de ${f.perfis} perfis diferentes de ${nomeNicho(nicho)} nos últimos 90 dias${media}.`;
  }
  const vivo = p.vivos.find((v) => v.multiplo);
  if (!vivo?.multiplo) return undefined;
  const dias = vivo.publicado_em ? Math.max(1, Math.round((agora - Date.parse(vivo.publicado_em)) / DIA_MS)) : null;
  return `Um vídeo assim teve ${decimal(vivo.multiplo)}x o normal do perfil${dias ? `, há ${dias} ${dias === 1 ? "dia" : "dias"}` : ""}.`;
}
