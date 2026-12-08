"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  DURACAO_ALVO_LIMITES_S,
  ESTILOS_LEGENDA,
  duracaoFinalMs,
  trechosFinais,
  type EdicaoResposta,
  type EdicaoVideo,
  type EstiloLegenda,
  type PublicarVideoPedido,
  type Transcricao,
  type VideoDetalhe,
} from "@/lib/video/contrato";
import { ErroConta } from "@/lib/client/conta";
import type { Publicacao } from "@/lib/client/publicar";
import { tempoLegivel, type ChecagemReels, type PedidoDeAjuste } from "@/lib/client/video";
import type { AjusteResposta, Operacao } from "@/lib/video/ajuste";
import { MAX_CARACTERES_CAPA, VISUAL_LEGENDA, linhasDaCapa } from "@/lib/video/estilos-legenda";
import { PRESETS_EDICAO } from "@/lib/video/estilos-edicao";
import { BOTAO_SECUNDARIO } from "../Partes";
import { EscolherReceita } from "./EscolherReceita";
import { TrilhaDoVideo } from "./TrilhaDoVideo";
import { trocarReceita, trocarTamanho } from "@/lib/video/legenda-escolha";
import { CapaPrevia, CameraDeExemplo, LegendaNaTela, Previa, type ControlePrevia } from "./Previa";
import { OQueMelhorar } from "./OQueMelhorar";
import { AjusteDoVideo } from "./AjusteDoVideo";
import { EscreverGancho, ganchoIncompleto, provaDoGancho } from "./EscreverGancho";
import { PublicarReels } from "./PublicarReels";
import { MusicaDoVideo } from "./MusicaDoVideo";
import { entradaDoEstilo, type EntradaMusica, type TipoContaRedes } from "@/lib/video/musicas-apps";
import { paraFinal, paraOriginal, palavrasDaLegenda, type PalavraDaLegenda } from "./linha-do-tempo";

/**
 * Legenda primeiro (Forja): a edição chega com a legenda e o gancho provisório; o gancho e a capa da IA vêm depois.
 * Se o founder não salvou nada, o servidor aplica (a versão sobe); se já salvou, manda em `gancho_ia` e a tela aplica.
 */
export type ComPendencias = VideoDetalhe & {
  gancho_pendente?: boolean;
  capa_pendente?: boolean;
  gancho_ia?: {
    texto: string;
    padrao?: EdicaoVideo["gancho_tela"]["padrao"];
    sugestoes?: EdicaoVideo["gancho_tela"]["sugestoes"];
    capa_texto?: string;
  } | null;
};

/** O que a tela pede ao servidor (ou ao exemplo). */
export interface AcoesVideo {
  salvar: (edicao: EdicaoVideo) => Promise<EdicaoResposta>;
  /** Relê o vídeo (depois de um 409: outra aba mexeu). */
  recarregar: () => Promise<VideoDetalhe>;
  /** Pede o MP4 e espera ficar pronto: devolve o link. */
  gerar: () => Promise<string>;
  /** Rodada 15: amostra de 10 s com o estilo de edição (gancho, ritmo, zoom, legenda); devolve o link. Sem ela, sem botão. */
  amostra?: () => Promise<string>;
  /** "Pedir ajuste": a proposta parte da edição salva (a tela salva o pendente antes); `edicao` é a da tela. */
  ajustar: (pedido: PedidoDeAjuste, edicao: EdicaoVideo) => Promise<AjusteResposta>;
  /** Tela de exemplo: a voz do "Pedir ajuste" grava, mas não sobe. */
  simularVoz?: (duracaoS: number) => Promise<{ texto: string }>;
  /** Checagem com a legenda da tela; `publicacao`: a que já existe para este vídeo (agendada, publicada...). */
  checar: (legenda?: string) => Promise<ChecagemReels>;
  publicar: (pedido: PublicarVideoPedido) => Promise<Publicacao>;
  /** Cancela o Reels agendado (o post agendado sai da rede). */
  cancelarAgendamento: (p: Publicacao) => Promise<void>;
  /** Muda o horário do Reels agendado. */
  reagendar: (p: Publicacao, quando: string, legenda: string) => Promise<Publicacao>;
  /** Link que baixa o MP4 com nome de arquivo (a rota da conta); sem ele, o link do próprio MP4. */
  baixar?: string;
}

const NOMES_ESTILO: Record<EstiloLegenda, string> = {
  destaque: "Palavra na cor",
  frase: "Frase limpa",
  caixa: "Caixa",
  salta: "Palavra que salta",
  discreta: "Discreta",
};

const TITULO = "font-display text-base font-semibold tracking-[-0.01em] text-tinta";
const AJUDA = "mt-0.5 text-xs leading-relaxed text-tinta-3";
const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";
const PRIMARIO =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";
const LINK_PEQUENO =
  "inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-50";

/** Amostra fixa das miniaturas dos estilos. */
const AMOSTRA = [
  { indice: 0, texto: "subiu" },
  { indice: 1, texto: "para" },
  { indice: 2, texto: "81%" },
];

type Salvo = { estado: "salvo" | "salvando" | "erro" | "conflito"; aviso?: string | null; mensagem?: string };

/** O que vale para o MP4: a edição sem a versão (salvar de novo sem mudar nada não pede outro arquivo). */
const chaveDoArquivo = (e: EdicaoVideo) => JSON.stringify({ ...e, versao: 0 });

/**
 * Tela do vídeo: prévia 9:16 com a legenda e o gancho por cima e, ao lado (abaixo no celular), o que o founder mexe:
 * estilo da legenda, texto do gancho, palavra errada, aparar começo e fim, capa. Cada mudança grava sozinha
 * (PUT com versão); "Gerar o vídeo" pede o MP4 para baixar e publicar como Reels.
 */
