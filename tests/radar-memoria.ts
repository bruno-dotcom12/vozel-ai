// Repositório do radar em memória para os testes: grava como o banco (as RPCs da migração 202609300050) e lê pela
// mesma conversão de linha (viralDaLinha), com a análise da Lente e o perfil embutidos.
import { randomUUID } from "node:crypto";
import type { ColetaRegistro, NovoPerfil, PerfilRadar, RepositorioRadar } from "@/lib/radar/banco";
import { perfilDaLinha, viralDaLinha } from "@/lib/radar/banco";
import { VERSAO_ANALISE } from "@/lib/radar/analise-contrato";
import { laminasCortadas, type AnaliseGuardada } from "@/lib/radar/analise-lote";
import type { FiltroRadar } from "@/lib/radar/contrato";
import type { Nicho } from "@/lib/types";

export interface Memoria {
  perfis: Map<string, Record<string, unknown>>;
  posts: Map<string, Record<string, unknown>>;
  analises: Map<string, Record<string, unknown>>;
  coletas: ColetaRegistro[];
  chamadas: string[];
}

export function repositorioEmMemoria(): RepositorioRadar & { m: Memoria; analisar(postId: string, a: Record<string, unknown>): void } {
  const m: Memoria = { perfis: new Map(), posts: new Map(), analises: new Map(), coletas: [], chamadas: [] };
  const agora = () => new Date().toISOString();
  const perfilPorChave = (nicho: string, usuario: string) => [...m.perfis.values()].find((p) => p.nicho === nicho && p.usuario === usuario);
  const repo: RepositorioRadar & { m: Memoria; analisar(postId: string, a: Record<string, unknown>): void } = {
    m,
    analisar(postId, a) {
      m.analises.set(postId, { status: "ok", serve_de_modelo: true, versao: VERSAO_ANALISE, ...a, padrao_id: a.formato && a.tipo_gancho ? `${a.formato}--${a.tipo_gancho}` : null });
    },
    async abrirColeta(fonte) {
      const id = randomUUID();
      m.coletas.unshift({ id, fonte, iniciado_em: agora(), terminado_em: null, nichos: [], perfis_lidos: 0, chamadas: 0, posts_novos: 0, virais_novos: 0, falhas: 0, analisados: 0, custo_usd: 0, erro: null });
      return id;
    },
    async fecharColeta(id, dados) {
      const c = m.coletas.find((x) => x.id === id);
      if (c) Object.assign(c, dados, { terminado_em: agora() });
    },
    async perfisParaColetar({ antesDe, limite, nicho, nichos, nuncaLidos }) {
      return [...m.perfis.values()]
        .filter((p) => p.status === "ativo" && (!p.ultima_coleta || String(p.ultima_coleta) < antesDe) && (!nicho || p.nicho === nicho) && (!nichos || nichos.includes(String(p.nicho))))
        .filter((p) => !nuncaLidos || !Number(p.posts_lidos))
        .sort((a, b) => String(a.ultima_coleta ?? "").localeCompare(String(b.ultima_coleta ?? "")))
        .slice(0, limite)
        .map((p) => ({ id: String(p.id), nicho: p.nicho as Nicho, usuario: String(p.usuario), primeira: !p.ultima_coleta || !Number(p.posts_lidos), ultima_coleta: p.ultima_coleta ? String(p.ultima_coleta) : null }));
    },
    async gravarLeitura(perfilId, l) {
      const p = m.perfis.get(perfilId);
      if (!p) throw new Error("sem perfil");
      Object.assign(p, { ...l.perfil, ultima_coleta: agora(), ultimo_erro: null, falhas_seguidas: 0 });
      let novos = 0;
      let virais_novos = 0;
      for (const post of l.posts) {
        const antes = m.posts.get(post.id);
        if (!antes) novos++;
        if (post.viral && !antes?.viral) virais_novos++;
        // Como a RPC: a varredura leve vem sem legenda nem mídias e não apaga o que já estava guardado.
        const guardado = antes ?? {};
        m.posts.set(post.id, {
          ...post,
          legenda: post.legenda || (guardado.legenda as string) || "",
          media_url: post.media_url ?? guardado.media_url ?? null,
          thumbnail_url: post.thumbnail_url ?? guardado.thumbnail_url ?? null,
          filhos_urls: post.filhos_urls.length ? post.filhos_urls : (guardado.filhos_urls ?? []),
          perfil_id: perfilId, nicho: p.nicho, rede: p.rede, usuario: p.usuario, lido_em: agora(),
        });
      }
      return { novos, virais_novos };
    },
    async falhaPerfil(perfilId, erro, definitiva = false) {
      const p = m.perfis.get(perfilId);
      if (!p) return;
      const falhas = Number(p.falhas_seguidas ?? 0) + 1;
      Object.assign(p, { ultimo_erro: erro, ultima_coleta: agora(), falhas_seguidas: falhas, status: (definitiva || falhas >= 3) && p.status === "ativo" ? "pausado" : p.status });
    },
    async salvarPerfil(n: NovoPerfil) {
      const atual = perfilPorChave(n.nicho, n.usuario);
      if (atual) {
        Object.assign(atual, { ...n, status: atual.status === "ativo" && n.status === "sugerido" ? "ativo" : (n.status ?? "ativo") });
        return perfilDaLinha(atual);
      }
      const linha = { id: randomUUID(), rede: "instagram", sugestoes: 0, posts_lidos: 0, falhas_seguidas: 0, criado_em: agora(), status: "ativo", ...n };
      m.perfis.set(linha.id, linha);
      return perfilDaLinha(linha);
    },
    async sugerirPerfil(nicho, usuario) {
      const atual = perfilPorChave(nicho, usuario);
      if (atual) {
        atual.sugestoes = Number(atual.sugestoes) + 1;
        return perfilDaLinha(atual);
      }
      const linha = { id: randomUUID(), nicho, rede: "instagram", usuario, origem: "admirado", status: "sugerido", sugestoes: 1, posts_lidos: 0, falhas_seguidas: 0, criado_em: agora() };
      m.perfis.set(linha.id, linha);
      return perfilDaLinha(linha);
    },
    async statusPerfil(id, status) {
      const p = m.perfis.get(id);
      if (!p) return false;
      p.status = status;
      return true;
    },
    async listarPerfis(op = {}) {
      return [...m.perfis.values()]
        .filter((p) => (!op.nicho || p.nicho === op.nicho) && (!op.status?.length || op.status.includes(p.status as PerfilRadar["status"])))
        .map(perfilDaLinha);
    },
    async buscarPosts(f: FiltroRadar) {
      m.chamadas.push("buscarPosts");
      return [...m.posts.values()]
        .filter((p) => !f.nicho || p.nicho === f.nicho)
        .map((p) => viralDaLinha({ ...p, nicho_analises: m.analises.get(String(p.id)) ?? null, nicho_perfis: m.perfis.get(String(p.perfil_id)) ?? null }))
        .sort((a, b) => (f.ordem === "recentes" ? String(b.publicado_em).localeCompare(String(a.publicado_em)) : (b.multiplo ?? 0) - (a.multiplo ?? 0)));
    },
    async coletasRecentes(limite) {
      return m.coletas.slice(0, limite);
    },
    async perfisComPosts(op = {}) {
      return [...m.perfis.values()]
        .filter((p) => [...m.posts.values()].some((x) => x.perfil_id === p.id) && (!op.nicho || p.nicho === op.nicho))
        .map((p) => ({ id: String(p.id), usuario: String(p.usuario), nicho: p.nicho as Nicho, seguidores: (p.seguidores as number) ?? null, ig_id: (p.ig_id as string) ?? null, nome: (p.nome as string) ?? null }));
    },
    async postsDoPerfil(perfilId, limite) {
      return [...m.posts.values()]
        .filter((p) => p.perfil_id === perfilId)
        .sort((a, b) => String(b.publicado_em).localeCompare(String(a.publicado_em)))
        .slice(0, limite)
        .map((p) => ({ ...p, analise: m.analises.get(String(p.id)) ?? null })) as never;
    },
    // R13: a mesma regra da radar_carrosseis_cortados (laminasCortadas), maior múltiplo primeiro.
    async carrosseisCortados({ limite, nicho }) {
      return [...m.posts.values()]
        .filter((p) => p.viral && (!nicho || p.nicho === nicho) && m.perfis.get(String(p.perfil_id))?.status === "ativo")
        .filter((p) => laminasCortadas({ ...(p as { media_type: string; filhos_urls: string[] }), laminas_relidas_em: (p.laminas_relidas_em as string) ?? null, analise: analiseGuardadaDe(m.analises.get(String(p.id))) }))
        .sort((a, b) => Number(b.multiplo ?? 0) - Number(a.multiplo ?? 0))
        .slice(0, limite)
        .map((p) => ({ post_id: String(p.id), perfil_id: String(p.perfil_id), nicho: p.nicho as Nicho, usuario: String(p.usuario), multiplo: (p.multiplo as number) ?? null }));
    },
    // Como a radar_gravar_laminas_relidas: mídias novas quando vieram, e o post marcado de qualquer jeito.
    async gravarLaminasRelidas(posts) {
      for (const { id, detalhe } of posts) {
        const p = m.posts.get(id);
        if (!p) continue;
        if (detalhe) {
          if (detalhe.legenda) p.legenda = detalhe.legenda;
          p.media_url = detalhe.media_url ?? p.media_url;
          p.thumbnail_url = detalhe.thumbnail_url ?? p.thumbnail_url;
          if (detalhe.filhos_urls.length) p.filhos_urls = detalhe.filhos_urls;
        }
        p.laminas_relidas_em = agora();
      }
    },
    async viraisDesde(iso) {
      const out: Partial<Record<Nicho, number>> = {};
      for (const p of m.posts.values()) if (p.viral && String(p.lido_em) >= iso) out[p.nicho as Nicho] = (out[p.nicho as Nicho] ?? 0) + 1;
      return out;
    },
  };
  return repo;
}

/** A análise guardada (como a coleta a vê) a partir da linha em memória. */
function analiseGuardadaDe(a: Record<string, unknown> | undefined): AnaliseGuardada | null {
  if (!a) return null;
  const gatilho = (g: unknown) => typeof g === "string" && g !== "nenhum";
  const laminas = (a.receita as { laminas?: unknown[] } | null | undefined)?.laminas;
  return {
    status: String(a.status), tentativas: (a.tentativas as number) ?? 1, erro: null, versao: (a.versao as number) ?? null, evidencia: a.evidencia ?? null,
    modelo: a.serve_de_modelo === true && (gatilho(a.gatilho_salvar) || gatilho(a.gatilho_compartilhar)),
    receita_laminas: Array.isArray(laminas) ? laminas.length : null,
  };
}
