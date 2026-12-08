"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { pedidosDaPauta } from "./kit";
import { AvisoRostoDoLote } from "./AvisoRostoDoLote";
import { FaixaDaPauta } from "./FaixaDaPauta";
import { nichoDaAnalise } from "./nicho";
import type { EdicaoRoteiro } from "@/lib/client/ajuste";
import { CenasContexto, type Cenas } from "@/components/editor/cenas-contexto";
import { cenasLocais } from "@/components/editor/salvar";
import { baixarZip, gravarFoto, lerFotos, type CenaDoZip, type Personalizacao } from "@/lib/client/artes";
import { listarCenasDaConta } from "@/lib/client/cenas";
import { buscarOrigens, type VeioDe } from "@/lib/client/origens";
import { lerRedes, listarPublicacoes, type EstadoRedes, type Publicacao } from "@/lib/client/publicar";
import { carregarMetricas } from "@/lib/client/aprendizado";
import { emVoo } from "@/lib/client/em-voo";
import type { SemEdicao } from "@/lib/aprendizado/contrato";
import { AprovadosSemEdicao } from "./AprovadosSemEdicao";
import { BotaoChegouAlgo } from "./ChegouAlgo";
import { gravarPersonalizacao, type PautaDaConta } from "@/lib/client/pautas-conta";
import type { Analise } from "@/lib/types";
import { abasDoPainel, AbasBaixo, AbasTopo, type Aba } from "./abas";
import { Calendario } from "./Calendario";
import { CapasContexto } from "./capas-contexto";
import { Concorrentes } from "./Concorrentes";
import { Conversas, useCaixa } from "./Conversas";
import { Hoje } from "./Hoje";
import { OrigensContexto, type Origens } from "./origens-contexto";
import { FotosForaContexto, useFotosFora } from "./fotos-fora-contexto";
import { PerfisAlvo } from "./PerfisAlvo";
import { QuadroDaReuniao, mostrarPlacar, useReuniao } from "./PlacarDaSemana";
import { PublicacoesContexto, type Publicacoes } from "./publicacoes-contexto";
import { TelaMemoria } from "./Memoria";
import { SeusResultados } from "./SeusResultados";
import { EVENTO_IR_PARA } from "./SuasFotos";
import { useCapasAutomaticas, useFotosDasLaminas } from "./useCapas";
import { useFeedback } from "./useFeedback";
import type { Faltando } from "./useGeracao";

/** Enquanto uma publicação está saindo, relê o estado a cada. */
const INTERVALO_PUBLICANDO_MS = 5000;

/** Em que aba aparece cada parte que ainda está chegando. */
const ABA_DO_QUE_FALTA: Record<Faltando, Aba> = { calendario: "calendario", roteiros: "calendario", estrategia: "resultados", benchmark: "resultados" };

/** Aviso dentro da aba enquanto a parte dela ainda chega. */
function textoPreparando(aba: Aba, faltando: Faltando[]): string {
  if (aba === "calendario") {
    const cal = faltando.includes("calendario");
    const rot = faltando.includes("roteiros");
    const o = cal && rot ? "o calendário final e os roteiros" : cal ? "o calendário final" : "os roteiros de vídeo";
    return `Preparando ${o}. Os posts já estão aqui; o resto chega em alguns segundos.`;
  }
  return "Preparando a estratégia e a comparação com os concorrentes. Chega em alguns segundos.";
}

/**
 * O resultado em três abas: "Hoje" (o post do dia), "Calendário" (a semana, todos os posts e vídeos)
 * e "Resultados" (seus números e o que funciona nos concorrentes). Com `memoria` (conta ligada e a pessoa
 * dentro), ganha a quarta, "Sobre você": o que a memória guardou do founder e da empresa.
 * As abas do computador vão para o cabeçalho da página (`slotAbas`); no celular, uma barra fixa embaixo.
 */
