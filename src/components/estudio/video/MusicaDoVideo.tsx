"use client";

import { useId, useMemo } from "react";
import { sugerirMusicas, type AppDeMusica, type EntradaMusica, type TipoContaRedes } from "@/lib/video/musicas-apps";

const NOME_DO_APP: Record<AppDeMusica, string> = { instagram: "Instagram", tiktok: "TikTok" };

function diaMes(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

/**
 * "Prefiro pôr a música no Instagram ou no TikTok": o vídeo sai sem a nossa trilha e a tela sugere de 5 a 8 músicas
 * dos apps (título, artista, onde achar), no clima e na energia do vídeo e no que o tipo de conta pode usar. Só texto:
 * sem player, sem link e sem download. Cada música traz o selo "a confirmar", porque a biblioteca de cada conta muda.
 */
export function MusicaDoVideo({
  semTrilha,
  onSemTrilha,
  tipoConta,
  entrada,
  hoje,
}: {
  semTrilha: boolean;
  onSemTrilha: (semTrilha: boolean) => void;
  /** brand.tipo_conta: o que o founder respondeu no onboarding. */
  tipoConta?: TipoContaRedes;
  /** Clima e energia do vídeo; sem eles, a lista parte da energia média. */
  entrada?: EntradaMusica;
  hoje?: Date;
}) {
  const id = useId();
  const resultado = useMemo(() => (semTrilha ? sugerirMusicas({ tipoConta, entrada, hoje }) : null), [semTrilha, tipoConta, entrada, hoje]);
  const semResposta = !tipoConta?.instagram && !tipoConta?.tiktok;

  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta">
        <input
          type="checkbox"
          role="switch"
          checked={semTrilha}
          onChange={(e) => onSemTrilha(e.target.checked)}
          aria-describedby={`${id}-ajuda`}
          className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-tinta,#16130f)]"
        />
        <span>
          <span className="block text-sm font-semibold text-tinta">Prefiro pôr a música no Instagram ou no TikTok</span>
          <span id={`${id}-ajuda`} className="mt-0.5 block text-sm leading-relaxed text-tinta-2">
            O vídeo sai sem a trilha da gente. Você escolhe a música no app, na hora de postar.
          </span>
        </span>
      </label>

      {resultado && (
        <div className="mt-3">
          {resultado.vencida ? (
            <p className="rounded-2xl bg-papel-2/60 px-3 py-2.5 text-sm leading-relaxed text-tinta-2">
              A lista desta semana ficou velha. Procure as músicas em alta direto no app, na hora de postar.
            </p>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-tinta-3">
                Lista de {diaMes(resultado.listaDe)}. A gente só sugere o nome: não toca nem baixa a música.
              </p>
              {resultado.apenasComerciais && (
                <p className="mt-2 rounded-2xl bg-papel-2/60 px-3 py-2.5 text-sm leading-relaxed text-tinta-2">
                  {semResposta
                    ? "Não sabemos o tipo da sua conta, então mostramos só músicas para conta de empresa. Responda o tipo da conta nos ajustes da marca para ver mais."
                    : "Sua conta é de empresa: mostramos só as músicas que a fonte diz serem comerciais. Se uma não aparecer para você, escolha outra."}
                </p>
              )}
              <ul aria-label="Músicas que combinam com o seu vídeo" className="mt-3 divide-y divide-tinta/10">
                {resultado.sugestoes.map((s) => (
                  <li key={s.id} className="py-3 first:pt-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <p className="text-sm font-semibold text-tinta">{s.titulo}</p>
                      <span className="rounded-full border border-tinta/20 px-2 py-0.5 text-[11px] font-medium text-tinta-2">a confirmar</span>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-tinta-2">
                      <span>{s.artista}</span>
                      {s.apps.map((app) => (
                        <span key={app} className="rounded-full bg-papel-2 px-2 py-0.5 text-[11px] font-medium text-tinta-2">
                          {NOME_DO_APP[app]}
                        </span>
                      ))}
                    </p>
                    {s.comoAchar.map((c) => (
                      <div key={c.app}>
                        <p className="mt-1 text-xs leading-relaxed text-tinta-3">{c.texto}</p>
                        {c.url && (
                          <a
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 px-4 text-sm font-semibold text-tinta transition hover:border-tinta/40 hover:bg-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                          >
                            Ouvir no {NOME_DO_APP[c.app]}
                          </a>
                        )}
                      </div>
                    ))}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
