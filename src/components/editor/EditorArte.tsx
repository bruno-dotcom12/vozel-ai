"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Camada, Cena, Fundo, Lamina } from "@/lib/editor/cena";
import { MAX_LAMINAS } from "@/lib/editor/cena";
import { BarraContexto, type AcoesContexto } from "./BarraContexto";
import {
  acharCamada,
  acrescentarCamada,
  acrescentarLamina,
  apagarCamada,
  apagarLamina,
  atualizarCamada,
  duplicarCamada,
  formaNova,
  imagemNova,
  moverLamina,
  mudarFundo,
  novoId,
  ordenarCamada,
  textoNovo,
  TIPO_ARRASTE_FOTO,
  type Ordem,
} from "./cena-ops";
import { carregarFontes, familiasDaCena } from "./fontes";
import { aspecto } from "./geometria";
import { criarHistorico, desfazer, fecharGrupo, refazer, registrar, type Historico } from "./historico";
import { LaminaCena, type LaminaCenaProps } from "@/lib/editor/LaminaCena";
import { Palco } from "./Palco";

export type PainelTrilho = "modelos" | "texto" | "fotos" | "enviar" | "elementos" | "cores";

const TRILHO: { id: PainelTrilho; nome: string }[] = [
  { id: "modelos", nome: "Modelos" },
  { id: "texto", nome: "Texto" },
  { id: "fotos", nome: "Fotos" },
  { id: "enviar", nome: "Enviar" },
  { id: "elementos", nome: "Elementos" },
  { id: "cores", nome: "Cores" },
];

const BOTAO_TOPO =
  "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold text-tinta transition-colors hover:bg-tinta/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-35";

/** Estado do salvamento automático, para a linha "Salvando… / Salvo". */
export type EstadoSalvar = "salvo" | "salvando" | "pendente" | "erro" | "local" | "conflito";

export interface PropsEditor {
  cenaInicial: Cena;
  /** O gancho do post: título do editor. */
  titulo: string;
  marca: LaminaCenaProps["marca"];
  /** Cores da marca, para os seletores e o painel Cores. */
  paleta: string[];
  onFechar: (cena: Cena) => void;
  /** Chamado a cada mudança confirmada (depois de soltar o arrasto, de digitar...). Quem usa salva. */
  onMudar?: (cena: Cena) => void;
  estadoSalvar?: EstadoSalvar;
  resolverMidia?: LaminaCenaProps["resolverMidia"];
  /** Conteúdo dos painéis que dependem de fora (Modelos, Fotos, Enviar). Sem ele, o painel explica. */
  paineis?: Partial<Record<PainelTrilho, (api: ApiEditor) => ReactNode>>;
  /** Área extra no cabeçalho (Pedir ajuste, Baixar). */
  acoesTopo?: (api: ApiEditor) => ReactNode;
}

/** O que os painéis e as ações de fora podem fazer no editor. */
export interface ApiEditor {
  cena: Cena;
  lamina: number;
  selecao: Camada | null;
  /** Troca a cena inteira (um passo do histórico). */
  trocarCena: (c: Cena) => void;
  acrescentar: (c: Camada) => void;
  mudarSelecao: (patch: Partial<Camada>) => void;
  mudarFundo: (f: Fundo) => void;
  trocarLamina: (l: Lamina) => void;
  fecharPainel: () => void;
  abrirPainel: (p: PainelTrilho) => void;
  /** Seleciona a imagem (id, ou "fundo" para a foto do fundo) e liga o Recortar nela. */
  recortar?: (id: string) => void;
}

/**
 * Editor de arte em tela cheia, no molde do Canva: lâmina no centro com seleção, arrastar, alças, guias e texto
 * editado no lugar; barra de contexto em cima; trilho de painéis à esquerda (no celular, embaixo); lâminas embaixo.
 * Desfazer e refazer com histórico, atalhos de teclado. A cena é o documento (src/lib/editor/cena.ts).
 */
