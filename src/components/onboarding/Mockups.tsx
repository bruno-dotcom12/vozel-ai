"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { carregarFontes, familiasDaCena } from "@/components/editor/fontes";
import { nomeDoPadrao } from "@/components/estudio/rotulos";
import { haQuanto, linkSeguro, rotuloDoLink, textoDoNumero } from "@/lib/client/virais";
import { perfilCurto } from "@/components/estudio/ViralMini";
import { alturaDaLamina, LaminaCena, type MarcaCena } from "@/lib/editor/LaminaCena";
import { escolhaDoMockup, type EscolhasMockups, type MoldeMockup, type Mockup, type OpiniaoMockup } from "@/lib/mockups/contrato";
import type { ViralParecido } from "@/lib/radar/contrato";
import type { Preferencias } from "@/lib/motor/contrato";
import type { BrandProfile } from "@/lib/types";

/** Opinião por mockup (id). Sem entrada: sem opinião. */
export type OpinioesMockups = Record<string, OpiniaoMockup>;

/** As opiniões dadas, no formato de preferencias.mockups. Nenhuma opinião: undefined (o motor segue como se pulasse). */
export function escolhasDasOpinioes(mockups: Mockup[], opinioes: OpinioesMockups): EscolhasMockups | undefined {
  const gostei = mockups.filter((m) => opinioes[m.id] === "gostei").map(escolhaDoMockup);
  const nao_quero = mockups.filter((m) => opinioes[m.id] === "nao_quero").map(escolhaDoMockup);
  return gostei.length || nao_quero.length ? { gostei, nao_quero } : undefined;
}

/** Opiniões guardadas da última vez, de volta para os mockups de agora (pelo padrão). */
export function opinioesGuardadas(mockups: Mockup[], guardadas: EscolhasMockups | undefined): OpinioesMockups {
  if (!guardadas) return {};
  const out: OpinioesMockups = {};
  for (const m of mockups) {
    if (guardadas.gostei.some((e) => e.padrao_id === m.padrao_id)) out[m.id] = "gostei";
    else if (guardadas.nao_quero.some((e) => e.padrao_id === m.padrao_id)) out[m.id] = "nao_quero";
  }
  return out;
}

/** Nome do tipo de post para a tela (e para o rótulo dos botões). */
export function nomeDoMockup(m: Mockup): string {
  return m.nome_simples?.trim() || nomeDoPadrao(m.padrao_id) || `${m.formato_nome} · ${m.abertura_nome}`;
}

/** O que a lâmina de destaque mostra, para o botão que troca da capa para ela. */
const DENTRO_DO_MOLDE: Partial<Record<MoldeMockup, { rotulo: string; acao: string }>> = {
  passo: { rotulo: "Passo a passo", acao: "Ver o passo a passo" },
  checklist: { rotulo: "Checklist", acao: "Ver o checklist" },
  comparacao: { rotulo: "Comparação", acao: "Ver a comparação" },
};

export type EstadoMockups = { fase: "carregando" } | { fase: "pronto"; mockups: Mockup[] } | { fase: "erro"; mensagem: string };

/** Pede os mockups ao servidor (sem IA, sem custo). Muda a chave, pede de novo; a resposta atrasada não vale. */
export function useMockups(pedido: { brand: BrandProfile; preferencias: Preferencias } | null, chave: string): EstadoMockups {
  const [estado, setEstado] = useState<EstadoMockups>({ fase: "carregando" });
  // O pedido muda a cada render (objeto novo); quem decide pedir de novo é a chave. Este efeito roda antes do de baixo.
  const pedidoRef = useRef(pedido);
  useEffect(() => {
    pedidoRef.current = pedido;
  });
  useEffect(() => {
    const p = pedidoRef.current;
    if (!p) return;
    const ctl = new AbortController();
    // Volta ao "carregando" quando o pedido muda.
    setEstado({ fase: "carregando" });
    fetch("/api/mockups", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(p), signal: ctl.signal })
      .then(async (r) => {
        const corpo = (await r.json().catch(() => ({}))) as { mockups?: Mockup[]; erro?: string };
        if (ctl.signal.aborted) return;
        if (r.ok && Array.isArray(corpo.mockups) && corpo.mockups.length) setEstado({ fase: "pronto", mockups: corpo.mockups });
        else setEstado({ fase: "erro", mensagem: corpo.erro || "Não deu para montar os exemplos agora. Você pode pular esta etapa." });
      })
      .catch(() => {
        if (!ctl.signal.aborted) setEstado({ fase: "erro", mensagem: "Sem conexão agora. Você pode pular esta etapa e gerar assim mesmo." });
      });
    return () => ctl.abort();
  }, [chave]);
  return estado;
}

/**
 * Os exemplos do fim do onboarding: tipos de post já desenhados com a marca da pessoa, para ela marcar
 * "Gostei" ou "Não quero". Marcar é opcional; a primeira pauta segue o que for marcado.
 */
