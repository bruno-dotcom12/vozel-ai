// Rodada 13 (defeito 3 de docs/pesquisa/r13-auditoria-cadeia.md): conferência das lâminas cortadas. De graça: sem IA e
// sem a Graph API, só leitura do banco de produção (.env.local). Conta os carrosséis com receita e exatamente 3 lâminas
// guardadas (o teto antigo, antes da 202610010100), os que a coleta do cron vai reler (laminasCortadas: modelo, receita
// de até 3 lâminas, ainda não relido), quantos estão ao alcance do detalhe (50 posts do perfil), quantos já foram relidos
// (laminas_relidas_em, migração 202610020190) e quantos esperam a reanálise (precisaReanaliseLaminas).
//
//   npx tsx --env-file=.env.local scripts/radar/r13-laminas-cortadas.ts
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import { laminasCortadas, precisaReanaliseLaminas, TETO_ANTIGO_LAMINAS, type AnaliseGuardada } from "../../src/lib/radar/analise-lote";
import { FRACAO_ORCAMENTO_LAMINAS, orcamentoPadrao } from "../../src/lib/radar/coleta";

type Linha = {
  id: string; perfil_id: string; nicho: string; viral: boolean; multiplo: number | null; filhos_urls: string[]; laminas_relidas_em?: string | null;
  nicho_analises: Record<string, unknown> | Record<string, unknown>[] | null; nicho_perfis: { status: string } | { status: string }[] | null;
};
const um = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

async function carrosseis(comMarca: boolean): Promise<Linha[]> {
  const colunas = `id, perfil_id, nicho, viral, multiplo, filhos_urls${comMarca ? ", laminas_relidas_em" : ""}, nicho_analises(status, tentativas, versao, serve_de_modelo, gatilho_salvar, gatilho_compartilhar, evidencia, receita), nicho_perfis(status)`;
  const out: Linha[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await clienteRadar().from("nicho_posts").select(colunas).eq("media_type", "CAROUSEL_ALBUM").order("id").range(de, de + 999);
    if (error) throw Object.assign(new Error(`nicho_posts: ${error.code ?? error.message}`), { code: error.code });
    out.push(...((data ?? []) as unknown as Linha[]));
    if (!data || data.length < 1000) return out;
  }
}

function analiseDe(a: Record<string, unknown> | null): AnaliseGuardada | null {
  if (!a) return null;
  const gatilho = (g: unknown) => typeof g === "string" && g !== "nenhum";
  const laminas = (a.receita as { laminas?: unknown[] } | null)?.laminas;
  return {
    status: String(a.status), tentativas: (a.tentativas as number) ?? 1, erro: null, versao: (a.versao as number) ?? null, evidencia: a.evidencia ?? null,
    modelo: a.serve_de_modelo === true && (gatilho(a.gatilho_salvar) || gatilho(a.gatilho_compartilhar)),
    receita_laminas: Array.isArray(laminas) ? laminas.length : null,
  };
}

async function main() {
  let comMarca = true;
  let linhas: Linha[];
  try {
    linhas = await carrosseis(true);
  } catch (e) {
    // Antes da migração 202610020190 a coluna não existe (42703): ninguém foi relido ainda.
    if ((e as { code?: string }).code !== "42703") throw e;
    comMarca = false;
    linhas = await carrosseis(false);
  }
  const comReceita = linhas.filter((p) => analiseDe(um(p.nicho_analises))?.receita_laminas != null && um(p.nicho_analises)?.status === "ok");
  const tres = comReceita.filter((p) => p.filhos_urls.length === TETO_ANTIGO_LAMINAS);
  const ativos = (p: Linha) => um(p.nicho_perfis)?.status === "ativo";
  const aReler = tres.filter((p) => p.viral && ativos(p) && laminasCortadas({ media_type: "CAROUSEL_ALBUM", filhos_urls: p.filhos_urls, laminas_relidas_em: p.laminas_relidas_em ?? null, analise: analiseDe(um(p.nicho_analises)) }));
  const relidos = linhas.filter((p) => p.laminas_relidas_em);
  const esperandoReanalise = linhas.filter((p) => p.viral && precisaReanaliseLaminas({ media_type: "CAROUSEL_ALBUM", filhos_urls: p.filhos_urls }, analiseDe(um(p.nicho_analises))));

  // Alcance: a posição do carrossel entre os posts guardados do perfil (o detalhe vai até 50, com folga de 5).
  const posicoes: number[] = [];
  for (const p of aReler) {
    const { data, error } = await clienteRadar().from("nicho_posts").select("id").eq("perfil_id", p.perfil_id).order("publicado_em", { ascending: false, nullsFirst: false }).limit(60);
    if (error) throw new Error(`posts do perfil: ${error.code}`);
    posicoes.push(((data ?? []) as { id: string }[]).findIndex((x) => x.id === p.id) + 1);
  }
  const alcancaveis = posicoes.filter((i) => i > 0 && i + 5 <= 50).length;
  const perfis = new Set(aReler.map((p) => p.perfil_id)).size;
  const porHora = Math.floor((orcamentoPadrao() * FRACAO_ORCAMENTO_LAMINAS) / 2);

  const porNicho: Record<string, number> = {};
  for (const p of aReler) porNicho[p.nicho] = (porNicho[p.nicho] ?? 0) + 1;
  console.log({
    carrosseis: linhas.length,
    com_receita: comReceita.length,
    com_receita_e_3_laminas: tres.length,
    dos_quais_virais: tres.filter((p) => p.viral).length,
    dos_quais_modelos: tres.filter((p) => analiseDe(um(p.nicho_analises))?.modelo).length,
    a_reler_pela_coleta: aReler.length,
    perfis_a_reler: perfis,
    ao_alcance_do_detalhe: alcancaveis,
    posicoes_no_perfil: posicoes.sort((a, b) => a - b).join(","),
    perfis_por_hora: porHora,
    horas_para_reler: porHora ? Math.ceil(perfis / porHora) : null,
    marca_no_banco: comMarca ? "laminas_relidas_em" : "falta a migração 202610020190",
    ja_relidos: relidos.length,
    esperando_reanalise: esperandoReanalise.length,
  });
  console.table(Object.entries(porNicho).sort((a, b) => b[1] - a[1]).map(([nicho, n]) => ({ nicho, a_reler: n })));
  console.table([...aReler].sort((a, b) => (b.multiplo ?? 0) - (a.multiplo ?? 0)).slice(0, 15).map((p) => ({ id: p.id, nicho: p.nicho, multiplo: p.multiplo })));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