export function TelaVideo({
  detalhe,
  acoes,
  legenda,
  src,
  tituloRoteiro,
  onRegravar,
  musica,
}: {
  detalhe: VideoDetalhe & { edicao: EdicaoVideo; transcricao: Transcricao };
  acoes: AcoesVideo;
  /** Legenda do post para o Reels (do roteiro). */
  legenda: string;
  /** Endereço para a prévia: o arquivo local (mais rápido) ou o link assinado do original. */
  src: string | null;
  /** Título do roteiro (sugestão do texto da capa). */
  tituloRoteiro?: string;
  /** Rodada 12: "Regravar só este trecho" leva ao envio de um vídeo novo com o aviso do que regravar. */
  onRegravar?: (aviso: string) => void;
  /**
   * R22: "Prefiro pôr a música no Instagram ou no TikTok". Sem ela, a tela não mostra a seção Música. `tipoConta` é o
   * brand.tipo_conta; `entrada` é o clima e a energia do vídeo (a Lente expõe; sem eles, parte do estilo da edição);
   * `onSemTrilha` avisa o dono da tela para o vídeo sair sem trilha.
   */
  musica?: { tipoConta?: TipoContaRedes; entrada?: EntradaMusica; semTrilha?: boolean; onSemTrilha?: (semTrilha: boolean) => void; hoje?: Date };
}) {
  const [edicao, setEdicao] = useState(detalhe.edicao);
  const [semTrilha, setSemTrilha] = useState(musica?.semTrilha ?? false);
  const [transcricao, setTranscricao] = useState(detalhe.transcricao);
  const [salvo, setSalvo] = useState<Salvo>({ estado: "salvo" });
  // Servidor com render em segundo plano (manda mp4_versao): o MP4 fica pronto sozinho e "Publicar" usa o pronto.
  // Sem o campo (servidor antigo, testes), vale o "Gerar o vídeo" manual.
  const automatico = "mp4_versao" in detalhe.video;
  const [arquivo, setArquivo] = useState<{ url: string; chave: string } | null>(
    detalhe.mp4_url && detalhe.video.estado === "renderizado" && (!automatico || detalhe.video.mp4_versao === detalhe.edicao.versao)
      ? { url: detalhe.mp4_url, chave: chaveDoArquivo(detalhe.edicao) }
      : null,
  );
  // O servidor está gerando o MP4 (depois da edição automática ou de cada mudança salva).
  const [emFundo, setEmFundo] = useState(automatico && detalhe.video.estado === "renderizando");
  // A edição que o servidor tem (a do próximo MP4).
  const chaveSalva = useRef(chaveDoArquivo(detalhe.edicao));
  // Legenda primeiro: o que ainda vem da IA, e o que o sistema pôs no gancho e na capa (igual ao da tela = o founder
  // não mexeu; só então o que chega da IA entra).
  const inicio = detalhe as ComPendencias;
  const [pendencia, setPendencia] = useState({ gancho: !!inicio.gancho_pendente, capa: !!inicio.capa_pendente });
  const pendenciaRef = useRef(pendencia.gancho || pendencia.capa);
  useEffect(() => {
    pendenciaRef.current = pendencia.gancho || pendencia.capa;
  }, [pendencia]);
  const ganchoDoSistema = useRef(detalhe.edicao.gancho_tela.texto);
  const capaDoSistema = useRef({ texto: detalhe.edicao.capa.texto, quadro_ms: detalhe.edicao.capa.quadro_ms });
  const iaAplicada = useRef(false);
  const [escreverGancho, setEscreverGancho] = useState(false);

  // A edição da tela na hora (para decidir fora dos setters, que o React pode chamar duas vezes).
  const edicaoAtual = useRef(edicao);
  useEffect(() => {
    edicaoAtual.current = edicao;
  }, [edicao]);
  const ganchoIntocado = (e: EdicaoVideo) => e.gancho_tela.texto === ganchoDoSistema.current;
  const capaIntocada = (e: EdicaoVideo) => e.capa.texto === capaDoSistema.current.texto && e.capa.quadro_ms === capaDoSistema.current.quadro_ms;

  /** Gancho e capa que o servidor mandou entram onde o founder não mexeu (nunca por cima do que ele mudou). */
  function adotarDoServidor(srv: EdicaoVideo) {
    const atual = edicaoAtual.current;
    const gancho = ganchoIntocado(atual) && JSON.stringify(srv.gancho_tela) !== JSON.stringify(atual.gancho_tela) ? srv.gancho_tela : null;
    const capa = capaIntocada(atual) && (srv.capa.texto !== atual.capa.texto || srv.capa.quadro_ms !== atual.capa.quadro_ms) ? srv.capa : null;
    if (!gancho && !capa) return;
    if (gancho) ganchoDoSistema.current = gancho.texto;
    if (capa) capaDoSistema.current = { texto: capa.texto, quadro_ms: capa.quadro_ms };
    setEdicao((e) => ({ ...e, ...(gancho ? { gancho_tela: gancho } : {}), ...(capa ? { capa } : {}) }));
  }
  const [gerando, setGerando] = useState(false);
  // Render que deu erro: a edição continua; a mensagem aparece e o botão vira "Gerar de novo".
  const [erroGerar, setErroGerar] = useState(detalhe.video.estado === "erro" ? detalhe.video.erro || "O vídeo não saiu desta vez." : "");
  const previa = useRef<ControlePrevia>(null);
  const pendente = useRef<EdicaoVideo | null>(null);
  const versao = useRef(detalhe.edicao.versao);

  // Grava 700 ms depois da última mudança. A versão que volta vale para o próximo PUT. `salvarAgora` não espera
  // (antes de pedir ajuste: a proposta parte da edição salva).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gravando = useRef<Promise<boolean> | null>(null);
  async function gravarPendente(): Promise<boolean> {
    const e = pendente.current;
    if (!e) return true;
    pendente.current = null;
    setSalvo({ estado: "salvando" });
    try {
      const r = await acoes.salvar({ ...e, versao: versao.current });
      versao.current = r.edicao.versao;
      chaveSalva.current = chaveDoArquivo(r.edicao);
      // PUT de uma versão anterior a uma atualização da IA volta mesclado: o que a IA pôs entra onde ele não mexeu.
      adotarDoServidor(r.edicao);
      // Com gancho ou capa ainda vindo, confere logo depois de salvar (sem esperar a próxima volta de 3 s).
      if (pendenciaRef.current) void conferirMp4().catch(() => undefined);
      setSalvo({ estado: "salvo", aviso: r.aviso });
      // Cada edição salva faz o servidor gerar o MP4 de novo, na hora.
      if (automatico) setEmFundo(true);
      return true;
    } catch (erro) {
      if (erro instanceof ErroConta && erro.status === 409) setSalvo({ estado: "conflito" });
      else setSalvo({ estado: "erro", mensagem: erro instanceof ErroConta ? erro.message : "Não deu para salvar agora." });
      return false;
    }
  }
  const gravarEvento = useEffectEvent(() => {
    gravando.current = gravarPendente();
  });
  useEffect(() => {
    if (!pendente.current) return;
    timer.current = setTimeout(gravarEvento, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [edicao]);

  async function salvarAgora(): Promise<boolean> {
    if (timer.current) clearTimeout(timer.current);
    if (gravando.current) await gravando.current;
    return gravarPendente();
  }

  // "Pedir ajuste": a edição de antes do último ajuste, para o Desfazer.
  const antesDoAjuste = useRef<EdicaoVideo | null>(null);
  async function pedirAjuste(pedido: PedidoDeAjuste): Promise<AjusteResposta> {
    if (!(await salvarAgora())) throw new ErroConta(409, "versao_antiga", "Salve a edição antes de pedir ajuste.");
    return acoes.ajustar(pedido, { ...edicao, versao: versao.current });
  }
  function aplicarProposta(r: AjusteResposta) {
    antesDoAjuste.current = edicao;
    mudar(() => ({ ...r.edicao, versao: versao.current }));
    if (r.aviso) setSalvo((x) => ({ ...x, aviso: r.aviso }));
    const ms = ondeMostrar(r.operacoes, r.edicao);
    if (ms != null) previa.current?.irPara(ms);
  }

  function mudar(f: (e: EdicaoVideo) => EdicaoVideo) {
    setEdicao((atual) => {
      const nova = f(atual);
      pendente.current = nova;
      return nova;
    });
  }

  async function carregarVersaoNova() {
    try {
      const d = await acoes.recarregar();
      if (!d.edicao || !d.transcricao) return;
      pendente.current = null;
      versao.current = d.edicao.versao;
      setEdicao(d.edicao);
      setTranscricao(d.transcricao);
      setSalvo({ estado: "salvo" });
    } catch {
      setSalvo({ estado: "erro", mensagem: "Não deu para carregar agora. Tente de novo." });
    }
  }

  // Depois de gerar, o foco vai para "Baixar MP4" (sem isso, caía no body).
  const baixar = useRef<HTMLAnchorElement>(null);
  const focarBaixar = useRef(false);
  useEffect(() => {
    if (!focarBaixar.current || !arquivo) return;
    focarBaixar.current = false;
    baixar.current?.focus();
  }, [arquivo]);

  /** Lê o vídeo: o MP4 da versão atual chegou? `true` quando pronto; erro do render sobe como ErroConta. */
  async function conferirMp4(): Promise<boolean> {
    const d = (await acoes.recarregar()) as ComPendencias;
    acompanharIa(d);
    const v = d.video;
    if (v.estado === "renderizado" && d.mp4_url && v.mp4_versao === versao.current) {
      setArquivo({ url: d.mp4_url, chave: chaveSalva.current });
      setEmFundo(false);
      return true;
    }
    if (v.estado === "erro") {
      setEmFundo(false);
      throw new ErroConta(500, "render", v.erro || "O vídeo não saiu desta vez. Tente gerar de novo.");
    }
    // Parado em "pronto" (render não começou): cai no "Gerar o vídeo" manual.
    if (v.estado !== "renderizando") setEmFundo(false);
    return false;
  }

  /** Legenda primeiro: o que a IA terminou (gancho e capa) entra na tela. */
  function acompanharIa(d: ComPendencias) {
    setPendencia({ gancho: !!d.gancho_pendente, capa: !!d.capa_pendente });
    // O servidor aplicou (o founder não tinha salvado nada): a versão subiu.
    if (d.edicao && d.edicao.versao > versao.current && !pendente.current && !gravando.current) {
      versao.current = d.edicao.versao;
      chaveSalva.current = chaveDoArquivo(d.edicao);
      adotarDoServidor(d.edicao);
    }
    // O founder já tinha salvado: a IA manda à parte e a tela aplica (se ele não mexeu), salvando pelo PUT de sempre.
    const ia = d.gancho_ia;
    if (ia && !iaAplicada.current) {
      iaAplicada.current = true;
      const atual = edicaoAtual.current;
      const gancho = ganchoIntocado(atual);
      const capa = ia.capa_texto != null && atual.capa.texto === capaDoSistema.current.texto;
      if (gancho) ganchoDoSistema.current = ia.texto;
      if (capa) capaDoSistema.current = { ...capaDoSistema.current, texto: ia.capa_texto! };
      if (gancho || capa)
        mudar((e) => ({
          ...e,
          ...(gancho ? { gancho_tela: { ...e.gancho_tela, texto: ia.texto, padrao: ia.padrao, ...(ia.sugestoes ? { sugestoes: ia.sugestoes } : {}) } } : {}),
          ...(capa ? { capa: { ...e.capa, texto: ia.capa_texto! } } : {}),
        }));
    }
  }

  // Acompanha o render em segundo plano a cada 3 s.
  const conferirEvento = useEffectEvent(() =>
    conferirMp4().catch((e: unknown) => setErroGerar(e instanceof ErroConta ? e.message : "O vídeo não saiu desta vez. Tente gerar de novo.")),
  );
  // E, com a legenda primeiro, até o gancho e a capa da IA chegarem.
  const acompanhando = emFundo || pendencia.gancho || pendencia.capa;
  useEffect(() => {
    if (!acompanhando) return;
    // Confere já ao começar (o gancho da IA pode ter chegado enquanto a tela abria) e depois a cada 3 s.
    void conferirEvento();
    const t = setInterval(() => void conferirEvento(), 3000);
    return () => clearInterval(t);
  }, [acompanhando]);

  /** "Publicar" com o MP4 ainda saindo: salva o que falta e espera o da versão atual (até 5 min). */
  async function esperarMp4() {
    if (!(await salvarAgora())) throw new ErroConta(409, "versao_antiga", "Este vídeo mudou em outra aba. Carregue a versão nova.");
    const limite = Date.now() + 5 * 60_000;
    while (Date.now() < limite) {
      if (await conferirMp4()) return;
      await new Promise((r) => setTimeout(r, 3000));
    }
    throw new ErroConta(504, "render", "O vídeo está demorando mais que o normal. Tente de novo em alguns minutos.");
  }

  async function gerar() {
    setGerando(true);
    setErroGerar("");
    try {
      // Gera a edição que está na tela (salva antes o que faltava).
      await salvarAgora();
      const chave = chaveSalva.current;
      const url = await acoes.gerar();
      focarBaixar.current = true;
      setArquivo({ url, chave });
    } catch (e) {
      setErroGerar(e instanceof ErroConta ? e.message : "Não deu para gerar o vídeo agora. Tente de novo.");
    } finally {
      setGerando(false);
    }
  }

  const totalMs = duracaoFinalMs(edicao);
  const alvoMs = edicao.duracao_alvo_s * 1000;
  const longoDemais = totalMs > DURACAO_ALVO_LIMITES_S.max * 1000;
  const arquivoEmDia = !!arquivo && arquivo.chave === chaveDoArquivo(edicao);
  // Automático: sem MP4 da versão da tela, ele está saindo (ou sai assim que a mudança salvar).
  const preparando =
    automatico && !arquivoEmDia && !erroGerar && !longoDemais && (emFundo || pendencia.gancho || pendencia.capa || chaveDoArquivo(edicao) !== chaveSalva.current || salvo.estado === "salvando");
  // Gancho da IA ainda vindo e o founder não mexeu: nada provisório na tela.
  const ganchoPreparando = pendencia.gancho && ganchoIntocado(edicao) && !escreverGancho;
  const capaPreparando = pendencia.capa && capaIntocada(edicao);
  // Gancho com lacuna nunca vai para o vídeo; sem gancho, dá para gerar (com aviso).
  const ganchoFalta = ganchoIncompleto(edicao.gancho_tela.texto) ? "metade" : !edicao.gancho_tela.texto.trim() ? "vazio" : null;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-10">
      {/* No celular a prévia fica presa no alto enquanto a pessoa mexe embaixo. */}
      <div className="sticky top-0 z-10 -mx-4 border-b border-tinta/10 bg-papel px-4 pb-2 pt-2 lg:top-6 lg:mx-0 lg:border-0 lg:p-0">
        <Previa ref={previa} src={src} edicao={edicao} transcricao={transcricao} semGancho={ganchoPreparando} classeQuadro="max-w-[calc(34svh*9/16)] lg:max-w-none" />
      </div>

      <div className="mt-4 divide-y divide-tinta/10 lg:mt-0">
        <StatusSalvo salvo={salvo} onCarregar={() => void carregarVersaoNova()} />

        {/* Rodada 12: o que a revisão do vídeo gravado achou, antes de editar (some se a revisão não existir). */}
        <div className="pb-5 empty:hidden">
          <OQueMelhorar videoId={detalhe.video.id} onIr={(ms) => previa.current?.irPara(ms)} onRegravar={onRegravar} />
        </div>

        <div className="pb-5">
          <AjusteDoVideo
            pedir={pedirAjuste}
            onProposta={aplicarProposta}
            onDesfazer={() => {
              const antes = antesDoAjuste.current;
              if (!antes) return;
              antesDoAjuste.current = null;
              mudar(() => ({ ...antes, versao: versao.current }));
            }}
            simularVoz={acoes.simularVoz}
          />
        </div>

        <Secao titulo="Jeito e tamanho da legenda" ajuda="Escolha como a fala aparece escrita. Vale para o vídeo inteiro e dá para trocar a qualquer hora.">
          <EscolherReceita
            edicao={edicao}
            onReceita={(id) => mudar((e) => trocarReceita(e, id))}
            onTamanho={(id) => mudar((e) => trocarTamanho(e, id))}
          />
        </Secao>

        <Secao titulo="Legenda" ajuda="Como a fala aparece escrita. Dá para trocar a qualquer hora.">
          <EscolherEstilo edicao={edicao} onEstilo={(estilo) => mudar((e) => ({ ...e, legenda: { ...e.legenda, estilo } }))} />
          <fieldset className="mt-3 flex flex-wrap items-center gap-2">
            <legend className="sr-only">Palavras por vez</legend>
            <span aria-hidden="true" className="text-xs font-medium text-tinta-3">
              Palavras por vez
            </span>
            {[2, 3, 4].map((n) => (
              <label key={n} className="cursor-pointer">
                <input
                  type="radio"
                  name="palavras-por-bloco"
                  value={n}
                  checked={edicao.legenda.palavras_por_bloco === n}
                  onChange={() => mudar((e) => ({ ...e, legenda: { ...e.legenda, palavras_por_bloco: n } }))}
                  className="peer sr-only"
                />
                <span className="inline-flex h-11 min-w-11 items-center justify-center rounded-full border border-tinta/15 px-3 text-sm font-semibold tabular-nums text-tinta-2 transition peer-checked:border-tinta peer-checked:bg-tinta peer-checked:text-papel peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-pauta">
                  {n}
                </span>
              </label>
            ))}
          </fieldset>
        </Secao>

        <Secao titulo="Texto na tela" ajuda="Aparece nos 3 primeiros segundos, para quem assiste sem som parar no seu vídeo.">
          {ganchoPreparando ? (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-papel-2/50 px-3.5 py-2.5 text-sm text-tinta-2">
              <span className="inline-flex items-center gap-2">
                <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
                Preparando o gancho…
              </span>
              <button
                type="button"
                onClick={() => {
                  setEscreverGancho(true);
                  mudar((e) => ({ ...e, gancho_tela: { ...e.gancho_tela, texto: "" } }));
                }}
                className={LINK_PEQUENO}
              >
                Escrever o meu
              </button>
            </div>
          ) : (
          <EscreverGancho
            texto={edicao.gancho_tela.texto}
            sugestoes={edicao.gancho_tela.sugestoes ?? []}
            onTexto={(texto) => {
              mudar((e) => ({ ...e, gancho_tela: { ...e.gancho_tela, texto } }));
              previa.current?.irPara(paraOriginal(trechosFinais(edicao), 0));
            }}
          />
          )}
          {!ganchoPreparando && edicao.gancho_tela.texto.trim().split(/\s+/).length > 7 && (
            <p className="mt-1.5 text-xs text-pauta-escura">Curto lê melhor: até 7 palavras cabem numa olhada.</p>
          )}
          {edicao.gancho_tela.padrao && <PadraoDoGancho padrao={edicao.gancho_tela.padrao} />}
        </Secao>

        <Secao titulo="Corrigir a legenda" ajuda="Toque na palavra errada para trocar. As sublinhadas são as que a transcrição teve dúvida.">
          <CorrigirPalavras
            transcricao={transcricao}
            edicao={edicao}
            onIr={(ms) => previa.current?.irPara(ms)}
            onCorrigir={(indice, texto) =>
              mudar((e) => {
                const original = transcricao.palavras[indice]?.texto;
                const outras = e.legenda.correcoes.filter((c) => c.indice !== indice);
                const correcoes = texto === original ? outras : [...outras, { indice, texto }];
                return { ...e, legenda: { ...e.legenda, correcoes } };
              })
            }
          />
        </Secao>

        <Secao titulo="Aparar começo e fim" ajuda={`Vídeo final: ${tempoLegivel(totalMs)}. O alvo para o seu nicho é até ${edicao.duracao_alvo_s} s.`}>
          <Aparar
            edicao={edicao}
            duracaoMs={Math.max((detalhe.video.duracao_s ?? 0) * 1000, (transcricao.palavras.at(-1)?.fim_ms ?? 0) + 500, edicao.aparar.fim_ms)}
            agora={() => previa.current?.agora() ?? 0}
            onAparar={(aparar) => mudar((e) => ({ ...e, aparar }))}
            onIr={(ms) => previa.current?.irPara(ms)}
          />
          {longoDemais ? (
            <p className="mt-2 text-xs font-medium text-pauta-escura">
              O Reels pronto vai até {DURACAO_ALVO_LIMITES_S.max} s. Apare {Math.ceil((totalMs - DURACAO_ALVO_LIMITES_S.max * 1000) / 1000)} s para gerar o vídeo.
            </p>
          ) : totalMs > alvoMs + 2000 ? (
            <p className="mt-2 text-xs text-pauta-escura">Passou do alvo em {Math.round((totalMs - alvoMs) / 1000)} s. Vídeo mais curto costuma ser assistido até o fim.</p>
          ) : null}
          {salvo.aviso && <p className="mt-2 text-xs text-tinta-2">{salvo.aviso}</p>}
        </Secao>

        <Secao titulo="Capa" ajuda="O quadro que aparece no seu perfil, com um texto por cima.">
          {capaPreparando && (
            <p role="status" className="mb-2 flex items-center gap-2 text-xs text-tinta-2">
              <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
              Escolhendo o quadro da capa…
            </p>
          )}
          <Capa
            edicao={edicao}
            src={src}
            quadros={detalhe.quadros_capa ?? []}
            tituloRoteiro={tituloRoteiro}
            agora={() => previa.current?.agora() ?? 0}
            onCapa={(capa) => mudar((e) => ({ ...e, capa }))}
          />
        </Secao>

        <Secao titulo="Música e som do vídeo" ajuda="Ligue ou desligue a música e o som de teclado, e escolha a faixa. Todas são licenciadas para uso em vídeo.">
          <TrilhaDoVideo edicao={edicao} semente={detalhe.video.id} onMusica={(m) => mudar((e) => ({ ...e, musica: m }))} onTique={(ligado) => mudar((e) => ({ ...e, tique_teclado: ligado }))} />
        </Secao>

        {musica && (
          <Secao titulo="Sugeridas do TikTok e do Instagram, de acordo com a sua marca e o seu vídeo" ajuda="A trilha da gente fica baixinha e abaixa quando você fala. Se preferir uma música em alta nos apps, é só avisar.">
            <MusicaDoVideo
              semTrilha={semTrilha}
              onSemTrilha={(v) => {
                setSemTrilha(v);
                musica.onSemTrilha?.(v);
              }}
              tipoConta={musica.tipoConta}
              entrada={musica.entrada ?? entradaDoEstilo(edicao.estilo_edicao?.id, edicao.estilo_edicao?.ritmo)}
              hoje={musica.hoje}
            />
          </Secao>
        )}
        <Secao titulo="Pronto para postar">
          {acoes.amostra && edicao.estilo_edicao && (
            <AmostraDoVideo
              pedir={async () => {
                if (!(await salvarAgora())) throw new ErroConta(409, "nao_salvou", "Não deu para salvar a edição antes da amostra. Veja o aviso no alto e tente de novo.");
                return acoes.amostra!();
              }}
              chave={chaveDoArquivo(edicao)}
              estilo={edicao.estilo_edicao}
            />
          )}
          {arquivoEmDia ? (
            <a ref={baixar} href={acoes.baixar ?? arquivo.url} download={nomeDoArquivo(detalhe.video.nome)} className={`${BOTAO_SECUNDARIO} mb-3 w-full gap-2 sm:w-auto`}>
              <IconeBaixar />
              Baixar MP4
            </a>
          ) : preparando ? (
            <p role="status" className="mb-3 flex items-start gap-2 text-sm text-tinta-2">
              <span aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-tinta/20 border-t-tinta" />
              <span>
                Preparando o MP4 com a legenda e o gancho. Fica pronto sozinho; pode continuar mexendo ou já tocar em Publicar.
              </span>
            </p>
          ) : (
            <div className="mb-3">
              {arquivo && !gerando && <p className="mb-2 text-xs text-tinta-2">Você mudou o vídeo depois de gerar. Gere de novo para baixar esta versão.</p>}
              <button type="button" onClick={() => void gerar()} disabled={gerando || longoDemais || ganchoFalta === "metade" || salvo.estado === "conflito"} className={`${PRIMARIO} w-full sm:w-auto`}>
                {gerando ? (
                  <>
                    <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-papel/30 border-t-papel" />
                    Montando o vídeo…
                  </>
                ) : (
                  erroGerar ? "Gerar de novo" : "Gerar o vídeo"
                )}
              </button>
              {!gerando && ganchoFalta && (
                <p className="mb-2 text-xs leading-relaxed text-pauta-escura">
                  {ganchoFalta === "metade"
                    ? "Falta completar o gancho: troque o que está entre colchetes (em Texto na tela) ou apague para gerar sem gancho."
                    : "Sem gancho escrito no começo. Dá para gerar assim, mas uma frase na tela segura quem assiste sem som."}
                </p>
              )}
              <p className={AJUDA} role={gerando ? "status" : undefined}>
                {gerando ? "Leva até 1 minuto. Pode continuar mexendo; se mudar algo, é só gerar de novo." : "Sai em 1080x1920, com a legenda e o gancho gravados no vídeo."}
              </p>
              {erroGerar && (
                <p role="alert" className="mt-2 text-sm text-pauta-escura">
                  {erroGerar}
                </p>
              )}
            </div>
          )}
          {/* Na mesma posição nos dois casos: o MP4 ficar pronto no meio de uma publicação não desmonta o formulário. */}
          {(arquivoEmDia || preparando) && (
            <PublicarReels legendaInicial={legenda} acoes={acoes} esperarVideo={arquivoEmDia ? undefined : esperarMp4} duracaoS={totalMs / 1000} />
          )}
        </Secao>
      </div>
    </div>
  );
}

/**
 * "Ver amostra" (Rodada 15): os 10 primeiros segundos já editados, gerados pelo servidor de vídeo com o mesmo render do
 * MP4 (gancho na letra do viral, cortes, zoom, tamanho da legenda), em tamanho menor. Mudou a edição depois: o botão
 * pede de novo. O estilo e o porquê dele ficam escritos embaixo.
 */
const NOME_RITMO: Record<NonNullable<EdicaoVideo["estilo_edicao"]>["ritmo"], string> = { calmo: "calmo", normal: "normal", rapido: "rápido" };

function AmostraDoVideo({ pedir, chave, estilo }: { pedir: () => Promise<string>; chave: string; estilo: NonNullable<EdicaoVideo["estilo_edicao"]> }) {
  const [estado, setEstado] = useState<{ fase: "nada" | "pedindo" | "pronta" | "erro"; url?: string; chave?: string; erro?: string }>({ fase: "nada" });
  const emDia = estado.fase === "pronta" && estado.chave === chave;
  async function ver() {
    setEstado({ fase: "pedindo" });
    try {
      const url = await pedir();
      setEstado({ fase: "pronta", url, chave });
    } catch (e) {
      setEstado({ fase: "erro", erro: e instanceof ErroConta ? e.message : "Não deu para gerar a amostra agora. Tente de novo." });
    }
  }
  return (
    <div className="mb-5">
      {estado.fase === "pronta" && estado.url && (
        <video
          key={estado.url}
          src={estado.url}
          controls
          autoPlay
          playsInline
          data-testid="amostra-do-video"
          className="mb-2 aspect-[9/16] w-full max-w-[12rem] rounded-xl bg-tinta"
        />
      )}
      {!emDia && (
        <button type="button" onClick={() => void ver()} disabled={estado.fase === "pedindo"} className={`${BOTAO_SECUNDARIO} w-full gap-2 sm:w-auto`}>
          {estado.fase === "pedindo" ? (
            <>
              <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-tinta/20 border-t-tinta" />
              Montando a amostra…
            </>
          ) : estado.fase === "pronta" ? (
            "Ver a amostra com as mudanças"
          ) : (
            "Ver amostra de 10 s"
          )}
        </button>
      )}
      <p className={AJUDA} role="status">
        {estado.fase === "pedindo"
          ? "Leva uns segundos. É o começo do vídeo como vai sair: gancho, cortes, zoom e legenda."
          : `Estilo ${PRESETS_EDICAO[estilo.id].nome.toLowerCase()}, ritmo ${NOME_RITMO[estilo.ritmo]}. ${estilo.por_que}`}
      </p>
      {estado.fase === "erro" && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {estado.erro}
        </p>
      )}
    </div>
  );
}