export function EscolherMockups({
  estado,
  marca,
  opinioes,
  onOpinar,
}: {
  estado: EstadoMockups;
  marca: MarcaCena;
  opinioes: OpinioesMockups;
  onOpinar: (id: string, opiniao: OpiniaoMockup | null) => void;
}) {
  // As fontes da marca carregam antes de desenhar, para o texto não pular de lugar.
  const familias = estado.fase === "pronto" ? [...new Set(estado.mockups.flatMap((m) => familiasDaCena(m.cena)))].join("|") : "";
  const [fontesProntas, setFontesProntas] = useState(false);
  useEffect(() => {
    if (!familias) return;
    let vivo = true;
    void carregarFontes(familias.split("|")).then(() => vivo && setFontesProntas(true));
    return () => {
      vivo = false;
    };
  }, [familias]);

  if (estado.fase === "carregando") {
    return (
      <div role="status" aria-live="polite" className="mt-6">
        <p className="text-sm text-tinta-2">Montando os exemplos com a sua marca…</p>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-hidden>
          {Array.from({ length: 6 }).map((_, i) => (
            <li key={i} className="aspect-[4/5] animate-pulse rounded-2xl bg-white" />
          ))}
        </ul>
      </div>
    );
  }

  if (estado.fase === "erro") {
    return (
      <p role="alert" className="mt-6 rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-base text-tinta-2">
        {estado.mensagem}
      </p>
    );
  }

  const gostei = estado.mockups.filter((m) => opinioes[m.id] === "gostei").length;
  const naoQuero = estado.mockups.filter((m) => opinioes[m.id] === "nao_quero").length;

  return (
    <div className="mt-6">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Exemplos de post com a sua marca">
        {estado.mockups.map((m) => (
          <CartaoMockup key={m.id} m={m} marca={marca} opiniao={opinioes[m.id] ?? null} onOpinar={(o) => onOpinar(m.id, o)} fontesProntas={fontesProntas} />
        ))}
      </ul>
      <p className="mt-4 text-sm tabular-nums text-tinta-2" aria-live="polite">
        {gostei || naoQuero
          ? [gostei ? `${gostei} ${gostei === 1 ? "marcado como gostei" : "marcados como gostei"}` : "", naoQuero ? `${naoQuero} que você não quer` : ""].filter(Boolean).join(" · ")
          : "Nenhum marcado ainda. Pode gerar assim mesmo."}
      </p>
    </div>
  );
}

