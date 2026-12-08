// Cache do catálogo vivo do nicho para o revalidarProvas (abrir a pauta). Montar o catálogo lê a curadoria, o radar e
// as métricas dos clientes: ~0,7 s aquecido e mais de 5 s com o processo frio. Aqui ele fica guardado por nicho até
// 3 horas, e a cada 2 minutos, no máximo, confere se o radar do nicho mudou (leitura nova, viral novo, análise nova
// ou post novo); mudou, monta de novo. Decisão do Bruno (01/10): só isto antes do deploy da Rodada 7.
import type { Nicho } from "@/lib/types";
import { clienteRadar } from "./analise-banco";
import { bancoDoRadarConfigurado } from "./banco";
import { catalogoVivoDoNicho } from "./catalogo-vivo";
import type { ReferenciaNicho } from "./contrato";

/** Validade máxima do catálogo guardado, mesmo sem mudança no radar (as métricas dos clientes também mudam). */
export const VALIDADE_CATALOGO_MS = 3 * 3600e3;
/** De quanto em quanto tempo, no máximo, confere se o radar do nicho mudou. */
export const CONFERIR_RADAR_MS = 2 * 60e3;
/** Referências guardadas por nicho (o revalidarProvas pede 200). */
const MAX_REFS = 200;

export interface DependenciasCacheCatalogo {
  montar: (nicho: Nicho) => Promise<ReferenciaNicho[]>;
  /** Um texto que muda quando o radar do nicho muda; null quando não dá para saber (sem banco, erro). */
  versao: (nicho: Nicho) => Promise<string | null>;
  agora: () => number;
}

interface Guardado {
  refs: Promise<ReferenciaNicho[]>;
  versao: string | null;
  montado: number;
  conferido: number;
}

export function criarCacheDoCatalogo(deps: DependenciasCacheCatalogo) {
  const porNicho = new Map<Nicho, Guardado>();

  function montar(nicho: Nicho, versao: string | null, agora: number): Promise<ReferenciaNicho[]> {
    const refs = deps.montar(nicho);
    const g: Guardado = { refs, versao, montado: agora, conferido: agora };
    porNicho.set(nicho, g);
    // Falhou ao montar: não guarda a falha.
    refs.catch(() => { if (porNicho.get(nicho) === g) porNicho.delete(nicho); });
    return refs;
  }

  return {
    async catalogo(nicho: Nicho): Promise<ReferenciaNicho[]> {
      const agora = deps.agora();
      const g = porNicho.get(nicho);
      if (!g || agora - g.montado > VALIDADE_CATALOGO_MS) {
        // Guarda a montagem na hora (pedidos ao mesmo tempo esperam a mesma) e anota a versão quando ela chegar.
        const refs = montar(nicho, null, agora);
        void deps.versao(nicho).catch(() => null).then((v) => {
          const atual = porNicho.get(nicho);
          if (atual?.refs === refs) atual.versao = v;
        });
        return refs;
      }
      if (agora - g.conferido < CONFERIR_RADAR_MS) return g.refs;
      // Marca antes de ir ao banco: outro pedido nesse meio tempo usa o guardado.
      g.conferido = agora;
      const versao = await deps.versao(nicho).catch(() => null);
      // Sem como saber a versão, fica o guardado até a validade acabar.
      if (versao === null || versao === g.versao) return g.refs;
      return montar(nicho, versao, agora);
    },
    /** Esquece tudo (testes, ou quando o próprio processo mudou o radar). */
    limpar(nicho?: Nicho) {
      if (nicho) porNicho.delete(nicho);
      else porNicho.clear();
    },
  };
}

/**
 * Versão do radar do nicho: a última leitura, o último viral novo, a última análise e quantos posts há. Quatro
 * leituras pequenas ao mesmo tempo (uma ida ao banco). Sem banco: null.
 */
export async function versaoDoRadar(nicho: Nicho): Promise<string | null> {
  if (!bancoDoRadarConfigurado() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const c = clienteRadar();
  const ultimo = (tabela: string, coluna: string) =>
    c.from(tabela).select(coluna).eq("nicho", nicho).not(coluna, "is", null).order(coluna, { ascending: false }).limit(1)
      .then(({ data, error }) => {
        if (error) throw new Error(error.code ?? "radar");
        return String((data?.[0] as unknown as Record<string, unknown> | undefined)?.[coluna] ?? "-");
      });
  const [lido, viral, analise, total] = await Promise.all([
    ultimo("nicho_posts", "lido_em"),
    ultimo("nicho_posts", "viral_desde"),
    ultimo("nicho_analises", "criado_em"),
    c.from("nicho_posts").select("id", { count: "exact", head: true }).eq("nicho", nicho).then(({ count, error }) => {
      if (error) throw new Error(error.code ?? "radar");
      return String(count ?? 0);
    }),
  ]);
  return [lido, viral, analise, total].join("|");
}

const cache = criarCacheDoCatalogo({
  montar: (nicho) => catalogoVivoDoNicho(nicho, MAX_REFS),
  versao: versaoDoRadar,
  agora: () => Date.now(),
});

/** O catálogo vivo do nicho (até 200 referências), pelo cache. */
export const catalogoDoNichoEmCache = (nicho: Nicho) => cache.catalogo(nicho);
export const limparCacheDoCatalogo = (nicho?: Nicho) => cache.limpar(nicho);
