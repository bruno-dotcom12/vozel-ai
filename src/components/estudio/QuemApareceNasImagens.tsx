"use client";

import { useEffect, useState } from "react";
import { ErroConta, carregarContextoConta, gravarContextoConta, type ContextoDaConta } from "@/lib/client/conta";
import { QUEM_APARECE, type Preferencias, type QuemAparece } from "@/lib/motor/contrato";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

/** As opções, na ordem da tela. */
export const OPCOES_QUEM_APARECE: { id: QuemAparece; nome: string; explica: string }[] = [
  { id: "automatico", nome: "Automático", explica: "Você aparece na capa dos posts que são seus, com uma foto sua de verdade ou uma criada com IA que você aprovou. Nos posts da empresa, pessoas criadas por IA." },
  { id: "eu", nome: "Eu", explica: "Você aparece nas capas e onde o post pede alguém, com uma foto sua de verdade ou uma criada com IA que você aprovou. Sem foto sua marcada como Sou eu, a imagem sai sem rosto." },
  { id: "pessoas", nome: "Pessoas genéricas", explica: "Pessoas criadas por IA, que não existem. Você não aparece." },
  { id: "objetos", nome: "Só objetos e lugares", explica: "Nenhuma pessoa nas imagens." },
];

const ehQuem = (v: unknown): v is QuemAparece => typeof v === "string" && (QUEM_APARECE as readonly string[]).includes(v);

/**
 * "Quem aparece nas imagens", em Sobre você (Rodada 14): automático (padrão), eu, pessoas genéricas ou só objetos e
 * lugares. Fica no contexto da conta (preferencias.quem_aparece) e vale a partir das próximas imagens. Em qualquer
 * escolha, a IA nunca desenha o rosto de uma pessoa real nem entra como prova.
 */
export function QuemApareceNasImagens() {
  const [ctx, setCtx] = useState<ContextoDaConta | null>(null);
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarContextoConta().then(
      (c) => {
        if (!vivo) return;
        setCtx(c);
        setFase("pronta");
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
  }, []);

  const atual: QuemAparece = ehQuem(ctx?.dados?.quem_aparece) ? ctx!.dados!.quem_aparece! : "automatico";

  async function escolher(q: QuemAparece) {
    if (!ctx || salvando || q === atual) return;
    setSalvando(true);
    setAviso(null);
    const gravar = (c: ContextoDaConta) => gravarContextoConta(c.versao, { ...(c.dados ?? ({} as Preferencias)), quem_aparece: q });
    try {
      let novo: ContextoDaConta;
      try {
        novo = await gravar(ctx);
      } catch (e) {
        // Outra tela gravou o contexto antes (versão mudou): relê e grava por cima só esta escolha.
        if (!(e instanceof ErroConta && e.status === 409)) throw e;
        novo = await gravar(await carregarContextoConta());
      }
      setCtx(novo);
      setAviso({ tipo: "ok", texto: "Pronto. Vale para as próximas imagens." });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;
  const escolhida = OPCOES_QUEM_APARECE.find((o) => o.id === atual)!;

  return (
    <section id="quem-aparece" aria-labelledby="titulo-quem-aparece" className="mt-14 scroll-mt-24">
      <h3 id="titulo-quem-aparece" className={TITULO}>
        Quem aparece nas imagens
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        As imagens seguem o post que serviu de modelo: se ele mostra alguém, a sua também mostra. Escolha quem.
      </p>
      {fase === "carregando" ? (
        <div className="mt-5 h-14 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando quem aparece nas imagens" />
      ) : (
        <>
          <div role="radiogroup" aria-labelledby="titulo-quem-aparece" aria-busy={salvando} className="mt-4 flex flex-wrap gap-2">
            {OPCOES_QUEM_APARECE.map((o) => {
              const ativo = atual === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  disabled={salvando}
                  onClick={() => void escolher(o.id)}
                  className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60 ${
                    ativo ? "border-tinta bg-tinta text-papel" : "border-tinta/20 bg-white text-tinta hover:border-tinta/40"
                  }`}
                >
                  {o.nome}
                </button>
              );
            })}
          </div>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-tinta-2">{escolhida.explica}</p>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-tinta-3">
            A IA não cria o rosto de outra pessoa nem uma foto de cliente ou de resultado. O seu rosto entra pelas fotos que você marcou como Sou eu e pelas criadas com IA que você aprovou.
          </p>
        </>
      )}
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
