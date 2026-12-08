"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * As abas do resultado. A aba fica na URL (`?aba=`): dá para compartilhar e o voltar do navegador funciona.
 * "memoria" (Sobre você) só aparece com a conta ligada e a pessoa dentro dela.
 */
export type Aba = "hoje" | "calendario" | "conversas" | "resultados" | "memoria";

export const ABAS: { id: Aba; nome: string; dica: string }[] = [
  { id: "hoje", nome: "Hoje", dica: "O post do dia" },
  { id: "calendario", nome: "Calendário", dica: "A semana e todos os posts" },
  { id: "resultados", nome: "Resultados", dica: "Seus números e os concorrentes" },
];

export const ABA_MEMORIA: { id: Aba; nome: string; dica: string } = { id: "memoria", nome: "Sobre você", dica: "O que sabemos sobre você" };

export const ABA_CONVERSAS: { id: Aba; nome: string; dica: string } = { id: "conversas", nome: "Conversas", dica: "Comentários e mensagens dos seus posts" };

/** Abas do painel: as três de sempre; com a caixa ligada, "Conversas" depois do Calendário; com a conta, "Sobre você". */
export const abasDoPainel = (comMemoria: boolean, comConversas = false) => [
  ...ABAS.slice(0, 2),
  ...(comConversas ? [ABA_CONVERSAS] : []),
  ...ABAS.slice(2),
  ...(comMemoria ? [ABA_MEMORIA] : []),
];

const EVENTO = "socialai:aba";

/** A âncora pedida na última troca de aba: o Calendário abre o cartão dela ao montar. */
let ancoraPendente: string | null = null;

/** A âncora pedida na troca de aba (uma vez só): "post-<id>" ou "video-<id>". */
export function tomarAncora(): string | null {
  const a = ancoraPendente;
  ancoraPendente = null;
  return a;
}

function lerAba(): Aba {
  const v = new URLSearchParams(window.location.search).get("aba");
  // "caixa": o nome que os e-mails de alerta usaram primeiro; abre a mesma aba.
  if (v === "caixa") return "conversas";
  return v === "calendario" || v === "conversas" || v === "resultados" || v === "memoria" ? v : "hoje";
}

function assinar(avisar: () => void) {
  window.addEventListener("popstate", avisar);
  window.addEventListener(EVENTO, avisar);
  return () => {
    window.removeEventListener("popstate", avisar);
    window.removeEventListener(EVENTO, avisar);
  };
}

/**
 * Aba atual e como trocar. Trocar grava no histórico com `pushState`, que o Next integra ao roteador
 * sem ir ao servidor. No servidor e na primeira pintura a aba é "hoje".
 * `ancora`: id de um elemento para rolar até ele depois da troca (um post no calendário, por exemplo).
 */
export function useAba(): [Aba, (aba: Aba, ancora?: string) => void] {
  const aba = useSyncExternalStore(assinar, lerAba, () => "hoje" as Aba);
  const ir = useCallback((nova: Aba, ancora?: string) => {
    const url = new URL(window.location.href);
    if (nova === "hoje") url.searchParams.delete("aba");
    else url.searchParams.set("aba", nova);
    url.hash = "";
    ancoraPendente = ancora ?? null;
    if (url.href !== window.location.href) window.history.pushState(null, "", url.href);
    window.dispatchEvent(new Event(EVENTO));
    // Espera a aba nova pintar para rolar.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const alvo = ancora ? document.getElementById(ancora) : null;
        const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (alvo) alvo.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" });
        else window.scrollTo({ top: 0 });
      }),
    );
  }, []);
  return [aba, ir];
}

function Icone({ aba }: { aba: Aba }) {
  const comum = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (aba === "hoje")
    return (
      <svg {...comum}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
      </svg>
    );
  if (aba === "calendario")
    return (
      <svg {...comum}>
        <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
        <path d="M3.5 10h17M8 3v4M16 3v4" />
      </svg>
    );
  if (aba === "conversas")
    return (
      <svg {...comum}>
        <path d="M20.5 11.5c0 4.1-3.8 7.5-8.5 7.5-1.2 0-2.3-.2-3.3-.6L4 20l1.3-3.6c-1.1-1.3-1.8-3-1.8-4.9C3.5 7.4 7.3 4 12 4s8.5 3.4 8.5 7.5z" />
        <path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" strokeWidth="2.6" />
      </svg>
    );
  if (aba === "memoria")
    return (
      <svg {...comum}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
      </svg>
    );
  return (
    <svg {...comum}>
      <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
    </svg>
  );
}

