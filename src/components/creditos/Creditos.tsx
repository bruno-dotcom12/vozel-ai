"use client";

// Créditos do piloto na tela do founder (Rodada 11): saldo discreto no menu, custo antes de ação cara e o aviso de
// sem crédito com o contato. Sem conta ou com os créditos fora do ar (saldo null), nada aparece e os botões seguem
// como sempre. Depois de uma ação cobrada, a tela chama avisarCreditosMudaram() e tudo aqui busca de novo.
import { useEffect, useRef, useState } from "react";
import { creditosDaConta, detalheDaRenovacao, OUVIR_CREDITOS, OUVIR_SEM_CREDITOS, textoDoCusto, textoDoSaldo, textoDoSaldoCurto } from "@/lib/client/creditos";
import { CONTATO_CREDITOS, MSG_SEM_CREDITOS, type AcaoCreditada, type RespostaCreditos } from "@/lib/creditos/contrato";

/**
 * Os créditos da conta (uma busca dividida pela tela toda), buscados ao montar e de novo a cada aviso de mudança.
 * null: não mostrar nada.
 */
function useRespostaCreditos(): RespostaCreditos | null {
  const [r, setR] = useState<RespostaCreditos | null>(null);
  useEffect(() => {
    let vivo = true;
    const buscar = () => void creditosDaConta().then((x) => vivo && setR(x));
    buscar();
    window.addEventListener(OUVIR_CREDITOS, buscar);
    return () => {
      vivo = false;
      window.removeEventListener(OUVIR_CREDITOS, buscar);
    };
  }, []);
  return r;
}

/**
 * Custo da ação (pela tabela de preços), se o saldo cobre uma vez e o saldo (para várias de uma vez, como as fotos).
 * null enquanto carrega ou com os créditos fora do ar (aí o botão segue normal).
 */
export function useCustoDaAcao(acao: AcaoCreditada): { creditos: number; cabe: boolean; saldo: number } | null {
  const r = useRespostaCreditos();
  const creditos = r?.precos?.[acao]?.creditos;
  if (!r?.saldo || typeof creditos !== "number") return null;
  return { creditos, cabe: r.saldo.saldo >= creditos, saldo: r.saldo.saldo };
}

/** A renovação, o uso do mês e o contato (o que o saldo mostra ao abrir). */
function DetalheDoSaldo({ renova_em, consumo }: { renova_em: string; consumo: number }) {
  return (
    <>
      <p>{detalheDaRenovacao(renova_em)}</p>
      <p className="mt-1">Neste mês você usou {consumo} {consumo === 1 ? "crédito" : "créditos"}.</p>
      <p className="mt-2 text-tinta-3">
        Precisa de mais? Escreva para{" "}
        <a className="underline underline-offset-2 hover:text-pauta" href={`mailto:${CONTATO_CREDITOS}`}>
          {CONTATO_CREDITOS}
        </a>
        .
      </p>
    </>
  );
}

/**
 * Saldo discreto para o menu: "38 créditos este mês"; abrindo, a renovação e o uso do mês. `emLinha` (o menu do celular):
 * o saldo e o detalhe abertos, sem painel solto (auditoria da noite, A2: o painel abria cortado à esquerda).
 */
