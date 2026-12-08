"use client";

import { useEffect, useRef, useState } from "react";
import { PERGUNTAS_EXTRAS, PERGUNTAS_FOUNDER } from "@/lib/client/onboarding";
import { contaNaTela } from "@/lib/client/conta";
import { tirarFala, trocarFala } from "@/lib/client/falas";
import type { ConhecimentoFounder, FalaReal } from "@/lib/motor/contrato";
import { AVISO_DA_FALA, EditorDeFalas, PORQUE_DAS_FALAS } from "@/components/estudio/FalasReais";
import { useHistoriasLigaveis } from "@/components/estudio/historias-ligaveis";
import { RespostaComGravacao } from "./RespostaComGravacao";
import { BotaoGravar, CaixaLeitura } from "./ui";
import { useDitado } from "./useDitado";

export type Saber = Required<{ [K in keyof ConhecimentoFounder]: string }>;
export const SABER_VAZIO: Saber = { problema_cliente: "", objecao_cliente: "", diferencial: "", crenca_contraria: "", historia: "", caso_com_numero: "" };

const LIMITE = 600;
/** Barra do Continuar presa ao pé da tela em qualquer tamanho (demo do jurado: o botão nunca some). */
// O fundo (um degradê do papel) ocupa a largura da tela; quem usa corta o excesso lateral com overflow-x-clip.
export const BARRA_FIXA =
  "sticky bottom-0 z-10 mt-4 flex items-center gap-4 pb-4 pt-6 sm:pb-6 before:pointer-events-none before:absolute before:inset-y-0 before:left-1/2 before:-z-10 before:w-screen before:-translate-x-1/2 before:bg-[linear-gradient(to_top,var(--color-papel)_70%,transparent)]";
/** Link pequeno da barra, com alvo de 44 px (A11 da auditoria). */
const LINK =
  "inline-flex min-h-11 items-center text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta disabled:cursor-not-allowed disabled:opacity-40";
const CAMPO =
  "mt-3 w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none";

/**
 * Passo "O que só você sabe": três perguntas diretas sobre o negócio (problema, dúvida antes da compra
 * e diferencial), por texto ou voz. Nada é obrigatório e o "Pular por agora" fica sempre à vista.
 * Uma pergunta por vez: a próxima só abre depois que a anterior foi respondida, para não assustar.
 * Com as três abertas, aparece o bloco opcional "Para seus posts terem a sua cara" (história, opinião
 * contrária e resultado com número), no mesmo desenho e também por voz. Com a conta ligada, o bloco fecha com "Uma frase que um
 * cliente já disse" (Rodada 19): as frases ficam no estado da tela (`falas`) e vão para o contexto da conta junto com o resto.
 * Com a conta ligada, a voz passa pelo Gravador e a transcrição não aparece na tela (RespostaComGravacao);
 * sem ela, o ditado do navegador escreve no campo, visível.
 */
