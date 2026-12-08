// Métricas do aprendizado por workspace: aprovação de primeira, edição e regenerações até aprovar, separando os
// lotes normais dos de controle (sem regras, exemplos e memória) para medir se a personalização melhorou.
import type { LinhaDecisaoMetrica, LinhaLoteMetrica, MetricasAprendizado, SemEdicao } from "./contrato";

const arredondar = (x: number, casas = 3) => Math.round(x * 10 ** casas) / 10 ** casas;

/**
 * Lotes gerados até o primeiro aceito, contados em sequência: cada lote em que algum post foi aprovado ou editado
 * fecha uma rodada, e as regenerações da rodada são os lotes sem nenhum aceito antes dele. Média das rodadas
 * fechadas; sem rodada fechada, 0.
 */
export function regeneracoesAteAprovar(lotes: LinhaLoteMetrica[], decisoes: LinhaDecisaoMetrica[]): number {
  const aceitos = new Set(decisoes.filter((d) => d.decisao === "aprovado" || d.decisao === "editado").map((d) => d.analise_id));
  const ordem = [...lotes].sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  const rodadas: number[] = [];
  let semAceito = 0;
  for (const l of ordem) {
    if (aceitos.has(l.analise_id)) {
      rodadas.push(semAceito);
      semAceito = 0;
    } else semAceito++;
  }
  return rodadas.length ? arredondar(rodadas.reduce((s, x) => s + x, 0) / rodadas.length, 2) : 0;
}

/** Métricas de um conjunto de decisões e lotes (já filtrados pelo período e, se for o caso, pelo grupo). */
export function calcularMetricas(decisoes: LinhaDecisaoMetrica[], lotes: LinhaLoteMetrica[], periodoDias: number): MetricasAprendizado {
  const total = decisoes.length;
  const deprimeira = decisoes.filter((d) => d.primeira_decisao === "aprovado" && d.decisao === "aprovado").length;
  const editados = decisoes.filter((d) => d.editado || d.decisao === "editado").length;
  return {
    aprovados_de_primeira: deprimeira,
    total_decididos: total,
    taxa_edicao: total ? arredondar(editados / total) : 0,
    regeneracoes_medias: regeneracoesAteAprovar(lotes, decisoes),
    periodo_dias: periodoDias,
  };
}

/** Segunda-feira (AAAA-MM-DD) da semana de uma data, no horário de Brasília. */
export function semanaDe(iso: string): string | null {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const d = new Date(t - 3 * 3600_000);
  const dia = (d.getUTCDay() + 6) % 7; // segunda = 0
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dia)).toISOString().slice(0, 10);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Aprovados sem edição (o número principal do painel): aprovado e nunca editado. Dois recortes, sempre ditos na frase:
 *  - "todas": todas as suas pautas no período, sobre os posts decididos (avaliados), com a série das últimas 8 semanas;
 *  - "pauta": só esta pauta, sobre o total de posts dela (a mesma base de "2 de 8 aprovados").
 * Decisão desfeita não existe mais (apagar_decisao_post), então não conta.
 */
export function aprovadosSemEdicao(decisoes: LinhaDecisaoMetrica[], op: { escopo?: "todas" | "pauta"; periodoDias?: number; totalPosts?: number } = {}): SemEdicao {
  const escopo = op.escopo ?? "todas";
  const limpo = (d: LinhaDecisaoMetrica) => d.decisao === "aprovado" && !d.editado;
  const total = decisoes.length;
  const n = decisoes.filter(limpo).length;
  const aprovados = decisoes.filter((d) => d.decisao === "aprovado" || d.decisao === "editado").length;
  const recusados = decisoes.filter((d) => d.decisao === "recusado").length;
  if (escopo === "pauta") {
    const base = Math.max(op.totalPosts ?? 0, total);
    const taxa = base ? arredondar(n / base) : 0;
    const frase = !total
      ? "Nesta pauta, nenhum post decidido ainda."
      : `Nesta pauta: ${aprovados} de ${base} aprovados, ${n === aprovados ? (n === 1 ? "sem mudar nada" : "todos sem mudar nada") : `${n} sem mudar nada`}.`;
    return { escopo, ...(op.totalPosts ? { total_posts: op.totalPosts } : {}), taxa, aprovados_sem_edicao: n, aprovados, recusados, total_decididos: total, semanas: [], frase };
  }
  const porSemana = new Map<string, { n: number; total: number }>();
  for (const d of decisoes) {
    const s = d.criado_em ? semanaDe(d.criado_em) : null;
    if (!s) continue;
    const g = porSemana.get(s) ?? { n: 0, total: 0 };
    g.total++;
    if (limpo(d)) g.n++;
    porSemana.set(s, g);
  }
  const semanas = [...porSemana].sort(([a], [b]) => a.localeCompare(b)).slice(-8)
    .map(([semana, g]) => ({ semana, taxa: arredondar(g.n / g.total), aprovados_sem_edicao: g.n, total: g.total }));
  const taxa = total ? arredondar(n / total) : 0;
  const periodo = op.periodoDias ? ` nos últimos ${op.periodoDias} dias` : "";
  let frase = total
    ? `Em todas as suas pautas${periodo}: ${pct(taxa)} dos posts que você avaliou saíram prontos, sem mudar nada (${n} de ${total}).`
    : "Aprove ou recuse os posts da semana para ver quantos saem prontos, sem você mudar nada.";
  if (semanas.length >= 2) {
    const [a, b] = semanas.slice(-2);
    frase += b.taxa > a.taxa ? ` Subiu de ${pct(a.taxa)} para ${pct(b.taxa)} na última semana.`
      : b.taxa < a.taxa ? ` Caiu de ${pct(a.taxa)} para ${pct(b.taxa)} na última semana.`
        : " Igual à semana anterior.";
  }
  const formatos = new Map<string, { aprovados: number; avaliados: number }>();
  for (const x of decisoes) {
    if (!x.formato) continue;
    const g = formatos.get(x.formato) ?? { aprovados: 0, avaliados: 0 };
    g.avaliados++;
    if (x.decisao === "aprovado" || x.decisao === "editado") g.aprovados++;
    formatos.set(x.formato, g);
  }
  const por_formato = [...formatos].map(([formato, g]) => ({ formato, ...g, taxa: arredondar(g.aprovados / g.avaliados) }))
    .sort((a, b) => b.avaliados - a.avaliados || a.formato.localeCompare(b.formato));
  return { escopo, ...(op.periodoDias ? { periodo_dias: op.periodoDias } : {}), taxa, aprovados_sem_edicao: n, aprovados, recusados, total_decididos: total, semanas, por_formato, frase };
}

export type MetricasGrupo = Omit<MetricasAprendizado, "periodo_dias">;

/** Normal e controle lado a lado (admin). */
export function metricasPorGrupo(decisoes: LinhaDecisaoMetrica[], lotes: LinhaLoteMetrica[]): { normal: MetricasGrupo; controle: MetricasGrupo } {
  const grupo = (controle: boolean): MetricasGrupo => {
    const { periodo_dias: _p, ...m } = calcularMetricas(
      decisoes.filter((d) => d.controle === controle),
      lotes.filter((l) => l.controle === controle),
      0,
    );
    void _p;
    return m;
  };
  return { normal: grupo(false), controle: grupo(true) };
}
