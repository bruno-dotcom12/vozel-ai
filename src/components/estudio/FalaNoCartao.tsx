"use client";

import { useState } from "react";
import { casoDoTrecho, CAMPOS_VAZIOS, falaDosCampos, idDaFala, mensagemDeFalas, mudarFalas, type CamposFala } from "@/lib/client/falas";
import { contaNaTela } from "@/lib/client/conta";
import type { PostGerado } from "@/lib/types";
import { FormularioFala, PORQUE_DAS_FALAS } from "./FalasReais";
import { useHistoriasLigaveis } from "./historias-ligaveis";
import { definirFalasReais, useFalasReais } from "./useFalasReais";

/** O post conta um caso? Tem história da memória ou veio do que o founder contou: é onde uma fala de verdade cabe. */
const contaUmCaso = (p: PostGerado) => !!p.origem_caso || !!p.memoria_usada?.length || p.origem_tema === "founder";

/** O que a tela já sabe do caso do post: a história da memória de onde ele veio e, dela, a frase que sugere para o campo do caso. */
function inicialDoPost(p: PostGerado): CamposFala {
  const memoria_id = p.origem_caso?.memoria_id ?? (p.memoria_usada?.length === 1 ? p.memoria_usada[0] : "");
  return { ...CAMPOS_VAZIOS, memoria_id, caso: p.origem_caso?.trecho ? casoDoTrecho(p.origem_caso.trecho) : "" };
}

/**
 * Na aprovação do post (Rodada 19): "Tem uma fala de verdade neste caso?". O founder dá a frase que o cliente disse e ela fica ligada ao
 * caso do post (`origem: "aprovacao"` e a história da memória de onde o post veio). A frase só volta em posts que contam essa mesma
 * história. Só com a conta ligada e em post que conta um caso; sem isso, o cartão fica como era.
 */
export function PerguntaDaFala({ post }: { post: PostGerado }) {
  const [aberta, setAberta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [guardadas, setGuardadas] = useState(0);
  const ligada = contaNaTela() && contaUmCaso(post);
  const historias = useHistoriasLigaveis(ligada && aberta);
  if (!ligada) return null;

  async function guardar(c: CamposFala) {
    setOcupado(true);
    setErro("");
    try {
      const nova = falaDosCampos(c, { origem: "aprovacao" });
      definirFalasReais(await mudarFalas((atuais) => [...atuais, nova]));
      setGuardadas((n) => n + 1);
      setAberta(false);
    } catch (e) {
      setErro(mensagemDeFalas(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div role="group" aria-label="Fala de verdade neste caso" className="mt-3 rounded-2xl bg-papel px-3 py-2.5">
      {aberta ? (
        <>
          <p className="text-sm font-semibold text-tinta">Tem uma fala de verdade neste caso?</p>
          <p className="mt-0.5 text-[0.8125rem] leading-snug text-tinta-2">{PORQUE_DAS_FALAS}</p>
          <div className="mt-3">
            <FormularioFala
              semTitulo
              inicial={inicialDoPost(post)}
              historias={historias}
              ocupado={ocupado}
              erro={erro}
              onCancelar={() => {
                setErro("");
                setAberta(false);
              }}
              onSalvar={(c) => void guardar(c)}
            />
          </div>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-tinta">Tem uma fala de verdade neste caso?</p>
          <button
            type="button"
            onClick={() => setAberta(true)}
            className="-ml-2 inline-flex min-h-11 items-center px-2 text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            {guardadas ? "Acrescentar outra" : "Acrescentar a fala"}
          </button>
          {guardadas > 0 && (
            <p role="status" className="text-[0.8125rem] leading-snug text-tinta-2">
              Pronto, a fala está guardada. A frase só volta em posts que contam essa mesma história.
            </p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Discreto, abaixo do porquê do post: as falas reais do founder que este post podia citar (`falas_usadas`). Só com a conta ligada e
 * quando o motor ligou alguma; sem isso, não aparece e nada é pedido.
 */
export function FalasUsadasNoPost({ post }: { post: PostGerado }) {
  const ids = post.falas_usadas ?? [];
  const { falas } = useFalasReais(contaNaTela() && ids.length > 0);
  const usadas = ids.flatMap((id) => {
    const i = falas.findIndex((f, k) => idDaFala(f, k) === id);
    return i >= 0 ? [falas[i]] : [];
  });
  if (!contaNaTela() || !usadas.length) return null;
  return (
    <p className="mt-3 text-xs leading-snug text-tinta-3">
      {usadas.length === 1 ? "Fala real que este post podia citar: " : "Falas reais que este post podia citar: "}
      {usadas.map((f) => `“${f.fala}” (${f.quem})`).join(" · ")}
    </p>
  );
}
