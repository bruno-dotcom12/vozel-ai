"use client";

import { ehItemDeRegistro } from "@/lib/conhecimento/registro";
import { ITEM_FICHA } from "@/lib/memoria/ficha";
import type { PedidoKit } from "@/lib/motor/contrato";
import type { ItemRevisao } from "@/lib/motor/revisao";
import { ehItemDeKit, pedidoDoItem } from "./kit";

const BOTAO_ITEM =
  "ml-1 inline-flex min-h-11 items-center px-1 font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** O que a IA já ajustou sozinha ("Tirei…", "Troquei…"): não pede nada, então não aparece como sugestão. */
const FEITO_PELA_IA = /^(tirei|troquei|ajustei|removi|cortei|mudei|reescrevi|suavizei|deixei|substituí)\b/i;

/** Os itens de revisão separados: o que bloqueia e o que é sugestão (sem o que a IA já fez). */
export function separarRevisao(itens: ItemRevisao[]): { bloqueia: string[]; sugestoes: string[] } {
  const limpos = itens.map((i) => ({ ...i, texto: i.texto.trim() })).filter((i) => i.texto);
  return {
    bloqueia: [...new Set(limpos.filter((i) => i.nivel === "bloqueia").map((i) => i.texto))],
    sugestoes: [...new Set(limpos.filter((i) => i.nivel === "sugestao" && !FEITO_PELA_IA.test(i.texto)).map((i) => i.texto))],
  };
}

/**
 * A revisão do post em dois níveis (Rodada 8.1): "Falta antes de postar" (o que bloqueia: dado faltando, trecho que a
 * guarda tirou, número sem fonte), com "Completar agora" quando há um [PREENCHER], e "Dá para melhorar", opcional.
 */
export function RevisaoNiveis({
  itens,
  onCompletar,
  rotuloCompletar = "Completar agora",
  onPreencherRegistro,
  pedidoKit,
  onMandarFotos,
  onPreencherFicha,
}: {
  itens: ItemRevisao[];
  onCompletar?: () => void;
  rotuloCompletar?: string;
  /** Rodada 9: o item que pede o registro profissional ganha "Preencher agora", que leva a Sobre você (#registro). */
  onPreencherRegistro?: () => void;
  /** Rodada 10: o pedido do kit de prova deste post (pedido_kit), para reconhecer o item. */
  pedidoKit?: PedidoKit | null;
  /** Rodada 10: o item do kit ganha "Mandar fotos", que leva a Suas fotos já com o pedido. Sem conta, sem botão. */
  onMandarFotos?: (pedido: PedidoKit) => void;
  /** Rodada 10: o item que pede a história ("Em que ano você começou e como foi?") leva a Sua história (#ficha). */
  onPreencherFicha?: () => void;
}) {
  const { bloqueia, sugestoes } = separarRevisao(itens);
  if (!bloqueia.length && !sugestoes.length) return null;
  const mandarFotos = (r: string) =>
    onMandarFotos && ehItemDeKit(r, pedidoKit) ? (
      <button type="button" onClick={() => onMandarFotos(pedidoDoItem(r, pedidoKit))} className={BOTAO_ITEM}>
        Mandar fotos
      </button>
    ) : null;
  const preencherFicha = (r: string) =>
    onPreencherFicha && r.trim() === ITEM_FICHA ? (
      <button type="button" onClick={onPreencherFicha} className={BOTAO_ITEM}>
        Preencher agora
      </button>
    ) : null;
  return (
    <div className="mt-3 space-y-2">
      {bloqueia.length > 0 && (
        <div className="rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2 text-xs leading-relaxed text-tinta-2">
          <p className="font-semibold text-pauta-escura">Falta antes de postar</p>
          <ul className="mt-1 space-y-0.5">
            {bloqueia.map((r) => (
              <li key={r}>
                {r}
                {onPreencherRegistro && ehItemDeRegistro(r) && (
                  <button type="button" onClick={onPreencherRegistro} className={BOTAO_ITEM}>
                    Preencher agora
                  </button>
                )}
                {mandarFotos(r)}
                {preencherFicha(r)}
              </li>
            ))}
          </ul>
          {onCompletar && (
            <button
              type="button"
              onClick={onCompletar}
              className="mt-1.5 inline-flex min-h-11 items-center rounded-full bg-tinta px-4 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              {rotuloCompletar}
            </button>
          )}
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="rounded-2xl bg-papel px-3 py-2 text-xs leading-relaxed text-tinta-2">
          <p className="font-semibold text-tinta">
            Dá para melhorar <span className="font-normal text-tinta-3">(opcional)</span>
          </p>
          <ul className="mt-1 space-y-0.5">
            {sugestoes.map((r) => (
              <li key={r}>
                {r}
                {mandarFotos(r)}
                {preencherFicha(r)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
