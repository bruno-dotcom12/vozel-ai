// Alerta de primeira hora (Rodada 8, onda B; decisão do Bruno em 01/10): 1 e-mail no primeiro comentário de um post
// nosso dentro dos 60 minutos e, aos 45 minutos, um segundo só se ainda houver resposta esperando aprovação. Nada mais
// naquele post. O webhook comment.received da Zernio chama avaliarPrimeiraHora depois de gravar o comentário (só de
// publicação nossa com menos de 60 min); o cron de 10 em 10 minutos chama rodarSegundoAvisoPrimeiraHora. Nunca lança e
// é idempotente (a Zernio repete eventos): a trava é avisos_enviados (chaves "<publicação>:1" e "<publicação>:2").
import { montarEmailPrimeiraHora } from "@/lib/email/avisos";
import type { EmailParaEnviar } from "@/lib/semanal/resend";
import type { AvisosDaConta } from "./comum";

export const JANELA_MIN = 60;
export const SEGUNDO_AVISO_MIN = 45;
/** Estados da caixa que esperam o founder (combinado com a Forja em 01/10). */
export const ESPERANDO_FOUNDER = ["classificada", "precisa_de_voce"];

export interface PublicacaoDoAviso {
  id: string;
  workspace_id: string;
  rede: "instagram" | "linkedin";
  publicado_em: string;
  link: string | null;
  gancho: string;
}

export interface DependenciasPrimeiraHora {
  publicacao(workspaceId: string, publicacaoId: string): Promise<PublicacaoDoAviso | null>;
  /** Comentários recebidos e os que esperam o founder (classificados ou à espera de uma resposta dele, fora o spam) deste post. */
  contagem(workspaceId: string, publicacaoId: string): Promise<{ comentarios: number; aguardando: number }>;
  avisos(workspaceId: string): Promise<AvisosDaConta>;
  dono(workspaceId: string): Promise<{ email: string } | null>;
  reservar(workspaceId: string, chave: string, dados: Record<string, unknown>): Promise<boolean>;
  concluir(workspaceId: string, chave: string, r: { emailId?: string | null; erro?: string | null }): Promise<void>;
  links(workspaceId: string): { linkDescadastro: string; linkPreferencias: string; linkCaixa: string; cabecalhos: Record<string, string> };
  enviar(e: EmailParaEnviar): Promise<string>;
  /** Publicações com o primeiro aviso dado e que fazem de 45 a 60 minutos agora (candidatas ao segundo). */
  paraSegundoAviso(agora: Date): Promise<{ workspace_id: string; publicacao_id: string }[]>;
  disponivel(): boolean;
  agora?: () => Date;
}

type Resultado = "enviado" | "pulado" | "falhou";

export function createPrimeiraHora(d: DependenciasPrimeiraHora) {
  const agora = () => d.agora?.() ?? new Date();

  async function avisar(workspaceId: string, publicacaoId: string, n: 1 | 2): Promise<Resultado> {
    if (!d.disponivel()) return "pulado";
    const pub = await d.publicacao(workspaceId, publicacaoId);
    if (!pub) return "pulado";
    const minutos = (agora().getTime() - Date.parse(pub.publicado_em)) / 60_000;
    if (!(minutos >= 0 && minutos < JANELA_MIN) || (n === 2 && minutos < SEGUNDO_AVISO_MIN)) return "pulado";
    const [conta, avisos] = await Promise.all([d.contagem(workspaceId, publicacaoId), d.avisos(workspaceId)]);
    if (!avisos.primeira_hora || conta.comentarios < 1 || (n === 2 && conta.aguardando < 1)) return "pulado";
    const chave = `${publicacaoId}:${n}`;
    if (!(await d.reservar(workspaceId, chave, { comentarios: conta.comentarios, aguardando: conta.aguardando, minutos: Math.round(minutos) }))) return "pulado";
    try {
      const dono = await d.dono(workspaceId);
      if (!dono) {
        await d.concluir(workspaceId, chave, { erro: "conta sem e-mail do dono" });
        return "falhou";
      }
      const l = d.links(workspaceId);
      const email = montarEmailPrimeiraHora({
        gancho: pub.gancho, rede: pub.rede, minutos, comentarios: conta.comentarios, aguardando: conta.aguardando,
        linkCaixa: l.linkCaixa, linkPost: pub.link, linkDescadastro: l.linkDescadastro, linkPreferencias: l.linkPreferencias,
      });
      const emailId = await d.enviar({ para: dono.email, assunto: email.assunto, html: email.html, texto: email.texto, cabecalhos: l.cabecalhos, idempotencia: `primeira-hora-${chave}` });
      await d.concluir(workspaceId, chave, { emailId });
      return "enviado";
    } catch (e) {
      await d.concluir(workspaceId, chave, { erro: e instanceof Error ? e.message.slice(0, 200) : "erro" }).catch(() => undefined);
      return "falhou";
    }
  }

  return {
    /** O webhook chama a cada comentário novo: só o primeiro dentro dos 60 minutos vira e-mail. Nunca lança. */
    async avaliar(workspaceId: string, publicacaoId: string): Promise<Resultado> {
      try {
        return await avisar(workspaceId, publicacaoId, 1);
      } catch (e) {
        console.error(`[primeira-hora] ${e instanceof Error ? e.name : "erro"}`);
        return "falhou";
      }
    },
    /** Cron de 10 em 10 minutos: o segundo aviso, aos 45 minutos, só com resposta esperando aprovação. */
    async rodarSegundoAviso(): Promise<{ enviados: number; pulados: number; falhas: number }> {
      const r = { enviados: 0, pulados: 0, falhas: 0 };
      if (!d.disponivel()) return r;
      const lista = await d.paraSegundoAviso(agora()).catch(() => []);
      for (const p of lista) {
        const s = await avisar(p.workspace_id, p.publicacao_id, 2).catch((): Resultado => "falhou");
        if (s === "enviado") r.enviados++;
        else if (s === "falhou") r.falhas++;
        else r.pulados++;
      }
      return r;
    },
  };
}

