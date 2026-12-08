"use client";

import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { EVENTO_COMECAR } from "@/components/landing/BotaoComecar";
import { useDentro } from "@/components/landing/useDentro";
import { urlDoApp } from "@/lib/client/parametros";
import { Formulario, type DadosFormulario } from "./Formulario";

/** Demo de jurado: a página inicial abre com o site dele preenchido e leva o slug para o /app. */
export interface BancaVitrine {
  slug: string;
  nome: string;
  dominio: string;
  instagram: string;
}

const dominioDaUrl = (url: string) => url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();

/** Hero da landing. O formulário leva para /app, onde as ideias são geradas, para a página inicial não misturar as duas coisas. */
export function Estudio({
  cabecalho,
  vitrine,
  exemplos,
  banca = null,
}: {
  cabecalho: ReactNode;
  vitrine?: ReactNode;
  exemplos: { nome: string; dominio: string }[];
  banca?: BancaVitrine | null;
}) {
  const router = useRouter();
  // O campo de URL só aparece depois do "Começar agora", para o topo ficar limpo. Na demo do jurado, já vem aberto e preenchido.
  const [aberto, setAberto] = useState(!!banca);
  const [indo, setIndo] = useState(false);
  // Com a conta, o topo leva ao painel (última pauta); começar por outro site fica num link abaixo.
  const dentro = useDentro() && !banca;

  useEffect(() => {
    const abrir = () => {
      setAberto(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
      requestAnimationFrame(() => document.getElementById("url")?.focus({ preventScroll: true }));
    };
    window.addEventListener(EVENTO_COMECAR, abrir);
    return () => window.removeEventListener(EVENTO_COMECAR, abrir);
  }, []);

  function ir(d: DadosFormulario) {
    setIndo(true);
    // O modo jurado só segue se o site continuar o dele; outro endereço vira o fluxo normal.
    const doJurado = banca && dominioDaUrl(d.url) === banca.dominio;
    router.push(urlDoApp(doJurado ? { ...d, instagram: d.instagram || banca.instagram, banca: banca.slug } : d));
  }

  function exemplo(dominio: string) {
    router.push(urlDoApp({ url: dominio }, true));
  }

  return (
    <>
      <section id="topo" className="scroll-mt-4">
        <div
          className={`mx-auto grid max-w-6xl gap-8 px-4 sm:gap-10 sm:px-6 ${banca ? "" : "lg:pt-10"} ${
            vitrine ? "pb-12 sm:pb-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:items-center lg:gap-14 lg:pb-28" : "pb-10 sm:pb-14 sm:text-center lg:pb-16"
          }`}
        >
          {/* Sem vitrine, o topo é uma coluna só, centrada a partir do tablet (no celular fica alinhado à esquerda).
              O respiro de baixo é curto de propósito: o título da seção seguinte aparece no fim da primeira tela do computador. */}
          {/* Na demo do jurado, o topo sobe: título, campo e botão cabem na primeira tela do celular e do notebook. */}
          <div className={`flex flex-col justify-center pb-2 sm:pb-4 ${banca ? "pt-4 sm:pt-8 lg:pt-10" : `pt-6 sm:pt-16 ${vitrine ? "lg:py-0" : "lg:pt-20"}`}`}>
          {cabecalho}
          <div style={{ "--atraso": "340ms" } as CSSProperties} className={`entrada w-full ${banca ? "mt-6 sm:mt-8" : "mt-8 sm:mt-10"} ${vitrine ? "max-w-2xl" : `sm:mx-auto ${aberto ? "max-w-xl" : "max-w-2xl"}`}`}>
            {aberto ? (
              <Formulario onEnviar={ir} ocupado={indo} centrado={!vitrine} urlInicial={banca?.dominio} chamativo={!!banca} soSite={!!banca} />
            ) : dentro ? (
              <div className={`flex flex-wrap items-center gap-x-5 gap-y-2 ${vitrine ? "" : "sm:justify-center"}`}>
                <Link
                  href="/app"
                  className="tocavel inline-flex h-14 items-center rounded-full bg-pauta-escura px-8 text-lg font-semibold text-white transition-colors hover:bg-pauta-funda"
                >
                  Abrir meu painel
                </Link>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(EVENTO_COMECAR))}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta"
                >
                  Começar por outro site
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event(EVENTO_COMECAR))}
                className="tocavel h-14 rounded-full bg-pauta-escura px-8 text-lg font-semibold text-white transition-colors hover:bg-pauta-funda"
              >
                Começar agora
              </button>
            )}
            {exemplos.length > 0 && !banca && (
              <p className={`mt-4 text-sm text-tinta-3 ${aberto ? "" : "hidden sm:block"}`}>
                ver exemplo:{" "}
                {exemplos.map((ex, i) => (
                  <Fragment key={ex.dominio}>
                    <button
                      type="button"
                      onClick={() => exemplo(ex.dominio)}
                      className="inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-4 transition-colors hover:text-tinta hover:decoration-tinta"
                    >
                      {ex.nome}
                    </button>
                    {i < exemplos.length - 1 ? ", " : ""}
                  </Fragment>
                ))}
              </p>
            )}
          </div>
          </div>
          {vitrine && (
            <div style={{ "--atraso": "260ms" } as CSSProperties} className="entrada min-w-0">
              {vitrine}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
