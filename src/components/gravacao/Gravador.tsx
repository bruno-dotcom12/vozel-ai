"use client";

import { useEffect, useRef, useState } from "react";
import { contaNaTela } from "@/lib/client/conta";
import {
  enviarGravacao,
  enviarTextoMemoria,
  esperarGravacao,
  MAX_BYTES_AUDIO,
  MAX_SEGUNDOS_AUDIO,
  mensagemDaGravacao,
  mensagemDoStatus,
} from "@/lib/client/gravacao";

const BOTAO =
  "tocavel inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-progress disabled:opacity-60";
const BOTAO_2 =
  "tocavel inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full border border-tinta/20 bg-white px-6 text-base font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";
const LINK = "inline-flex min-h-11 items-center text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta disabled:cursor-not-allowed disabled:opacity-40";
const CAMPO =
  "w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none";

/** Ordem de preferência: webm/opus (Chrome, Firefox, Edge), mp4/aac (Safari), ogg/opus. */
const TIPOS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus"];
/** ~32 kbps: 5 minutos dão ~1,2 MB, bem abaixo do teto de 4 MB. */
const BITRATE = 32_000;
const LIMITE_TEXTO = 6000;

export type Fonte = "onboarding" | "fala" | "entrevista" | "manual";
export type Perfil = "founder" | "empresa";

export interface GravadorProps {
  fonte: Fonte;
  perfil?: Perfil;
  pergunta?: string;
  entrevistaId?: string;
  /** Pergunta da entrevista: o servidor registra a resposta sozinho quando termina de transcrever. */
  perguntaId?: string;
  /** Padrão 180 s; teto 300 s (o servidor recusa acima de 5 min). */
  limiteSegundos?: number;
  /** Padrão true: a transcrição (ou o texto escrito) vai para a memória do founder. */
  alimentarMemoria?: boolean;
  /**
   * Chamado quando o servidor termina de guardar (transcrição pronta e conferida). `texto` é a transcrição, que o
   * Gravador nunca mostra: só quem precisa do texto (o onboarding, que preenche o campo) usa. Quando a pessoa
   * escolhe escrever, `id` vem vazio, `texto` é o que ela escreveu e `duracaoS` é 0 (sem `onEscrito`, o texto já
   * foi para a memória se `alimentarMemoria`).
   */
  onTranscrito: (r: { id: string; texto: string; duracaoS: number }) => void;
  /**
   * Opcional: quem usa cuida do texto escrito (ex.: a entrevista grava a resposta na própria rota). Com ele, o
   * Gravador não manda o texto para a memória; se lançar erro, a mensagem aparece na tela.
   */
  onEscrito?: (texto: string) => void | Promise<void>;
  /** A tela já tem o próprio campo de texto (o onboarding): some o "Prefiro escrever" do Gravador. */
  semEscrever?: boolean;
  /** Texto do botão de começar. Padrão "Gravar". */
  rotuloGravar?: string;
  /** Começa escrevendo em vez de gravando (a conversa lembra como a pessoa respondeu da última vez). */
  modoInicial?: "gravar" | "escrever";
  /**
   * Só para telas de exemplo: o áudio grava de verdade, mas não sai do aparelho. Em vez de subir, chama isto e
   * entrega o texto devolvido como se fosse a transcrição. Liga a gravação mesmo sem conta.
   */
  simularEnvio?: (duracaoS: number) => Promise<{ texto: string }>;
  /** Texto que o campo já traz ao abrir (um rascunho que a tela guardou). */
  textoInicial?: string;
  /** Avisa a cada mudança no campo de texto (a conversa não deixa um texto meio escrito sumir sem aviso). */
  onTexto?: (texto: string) => void;
  /** Avisa quando o áudio está subindo ou sendo guardado (true) e quando parou (false), para a tela esperar. */
  onOcupado?: (ocupado: boolean) => void;
  className?: string;
}

// "guardando": o áudio já chegou e está registrado; o servidor transcreve e a tela só consulta o status.
type Fase = "ocioso" | "pedindo" | "gravando" | "pausado" | "gravado" | "enviando" | "guardando" | "pronto";
type Erro = { texto: string; escrever: boolean };

function escolherTipo(): string | undefined {
  const MR = typeof MediaRecorder === "undefined" ? undefined : MediaRecorder;
  if (!MR || typeof MR.isTypeSupported !== "function") return undefined;
  return TIPOS.find((t) => MR.isTypeSupported(t));
}