/** Bolinha com o número de posts ainda sem decisão, na aba "Hoje". */
function Contador({ n, escuro }: { n: number; escuro?: boolean }) {
  if (n <= 0) return null;
  return (
    <span
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold tabular-nums leading-none ${escuro ? "bg-papel text-tinta" : "bg-pauta-escura text-white"}`}
    >
      {n}
    </span>
  );
}

/** Ponto que pisca na aba cuja parte ainda está chegando, com o texto para leitor de tela. */
function Preparando({ escuro }: { escuro?: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={`h-1.5 w-1.5 animate-pisca rounded-full ${escuro ? "bg-papel" : "bg-pauta"}`} />
      <span className="sr-only">(preparando)</span>
    </>
  );
}

/** Abas no cabeçalho, a partir do tablet. */
export function AbasTopo({
  aba,
  onAba,
  pendentes,
  conversas = 0,
  abas = ABAS,
  preparando = [],
}: {
  aba: Aba;
  onAba: (a: Aba) => void;
  pendentes: number;
  /** Mensagens esperando resposta (aba Conversas). */
  conversas?: number;
  abas?: typeof ABAS;
  /** Abas cuja parte ainda está chegando (o painel abriu antes do fim da geração). */
  preparando?: Aba[];
}) {
  return (
    <nav aria-label="Abas do resultado" className="hidden lg:block">
      <ul className="flex items-center gap-1 rounded-full bg-papel-2 p-1">
        {abas.map((a) => {
          const ativa = a.id === aba;
          return (
            <li key={a.id}>
              <button
                type="button"
                aria-current={ativa ? "page" : undefined}
                onClick={() => onAba(a.id)}
                className={`tocavel inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${ativa ? "bg-tinta text-papel" : "text-tinta-2 hover:text-tinta"}`}
              >
                {a.nome}
                {/* O nome acessível começa pelo que está escrito ("Resultados: seus números…"), para o comando de voz achar a aba. */}
                <span className="sr-only">: {a.dica.charAt(0).toLowerCase() + a.dica.slice(1)}</span>
                {a.id === "hoje" && <Contador n={pendentes} escuro={ativa} />}
                {a.id === "conversas" && <Contador n={conversas} escuro={ativa} />}
                {preparando.includes(a.id) && <Preparando escuro={ativa} />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Barra fixa embaixo no celular, com ícone e nome. Respeita a área segura do iPhone. */
export function AbasBaixo({
  aba,
  onAba,
  pendentes,
  conversas = 0,
  abas = ABAS,
  preparando = [],
}: {
  aba: Aba;
  onAba: (a: Aba) => void;
  pendentes: number;
  conversas?: number;
  abas?: typeof ABAS;
  preparando?: Aba[];
}) {
  return (
    <nav
      aria-label="Abas do resultado"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-tinta/10 bg-papel/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className={`mx-auto grid h-16 max-w-md ${abas.length > 4 ? "grid-cols-5" : abas.length > 3 ? "grid-cols-4" : "grid-cols-3"}`}>
        {abas.map((a) => {
          const ativa = a.id === aba;
          return (
            <li key={a.id}>
              <button
                type="button"
                aria-current={ativa ? "page" : undefined}
                onClick={() => onAba(a.id)}
                className={`relative flex h-full w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-pauta ${ativa ? "text-tinta" : "text-tinta-3"}`}
              >
                <span aria-hidden="true" className={`absolute top-0 h-0.5 w-8 rounded-full transition-colors ${ativa ? "bg-pauta" : "bg-transparent"}`} />
                <span className="relative">
                  <Icone aba={a.id} />
                  {(a.id === "hoje" ? pendentes : a.id === "conversas" ? conversas : 0) > 0 && (
                    <span className="absolute -right-3 -top-1.5">
                      <Contador n={a.id === "hoje" ? pendentes : conversas} />
                    </span>
                  )}
                  {preparando.includes(a.id) && <span aria-hidden="true" className="absolute -right-1.5 -top-0.5 h-1.5 w-1.5 animate-pisca rounded-full bg-pauta" />}
                </span>
                {a.nome}
                {preparando.includes(a.id) && <span className="sr-only"> (preparando)</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
