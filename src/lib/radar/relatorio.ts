// Rodada 10 (Lente, C2): o relatório "o que viraliza hoje" por nicho (docs/pesquisa/radar-o-que-viraliza.md), montado
// do banco por scripts/radar/relatorio-o-que-viraliza.ts. Vai para o Bruno antes de virar regra no motor.
// Por nicho: virais, analisados, modelos e padrões comprovados (os três níveis do contrato), os ganchos, formatos,
// gatilhos e porquês que mais aparecem, e o que é só promoção ou sorteio.
import { NICHOS, type Nicho } from "@/lib/types";
import { DIAS_COMPROVADO, MIN_MODELOS_COMPROVADO, MIN_PERFIS_COMPROVADO } from "./contrato";
import { ROTULO_FORMATO, ROTULO_GATILHO_COMPARTILHAR, ROTULO_GATILHO_SALVAR, type FormatoAnalise, type GatilhoCompartilhar, type GatilhoSalvar } from "./analise-contrato";
import { ehPromocional } from "./coleta";
import { MAX_LAMINAS } from "./analise";
import { COBERTURAS_COMPLETAS, lerEvidencia } from "./evidencia";

export interface AnaliseDoRelatorio {
  status: string;
  formato: string | null;
  tipo_gancho: string | null;
  texto_gancho: string | null;
  estrutura: string[] | null;
  gatilho_salvar: string | null;
  gatilho_compartilhar: string | null;
  tipo_conteudo: string | null;
  serve_de_modelo: boolean | null;
  motivo_nao_modelo: string | null;
  por_que: string | null;
  emocao: string | null;
  /** A análise assistiu ao vídeo inteiro (coluna video preenchida). */
  video?: boolean;
  versao?: number | null;
  /** Registro da cobertura (Artur Castro, PR #31; migração 202610020102). Análise antiga: null. */
  evidencia?: unknown;
}

export interface LinhaRelatorio {
  id: string;
  nicho: string;
  usuario: string | null;
  viral: boolean;
  multiplo: number | null;
  curtidas: number | null;
  comentarios: number | null;
  publicado_em: string | null;
  legenda: string | null;
  media_type?: string | null;
  /** Lâminas guardadas na coleta (carrossel). */
  filhos?: number;
  analise: AnaliseDoRelatorio | null;
}

const GANCHO: Record<string, string> = {
  numero: "número", contraintuitivo: "contraintuitivo", pergunta: "pergunta", "historia-pessoal": "história pessoal", "erro-comum": "erro comum",
  promessa: "promessa", polemica: "polêmica", "prova-social": "prova social", curiosidade: "curiosidade",
};
const CONTEUDO: Record<string, string> = {
  educativo: "educativo", opiniao: "opinião", historia: "história", humor: "humor", bastidor: "bastidor", prova: "prova", noticia: "notícia",
  sorteio: "sorteio", promocao: "promoção", outro: "outro",
};

/**
 * A análise viu o post inteiro? Pelo registro da cobertura (Artur Castro, PR #31) quando existe; senão estimada pelo
 * que ficou guardado: vídeo com a análise do vídeo inteiro x só a capa; carrossel da versão 7 em diante com até MAX_LAMINAS
 * lâminas guardadas (todas foram para a IA) x mais que isso; imagem única, inteira.
 */
/** Versão a partir da qual o carrossel vai inteiro para a IA (até MAX_LAMINAS); a 8 só acrescentou a receita. */
const VERSAO_TODAS_AS_LAMINAS = 7;

export function coberturaDaLinha(l: LinhaRelatorio): { completa: boolean; estimada: boolean } {
  const e = lerEvidencia(l.analise?.evidencia);
  if (e && e.cobertura !== "nao_registrada") return { completa: COBERTURAS_COMPLETAS.includes(e.cobertura), estimada: false };
  const a = l.analise;
  if (l.media_type === "VIDEO" || a?.formato === "video") return { completa: !!a?.video, estimada: true };
  if (l.media_type === "CAROUSEL_ALBUM") {
    const n = l.filhos ?? 0;
    return { completa: (a?.versao ?? 0) >= VERSAO_TODAS_AS_LAMINAS && n > 0 && n <= MAX_LAMINAS, estimada: true };
  }
  return { completa: true, estimada: true };
}

const nomeDoNicho = (n: string) => NICHOS.find((x) => x.id === n)?.nome ?? n;
const ok = (l: LinhaRelatorio) => l.analise?.status === "ok";
const temGatilho = (a: AnaliseDoRelatorio) => (!!a.gatilho_salvar && a.gatilho_salvar !== "nenhum") || (!!a.gatilho_compartilhar && a.gatilho_compartilhar !== "nenhum");
/** Nível 2 (ehModelo do contrato): viral, análise ok que serve de modelo e com gatilho de salvar ou de compartilhar. */
const ehModelo = (l: LinhaRelatorio) => l.viral && ok(l) && !!l.analise!.serve_de_modelo && temGatilho(l.analise!);
const ehPromocao = (l: LinhaRelatorio) => (ok(l) && ["sorteio", "promocao"].includes(l.analise!.tipo_conteudo ?? "")) || (!l.viral && (l.multiplo ?? 0) >= 5 && ehPromocional(l.legenda ?? ""));
const padrao = (a: AnaliseDoRelatorio) => `${(ROTULO_FORMATO[a.formato as FormatoAnalise] ?? a.formato ?? "?").toLowerCase()} + ${GANCHO[a.tipo_gancho ?? ""] ?? a.tipo_gancho}`;
const limpo = (s: string) => s.replace(/\s*[—–]\s*/g, ", ").replace(/\s+/g, " ").trim();
const pct = (n: number, de: number) => (de ? `${Math.round((n / de) * 100)}%` : "0%");