export function SaldoCreditos({ className = "", emLinha = false }: { className?: string; emLinha?: boolean }) {
  const r = useRespostaCreditos();
  const ref = useRef<HTMLDetailsElement>(null);
  // O detalhe fecha com Esc e com um toque fora, como um menu.
  useEffect(() => {
    const fechar = (e: Event) => {
      const d = ref.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node)) d.open = false;
    };
    document.addEventListener("keydown", fechar);
    document.addEventListener("mousedown", fechar);
    return () => {
      document.removeEventListener("keydown", fechar);
      document.removeEventListener("mousedown", fechar);
    };
  }, []);
  if (!r?.saldo) return null;
  const s = r.saldo;
  if (emLinha)
    return (
      <div className={`text-sm text-tinta-2 ${className}`}>
        <p className="font-semibold text-tinta">{textoDoSaldo(s.saldo)}</p>
        <div className="mt-1">
          <DetalheDoSaldo renova_em={s.renova_em} consumo={s.consumo} />
        </div>
      </div>
    );
  return (
    <details ref={ref} className={`relative text-sm ${className}`}>
      <summary className="tocavel inline-flex min-h-11 cursor-pointer list-none items-center rounded-full px-2 text-tinta-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta [&::-webkit-details-marker]:hidden">
        {/* No celular o cabeçalho é curto: só o número; o "este mês" aparece de sm para cima. */}
        <span className="sm:hidden" aria-hidden>
          {s.saldo} {s.saldo === 1 ? "crédito" : "créditos"}
        </span>
        <span className="sr-only sm:not-sr-only">{textoDoSaldo(s.saldo)}</span>
      </summary>
      {/* No celular, preso às bordas da tela; do sm para cima, ancorado no botão. */}
      <div className="fixed inset-x-4 top-16 z-40 mt-2 rounded-2xl border border-tinta/15 bg-white p-4 text-sm text-tinta-2 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:w-64">
        <DetalheDoSaldo renova_em={s.renova_em} consumo={s.consumo} />
      </div>
    </details>
  );
}

/** O aviso de sem crédito, com o contato. `texto`: o motivo, quando o saldo não acabou mas não cobre a ação. */
export function AvisoSemCreditos({ className = "", texto }: { className?: string; texto?: string }) {
  return (
    <p role="status" className={`rounded-2xl border border-pauta/30 bg-pauta/5 px-4 py-3 text-sm text-tinta ${className}`}>
      {texto ? `${texto} Para liberar mais, escreva para` : MSG_SEM_CREDITOS}{" "}
      <a className="font-semibold underline underline-offset-2" href={`mailto:${CONTATO_CREDITOS}`}>
        {CONTATO_CREDITOS}
      </a>
    </p>
  );
}

/**
 * Antes de começar (auditoria da noite, A5): com o saldo abaixo do custo, "A primeira pauta usa 15 créditos e você tem
 * 12." com o contato. Nada com saldo ou com os créditos fora do ar.
 */
export function AvisoSaldoCurto({ acao, oQue, className = "" }: { acao: AcaoCreditada; oQue: string; className?: string }) {
  const custo = useCustoDaAcao(acao);
  if (!custo || custo.cabe) return null;
  return <AvisoSemCreditos className={className} texto={textoDoSaldoCurto(oQue, custo.creditos, custo.saldo)} />;
}

/** "usa 10 créditos" logo abaixo do botão; sem crédito, o aviso. Nada com os créditos fora do ar. */
export function CustoDaAcao({ acao, className = "" }: { acao: AcaoCreditada; className?: string }) {
  const custo = useCustoDaAcao(acao);
  if (!custo) return null;
  if (!custo.cabe) return <AvisoSemCreditos className={className} />;
  return <p className={`text-xs text-tinta-3 ${className}`}>{textoDoCusto(custo.creditos)}</p>;
}

/**
 * O aviso de sem crédito para a tela toda: aparece quando alguma ação cobrada voltou sem crédito (inclusive as que
 * rodam sozinhas, como a capa automática), e some no fechar.
 */
export function AvisoSemCreditosDaTela({ className = "" }: { className?: string }) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const abrir = () => setAberto(true);
    window.addEventListener(OUVIR_SEM_CREDITOS, abrir);
    return () => window.removeEventListener(OUVIR_SEM_CREDITOS, abrir);
  }, []);
  if (!aberto) return null;
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <AvisoSemCreditos className="flex-1" />
      <button
        type="button"
        onClick={() => setAberto(false)}
        className="tocavel min-h-11 rounded-full px-3 text-sm font-semibold text-tinta-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        Fechar
      </button>
    </div>
  );
}
