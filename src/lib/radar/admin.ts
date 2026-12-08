// O painel do radar no admin: por nicho, os perfis (ativos, sugeridos, pausados), as últimas coletas, o custo da
// análise no dia e os virais da semana; e as ações do time (aprovar ou recusar sugeridos, pausar, acrescentar um
// perfil, semear a lista curada, coletar agora). Sem banco, o painel diz que o radar está sem banco.
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { z } from "zod";
import { custoDoDiaAnalises } from "./analise";
import { bancoDoRadarConfigurado, repositorioRadar, type ColetaRegistro, type PerfilRadar } from "./banco";
import { catalogoVivoDoNicho, padroesDeVideo } from "./catalogo-vivo";
import { buscarVirais, paraParecido } from "./consultas";
import { STATUS_PERFIL, type ViralParecido } from "./contrato";
import { fonteDeColeta, motivoRadarDesligado } from "./fontes";
import { USUARIO_INSTAGRAM } from "./conferir";

export interface NichoNoPainel {
  nicho: Nicho;
  ativos: number;
  sugeridos: number;
  pausados: number;
  recusados: number;
  /** Virais publicados nos últimos 7 dias (dentro dos 90 dias do nível). */
  virais_semana: number;
  /** Quando o último perfil do nicho foi lido, e quantos perfis ativos esperam a próxima leitura (1 vez por dia). */
  ultima_coleta: string | null;
  na_fila: number;
  /** Os três níveis nos últimos 90 dias: virais, modelos (replicáveis) e padrões comprovados (3+ modelos de 2+ perfis). */
  niveis: { virais: number; modelos: number; comprovados: { padrao_id: string; nome: string; modelos: number; perfis: number }[] };
  /** Os melhores modelos da semana (até 3), para o time olhar. */
  destaques: ViralParecido[];
}

export interface PainelRadar {
  ligado: boolean;
  fonte: string | null;
  motivo: string | null;
  banco: boolean;
  custo_dia: { gasto_usd: number; teto_usd: number } | null;
  nichos: NichoNoPainel[];
  /** Sugeridos pelos founders (e perfis com erro), para o time conferir. */
  para_conferir: PerfilRadar[];
  coletas: ColetaRegistro[];
}

export async function painelDoRadar(): Promise<PainelRadar> {
  const fonte = fonteDeColeta();
  const base: PainelRadar = { ligado: !!fonte, fonte: fonte?.id ?? null, motivo: motivoRadarDesligado(), banco: bancoDoRadarConfigurado(), custo_dia: null, nichos: [], para_conferir: [], coletas: [] };
  if (!base.banco) return { ...base, motivo: base.motivo ?? "Radar sem banco: configure o Supabase." };
  const repo = repositorioRadar();
  const [perfis, coletas, custo] = await Promise.all([repo.listarPerfis(), repo.coletasRecentes(12), custoDoDiaAnalises().catch(() => null)]);
  const semana = Date.now() - 7 * 86_400_000;
  const vencida = Date.now() - 20 * 3_600_000;
  const nichos = await Promise.all(
    IDS_NICHO.map(async (nicho): Promise<NichoNoPainel> => {
      const doNicho = perfis.filter((p) => p.nicho === nicho);
      const conta = (s: PerfilRadar["status"]) => doNicho.filter((p) => p.status === s).length;
      const lidas = doNicho.map((p) => p.ultima_coleta).filter((x): x is string => !!x).sort();
      const na_fila = doNicho.filter((p) => p.status === "ativo" && (!p.ultima_coleta || Date.parse(p.ultima_coleta) < vencida)).length;
      const virais = (await buscarVirais({ nicho, periodo_dias: 90, fontes: ["meta-business-discovery", "simulada"], limite: 500 })).virais;
      const modelos = virais.filter((v) => v.modelo);
      const catalogo = modelos.length ? await catalogoVivoDoNicho(nicho, 100, { vivos: virais, clientes: [] }) : [];
      const destaques = modelos
        .filter((v) => v.publicado_em && Date.parse(v.publicado_em) >= semana)
        .slice(0, 3)
        .map((v) => paraParecido(v))
        .filter((v): v is ViralParecido => !!v);
      return {
        nicho, ativos: conta("ativo"), sugeridos: conta("sugerido"), pausados: conta("pausado"), recusados: conta("recusado"),
        // A semana conta dentro dos 90 dias: virais publicados nos últimos 7 dias.
        virais_semana: virais.filter((v) => v.publicado_em && Date.parse(v.publicado_em) >= semana).length,
        ultima_coleta: lidas.at(-1) ?? null,
        na_fila,
        niveis: {
          virais: virais.length,
          modelos: modelos.length,
          // Posts e vídeos: os comprovados de vídeo guiam os roteiros.
          comprovados: [
            ...catalogo.filter((r) => r.forca.comprovado).map((r) => ({ padrao_id: r.padrao.id, nome: r.padrao.nome, modelos: r.forca.virais_90d, perfis: r.forca.perfis })),
            ...padroesDeVideo(virais).filter((v) => v.forca.comprovado).map((v) => ({ padrao_id: v.id, nome: v.nome, modelos: v.forca.virais_90d, perfis: v.forca.perfis })),
          ],
        },
        destaques,
      };
    }),
  );
  const para_conferir = perfis
    .filter((p) => p.status === "sugerido" || (p.status === "pausado" && p.ultimo_erro))
    .sort((a, b) => Number(b.status === "sugerido") - Number(a.status === "sugerido") || b.sugestoes - a.sugestoes)
    .slice(0, 200);
  return { ...base, custo_dia: custo, nichos, para_conferir, coletas };
}

export const acaoRadarSchema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("status"), id: z.string().uuid(), status: z.enum(STATUS_PERFIL) }),
  z.object({
    acao: z.literal("adicionar"),
    nicho: z.enum(IDS_NICHO),
    usuario: z.string().trim().toLowerCase().transform((u) => u.replace(/^@/, "")).pipe(z.string().regex(USUARIO_INSTAGRAM, "Usuário do Instagram inválido.")),
    por_que: z.string().trim().max(400).optional(),
  }),
  z.object({ acao: z.literal("semear") }),
  z.object({ acao: z.literal("coletar"), nicho: z.enum(IDS_NICHO).optional() }),
]);
export type AcaoRadar = z.infer<typeof acaoRadarSchema>;
