"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AvisoSemCreditos, useCustoDaAcao } from "@/components/creditos/Creditos";
import { textoDoCustoDasImagens } from "@/lib/client/creditos";
import { createPortal } from "react-dom";
import { criarImagemIA, type Personalizacao } from "@/lib/client/artes";
import { ErroConta, pedirConta } from "@/lib/client/conta";
import {
  descreverMidia,
  enviarFotos,
  liberarMarca,
  listarMidias,
  mensagemDasMidias,
  quemAparece,
  resumoDoEnvio,
  selosDaMidia,
  srcDaMidia,
  temMarcaDeFora,
  type Midia,
  type Selo,
} from "@/lib/client/midias";
import { clienteRosto, mensagemDoRosto, midiaDaGerada, modoExemploRosto } from "@/lib/client/rosto";
import { VARIACOES_POR_BASE } from "@/lib/rosto/estilos";
import type { Cena } from "@/lib/editor/cena";
import { cenaDoModelo, type FotoInfo } from "@/lib/editor/do-modelo";
import { LaminaCena, type MarcaCena } from "@/lib/editor/LaminaCena";
import type { Analise, PostGerado, TemplateId } from "@/lib/types";
import { AjusteFeito, PedirAjuste } from "@/components/estudio/PedirAjuste";
import { TIPO_ARRASTE_FOTO, atualizarCamada } from "./cena-ops";
import { laminaComFoto } from "@/lib/editor/arrumar";
import type { ApiEditor } from "./EditorArte";

const NOMES_MODELO: Record<TemplateId, string> = {
  "capa-gancho": "Carrossel com capa",
  lista: "Lista numerada",
  citacao: "Citação",
  "dado-impacto": "Dado de impacto",
  "print-x": "Print de post",
  bastidor: "Bastidor",
  "antes-depois": "Antes e depois",
  checklist: "Checklist",
};

const BOTAO =
  "inline-flex h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-40";

// ---------- Modelos ----------