/**
 * Por que este gancho, quando a IA o reescreveu a partir da fala: o padrão dos Reels do nicho que ele segue e a prova
 * (o Reels do radar, com link), como o "Por que este post". Nunca promete viral.
 */
function PadraoDoGancho({ padrao }: { padrao: NonNullable<EdicaoVideo["gancho_tela"]["padrao"]> }) {
  const link = padrao.prova.permalink?.trim();
  const prova = provaDoGancho(padrao.prova);
  return (
    <section aria-label="Por que este gancho" className="mt-2.5 rounded-2xl bg-papel-2/50 px-3.5 py-2.5">
      <p className="text-sm font-semibold leading-snug text-tinta">
        {padrao.nome}
        <span className="font-normal text-tinta-2">
          {" · "}
          {link && /^https?:\/\//.test(link) ? (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              {prova}
            </a>
          ) : (
            prova
          )}
        </span>
      </p>
      <p className="mt-1 text-xs leading-snug text-tinta-2">{padrao.por_que}</p>
    </section>
  );
}

/** Onde a prévia vai depois do ajuste: um pouco antes do corte ou do novo fim; gancho e legenda, no começo. */
function ondeMostrar(ops: Operacao[], e: EdicaoVideo): number | null {
  const inicio = trechosFinais(e)[0]?.ini_ms ?? 0;
  for (const op of ops) {
    if (op.tipo === "cortar" || op.tipo === "devolver") return Math.max(inicio, op.ini_ms - 1500);
    if (op.tipo === "aparar") return Math.max(op.inicio_ms, op.fim_ms - 2500);
    if (op.tipo === "capa") return op.quadro_ms;
  }
  return ops.length ? inicio : null;
}