// ---------- Produção ----------

let servico: ReturnType<typeof createPrimeiraHora> | null = null;
async function producao() {
  if (servico) return servico;
  const c = await import("./comum");
  const { appOrigin } = await import("@/lib/assinatura/config");
  servico = createPrimeiraHora({
    async publicacao(ws, id) {
      const { data } = await c.admin().from("publicacoes").select("id, workspace_id, analise_id, post_id, rede, publicado_em, link")
        .eq("workspace_id", ws).eq("id", id).eq("estado", "publicado").maybeSingle();
      const p = data as { id: string; workspace_id: string; analise_id: string; post_id: string; rede: string; publicado_em: string | null; link: string | null } | null;
      if (!p?.publicado_em || (p.rede !== "instagram" && p.rede !== "linkedin")) return null;
      const { store } = await import("@/lib/store");
      const a = await store.buscarAnalise(p.analise_id).catch(() => null);
      const gancho = a?.posts.find((x) => x.id === p.post_id)?.gancho ?? a?.roteiros?.find((x) => x.id === p.post_id)?.gancho ?? "Seu post";
      return { id: p.id, workspace_id: p.workspace_id, rede: p.rede, publicado_em: p.publicado_em, link: p.link, gancho };
    },
    async contagem(ws, id) {
      const base = () => c.admin().from("caixa_mensagens").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("publicacao_id", id).eq("tipo", "comentario");
      // Esperando o founder: classificada (com rascunho ou não) ou precisa_de_voce (a memória não responde), fora o spam.
      const [todos, esperando] = await Promise.all([base(), base().in("estado", ESPERANDO_FOUNDER).or("classe.is.null,classe.neq.spam")]);
      return { comentarios: todos.count ?? 0, aguardando: esperando.count ?? 0 };
    },
    avisos: c.avisosDaConta,
    dono: c.donoDaConta,
    reservar: (ws, chave, dados) => c.reservarAviso(ws, "primeira_hora", chave, dados),
    concluir: (ws, chave, r) => c.concluirAviso(ws, "primeira_hora", chave, r),
    links: (ws) => ({ ...c.linksDoAviso(ws, "primeira_hora"), linkCaixa: `${appOrigin()}/app?aba=conversas` }),
    enviar: c.enviarPadrao,
    async paraSegundoAviso(agora) {
      const de = new Date(agora.getTime() - JANELA_MIN * 60_000).toISOString();
      const ate = new Date(agora.getTime() - SEGUNDO_AVISO_MIN * 60_000).toISOString();
      const { data } = await c.admin().from("publicacoes").select("id, workspace_id").eq("estado", "publicado").gt("publicado_em", de).lte("publicado_em", ate).limit(200);
      const pubs = (data ?? []) as { id: string; workspace_id: string }[];
      if (!pubs.length) return [];
      const { data: av } = await c.admin().from("avisos_enviados").select("chave").eq("tipo", "primeira_hora").in("chave", pubs.map((p) => `${p.id}:1`));
      const comPrimeiro = new Set(((av ?? []) as { chave: string }[]).map((a) => a.chave.replace(/:1$/, "")));
      return pubs.filter((p) => comPrimeiro.has(p.id)).map((p) => ({ workspace_id: p.workspace_id, publicacao_id: p.id }));
    },
    disponivel: () => c.avisosDisponiveis().disponivel,
  });
  return servico;
}

/** Avalia e, se for o caso, avisa o founder por e-mail. Nunca lança. Contrato com a Forja (webhook da Zernio). */
export async function avaliarPrimeiraHora(workspaceId: string, publicacaoId: string): Promise<void> {
  try {
    await (await producao()).avaliar(workspaceId, publicacaoId);
  } catch (e) {
    console.error(`[primeira-hora] ${e instanceof Error ? e.name : "erro"}`);
  }
}

/** Segundo aviso (cron de 10 em 10 minutos). */
export async function rodarSegundoAvisoPrimeiraHora(): Promise<{ enviados: number; pulados: number; falhas: number }> {
  return (await producao()).rodarSegundoAviso();
}
