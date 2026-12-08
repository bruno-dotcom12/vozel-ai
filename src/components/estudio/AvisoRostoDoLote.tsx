"use client";

import { useContext, useEffect, useState } from "react";
import { midiasDoRosto } from "@/lib/client/rosto-no-cartao";
import type { Analise } from "@/lib/types";
import { ANCORA_ENVIO_FOTOS, ANCORA_PERGUNTA_FOTO, pedidoDaSemana, pedidosDaPauta, pedirFotosDoKit, resumoDoKit } from "./kit";
import { OrigensContexto } from "./origens-contexto";

export { ANCORA_PERGUNTA_FOTO };

export const TEXTO_SEM_FOTO = "Para a capa mostrar você, mande uma foto sua de rosto, tirada no celular. Sem ela, a capa sai com uma cena do seu trabalho.";
export const TEXTO_FOTO_PEQUENA = "Essa foto é pequena para a capa. Mande a original do celular, sem captura de tela.";
/** Foto do Instagram que parece ser do founder e espera a resposta "É você?" (a pergunta mora em Suas fotos). */
export const TEXTO_PERGUNTA_FOTO = "Uma foto do seu Instagram parece ser você. Confirme em Suas fotos: só as que você confirmar entram nos posts.";
/** O mesmo recado numa linha, quando a caixa já fala de falta de foto. */
export const TEXTO_PERGUNTA_JUNTO = "Uma foto do seu Instagram parece ser você: confirme em Suas fotos.";
export const TEXTO_OFERTA_FOTO_IA = "Ou crie fotos novas suas com IA: você aprova cada uma antes de usar.";
/** Onde, em Sobre você, ficam as fotos criadas com IA (o título da seção, com o botão de criar). */
export const ANCORA_FOTOS_IA = "titulo-fotos-ia";

type PedidoRosto = "sem_foto" | "foto_pequena";

/** Qual pedido vale para o lote: foto pequena (pede a original) antes de sem foto; nenhum, null. O engine grava em cada post. */
export function pedidoDoRostoNoLote(posts: readonly { pedido_rosto?: string }[]): PedidoRosto | null {
  if (posts.some((p) => p.pedido_rosto === "foto_pequena")) return "foto_pequena";
  if (posts.some((p) => p.pedido_rosto === "sem_foto")) return "sem_foto";
  return null;
}

/** Há foto do Instagram esperando "É você?"? Só pergunta à biblioteca quando existe a aba Sobre você (sem ela o aviso não leva a lugar nenhum). */
function usePerguntaDeFotoPendente(ativo: boolean): boolean {
  const [pendente, setPendente] = useState(false);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    midiasDoRosto().then(
      (l) => vivo && setPendente(l.some((m) => m.pergunta_founder)),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [ativo]);
  return ativo && pendente;
}

/**
 * Rodada 17, Frente C: um aviso por lote, no topo da pauta, quando o motor não pôs o rosto do founder na capa por falta
 * de foto (ou foto pequena demais). Só o founder vê: nada vai para a arte nem para o público. Se a pauta também pede o
 * kit de fotos, os dois são um aviso só, e "Mandar foto" leva o pedido do kit junto até Suas fotos. Foto do Instagram
 * esperando "É você?" entra na mesma caixa (nunca uma segunda), com "Confirmar foto" até a pergunta.
 */
export function AvisoRostoDoLote({ analise }: { analise: Analise }) {
  const { irPara } = useContext(OrigensContexto);
  const pergunta = usePerguntaDeFotoPendente(!!irPara);
  const pedido = pedidoDoRostoNoLote(analise.posts as readonly { pedido_rosto?: string }[]);
  if (!pedido && !pergunta) return null;
  // O motor marca a oferta quando a conta autorizou fotos por IA e não tem foto que sirva. A tela só leva até lá: nada é gerado sozinho.
  const ofereceIA = (analise.posts as readonly { oferecer_foto_ia?: boolean }[]).some((p) => p.oferecer_foto_ia);
  const pedidos = pedidosDaPauta(analise.posts);
  const kit = resumoDoKit(pedidos);
  const doKit = pedidoDaSemana(pedidos);
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5">
      <div role="status" className="flex flex-col items-start gap-3 rounded-3xl border border-pauta/40 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0 text-sm leading-relaxed text-tinta-2">
          <p className="font-medium text-tinta">{!pedido ? TEXTO_PERGUNTA_FOTO : pedido === "sem_foto" ? TEXTO_SEM_FOTO : TEXTO_FOTO_PEQUENA}</p>
          {pedido && pergunta && <p className="mt-1">{TEXTO_PERGUNTA_JUNTO}</p>}
          {kit && <p className="mt-1">{kit.titulo}</p>}
          {ofereceIA && <p className="mt-1">{TEXTO_OFERTA_FOTO_IA}</p>}
        </div>
        {irPara && (
          <div className="flex flex-wrap gap-2">
            {pedido && (
              <button
                type="button"
                onClick={() => (doKit ? pedirFotosDoKit(doKit, irPara) : irPara(ANCORA_ENVIO_FOTOS))}
                className="tocavel inline-flex h-11 shrink-0 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Mandar foto
              </button>
            )}
            {pergunta && (
              <button
                type="button"
                onClick={() => irPara(ANCORA_PERGUNTA_FOTO)}
                className={`tocavel inline-flex h-11 shrink-0 items-center rounded-full px-5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${pedido ? "border border-tinta/20 bg-white text-tinta hover:border-tinta" : "bg-tinta text-papel hover:bg-tinta-2"}`}
              >
                Confirmar foto
              </button>
            )}
            {ofereceIA && (
              <button
                type="button"
                onClick={() => irPara(ANCORA_FOTOS_IA)}
                className="tocavel inline-flex h-11 shrink-0 items-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Criar fotos com IA
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
