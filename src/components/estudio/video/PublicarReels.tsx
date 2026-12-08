"use client";

import { useEffect, useRef, useState } from "react";
import { LIMITE_LEGENDA, doCampoData, mensagemDoPublicar, paraCampoData, quandoCurto, type Publicacao } from "@/lib/client/publicar";
import { ErroConta } from "@/lib/client/conta";
import type { ChecagemReels } from "@/lib/client/video";
import type { AcoesVideo } from "./TelaVideo";
import { avisoDeDuracao } from "../duracao";

const BOTAO =
  "inline-flex h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";
const PRIMARIO = `${BOTAO} bg-pauta-escura text-white hover:bg-pauta-funda`;
const SECUNDARIO = `${BOTAO} border border-tinta/20 text-tinta hover:border-tinta/40 hover:bg-papel`;
const LINK =
  "inline-flex min-h-11 items-center text-sm font-semibold underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";

/** O servidor agenda de 5 minutos a 90 dias à frente (POST /publicar e PATCH; acima de ~24 h o cron manda na véspera). */
const MIN_MS = 5 * 60_000;
const MAX_MS = 90 * 24 * 3600_000;

function janela(agora = Date.now()) {
  return { min: agora + MIN_MS + 60_000, max: agora + MAX_MS - 60_000 };
}

/** Horário para abrir o campo: o sugerido (o calendário, quando ainda está pela frente); senão, amanhã às 18h30. */
export function horarioInicial(sugerido: string | null, agora = Date.now()): string {
  const { min, max } = janela(agora);
  const alvo = sugerido ? new Date(sugerido).getTime() : NaN;
  if (Number.isFinite(alvo) && alvo >= min && alvo <= max) return new Date(alvo).toISOString();
  const d = new Date(agora + 24 * 3600_000);
  d.setHours(18, 30, 0, 0);
  return d.toISOString();
}

/**
 * Escolher quando publicar: abre com o horário do calendário do roteiro marcado (a checagem do servidor já tira dele) e
 * confirma. Fora da janela (5 min a 90 dias), avisa e não deixa confirmar.
 */
