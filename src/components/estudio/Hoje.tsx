"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import type { EscolhaRecusa } from "@/lib/client/aprendizado";
import { urlArte, type Personalizacao } from "@/lib/client/artes";
import type { Analise, PostGerado } from "@/lib/types";
import type { Aba } from "./abas";
import { MotivosRecusa } from "./MotivosRecusa";
import { PostCard } from "./PostCard";
import { NOMES_REDE, NOMES_REDE_VIDEO, diaCurto } from "./rotulos";
import type { Escolha, Feedback } from "./useFeedback";

gsap.registerPlugin(useGSAP);

/** Como o próximo cartão entra: de baixo (o seguinte da fila) ou de volta pelo lado de onde saiu (desfazer). */
type Entrada = "proximo" | "volta-direita" | "volta-esquerda";

const semMovimento = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function hojeIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Posts na ordem do calendário (data e horário): primeiro os de hoje em diante, do mais próximo ao mais distante;
 * depois os de datas que já passaram; post sem data vai para o fim, na ordem da pauta.
 */
export function filaDePosts(analise: Analise, hoje = hojeIso()): PostGerado[] {
  const quando = new Map(analise.calendario.map((c) => [c.post_id, c]));
  const grupo = (d?: string) => (!d ? 2 : d >= hoje ? 0 : 1);
  return analise.posts
    .map((p, i) => {
      const c = quando.get(p.id);
      return { p, i, g: grupo(c?.data), q: c ? `${c.data} ${c.horario}` : "" };
    })
    .sort((a, b) => a.g - b.g || a.q.localeCompare(b.q) || a.i - b.i)
    .map((x) => x.p);
}

/**
 * Aba "Hoje": só o post do dia, o próximo pendente pela data do calendário.
 * Aprovar ou recusar passa para o seguinte. Quando não sobra nenhum, aponta para o calendário.
 */