export function EditorArte({ cenaInicial, titulo, marca, paleta, onFechar, onMudar, estadoSalvar, resolverMidia, paineis = {}, acoesTopo }: PropsEditor) {
  const [hist, setHist] = useState<Historico<Cena>>(() => criarHistorico(cenaInicial));
  const [lamina, setLamina] = useState(0);
  const [selecao, setSelecao] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  // Modo Recortar: a imagem selecionada (id) ou o fundo da lâmina ("fundo"). Sai sozinho quando a seleção muda.
  const [recortePedido, setRecortePedido] = useState<string | null>(null);
  const [painel, setPainel] = useState<PainelTrilho | null>(null);
  const [fontesProntas, setFontesProntas] = useState(false);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const areaRef = useRef<HTMLDivElement>(null);
  const alturas = useRef<Record<string, number>>({});
  const cena = hist.presente;
  const l = Math.min(lamina, cena.laminas.length - 1);
  const camada = acharCamada(cena, l, selecao);
  const fundoAtual = cena.laminas[l].fundo;
  const recorte =
    recortePedido === "fundo" ? (fundoAtual.tipo === "imagem" && !selecao ? "fundo" : null) : recortePedido && recortePedido === selecao && camada?.tipo === "imagem" ? recortePedido : null;

  // Fontes do Google usadas pela cena, antes de medir texto.
  const familias = familiasDaCena(cena).join("|");
  useEffect(() => {
    let vivo = true;
    void carregarFontes(familias.split("|")).then(() => {
      if (vivo) setFontesProntas(true);
    });
    return () => {
      vivo = false;
    };
  }, [familias]);

  // O palco ocupa o espaço livre, com uma folga em volta para as alças e a alça de girar.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setArea({ w: e.contentRect.width, h: e.contentRect.height }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const prop = aspecto(cena.tamanho);
  const largura = Math.max(120, Math.floor(Math.min(area.w - 48, (area.h - 72) / prop, 1080)));

  /** Registra uma cena nova no histórico e avisa quem salva. `grupo` junta passos seguidos do mesmo tipo. */
  const mudar = useCallback(
    (nova: Cena, grupo: string | null = null) => {
      setHist((h) => registrar(h, nova, grupo));
    },
    [],
  );
  // Quem salva ouve cada mudança confirmada (e o desfazer e o refazer), uma vez por cena: abrir sem mexer não
  // avisa, e uma função `onMudar` nova de quem usa não faz a mesma cena ir de novo.
  const ultimaAvisada = useRef<Cena>(cenaInicial);
  useEffect(() => {
    if (cena === ultimaAvisada.current) return;
    ultimaAvisada.current = cena;
    onMudar?.(comAlturas(cena, alturas.current));
  }, [cena, onMudar]);

  const acoes: AcoesContexto = {
    mudar: (patch, grupo) => selecao && mudar(atualizarCamada(cena, l, selecao, patch, "travada" in patch), grupo ? `${grupo}:${selecao}` : null),
    ordenar: (o: Ordem) => selecao && mudar(ordenarCamada(cena, l, selecao, o)),
    duplicar: () => {
      if (!selecao) return;
      const r = duplicarCamada(cena, l, selecao);
      if (r.id) {
        mudar(r.cena);
        setSelecao(r.id);
      }
    },
    apagar: () => {
      if (!selecao) return;
      mudar(apagarCamada(cena, l, selecao));
      setSelecao(null);
    },
    travar: () => camada && mudar(atualizarCamada(cena, l, camada.id, { travada: !camada.travada }, true)),
    trocarImagem: () => setPainel("fotos"),
    virarFundo: () => {
      if (camada?.tipo !== "imagem") return;
      const semCamada = apagarCamada(cena, l, camada.id);
      mudar(mudarFundo(semCamada, l, { tipo: "imagem", src: camada.src, foco: camada.foco, veu: 0.35, corVeu: "#000000" }));
      setSelecao(null);
    },
    mudarFundo: (f) => mudar(mudarFundo(cena, l, f), "fundo"),
    recortar: (alvo) => {
      if (alvo === "fundo") setSelecao(null);
      setRecortePedido(alvo);
    },
    sairRecorte: () => setRecortePedido(null),
    aproximar: (zoom) => {
      const z = Math.min(3, Math.max(1, Math.round(zoom * 100) / 100));
      if (recorte === "fundo" && fundoAtual.tipo === "imagem") mudar(mudarFundo(cena, l, { ...fundoAtual, zoom: z }), "zoom:fundo");
      else if (recorte && camada?.tipo === "imagem") mudar(atualizarCamada(cena, l, camada.id, { zoom: z }), `zoom:${camada.id}`);
    },
  };

  const api: ApiEditor = {
    cena,
    lamina: l,
    selecao: camada,
    trocarCena: (c) => mudar(c),
    acrescentar: (c) => {
      mudar(acrescentarCamada(cena, l, c));
      setSelecao(c.id);
    },
    mudarSelecao: (patch) => acoes.mudar(patch),
    mudarFundo: (f) => mudar(mudarFundo(cena, l, f)),
    trocarLamina: (nova) => mudar({ ...cena, laminas: cena.laminas.map((x, i) => (i === l ? nova : x)) }),
    fecharPainel: () => setPainel(null),
    abrirPainel: (p) => setPainel(p),
    recortar: (id) => {
      setSelecao(id === "fundo" ? null : id);
      setRecortePedido(id);
    },
  };

  const raiz = useRef<HTMLDivElement>(null);
  const voltar = useRef<HTMLButtonElement>(null);
  function fechar() {
    onFechar(comAlturas(cena, alturas.current));
  }

  // Atalhos: desfazer/refazer, duplicar, apagar, setas (1 px; Shift 10 px), Esc, Enter edita o texto.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) return;
      const cmd = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (cmd && k === "z") {
        e.preventDefault();
        setHist((h) => (e.shiftKey ? refazer(h) : desfazer(h)));
        return;
      }
      if (cmd && k === "y") {
        e.preventDefault();
        setHist(refazer);
        return;
      }
      if (recorte && e.key === "Escape") {
        setRecortePedido(null);
        return;
      }
      // Esc sem nada selecionado: fecha o painel aberto e, sem painel, o editor. Esc de outro diálogo (o do ajuste,
      // por exemplo) não fecha o editor.
      if (!selecao && e.key === "Escape") {
        if (alvo instanceof Node && alvo !== document.body && !raiz.current?.contains(alvo)) return;
        if (painel) setPainel(null);
        else fechar();
        return;
      }
      if (!selecao) return;
      if (cmd && k === "d") {
        e.preventDefault();
        acoes.duplicar();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        acoes.apagar();
        return;
      }
      if (e.key === "Escape") {
        setSelecao(null);
        return;
      }
      if (e.key === "Enter" && camada?.tipo === "texto" && !camada.travada) {
        e.preventDefault();
        setEditando(camada.id);
        return;
      }
      const passo = e.shiftKey ? 10 : 1;
      const seta = { arrowleft: [-passo, 0], arrowright: [passo, 0], arrowup: [0, -passo], arrowdown: [0, passo] }[k];
      if (seta && camada && !camada.travada) {
        e.preventDefault();
        // 1 px da arte de 1080 de largura (na vertical, da altura da arte).
        mudar(atualizarCamada(cena, l, camada.id, { x: camada.x + seta[0] / 1080, y: camada.y + seta[1] / (1080 * prop) }), `setas:${camada.id}`);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  // Soltar as setas fecha o grupo: a próxima sequência vira outro passo do desfazer.
  useEffect(() => {
    const soltar = (e: KeyboardEvent) => e.key.startsWith("Arrow") && setHist(fecharGrupo);
    window.addEventListener("keyup", soltar);
    return () => window.removeEventListener("keyup", soltar);
  }, []);

  // Trocar de lâmina tira a seleção.
  function irParaLamina(i: number) {
    setLamina(i);
    setSelecao(null);
    setEditando(null);
  }

  // Ao abrir: o foco vai para "Voltar" e o resto da página fica inerte (leitor de tela e Tab só andam no editor).
  // Ao fechar, o foco volta para o botão que abriu.
  useEffect(() => {
    const deOnde = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialogo = raiz.current;
    const inertes: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (!(el instanceof HTMLElement) || el === dialogo || el.contains(dialogo) || el.inert) continue;
      el.inert = true;
      inertes.push(el);
    }
    voltar.current?.focus();
    return () => {
      for (const el of inertes) el.inert = false;
      if (deOnde?.isConnected && deOnde !== document.body) deOnde.focus();
    };
  }, []);

  const podeDesfazer = hist.passado.length > 0;
  const podeRefazer = hist.futuro.length > 0;

  return (
    <div ref={raiz} role="dialog" aria-modal="true" aria-label={`Editar arte: ${titulo}`} className="fixed inset-0 z-[60] flex flex-col bg-papel text-tinta">
      {/* Cabeçalho */}
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-tinta/10 bg-white px-2 sm:gap-2 sm:px-3">
        <button ref={voltar} type="button" onClick={fechar} className={BOTAO_TOPO} title="Voltar ao post (Esc)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Voltar
        </button>
        <p className="hidden min-w-0 flex-1 truncate text-sm font-medium text-tinta-2 md:block">{titulo}</p>
        <span className="flex-1 md:hidden" />
        <button type="button" onClick={() => setHist(desfazer)} disabled={!podeDesfazer} className={`${BOTAO_TOPO} w-10 px-0`} aria-label="Desfazer" title="Desfazer (Ctrl+Z)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
          </svg>
        </button>
        <button type="button" onClick={() => setHist(refazer)} disabled={!podeRefazer} className={`${BOTAO_TOPO} w-10 px-0`} aria-label="Refazer" title="Refazer (Ctrl+Shift+Z)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 14l5-5-5-5" />
            <path d="M20 9H10a6 6 0 0 0 0 12h3" />
          </svg>
        </button>
        {estadoSalvar && <EstadoSalvamento estado={estadoSalvar} />}
        {acoesTopo?.(api)}
      </header>

      {/* Barra de contexto */}
      <div className="shrink-0 border-b border-tinta/10 bg-white">
        <BarraContexto cena={cena} camada={camada} fundo={fundoAtual} paleta={paleta} acoes={acoes} recorte={recorte} />
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Trilho (computador) */}
        <nav aria-label="Painéis do editor" className="hidden w-[76px] shrink-0 flex-col items-stretch gap-1 border-r border-tinta/10 bg-white py-2 md:flex">
          {TRILHO.map((t) => (
            <BotaoTrilho key={t.id} t={t} ativo={painel === t.id} onClick={() => setPainel(painel === t.id ? null : t.id)} />
          ))}
        </nav>
        {painel && (
          <aside
            aria-label={TRILHO.find((t) => t.id === painel)?.nome}
            className="absolute inset-x-0 bottom-[calc(4rem+6rem)] z-10 max-h-[50vh] overflow-y-auto rounded-t-3xl border-t border-tinta/10 bg-white p-4 shadow-[0_-20px_40px_-30px_rgba(22,19,15,.4)] md:static md:max-h-none md:w-[300px] md:shrink-0 md:rounded-none md:border-r md:border-t-0 md:shadow-none"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold tracking-[-0.01em]">{TRILHO.find((t) => t.id === painel)?.nome}</h2>
              <button type="button" onClick={() => setPainel(null)} className="text-sm text-tinta-3 underline underline-offset-4 hover:text-tinta" aria-label="Fechar o painel">
                Fechar
              </button>
            </div>
            <ConteudoPainel painel={painel} api={api} paleta={paleta} marca={marca} externo={paineis[painel]} />
          </aside>
        )}

        {/* Palco */}
        <div
          ref={areaRef}
          className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-papel-2"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              setSelecao(null);
              setEditando(null);
            }
          }}
          // Foto arrastada do painel Fotos: entra como uma foto a mais, onde cair, já no Recortar.
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(TIPO_ARRASTE_FOTO)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }}
          onDrop={(e) => {
            const dados = e.dataTransfer.getData(TIPO_ARRASTE_FOTO);
            if (!dados) return;
            e.preventDefault();
            try {
              const f = JSON.parse(dados) as { src: string; largura: number; altura: number; foco: { x: number; y: number } | null };
              const r = areaRef.current?.querySelector("[data-palco]")?.getBoundingClientRect();
              const centro = r ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : undefined;
              const nova = imagemNova(f.src, f.largura, f.altura, prop, f.foco ?? undefined, centro);
              mudar(acrescentarCamada(cena, l, nova));
              setSelecao(nova.id);
              setRecortePedido(nova.id);
            } catch {
              /* arrastar de outro lugar: ignora */
            }
          }}
        >
          {area.w > 0 && (
            <Palco
              cena={cena}
              lamina={l}
              largura={largura}
              marca={marca}
              resolverMidia={resolverMidia}
              selecao={selecao}
              editando={editando}
              onSelecionar={setSelecao}
              onEditar={setEditando}
              onConfirmar={(c) => mudar(c)}
              onAlturas={(a) => {
                alturas.current = { ...alturas.current, ...a };
              }}
              fontesProntas={fontesProntas}
              recorte={recorte}
              onRecortar={(alvo) => {
                setSelecao(alvo);
                setRecortePedido(alvo);
              }}
            />
          )}
        </div>
      </div>

      {/* Lâminas */}
      <Laminas cena={cena} atual={l} marca={marca} resolverMidia={resolverMidia} onIr={irParaLamina} onMudar={mudar} />

      {/* Trilho (celular) */}
      <nav aria-label="Painéis do editor" className="grid h-16 shrink-0 grid-cols-6 border-t border-tinta/10 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {TRILHO.map((t) => (
          <BotaoTrilho key={t.id} t={t} ativo={painel === t.id} onClick={() => setPainel(painel === t.id ? null : t.id)} compacto />
        ))}
      </nav>
    </div>
  );
}

