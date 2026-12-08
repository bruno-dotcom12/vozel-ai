// Resultados da conta (GET /api/conta/resultados): os posts publicados de todas as pautas com o que renderam
// (lidos da Zernio ou informados em "Já postei"), o que funcionou em português simples, os sinais de negócio e o que
// está salvando no nicho agora. Cada fonte que falha fica de fora sem derrubar as outras.
import type { Scope } from "@/lib/assinatura/contrato";
import type { RespostaVirais } from "@/lib/radar/contrato";
import { linkSeguro } from "@/lib/publicacao/regras";
import type { ResultadoPost } from "@/lib/feedback";
import { NICHOS, type Analise, type Formato, type Nicho, type Rede } from "@/lib/types";
import { personalizacaoSchema } from "@/lib/pautas";
import { validScope } from "@/lib/workspace/drafts";
import { clientFor, serviceFor, unavailable } from "@/lib/workspace/repository";
import { capaDoPost, type NumerosPost, type Personalizacao, type PostResultado, type RespostaResultados, type SinalNegocio } from "./contrato";
import { oQueFuncionou, ordenarPosts, taxaGuardar } from "./ranking";

/** Pautas lidas para achar os posts publicados (as mais recentes). */
const MAX_PAUTAS = 40;
/** Posts na lista de Resultados. */
const MAX_POSTS = 60;

/** Leitura automática mais recente de um post publicado pela Zernio (o MetricaPublicada da Forja). */
export interface MetricaLida {
  publicacao_id: string;
  analise_id: string;
  post_id: string;
  rede: string;
  publicado_em: string | null;
  link: string | null;
  miniatura: string | null;
  /** null: ainda sem leitura. */
  janela: "24h" | "72h" | "7d" | null;
  coletado_em: string | null;
  alcance: number | null;
  visualizacoes: number | null;
  curtidas: number | null;
  comentarios: number | null;
  salvamentos: number | null;
  compartilhamentos: number | null;
  seguidores_ganhos: number | null;
  cliques_site: number | null;
}

/** Publicação publicada pelo app (com ou sem leitura). */
export interface PublicadaLida {
  id: string;
  analise_id: string;
  post_id: string;
  rede: string;
  publicado_em: string | null;
  link: string | null;
}

export interface DependenciasResultados {
  /** Pautas do workspace (mais recentes primeiro), com o site de cada uma. */
  pautas: (scope: Scope) => Promise<{ id: string; site: string; criado_em: string }[]>;
  publicadas: (scope: Scope) => Promise<PublicadaLida[]>;
  metricas: (scope: Scope) => Promise<MetricaLida[]>;
  /** "Já postei" de um site (a mais recente de cada post vem por último). */
  manuais: (site: string) => Promise<ResultadoPost[]>;
  analise: (id: string) => Promise<Analise | null>;
  sinais: (scope: Scope) => Promise<SinalNegocio[]>;
  /** Personalização guardada de cada post (cor, modelo, foto, texto editado), por "analise|post". */
  personalizacoes: (scope: Scope, analiseIds: string[]) => Promise<Record<string, Personalizacao>>;
  virais: (nicho: Nicho) => Promise<RespostaVirais>;
  /**
   * A marca declarada da conta (contexto salvo): domínio e nicho confirmado. Resultados mostra o nicho dela, nunca o da
   * última pauta (que pode ser de "Outro site").
   */
  marca?: (scope: Scope) => Promise<{ dominio: string | null; nicho: Nicho | null }>;
}

const vazio = <T>(p: Promise<T[]>, onde: string): Promise<T[]> =>
  p.catch((e: unknown) => {
    console.error(`[resultados] ${onde} falhou: ${e instanceof Error ? e.name : "erro"}`);
    return [];
  });

const REDES: readonly Rede[] = ["instagram", "linkedin", "x", "facebook"];
const redeValida = (r: string | null | undefined): Rede | null => (REDES.includes(r as Rede) ? (r as Rede) : null);

function numerosVazios(): NumerosPost {
  return { alcance: null, visualizacoes: null, curtidas: null, comentarios: null, salvamentos: null, compartilhamentos: null, seguidores_ganhos: null, cliques_site: null };
}

const semWww = (s: string) => s.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];