export function Painel({
  analise,
  aba,
  onAba,
  slotAbas,
  slotAcoes,
  onNova,
  jurado = false,
  memoria = false,
  aprender = false,
  daConta = null,
  preparando = null,
  avisoFinal = "",
  foraDaConta = false,
}: {
  analise: Analise;
  aba: Aba;
  onAba: (aba: Aba, ancora?: string) => void;
  slotAbas?: HTMLElement | null;
  /** Lugar no cabeçalho para o botão "Chegou algo?" (com a conta). */
  slotAcoes?: HTMLElement | null;
  onNova?: () => void;
  /** Demo de jurado: a aba "Hoje" abre com o post inteiro na tela e os botões pulsando. */
  jurado?: boolean;
  /** Mostra a aba "Sobre você" (só com a conta). Sem ela, `?aba=memoria` abre "Hoje". */
  memoria?: boolean;
  /**
   * Conta ligada, pessoa dentro e análise da própria marca (fora de exemplo pronto e demo de jurado):
   * recusar pede o motivo e decisões e edições vão para /api/conta/decisoes.
   */
  aprender?: boolean;
  /** O painel abriu antes do fim da geração: o que ainda está chegando (calendário, roteiros...). */
  preparando?: Faltando[] | null;
  /** O resto da geração não chegou: explica, sem tirar os posts da tela. */
  avisoFinal?: string;
  /** Rodada 20: a confirmação não pôs esta pauta na conta (as mudanças não ficam salvas). */
  foraDaConta?: boolean;
  /** Pauta reaberta da conta: o que o founder já tinha feito nela (personalizações, cenas e decisões). */
  daConta?: PautaDaConta | null;
}) {
  const [pers, setPers] = useState<Record<string, Personalizacao>>(() => daConta?.personalizacoes ?? {});
  // Artes editadas no editor, por post: com conta, versão e lâminas; sem conta, a cena deste navegador.
  const [cenas, setCenas] = useState<Record<string, CenaDoZip>>(() => Object.fromEntries((daConta?.cenas ?? []).map((c) => [c.post_id, { versao: c.versao, laminas: c.laminas }])));
  const idsPosts = analise.posts.map((p) => p.id).join(",");
  useEffect(() => {
    let vivo = true;
    if (aprender)
      emVoo(`cenas:${analise.id}`, () => listarCenasDaConta(analise.id)).then(
        (r) => vivo && setCenas(Object.fromEntries(r.cenas.map((c) => [c.post_id, { versao: c.versao, laminas: c.laminas }]))),
        () => undefined,
      );
    else {
      const locais = cenasLocais(analise.id, idsPosts.split(","));
      queueMicrotask(() => vivo && setCenas(Object.fromEntries(Object.entries(locais).map(([id, cena]) => [id, { cena }]))));
    }
    return () => {
      vivo = false;
    };
  }, [aprender, analise.id, idsPosts]);
  // Estável entre renders: o editor salva a partir dela, e uma função nova a cada render faria o editor salvar de novo.
  const guardarCena = useCallback<Cenas["guardar"]>(
    (postId, info) =>
      setCenas((m) => {
        const { [postId]: _fora, ...resto } = m;
        void _fora;
        return info ? { ...resto, [postId]: info } : resto;
      }),
    [],
  );
  const contextoCenas = useMemo<Cenas>(() => ({ cenas, conta: aprender, guardar: guardarCena }), [cenas, aprender, guardarCena]);
  // "Veio de" dos posts antigos (sem `veio_de` do motor): a origem vem do servidor, com as datas reais da memória.
  const [origens, setOrigens] = useState<Record<string, VeioDe[]>>({});
  useEffect(() => {
    if (!aprender) return;
    let vivo = true;
    emVoo(`origens:${analise.id}:${idsPosts}`, () => buscarOrigens(analise.posts)).then(
      (o) => vivo && setOrigens(o),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
    // Os posts mudam junto com a análise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aprender, analise.id, idsPosts]);
  // Levar ao item em Sobre você: abre a aba e espera o item carregar para rolar até ele e destacar.
  const irPara = useCallback(
    (ancora: string) => {
      onAba("memoria");
      const inicio = Date.now();
      const procurar = () => {
        const alvo = document.getElementById(ancora);
        if (!alvo) {
          // A aba e a lista montam depois: avisa de novo até o item aparecer (Suas fotos abre o "Ver todas").
          window.dispatchEvent(new CustomEvent(EVENTO_IR_PARA, { detail: ancora }));
          if (Date.now() - inicio < 5000) setTimeout(procurar, 150);
          return;
        }
        const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        alvo.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "center" });
        alvo.animate?.([{ boxShadow: "0 0 0 3px #ff4a1c" }, { boxShadow: "0 0 0 3px rgba(255,74,28,0)" }], { duration: 1800, easing: "ease-out" });
      };
      setTimeout(procurar, 50);
    },
    [onAba],
  );
  const contextoOrigens = useMemo<Origens>(() => ({ origens, irPara: memoria ? irPara : undefined }), [origens, memoria, irPara]);

  // Publicar pelo app (só com a conta): redes conectadas e publicações desta pauta. Enquanto alguma está saindo,
  // relê de tempos em tempos para o estado mudar sozinho.
  const [redes, setRedes] = useState<EstadoRedes | null>(null);
  const [publicacoes, setPublicacoes] = useState<Publicacao[]>([]);
  const [leitura, setLeitura] = useState(0);
  useEffect(() => {
    if (!aprender) return;
    let vivo = true;
    emVoo("redes", lerRedes).then(
      (r) => vivo && setRedes(r),
      () => vivo && setRedes({ disponivel: false, contas: [] }),
    );
    return () => {
      vivo = false;
    };
  }, [aprender]);
  useEffect(() => {
    if (!aprender) return;
    let vivo = true;
    emVoo(`publicacoes:${analise.id}:${leitura}`, () => listarPublicacoes(analise.id)).then(
      (l) => vivo && setPublicacoes(l),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [aprender, analise.id, leitura]);
  // O número principal: aprovados sem edição, em dois recortes ditos na frase: só esta pauta (no Calendário, na
  // mesma base de "2 de 8 aprovados") e todas as pautas do período (em Resultados). Relê a cada vez que a aba abre.
  const [semEdicao, setSemEdicao] = useState<{ todas: SemEdicao | null; pauta: SemEdicao | null }>({ todas: null, pauta: null });
  const abaNumero = aba === "calendario" || aba === "resultados" ? aba : null;
  useEffect(() => {
    if (!aprender || !abaNumero) return;
    let vivo = true;
    emVoo(`metricas:${analise.id}`, () => carregarMetricas(analise.id)).then(
      (m) => vivo && setSemEdicao({ todas: m.sem_edicao ?? null, pauta: m.sem_edicao_pauta ?? null }),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [aprender, abaNumero, analise.id]);
  const saindo = publicacoes.some((p) => p.estado === "publicando");
  useEffect(() => {
    if (!saindo) return;
    const t = setTimeout(() => setLeitura((n) => n + 1), INTERVALO_PUBLICANDO_MS);
    return () => clearTimeout(t);
  }, [saindo, publicacoes]);
  const recarregarPublicacoes = useCallback(() => setLeitura((n) => n + 1), []);
  const trocarPublicacao = useCallback((p: Publicacao) => setPublicacoes((l) => [...l.filter((x) => x.id !== p.id), p]), []);
  const contextoPublicacoes = useMemo<Publicacoes>(
    () => ({
      ativo: aprender,
      analiseId: analise.id,
      redes,
      lista: publicacoes,
      recarregar: recarregarPublicacoes,
      trocar: trocarPublicacao,
      irParaRedes: memoria ? () => irPara("parte-redes") : undefined,
      marca: { nome: analise.brand.nome, dominio: analise.brand.dominio },
    }),
    [aprender, analise.id, analise.brand.nome, analise.brand.dominio, redes, publicacoes, recarregarPublicacoes, trocarPublicacao, memoria, irPara],
  );
  // Edições dos roteiros de vídeo, por id. Ficam aqui, como a personalização dos posts.
  const [roteirosEditados, setRoteirosEditados] = useState<Record<string, EdicaoRoteiro | null>>({});
  const [fotosLidas, setFotosLidas] = useState(false);
  const [zip, setZip] = useState<{ feito: number; total: number } | null>(null);
  const [aviso, setAviso] = useState("");
  const publicados = useMemo(() => publicacoes.filter((p) => p.estado === "publicado"), [publicacoes]);
  const fb = useFeedback(analise, { aprender, decisoesDaConta: daConta?.decisoes, publicados });
  const pendentes = fb.carregado ? analise.posts.filter((p) => !fb.decisoes[p.id]).length : 0;
  // Com conta, a personalização de cada cartão vai para a conta (um pouco depois da última mudança): cor, modelo,
  // foto e texto voltam em outro dia ou aparelho. Falhou (rota ainda sem a migração), fica só aqui, sem aviso.
  const envioPers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const versaoPers = useRef<Record<string, number>>({});
  const mudarPers = (id: string, p: Personalizacao) => {
    const anterior = pers[id];
    const carimbo = anterior?.fidelidade_publicacao ?? analise.posts.find(x => x.id === id)?.fidelidade_publicacao;
    if (carimbo && JSON.stringify(p.edicao ?? null) !== JSON.stringify(anterior?.edicao ?? null)) {
      p = { ...p, fidelidade_publicacao: { ...carimbo, estado: "bloqueado", motivos: ["Texto alterado: salve e aguarde a nova conferência dos fatos."] } };
    }
    const versao = versaoPers.current[id] = (versaoPers.current[id] ?? 0) + 1;
    if ((p.foto ?? null) !== (pers[id]?.foto ?? null)) gravarFoto(analise.id, id, p.foto ?? null);
    setPers((old) => ({ ...old, [id]: p }));
    if (!aprender) return;
    clearTimeout(envioPers.current[id]);
    envioPers.current[id] = setTimeout(() => {
      const vazia = !p.cor && !p.template && !p.foto && !p.edicao && !Object.keys(p.fotos_laminas ?? {}).length;
      void gravarPersonalizacao(analise.id, id, vazia ? null : p).then(r => {
        if (r.fidelidade_publicacao && versaoPers.current[id] === versao) setPers(old => ({ ...old, [id]: { ...old[id], fidelidade_publicacao: r.fidelidade_publicacao } }));
      }).catch(() => undefined);
    }, 800);
  };
  const capas = useCapasAutomaticas(analise, pers, mudarPers, fotosLidas);
  // R18: as fotos das lâminas vão com o post (personalização na conta), para o editor e a publicação.
  useFotosDasLaminas(analise, pers, mudarPers, fotosLidas);
  // Caixa de entrada (Rodada 8): a aba Conversas só aparece com a conta e a caixa ligada no servidor. Quem chega pelo
  // link do aviso (?aba=conversas) vê a aba carregando, em vez de cair em Hoje antes da caixa responder.
  const caixa = useCaixa(aprender);
  // Fotos que não combinam com o negócio (R2): relidas a cada troca de aba, para "Usar mesmo assim" em Sobre você
  // soltar a peça quando a founder volta ao Calendário.
  const fotosFora = useFotosFora(aprender, aba);
  // Reunião de sexta (ou o empurrão da semana sem post publicado), lida só ao abrir Resultados.
  const reuniao = useReuniao(aprender && aba === "resultados");
  const abas = abasDoPainel(memoria, caixa.disponivel);
  const atual: Aba = (aba === "memoria" && !memoria) || (aba === "conversas" && !caixa.disponivel && !(aprender && !caixa.caixa)) ? "hoje" : aba;
  const abasPreparando = [...new Set((preparando ?? []).map((f) => ABA_DO_QUE_FALTA[f]))];
  const avisoDaAba = abasPreparando.includes(atual)
    ? textoPreparando(atual, preparando ?? [])
    : avisoFinal && (atual === "calendario" || atual === "resultados")
      ? avisoFinal
      : "";

  // Imagens criadas com IA voltam do navegador depois de montar (o HTML do servidor não tem localStorage).
  // Só depois de ler (com ou sem fotos) as capas automáticas podem começar: senão pediriam de novo uma capa
  // que a pessoa já tinha guardado.
  useEffect(() => {
    const fotos = lerFotos(analise.id);
    if (!Object.keys(fotos).length) {
      setFotosLidas(true);
      return;
    }
    setPers((old) => {
      const novo = { ...old };
      for (const [id, url] of Object.entries(fotos)) novo[id] = { ...novo[id], foto: novo[id]?.foto ?? url };
      return novo;
    });
    setFotosLidas(true);
  }, [analise.id]);

  async function baixarUma(url: string, nome: string) {
    setAviso("");
    const res = await fetch(url).catch(() => null);
    if (!res?.ok) {
      setAviso("Não deu para baixar essa arte agora. Tente de novo em instantes.");
      return;
    }
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function baixarTudo() {
    setZip({ feito: 0, total: 1 });
    setAviso("");
    try {
      const r = await baixarZip(analise, pers, (feito, total) => setZip({ feito, total }), cenas);
      if (r.falhas) setAviso(`${r.falhas} de ${r.total} imagens não vieram. O ZIP foi baixado com as demais.`);
    } catch (e) {
      setAviso((e as Error).message);
    } finally {
      setZip(null);
    }
  }

  return (
    <section id="resultado" className="flex flex-col bg-papel pb-[calc(4rem+env(safe-area-inset-bottom)+2rem)] lg:pb-20">
      <CapasContexto.Provider value={capas}>
        <CenasContexto.Provider value={contextoCenas}>
          <OrigensContexto.Provider value={contextoOrigens}>
          <PublicacoesContexto.Provider value={contextoPublicacoes}>
          <FotosForaContexto.Provider value={fotosFora}>
          {slotAbas && createPortal(<AbasTopo aba={atual} onAba={onAba} pendentes={pendentes} conversas={caixa.esperando} abas={abas} preparando={abasPreparando} />, slotAbas)}
          {/* "Chegou algo por causa de um post?" fica no cabeçalho, em qualquer aba (só com a conta). */}
          {aprender && slotAcoes && createPortal(<BotaoChegouAlgo compacto onVer={() => onAba("resultados", "titulo-chegou")} />, slotAcoes)}

          {/* key: a aba nova entra com um leve deslize. "backwards" e não "both": transform que fica depois da animação prende as barras fixas dentro da aba. */}
          {/* Na demo do jurado, só opacidade: nada de transform prendendo os botões fixos enquanto o painel entra. */}
          <div key={atual} className={jurado ? "animate-[esmaecer_.35s_ease-out_backwards]" : "animate-[aparecer_.35s_cubic-bezier(.2,.7,.1,1)_backwards]"}>
            {avisoDaAba && (
              <div className="mx-auto w-full max-w-6xl px-4 pt-5">
                <p role="status" aria-live="polite" className="flex items-center gap-2.5 rounded-2xl bg-papel-2 px-4 py-2.5 text-sm text-tinta-2">
                  {preparando && <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pisca rounded-full bg-pauta" />}
                  {avisoDaAba}
                </p>
              </div>
            )}
            {/* Rodada 20: pauta sem IA ou fora da conta, em qualquer aba, antes de tudo. */}
            <FaixaDaPauta analise={analise} foraDaConta={foraDaConta} comConta={memoria} />
            {/* Rodada 17: um aviso por lote quando a capa ficou sem o rosto do founder por falta de foto. */}
            {(atual === "hoje" || atual === "calendario") && <AvisoRostoDoLote analise={analise} />}
            {atual === "hoje" && <Hoje analise={analise} fb={fb} pers={pers} onPers={mudarPers} onBaixar={baixarUma} onAba={onAba} jurado={jurado} />}
            {atual === "calendario" && semEdicao.pauta && (
              <div className="mx-auto w-full max-w-6xl px-4 pt-5">
                <AprovadosSemEdicao dados={semEdicao.pauta} compacto onVer={semEdicao.todas ? () => onAba("resultados", "titulo-sem-edicao") : undefined} />
              </div>
            )}
            {atual === "calendario" && (
              <Calendario
                analise={analise}
                fb={fb}
                pers={pers}
                onPers={mudarPers}
                onBaixar={baixarUma}
                onZip={baixarTudo}
                zip={zip}
                aviso={aviso}
                onNova={onNova}
                roteirosEditados={roteirosEditados}
                onEditarRoteiro={(id, e) => setRoteirosEditados((m) => ({ ...m, [id]: e }))}
                roteirosProvisorios={!!preparando?.includes("roteiros")}
              />
            )}
            {atual === "conversas" && <Conversas estado={caixa} />}
            {atual === "memoria" && (
              <TelaMemoria
                nicho={nichoDaAnalise(analise)}
                pedidosKit={pedidosDaPauta(analise.posts)}
                origemFotos={{ site: analise.brand.sem_site ? undefined : analise.brand.url, instagram: analise.brand.handles?.instagram || undefined }}
                pauta={aprender ? { analiseId: analise.id, dominio: analise.brand.dominio, nome: analise.brand.nome } : undefined}
              />
            )}
            {atual === "resultados" && (
              <div className="mx-auto w-full max-w-6xl space-y-12 px-4 pt-6 sm:pt-10">
                {reuniao && <QuadroDaReuniao reuniao={reuniao} onIr={(destino) => (destino === "ajustes" ? memoria && irPara("ritmo") : onAba(destino))} />}
                <SeusResultados
                  analise={analise}
                  fb={fb}
                  onAbrir={(ancora) => onAba("calendario", ancora)}
                  decisoes={semEdicao.todas}
                  conta={aprender}
                  placar={mostrarPlacar(reuniao)}
                  aprovacao={semEdicao.todas ? <AprovadosSemEdicao dados={semEdicao.todas} discreto /> : null}
                />
                {aprender && (
                  <div className="border-t border-tinta/10 pt-10">
                    <PerfisAlvo />
                  </div>
                )}
                <section aria-labelledby="titulo-concorrentes-aba" className="border-t border-tinta/10 pt-10">
                  <h2 id="titulo-concorrentes-aba" className="font-display text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
                    Concorrentes e o seu mercado
                  </h2>
                  <p className="mt-2 max-w-xl text-tinta-2">O que outras marcas publicam e o que foi bem no seu mercado. Use como referência.</p>
                  <div className="mt-6 max-w-4xl">
                    <Concorrentes analise={analise} />
                  </div>
                </section>
              </div>
            )}
          </div>

          <AbasBaixo aba={atual} onAba={onAba} pendentes={pendentes} conversas={caixa.esperando} abas={abas} preparando={abasPreparando} />
          </FotosForaContexto.Provider>
          </PublicacoesContexto.Provider>
          </OrigensContexto.Provider>
        </CenasContexto.Provider>
      </CapasContexto.Provider>
    </section>
  );
}
