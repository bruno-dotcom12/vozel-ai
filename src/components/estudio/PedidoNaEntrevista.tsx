"use client";

import type { PedidoKit } from "@/lib/motor/contrato";
import { pedidoDaSemana, pedirFotosDoKit, resumoDoKit, rolarAteEnvio } from "./kit";

/**
 * Rodada 10: no topo da entrevista da semana, o mesmo pedido curto do kit que a revisão do post mostra, com "Mandar
 * fotos". Um pedido: o texto dele. Mais de um: o resumo da semana. `extra`: o pedido das fotos que liberam as fotos por
 * IA sérias e de perfil, numa linha própria. Sem pedido aberto, nada.
 */
export function PedidoNaEntrevista({ pedidos, extra = null }: { pedidos: PedidoKit[]; extra?: PedidoKit | null }) {
  const pedido = pedidoDaSemana(pedidos);
  if (!pedido && !extra) return null;
  return (
    <>
      {pedido && <LinhaDoPedido pedido={pedido} resumo={pedidos.length > 1 ? resumoDoKit(pedidos) : null} />}
      {extra && <LinhaDoPedido pedido={extra} resumo={null} />}
    </>
  );
}

function LinhaDoPedido({ pedido, resumo }: { pedido: PedidoKit; resumo: ReturnType<typeof resumoDoKit> }) {
  return (
    // No celular o botão desce para baixo do texto; a frase não fica espremida numa coluna estreita.
    <div className="mt-4 flex flex-col items-start gap-3 rounded-3xl border border-pauta/40 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0 text-sm leading-relaxed text-tinta-2 sm:flex-1">
        <p className={resumo ? "font-semibold text-tinta" : "font-medium text-tinta"}>{resumo ? resumo.titulo : pedido.texto}</p>
        {resumo && (
          <ul className="mt-0.5 space-y-0.5">
            {resumo.linhas.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => pedirFotosDoKit(pedido, rolarAteEnvio)}
        className="tocavel inline-flex h-11 shrink-0 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        Mandar fotos
      </button>
    </div>
  );
}