function CartaoMockup({
  m,
  marca,
  opiniao,
  onOpinar,
  fontesProntas,
}: {
  m: Mockup;
  marca: MarcaCena;
  opiniao: OpiniaoMockup | null;
  onOpinar: (o: OpiniaoMockup | null) => void;
  fontesProntas: boolean;
}) {
  // A lâmina é desenhada em px dentro de um quadro 4:5 (a grade fica alinhada mesmo com lâmina horizontal):
  // mede o quadro e cabe a lâmina inteira nele, centralizada.
  const caixa = useRef<HTMLDivElement>(null);
  const [quadro, setQuadro] = useState(0);
  // Carrossel: a capa ou a lâmina que mostra o molde da R10 (passo, checklist, comparação).
  const dentro = m.lamina_destaque > 0 && m.cena.laminas.length > m.lamina_destaque ? DENTRO_DO_MOLDE[m.molde] : undefined;
  const [lamina, setLamina] = useState(0);
  const medir = useCallback(() => setQuadro(Math.floor(caixa.current?.clientWidth ?? 0)), []);
  const alturaNaLargura = quadro ? alturaDaLamina(m.cena, quadro) : 0;
  const alturaQuadro = Math.round((quadro * 5) / 4);
  // Mais alta que o quadro: encolhe pela altura; senão, ocupa a largura toda.
  const largura = alturaNaLargura > alturaQuadro ? Math.floor((quadro * alturaQuadro) / alturaNaLargura) : quadro;
  useEffect(() => {
    medir();
    const el = caixa.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [medir]);

  // "Carrossel que abre com uma pergunta": o nome simples do servidor; sem ele, o mesmo português do cartão do post.
  const titulo = nomeDoMockup(m);
  const botao = (valor: OpiniaoMockup, rotulo: string) => {
    const ativo = opiniao === valor;
    return (
      <button
        type="button"
        aria-pressed={ativo}
        aria-label={`${rotulo}: ${titulo}`}
        onClick={() => onOpinar(ativo ? null : valor)}
        className={`inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${
          ativo ? (valor === "gostei" ? "bg-aprovado text-white" : "bg-tinta text-papel") : "border border-tinta/15 bg-white text-tinta hover:border-tinta/40"
        }`}
      >
        {rotulo}
      </button>
    );
  };

  const video = m.molde === "roteiro";
  const seletor = (indice: number, rotulo: string, acao: string) => {
    const ativo = lamina === indice;
    return (
      <button
        type="button"
        aria-pressed={ativo}
        aria-label={acao}
        onClick={() => setLamina(indice)}
        className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-full px-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${
          ativo ? "bg-tinta text-papel" : "text-tinta-2 hover:text-tinta"
        }`}
      >
        {rotulo}
      </button>
    );
  };

  return (
    <li
      className={`flex flex-col overflow-hidden rounded-2xl border bg-white transition-[border-color,opacity] ${
        opiniao === "gostei" ? "border-aprovado ring-2 ring-aprovado/30" : opiniao === "nao_quero" ? "border-tinta/10 opacity-60" : "border-tinta/10"
      }`}
    >
      <div role="group" aria-label={`Exemplo: ${titulo}`} className="flex flex-1 flex-col">
        <div ref={caixa} className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-papel-2/60" aria-hidden="true" data-fontes={fontesProntas ? "prontas" : "carregando"}>
          {largura > 0 && <LaminaCena cena={m.cena} lamina={dentro ? lamina : 0} largura={largura} marca={marca} />}
          {video && <MolduraDeVideo />}
        </div>
        {dentro && (
          <div className="mx-3 mt-2 flex gap-1 rounded-full bg-papel-2/70 p-0.5">
            {seletor(0, "Capa", "Ver a capa")}
            {seletor(m.lamina_destaque, dentro.rotulo, dentro.acao)}
          </div>
        )}
        <div className="flex flex-1 flex-col p-3">
          <p className="text-sm font-semibold leading-snug text-tinta">{titulo}</p>
          <p className="mt-1 text-xs leading-relaxed text-tinta-2">{m.descricao}</p>
          {m.frase_origem === "voce" && <p className="mt-1.5 text-xs font-medium text-aprovado">Com as suas palavras</p>}
          {m.por_que_funciona && (
            <p className="mt-2 text-xs leading-relaxed text-tinta-2">
              <span className="font-semibold text-tinta">Por que funciona:</span> {m.por_que_funciona}
            </p>
          )}
          {m.prova && <ProvaDoMockup prova={m.prova} semPorQue={!!m.por_que_funciona} />}
          {/* No celular o cartão tem ~165 px: os botões empilham para "Não quero" caber inteiro. */}
          <div className="mt-auto flex flex-col gap-1.5 pt-3 sm:flex-row">
            {botao("gostei", "Gostei")}
            {botao("nao_quero", "Não quero")}
          </div>
        </div>
      </div>
    </li>
  );
}

/**
 * Moldura do vídeo curto por cima da lâmina (que já traz a frase escrita na tela): o selo de vídeo, o botão de tocar e
 * a barra dos 3 primeiros segundos. Só desenho: o vídeo é da pessoa, gravado depois.
 */
function MolduraDeVideo() {
  return (
    <>
      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[11px] font-semibold text-white">
        <svg viewBox="0 0 12 12" className="size-2.5" fill="currentColor" aria-hidden="true">
          <path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5Z" />
        </svg>
        Vídeo
      </span>
      <span className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-black/60 text-white shadow-[0_2px_8px_rgb(0_0_0/0.25)]">
        <svg viewBox="0 0 12 12" className="size-3.5 translate-x-px" fill="currentColor" aria-hidden="true">
          <path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5Z" />
        </svg>
      </span>
      <span className="absolute inset-x-3 bottom-1.5 h-1 overflow-hidden rounded-full bg-black/25">
        <span className="block h-full w-[18%] rounded-full bg-white/90" />
      </span>
    </>
  );
}

/**
 * A prova de que o tipo de post funciona: um post do mesmo nicho com o mesmo padrão, o número no formato de todas as
 * telas ("6,2x o normal do perfil"; sem múltiplo, o sinal principal marcado "da nossa base"), o porquê e o link para
 * conferir. Sem link, não aparece.
 */
export function ProvaDoMockup({ prova, semPorQue = false }: { prova: ViralParecido; /** O cartão já diz por que funciona (o mesmo texto). */ semPorQue?: boolean }) {
  const link = linkSeguro(prova.link);
  if (!link) return null;
  const numero = textoDoNumero(prova);
  const quem = [perfilCurto(prova.perfil), prova.origem === "curadoria" ? "da nossa base" : haQuanto(prova.data)].filter(Boolean).join(" · ");
  return (
    <div className="mt-2 rounded-xl bg-papel-2/70 px-2.5 pt-2">
      <p className="text-xs font-semibold leading-snug text-tinta tabular-nums">{numero ?? "Post forte do seu nicho"}</p>
      {quem && <p className="mt-0.5 text-[11px] leading-snug text-tinta-3">{quem}</p>}
      {prova.por_que && !semPorQue && <p className="mt-1 line-clamp-3 text-[11px] leading-snug text-tinta-2">{prova.por_que}</p>}
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        {rotuloDoLink(prova)} <span aria-hidden="true">↗</span>
        <span className="sr-only"> (abre em outra aba)</span>
      </a>
    </div>
  );
}