/** Resultados montados a partir das fontes. Exportado para os testes. */
export function createResultadosService(deps: DependenciasResultados) {
  return {
    /** `op.analiseId`: a pauta aberta na tela; se for da conta, o nicho de Resultados é o dela. */
    async montar(scope: Scope, op: { analiseId?: string } = {}): Promise<RespostaResultados> {
      validScope(scope);
      // Tudo o que não depende de outra fonte sai junto; os virais do nicho saem assim que a marca diz o nicho.
      const semVirais = (e: unknown) => {
        console.error(`[resultados] virais falhou: ${e instanceof Error ? e.name : "erro"}`);
        return null;
      };
      const nichoValido = (n: string | null | undefined): Nicho | null => (n && NICHOS.some((x) => x.id === n) ? (n as Nicho) : null);
      const marcaP = deps.marca ? deps.marca(scope).catch(() => null) : Promise.resolve(null);
      const viraisDaMarcaP = marcaP.then((m) => (nichoValido(m?.nicho) ? deps.virais(nichoValido(m?.nicho)!).catch(semVirais) : null));
      const [pautas, publicadas, metricas, sinais, marca] = await Promise.all([
        vazio(deps.pautas(scope), "pautas"),
        vazio(deps.publicadas(scope), "publicadas"),
        vazio(deps.metricas(scope), "metricas"),
        vazio(deps.sinais(scope), "sinais"),
        marcaP,
      ]);
      const daConta = new Set(pautas.slice(0, MAX_PAUTAS).map((p) => p.id));
      const chave = (a: string, p: string) => `${a}|${p}`;
      // Com a pauta aberta, Resultados é da marca dela: só as pautas do mesmo site (uma análise avulsa de outro site
      // não mostra os posts da empresa da conta, nem o contrário).
      const siteAberto = op.analiseId ? semWww(pautas.find((p) => p.id === op.analiseId)?.site ?? "") : "";
      const doSite = new Set(pautas.slice(0, MAX_PAUTAS).filter((p) => !siteAberto || semWww(p.site) === siteAberto).map((p) => p.id));
      const daMarcaAberta = (analiseId: string | null) => !siteAberto || (!!analiseId && doSite.has(analiseId));
      // Sinal sem post: fica na marca da conta (ou em tudo, sem marca conhecida), não numa análise avulsa.
      const sinaisDoSite = sinais.filter((s) => (s.analise_id ? daMarcaAberta(s.analise_id) : !siteAberto || !marca?.dominio || semWww(marca.dominio) === siteAberto));

      // "Já postei" das pautas da conta: a mais recente de cada post vale.
      const sites = [...new Set(pautas.slice(0, MAX_PAUTAS).filter((p) => doSite.has(p.id)).map((p) => p.site).filter(Boolean))];
      const manuais = new Map<string, ResultadoPost>();
      for (const lista of await Promise.all(sites.map((s) => vazio(deps.manuais(s), "manuais")))) {
        for (const r of lista) if (doSite.has(r.analise_id)) manuais.set(chave(r.analise_id, r.post_id), r);
      }

      // Uma linha por post: publicado pelo app (com ou sem leitura) ou informado à mão.
      const porPost = new Map<string, { analise_id: string; post_id: string; pub?: PublicadaLida; met?: MetricaLida; manual?: ResultadoPost }>();
      const pegar = (a: string, p: string) => {
        const k = chave(a, p);
        const atual = porPost.get(k) ?? { analise_id: a, post_id: p };
        porPost.set(k, atual);
        return atual;
      };
      for (const p of publicadas) if (daMarcaAberta(p.analise_id)) pegar(p.analise_id, p.post_id).pub ??= p;
      for (const m of metricas) {
        if (!daMarcaAberta(m.analise_id)) continue;
        const l = pegar(m.analise_id, m.post_id);
        // Mesmo post em duas redes: fica a leitura com mais alcance.
        if (!l.met || (m.alcance ?? 0) > (l.met.alcance ?? 0)) l.met = m;
      }
      for (const [k, r] of manuais) {
        const l = porPost.get(k) ?? pegar(r.analise_id, r.post_id);
        l.manual = r;
      }

      // Os posts vêm das análises: só as que têm algo publicado.
      const ids = [...new Set([...porPost.values()].map((l) => l.analise_id))].slice(0, MAX_PAUTAS);
      const analises = new Map<string, Analise>();
      const [, pers] = await Promise.all([
        Promise.all(
          ids.map(async (id) => {
            const a = await deps.analise(id).catch(() => null);
            if (a) analises.set(id, a);
          }),
        ),
        ids.length ? deps.personalizacoes(scope, ids).catch(() => ({}) as Record<string, Personalizacao>) : Promise.resolve({} as Record<string, Personalizacao>),
      ]);
      const contagemSinais = new Map<string, number>();
      for (const s of sinaisDoSite) if (s.analise_id && s.post_id) contagemSinais.set(chave(s.analise_id, s.post_id), (contagemSinais.get(chave(s.analise_id, s.post_id)) ?? 0) + 1);

      const posts: PostResultado[] = [];
      for (const l of porPost.values()) {
        const post = analises.get(l.analise_id)?.posts.find((p) => p.id === l.post_id);
        // Post que não está mais na pauta (análise apagada): sem o gancho não dá para mostrar.
        if (!post) continue;
        const numeros = numerosVazios();
        let fonte: PostResultado["fonte"] = "sem_numeros";
        const m = l.met;
        const temLeitura = !!m && [m.alcance, m.curtidas, m.salvamentos, m.compartilhamentos, m.visualizacoes].some((x) => x != null);
        if (m && temLeitura) {
          fonte = "zernio";
          Object.assign(numeros, {
            alcance: m.alcance, visualizacoes: m.visualizacoes, curtidas: m.curtidas, comentarios: m.comentarios,
            salvamentos: m.salvamentos, compartilhamentos: m.compartilhamentos, seguidores_ganhos: m.seguidores_ganhos, cliques_site: m.cliques_site,
          });
        } else if (l.manual && [l.manual.alcance, l.manual.curtidas, l.manual.comentarios, l.manual.salvamentos, l.manual.compartilhamentos].some((x) => x != null)) {
          // Registro sem nenhum número (o "resultado vazio" que a publicação pela Zernio gravava) não conta como informado.
          fonte = "manual";
          const r = l.manual;
          Object.assign(numeros, { alcance: r.alcance, curtidas: r.curtidas, comentarios: r.comentarios, salvamentos: r.salvamentos, compartilhamentos: r.compartilhamentos ?? null });
        }
        posts.push({
          analise_id: l.analise_id,
          post_id: l.post_id,
          gancho: pers[chave(l.analise_id, l.post_id)]?.edicao?.gancho?.trim() || post.gancho,
          formato: (post.formato as Formato) ?? null,
          padrao_id: post.padrao_inspirador || null,
          rede: redeValida(m?.rede ?? l.pub?.rede) ?? post.rede_principal ?? null,
          publicado_em: m?.publicado_em ?? l.pub?.publicado_em ?? null,
          link: linkSeguro(m?.link ?? l.pub?.link ?? null),
          miniatura: m?.miniatura && /^https:\/\//.test(m.miniatura) ? m.miniatura : null,
          capa: capaDoPost(l.post_id, post.template, pers[chave(l.analise_id, l.post_id)]),
          fonte,
          janela: fonte === "zernio" ? (m?.janela ?? null) : null,
          numeros,
          taxa_guardar: taxaGuardar(numeros),
          sinais: contagemSinais.get(chave(l.analise_id, l.post_id)) ?? 0,
        });
      }

      const ordenados = ordenarPosts(posts, sinaisDoSite).slice(0, MAX_POSTS);
      const funcionou = oQueFuncionou(ordenados, sinaisDoSite);

      // O nicho da marca da conta: o confirmado no contexto; sem ele, o da pauta mais recente dessa marca. Pauta de
      // "Outro site" nunca muda o nicho de Resultados.
      // A pauta aberta na tela manda: é a marca que o founder está olhando (a conta pode ter pautas de outros sites).
      const aberta = op.analiseId && daConta.has(op.analiseId) ? (analises.get(op.analiseId) ?? (await deps.analise(op.analiseId).catch(() => null))) : null;
      const nichoAberta = nichoValido(aberta?.nicho);
      const daMarca = marca?.dominio ? pautas.find((p) => semWww(p.site) === marca.dominio) : pautas[0];
      const ultima = !nichoAberta && !marca?.nicho && daMarca ? (analises.get(daMarca.id) ?? (await deps.analise(daMarca.id).catch(() => null))) : null;
      const nicho = nichoAberta ?? nichoValido(marca?.nicho) ?? nichoValido(ultima?.nicho);
      const virais = !nicho ? null : nicho === nichoValido(marca?.nicho) ? await viraisDaMarcaP : await deps.virais(nicho).catch(semVirais);

      return {
        posts: ordenados,
        o_que_funcionou: funcionou.frases,
        falta_para_aprender: funcionou.falta,
        sinais: sinaisDoSite,
        nicho: nicho && virais ? { ...virais, nicho, nome: NICHOS.find((n) => n.id === nicho)!.nome } : null,
      };
    },
  };
}