function relogio(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function erroDoMicrofone(e: unknown): Erro {
  const nome = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (nome === "NotAllowedError" || nome === "SecurityError" || nome === "PermissionDeniedError")
    return { texto: "O navegador bloqueou o microfone. Libere o acesso no cadeado ao lado do endereço e tente de novo, ou escreva a resposta.", escrever: true };
  if (nome === "NotFoundError" || nome === "OverconstrainedError" || nome === "DevicesNotFoundError")
    return { texto: "Não achamos um microfone neste aparelho. Conecte um ou escreva a resposta.", escrever: true };
  if (nome === "NotReadableError")
    return { texto: "Outro aplicativo está usando o microfone. Feche-o e tente de novo, ou escreva a resposta.", escrever: true };
  return { texto: "Não deu para ligar o microfone. Tente de novo ou escreva a resposta.", escrever: true };
}

/**
 * Grava a fala do founder no navegador (MediaRecorder), deixa ouvir antes de enviar e sobe para
 * /api/conta/gravacoes. O servidor responde assim que guarda o áudio; daí a tela só acompanha o status
 * ("Recebido, estamos guardando o que você contou" e "Pronto"), sem mostrar o texto. Se a pessoa sair, o
 * servidor termina sozinho. Sempre com a alternativa de escrever.
 */
export function Gravador({
  fonte,
  perfil,
  pergunta,
  entrevistaId,
  perguntaId,
  limiteSegundos = 180,
  alimentarMemoria = true,
  onTranscrito,
  onEscrito,
  semEscrever = false,
  rotuloGravar = "Gravar",
  modoInicial,
  simularEnvio,
  onTexto,
  textoInicial = "",
  onOcupado,
  className,
}: GravadorProps) {
  const conta = contaNaTela();
  const limite = Math.max(5, Math.min(MAX_SEGUNDOS_AUDIO, limiteSegundos));
  // O servidor só termina sozinho o que vai para a memória ou para a entrevista. No resto (o onboarding, que
  // grava o texto nas preferências), quem usa precisa da transcrição: a tela espera mais e pede para não sair.
  const servidorTermina = alimentarMemoria || (fonte === "entrevista" && !!entrevistaId && !!perguntaId);
  const podeGravar = conta || !!simularEnvio;
  const [modo, setModo] = useState<"gravar" | "escrever">(podeGravar && modoInicial !== "escrever" ? "gravar" : "escrever");
  const [fase, setFase] = useState<Fase>("ocioso");
  const [segundos, setSegundos] = useState(0);
  const [nivel, setNivel] = useState(0);
  const [erro, setErro] = useState<Erro | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [texto, setTexto] = useState(textoInicial);
  const [salvandoTexto, setSalvandoTexto] = useState(false);
  // Tudo o que não desenha a tela fica num objeto só: gravador, microfone, pedaços do áudio, relógio e medidor.
  const rt = useRef({
    recorder: null as MediaRecorder | null,
    stream: null as MediaStream | null,
    pedacos: [] as Blob[],
    blob: null as Blob | null,
    url: null as string | null,
    acumuladoMs: 0,
    inicio: 0,
    duracaoS: 0,
    ctx: null as AudioContext | null,
    raf: 0,
    montado: true,
    espera: null as AbortController | null,
  });

  function soltarMicrofone() {
    const r = rt.current;
    r.stream?.getTracks().forEach((t) => t.stop());
    r.stream = null;
    if (r.raf) cancelAnimationFrame(r.raf);
    r.raf = 0;
    r.ctx?.close().catch(() => {});
    r.ctx = null;
  }

  function descartarAudio() {
    const r = rt.current;
    if (r.url) URL.revokeObjectURL(r.url);
    r.url = null;
    r.blob = null;
    r.pedacos = [];
    setAudioUrl(null);
  }

  const avisarOcupado = useRef(onOcupado);
  useEffect(() => {
    avisarOcupado.current = onOcupado;
  }, [onOcupado]);
  const ocupado = fase === "enviando" || fase === "guardando";
  useEffect(() => {
    if (!ocupado) return;
    avisarOcupado.current?.(true);
    return () => avisarOcupado.current?.(false);
  }, [ocupado]);

  useEffect(() => {
    const r = rt.current;
    r.montado = true;
    return () => {
      r.montado = false;
      r.espera?.abort();
      try {
        if (r.recorder && r.recorder.state !== "inactive") r.recorder.stop();
      } catch {
        /* já parado */
      }
      r.stream?.getTracks().forEach((t) => t.stop());
      if (r.raf) cancelAnimationFrame(r.raf);
      r.ctx?.close().catch(() => {});
      if (r.url) URL.revokeObjectURL(r.url);
    };
  }, []);

  // Relógio: conta só o tempo gravando e para sozinho no limite.
  useEffect(() => {
    if (fase !== "gravando") return;
    const t = setInterval(() => {
      const r = rt.current;
      const ms = r.acumuladoMs + (Date.now() - r.inicio);
      setSegundos(ms / 1000);
      if (ms >= limite * 1000) parar();
    }, 200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fase, limite]);

  function ligarMedidor(stream: MediaStream) {
    const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    const Ctx = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctx) return;
    try {
      const ctx = new Ctx();
      const analisador = ctx.createAnalyser();
      analisador.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analisador);
      const dados = new Uint8Array(analisador.fftSize);
      const r = rt.current;
      r.ctx = ctx;
      let ultimo = 0;
      const medir = (agora: number) => {
        if (!r.montado || !r.ctx) return;
        if (agora - ultimo > 80) {
          ultimo = agora;
          analisador.getByteTimeDomainData(dados);
          let soma = 0;
          for (const v of dados) soma += ((v - 128) / 128) ** 2;
          setNivel(Math.min(1, Math.sqrt(soma / dados.length) * 3));
        }
        r.raf = requestAnimationFrame(medir);
      };
      r.raf = requestAnimationFrame(medir);
    } catch {
      /* sem medidor: a gravação segue */
    }
  }

  async function gravar() {
    setErro(null);
    setAviso("");
    descartarAudio();
    setSegundos(0);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErro({ texto: "Este navegador não grava áudio aqui. Escreva a resposta ou tente pelo Chrome ou Safari atualizados.", escrever: true });
      return;
    }
    setFase("pedindo");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    } catch (e) {
      setErro(erroDoMicrofone(e));
      setFase("ocioso");
      return;
    }
    const r = rt.current;
    if (!r.montado) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const tipo = escolherTipo();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { ...(tipo ? { mimeType: tipo } : {}), audioBitsPerSecond: BITRATE });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach((t) => t.stop());
        setErro({ texto: "Este navegador não grava áudio aqui. Escreva a resposta.", escrever: true });
        setFase("ocioso");
        return;
      }
    }
    r.stream = stream;
    r.recorder = recorder;
    r.pedacos = [];
    recorder.ondataavailable = (e: BlobEvent) => {
      if (e.data && e.data.size > 0) r.pedacos.push(e.data);
    };
    recorder.onstop = () => {
      soltarMicrofone();
      if (!r.montado) return;
      const blob = new Blob(r.pedacos, { type: recorder.mimeType || tipo || "audio/webm" });
      r.blob = blob;
      r.url = URL.createObjectURL(blob);
      setAudioUrl(r.url);
      setNivel(0);
      setFase("gravado");
    };
    recorder.start(1000);
    r.acumuladoMs = 0;
    r.inicio = Date.now();
    setFase("gravando");
    ligarMedidor(stream);
  }

  function pausar() {
    const r = rt.current;
    if (!r.recorder || r.recorder.state !== "recording") return;
    r.recorder.pause();
    r.acumuladoMs += Date.now() - r.inicio;
    setSegundos(r.acumuladoMs / 1000);
    setFase("pausado");
  }

  function continuar() {
    const r = rt.current;
    if (!r.recorder || r.recorder.state !== "paused") return;
    r.recorder.resume();
    r.inicio = Date.now();
    setFase("gravando");
  }

  function parar() {
    const r = rt.current;
    if (!r.recorder || r.recorder.state === "inactive") return;
    if (r.recorder.state === "recording") r.acumuladoMs += Date.now() - r.inicio;
    r.duracaoS = Math.min(limite, r.acumuladoMs / 1000);
    setSegundos(r.duracaoS);
    r.recorder.stop();
  }

  async function enviar() {
    const r = rt.current;
    if (!r.blob) return;
    if (r.blob.size > MAX_BYTES_AUDIO) {
      setErro({ texto: "O áudio ficou grande demais para enviar. Grave um trecho mais curto.", escrever: true });
      return;
    }
    setErro(null);
    setAviso("");
    if (simularEnvio) {
      setFase("guardando");
      try {
        const { texto } = await simularEnvio(r.duracaoS);
        if (!r.montado) return;
        setFase("pronto");
        descartarAudio();
        onTranscrito({ id: `exemplo-${Date.now()}`, texto, duracaoS: r.duracaoS });
      } catch (e) {
        if (!r.montado) return;
        setErro(mensagemDaGravacao(e));
        setFase("gravado");
      }
      return;
    }
    setFase("enviando");
    let id: string;
    try {
      const res = await enviarGravacao(r.blob, { fonte, perfil, pergunta, entrevistaId, perguntaId, alimentarMemoria, duracaoS: r.duracaoS });
      id = res.id;
    } catch (e) {
      if (!r.montado) return;
      setErro(mensagemDaGravacao(e));
      setFase("gravado");
      return;
    }
    // Daqui em diante o áudio está guardado no servidor: sair da página não perde nada.
    if (!r.montado) return;
    setFase("guardando");
    const espera = new AbortController();
    r.espera = espera;
    try {
      const s = await esperarGravacao(id, { sinal: espera.signal, prazoMs: servidorTermina ? undefined : 600_000 });
      if (!r.montado || espera.signal.aborted) return;
      if (s.status === "transcrita") {
        setFase("pronto");
        descartarAudio();
        onTranscrito({ id, texto: s.transcricao ?? "", duracaoS: s.duracao_s ?? r.duracaoS });
      } else if (s.status === "erro") {
        const m = mensagemDoStatus(s.erro);
        setErro({ texto: m.texto, escrever: true });
        if (m.regravar) {
          descartarAudio();
          setFase("ocioso");
        } else setFase("gravado");
      } else {
        // Passou do prazo de espera: o servidor segue sozinho.
        setFase("pronto");
        descartarAudio();
        setAviso(
          servidorTermina
            ? "Recebemos o áudio e estamos terminando de guardar. Pode seguir, ele entra na sua memória em instantes."
            : "Recebemos o áudio, mas ele demorou demais para ficar pronto. Grave de novo ou escreva a resposta.",
        );
      }
    } catch (e) {
      if (!r.montado) return;
      setErro(mensagemDaGravacao(e));
      setFase("ocioso");
    } finally {
      if (r.espera === espera) r.espera = null;
    }
  }

  async function salvarTexto(e: React.FormEvent) {
    e.preventDefault();
    const limpo = texto.trim();
    if (limpo.length < 3 || salvandoTexto) {
      if (limpo.length < 3) setErro({ texto: "Escreva pelo menos uma frase.", escrever: false });
      return;
    }
    setErro(null);
    setSalvandoTexto(true);
    try {
      if (onEscrito) await onEscrito(limpo);
      else if (conta && alimentarMemoria)
        await enviarTextoMemoria(pergunta ? `Pergunta: ${pergunta}\nResposta do founder: ${limpo}` : limpo, perfil);
      if (!rt.current.montado) return;
      setTexto("");
      onTexto?.("");
      onTranscrito({ id: "", texto: limpo, duracaoS: 0 });
    } catch (err) {
      if (rt.current.montado) setErro({ texto: mensagemDaGravacao(err).texto, escrever: false });
    } finally {
      if (rt.current.montado) setSalvandoTexto(false);
    }
  }

  function irParaEscrever() {
    const r = rt.current;
    if (r.recorder && r.recorder.state !== "inactive") {
      r.recorder.onstop = null;
      r.recorder.stop();
      soltarMicrofone();
    }
    descartarAudio();
    setFase("ocioso");
    setSegundos(0);
    setNivel(0);
    setErro(null);
    setModo("escrever");
  }

  const status =
    fase === "pedindo" ? "Pedindo acesso ao microfone..."
    // Frase fixa enquanto grava: o leitor de tela anuncia uma vez, não a cada segundo (o relógio fica no role="timer").
    : fase === "gravando" ? `Gravando. Você tem até ${relogio(limite)}.`
    : fase === "pausado" ? `Pausado em ${relogio(segundos)}`
    : fase === "gravado" ? `Gravação de ${relogio(segundos)} pronta. Ouça antes de enviar, se quiser.`
    : fase === "enviando" ? "Enviando o áudio..."
    : fase === "guardando"
      ? servidorTermina
        ? "Recebido, estamos guardando o que você contou. Pode sair da página, nada se perde."
        : "Recebido, estamos guardando o que você contou. Espere um instante antes de seguir."
    : fase === "pronto" ? aviso || "Pronto. Guardamos o que você contou."
    : "";
  const gravandoOuPausado = fase === "gravando" || fase === "pausado";

  if (modo === "escrever") {
    return (
      <div className={className}>
        <form onSubmit={salvarTexto} noValidate>
          <label htmlFor="gravador-texto" className="sr-only">
            {pergunta ?? "Sua resposta"}
          </label>
          <textarea
            id="gravador-texto"
            rows={5}
            maxLength={LIMITE_TEXTO}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              onTexto?.(e.target.value);
            }}
            placeholder="Escreva do seu jeito, como se estivesse contando para alguém."
            aria-invalid={!!erro}
            aria-describedby={erro ? "gravador-erro" : undefined}
            className={CAMPO}
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button type="submit" disabled={salvandoTexto} className={BOTAO}>
              {salvandoTexto ? "Salvando..." : "Enviar resposta"}
            </button>
            {podeGravar && (
              <button type="button" onClick={() => { setErro(null); setModo("gravar"); }} className={LINK}>
                Prefiro gravar
              </button>
            )}
          </div>
        </form>
        {erro && (
          <p id="gravador-erro" role="alert" className="mt-3 text-sm text-pauta-escura">
            {erro.texto}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-3">
        {(fase === "ocioso" || fase === "pedindo" || fase === "pronto") && (
          <button type="button" data-gravar onClick={() => void gravar()} disabled={fase === "pedindo"} className={BOTAO}>
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-white" />
            {fase === "pronto" ? "Gravar de novo" : rotuloGravar}
          </button>
        )}
        {fase === "gravando" && (
          <button type="button" onClick={pausar} className={BOTAO_2}>
            Pausar
          </button>
        )}
        {fase === "pausado" && (
          <button type="button" onClick={continuar} className={BOTAO_2}>
            Continuar
          </button>
        )}
        {gravandoOuPausado && (
          <button type="button" onClick={parar} className={BOTAO}>
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm bg-white" />
            Parar
          </button>
        )}
        {(fase === "gravado" || fase === "enviando") && (
          <>
            <button type="button" onClick={() => void enviar()} disabled={fase === "enviando"} className={BOTAO}>
              {fase === "enviando" ? "Enviando..." : "Enviar"}
            </button>
            <button type="button" onClick={() => void gravar()} disabled={fase === "enviando"} className={BOTAO_2}>
              Regravar
            </button>
          </>
        )}
        {gravandoOuPausado && (
          <span role="timer" aria-label={`Tempo gravado: ${relogio(segundos)} de ${relogio(limite)}`} className="font-mono text-sm tabular-nums text-tinta-2">
            {relogio(segundos)} / {relogio(limite)}
          </span>
        )}
      </div>

      {gravandoOuPausado && (
        <div className="mt-4 flex items-center gap-3" aria-hidden>
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${fase === "gravando" ? "animate-pisca bg-pauta" : "bg-tinta-3"}`} />
          <div className="h-2 w-full max-w-60 overflow-hidden rounded-full bg-papel-2">
            <div className="h-full rounded-full bg-pauta transition-[width] duration-100" style={{ width: `${Math.round((fase === "gravando" ? nivel : 0) * 100)}%` }} />
          </div>
        </div>
      )}

      {audioUrl && (fase === "gravado" || fase === "enviando") && (
        <audio controls src={audioUrl} className="mt-4 w-full max-w-md" aria-label="Ouvir a gravação antes de enviar" />
      )}

      <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-tinta-2">
        {status}
      </p>

      {erro && (
        <p id="gravador-erro" role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro.texto}
        </p>
      )}

      {!semEscrever && (
        <div className="mt-3">
          <button type="button" onClick={irParaEscrever} disabled={fase === "enviando" || fase === "guardando"} className={LINK}>
            {erro?.escrever ? "Escrever em vez de gravar" : "Prefiro escrever"}
          </button>
        </div>
      )}
    </div>
  );
}
