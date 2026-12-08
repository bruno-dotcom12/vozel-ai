"use client";

import { createPortal } from "react-dom";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useFocoPreso } from "../tela-cheia";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { EdicaoVideo, Transcricao, VideoDetalhe, VideoEnvio } from "@/lib/video/contrato";
import { ErroConta } from "@/lib/client/conta";
import { cancelarAgendamento, type Publicacao } from "@/lib/client/publicar";
import type { TipoContaRedes } from "@/lib/video/musicas-apps";
import { videoMusicaAppsNaTela, ajustarVideo, pedirAmostra, reagendarPublicacao, textoDoPedido, type ChecagemReels, checarReels, lerVideo, linkDeBaixar, publicarReels, renderizar, salvarEdicao } from "@/lib/client/video";
import { BOTAO_SECUNDARIO } from "../Partes";
import { EnviarVideo } from "./EnviarVideo";
import { VIDEO_EXEMPLO } from "./exemplo";
import { ajusteDeExemplo } from "./exemplo-ajuste";
import { Previa } from "./Previa";
import { TelaVideo, type AcoesVideo } from "./TelaVideo";

type Pronto = VideoDetalhe & { edicao: EdicaoVideo; transcricao: Transcricao };
type Fase =
  | { tipo: "abrindo" }
  | { tipo: "enviar" }
  | { tipo: "processando"; video: VideoEnvio }
  | { tipo: "editar"; detalhe: Pronto; acoes: AcoesVideo; exemplo?: boolean };

const ESPERA_MS = 3000;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const temEdicao = (d: VideoDetalhe): d is Pronto => !!d.edicao && !!d.transcricao;
const editar = (d: Pronto): Fase => ({ tipo: "editar", detalhe: d, acoes: acoesDoServidor(d.video.id) });

// O último vídeo enviado para cada roteiro: reabrir o roteiro volta para a edição dele.
const chaveDoRoteiro = (id: string) => `vozel:video-do-roteiro:${id}`;
function lembrar(roteiroId: string, videoId: string | null) {
  try {
    if (videoId) localStorage.setItem(chaveDoRoteiro(roteiroId), videoId);
    else localStorage.removeItem(chaveDoRoteiro(roteiroId));
  } catch {
    /* sem armazenamento: reabre no envio */
  }
}
function lembrado(roteiroId: string): string | null {
  try {
    return localStorage.getItem(chaveDoRoteiro(roteiroId));
  } catch {
    return null;
  }
}

/** Ações de verdade: rotas de /api/conta/videos/{id}. Gerar pede o render e acompanha até o MP4 sair. */
export function acoesDoServidor(id: string): AcoesVideo {
  return {
    salvar: (e) => salvarEdicao(id, e),
    recarregar: () => lerVideo(id),
    gerar: async () => {
      await renderizar(id);
      const limite = Date.now() + 5 * 60_000;
      while (Date.now() < limite) {
        await esperar(ESPERA_MS);
        const d = await lerVideo(id);
        if (d.video.estado === "renderizado" && d.mp4_url) return d.mp4_url;
        if (d.video.estado === "erro") throw new ErroConta(500, "render", d.video.erro || "O vídeo não saiu desta vez. Tente gerar de novo.");
      }
      throw new ErroConta(504, "render", "O vídeo está demorando mais que o normal. Tente gerar de novo em alguns minutos.");
    },
    amostra: async () => {
      let a = (await pedirAmostra(id)).amostra;
      const limite = Date.now() + 2 * 60_000;
      while (Date.now() < limite) {
        if (a?.url && a.atual) return a.url;
        if (a?.erro) throw new ErroConta(500, "amostra", a.erro);
        await esperar(ESPERA_MS);
        a = (await lerVideo(id)).amostra ?? null;
      }
      throw new ErroConta(504, "amostra", "A amostra está demorando. Tente de novo em alguns minutos.");
    },
    checar: (legenda) => checarReels(id, legenda),
    publicar: (p) => publicarReels(id, p),
    cancelarAgendamento: (p) => cancelarAgendamento(p.id),
    reagendar: (p, quando) => reagendarPublicacao(p.id, quando),
    baixar: linkDeBaixar(id),
    ajustar: (pedido, edicao) => ajustarVideo(id, pedido, edicao.versao),
  };
}

function amanhaAs(h: number, m: number) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