export function Hoje({
  analise,
  fb,
  pers,
  onPers,
  onBaixar,
  onAba,
  jurado = false,
}: {
  analise: Analise;
  fb: Feedback;
  pers: Record<string, Personalizacao>;
  onPers: (id: string, p: Personalizacao) => void;
  onBaixar: (url: string, nome: string) => void | Promise<void>;
  onAba: (aba: Aba, ancora?: string) => void;
  /**
   * Demo de jurado: o post aparece inteiro na primeira tela, junto com Recusar e Aprovar (a arte é dimensionada
   * pela altura livre), sem o título e a agenda em cima; e os dois botões pulsam para guiar quem nunca viu o app.
   */
  jurado?: boolean;
}) {
  const [ultimo, setUltimo] = useState<{ post: PostGerado; escolha: Escolha } | null>(null);
  // Com a conta, Recusar abre os chips de motivo na barra de baixo; guarda de qual post, para fechar quando ele muda.
  const [recusando, setRecusando] = useState<string | null>(null);
  const cartao = useRef<HTMLDivElement>(null);
  // Topo da aba: depois de decidir, a tela volta para cá, com o aviso e o desfazer à vista.
  const topo = useRef<HTMLDivElement>(null);
  // Enquanto o cartão sai, um segundo clique não decide o próximo às cegas.
  const saindo = useRef(false);
  // O pulso dos botões para enquanto o cartão sai e volta (com atraso no CSS) quando o próximo chega.
  const [emMovimento, setEmMovimento] = useState(false);
  const entrada = useRef<Entrada | null>(null);
  const fila = filaDePosts(analise);
  const decididos = fila.filter((p) => fb.decisoes[p.id]).length;
  // O calendário final pode chegar depois do painel abrir e reordenar a fila: o post na tela fica o mesmo
  // enquanto não for decidido, em vez de trocar sozinho debaixo do dedo do founder.
  const [emFoco, setEmFoco] = useState<string | null>(null);
  const atual = fila.find((p) => p.id === emFoco && !fb.decisoes[p.id]) ?? fila.find((p) => !fb.decisoes[p.id]);
  if ((atual?.id ?? null) !== emFoco) setEmFoco(atual?.id ?? null);
  const indice = atual ? analise.posts.indexOf(atual) : -1;
  const agenda = atual ? analise.calendario.find((c) => c.post_id === atual.id) : undefined;
  // O post em foco fica na tela quando o calendário final chega depois; se ele não for mais o mais próximo, o título
  // diz a data dele e oferece ir ao mais próximo, em vez de chamá-lo de "Próximo post".
  const maisProximo = fila.find((p) => !fb.decisoes[p.id]);
  const agendaMaisProxima = maisProximo && maisProximo.id !== atual?.id ? analise.calendario.find((c) => c.post_id === maisProximo.id) : undefined;
  const roteiros = analise.roteiros ?? [];
  const videosPendentes = roteiros.filter((r) => !fb.videos[r.id]?.decisao).length;

  // Vídeo marcado para hoje ou, se não houver, para o mesmo dia do post em foco.
  const hoje = hojeIso();
  const videoHoje = roteiros.find((r) => r.agenda?.data === hoje);
  const video = videoHoje ?? (agenda ? roteiros.find((r) => r.agenda?.data === agenda.data) : undefined);

  // As artes dos próximos da fila já vêm baixadas: o cartão que entra não aparece em branco.
  const proximas = fila
    .filter((p) => !fb.decisoes[p.id] && p !== atual)
    .slice(0, 2)
    .map((p) => urlArte(analise, p, { ...(pers[p.id] ?? {}), slide: 0, tamanho: "feed" }))
    .join(" ");
  useEffect(() => {
    if (!proximas) return;
    for (const url of proximas.split(" ")) new Image().src = url;
  }, [proximas]);

  function voltarAoTopo() {
    const el = topo.current;
    if (!el || el.getBoundingClientRect().top >= 0) return;
    el.scrollIntoView({ block: "start", behavior: semMovimento() ? "auto" : "smooth" });
  }

  // O cartão que chega (próximo da fila ou o que voltou no desfazer) entra animado. Sem pedido de entrada, fica parado.
  useGSAP(
    () => {
      const el = cartao.current;
      const tipo = entrada.current;
      entrada.current = null;
      // O próximo post entra do começo: sem isso ele aparece já rolado até o meio e o desfazer fica fora da tela.
      if (tipo === "proximo") voltarAoTopo();
      if (!el) return;
      if (!tipo || semMovimento()) {
        gsap.set(el, { clearProps: "transform,opacity" });
        return;
      }
      const de =
        tipo === "proximo"
          ? { x: 0, y: 28, rotation: 0, scale: 0.94, opacity: 0 }
          : { x: (tipo === "volta-direita" ? 1 : -1) * Math.min(window.innerWidth, 640), y: 0, rotation: tipo === "volta-direita" ? 14 : -14, scale: 1, opacity: 0 };
      gsap.fromTo(el, de, { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, duration: 0.5, ease: "power3.out", clearProps: "transform,opacity" });
    },
    { dependencies: [atual?.id] },
  );

  /** Aprovar sai deslizando para a direita; recusar, para a esquerda. A decisão vale quando o cartão some. */
  function decidir(p: PostGerado, escolha: Escolha, recusa?: EscolhaRecusa) {
    if (saindo.current) return;
    setRecusando(null);
    const confirmar = () => {
      saindo.current = false;
      setEmMovimento(false);
      entrada.current = "proximo";
      fb.decidir(p, escolha, recusa);
      setUltimo({ post: p, escolha });
    };
    const el = cartao.current;
    if (!el || semMovimento()) {
      confirmar();
      return;
    }
    saindo.current = true;
    setEmMovimento(true);
    const lado = escolha === "aprovado" ? 1 : -1;
    gsap.killTweensOf(el);
    gsap.to(el, {
      x: lado * Math.min(window.innerWidth, 640),
      y: 16,
      rotation: lado * 14,
      opacity: 0,
      duration: 0.42,
      ease: "power2.in",
      transformOrigin: "50% 100%",
      onComplete: confirmar,
    });
  }

  function desfazer() {
    if (!ultimo || saindo.current) return;
    entrada.current = ultimo.escolha === "aprovado" ? "volta-direita" : "volta-esquerda";
    setEmFoco(ultimo.post.id);
    fb.decidir(ultimo.post, null);
    setUltimo(null);
  }

  const progresso = fila.length > 0 && (
    <div className="flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-tinta/10" aria-hidden="true">
        <div className="h-full rounded-full bg-aprovado transition-[width] duration-500 ease-out" style={{ width: `${(decididos / fila.length) * 100}%` }} />
      </div>
      <p className="shrink-0 text-xs font-medium tabular-nums text-tinta-2" aria-live="polite">
        {decididos} de {fila.length} decididos
      </p>
    </div>
  );

  const aviso = ultimo && (
    <p className="mt-3 flex items-center justify-center gap-2 text-sm text-tinta-2" role="status">
      <span className={ultimo.escolha === "aprovado" ? "font-semibold text-aprovado" : ""}>{ultimo.escolha === "aprovado" ? "Aprovado" : "Recusado"}.</span>
      <span className="line-clamp-1 max-w-[14rem] text-tinta-3">{ultimo.post.gancho}</span>
      <button
        type="button"
        onClick={desfazer}
        className="-my-3 inline-flex min-h-11 shrink-0 items-center px-1 font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        desfazer
      </button>
      {atual && (
        <span className="sr-only">
          Próximo: post de {agenda ? (agenda.data === hoje ? "hoje" : diaCurto(agenda.data)) : NOMES_REDE[atual.rede_principal]}.
        </span>
      )}
    </p>
  );

  if (!fb.carregado) {
    return (
      <div className={jurado ? "jurado-hoje w-full px-4 pt-3" : "mx-auto w-full max-w-lg px-4 pt-6"}>
        <div className={jurado ? "jurado-coluna mt-[2.25rem]" : ""}>
          <div className="aspect-[4/5] w-full animate-pulse rounded-3xl bg-papel-2" role="status" aria-label="Carregando o post do dia" />
        </div>
      </div>
    );
  }

  if (!atual) {
    return (
      <div ref={topo} className="scroll-mt-20 md:scroll-mt-24 mx-auto w-full max-w-lg px-4 pt-8">
        {progresso}
        <div className="mt-8 rounded-3xl border border-tinta/10 bg-white px-6 py-10 text-center" style={{ animation: "subir .6s both" }}>
          <p className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-aprovado/10 text-xl text-aprovado" aria-hidden="true">
            ✓
          </p>
          <h2 className="mt-4 font-display text-2xl font-semibold tracking-[-0.02em]">{fila.length ? "Tudo decidido por hoje" : "Esta pauta só tem vídeos"}</h2>
          <p className="mx-auto mt-2 max-w-xs text-tinta-2">
            {fila.length
              ? `${Object.values(fb.decisoes).filter((d) => d === "aprovado").length} de ${fila.length} posts aprovados. Veja quando postar cada um no calendário.`
              : "Os roteiros estão no calendário."}
            {videosPendentes > 0 && ` Falta decidir ${videosPendentes === 1 ? "1 vídeo" : `${videosPendentes} vídeos`}.`}
          </p>
          <button
            type="button"
            onClick={() => onAba("calendario")}
            className="tocavel mt-6 inline-flex h-12 items-center rounded-full bg-tinta px-6 font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Ver o calendário
          </button>
        </div>
        {aviso}
      </div>
    );
  }

  const botoes = (
    // Aprovar e Recusar fixos embaixo (no celular, logo acima das abas), para decidir sem rolar até o fim do card.
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-tinta/10 bg-papel/95 px-4 py-2.5 backdrop-blur-md lg:bottom-0 lg:py-3">
      {recusando === atual.id ? (
        <MotivosRecusa solto className="mx-auto max-w-lg" onCancelar={() => setRecusando(null)} onRecusar={(r) => decidir(atual, "pulado", r)} />
      ) : (
        <div className="mx-auto grid max-w-lg grid-cols-2 gap-3">
          <button
            type="button"
            data-recusar
            onClick={() => (fb.aprender ? setRecusando(atual.id) : decidir(atual, "pulado"))}
            className={`tocavel h-12 rounded-full border border-tinta/20 bg-white text-base font-semibold text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${jurado && !emMovimento ? "pulsar" : ""}`}
          >
            Recusar
          </button>
          <button
            type="button"
            onClick={() => decidir(atual, "aprovado")}
            className={`tocavel h-12 rounded-full bg-tinta text-base font-semibold text-papel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${jurado && !emMovimento ? "pulsar pulsar-forte" : ""}`}
          >
            Aprovar
          </button>
        </div>
      )}
    </div>
  );

  if (jurado) {
    const posicao = fila.indexOf(atual) + 1;
    return (
      // overflow-x-clip: o cartão que sai de lado não abre rolagem horizontal.
      <div className="jurado-hoje w-full overflow-x-clip">
        <div ref={topo} className="scroll-mt-20 md:scroll-mt-24 w-full px-4 pb-20 pt-3">
          {/* Uma linha só em cima da arte: número do post, progresso fininho e o desfazer da última decisão. */}
          <div className="jurado-coluna flex h-4 items-center gap-3 text-xs tabular-nums text-tinta-2">
            <p className="shrink-0 font-semibold text-tinta">
              Post {posicao} de {fila.length}
            </p>
            {/* Diz logo de cara o formato: carrossel (com quantas lâminas) ou post estático. */}
            <span className="-my-1 shrink-0 rounded-full bg-tinta px-2 py-0.5 text-[0.7rem] font-semibold text-papel">
              {(atual.imagens?.length ?? 0) > 1 ? `Carrossel · ${atual.imagens!.length} lâminas` : "Post estático"}
            </span>
            <div className="h-1 flex-1 overflow-hidden rounded-full bg-tinta/10" aria-hidden="true">
              <div className="h-full rounded-full bg-aprovado transition-[width] duration-500 ease-out" style={{ width: `${(decididos / fila.length) * 100}%` }} />
            </div>
            <p className="shrink-0 font-medium" aria-live="polite">
              {decididos} de {fila.length} decididos
            </p>
            {ultimo && (
              <button
                type="button"
                onClick={desfazer}
                className="-my-1 shrink-0 rounded-full py-1 font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                desfazer
              </button>
            )}
            {ultimo && (
              <span className="sr-only" role="status">
                {ultimo.escolha === "aprovado" ? "Aprovado" : "Recusado"}: {ultimo.post.gancho}
              </span>
            )}
          </div>
          <div ref={cartao} className="jurado-coluna mt-2">
            <PostCard
              key={atual.id}
              foco
              compacto
              analise={analise}
              post={atual}
              indice={indice}
              pers={pers[atual.id] ?? {}}
              onPers={(x) => onPers(atual.id, x)}
              onBaixar={onBaixar}
              agenda={agenda}
            />
          </div>
          {botoes}
        </div>
      </div>
    );
  }

  return (
    // overflow-x-clip: o cartão que sai de lado não abre rolagem horizontal.
    <div className="w-full overflow-x-clip">
      <div ref={topo} className="scroll-mt-20 md:scroll-mt-24 mx-auto w-full max-w-lg px-4 pb-20 pt-6">
        {progresso}
        <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="font-display text-2xl font-semibold tracking-[-0.02em]">
            {!agenda || agenda.data === hoje ? "Post do dia" : agendaMaisProxima ? `Post de ${diaCurto(agenda.data)}` : "Próximo post"}
          </h2>
          <p className="text-sm tabular-nums text-tinta-2">
            {agenda ? (
              <>
                {agenda.data === hoje ? "hoje" : diaCurto(agenda.data)} às {agenda.horario} · {NOMES_REDE[agenda.rede] ?? agenda.rede}
              </>
            ) : (
              NOMES_REDE[atual.rede_principal]
            )}
          </p>
        </div>
        {agendaMaisProxima && maisProximo && (
          <p className="mt-1 text-sm text-tinta-2">
            O mais próximo é o de {agendaMaisProxima.data === hoje ? "hoje" : diaCurto(agendaMaisProxima.data)}.{" "}
            <button
              type="button"
              onClick={() => setEmFoco(maisProximo.id)}
              className="inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              Ver esse primeiro
            </button>
          </p>
        )}
        {video && (
          <button
            type="button"
            onClick={() => onAba("calendario", `video-${video.id}`)}
            className="tocavel mt-3 flex w-full items-center gap-2 rounded-2xl border border-pauta/30 bg-pauta/5 px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            <span className="shrink-0 font-semibold text-pauta-escura">{video === videoHoje ? "Hoje também:" : "No mesmo dia:"}</span>
            <span className="min-w-0 flex-1 truncate text-tinta">
              gravar {video.titulo}
              <span className="text-tinta-3">
                {" "}
                · {NOMES_REDE_VIDEO[video.rede] ?? video.rede} · {video.agenda!.horario}
              </span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-tinta-3">
              ›
            </span>
          </button>
        )}
        {aviso}
        <div ref={cartao} className="mt-4">
          <PostCard
            key={atual.id}
            foco
            analise={analise}
            post={atual}
            indice={indice}
            pers={pers[atual.id] ?? {}}
            onPers={(x) => onPers(atual.id, x)}
            onBaixar={onBaixar}
            agenda={agenda}
            onEdicao={(e) => fb.editar(atual, e)}
            podeAjustar={fb.aprender}
          />
        </div>

        {botoes}
      </div>
    </div>
  );
}