function nomeDoArquivo(original: string) {
  const base = original.replace(/\.[^.]+$/, "").trim() || "video";
  return `${base}-vozel.mp4`;
}

function IconeBaixar() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" />
    </svg>
  );
}

function Secao({ titulo, ajuda, children }: { titulo: string; ajuda?: string; children: React.ReactNode }) {
  return (
    <section className="py-5 first:pt-0" aria-label={titulo}>
      <h3 className={TITULO}>{titulo}</h3>
      {ajuda && <p className={AJUDA}>{ajuda}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function StatusSalvo({ salvo, onCarregar }: { salvo: Salvo; onCarregar: () => void }) {
  if (salvo.estado === "conflito")
    return (
      <div role="alert" className="mb-4 rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm text-tinta-2">
        Este vídeo mudou em outra aba. Carregue a versão nova para continuar.{" "}
        <button type="button" onClick={onCarregar} className={LINK_PEQUENO}>
          Carregar a versão nova
        </button>
      </div>
    );
  return (
    <p role="status" className={`pb-3 text-xs ${salvo.estado === "erro" ? "text-pauta-escura" : "text-tinta-3"}`}>
      {salvo.estado === "salvando" ? "Salvando…" : salvo.estado === "erro" ? salvo.mensagem : "Tudo salvo"}
    </p>
  );
}

/** Os 5 estilos em miniaturas 9:16 com a mesma frase: escolhe olhando. */
function EscolherEstilo({ edicao, onEstilo }: { edicao: EdicaoVideo; onEstilo: (e: EstiloLegenda) => void }) {
  return (
    <div role="radiogroup" aria-label="Estilo da legenda" className="-mx-1 flex snap-x items-start gap-2.5 overflow-x-auto px-1 pb-1">
      {ESTILOS_LEGENDA.map((estilo) => {
        const marcado = edicao.legenda.estilo === estilo;
        return (
          <button
            key={estilo}
            type="button"
            role="radio"
            aria-checked={marcado}
            onClick={() => onEstilo(estilo)}
            className="group w-[5.5rem] shrink-0 snap-start text-left focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className={`relative block aspect-[9/13] overflow-hidden rounded-2xl ring-offset-2 ring-offset-papel transition [container-type:inline-size] group-focus-visible:ring-2 group-focus-visible:ring-pauta ${marcado ? "ring-2 ring-tinta" : "ring-1 ring-tinta/10 group-hover:ring-tinta/30"}`}
            >
              <CameraDeExemplo />
              <span className={`absolute inset-x-[6%] flex justify-center ${estilo === "discreta" ? "bottom-[9%]" : "bottom-[20%]"}`}>
                <LegendaNaTela palavras={AMOSTRA} falada={2} estilo={estilo} cor={edicao.legenda.cor_destaque} fonte={edicao.legenda.fonte} escala={Math.min(2.1, 14 / VISUAL_LEGENDA[estilo].tamanho)} />
              </span>
            </span>
            <span className={`mt-1.5 block text-xs leading-tight ${marcado ? "font-semibold text-tinta" : "text-tinta-2"}`}>{NOMES_ESTILO[estilo]}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A fala em palavras: toca numa, a prévia vai até ela e abre a troca logo abaixo. */
function CorrigirPalavras({
  transcricao,
  edicao,
  onIr,
  onCorrigir,
}: {
  transcricao: Transcricao;
  edicao: EdicaoVideo;
  onIr: (ms: number) => void;
  onCorrigir: (indice: number, texto: string) => void;
}) {
  // Sem apagar: a palavra apagada continua na lista (riscada) para poder voltar.
  const semApagar = useMemo(() => ({ ...edicao, legenda: { ...edicao.legenda, correcoes: edicao.legenda.correcoes.filter((c) => c.texto.trim()) } }), [edicao]);
  const palavras = useMemo(() => palavrasDaLegenda(transcricao, semApagar), [transcricao, semApagar]);
  const apagadas = useMemo(() => new Set(edicao.legenda.correcoes.filter((c) => !c.texto.trim()).map((c) => c.indice)), [edicao.legenda.correcoes]);
  const [aberta, setAberta] = useState<PalavraDaLegenda | null>(null);
  const [texto, setTexto] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const duvidas = palavras.filter((p) => p.duvida);

  function abrir(p: PalavraDaLegenda) {
    setAberta(p);
    setTexto(apagadas.has(p.indice) ? transcricao.palavras[p.indice].texto : p.texto);
    onIr(p.ini_ms);
    requestAnimationFrame(() => campo.current?.select());
  }

  function salvar(novo: string) {
    if (!aberta) return;
    onCorrigir(aberta.indice, novo.trim());
    setAberta(null);
  }

  return (
    <div>
      {duvidas.length > 0 && (
        <p className="mb-2 text-xs text-tinta-2">
          {duvidas.length === 1 ? "1 palavra para conferir." : `${duvidas.length} palavras para conferir.`}{" "}
          <button type="button" className={LINK_PEQUENO} onClick={() => abrir(duvidas[0])}>
            Ver a primeira
          </button>
        </p>
      )}
      <p className="max-h-52 overflow-y-auto rounded-2xl bg-white px-3 py-2.5 text-[15px] leading-[2] text-tinta ring-1 ring-tinta/10">
        {palavras.map((p) => {
          const apagada = apagadas.has(p.indice);
          return (
            <span key={p.indice}>
              <button
                type="button"
                onClick={() => abrir(p)}
                aria-label={`${p.texto}${p.duvida ? ", conferir" : ""}${p.corrigida ? ", corrigida" : ""}${apagada ? ", fora da legenda" : ""}`}
                className={`rounded px-0.5 transition hover:bg-limao/60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta ${aberta?.indice === p.indice ? "bg-limao" : ""} ${p.duvida ? "underline decoration-pauta decoration-dotted decoration-2 underline-offset-4" : ""} ${p.corrigida ? "font-semibold text-salvia" : ""} ${apagada ? "text-tinta-3 line-through" : ""}`}
              >
                {p.texto}
              </button>{" "}
            </span>
          );
        })}
      </p>
      {aberta && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-papel-2/60 p-2.5"
          aria-label="Trocar a palavra"
          onSubmit={(e) => {
            e.preventDefault();
            salvar(texto);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setAberta(null);
            }
          }}
        >
          <label className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-xs text-tinta-3">
            <span className="shrink-0">Trocar por</span>
            <input ref={campo} value={texto} maxLength={40} onChange={(e) => setTexto(e.target.value)} className={`${CAMPO} h-11`} aria-label="Palavra certa" />
          </label>
          <button type="submit" className="h-11 rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
            Trocar
          </button>
          {apagadas.has(aberta.indice) || aberta.corrigida ? (
            <button type="button" onClick={() => salvar(transcricao.palavras[aberta.indice].texto)} className={LINK_PEQUENO}>
              Voltar ao que foi dito
            </button>
          ) : (
            <button type="button" onClick={() => salvar("")} className={LINK_PEQUENO}>
              Tirar da legenda
            </button>
          )}
        </form>
      )}
    </div>
  );
}

/** Duas alças sobre a mesma trilha, mais "começar aqui" e "terminar aqui" pelo ponto da prévia (preciso no dedo). */
function Aparar({
  edicao,
  duracaoMs,
  agora,
  onAparar,
  onIr,
}: {
  edicao: EdicaoVideo;
  duracaoMs: number;
  agora: () => number;
  onAparar: (a: EdicaoVideo["aparar"]) => void;
  onIr: (ms: number) => void;
}) {
  const { inicio_ms, fim_ms } = edicao.aparar;
  const MIN = 1000;
  const pct = (ms: number) => `${(ms / duracaoMs) * 100}%`;
  const cortes = edicao.trechos.reduce<{ ini: number; fim: number }[]>((acc, t, i, lista) => {
    const prox = lista[i + 1];
    if (prox && prox.ini_ms > t.fim_ms) acc.push({ ini: t.fim_ms, fim: prox.ini_ms });
    return acc;
  }, []);
  if (edicao.trechos[0]?.ini_ms > 0) cortes.unshift({ ini: 0, fim: edicao.trechos[0].ini_ms });
  const ultimo = edicao.trechos.at(-1)?.fim_ms ?? duracaoMs;
  if (ultimo < duracaoMs) cortes.push({ ini: ultimo, fim: duracaoMs });

  return (
    <div>
      <div className="aparar relative h-12">
        <div className="absolute inset-x-0 top-1/2 h-8 -translate-y-1/2 overflow-hidden rounded-lg bg-tinta/85">
          {cortes.map((c) => (
            <span
              key={c.ini}
              title="Cortado na edição automática"
              className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgb(247_246_242/0.22)_4px_6px)]"
              style={{ left: pct(c.ini), width: pct(c.fim - c.ini) }}
            />
          ))}
          <span className="absolute inset-y-0 left-0 bg-papel/70" style={{ width: pct(inicio_ms) }} />
          <span className="absolute inset-y-0 right-0 bg-papel/70" style={{ width: `calc(100% - ${pct(fim_ms)})` }} />
          <span className="absolute inset-y-0 rounded-md border-2 border-limao" style={{ left: pct(inicio_ms), width: pct(fim_ms - inicio_ms) }} />
        </div>
        <input
          type="range"
          aria-label="Começo do vídeo"
          aria-valuetext={tempoLegivel(inicio_ms)}
          min={0}
          max={duracaoMs}
          step={100}
          value={inicio_ms}
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), fim_ms - MIN);
            onAparar({ inicio_ms: v, fim_ms });
            onIr(v);
          }}
        />
        <input
          type="range"
          aria-label="Fim do vídeo"
          aria-valuetext={tempoLegivel(fim_ms)}
          min={0}
          max={duracaoMs}
          step={100}
          value={fim_ms}
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), inicio_ms + MIN);
            onAparar({ inicio_ms, fim_ms: v });
            onIr(Math.max(inicio_ms, v - 1500));
          }}
        />
      </div>
      <div className="mt-1 flex justify-between font-mono text-xs tabular-nums text-tinta-3">
        <span>{tempoLegivel(inicio_ms)}</span>
        <span>{tempoLegivel(fim_ms)}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          onClick={() => {
            const v = Math.min(agora(), fim_ms - MIN);
            onAparar({ inicio_ms: v, fim_ms });
          }}
        >
          Começar no ponto da prévia
        </button>
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          onClick={() => {
            const v = Math.max(agora(), inicio_ms + MIN);
            onAparar({ inicio_ms, fim_ms: v });
          }}
        >
          Terminar no ponto da prévia
        </button>
      </div>
      <style href="vozel-aparar" precedence="default">{`
.aparar input[type=range]{position:absolute;inset:0;width:100%;height:100%;margin:0;background:transparent;pointer-events:none;-webkit-appearance:none;appearance:none}
.aparar input[type=range]::-webkit-slider-thumb{pointer-events:auto;-webkit-appearance:none;width:22px;height:44px;border-radius:9px;background:var(--color-limao);border:2px solid var(--color-tinta);cursor:ew-resize}
.aparar input[type=range]::-moz-range-thumb{pointer-events:auto;width:18px;height:40px;border-radius:9px;background:var(--color-limao);border:2px solid var(--color-tinta);cursor:ew-resize}
.aparar input[type=range]::-webkit-slider-runnable-track{background:transparent}
.aparar input[type=range]:focus-visible{outline:none}
.aparar input[type=range]:focus-visible::-webkit-slider-thumb{outline:2px solid var(--color-pauta);outline-offset:2px}
.aparar input[type=range]:focus-visible::-moz-range-thumb{outline:2px solid var(--color-pauta);outline-offset:2px}
`}</style>
    </div>
  );
}

