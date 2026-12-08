"use client";

import { useState } from "react";
import { AvisoSemCreditos } from "@/components/creditos/Creditos";
import type { Personalizacao } from "@/lib/client/artes";
import { textoDoCustoDasImagens } from "@/lib/client/creditos";
import { consentimentoDeIA, midiasDoRosto, quemApareceDaConta } from "@/lib/client/rosto-no-cartao";
import { trocarRosto, type MidiaParaRosto } from "@/lib/rosto/no-post";
import type { Analise, PostGerado } from "@/lib/types";
import type { RostoNoCartao } from "./useRostoNoCartao";

const BOTAO =
  "tocavel inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_CHEIO =
  "tocavel inline-flex min-h-11 items-center justify-center rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";

/** O que o aviso diz, conforme onde a foto de IA entrou. */
export function textoDoAvisoDeIA(capaIA: boolean, fechoIA: boolean): string | null {
  if (capaIA && fechoIA) return "A capa e a última lâmina usam fotos suas criadas com IA que você aprovou.";
  if (capaIA) return "A capa usa uma foto sua criada com IA que você aprovou.";
  if (fechoIA) return "A última lâmina usa uma foto sua criada com IA que você aprovou.";
  return null;
}

/**
 * Rodada 17, Frente C: no cartão, o aviso só para o founder de que a capa (ou a chamada final) leva uma foto dele criada
 * com IA que ele aprovou, com "Trocar foto" (a próxima foto dele que nenhum outro post do lote mostra; custa zero) e
 * "Sem rosto neste post" (uma capa nova com a cena do trabalho; custa uma capa por IA, então pergunta antes). Sem selo
 * na arte e nada para o público (decisão do Bruno).
 */
export function AvisoRostoNoCartao({
  analise,
  post,
  indice,
  pers,
  rosto,
  ocupado,
  custoCapa,
  onMudar,
  onSemRosto,
}: {
  analise: Analise;
  /** O post como o motor gravou (sem a edição de texto). */
  post: PostGerado;
  indice: number;
  pers: Personalizacao;
  rosto: RostoNoCartao;
  /** A capa está sendo criada: os botões esperam. */
  ocupado?: boolean;
  custoCapa?: { creditos: number; cabe: boolean } | null;
  /** Grava a personalização nova (Trocar foto). */
  onMudar: (p: Personalizacao) => void;
  /** Pede a capa nova sem rosto, já com a personalização (rosto_midia_id nulo e sem foto). */
  onSemRosto: (p: Personalizacao) => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState("");
  const texto = textoDoAvisoDeIA(rosto.capaIA, rosto.fechoIA);
  if (!texto) return null;
  const semSaldo = !!custoCapa && !custoCapa.cabe;

  async function trocar() {
    setErro("");
    setTrocando(true);
    try {
      const [pref, consentimentoIA, midias] = await Promise.all([quemApareceDaConta(), consentimentoDeIA(), midiasDoRosto()]);
      const usadosNoLote = analise.posts.flatMap((p, i) => (i === indice ? [] : [p.rosto_midia_id, p.rosto_fecho_midia_id])).filter((id): id is string => !!id);
      const nova = trocarRosto({
        post: { ...post, template: pers.template ?? post.template, template_salvo: post.template },
        posicao: indice,
        pref,
        midias: midias as unknown as readonly MidiaParaRosto[],
        consentimentoIA,
        usadosNoLote,
        atual: rosto.capa ?? undefined,
      });
      if (!nova) setErro("Não há outra foto sua que sirva para esta capa.");
      else onMudar({ ...pers, foto: `midia:${nova.id}` });
    } catch {
      setErro("Não deu para trocar a foto agora. Tente de novo.");
    } finally {
      setTrocando(false);
    }
  }

  return (
    <div role="status" className="mt-3 rounded-xl bg-papel px-3 py-2.5 text-xs leading-snug text-tinta-2">
      <p>{texto}</p>
      {confirmando ? (
        <div className="mt-2">
          <p className="text-tinta">
            Criar uma capa nova com uma cena do seu trabalho, sem o seu rosto?{custoCapa ? ` A imagem ${textoDoCustoDasImagens(custoCapa.creditos)}.` : ""}
          </p>
          {semSaldo && <AvisoSemCreditos className="mt-2" />}
          <div className="mt-2 flex flex-wrap gap-2">
            {!semSaldo && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  setConfirmando(false);
                  onSemRosto({ ...pers, rosto_midia_id: null, foto: null });
                }}
                className={BOTAO_CHEIO}
              >
                Criar capa sem rosto
              </button>
            )}
            <button type="button" onClick={() => setConfirmando(false)} className={BOTAO}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          {rosto.capaIA && (
            <button type="button" disabled={ocupado || trocando} onClick={() => void trocar()} className={BOTAO}>
              Trocar foto
            </button>
          )}
          <button type="button" disabled={ocupado || trocando} onClick={() => setConfirmando(true)} className={BOTAO}>
            Sem rosto neste post
          </button>
        </div>
      )}
      {erro && (
        <p role="alert" className="mt-2 text-pauta-escura">
          {erro}
        </p>
      )}
    </div>
  );
}