function EscolherHorario({
  sugerido,
  calendario = null,
  doCalendario,
  rotulo,
  indo,
  onConfirmar,
  onVoltar,
}: {
  sugerido: string | null;
  /** O horário do calendário do roteiro (calendario_horario), para dizer quando ele já passou. */
  calendario?: string | null;
  doCalendario: boolean;
  rotulo: (quando: string) => string;
  indo: boolean;
  onConfirmar: (iso: string) => void;
  onVoltar: () => void;
}) {
  const [valor, setValor] = useState(() => paraCampoData(horarioInicial(sugerido)));
  const [limites] = useState(() => janela());
  const iso = doCampoData(valor);
  const ms = iso ? new Date(iso).getTime() : NaN;
  const fora = !iso || ms < limites.min || ms > limites.max;
  const calendarioPassou = !!calendario && new Date(calendario).getTime() < limites.min;
  return (
    <div role="group" aria-label="Agendar o Reels" className="mt-3 rounded-2xl bg-papel p-3">
      <label className="block text-xs font-medium text-tinta-3">
        Quando publicar
        <input
          type="datetime-local"
          value={valor}
          min={paraCampoData(new Date(limites.min).toISOString())}
          max={paraCampoData(new Date(limites.max).toISOString())}
          onChange={(e) => setValor(e.target.value)}
          className={`${CAMPO} mt-1 h-11`}
        />
      </label>
      <p className="mt-1.5 text-xs leading-relaxed text-tinta-2">
        {doCalendario && sugerido
          ? `${quandoCurto(sugerido)} é o horário do seu calendário.`
          : calendarioPassou && calendario
            ? `O horário do seu calendário (${quandoCurto(calendario)}) já passou. Escolha o dia e a hora.`
            : "Escolha o dia e a hora."}
      </p>
      {fora && valor && (
        <p className="mt-1 text-xs text-pauta-escura">
          {ms < limites.min ? "Esse horário já passou ou está perto demais: escolha de daqui a 5 minutos em diante." : `Dá para agendar até ${quandoCurto(new Date(limites.max).toISOString())}.`}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" disabled={indo || fora} onClick={() => iso && onConfirmar(iso)} className={PRIMARIO}>
          {indo ? "Agendando…" : iso && !fora ? rotulo(iso) : "Agendar"}
        </button>
        <button type="button" disabled={indo} onClick={onVoltar} className={SECUNDARIO}>
          Voltar
        </button>
      </div>
    </div>
  );
}

/**
 * Publicar o MP4 como Reels pela conta conectada, com as mesmas checagens da Rodada 5: o que bloqueia aparece com a
 * explicação e o botão não sai. Publicar agora e agendar pedem confirmação; o agendar abre com o horário do calendário
 * marcado. Agendado: "Mudar horário" e "Cancelar agendamento".
 */
export function PublicarReels({
  legendaInicial,
  acoes,
  esperarVideo,
  duracaoS,
}: {
  legendaInicial: string;
  /** Duração do vídeo final, em segundos: acima de 3 min, avisa que o Reels não chega em quem não segue. */
  duracaoS?: number;
  acoes: Pick<AcoesVideo, "checar" | "publicar" | "cancelarAgendamento" | "reagendar">;
  /** O MP4 da versão atual ainda está saindo: publicar espera por ele antes (a tela acompanha o render). */
  esperarVideo?: () => Promise<void>;
}) {
  const [terminando, setTerminando] = useState(false);
  const [checagem, setChecagem] = useState<ChecagemReels | null>(null);
  const [erroChecar, setErroChecar] = useState("");
  const [legenda, setLegenda] = useState(legendaInicial);
  const [modo, setModo] = useState<"nada" | "confirmar" | "agendar" | "mudar" | "cancelar">("nada");
  const confirmar = modo === "confirmar";
  const setConfirmar = (v: boolean) => setModo(v ? "confirmar" : "nada");
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const [publicacao, setPublicacao] = useState<Publicacao | null>(null);

  // Confere com a legenda da tela (espera a pessoa parar de digitar). A primeira leitura traz a publicação que já
  // existe (agendada ou publicada): o cartão abre no estado dela.
  const primeira = useRef(true);
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(
      () =>
        acoes.checar(legenda).then(
          (c) => {
            if (!vivo) return;
            setChecagem(c);
            setErroChecar("");
            if (primeira.current && c.publicacao && c.publicacao.estado !== "cancelado") setPublicacao(c.publicacao);
            primeira.current = false;
          },
          (e: unknown) => vivo && setErroChecar(mensagemDoPublicar(e, "instagram")),
        ),
      primeira.current ? 0 : 800,
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [acoes, legenda]);

  async function fazer(acao: () => Promise<void>) {
    setIndo(true);
    setErro("");
    try {
      await acao();
      setModo("nada");
    } catch (e) {
      setErro(
        e instanceof ErroConta && e.codigo === "nao_agendado"
          ? "Este Reels não está mais agendado: ele já saiu ou foi cancelado. Confira no seu Instagram."
          : e instanceof ErroConta && e.codigo === "horario_invalido"
            ? e.message || "Esse horário não dá. Escolha outro dia ou hora."
            : mensagemDoPublicar(e, "instagram"),
      );
    } finally {
      setIndo(false);
    }
  }
  const publicar = (quando: string | null) =>
    fazer(async () => {
      if (esperarVideo) {
        setTerminando(true);
        try {
          await esperarVideo();
        } finally {
          setTerminando(false);
        }
      }
      setPublicacao(await acoes.publicar({ legenda: legenda.trim(), quando }));
    });

  if (publicacao && publicacao.estado === "agendado" && publicacao.agendado_para) {
    const agendada = publicacao;
    return (
      <div className="rounded-2xl bg-aprovado/10 px-4 py-3 text-sm text-tinta">
        <p role="status">
          <strong className="font-semibold">Reels agendado</strong> para {quandoCurto(agendada.agendado_para!)}.
        </p>
        {erro && (
          <p role="alert" className="mt-1.5 text-sm text-pauta-escura">
            {erro}
          </p>
        )}
        {modo === "mudar" ? (
          <EscolherHorario
            sugerido={agendada.agendado_para}
            doCalendario={false}
            rotulo={(q) => `Mudar para ${quandoCurto(q)}`}
            indo={indo}
            onConfirmar={(q) => void fazer(async () => setPublicacao(await acoes.reagendar(agendada, q, legenda.trim())))}
            onVoltar={() => setModo("nada")}
          />
        ) : modo === "cancelar" ? (
          <div role="group" aria-label="Cancelar o agendamento?" className="mt-2.5 rounded-2xl border border-pauta/40 bg-white p-3">
            <p className="text-sm font-semibold">Cancelar o agendamento? O Reels não sai.</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={indo}
                onClick={() =>
                  void fazer(async () => {
                    await acoes.cancelarAgendamento(agendada);
                    setPublicacao(null);
                  })
                }
                className={SECUNDARIO}
              >
                {indo ? "Cancelando…" : "Sim, cancelar"}
              </button>
              <button type="button" disabled={indo} onClick={() => setModo("nada")} className={`${BOTAO} bg-tinta text-papel hover:bg-tinta-2`}>
                Manter
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-1 flex flex-wrap gap-x-5">
            <button type="button" onClick={() => setModo("mudar")} className={LINK}>
              Mudar horário
            </button>
            <button type="button" onClick={() => setModo("cancelar")} className={LINK}>
              Cancelar agendamento
            </button>
          </p>
        )}
      </div>
    );
  }

  if (publicacao && publicacao.estado !== "falhou")
    return (
      <div role="status" className="rounded-2xl bg-aprovado/10 px-4 py-3 text-sm text-tinta">
        {publicacao.estado === "publicado" ? (
          <p>
            <strong className="font-semibold">Publicado como Reels.</strong>{" "}
            {publicacao.link && (
              <a href={publicacao.link} target="_blank" rel="noopener noreferrer" className="font-semibold underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta">
                Ver no Instagram
              </a>
            )}
          </p>
        ) : (
          <p>Publicando no Instagram. Leva alguns minutos para o Reels aparecer no seu perfil.</p>
        )}
      </div>
    );

  // Enquanto o MP4 sai, o "Gere o vídeo final" da checagem não vale: o Publicar espera por ele.
  const esperaMp4 = (p: { codigo: string; mensagem: string }) => !!esperarVideo && (p.codigo === "sem_mp4" || (p.codigo === "sem_arte" && /gere o v[ií]deo final/i.test(p.mensagem)));
  const bloqueios = checagem?.problemas.filter((p) => p.bloqueia && !esperaMp4(p)) ?? [];
  const avisos = checagem?.problemas.filter((p) => !p.bloqueia) ?? [];
  const limite = LIMITE_LEGENDA.instagram;
  const pode = !!checagem && !bloqueios.length && !!legenda.trim() && legenda.length <= limite;

  return (
    <div className="rounded-2xl border border-tinta/10 bg-white p-4">
      <h4 className="font-display text-base font-semibold text-tinta">Publicar como Reels</h4>
      {checagem?.conta && <p className="mt-0.5 text-xs text-tinta-3">Vai para {checagem.conta.nome}, no Instagram.</p>}
      {avisoDeDuracao(duracaoS) && <p className="mt-3 rounded-xl border border-pauta/30 bg-pauta/5 px-3 py-2 text-sm leading-relaxed text-tinta-2">{avisoDeDuracao(duracaoS)}</p>}

      <label className="mt-3 block text-xs font-medium text-tinta-3">
        Legenda do Reels
        <textarea rows={4} value={legenda} maxLength={limite} onChange={(e) => setLegenda(e.target.value)} className={`${CAMPO} mt-1`} />
      </label>
      <p className="mt-1 text-right font-mono text-[11px] tabular-nums text-tinta-3">
        {legenda.length}/{limite}
      </p>

      {!checagem && !erroChecar && <p className="mt-2 text-xs text-tinta-3">Conferindo antes de publicar…</p>}
      {erroChecar && <p className="mt-2 text-sm text-pauta-escura">{erroChecar}</p>}
      {[...bloqueios, ...avisos].length > 0 && (
        <ul className="mt-2 space-y-1 text-xs leading-relaxed">
          {bloqueios.map((p) => (
            <li key={p.codigo} className="text-pauta-escura">
              {p.mensagem}
            </li>
          ))}
          {avisos.map((p) => (
            <li key={p.codigo} className="text-tinta-2">
              {p.mensagem}
            </li>
          ))}
        </ul>
      )}

      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
      {terminando && (
        <p role="status" className="mt-2 flex items-center gap-2 text-sm text-tinta">
          <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
          Terminando o vídeo… ele sai assim que ficar pronto.
        </p>
      )}

      {modo === "agendar" ? (
        <EscolherHorario
          sugerido={checagem?.sugestao_horario ?? null}
          calendario={checagem?.calendario_horario}
          doCalendario={checagem?.sugestao_fonte === "calendario"}
          rotulo={(q) => `Agendar para ${quandoCurto(q)}`}
          indo={indo}
          onConfirmar={(q) => void publicar(q)}
          onVoltar={() => setModo("nada")}
        />
      ) : confirmar ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="basis-full text-sm text-tinta">Publicar agora no Instagram? Ele sai no seu perfil em seguida.</p>
          <button type="button" disabled={indo} onClick={() => void publicar(null)} className={PRIMARIO}>
            {indo ? "Publicando…" : "Publicar agora"}
          </button>
          <button type="button" disabled={indo} onClick={() => setConfirmar(false)} className={SECUNDARIO}>
            Voltar
          </button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!pode || indo} onClick={() => setConfirmar(true)} className={PRIMARIO}>
            {publicacao?.estado === "falhou" ? "Tentar publicar de novo" : "Publicar agora"}
          </button>
          <button type="button" disabled={!pode || indo} onClick={() => setModo("agendar")} className={SECUNDARIO}>
            Agendar
          </button>
        </div>
      )}
      {publicacao?.estado === "falhou" && publicacao.motivo && <p className="mt-2 text-xs text-pauta-escura">Não publicou: {publicacao.motivo}</p>}
    </div>
  );
}
