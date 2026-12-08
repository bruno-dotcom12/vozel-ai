// Aviso de comentário novo no LinkedIn (Rodada 8, onda B; aprovado pelo Bruno em 01/10). O LinkedIn não deixa ler nem
// responder comentários de membro por API: a Forja detecta pela contagem (contarComentariosLinkedIn, cron de 10 em 10
// minutos) e chama avisarComentariosLinkedIn com a lista. O e-mail leva o link do post e diz para responder no app; o
// rascunho de resposta só sai se o founder colar o comentário no vozel. No máximo 1 e-mail por post por hora (a trava
// é avisos_enviados, chave "<publicação>:<hora UTC>"). Nunca lança e é idempotente.
import { montarEmailComentariosLinkedin } from "@/lib/email/avisos";
import type { EmailParaEnviar } from "@/lib/semanal/resend";
import type { AvisosDaConta } from "./comum";

export interface ComentariosLinkedin {
  workspace_id: string;
  publicacao_id: string;
  link: string | null;
  novos: number;
  total: number;
}

export interface DependenciasLinkedin {
  avisos(workspaceId: string): Promise<AvisosDaConta>;
  dono(workspaceId: string): Promise<{ email: string } | null>;
  /** O gancho do post publicado (para o assunto), ou null. */
  gancho(workspaceId: string, publicacaoId: string): Promise<string | null>;
  reservar(workspaceId: string, chave: string, dados: Record<string, unknown>): Promise<boolean>;
  concluir(workspaceId: string, chave: string, r: { emailId?: string | null; erro?: string | null }): Promise<void>;
  links(workspaceId: string): { linkDescadastro: string; linkPreferencias: string; linkRascunho: string; cabecalhos: Record<string, string> };
  enviar(e: EmailParaEnviar): Promise<string>;
  disponivel(): boolean;
  agora?: () => Date;
}

/** Só link https do LinkedIn vai no botão (a lista vem da Zernio). */
const linkDoLinkedin = (l: string | null) => (l && /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(l) ? l : null);

export function createAvisoLinkedin(d: DependenciasLinkedin) {
  const agora = () => d.agora?.() ?? new Date();
  return async function avisar(lista: ComentariosLinkedin[]): Promise<{ enviados: number; pulados: number; falhas: number }> {
    const r = { enviados: 0, pulados: 0, falhas: 0 };
    if (!d.disponivel()) return { ...r, pulados: lista.length };
    // Um e-mail por post: a mesma publicação repetida na lista conta uma vez, com a maior contagem.
    const porPub = new Map<string, ComentariosLinkedin>();
    for (const x of lista) {
      if (!x?.workspace_id || !x.publicacao_id || !(x.novos > 0)) continue;
      const a = porPub.get(x.publicacao_id);
      if (!a || x.total > a.total) porPub.set(x.publicacao_id, x);
    }
    r.pulados += lista.length - porPub.size;
    const hora = agora().toISOString().slice(0, 13);
    for (const x of porPub.values()) {
      try {
        if (!(await d.avisos(x.workspace_id)).linkedin_comentarios) { r.pulados++; continue; }
        const chave = `${x.publicacao_id}:${hora}`;
        if (!(await d.reservar(x.workspace_id, chave, { novos: x.novos, total: x.total }))) { r.pulados++; continue; }
        const dono = await d.dono(x.workspace_id);
        if (!dono) {
          await d.concluir(x.workspace_id, chave, { erro: "conta sem e-mail do dono" });
          r.falhas++;
          continue;
        }
        const l = d.links(x.workspace_id);
        const email = montarEmailComentariosLinkedin({
          gancho: await d.gancho(x.workspace_id, x.publicacao_id).catch(() => null),
          novos: x.novos, total: x.total, linkPost: linkDoLinkedin(x.link),
          linkRascunho: l.linkRascunho, linkDescadastro: l.linkDescadastro, linkPreferencias: l.linkPreferencias,
        });
        try {
          const emailId = await d.enviar({ para: dono.email, assunto: email.assunto, html: email.html, texto: email.texto, cabecalhos: l.cabecalhos, idempotencia: `linkedin-${chave}` });
          await d.concluir(x.workspace_id, chave, { emailId });
          r.enviados++;
        } catch (e) {
          await d.concluir(x.workspace_id, chave, { erro: e instanceof Error ? e.message.slice(0, 200) : "erro" }).catch(() => undefined);
          r.falhas++;
        }
      } catch (e) {
        console.error(`[aviso-linkedin] ${e instanceof Error ? e.name : "erro"}`);
        r.falhas++;
      }
    }
    return r;
  };
}

// ---------- Produção ----------

let avisarProducao: ReturnType<typeof createAvisoLinkedin> | null = null;
async function producao() {
  if (avisarProducao) return avisarProducao;
  const c = await import("./comum");
  const { appOrigin } = await import("@/lib/assinatura/config");
  avisarProducao = createAvisoLinkedin({
    avisos: c.avisosDaConta,
    dono: c.donoDaConta,
    async gancho(ws, id) {
      const { data } = await c.admin().from("publicacoes").select("analise_id, post_id").eq("workspace_id", ws).eq("id", id).maybeSingle();
      const p = data as { analise_id: string; post_id: string } | null;
      if (!p) return null;
      const { store } = await import("@/lib/store");
      const a = await store.buscarAnalise(p.analise_id).catch(() => null);
      return a?.posts.find((x) => x.id === p.post_id)?.gancho ?? a?.roteiros?.find((x) => x.id === p.post_id)?.gancho ?? null;
    },
    reservar: (ws, chave, dados) => c.reservarAviso(ws, "linkedin_comentarios", chave, dados),
    concluir: (ws, chave, r) => c.concluirAviso(ws, "linkedin_comentarios", chave, r),
    links: (ws) => ({ ...c.linksDoAviso(ws, "linkedin_comentarios"), linkRascunho: `${appOrigin()}/app?aba=conversas` }),
    enviar: c.enviarPadrao,
    disponivel: () => c.avisosDisponiveis().disponivel,
  });
  return avisarProducao;
}

/** Avisa o founder dos comentários novos. Nunca lança. Contrato com a Forja (cron de 10 em 10 minutos). */
export async function avisarComentariosLinkedIn(lista: ComentariosLinkedin[]): Promise<void> {
  try {
    await (await producao())(lista);
  } catch (e) {
    console.error(`[aviso-linkedin] ${e instanceof Error ? e.name : "erro"}`);
  }
}