// ---------- Fontes reais ----------

const COLUNAS_PUB = "id, analise_id, post_id, rede, publicado_em, link";

/** Um cliente da sessão por pedido: cada clientFor confere o usuário no Supabase, e as leituras de um pedido são várias. */
const sessoes = new WeakMap<Scope, ReturnType<typeof clientFor>>();
function sessao(scope: Scope) {
  let c = sessoes.get(scope);
  if (!c) {
    c = clientFor(scope);
    c.catch(() => sessoes.delete(scope));
    sessoes.set(scope, c);
  }
  return c;
}

const VIRAIS_VALIDADE_MS = 5 * 60_000;
const viraisGuardados = new Map<Nicho, { em: number; r: RespostaVirais }>();

const dependenciasReais: DependenciasResultados = {
  async marca(scope) {
    const [{ carregarContexto }, { nichoDasPreferencias }] = await Promise.all([import("@/lib/workspace/contexto"), import("./admirados")]);
    const dados = (await carregarContexto(scope)).dados;
    const dominio = dados?.contexto_empresa?.empresa?.toLowerCase().replace(/^www\./, "") || null;
    return { dominio, nicho: nichoDasPreferencias(dados) };
  },
  // Só o id, o site e a data de cada pauta (sem as contagens de decisões da lista de pautas).
  async pautas(scope) {
    const client = await sessao(scope);
    const { data, error } = await client.from("lotes_gerados").select("analise_id, criado_em")
      .eq("workspace_id", scope.workspaceId).order("criado_em", { ascending: false }).limit(MAX_PAUTAS);
    if (error || !Array.isArray(data)) unavailable();
    const lotes = data as { analise_id: string; criado_em: string }[];
    if (!lotes.length) return [];
    // A tabela analises não tem RLS de dono: só é lida com os ids que lotes_gerados (pelo RLS) deu.
    const servico = await serviceFor(scope);
    const r = await servico.from("analises").select("id, site:dados->brand->>dominio").in("id", lotes.map((l) => l.analise_id));
    if (r.error || !Array.isArray(r.data)) unavailable();
    const sites = new Map((r.data as { id: string; site: string | null }[]).map((a) => [a.id, a.site ?? ""]));
    return lotes.filter((l) => sites.has(l.analise_id)).map((l) => ({ id: l.analise_id, site: sites.get(l.analise_id)!, criado_em: l.criado_em }));
  },
  async publicadas(scope) {
    const client = await sessao(scope);
    const { data, error } = await client.from("publicacoes").select(COLUNAS_PUB).eq("workspace_id", scope.workspaceId)
      .eq("estado", "publicado").order("publicado_em", { ascending: false }).limit(200);
    if (error) return [];
    return (data ?? []) as PublicadaLida[];
  },
  async metricas(scope) {
    const { lerMetricasPublicadas } = await import("@/lib/publicacao/metricas");
    return lerMetricasPublicadas(scope);
  },
  async manuais(site) {
    const { store } = await import("@/lib/store");
    return store.listarResultados(site);
  },
  async analise(id) {
    const { store } = await import("@/lib/store");
    return store.buscarAnalise(id);
  },
  async sinais(scope) {
    const { listarSinais } = await import("./sinais");
    return listarSinais(scope);
  },
  async personalizacoes(scope, ids) {
    if (!ids.length) return {};
    const client = await sessao(scope);
    const { data, error } = await client.from("post_personalizacoes").select("analise_id, post_id, dados")
      .eq("workspace_id", scope.workspaceId).in("analise_id", ids).limit(1000);
    if (error || !Array.isArray(data)) return {};
    const saida: Record<string, Personalizacao> = {};
    for (const d of data as { analise_id: string; post_id: string; dados: unknown }[]) {
      const p = personalizacaoSchema.safeParse(d.dados);
      if (p.success) saida[`${d.analise_id}|${d.post_id}`] = p.data;
    }
    return saida;
  },
  async virais(nicho) {
    // Os virais do nicho são os mesmos para todo mundo do nicho e mudam uma vez por noite: guarda por alguns minutos.
    const guardado = viraisGuardados.get(nicho);
    if (guardado && Date.now() - guardado.em < VIRAIS_VALIDADE_MS) return guardado.r;
    const { viraisDoNicho } = await import("@/lib/radar/consultas");
    const r = await viraisDoNicho({ nicho, dias: 30, limite: 6 });
    viraisGuardados.set(nicho, { em: Date.now(), r });
    return r;
  },
};

const service = createResultadosService(dependenciasReais);
export const montarResultados = service.montar;
