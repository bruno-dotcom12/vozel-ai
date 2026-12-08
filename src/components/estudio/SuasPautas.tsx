"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { listarPautas } from "@/lib/client/pautas-conta";
import { pautasLocais, quandoDaPauta, urlDaPauta, type ResumoPauta } from "@/lib/client/pautas";

/** Pautas da conta (com `conta`) ou deste aparelho. Falhou ou não há rota: as do aparelho. */
function usePautas(conta: boolean, aberto = true): ResumoPauta[] | null {
  const [pautas, setPautas] = useState<ResumoPauta[] | null>(null);
  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    const locais = () => pautasLocais();
    if (!conta) queueMicrotask(() => vivo && setPautas(locais()));
    else
      listarPautas({ limite: 20 }).then(
        (l) => vivo && setPautas(l.map((p) => ({ id: p.id, site: p.site, nome: p.nome, criado_em: p.criado_em, posts: p.posts, capa: p.capa, aprovados: p.aprovados }))),
        () => vivo && setPautas(locais()),
      );
    return () => {
      vivo = false;
    };
  }, [conta, aberto]);
  return pautas;
}

function Item({ p, atual }: { p: ResumoPauta; atual?: string | null }) {
  const eh = p.id === atual;
  return (
    <li>
      <Link
        href={urlDaPauta(p)}
        aria-current={eh ? "page" : undefined}
        className={`block rounded-2xl px-3 py-2.5 transition-colors hover:bg-tinta/[0.05] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${eh ? "bg-tinta/[0.06]" : ""}`}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-sm font-semibold text-tinta">{p.nome || p.site}</span>
          <span className="shrink-0 text-xs tabular-nums text-tinta-3">{quandoDaPauta(p.criado_em)}</span>
        </span>
        {p.capa && <span className="mt-0.5 line-clamp-1 block text-sm text-tinta-2">{p.capa}</span>}
        <span className="mt-0.5 block text-xs text-tinta-3">
          {p.posts === 1 ? "1 post" : `${p.posts} posts`}
          {p.aprovados ? ` · ${p.aprovados === 1 ? "1 aprovado" : `${p.aprovados} aprovados`}` : ""}
          {eh ? " · aberta agora" : ""}
        </span>
      </Link>
    </li>
  );
}

/** "Suas pautas" na página inicial do app: voltar a uma pauta feita antes. Sem nenhuma, não aparece. */
export function SuasPautas({ conta }: { conta: boolean }) {
  const pautas = usePautas(conta);
  if (!pautas?.length) return null;
  return (
    <section aria-labelledby="titulo-pautas" className="mt-12 border-t border-tinta/10 pt-8">
      <h2 id="titulo-pautas" className="font-display text-xl font-semibold tracking-[-0.015em]">
        Suas pautas
      </h2>
      <p className="mt-1 text-sm text-tinta-3">Volte a uma pauta que você já fez, com o que já aprovou e editou.</p>
      <ul className="-mx-3 mt-3 space-y-1">
        {pautas.map((p) => (
          <Item key={p.id} p={p} />
        ))}
      </ul>
    </section>
  );
}

/** Botão "Suas pautas" do cabeçalho, com a lista num menu. */
export function MenuPautas({ conta, atual }: { conta: boolean; atual?: string | null }) {
  const [aberto, setAberto] = useState(false);
  const [topo, setTopo] = useState(68);
  const pautas = usePautas(conta, aberto);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !raiz.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);
  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        aria-haspopup="dialog"
        onClick={(e) => {
          setTopo(Math.round(e.currentTarget.getBoundingClientRect().bottom + 6));
          setAberto((a) => !a);
        }}
        className="inline-flex min-h-10 items-center text-sm text-tinta-2 underline decoration-tinta/20 underline-offset-4 transition-colors hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        Suas pautas
      </button>
      {aberto && (
        <div
          role="dialog"
          aria-label="Suas pautas"
          style={{ position: "fixed", top: topo, right: 12, width: "min(22rem, calc(100vw - 24px))", maxHeight: "70vh", overflowY: "auto", zIndex: 55 }}
          className="rounded-3xl border border-tinta/10 bg-white p-2 shadow-[0_24px_60px_-24px_rgba(22,19,15,.4)]"
        >
          {pautas === null && <p className="px-3 py-3 text-sm text-tinta-3">Buscando suas pautas…</p>}
          {pautas?.length === 0 && <p className="px-3 py-3 text-sm text-tinta-2">Nenhuma pauta guardada ainda.</p>}
          {!!pautas?.length && (
            <ul className="space-y-1">
              {pautas.map((p) => (
                <Item key={p.id} p={p} atual={atual} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