export function PassoSaber({
  saber,
  onChange,
  onContinuar,
  lendo,
  espera,
  onVoltar,
  rotuloVoltar = "Voltar para a empresa",
  semSite,
  instagram = false,
  leitura = null,
  falas = [],
  onFalas,
}: {
  saber: Saber;
  onChange: (s: Saber) => void;
  /** `usar` false quando a pessoa pulou: o que estiver escrito fica guardado, mas não vai para o motor. */
  onContinuar: (usar: boolean) => void;
  /** Domínio que ainda está sendo lido em segundo plano, para avisar que a espera está sendo aproveitada. */
  lendo?: string | null;
  /** Frase pronta no lugar do "a gente lê {domínio}", para o caminho sem site. */
  espera?: string | null;
  /** Volta para a tela anterior (caminho sem site). */
  onVoltar?: () => void;
  rotuloVoltar?: string;
  semSite?: boolean;
  /** Entrou pelo Instagram: a frase fala do feed, não do site. */
  instagram?: boolean;
  /** Demo de jurado: respostas já escritas, mostradas para ler (com grifos), sem gravar nem pular. */
  leitura?: { grifos: string[] } | null;
  /** Frases que clientes já disseram (Rodada 19). Sem `onFalas`, o bloco não aparece. */
  falas?: FalaReal[];
  onFalas?: (f: FalaReal[]) => void;
}) {
  const voz = useDitado(60);
  const conta = contaNaTela();
  const mostrarFalas = conta && !leitura && !!onFalas;
  const atual = useRef(saber);
  useEffect(() => {
    atual.current = saber;
  }, [saber]);
  // Gravações subindo ou sendo transcritas: o Continuar espera, senão a resposta não entra.
  const [guardando, setGuardando] = useState<Record<string, boolean>>({});
  const esperandoGravacao = Object.values(guardando).some(Boolean);
  const marcarGuardando = (id: string) => (ocupado: boolean) => setGuardando((g) => (!!g[id] === ocupado ? g : { ...g, [id]: ocupado }));
  const respondidas = [...PERGUNTAS_FOUNDER, ...PERGUNTAS_EXTRAS].filter((p) => saber[p.id].trim()).length;
  const total = PERGUNTAS_FOUNDER.length;
  const faltam = PERGUNTAS_FOUNDER.filter((p) => !saber[p.id].trim()).length;
  // Quantas perguntas estão abertas. Começa com as já respondidas (respostas salvas) mais uma.
  const ultimaRespondida = (s: Saber) => PERGUNTAS_FOUNDER.reduce((u, p, i) => (s[p.id].trim() ? i : u), -1);
  const [abertas, setAbertas] = useState(() => Math.min(total, ultimaRespondida(saber) + 2));
  // Respostas salvas chegam depois de montar (o site ainda estava sendo lido): abre até elas.
  const ultima = ultimaRespondida(saber);
  if (ultima >= abertas) setAbertas(Math.min(total, ultima + 2));
  // As histórias que o founder já contou, para ligar uma frase a uma delas: só pedidas quando o bloco das frases abre.
  const historias = useHistoriasLigaveis(mostrarFalas && abertas >= total);
  const foco = useRef<string | null>(null);
  useEffect(() => {
    if (!foco.current) return;
    document.getElementById(`saber-${foco.current}`)?.focus();
    foco.current = null;
  }, [abertas]);

  /** Enter passa para a próxima pergunta; Shift+Enter quebra a linha. */
  const enterAvanca = (i: number, atualAberta: boolean) => (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && atualAberta && i + 1 < total && saber[PERGUNTAS_FOUNDER[i].id].trim()) {
      e.preventDefault();
      proxima(i);
    }
  };

  function proxima(i: number) {
    if (i + 1 >= total || !saber[PERGUNTAS_FOUNDER[i].id].trim()) return;
    voz.parar();
    foco.current = PERGUNTAS_FOUNDER[i + 1].id;
    setAbertas((a) => Math.max(a, i + 2));
  }

  return (
    <div className="animate-subir">
      {onVoltar && (
        <button
          type="button"
          onClick={() => {
            voz.parar();
            onVoltar();
          }}
          className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          <span aria-hidden="true">←</span> {rotuloVoltar}
        </button>
      )}
      <h1 className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl">Três perguntas sobre o seu negócio</h1>
      {leitura ? (
        <p className="mt-2 text-lg leading-relaxed text-tinta-2">Isso é o que nenhuma IA acha no seu site. Já está respondido: leia e siga.</p>
      ) : (
        <p className="mt-3 text-lg leading-relaxed text-tinta-2">
          {semSite ? "Isso é o que nenhuma IA acha sozinha." : instagram ? "Isso é o que nenhuma IA acha no seu feed." : "Isso é o que nenhuma IA acha no seu site."} Uma ou duas linhas bastam
          {conta || voz.temVoz ? ", e dá para responder falando" : ""}.
        </p>
      )}
      {(espera || lendo) && (
        <p className="mt-2 text-sm text-tinta-3" role="status" aria-live="polite">
          {espera ?? `Enquanto isso, a gente lê ${lendo}.`} <span className="inline-block animate-pisca text-pauta">▍</span>
        </p>
      )}

      <div className={`mt-8 flex items-center gap-3 ${leitura ? "hidden" : ""}`} aria-hidden>
        <div className="flex gap-1.5">
          {PERGUNTAS_FOUNDER.map((p, i) => (
            <span key={p.id} className={`h-1.5 w-8 rounded-full transition-colors duration-500 ${i < abertas ? (saber[p.id].trim() ? "bg-pauta" : "bg-tinta/40") : "bg-tinta/10"}`} />
          ))}
        </div>
        <span className="text-sm tabular-nums text-tinta-3">
          {Math.min(abertas, total)} de {total}
        </span>
      </div>

      <div
        className={`rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] ${leitura ? "mt-5 space-y-5 sm:p-6" : "mt-3 space-y-7 sm:p-8"}`}
      >
        {PERGUNTAS_FOUNDER.slice(0, abertas).map((p, i) => {
          const gravando = voz.gravando === p.id;
          const atualAberta = i === abertas - 1;
          return (
            <div key={p.id} className={i > 0 ? "animate-subir" : ""}>
              <div className="flex items-start justify-between gap-3">
                <label htmlFor={`saber-${p.id}`} className="font-display text-lg font-semibold leading-snug tracking-[-0.01em]">
                  <span className="mr-1.5 text-tinta-3">{i + 1}.</span>
                  {p.pergunta}
                </label>
                {!leitura && !conta && voz.temVoz && (
                  <BotaoGravar
                    gravando={gravando}
                    relogio={voz.relogio}
                    temTexto={!!saber[p.id]}
                    rotulo={`a resposta ${i + 1}`}
                    onClick={() =>
                      gravando ? voz.parar() : voz.gravar(p.id, atual.current[p.id], (t) => onChange({ ...atual.current, [p.id]: t }), LIMITE)
                    }
                  />
                )}
              </div>
              {leitura && saber[p.id].trim() ? (
                <CaixaLeitura
                  className="mt-2"
                  texto={saber[p.id]}
                  grifos={leitura.grifos}
                  editor={
                    <textarea
                      id={`saber-${p.id}`}
                      rows={3}
                      maxLength={LIMITE}
                      value={saber[p.id]}
                      onChange={(e) => onChange({ ...saber, [p.id]: e.target.value })}
                      className={CAMPO}
                    />
                  }
                />
              ) : conta && !leitura ? (
                <RespostaComGravacao
                  campo={`saber:${p.id}`}
                  id={`saber-${p.id}`}
                  valor={saber[p.id]}
                  onChange={(v) => onChange({ ...atual.current, [p.id]: v })}
                  limite={LIMITE}
                  fonte="onboarding"
                  pergunta={p.pergunta}
                  placeholder={p.exemplo}
                  className={CAMPO}
                  onKeyDown={enterAvanca(i, atualAberta)}
                  onOcupado={marcarGuardando(p.id)}
                />
              ) : (
                <textarea
                  id={`saber-${p.id}`}
                  rows={2}
                  maxLength={LIMITE}
                  value={saber[p.id]}
                  onChange={(e) => onChange({ ...saber, [p.id]: e.target.value })}
                  onKeyDown={enterAvanca(i, atualAberta)}
                  placeholder={p.exemplo}
                  className={CAMPO}
                />
              )}
              {voz.aviso?.id === p.id && (
                <p className="mt-2 text-sm text-pauta-escura" role="alert">
                  {voz.aviso.texto}
                </p>
              )}
            </div>
          );
        })}
        <p className="sr-only" aria-live="polite">
          {voz.gravando ? "Gravando" : `Pergunta ${Math.min(abertas, total)} de ${total}`}
        </p>
      </div>

      {!leitura && abertas >= total && (
        <section
          aria-labelledby="saber-extras-titulo"
          className="animate-subir mt-6 space-y-7 rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-8"
        >
          <div>
            <h2 id="saber-extras-titulo" className="font-display text-xl font-semibold tracking-[-0.02em]">
              Para seus posts terem a sua cara
            </h2>
            <p className="mt-1 text-sm text-tinta-3">Opcional. Cada resposta vira um post que só você poderia escrever.</p>
          </div>
          {PERGUNTAS_EXTRAS.map((p) => {
            const gravando = voz.gravando === p.id;
            return (
              <div key={p.id}>
                <div className="flex items-start justify-between gap-3">
                  <label htmlFor={`saber-${p.id}`} className="font-display text-lg font-semibold leading-snug tracking-[-0.01em]">
                    {p.pergunta}
                  </label>
                  {!conta && voz.temVoz && (
                    <BotaoGravar
                      gravando={gravando}
                      relogio={voz.relogio}
                      temTexto={!!saber[p.id]}
                      rotulo={p.pergunta.toLowerCase()}
                      onClick={() =>
                        gravando ? voz.parar() : voz.gravar(p.id, atual.current[p.id], (t) => onChange({ ...atual.current, [p.id]: t }), LIMITE)
                      }
                    />
                  )}
                </div>
                {conta ? (
                  <RespostaComGravacao
                    campo={`saber:${p.id}`}
                    id={`saber-${p.id}`}
                    valor={saber[p.id]}
                    onChange={(v) => onChange({ ...atual.current, [p.id]: v })}
                    limite={LIMITE}
                    fonte="onboarding"
                    pergunta={p.pergunta}
                    placeholder={p.exemplo}
                    className={CAMPO}
                    onOcupado={marcarGuardando(p.id)}
                  />
                ) : (
                  <textarea
                    id={`saber-${p.id}`}
                    rows={2}
                    maxLength={LIMITE}
                    value={saber[p.id]}
                    onChange={(e) => onChange({ ...saber, [p.id]: e.target.value })}
                    placeholder={p.exemplo}
                    className={CAMPO}
                  />
                )}
                {voz.aviso?.id === p.id && (
                  <p className="mt-2 text-sm text-pauta-escura" role="alert">
                    {voz.aviso.texto}
                  </p>
                )}
              </div>
            );
          })}
          {mostrarFalas && onFalas && (
            <div className="border-t border-tinta/10 pt-6">
              <h3 id="saber-falas-titulo" className="font-display text-lg font-semibold leading-snug tracking-[-0.01em]">
                Uma frase que um cliente já disse
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-tinta-3">
                {PORQUE_DAS_FALAS} {AVISO_DA_FALA}
              </p>
              <div className="mt-4">
                <EditorDeFalas
                  falas={falas}
                  historias={historias}
                  origem="onboarding"
                  semTituloNaNova
                  onAcrescentar={(nova) => onFalas([...falas, nova])}
                  onEditar={(id, nova) => onFalas(trocarFala(falas, id, nova))}
                  onApagar={(id) => onFalas(tirarFala(falas, id))}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Barra fixa no celular: o "Pular por agora" nunca some da tela. Na demo do jurado, fixa em qualquer tela. */}
      <div className={leitura ? BARRA_FIXA : "sticky bottom-0 z-10 -mx-4 mt-6 flex items-center gap-4 border-t border-tinta/10 bg-papel/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:mt-8 sm:border-0 sm:bg-transparent sm:p-0"}>
        {abertas < total ? (
          // Perguntas 1 e 2 (A4 da auditoria): o botão grande leva à próxima; seguir sem responder é link e diz quantas faltam.
          <button
            type="button"
            disabled={!saber[PERGUNTAS_FOUNDER[abertas - 1].id].trim() || esperandoGravacao}
            onClick={() => proxima(abertas - 1)}
            className="tocavel h-12 flex-1 rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-40 sm:h-14 sm:flex-none sm:text-lg"
          >
            {esperandoGravacao ? "Guardando a gravação…" : <>Próxima pergunta <span aria-hidden>→</span></>}
          </button>
        ) : (
          <button
            type="button"
            disabled={!respondidas || esperandoGravacao}
            onClick={() => {
              voz.parar();
              onContinuar(true);
            }}
            className="tocavel h-12 flex-1 rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-40 sm:h-14 sm:flex-none sm:text-lg"
          >
            {esperandoGravacao ? "Guardando a gravação…" : "Continuar"}
          </button>
        )}
        {!leitura && (
          <div className="flex shrink-0 flex-col items-start sm:flex-row sm:items-center sm:gap-4">
            {abertas < total && respondidas > 0 && (
              <button
                type="button"
                disabled={esperandoGravacao}
                onClick={() => {
                  voz.parar();
                  onContinuar(true);
                }}
                className={LINK}
              >
                Continuar sem responder ({faltam === 1 ? "falta 1" : `faltam ${faltam}`})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                voz.parar();
                onContinuar(false);
              }}
              className={LINK}
            >
              Pular por agora
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
