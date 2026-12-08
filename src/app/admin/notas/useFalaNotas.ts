"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Até 2 minutos por gravação: a gravação para sozinha no limite e já transcreve. */
export const LIMITE_FALA_S = 120;

/** Formatos na ordem de preferência (o mesmo do Gravador): webm no Chrome e Android, mp4 no iPhone. */
const TIPOS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus"];
const BITRATE = 32_000;

function escolherTipo(): string | undefined {
  const MR = typeof MediaRecorder === "undefined" ? undefined : MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== "function") return undefined;
  return TIPOS.find((t) => MR.isTypeSupported(t));
}

/** "1:05". */
export function relogioDaFala(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function erroDoMicrofone(e: unknown): string {
  const nome = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (nome === "NotAllowedError" || nome === "SecurityError") return "O navegador bloqueou o microfone. Libere no cadeado ao lado do endereço, ou escreva no campo.";
  if (nome === "NotFoundError") return "Não achamos um microfone neste aparelho. Escreva no campo.";
  return "Não deu para ligar o microfone. Tente de novo ou escreva no campo.";
}

export type EnviarFala = (audio: Blob) => Promise<string>;

/**
 * Gravar a fala no campo "O que mudaria" (tela de notas): grava no navegador, para no limite e manda o áudio para
 * transcrever (`enviar`). O texto chega em `onTexto`, com o id do post em que a gravação começou (a tela pode ter
 * mudado de post enquanto transcrevia).
 */
export function useFalaNotas(enviar: EnviarFala, onTexto: (postId: string, texto: string) => void) {
  const [gravando, setGravando] = useState(false);
  const [transcrevendo, setTranscrevendo] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [erro, setErro] = useState("");
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; pedacos: Blob[]; postId: string; inicio: number } | null>(null);
  const temMicrofone = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  const parar = useCallback(() => {
    const r = rec.current;
    if (r && r.recorder.state !== "inactive") r.recorder.stop();
  }, []);

  // Relógio e limite de 2 minutos.
  useEffect(() => {
    if (!gravando) return;
    const t = setInterval(() => {
      const s = (Date.now() - (rec.current?.inicio ?? Date.now())) / 1000;
      setSegundos(s);
      if (s >= LIMITE_FALA_S) parar();
    }, 250);
    return () => clearInterval(t);
  }, [gravando, parar]);

  // Saiu da tela gravando: solta o microfone.
  useEffect(
    () => () => {
      const r = rec.current;
      if (r && r.recorder.state !== "inactive") r.recorder.stop();
      r?.stream.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  async function gravar(postId: string) {
    if (gravando || transcrevendo) return;
    setErro("");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setErro(erroDoMicrofone(e));
      return;
    }
    const tipo = escolherTipo();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: BITRATE });
    } catch {
      recorder = new MediaRecorder(stream);
    }
    const atual = { recorder, stream, pedacos: [] as Blob[], postId, inicio: Date.now() };
    rec.current = atual;
    recorder.ondataavailable = (ev) => ev.data.size && atual.pedacos.push(ev.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setGravando(false);
      const audio = new Blob(atual.pedacos, { type: recorder.mimeType || tipo || "audio/webm" });
      if (!audio.size) return;
      setTranscrevendo(true);
      enviar(audio)
        .then((texto) => onTexto(atual.postId, texto))
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "A transcrição falhou agora. Tente de novo."))
        .finally(() => setTranscrevendo(false));
    };
    recorder.start(1000);
    setSegundos(0);
    setGravando(true);
  }

  return { temMicrofone, gravando, transcrevendo, relogio: relogioDaFala(segundos), erro, gravar, parar };
}