/** O horário do calendário do roteiro ("2026-10-07" + "19:00"), como o servidor sugere; sem agenda, null. */
export function horarioDoCalendario(agenda: RoteiroVideo["agenda"] | undefined): string | null {
  if (!agenda?.data || !agenda.horario) return null;
  const d = new Date(`${agenda.data.slice(0, 10)}T${agenda.horario.slice(0, 5)}:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Sugestão do exemplo como a checagem do servidor: o calendário quando ainda está pela frente; senão, amanhã 18h30. */
function sugestaoDoExemplo(calendario: string | null): Pick<ChecagemReels, "sugestao_horario" | "sugestao_fonte" | "calendario_horario"> {
  const pelaFrente = !!calendario && new Date(calendario).getTime() > Date.now() + 5 * 60_000;
  return { sugestao_horario: pelaFrente ? calendario : amanhaAs(18, 30), sugestao_fonte: pelaFrente ? "calendario" : "janela", calendario_horario: calendario };
}

/** Link do arquivo no próprio aparelho para a prévia (sem baixar nada). Navegador sem isso: sem prévia local. */
function linkLocal(arquivo: Blob): string | null {
  try {
    return URL.createObjectURL(arquivo);
  } catch {
    return null;
  }
}

/** O exemplo abre como o servidor novo: edição pronta e o MP4 saindo em segundo plano. */
/** Gancho provisório do exemplo (a primeira ideia); o da IA chega ~3 s depois, como no servidor com legenda primeiro. */
const GANCHO_PROVISORIO = "Seu paciente não some";
const EXEMPLO_RENDERIZANDO = {
  ...VIDEO_EXEMPLO,
  video: { ...VIDEO_EXEMPLO.video, estado: "pronto" as const, mp4_versao: null },
  edicao: { ...VIDEO_EXEMPLO.edicao!, gancho_tela: { ...VIDEO_EXEMPLO.edicao!.gancho_tela, texto: GANCHO_PROVISORIO } },
  gancho_pendente: true,
  capa_pendente: true,
} as Pronto;

/** Ações do exemplo: nada vai para o servidor; o MP4 é o vídeo de demonstração do site. */
export function acoesDeExemplo(agenda?: RoteiroVideo["agenda"]): AcoesVideo {
  const doCalendario = horarioDoCalendario(agenda);
  let versao = 1;
  // Legenda primeiro simulada: gancho e capa da IA ~3 s depois de abrir (vêm em gancho_ia); o MP4 só depois disso,
  // ~2,5 s depois da última versão salva.
  const abriu = Date.now();
  let mudou = Infinity;
  return {
    salvar: async (e) => {
      await esperar(250);
      versao += 1;
      mudou = Date.now();
      return { edicao: { ...e, versao }, transcricao: VIDEO_EXEMPLO.transcricao!, duracao_final_s: 0 };
    },
    recarregar: async () => {
      const iaPronta = Date.now() - abriu > 3000;
      const pronto = iaPronta && Date.now() - mudou > 2500;
      return {
        ...VIDEO_EXEMPLO,
        video: { ...VIDEO_EXEMPLO.video, estado: pronto ? "renderizado" : iaPronta && mudou !== Infinity ? "renderizando" : "pronto", mp4_versao: pronto ? versao : null },
        mp4_url: pronto ? "/video/demo-vertical.mp4" : null,
        gancho_pendente: !iaPronta,
        capa_pendente: !iaPronta,
        gancho_ia: iaPronta ? { texto: VIDEO_EXEMPLO.edicao!.gancho_tela.texto, capa_texto: VIDEO_EXEMPLO.edicao!.capa.texto } : null,
      };
    },
    ajustar: async (pedido, edicao) => {
      await esperar(900);
      return ajusteDeExemplo(textoDoPedido(pedido), edicao, VIDEO_EXEMPLO.transcricao!);
    },
    simularVoz: async () => {
      await esperar(600);
      return { texto: "legenda amarela e deixa com 30 segundos" };
    },
    gerar: async () => {
      await esperar(2400);
      return "/video/demo-vertical.mp4";
    },
    amostra: async () => {
      await esperar(1500);
      return "/video/demo-vertical.mp4";
    },
    checar: async (): Promise<ChecagemReels> => ({
      problemas: [],
      // Como o servidor: sugestão sempre dentro da janela; o calendário vai à parte, mesmo quando cai fora.
      ...sugestaoDoExemplo(doCalendario),
      conta: { id: "exemplo", nome: "@suaclinica" },
      peca: { legenda: "", laminas: 0 },
    }),
    publicar: async (p): Promise<Publicacao> => {
      await esperar(1200);
      return {
        id: "exemplo",
        post_id: "exemplo",
        rede: "instagram",
        estado: p.quando ? "agendado" : "publicado",
        agendado_para: p.quando ?? null,
        publicado_em: p.quando ? null : new Date().toISOString(),
        link: null,
        motivo: null,
      };
    },
    cancelarAgendamento: async () => {
      await esperar(500);
    },
    reagendar: async (p, quando) => {
      await esperar(700);
      return { ...p, agendado_para: quando };
    },
  };
}

const PASSOS: { estado: VideoEnvio["estado"]; rotulo: string }[] = [
  { estado: "enviando", rotulo: "Vídeo recebido" },
  { estado: "transcrevendo", rotulo: "Ouvindo a sua fala, palavra por palavra" },
  { estado: "editando", rotulo: "Cortando as pausas e pondo a legenda" },
];

/**
 * O vídeo de um roteiro, em tela cheia: envio da galeria, espera da transcrição e da edição automática, e a tela do
 * vídeo. Fechar não perde nada: o vídeo segue no servidor e reabre no mesmo ponto.
 */
export function VideoDoRoteiro({
  roteiro,
  postId,
  videoId,
  novo = false,
  onFechar,
  tipoConta,
}: {
  roteiro: Pick<RoteiroVideo, "id" | "titulo" | "legenda" | "agenda">;
  /** brand.tipo_conta (R22): decide quais músicas dos apps a tela do vídeo pode sugerir. */
  tipoConta?: TipoContaRedes;
  postId?: string;
  /** O vídeo deste roteiro que a conta já tem (da lista). Sem ele, o último lembrado neste aparelho. */
  videoId?: string | null;
  /** Começa um envio novo mesmo que já exista vídeo. */
  novo?: boolean;
  onFechar: () => void;
}) {
  const [abrir] = useState(() => (novo ? null : (videoId ?? lembrado(roteiro.id))));
  const [fase, setFase] = useState<Fase>(() => (abrir ? { tipo: "abrindo" } : { tipo: "enviar" }));
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [local, setLocal] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const mostrarExemplo = process.env.NODE_ENV !== "production";

  // Tela cheia: sem rolar a página por trás, Esc fecha e o foco volta para quem abriu.
  // No meio do envio, fechar pergunta antes (o envio para; continua depois escolhendo o mesmo vídeo).
  // Ref (e não estado): o clique em Fechar logo depois de o envio começar já vê que está subindo.
  const enviando = useRef(false);
  const [confirmarFechar, setConfirmarFechar] = useState(false);
  const pedirFechar = () => (enviando.current ? setConfirmarFechar(true) : onFechar());
  const fechar = useEffectEvent(pedirFechar);
  const raiz = useRef<HTMLDivElement>(null);
  useFocoPreso(raiz);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    titulo.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && fechar();
    window.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", tecla);
      antes?.focus?.();
    };
  }, []);

  useEffect(() => () => void (local && URL.revokeObjectURL(local)), [local]);

  // Reabrir: o vídeo lembrado deste roteiro, no ponto em que está.
  useEffect(() => {
    if (fase.tipo !== "abrindo" || !abrir) return;
    lerVideo(abrir).then(
      (d) => {
        // Render com erro guarda a edição: volta ao editor, com "Gerar de novo".
        if (d.video.estado === "erro" && temEdicao(d)) setFase(editar(d));
        else if (d.video.estado === "erro" || d.video.estado === "enviando") {
          if (d.video.estado === "erro") setErro(d.video.erro || "Este vídeo não deu certo. Envie de novo.");
          else setAviso(`O envio de ${d.video.nome} parou no meio. Escolha o mesmo vídeo para continuar de onde parou.`);
          setFase({ tipo: "enviar" });
        } else if (temEdicao(d) && !["transcrevendo", "editando"].includes(d.video.estado)) setFase(editar(d));
        else setFase({ tipo: "processando", video: d.video });
      },
      () => {
        lembrar(roteiro.id, null);
        setFase({ tipo: "enviar" });
      },
    );
  }, [fase.tipo, abrir, roteiro.id]);

  // Transcrição e edição automática: acompanha até a edição chegar.
  const processando = fase.tipo === "processando" ? fase.video.id : null;
  useEffect(() => {
    if (!processando) return;
    let vivo = true;
    (async () => {
      while (vivo) {
        await esperar(ESPERA_MS);
        if (!vivo) return;
        try {
          const d = await lerVideo(processando);
          if (!vivo) return;
          if (d.video.estado === "erro" && temEdicao(d)) return setFase(editar(d));
          if (d.video.estado === "erro") {
            setErro(d.video.erro || "Não deu para preparar este vídeo. Envie de novo.");
            lembrar(roteiro.id, null);
            return setFase({ tipo: "enviar" });
          }
          if (temEdicao(d) && !["transcrevendo", "editando"].includes(d.video.estado)) return setFase(editar(d));
          setFase({ tipo: "processando", video: d.video });
        } catch {
          /* rede instável: tenta na próxima volta */
        }
      }
    })();
    return () => {
      vivo = false;
    };
  }, [processando, roteiro.id]);

  // Portal no body: o cartão tem animação com transform, que prenderia o `fixed` dentro dele.
  return createPortal(
    <div ref={raiz} role="dialog" aria-modal="true" aria-labelledby="video-titulo" className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-papel">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-3 sm:px-6">
        <header className="flex items-start justify-between gap-3 border-b border-tinta/10 pb-3">
          <div className="min-w-0">
            <h2 id="video-titulo" ref={titulo} tabIndex={-1} className="font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-tinta focus:outline-none">
              Seu vídeo
            </h2>
            <p className="truncate text-xs text-tinta-3">{roteiro.titulo}</p>
          </div>
          <button type="button" onClick={pedirFechar} className={`${BOTAO_SECUNDARIO} shrink-0 gap-1.5`}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth={2.2} strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
            Fechar
          </button>
        </header>
        {confirmarFechar && (
          <div role="alertdialog" aria-label="Fechar no meio do envio?" className="mt-3 rounded-2xl border border-pauta/40 bg-pauta/5 p-3">
            <p className="text-sm font-semibold text-tinta">Se fechar agora, o envio para.</p>
            <p className="mt-0.5 text-xs leading-relaxed text-tinta-2">Dá para continuar depois de onde parou, escolhendo o mesmo vídeo. Fechar mesmo assim?</p>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:max-w-sm">
              <button type="button" onClick={onFechar} className={BOTAO_SECUNDARIO}>
                Fechar mesmo assim
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmarFechar(false)}
                className="h-11 rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Continuar enviando
              </button>
            </div>
          </div>
        )}

        {fase.tipo === "editar" && fase.exemplo && (
          <p className="mt-3 rounded-2xl bg-limao/50 px-3 py-2 text-xs text-tinta">Vídeo de exemplo, de outro negócio: serve para ver a edição. Nada aqui vai para o servidor nem para o Instagram.</p>
        )}

        <div className="pt-4">
          {fase.tipo === "abrindo" && <p className="py-10 text-center text-sm text-tinta-3">Abrindo o seu vídeo…</p>}

          {fase.tipo === "enviar" && (
            <ComPrevia src={local}>
              {aviso && !erro && <p className="mx-auto mt-2 max-w-md rounded-2xl bg-papel-2/60 px-3 py-2 text-sm text-tinta-2">{aviso}</p>}
              {erro && (
                <p role="alert" className="mx-auto mt-2 max-w-md rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm text-tinta-2">
                  {erro}
                </p>
              )}
              <EnviarVideo
                onEnviando={(v) => {
                  enviando.current = v;
                  if (!v) setConfirmarFechar(false);
                }}
                roteiroId={roteiro.id}
                postId={postId}
                onEscolhido={(arquivo) => setLocal(arquivo ? linkLocal(arquivo) : null)}
                onEnviado={(video, arquivo) => {
                  setErro("");
                  setAviso("");
                  enviando.current = false;
                  lembrar(roteiro.id, video.id);
                  setLocal((atual) => atual ?? linkLocal(arquivo));
                  setFase({ tipo: "processando", video });
                }}
                onExemplo={mostrarExemplo ? () => setFase({ tipo: "editar", detalhe: EXEMPLO_RENDERIZANDO, acoes: acoesDeExemplo(roteiro.agenda), exemplo: true }) : undefined}
              />
            </ComPrevia>
          )}

          {fase.tipo === "processando" && (
            <ComPrevia src={local}>
              <Processando estado={fase.video.estado} />
            </ComPrevia>
          )}

          {fase.tipo === "editar" && (
            <TelaVideo
              detalhe={fase.detalhe}
              acoes={fase.acoes}
              legenda={roteiro.legenda}
              tituloRoteiro={roteiro.titulo}
              musica={videoMusicaAppsNaTela() ? { tipoConta } : undefined}
              src={local ?? fase.detalhe.original_url}
              // A emenda de trecho ainda não existe: regravar é mandar um vídeo novo, com o aviso do que mudar.
              onRegravar={
                fase.exemplo
                  ? undefined
                  : (avisoRegravar) => {
                      setErro("");
                      setAviso(avisoRegravar);
                      setLocal(null);
                      setFase({ tipo: "enviar" });
                    }
              }
            />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Edição provisória para a prévia antes da edição automática chegar: o vídeo inteiro, sem legenda nem gancho. */
function edicaoProvisoria(duracaoMs: number): EdicaoVideo {
  return {
    versao: 1,
    trechos: [{ ini_ms: 0, fim_ms: duracaoMs }],
    gancho_tela: { texto: "", ini_ms: 0, fim_ms: 3000 },
    legenda: { estilo: "destaque", cor_destaque: "#FFD43B", fonte: "Bricolage Grotesque", palavras_por_bloco: 3, correcoes: [] },
    duracao_alvo_s: 45,
    capa: { quadro_ms: 0, texto: "" },
    aparar: { inicio_ms: 0, fim_ms: duracaoMs },
  };
}
const SEM_FALA: Transcricao = { provedor: "whisper-1", idioma: "pt", palavras: [], texto: "" };

/**
 * O vídeo escolhido já na tela enquanto sobe e enquanto a edição automática roda (arquivo local, sem baixar nada):
 * a legenda e o gancho entram quando a edição chegar. Sem arquivo local (outro aparelho, recarregou), só o conteúdo.
 */
function ComPrevia({ src, children }: { src: string | null; children: React.ReactNode }) {
  const [duracaoMs, setDuracaoMs] = useState<number | null>(null);
  const edicao = useMemo(() => edicaoProvisoria(duracaoMs ?? 600_000), [duracaoMs]);
  // A mesma árvore com ou sem prévia: trocar o elemento de fora remontaria o envio (e ele pararia).
  return (
    <div className={src ? "lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-10" : ""}>
      {src && (
        <div className="sticky top-0 z-10 -mx-4 border-b border-tinta/10 bg-papel px-4 pb-2 pt-2 lg:top-6 lg:mx-0 lg:border-0 lg:p-0">
          <Previa src={src} edicao={edicao} transcricao={SEM_FALA} onDuracao={setDuracaoMs} classeQuadro="max-w-[calc(34svh*9/16)] lg:max-w-none" />
          <p className="mt-1 text-center text-xs text-tinta-3">A legenda e o gancho aparecem aqui quando a edição ficar pronta.</p>
        </div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Processando({ estado }: { estado: VideoEnvio["estado"] }) {
  const atual = Math.max(1, PASSOS.findIndex((p) => p.estado === estado));
  return (
    <div className="mx-auto max-w-md py-8">
      <ol className="space-y-4">
        {PASSOS.map((p, i) => {
          const feito = i < atual;
          const agora = i === atual;
          return (
            <li key={p.estado} className="flex items-center gap-3" aria-current={agora ? "step" : undefined}>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${feito ? "bg-aprovado text-white" : agora ? "bg-pauta text-white [animation:chamar_1.8s_ease-in-out_infinite]" : "bg-papel-2 text-tinta-3"}`}
              >
                {feito ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 fill-none stroke-current" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12.5 4.5 4.5L19 7.5" />
                  </svg>
                ) : (
                  i + 1
                )}
              </span>
              <span className={`text-sm ${agora ? "font-semibold text-tinta" : feito ? "text-tinta-2" : "text-tinta-3"}`}>{p.rotulo}</span>
            </li>
          );
        })}
      </ol>
      <p role="status" className="mt-6 text-sm leading-relaxed text-tinta-2">
        Leva uns 2 minutos para cada minuto de vídeo. Pode fechar: quando voltar a este roteiro, o vídeo estará aqui.
      </p>
    </div>
  );
}