/** Guarda em `h` a altura medida das caixas de texto (o contrato pede, para seleção e guias). */
function comAlturas(cena: Cena, alturas: Record<string, number>): Cena {
  let mudou = false;
  const laminas = cena.laminas.map((l) => ({
    ...l,
    camadas: l.camadas.map((c) => {
      const h = alturas[c.id];
      if (c.tipo !== "texto" || h === undefined || Math.abs(h - c.h) < 0.001) return c;
      mudou = true;
      return { ...c, h: Math.min(2, Math.max(0, Math.round(h * 10000) / 10000)) };
    }),
  }));
  return mudou ? { ...cena, laminas } : cena;
}

function EstadoSalvamento({ estado }: { estado: EstadoSalvar }) {
  const texto = {
    salvo: "Salvo",
    salvando: "Salvando…",
    pendente: "Salvando…",
    erro: "Não salvou. Tentando de novo",
    local: "Salvo neste aparelho",
    conflito: "Mudada em outra aba. Recarregue",
  }[estado];
  const alerta = estado === "erro" || estado === "conflito";
  return (
    <span role="status" aria-live="polite" className={`shrink-0 px-2 text-xs ${alerta ? "text-pauta-escura" : "hidden text-tinta-3 sm:inline"}`}>
      {texto}
    </span>
  );
}

