"use client";

import { useEffect, useRef } from "react";
import type { EdicaoVideo } from "@/lib/video/contrato";

/** Lacuna de um modelo de gancho: "[quem]", "[assunto]". */
const LACUNA = /\[[^\]]*\]/;

/** O gancho ainda tem lacuna para o founder completar: não vai para a tela nem para o vídeo. */
export const ganchoIncompleto = (texto: string) => LACUNA.test(texto);

/**
 * Sugestão de padrão do nicho para o founder completar: a Lente manda em gancho_tela.sugestoes (até 3) quando a fala
 * não tem um trecho bom e o texto veio vazio. Ficam na edição (voltam no GET e no PUT).
 */
export type SugestaoGancho = NonNullable<EdicaoVideo["gancho_tela"]["sugestoes"]>[number];

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "como o Reels de @x, 6,2x o normal" (sem múltiplo, as visualizações; sem nenhum, só o perfil). */
export function provaDoGancho(p: NonNullable<EdicaoVideo["gancho_tela"]["padrao"]>["prova"]): string {
  const quem = p.usuario.trim() ? `como o Reels de @${p.usuario.trim().replace(/^@/, "")}` : "como Reels do seu nicho";
  if (p.multiplo != null && p.multiplo > 0) return `${quem}, ${numero.format(p.multiplo)}x o normal`;
  if (p.visualizacoes != null && p.visualizacoes > 0) return `${quem}, ${numero.format(p.visualizacoes)} visualizações`;
  return quem;
}

const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta placeholder:text-tinta-3 focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";

/**
 * O texto do gancho na tela. Vídeo sem roteiro e sem trecho bom na fala chega com o gancho vazio: a tela pede
 * "Escreva o gancho" e oferece 2 ou 3 jeitos de começar que funcionam no nicho, com lacunas para o founder completar
 * com as palavras dele. Enquanto houver lacuna, nada aparece na prévia nem sai no vídeo (nunca frase sem sentido).
 */
export function EscreverGancho({ texto, sugestoes, onTexto }: { texto: string; sugestoes: SugestaoGancho[]; onTexto: (t: string) => void }) {
  const lista = sugestoes.slice(0, 3);
  const campo = useRef<HTMLInputElement>(null);
  const selecionar = useRef(false);
  const vazio = !texto.trim();
  const incompleto = ganchoIncompleto(texto);
  const pedir = vazio || incompleto;

  // Depois de pôr um modelo, seleciona a primeira lacuna: é só digitar por cima.
  useEffect(() => {
    if (!selecionar.current || !campo.current) return;
    selecionar.current = false;
    const m = LACUNA.exec(texto);
    campo.current.focus();
    if (m) campo.current.setSelectionRange(m.index, m.index + m[0].length);
  }, [texto]);

  const input = (
    <input
      ref={campo}
      aria-label="Texto do gancho na tela"
      aria-describedby={incompleto ? "gancho-lacuna" : undefined}
      value={texto}
      maxLength={90}
      placeholder={pedir ? "Escreva aqui a primeira frase do vídeo" : "Ex.: Seu paciente não some por acaso"}
      onChange={(ev) => onTexto(ev.target.value)}
      onKeyDown={(ev) => {
        // Tab pula para a próxima lacuna, como num formulário.
        if (ev.key !== "Tab" || ev.shiftKey || !campo.current) return;
        const depois = campo.current.selectionEnd ?? 0;
        const resto = texto.slice(depois);
        const m = LACUNA.exec(resto);
        if (!m) return;
        ev.preventDefault();
        campo.current.setSelectionRange(depois + m.index, depois + m.index + m[0].length);
      }}
      className={CAMPO}
    />
  );

  if (!pedir) return input;

  return (
    <div className="rounded-2xl border border-pauta/40 bg-pauta/5 p-3.5">
      <p className="text-sm font-semibold text-tinta">Escreva o gancho</p>
      <p className="mt-0.5 text-xs leading-relaxed text-tinta-2">
        {lista.length
          ? "A sua fala não tem uma frase curta que segure nos primeiros segundos. Escolha um jeito de começar e complete com as suas palavras."
          : "A sua fala não tem uma frase curta que segure nos primeiros segundos. Escreva uma, do seu jeito."}
      </p>
      {lista.length > 0 && (
        <div className="mt-2.5 grid gap-2" role="group" aria-label="Jeitos de começar">
          {lista.map((s) => (
            <button
              key={s.modelo}
              type="button"
              onClick={() => {
                selecionar.current = true;
                onTexto(s.modelo);
              }}
              className="min-h-11 rounded-2xl border border-tinta/15 bg-white px-3.5 py-2 text-left transition hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              <span className="block text-xs font-semibold text-tinta-3">{s.nome}</span>
              <span className="block text-sm text-tinta">{s.modelo}</span>
              {s.exemplo && <span className="mt-0.5 block text-xs text-tinta-3">No Reels: “{s.exemplo.replace(/^[“"]|[”"]$/g, "")}”</span>}
              {s.prova && <span className="mt-0.5 block text-xs text-tinta-3">Funciona no seu nicho: {provaDoGancho(s.prova)}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2.5">{input}</div>
      {incompleto && (
        <p id="gancho-lacuna" className="mt-1.5 text-xs text-pauta-escura">
          Troque o que está entre colchetes pelas suas palavras. Até lá, o gancho não aparece no vídeo.
        </p>
      )}
    </div>
  );
}
