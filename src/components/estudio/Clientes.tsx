"use client";

import { useEffect, useState } from "react";
import type { LeadCliente } from "@/lib/caixa/contrato-onda-c";
import { haQuanto } from "@/lib/client/caixa";
import { frasePostsComCliente, lerClientes } from "@/lib/client/clientes";

const SECUNDARIO =
  "tocavel inline-flex h-11 items-center rounded-full border border-tinta/15 bg-white px-4 text-sm font-semibold text-tinta hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** Por onde a pessoa chegou, em português simples. */
function porOnde(l: LeadCliente): string {
  if (l.origem === "comentario") return l.palavra ? `Comentou ${l.palavra}` : "Comentou no post";
  if (l.origem === "whatsapp") return "Chamou no WhatsApp";
  return "Mandou mensagem";
}

/**
 * Aba "Clientes" da caixa (Rodada 11, Onda C): quem pediu preço, horário ou orçamento depois de um post, com o post de
 * onde veio, o que pediu e quando. "Responder" leva à conversa, com o rascunho na voz do founder que a caixa já faz.
 * A lista vem da classificação do Ocre (GET /api/conta/clientes).
 */
export function Clientes({ onResponder }: { onResponder: (mensagemId: string) => void }) {
  const [estado, setEstado] = useState<{ leads: LeadCliente[]; posts: number } | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    let vivo = true;
    lerClientes().then(
      (r) => vivo && setEstado({ leads: r.leads, posts: r.posts_com_cliente }),
      () => vivo && setErro(true),
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (erro) return <p className="mt-6 rounded-2xl bg-papel-2 px-4 py-3 text-sm text-tinta-2">Não deu para abrir a lista de clientes agora. Tente de novo em instantes.</p>;
  if (!estado)
    return (
      <div className="mt-6 space-y-3" aria-busy="true">
        {[0, 1].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-3xl bg-papel-2/70" />
        ))}
      </div>
    );
  if (!estado.leads.length)
    return (
      <p className="mt-6 max-w-xl rounded-3xl border border-dashed border-tinta/20 px-5 py-6 text-sm leading-relaxed text-tinta-2">
        Quando alguém pedir preço, horário ou orçamento por mensagem depois de um post, aparece aqui, com o post de onde veio.
      </p>
    );

  return (
    <>
      <p className="mt-6 text-sm text-tinta-2">
        <span className="font-semibold text-tinta">{frasePostsComCliente(estado.posts)}</span>
        {estado.leads.length === 1 ? ". 1 pessoa pediu algo." : `. ${estado.leads.length} pessoas pediram algo.`}
      </p>
      <ul aria-label="Clientes" className="mt-4 space-y-3">
        {estado.leads.map((l) => (
          <li key={l.id} className={`rounded-3xl bg-white p-5 ${l.estado === "arquivado" ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="font-semibold text-tinta">{l.nome || l.perfil || "Alguém"}</p>
              <p className="text-xs text-tinta-3">
                {porOnde(l)} · <time dateTime={l.criado_em}>{haQuanto(l.criado_em)}</time>
              </p>
            </div>
            {l.nome && l.perfil && <p className="text-xs text-tinta-3">{l.perfil}</p>}
            <p className="mt-2 text-tinta">{`“${l.pedido}”`}</p>
            {l.post_titulo && <p className="mt-2 text-sm text-tinta-2">{`Veio do post: ${l.post_titulo}`}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {l.mensagem_id ? (
                <button type="button" onClick={() => onResponder(l.mensagem_id!)} className={SECUNDARIO}>
                  Responder
                </button>
              ) : (
                <p className="text-sm text-tinta-3">{l.origem === "whatsapp" ? "Chegou pelo WhatsApp: responda por lá." : "Responda pela rede onde a pessoa escreveu."}</p>
              )}
              {l.estado === "respondido" && <span className="text-sm font-semibold text-aprovado">Respondido</span>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