/** Capa: um quadro do vídeo final e o texto por cima. */
/** Quadro pronto do servidor para este instante (até 250 ms de diferença). */
function quadroEm(quadros: { ms: number; url: string }[], ms: number) {
  return quadros.find((q) => Math.abs(q.ms - ms) <= 250) ?? null;
}

/**
 * Capa: com os quadros do servidor (já vem escolhido um com o rosto de frente), uma fileira para tocar e trocar;
 * sem eles (vídeo antigo), a faixa do tempo. O texto vai por cima nos dois casos.
 */
function Capa({
  edicao,
  src,
  quadros,
  tituloRoteiro,
  agora,
  onCapa,
}: {
  edicao: EdicaoVideo;
  src: string | null;
  quadros: { ms: number; url: string }[];
  /** Título do roteiro do vídeo (o servidor já põe ele em capa.texto; aqui vira sugestão se o founder apagar). */
  tituloRoteiro?: string;
  agora: () => number;
  onCapa: (c: EdicaoVideo["capa"]) => void;
}) {
  const texto = edicao.capa.texto;
  const titulo = tituloRoteiro?.trim().slice(0, 90) ?? "";
  const gancho = edicao.gancho_tela.texto.trim();
  const sugestoes = [
    ...(titulo && texto.trim() !== titulo ? [{ rotulo: "Usar o título do roteiro", valor: titulo }] : []),
    ...(!texto.trim() && gancho && !ganchoIncompleto(gancho) && gancho !== titulo ? [{ rotulo: "Usar o texto do gancho", valor: gancho.slice(0, 90) }] : []),
  ];
  const trechos = trechosFinais(edicao);
  const total = duracaoFinalMs(edicao);
  const noFinal = paraFinal(trechos, edicao.capa.quadro_ms);
  const escolhido = quadroEm(quadros, edicao.capa.quadro_ms);
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-4 sm:grid-cols-[9.5rem_1fr]">
      <CapaPrevia src={src} imagem={escolhido?.url} quadroMs={edicao.capa.quadro_ms} texto={edicao.capa.texto} cor={edicao.legenda.cor_destaque} rosto={edicao.capa.rosto} />
      <div className="min-w-0 space-y-3">
        <div>
          <label className="block text-xs font-medium text-tinta-3">
            Texto da capa
            <input
              value={texto}
              maxLength={90}
              aria-describedby="capa-ajuda"
              placeholder={titulo ? "Título curto para o seu perfil" : "Ex.: De 58% para 81% de retorno"}
              onChange={(e) => onCapa({ ...edicao.capa, texto: e.target.value })}
              className={`${CAMPO} mt-1`}
            />
          </label>
          <p id="capa-ajuda" className="mt-1 text-xs leading-relaxed text-tinta-3">
            {texto.trim() && texto.trim() === titulo
              ? "É o título do roteiro, separado do texto do gancho. Troque se quiser."
              : texto.trim()
                ? "Separado do texto do gancho: aparece só na capa, no seu perfil."
                : "A capa é o que aparece no seu perfil. Escreva um título curto."}
          </p>
          {texto.trim() && !linhasDaCapa(texto).cabe ? (
            <p className="mt-1 text-xs text-pauta-escura">Não cabe na capa nem com a letra menor. Encurte o título.</p>
          ) : texto.trim().length > MAX_CARACTERES_CAPA ? (
            <p className="mt-1 text-xs text-pauta-escura">Título longo fica pequeno na capa: até {MAX_CARACTERES_CAPA} caracteres cabem bem.</p>
          ) : null}
          {sugestoes.length > 0 && (
            <p className="flex flex-wrap gap-x-4">
              {sugestoes.map((s) => (
                <button key={s.rotulo} type="button" className={LINK_PEQUENO} onClick={() => onCapa({ ...edicao.capa, texto: s.valor })}>
                  {s.rotulo}
                </button>
              ))}
            </p>
          )}
        </div>
        {quadros.length > 0 ? (
          <div>
            <p id="quadros-capa" className="text-xs font-medium text-tinta-3">
              Quadro
            </p>
            <div role="radiogroup" aria-labelledby="quadros-capa" className="-mx-1 mt-1 flex snap-x gap-1.5 overflow-x-auto px-1 py-1">
              {quadros.map((q) => {
                const marcado = escolhido?.ms === q.ms;
                return (
                  <button
                    key={q.ms}
                    type="button"
                    role="radio"
                    aria-checked={marcado}
                    aria-label={`Quadro em ${tempoLegivel(paraFinal(trechos, q.ms))}`}
                    onClick={() => onCapa({ ...edicao.capa, quadro_ms: q.ms })}
                    className={`relative aspect-[9/16] w-11 shrink-0 snap-start overflow-hidden rounded-lg bg-tinta transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${marcado ? "ring-2 ring-tinta ring-offset-2 ring-offset-papel" : "opacity-80 hover:opacity-100"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- link assinado do R2 (1 h) */}
                    <img src={q.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <label className="block text-xs font-medium text-tinta-3">
            Quadro <span className="font-mono tabular-nums">{tempoLegivel(noFinal)}</span>
            <input
              type="range"
              aria-label="Quadro da capa"
              aria-valuetext={tempoLegivel(Math.min(noFinal, total))}
              min={0}
              max={Math.max(1, total)}
              step={100}
              value={Math.min(noFinal, total)}
              onChange={(e) => onCapa({ ...edicao.capa, quadro_ms: Math.round(paraOriginal(trechos, Number(e.target.value))) })}
              className="faixa-previa mt-1 h-11 w-full cursor-pointer"
              style={{ ["--cheio" as string]: `${total ? (Math.min(noFinal, total) / total) * 100 : 0}%` }}
            />
          </label>
        )}
        <p className="flex flex-wrap gap-x-4">
          <button type="button" className={LINK_PEQUENO} onClick={() => onCapa({ ...edicao.capa, quadro_ms: Math.round(agora()) })}>
            Usar o quadro da prévia
          </button>
        </p>
      </div>
    </div>
  );
}