/** Recomeça a lâmina atual a partir de um dos 8 modelos, com confirmação (o que foi mudado nela se perde). */
export function PainelModelos({
  api,
  analise,
  post,
  marca,
  foto = null,
  cor = null,
  fotoInfo = null,
}: {
  api: ApiEditor;
  analise: Analise;
  post: PostGerado;
  marca: MarcaCena;
  /** Foto da capa e o que se sabe dela (rosto, foco): o modelo recorta igual ao cartão. */
  foto?: string | null;
  cor?: string | null;
  fotoInfo?: FotoInfo | null;
}) {
  const [escolhido, setEscolhido] = useState<TemplateId | null>(null);
  const modelos = Object.keys(NOMES_MODELO) as TemplateId[];
  const cenas = useRef<Partial<Record<TemplateId, Cena>>>({});
  const cenaDe = (t: TemplateId) => (cenas.current[t] ??= cenaDoModelo(post, analise.brand, t, api.cena.tamanho, foto, { tom: analise.tom_de_voz, cor, fotoInfo }));

  function aplicar(t: TemplateId) {
    const modelo = cenaDe(t);
    const l = modelo.laminas[Math.min(api.lamina, modelo.laminas.length - 1)];
    api.trocarLamina({ ...l, id: api.cena.laminas[api.lamina].id });
    setEscolhido(null);
  }

  return (
    <div>
      <p className="text-sm text-tinta-3">Recomece esta lâmina a partir de um modelo, com o texto do post.</p>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {modelos.map((t) => {
          const c = cenaDe(t);
          return (
            <li key={t}>
              <button
                type="button"
                onClick={() => setEscolhido(t)}
                aria-pressed={escolhido === t}
                className="block w-full overflow-hidden rounded-xl border border-tinta/10 text-left hover:border-tinta/30 aria-pressed:border-[#ff4a1c] aria-pressed:ring-2 aria-pressed:ring-[#ff4a1c]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                <span className="pointer-events-none block">
                  <LaminaCena cena={c} lamina={Math.min(api.lamina, c.laminas.length - 1)} largura={124} marca={marca} />
                </span>
                <span className="block px-2 py-1.5 text-xs font-medium text-tinta-2">{NOMES_MODELO[t]}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {escolhido && (
        <div role="alertdialog" aria-label="Confirmar modelo" className="sticky bottom-0 mt-3 rounded-2xl border border-tinta/10 bg-papel p-3">
          <p className="text-sm text-tinta">Recomeçar esta lâmina como {NOMES_MODELO[escolhido]}? O que você mudou nela sai. Dá para desfazer.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => aplicar(escolhido)} className={`${BOTAO} bg-tinta text-papel hover:bg-tinta-2`}>
              Recomeçar
            </button>
            <button type="button" onClick={() => setEscolhido(null)} className={`${BOTAO} border border-tinta/15`}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Fotos ----------

/** Bastidor ou resultado (antes e depois, dado): onde a foto real conta mais. */
function tipoDoPost(post: PostGerado, pers: Personalizacao): "bastidor" | "resultado" | null {
  const t = pers.template ?? post.template;
  if (t === "bastidor" || post.formato === "bastidor-founder") return "bastidor";
  if (t === "antes-depois" || t === "dado-impacto" || post.formato === "antes-depois" || post.formato === "dado-impacto") return "resultado";
  return null;
}

/**
 * Fotos da biblioteca da conta, na ordem do que combina com o texto do post, e a imagem ilustrativa por IA.
 * Com uma imagem selecionada, tocar troca a imagem dela; sem seleção, acrescenta. "Fundo" põe a foto atrás de tudo.
 */
export function PainelFotos({ api, analise, post, pers, conta }: { api: ApiEditor; analise: Analise; post: PostGerado; pers: Personalizacao; conta: boolean }) {
  const [midias, setMidias] = useState<Midia[] | null>(conta ? null : []);
  const [erro, setErro] = useState("");
  const [criando, setCriando] = useState(false);
  const imagemSelecionada = api.selecao?.tipo === "imagem" ? api.selecao : null;
  const laminaAtual = api.cena.laminas[api.lamina];
  const laminaComImagem = laminaAtual.fundo.tipo === "imagem" || laminaAtual.camadas.some((c) => c.tipo === "imagem" && !c.logo);
  const rotuloPor = imagemSelecionada ? "Trocar pela" : laminaComImagem ? "Trocar a foto da lâmina pela" : "Pôr na lâmina a";
  const slide = post.slides[Math.min(api.lamina, post.slides.length - 1)];
  const para = [post.gancho, slide?.titulo].filter(Boolean).join(". ");

  const exemplo = modoExemploRosto();
  const [variacao, setVariacao] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  useEffect(() => {
    if (!conta) return;
    let vivo = true;
    // No modo de exemplo, as criadas com IA aprovadas do exemplo entram na frente.
    const aprovadasDoExemplo = exemplo
      ? clienteRosto()
          .estado()
          .then((e) => e.geradas.filter((g) => g.estado === "aprovada").map(midiaDaGerada), () => [] as Midia[])
      : Promise.resolve([] as Midia[]);
    Promise.all([listarMidias({ para, limite: 60, usaveis: true }), aprovadasDoExemplo]).then(
      // A ordem vem do servidor: o que combina primeiro, foto com marca de fora por último.
      ([m, ia]) => vivo && setMidias([...ia, ...m]),
      (e) => {
        if (!vivo) return;
        setErro(mensagemDasMidias(e));
        setMidias([]);
      },
    );
    return () => {
      vivo = false;
    };
  }, [conta, para, exemplo]);

  /** "Criar variação desta": pede variações da foto ao servidor; elas voltam em Suas fotos para aprovar. */
  async function criarVariacao(m: Midia) {
    setVariacao(null);
    try {
      const novas = await clienteRosto().gerar({ estilos: [], base_midia_id: m.id });
      const n = novas.length || VARIACOES_POR_BASE;
      setVariacao({ tipo: "ok", texto: `Pedimos ${n} variações desta foto. Elas aparecem em Sobre você, Suas fotos, para você aprovar.` });
    } catch (e) {
      setVariacao({ tipo: "erro", texto: e instanceof ErroConta && e.status === 403 ? "Autorize em Sobre você, Suas fotos, antes de criar fotos com IA." : mensagemDoRosto(e) });
    }
  }

  // Aviso de uma linha depois de pôr a foto (foto criada com IA em bastidor ou resultado; foto que foi para o fundo).
  const [aviso, setAviso] = useState<string | null>(null);
  const tipoPost = tipoDoPost(post, pers);

  function usar(src: string, foco?: { x: number; y: number }, comoFundo = false, criadaComIA = false) {
    const avisoIA = criadaComIA && tipoPost ? `Em ${tipoPost === "bastidor" ? "bastidor" : "post de resultado"}, a foto real passa mais verdade.` : null;
    setAviso(avisoIA);
    if (comoFundo) {
      api.mudarFundo({ tipo: "imagem", src, foco: foco ?? { x: 0.5, y: 0.5 }, veu: 0.35, corVeu: "#000000" });
      return;
    }
    if (imagemSelecionada) {
      api.trocarCena(atualizarCamada(api.cena, api.lamina, imagemSelecionada.id, { src, foco: foco ?? { x: 0.5, y: 0.5 } }));
      return;
    }
    // Nunca por cima do texto (arrumar da Forja): lâmina sem foto é recomposta como o modelo com foto (faixa da foto
    // e o texto no espaço que sobra); lâmina com foto troca a foto dela, no mesmo lugar (o desfazer volta). Uma
    // segunda foto só pelo arrastar. A foto entra selecionada, com o Recortar ligado.
    const nova = laminaComFoto(api.cena, api.lamina, src, { foco: foco ?? null });
    api.trocarCena(nova);
    const l = nova.laminas[api.lamina];
    const id = l.camadas.find((c) => c.tipo === "imagem" && !c.logo && c.src === src)?.id ?? (l.fundo.tipo === "imagem" && l.fundo.src === src ? "fundo" : null);
    if (id) api.recortar?.(id);
  }

  // Rodada 11: a imagem ilustrativa é uma capa por IA (créditos do piloto); sem saldo, o botão vira o aviso.
  const custoCapa = useCustoDaAcao("capa_ia");

  async function ilustrativa() {
    setCriando(true);
    setErro("");
    try {
      const r = await criarImagemIA(analise, post, pers, 1 + Math.floor(Math.random() * 50));
      usar(r.url, undefined, !imagemSelecionada);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCriando(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-tinta-3">{imagemSelecionada ? "Escolha uma foto para trocar a imagem selecionada." : laminaComImagem ? "Escolha uma foto para trocar a foto da lâmina." : "Escolha uma foto para pôr na lâmina."}</p>
      {custoCapa && !custoCapa.cabe ? (
        <AvisoSemCreditos />
      ) : (
        <>
          <button type="button" onClick={() => void ilustrativa()} disabled={criando} aria-busy={criando} className={`${BOTAO} w-full border border-tinta/15 hover:border-tinta/40`}>
            <span aria-hidden="true" className="mr-2 h-2 w-2 rounded-full bg-pauta" />
            {criando ? "Criando a imagem… (20 a 40 s)" : "Criar imagem ilustrativa"}
          </button>
          <p className="-mt-2 text-xs text-tinta-3">
            Sem rosto de pessoa real e sem texto na imagem.{custoCapa ? ` A imagem ${textoDoCustoDasImagens(custoCapa.creditos)}.` : ""}
          </p>
        </>
      )}
      {erro && (
        <p role="alert" className="text-sm text-pauta-escura">
          {erro}
        </p>
      )}
      {!conta && <p className="text-sm text-tinta-2">Entre na sua conta para usar as suas fotos aqui.</p>}
      {conta && midias === null && <div className="grid grid-cols-2 gap-2" aria-hidden>{[0, 1, 2, 3].map((k) => <div key={k} className="aspect-square animate-pulse rounded-xl bg-papel-2" />)}</div>}
      {conta && midias?.length === 0 && !erro && <p className="text-sm text-tinta-2">Nenhuma foto ainda. Envie as suas pelo painel Enviar.</p>}
      {aviso && (
        <p role="status" className="rounded-xl bg-limao/40 px-3 py-2 text-sm leading-snug text-tinta">
          {aviso}
        </p>
      )}
      {variacao && (
        <p role={variacao.tipo === "erro" ? "alert" : "status"} className={`text-sm ${variacao.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {variacao.texto}
        </p>
      )}
      {midias && midias.length > 0 && (
        <ul className="grid grid-cols-2 gap-x-2 gap-y-3" aria-label="Suas fotos">
          {midias.map((m) => {
            const d = descreverMidia(m);
            const selos = selosDaMidia(m);
            // Criada de exemplo não é mídia da conta: vai pela URL pública dela.
            const src = m.origem === "gerada_ia" && m.url.startsWith("/exemplos/") ? m.url : `midia:${m.id}`;
            const daIA = m.origem === "gerada_ia";
            const usarNaLamina = () => usar(src, m.analise?.foco, false, daIA);
            const podeVariar = m.origem !== "gerada_ia" && quemAparece(m) === "founder";
            return (
              <li key={m.id} className="flex min-w-0 flex-col">
                <button
                  type="button"
                  onClick={usarNaLamina}
                  // Arrastar a foto até a lâmina acrescenta uma foto a mais, onde ela cair.
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(TIPO_ARRASTE_FOTO, JSON.stringify({ src, largura: m.largura, altura: m.altura, foco: m.analise?.foco ?? null }));
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  title={`${d.titulo}. Arraste até a lâmina para pôr mais uma foto.`}
                  aria-label={`${rotuloPor} foto: ${d.titulo}`}
                  className="block aspect-square w-full overflow-hidden rounded-xl bg-papel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  <img src={m.url || srcDaMidia(m.id)} alt="" className="h-full w-full object-cover" loading="lazy" />
                </button>
                {selos.length > 0 && (
                  <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Sobre a foto">
                    {selos.map((x) => (
                      <li key={x.tipo}>
                        <SeloFoto selo={x} />
                      </li>
                    ))}
                  </ul>
                )}
                {temMarcaDeFora(m) && (
                  <button
                    type="button"
                    onClick={() =>
                      void liberarMarca(m.id, true).then(
                        (nova) => setMidias((l) => l?.map((x) => (x.id === nova.id ? nova : x)) ?? l),
                        (e) => setErro(mensagemDasMidias(e)),
                      )
                    }
                    className="mt-1 self-start text-xs font-semibold text-pauta-escura underline decoration-pauta/40 underline-offset-2 hover:decoration-pauta focus-visible:outline-2 focus-visible:outline-pauta"
                  >
                    Usar mesmo assim
                  </button>
                )}
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs font-semibold">
                  <button type="button" onClick={usarNaLamina} className="inline-flex min-h-11 items-center text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-pauta">
                    {imagemSelecionada ? "Trocar" : laminaComImagem ? "Trocar a foto da lâmina" : "Pôr na lâmina"}
                  </button>
                  <button
                    type="button"
                    onClick={() => usar(src, m.analise?.foco, true, daIA)}
                    className="inline-flex min-h-11 items-center text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-pauta"
                    aria-label={`Usar de fundo: ${d.titulo}`}
                  >
                    Usar de fundo
                  </button>
                  {podeVariar && (
                    <button
                      type="button"
                      onClick={() => void criarVariacao(m)}
                      className="inline-flex min-h-11 items-center text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-pauta"
                    >
                      Criar variação desta
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Selo de uma foto no painel: "Você", "Foto pessoal", "Marca X"... */
function SeloFoto({ selo }: { selo: Selo }) {
  const cor =
    selo.tipo === "ia"
      ? "bg-tinta/85 text-papel"
      : selo.tipo === "marca"
      ? "bg-pauta/10 text-pauta-escura"
      : selo.tipo === "voce" || selo.tipo === "combina"
        ? "bg-aprovado/10 text-aprovado"
        : "bg-tinta/[0.06] text-tinta-2";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${cor}`}>{selo.texto}</span>;
}

// ---------- Enviar ----------

/** Enviar fotos para a biblioteca direto do editor. Depois de enviar, abre o painel Fotos. */
export function PainelEnviar({ conta, onEnviadas }: { conta: boolean; onEnviadas: () => void }) {
  const [enviando, setEnviando] = useState<{ feitas: number; total: number } | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  if (!conta) return <p className="text-sm text-tinta-2">Entre na sua conta para enviar as suas fotos. Elas ficam guardadas para os próximos posts.</p>;

  async function enviar(arquivos: File[]) {
    if (!arquivos.length) return;
    setAviso(null);
    setEnviando({ feitas: 0, total: arquivos.length });
    try {
      const r = await enviarFotos(arquivos, (feitas, total) => setEnviando({ feitas, total }));
      const resumo = resumoDoEnvio(r);
      setAviso({ tipo: resumo.tipo, texto: resumo.texto });
      if (r.midias.length) onEnviadas();
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDasMidias(e) });
    } finally {
      setEnviando(null);
      if (campo.current) campo.current.value = "";
    }
  }

  return (
    <div className="space-y-3">
      <label
        className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-tinta/20 px-4 py-8 text-center hover:border-tinta/40 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pauta"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void enviar([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/") || /\.heic$/i.test(f.name)));
        }}
      >
        <span className="text-sm font-semibold text-tinta">{enviando ? `Enviando ${enviando.feitas} de ${enviando.total}…` : "Escolher fotos"}</span>
        <span className="text-xs text-tinta-3">ou arraste para cá. JPEG, PNG, WebP ou HEIC, até 15 MB cada.</span>
        <input ref={campo} type="file" accept="image/*,.heic,.heif" multiple className="sr-only" disabled={!!enviando} onChange={(e) => void enviar([...(e.target.files ?? [])])} />
      </label>
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}
    </div>
  );
}

// ---------- Pedir ajuste no editor ----------

type RespostaCena = { status: "ok"; cena: Cena; mudancas: string[] } | { status: "pergunta"; pergunta: string };

async function ajustarCena(analiseId: string, postId: string, cena: Cena, lamina: number, instrucao: string): Promise<RespostaCena> {
  const r = await pedirConta<Partial<{ status: string; cena: Cena; mudancas: unknown; pergunta: unknown }>>("/api/conta/cenas/ajustar", {
    method: "POST",
    body: JSON.stringify({ analise_id: analiseId, post_id: postId, cena, lamina_atual: lamina, instrucao }),
  });
  if (r.status === "pergunta" && typeof r.pergunta === "string") return { status: "pergunta", pergunta: r.pergunta };
  if (r.status === "ok" && r.cena) return { status: "ok", cena: r.cena, mudancas: Array.isArray(r.mudancas) ? r.mudancas.filter((m): m is string => typeof m === "string") : [] };
  throw new Error("O ajuste não voltou direito. Tente de novo.");
}

const CELULAR = "(max-width: 767px)";
function assinarTela(avisar: () => void) {
  const m = window.matchMedia?.(CELULAR);
  m?.addEventListener?.("change", avisar);
  return () => m?.removeEventListener?.("change", avisar);
}
/** Tela de celular (abaixo do md): o painel do ajuste vira folha de baixo. */
function useCelular(): boolean {
  return useSyncExternalStore(assinarTela, () => !!window.matchMedia?.(CELULAR).matches, () => false);
}

/**
 * Onde o painel do ajuste fica, em estilo inline (não depende de classe gerada): no celular, folha de baixo na
 * largura inteira; no computador, painel à direita abaixo do cabeçalho, inteiro na tela.
 */
function lugarDoPainel(celular: boolean): React.CSSProperties {
  return celular
    ? { position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 95, maxHeight: "88vh", overflowY: "auto", paddingBottom: "env(safe-area-inset-bottom)" }
    : { position: "fixed", top: 64, right: 16, width: 416, maxHeight: "calc(100vh - 80px)", overflowY: "auto", zIndex: 95 };
}

/** "Pedir ajuste" no topo do editor: texto ou voz, a IA muda a cena; o resultado entra no histórico (desfaz). */
export function AjusteNoEditor({
  api,
  analiseId,
  postId,
  aoAjustar,
}: {
  api: ApiEditor;
  analiseId: string;
  postId: string;
  /** A cena antes e depois do ajuste (quem usa separa o que o founder mudou à mão do que a IA mudou). */
  aoAjustar?: (antes: Cena, depois: Cena) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [feito, setFeito] = useState<{ mudancas: string[]; anterior: Cena } | null>(null);
  const celular = useCelular();
  const fechar = () => {
    setAberto(false);
    setFeito(null);
  };
  return (
    <div>
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => {
          setFeito(null);
          setAberto((a) => !a);
        }}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-tinta/[0.06] px-3 text-sm font-semibold text-tinta hover:bg-tinta/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta sm:px-4"
      >
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-pauta" />
        <span className="hidden sm:inline">Pedir ajuste</span>
        <span className="sm:hidden">Ajuste</span>
      </button>
      {(aberto || feito) &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            {celular && <div aria-hidden="true" onClick={fechar} style={{ position: "fixed", inset: 0, zIndex: 94, background: "rgba(22,19,15,.35)" }} />}
            <div
              role="dialog"
              aria-label="Pedir ajuste"
              style={lugarDoPainel(celular)}
              className={`border border-tinta/10 bg-white p-2 shadow-[0_24px_60px_-24px_rgba(22,19,15,.4)] ${celular ? "rounded-t-3xl" : "rounded-3xl"}`}
            >
              {celular && <span aria-hidden="true" className="mx-auto mb-1 mt-1 block h-1 w-10 rounded-full bg-tinta/15" />}
              {aberto && (
                <PedirAjuste<{ cena: Cena; mudancas: string[] }>
                  oQue="esta arte"
                  exemplo="Ex.: título maior e em branco, tira o círculo e põe a foto do consultório no fundo"
                  ajustar={async (instrucao) => {
                    const r = await ajustarCena(analiseId, postId, api.cena, api.lamina, instrucao);
                    return r.status === "ok" ? { status: "ok", resultado: { cena: r.cena, mudancas: r.mudancas } } : r;
                  }}
                  onAjustado={(r) => {
                    setFeito({ mudancas: r.mudancas, anterior: api.cena });
                    setAberto(false);
                    aoAjustar?.(api.cena, r.cena);
                    api.trocarCena(r.cena);
                  }}
                  onFechar={() => setAberto(false)}
                />
              )}
              {feito && !aberto && (
                <AjusteFeito
                  mudancas={feito.mudancas}
                  onDesfazer={() => {
                    api.trocarCena(feito.anterior);
                    setFeito(null);
                  }}
                  onOutro={() => {
                    setFeito(null);
                    setAberto(true);
                  }}
                  onFechar={() => setFeito(null)}
                />
              )}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}

// ---------- Baixar ----------

function salvarArquivo(blob: Blob, nome: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Baixar a lâmina atual em PNG ou todas num ZIP. `png` desenha uma lâmina (da conta, já salva, ou da cena local). */
export function BaixarNoEditor({ api, nome, png }: { api: ApiEditor; nome: string; png: (cena: Cena, lamina: number) => Promise<Blob> }) {
  const [aberto, setAberto] = useState(false);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const n = api.cena.laminas.length;

  async function baixar(todas: boolean) {
    setErro("");
    setAberto(false);
    try {
      if (!todas || n === 1) {
        setBaixando("Preparando a imagem…");
        salvarArquivo(await png(api.cena, api.lamina), `${nome}${n > 1 ? `-lamina-${api.lamina + 1}` : ""}.png`);
        return;
      }
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (let i = 0; i < n; i++) {
        setBaixando(`Preparando ${i + 1} de ${n}…`);
        zip.file(`lamina-${i + 1}.png`, await png(api.cena, i));
      }
      salvarArquivo(await zip.generateAsync({ type: "blob" }), `${nome}.zip`);
    } catch {
      setErro("Não deu para baixar agora. Tente de novo.");
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        disabled={!!baixando}
        className="inline-flex h-11 shrink-0 items-center rounded-full bg-tinta px-3 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60 sm:px-4"
      >
        {baixando ?? "Baixar"}
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-12 z-[70] w-56 rounded-2xl border border-tinta/10 bg-white p-1.5 shadow-[0_24px_60px_-24px_rgba(22,19,15,.4)]">
          <button type="button" role="menuitem" onClick={() => void baixar(false)} className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-tinta/[0.05]">
            Esta lâmina (PNG)
          </button>
          {n > 1 && (
            <button type="button" role="menuitem" onClick={() => void baixar(true)} className="w-full rounded-xl px-3 py-2 text-left text-sm hover:bg-tinta/[0.05]">
              Todas as {n} lâminas (ZIP)
            </button>
          )}
        </div>
      )}
      {erro && (
        <p role="alert" className="absolute right-0 top-12 w-56 rounded-xl bg-pauta/10 px-3 py-2 text-xs text-pauta-escura">
          {erro}
        </p>
      )}
    </div>
  );
}