function contagem<T>(itens: T[], chave: (x: T) => string | null | undefined): [string, number][] {
  const m = new Map<string, number>();
  for (const x of itens) {
    const k = chave(x);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const lista = (pares: [string, number][], de: number, max = 4) => pares.slice(0, max).map(([k, n]) => `${k} (${n}, ${pct(n, de)})`).join("; ") || "nenhum";

/** Padrões comprovados do nicho: formato + gancho com 3 modelos de 2 perfis nos últimos 90 dias. */
export function padroesComprovados(linhas: LinhaRelatorio[], agora: number): string[] {
  const desde = agora - DIAS_COMPROVADO * 86_400_000;
  const porPadrao = new Map<string, { modelos: number; perfis: Set<string> }>();
  for (const l of linhas) {
    if (!ehModelo(l) || !l.publicado_em || Date.parse(l.publicado_em) < desde) continue;
    const p = padrao(l.analise!);
    const atual = porPadrao.get(p) ?? { modelos: 0, perfis: new Set<string>() };
    atual.modelos++;
    atual.perfis.add(l.usuario ?? l.id);
    porPadrao.set(p, atual);
  }
  return [...porPadrao.entries()]
    .filter(([, v]) => v.modelos >= MIN_MODELOS_COMPROVADO && v.perfis.size >= MIN_PERFIS_COMPROVADO)
    .sort((a, b) => b[1].modelos - a[1].modelos)
    .map(([p, v]) => `${p} (${v.modelos} modelos de ${v.perfis.size} perfis)`);
}

function secaoDoNicho(nicho: string, linhas: LinhaRelatorio[], postsNoNicho: number | undefined, agora: number): string {
  const virais = linhas.filter((l) => l.viral);
  const analisados = virais.filter(ok);
  const modelos = virais.filter(ehModelo);
  const promocoes = linhas.filter(ehPromocao);
  const comprovados = padroesComprovados(linhas, agora);
  const porMultiplo = (a: LinhaRelatorio, b: LinhaRelatorio) => (b.multiplo ?? 0) - (a.multiplo ?? 0);
  const base = modelos.length ? modelos : analisados;
  const a = (l: LinhaRelatorio) => l.analise!;
  const out = [
    `## ${nomeDoNicho(nicho)}`,
    "",
    `Posts coletados: ${postsNoNicho ?? "?"}. Virais: ${virais.length} (analisados: ${analisados.length}, modelos: ${modelos.length}). Padrões comprovados: ${comprovados.length}${comprovados.length ? ` (${comprovados.join("; ")})` : ""}.`,
    "",
  ];
  if (!analisados.length) {
    out.push("Nenhum viral analisado ainda: sem leitura do que funciona neste nicho.", "");
  } else {
    const cob = analisados.map(coberturaDaLinha);
    const inteiros = cob.filter((c) => c.completa).length;
    out.push(
      `Cobertura dos ${analisados.length} analisados: ${inteiros} vistos inteiros, ${analisados.length - inteiros} só pela capa ou em parte (${cob.filter((c) => c.estimada).length} estimados pelo registro). Modelos com análise completa: ${modelos.filter((l) => coberturaDaLinha(l).completa).length} de ${modelos.length}.`,
      "",
      `Base da leitura: ${modelos.length ? `os ${modelos.length} modelos` : `os ${analisados.length} virais analisados (nenhum serve de modelo)`}.`,
      "",
      `- Formato + gancho: ${lista(contagem(base, (l) => padrao(a(l))), base.length)}`,
      `- Formatos: ${lista(contagem(base, (l) => (ROTULO_FORMATO[a(l).formato as FormatoAnalise] ?? a(l).formato ?? "").toLowerCase()), base.length)}`,
      `- Ganchos: ${lista(contagem(base, (l) => GANCHO[a(l).tipo_gancho ?? ""]), base.length)}`,
      `- Tipo de conteúdo: ${lista(contagem(base, (l) => CONTEUDO[a(l).tipo_conteudo ?? ""]), base.length)}`,
      `- Por que salvam: ${lista(contagem(base, (l) => ROTULO_GATILHO_SALVAR[a(l).gatilho_salvar as GatilhoSalvar]), base.length)}`,
      `- Por que mandam: ${lista(contagem(base, (l) => ROTULO_GATILHO_COMPARTILHAR[a(l).gatilho_compartilhar as GatilhoCompartilhar]), base.length)}`,
      "",
      "Ganchos que viralizaram (maior múltiplo primeiro):",
      "",
      ...[...base].sort(porMultiplo).slice(0, 5).map((l) => `- "${limpo(a(l).texto_gancho ?? "")}" (${padrao(a(l))}, ${(l.multiplo ?? 0).toFixed(1).replace(".", ",")}x o normal de @${l.usuario ?? "?"})`),
      "",
      "Estrutura dos 2 maiores:",
      "",
      ...[...base].sort(porMultiplo).slice(0, 2).map((l) => `- ${(a(l).estrutura ?? []).slice(0, 6).map(limpo).join(" / ") || "sem estrutura"}`),
      "",
      "Porquês:",
      "",
      ...[...base].sort(porMultiplo).slice(0, 4).map((l) => `- ${limpo(a(l).por_que ?? "")}`),
      "",
    );
    const naoModelo = analisados.filter((l) => !ehModelo(l));
    if (naoModelo.length) {
      out.push(`Virais que não servem de modelo: ${naoModelo.length} (${lista(contagem(naoModelo, (l) => limpo(a(l).motivo_nao_modelo ?? CONTEUDO[a(l).tipo_conteudo ?? ""] ?? "sem gatilho de salvar nem de mandar")), naoModelo.length, 3)}).`, "");
    }
  }
  out.push(
    `Promoção ou sorteio: ${promocoes.length}${promocoes.length ? ` (${promocoes.map((l) => (ok(l) ? limpo(l.analise!.motivo_nao_modelo ?? CONTEUDO[l.analise!.tipo_conteudo ?? ""] ?? "") : "barrado na coleta pela legenda")).slice(0, 3).join("; ")})` : ""}. Não serve de modelo: viraliza pelo prêmio ou pelo desconto, não pela ideia.`,
    "",
  );
  return out.join("\n");
}

/** O relatório inteiro, em Markdown. `postsPorNicho`: quantos posts a coleta guardou em cada nicho. */
export function montarRelatorio(linhas: LinhaRelatorio[], op: { agora?: number; nichos?: string[]; postsPorNicho?: Partial<Record<string, number>> } = {}): string {
  const agora = op.agora ?? Date.now();
  const nichos = op.nichos ?? NICHOS.map((n) => n.id as Nicho);
  const porNicho = new Map<string, LinhaRelatorio[]>();
  for (const l of linhas) porNicho.set(l.nicho, [...(porNicho.get(l.nicho) ?? []), l]);
  const comDados = nichos.filter((n) => (porNicho.get(n) ?? []).some((l) => l.viral));
  const semDados = nichos.filter((n) => !comDados.includes(n));
  // Do nicho com mais modelos para o com menos.
  const modelosDe = (n: string) => (porNicho.get(n) ?? []).filter(ehModelo).length;
  comDados.sort((a, b) => modelosDe(b) - modelosDe(a) || nomeDoNicho(a).localeCompare(nomeDoNicho(b)));
  const virais = linhas.filter((l) => l.viral);
  return [
    `Gerado em ${new Date(agora).toISOString().slice(0, 10)} por scripts/radar/relatorio-o-que-viraliza.ts, do banco do radar (nicho_posts e nicho_analises).`,
    "",
    `Limitação: a Business Discovery da Meta só dá curtidas, comentários e (nos Reels) visualizações. Não dá salvamentos nem compartilhamentos. "Viral" aqui é o post que teve muito mais curtidas e comentários (ou visualizações) do que o normal do próprio perfil; quando o relatório fala em "por que salvam" e "por que mandam", é a leitura da IA sobre o post, não o número da Meta.`,
    "",
    `No total: ${linhas.length} posts lidos aqui, ${virais.length} virais, ${virais.filter(ok).length} analisados, ${virais.filter(ehModelo).length} modelos. Um padrão comprovado pede ${MIN_MODELOS_COMPROVADO} modelos de ${MIN_PERFIS_COMPROVADO} perfis nos últimos ${DIAS_COMPROVADO} dias.`,
    "",
    ...((analisados, modelos) => [
      `Cobertura (registro proposto por Artur Castro no PR #31): dos ${analisados.length} analisados, ${analisados.filter((l) => coberturaDaLinha(l).completa).length} foram vistos inteiros (imagem, todas as lâminas ou o vídeo com áudio) e ${analisados.filter((l) => !coberturaDaLinha(l).completa).length} só pela capa do vídeo ou em parte; ${analisados.filter((l) => coberturaDaLinha(l).estimada).length} são análises de antes do registro, com a cobertura estimada pelo que ficou guardado. Modelos com análise completa: ${modelos.filter((l) => coberturaDaLinha(l).completa).length} de ${modelos.length}.`,
      "",
    ])(virais.filter(ok), virais.filter(ehModelo)),
    ...comDados.map((n) => secaoDoNicho(n, porNicho.get(n) ?? [], op.postsPorNicho?.[n], agora)),
    "## Sem dados",
    "",
    semDados.length
      ? `Nenhum viral coletado ainda: ${semDados.map((n) => `${nomeDoNicho(n)} (${op.postsPorNicho?.[n] ?? 0} posts)`).join(", ")}.`
      : "Todos os nichos têm virais.",
    "",
  ].join("\n");
}
