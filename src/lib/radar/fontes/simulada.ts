// Fonte simulada do radar (testes, dev e demo sem token): devolve, para qualquer @, uma resposta no formato exato da
// Business Discovery, determinística pelo nome do perfil. 30 posts nos últimos 60 dias, com um normal estável e
// alguns posts muito acima dele, para o múltiplo, os virais e a análise terem o que mostrar. Nada aqui vira número
// verificado: a fonte não é verificada e as telas dizem que é exemplo.
import { ErroFonte, type CotaMeta, type FonteRadar } from "../contrato";
import { detalhesDaResposta, legendasDaResposta, lerBusinessDiscovery, POSTS_POR_PERFIL } from "./meta";

/** Gerador pseudoaleatório com semente (mulberry32): o mesmo @ dá sempre os mesmos posts. */
function sorteador(semente: string) {
  let h = 1779033703 ^ semente.length;
  for (let i = 0; i < semente.length; i++) {
    h = Math.imul(h ^ semente.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEGENDAS = [
  "5 erros que travam o seu caixa no primeiro ano (salve para conferir no fim do mês)",
  "Todo mundo acha que precisa de mais clientes. Na prática, precisa cobrar direito dos que já tem.",
  "O checklist que usamos antes de cada reunião com cliente. Mande para o sócio.",
  "Por que a sua equipe ainda perde lead no WhatsApp?",
  "Em 2023 eu quase fechei a empresa. Foi assim que a gente virou o jogo.",
  "Passo a passo para montar a sua primeira planilha de fluxo de caixa",
  "Ninguém fala disso, mas o maior custo da sua empresa não aparece no extrato.",
  "Antes e depois: o mesmo processo com e sem automação",
  "3 números que todo dono de negócio deveria olhar toda segunda",
  "Opinião impopular: reunião semanal de status é desperdício.",
];

export interface OpcoesSimulada {
  /** Momento de referência (testes): os posts ficam nos 60 dias antes dele. */
  agora?: number;
  /** Usuários que "não existem" (testam o erro de perfil). */
  inexistentes?: string[];
  /** Quanto de total_time (0 a 100) cada consulta gasta: completa, leve e detalhe (testes da cota). */
  custoCota?: { completa: number; leve: number; detalhe: number };
  /** Legenda de um post (id) no lugar da sorteada (testes de sorteio). */
  legendas?: Record<string, string>;
}

/** Quantas consultas de cada tipo a fonte simulada respondeu. */
export interface ContagemSimulada {
  completas: number;
  leves: number;
  detalhes: number;
  /** Posts pedidos nos detalhes (soma dos media.limit). */
  posts_detalhados: number;
  /** R15: consultas só de legenda. */
  legendas: number;
}

/** A resposta da Business Discovery que a fonte simulada devolve para um @ (também usada nos testes). */
export function respostaSimulada(usuario: string, limitePosts = POSTS_POR_PERFIL, agora = Date.now()) {
  const r = sorteador(usuario);
  const seguidores = Math.round(2_000 + r() * 180_000);
  const normal = Math.max(20, Math.round(seguidores * (0.008 + r() * 0.02)));
  const media = Array.from({ length: Math.min(limitePosts, 30) }, (_, i) => {
    const pico = r() < 0.12 ? 5 + r() * 8 : 0.6 + r() * 0.9;
    const tipo = r() < 0.55 ? "CAROUSEL_ALBUM" : r() < 0.6 ? "IMAGE" : "VIDEO";
    const engajamento = Math.round(normal * pico);
    const curtidas = Math.round(engajamento * 0.93);
    const quando = new Date(agora - (i * 2 + 1) * 86_400_000 - Math.round(r() * 12) * 3_600_000);
    const id = `sim-${usuario.replace(/[^a-z0-9]/g, "")}-${i + 1}`;
    return {
      id,
      caption: LEGENDAS[Math.floor(r() * LEGENDAS.length)],
      like_count: curtidas,
      comments_count: engajamento - curtidas,
      ...(tipo === "VIDEO" ? { view_count: Math.round(engajamento * (8 + r() * 10)) } : {}),
      media_type: tipo,
      media_product_type: tipo === "VIDEO" ? "REELS" : "FEED",
      permalink: `https://www.instagram.com/p/${id}/`,
      timestamp: quando.toISOString().replace(/\.\d+Z$/, "+0000"),
    };
  });
  return {
    business_discovery: {
      id: String(17841400000000000 + Math.floor(r() * 1e9)),
      username: usuario,
      name: usuario.replace(/[._]/g, " "),
      biography: "Perfil de exemplo do radar (fonte simulada).",
      followers_count: seguidores,
      media_count: 200 + Math.floor(r() * 800),
      media: { data: media },
    },
  };
}

export function fonteSimulada(op: OpcoesSimulada = {}): FonteRadar & { contagem: ContagemSimulada } {
  const contagem: ContagemSimulada = { completas: 0, leves: 0, detalhes: 0, posts_detalhados: 0, legendas: 0 };
  let cota: CotaMeta | null = null;
  let primeira: CotaMeta | null = null;
  let consultas = 0;
  const gastar = (quanto: number | undefined) => {
    if (!op.custoCota) return;
    const c = cota ?? { call_count: 0, total_cputime: 0, total_time: 0 };
    cota = { call_count: c.call_count + 1, total_cputime: c.total_cputime, total_time: c.total_time + (quanto ?? 0) };
    consultas++;
    primeira ??= cota;
  };
  const resposta = (usuario: string, limite: number) => {
    const u = usuario.trim().replace(/^@/, "").toLowerCase();
    if (op.inexistentes?.includes(u)) throw new ErroFonte("nao_profissional", "Conta não encontrada ou não é profissional.");
    const r = respostaSimulada(u, limite, op.agora ?? Date.now());
    if (op.legendas) for (const m of r.business_discovery.media.data) if (op.legendas[m.id]) m.caption = op.legendas[m.id];
    return { u, r };
  };
  return {
    id: "simulada",
    verificada: false,
    contagem,
    disponivel: () => ({ ok: true }),
    picoDaCota: () => cota,
    tempoPorConsulta: () => (primeira && cota && consultas > 1 ? Math.round(((cota.total_time - primeira.total_time) / (consultas - 1)) * 100) / 100 : null),
    ...(op.custoCota ? { ultimoUsoDaCota: () => (cota ? Math.max(cota.call_count, cota.total_cputime, cota.total_time) : null) } : {}),
    async lerPerfil(usuario, o = {}) {
      contagem.completas++;
      gastar(op.custoCota?.completa);
      const { u, r } = resposta(usuario, o.limitePosts ?? POSTS_POR_PERFIL);
      return lerBusinessDiscovery(r, u, 1);
    },
    async varrer(usuario, o) {
      contagem.leves++;
      gastar(op.custoCota?.leve);
      const { u, r } = resposta(usuario, o.limitePosts);
      // Só o que a varredura leve da Meta traz: sem legenda nem mídias; nome e bio só com comPerfil.
      const bd = r.business_discovery as Record<string, unknown> & { media: { data: Record<string, unknown>[] } };
      const leve = {
        business_discovery: {
          followers_count: bd.followers_count,
          media_count: bd.media_count,
          ...(o.comPerfil ? { id: bd.id, username: bd.username, name: bd.name, biography: bd.biography } : {}),
          media: { data: bd.media.data.map(({ caption: _c, ...m }) => (void _c, m)) },
        },
      };
      return lerBusinessDiscovery(leve, u, 1);
    },
    async legendas(usuario, o) {
      contagem.legendas++;
      gastar(op.custoCota?.leve);
      const { r } = resposta(usuario, o.limitePosts);
      return { legendas: legendasDaResposta(r), chamadas: 1 };
    },
    async detalhar(usuario, o) {
      contagem.detalhes++;
      contagem.posts_detalhados += o.limitePosts;
      gastar(op.custoCota?.detalhe);
      const { r } = resposta(usuario, o.limitePosts);
      return { detalhes: detalhesDaResposta(r), chamadas: 1 };
    },
  };
}