function BotaoTrilho({ t, ativo, onClick, compacto = false }: { t: { id: PainelTrilho; nome: string }; ativo: boolean; onClick: () => void; compacto?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      onClick={onClick}
      className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pauta ${compacto ? "h-full" : "mx-1.5 h-16 rounded-xl"} ${ativo ? "bg-tinta/[0.07] text-tinta" : "text-tinta-2 hover:bg-tinta/[0.04] hover:text-tinta"}`}
    >
      <IconeTrilho id={t.id} />
      {t.nome}
    </button>
  );
}

function ConteudoPainel({
  painel,
  api,
  paleta,
  marca,
  externo,
}: {
  painel: PainelTrilho;
  api: ApiEditor;
  paleta: string[];
  marca: LaminaCenaProps["marca"];
  externo?: (api: ApiEditor) => ReactNode;
}) {
  if (externo) return <>{externo(api)}</>;
  const corTexto = paleta[1] ?? "#16130f";
  if (painel === "texto")
    return (
      <div className="space-y-2">
        <p className="text-sm text-tinta-3">Escolha para pôr na lâmina.</p>
        {(
          [
            ["titulo", "Acrescentar um título", "text-2xl font-extrabold"],
            ["subtitulo", "Acrescentar um subtítulo", "text-lg font-bold"],
            ["corpo", "Acrescentar um texto", "text-sm"],
          ] as const
        ).map(([estilo, nome, classe]) => (
          <button
            key={estilo}
            type="button"
            onClick={() => api.acrescentar(textoNovo(estilo, corTexto))}
            className={`w-full rounded-xl border border-tinta/10 px-4 py-3 text-left transition-colors hover:border-tinta/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${classe}`}
            style={{ fontFamily: estilo === "corpo" ? `"${api.cena.fontes.corpo}", system-ui` : `"${api.cena.fontes.titulo}", system-ui` }}
          >
            {nome}
          </button>
        ))}
      </div>
    );
  if (painel === "elementos") {
    const cor = paleta[2] ?? paleta[0] ?? "#ff4a1c";
    const prop = aspecto(api.cena.tamanho);
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["retangulo", "Quadrado"],
              ["circulo", "Círculo"],
              ["linha", "Linha"],
            ] as const
          ).map(([forma, nome]) => (
            <button
              key={forma}
              type="button"
              onClick={() => api.acrescentar(formaNova(forma, cor, 1 / prop))}
              className="flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border border-tinta/10 text-xs text-tinta-2 hover:border-tinta/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              <span aria-hidden="true" className={forma === "circulo" ? "h-8 w-8 rounded-full" : forma === "linha" ? "h-1 w-10 rounded-full" : "h-8 w-8 rounded-md"} style={{ background: cor }} />
              {nome}
            </button>
          ))}
        </div>
        {marca.logo ? (
          <button
            type="button"
            onClick={() =>
              api.acrescentar({ id: novoId("logo"), tipo: "imagem", src: marca.logo!, x: 0.08, y: 0.06, w: 0.18, h: 0.18 / prop, rotacao: 0, opacidade: 1, travada: false, recorte: "conter", foco: { x: 0.5, y: 0.5 }, raio: 0, logo: true })
            }
            className="flex w-full items-center gap-3 rounded-xl border border-tinta/10 p-3 text-left text-sm hover:border-tinta/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={marca.logo} alt="" className="h-10 w-10 object-contain" />
            Logo da {marca.nome}
          </button>
        ) : (
          <p className="text-sm text-tinta-3">Sem logo da marca guardada. Envie a logo pelo painel Enviar.</p>
        )}
      </div>
    );
  }
  if (painel === "cores") {
    const fundo = api.cena.laminas[api.lamina].fundo;
    return (
      <div className="space-y-4">
        <div>
          <p className="text-sm font-medium text-tinta-2">Fundo desta lâmina</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {[...new Set([...paleta, "#ffffff", "#16130f"].map((c) => c.toLowerCase()))].map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Fundo ${c}`}
                aria-pressed={fundo.tipo === "cor" && fundo.cor.toLowerCase() === c}
                onClick={() => api.mudarFundo({ tipo: "cor", cor: c })}
                className="h-10 w-10 rounded-xl border border-tinta/15 aria-pressed:ring-2 aria-pressed:ring-tinta aria-pressed:ring-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                style={{ background: c }}
              />
            ))}
          </div>
        </div>
        {api.selecao && "cor" in api.selecao && (
          <div>
            <p className="text-sm font-medium text-tinta-2">Cor da camada selecionada</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[...new Set(paleta.map((c) => c.toLowerCase()))].map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Camada ${c}`}
                  onClick={() => api.mudarSelecao({ cor: c } as Partial<Camada>)}
                  className="h-10 w-10 rounded-xl border border-tinta/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
  return <p className="text-sm text-tinta-3">Este painel ainda não está disponível aqui.</p>;
}

/** Miniaturas das lâminas embaixo: ir, acrescentar (em branco ou cópia), apagar, arrastar para mudar a ordem. */
function Laminas({
  cena,
  atual,
  marca,
  resolverMidia,
  onIr,
  onMudar,
}: {
  cena: Cena;
  atual: number;
  marca: LaminaCenaProps["marca"];
  resolverMidia?: LaminaCenaProps["resolverMidia"];
  onIr: (i: number) => void;
  onMudar: (c: Cena) => void;
}) {
  const [arrastando, setArrastando] = useState<number | null>(null);
  const miniatura = 56;
  const prop = aspecto(cena.tamanho);
  const cheia = cena.laminas.length >= MAX_LAMINAS;
  const itens = useMemo(() => cena.laminas.map((x, i) => ({ id: x.id, i })), [cena.laminas]);
  return (
    <div className="flex h-24 shrink-0 items-center gap-2 overflow-x-auto border-t border-tinta/10 bg-white px-3 [scrollbar-width:thin]" role="list" aria-label="Lâminas">
      {itens.map(({ id, i }) => (
        <div
          key={id}
          role="listitem"
          draggable
          onDragStart={() => setArrastando(i)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (arrastando !== null && arrastando !== i) {
              onMudar(moverLamina(cena, arrastando, i));
              onIr(i);
            }
            setArrastando(null);
          }}
          className="group relative shrink-0"
        >
          <button
            type="button"
            onClick={() => onIr(i)}
            aria-current={i === atual ? "true" : undefined}
            aria-label={`Lâmina ${i + 1}`}
            className={`block overflow-hidden rounded-lg border-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${i === atual ? "border-[#ff4a1c]" : "border-transparent hover:border-tinta/20"}`}
            style={{ width: miniatura + 4, height: miniatura * prop + 4 }}
          >
            <span className="pointer-events-none block">
              <LaminaCena cena={cena} lamina={i} largura={miniatura} marca={marca} resolverMidia={resolverMidia} />
            </span>
          </button>
          <span className="pointer-events-none absolute -left-1 -top-1 rounded-full bg-white px-1.5 text-[10px] font-semibold tabular-nums text-tinta-2 shadow-sm">{i + 1}</span>
          {i === atual && (
            <div className="absolute -right-1 -top-1 flex gap-0.5">
              {cena.laminas.length > 1 && (
                <button
                  type="button"
                  aria-label={`Apagar a lâmina ${i + 1}`}
                  title="Apagar lâmina"
                  onClick={() => {
                    onMudar(apagarLamina(cena, i));
                    onIr(Math.max(0, i - 1));
                  }}
                  // Área de toque de 44 px, marca visível de 24 px no canto da miniatura.
                  className="group/apagar -mr-3 -mt-3 flex h-11 w-11 items-center justify-center rounded-full text-tinta-2 hover:text-pauta-escura focus-visible:outline-2 focus-visible:outline-pauta"
                >
                  <span aria-hidden="true" className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-sm shadow">
                    ×
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      <MenuNovaLamina
        cheia={cheia}
        onNova={(modo) => {
          const r = acrescentarLamina(cena, atual, modo);
          onMudar(r.cena);
          onIr(r.indice);
        }}
      />
    </div>
  );
}

/** "+" das lâminas: um botão só, com o menu "em branco" ou "duplicar esta". */
function MenuNovaLamina({ cheia, onNova }: { cheia: boolean; onNova: (modo: "branca" | "duplicar") => void }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => !raiz.current?.contains(e.target as Node) && setAberto(false);
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc fecha só o menu, não o editor.
      e.stopPropagation();
      setAberto(false);
    };
    document.addEventListener("pointerdown", fora, true);
    document.addEventListener("keydown", tecla, true);
    return () => {
      document.removeEventListener("pointerdown", fora, true);
      document.removeEventListener("keydown", tecla, true);
    };
  }, [aberto]);
  const item = "block w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-tinta/[0.05] focus-visible:outline-2 focus-visible:outline-pauta";
  return (
    <div ref={raiz} className="relative shrink-0">
      <button
        type="button"
        disabled={cheia}
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        title={cheia ? `Até ${MAX_LAMINAS} lâminas` : "Acrescentar lâmina"}
        className="flex h-[74px] w-14 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-tinta/25 text-tinta-2 hover:border-tinta/50 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-pauta"
      >
        <span aria-hidden="true" className="text-xl leading-none">
          +
        </span>
        <span className="text-[10px] font-semibold">Lâmina</span>
      </button>
      {aberto && (
        <div role="menu" className="fixed bottom-28 right-3 z-[70] w-52 rounded-2xl border border-tinta/10 bg-white p-1.5 shadow-[0_24px_60px_-24px_rgba(22,19,15,.4)]">
          {(
            [
              ["branca", "Lâmina em branco"],
              ["duplicar", "Duplicar esta lâmina"],
            ] as const
          ).map(([modo, nome]) => (
            <button
              key={modo}
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setAberto(false);
                onNova(modo);
              }}
            >
              {nome}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function IconeTrilho({ id }: { id: PainelTrilho }) {
  const p = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (id === "modelos")
    return (
      <svg {...p}>
        <rect x="3.5" y="3.5" width="7" height="9" rx="1.5" />
        <rect x="13.5" y="3.5" width="7" height="5" rx="1.5" />
        <rect x="13.5" y="11.5" width="7" height="9" rx="1.5" />
        <rect x="3.5" y="15.5" width="7" height="5" rx="1.5" />
      </svg>
    );
  if (id === "texto")
    return (
      <svg {...p}>
        <path d="M5 6V4h14v2M12 4v16M9 20h6" />
      </svg>
    );
  if (id === "fotos")
    return (
      <svg {...p}>
        <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
        <circle cx="9" cy="10" r="1.8" />
        <path d="M20.5 16l-5-5-8.5 8.5" />
      </svg>
    );
  if (id === "enviar")
    return (
      <svg {...p}>
        <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-3" />
      </svg>
    );
  if (id === "elementos")
    return (
      <svg {...p}>
        <circle cx="8" cy="8" r="4" />
        <rect x="13" y="13" width="7" height="7" rx="1.5" />
        <path d="M14 4l3.5 6h-7z" />
      </svg>
    );
  return (
    <svg {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="9" cy="9" r="1.2" fill="currentColor" />
      <circle cx="15" cy="9" r="1.2" fill="currentColor" />
      <circle cx="8.5" cy="14" r="1.2" fill="currentColor" />
    </svg>
  );
}
