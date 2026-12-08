"use client";

/* eslint-disable @next/next/no-img-element */
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AvisoSemCreditos, useCustoDaAcao } from "@/components/creditos/Creditos";
import { textoDoCustoDasImagens } from "@/lib/client/creditos";
import {
  LIMITES_EDICAO,
  TEMPLATES_COM_FOTO,
  artesProntas,
  criarImagemIA,
  postEditado,
  temEdicao,
  totalDeLaminas,
  urlArte,
  type EdicaoPost,
  type Personalizacao,
} from "@/lib/client/artes";
import { marcarSemCapa } from "@/lib/client/capas";
import { edicaoDoAjuste, pedirAjuste } from "@/lib/client/ajuste";
import { abrirNoCanva, estadoCanva, mostrarAbrindo } from "@/lib/client/canva";
import type { EscolhaRecusa } from "@/lib/client/aprendizado";
import type { Analise, PostGerado, Rede, TemplateId } from "@/lib/types";
import { urlCanva } from "./canva";
import { CapasContexto } from "./capas-contexto";
import { CarrosselArte, SetaLamina } from "./CarrosselArte";
import { AprovarRecusar, JaPostei, Recusado } from "./JaPostei";
import { AvisoFotoDoFounder } from "./AvisoFotoDoFounder";
import { AvisoRostoNoCartao } from "./AvisoRostoNoCartao";
import { useRostoNoCartao } from "./useRostoNoCartao";
import { AjusteFeito, PedirAjuste } from "./PedirAjuste";
import { CenasContexto } from "@/components/editor/cenas-contexto";
import { veioDoPost, type VeioDe } from "@/lib/client/origens";
import { comViral } from "@/lib/origens/viral";
import { OrigensContexto } from "./origens-contexto";
import { LIMITE_LEGENDA, NOME_REDE_PUBLICAR, pecaDaRede as lerPeca, publicavel, type Checagem, type Peca } from "@/lib/client/publicar";
import { PublicacoesContexto } from "./publicacoes-contexto";
import { PorQueEste, ViraisParecidos, porQueDoPost } from "./PorQueEste";
import { Publicar, publicacaoDe } from "./Publicar";
import { EditorDoPost, marcaDaAnalise } from "@/components/editor/EditorDoPost";
import { apagarCenaLocal, gravarCenaLocal, hashCena, lerCenaLocal } from "@/components/editor/salvar";
import { apagarCenaDaConta, gravarCenaNaConta, lerCenaDaConta, pngDaCenaLocal, urlPngDaCena } from "@/lib/client/cenas";
import { aplicarPostNaCena } from "@/lib/editor/vinculos";
import { temItemSalvavel } from "@/lib/material/dm";
import { ITEM_PREENCHER, itensDeRevisao } from "@/lib/motor/revisao";
import { BOTAO_SECUNDARIO, OrigemDaHistoria, SeloFounder, TresLinhas, comLacunas } from "./Partes";
import { FotosForaContexto, contextoDaCapa } from "./fotos-fora-contexto";
import { pedirFotosDoKit } from "./kit";
import { MaterialPorDm } from "./MaterialPorDm";
import { FalasUsadasNoPost, PerguntaDaFala } from "./FalaNoCartao";
import { legendaParaMostrar, usePalavraAprovada } from "./palavraMaterial";
import { nichoDaAnalise } from "./nicho";
import { RevisaoNiveis } from "./RevisaoNiveis";
import { NOMES_REDE, diaCurto, nomeDoPadrao, padraoLegivel } from "./rotulos";
import type { Escolha, Postado } from "./useFeedback";

export const NOMES_TEMPLATE: Record<TemplateId, string> = {
  "capa-gancho": "Carrossel com capa",
  lista: "Lista numerada",
  citacao: "Citação",
  "dado-impacto": "Dado de impacto",
  "print-x": "Print de post",
  bastidor: "Bastidor",
  "antes-depois": "Antes e depois",
  checklist: "Checklist",
};

const ORDEM_REDES: Rede[] = ["instagram", "linkedin", "x", "facebook"];
const LACUNA = /\[PREENCHER/i;

/** O post tem um [PREENCHER] em algum texto visível (capa, lâminas ou legendas). */
function temLacuna(p: PostGerado): boolean {
  return [p.gancho, ...p.slides.flatMap((s) => [s.titulo, s.texto]), ...Object.values(p.legendas ?? {})].some((t) => LACUNA.test(t ?? ""));
}

/** Um [PREENCHER] no formulário: o campo (data-campo), a rede da legenda e onde ele começa no texto. */
interface Marcador {
  campo: string;
  rede?: Rede;
  inicio: number;
}

/**
 * Todos os [PREENCHER] da peça, na ordem do formulário: capa, lâminas e a legenda de cada rede (a principal primeiro).
 * Lê o rascunho da vez, então o que a founder já completou sai da lista. Arte do editor: só as legendas.
 */
export function marcadoresDo(r: Rascunho, post: PostGerado, soLegendas = false): Marcador[] {
  const out: Marcador[] = [];
  const achar = (campo: string, texto: string | undefined, rede?: Rede) => {
    for (const m of (texto ?? "").matchAll(/\[PREENCHER[^\]]*\]/gi)) out.push({ campo, inicio: m.index ?? 0, ...(rede ? { rede } : {}) });
  };
  if (!soLegendas) {
    achar("gancho", r.gancho);
    r.slides.forEach((sl, k) => {
      if (!(k === 0 && r.ligado)) achar(`titulo-${k}`, sl.titulo);
      achar(`texto-${k}`, sl.texto);
    });
  }
  for (const rede of [...new Set([post.rede_principal, ...ORDEM_REDES])]) {
    if (post.legendas?.[rede] === undefined) continue;
    achar(`legenda-${rede}`, r.legendas[rede] ?? post.legendas[rede], rede);
  }
  return out;
}

function rascunhoDe(p: PostGerado): Rascunho {
  return { gancho: p.gancho, ligado: p.slides[0]?.titulo === p.gancho, slides: p.slides.map((x) => ({ ...x })), legendas: {} };
}
const CAMPO =
  "w-full rounded-xl border border-tinta/15 bg-white px-3 py-2 text-sm leading-snug text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";

/** Ação principal do cartão (Pedir ajuste, Editar arte), com 44 px de área. */
const ACAO = `${BOTAO_SECUNDARIO} h-11`;
/** Ação do "Mais opções". */
const ACAO_MAIS =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-papel px-3 text-sm font-semibold text-tinta-2 transition-colors hover:bg-papel-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60";
const LINK =
  "inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** Caixa de seleção redonda do modo "selecionar" do calendário. Usada no post e no roteiro. */
export function CaixaSelecao({ marcado, onMarcar, rotulo }: { marcado: boolean; onMarcar: (v: boolean) => void; rotulo: string }) {
  return (
    <label className="-my-1 -ml-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-pauta">
      <input type="checkbox" checked={marcado} onChange={(e) => onMarcar(e.target.checked)} aria-label={rotulo} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 items-center justify-center rounded-md border-2 text-[12px] font-bold leading-none transition-colors ${marcado ? "border-aprovado bg-aprovado text-white" : "border-tinta/30 bg-white text-transparent"}`}
      >
        ✓
      </span>
    </label>
  );
}

interface Rascunho {
  gancho: string;
  /** A frase da capa e o título da 1ª lâmina eram o mesmo texto: um campo só muda os dois. */
  ligado: boolean;
  slides: { titulo: string; texto: string }[];
  legendas: Partial<Record<Rede, string>>;
}

export function PostCard({
  analise,
  post: original,
  indice,
  pers,
  onPers,
  onBaixar,
  agenda,
  decisao,
  onDecidir,
  pedirMotivo = false,
  podeAjustar = false,
  onEdicao,
  resultado,
  onResultado,
  foco = false,
  compacto = false,
  abrirNoCampo = false,
  selecao,
}: {
  analise: Analise;
  post: PostGerado;
  indice: number;
  pers: Personalizacao;
  onPers: (p: Personalizacao) => void;
  onBaixar: (url: string, nome: string) => void | Promise<void>;
  agenda?: { data: string; dia_semana: string; horario: string };
  decisao?: Escolha;
  onDecidir?: (escolha: Escolha | null, recusa?: EscolhaRecusa) => void;
  /** Conta ligada: Recusar pede o motivo (chips) antes de recusar. */
  pedirMotivo?: boolean;
  /** Conta ligada: "Pedir ajuste" por texto ou voz, sem precisar aprovar antes. */
  podeAjustar?: boolean;
  /** Edição de texto salva (null quando o texto voltou ao original). Com a conta, vira o antes e depois do aprendizado. */
  onEdicao?: (edicao: EdicaoPost | null) => void;
  resultado?: Postado;
  onResultado?: (v: Postado) => void;
  /** Aba "Hoje": sem as três linhas e sem Aprovar e Recusar (a aba tem os seus), com as outras ações pequenas. */
  foco?: boolean;
  /** Demo de jurado: sem o cabeçalho (número, rede, modelo e agenda), para a arte subir e caber na tela. */
  compacto?: boolean;
  /** Modo de seleção do calendário: uma caixa no topo do card. */
  selecao?: { marcado: boolean; onMarcar: (v: boolean) => void };
  /** Rodada 8.1: o cartão abre já editando o texto, com o foco no campo do [PREENCHER] (o dado que falta). */
  abrirNoCampo?: boolean;
}) {
  const post = postEditado(original, pers);
  const capaAuto = useContext(CapasContexto)[original.id];
  const editado = temEdicao(pers);
  const template = pers.template ?? post.template;
  // Arte editada no editor: o cartão desenha a cena (PNG da conta ou da cena guardada neste navegador).
  const cenas = useContext(CenasContexto);
  // Onda C: com material aprovado com outra palavra, a legenda sai com ela (a Forja troca ao publicar); aqui só mostra.
  const palavraAprovada = usePalavraAprovada(original.id);
  const legendaDe = (r: Rede) => legendaParaMostrar(post.legendas[r], palavraAprovada);
  const fotosFora = useContext(FotosForaContexto);
  const origens = useContext(OrigensContexto);
  // R20: o viral de que o post nasceu entra no "Veio de" (também nos posts salvos antes, sem ele no veio_de).
  const veioDe = comViral(veioDoPost(original) ?? origens.origens[original.id] ?? null, original) as VeioDe[] | null;
  // Rodada 17 (Frente C): a capa ou a chamada com foto do founder criada com IA (lida da mídia): aviso só para ele.
  const rosto = useRostoNoCartao(original, pers);
  const publicacoes = useContext(PublicacoesContexto);
  // Publicado pelo app em alguma rede: estado final do cartão (sem Recusar, sem "Postar tal dia").
  const publicado = publicacoes.lista.find((p) => p.post_id === original.id && p.estado === "publicado") ?? null;
  const daCena = cenas.cenas[original.id] ?? null;
  const cenaLocal = daCena && "cena" in daCena ? daCena.cena : null;
  const total = daCena ? (cenaLocal ? cenaLocal.laminas.length : (daCena as { laminas: number }).laminas) : totalDeLaminas(analise, original, pers);
  // Carrossel pronto (demo dos jurados): as lâminas passam dentro do mesmo quadro, sem redesenhar nada.
  const prontas = daCena ? null : artesProntas(analise, original, pers);
  const carrossel = prontas && prontas.length > 1 ? prontas : null;
  const [slide, setSlide] = useState(0);
  // Abrir no campo do dado que falta: a aba da rede é a da legenda com o [PREENCHER] (se ele não estiver na arte).
  // Abrir no campo do dado que falta: a aba da rede é a do primeiro [PREENCHER] (se ele estiver numa legenda).
  const [rede, setRede] = useState<Rede>(() => (abrirNoCampo ? (marcadoresDo(rascunhoDe(post), post, !!daCena)[0]?.rede ?? post.rede_principal) : post.rede_principal));
  // O "Ver o post" da rede da aba aberta: o resumo do "Já postei" não repete o link.
  const naAba = publicacaoDe(publicacoes.lista, original.id, rede);
  const linkNaAba = naAba?.estado === "publicado" && !!naAba.link;
  // A peça de cada rede que o servidor confere antes de publicar (a legenda da rede). Vale para o conteúdo da vez.
  const [pecas, setPecas] = useState<{ chave: string; porRede: Partial<Record<Rede, Checagem>> }>({ chave: "", porRede: {} });
  const [copiado, setCopiado] = useState(false);
  // A imagem que já carregou (ou falhou). Carregando é "a imagem da vez ainda não chegou": não depende de um aviso
  // de carregamento que a imagem em cache não dá de novo.
  const [carregada, setCarregada] = useState<string | null>(null);
  // Proporção da arte da cena (a cena pode ter outro formato que o 4:5 do modelo).
  const [proporcao, setProporcao] = useState<number | null>(null);
  const [mais, setMais] = useState(false);
  const [confirmarModelo, setConfirmarModelo] = useState(false);
  const idMais = useId();
  // Ao fechar o editor, o foco volta para o "Editar arte" deste cartão (o Safari não foca botão no clique).
  const botaoEditarArte = useRef<HTMLButtonElement>(null);
  const [erroArte, setErroArte] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [rascunho, setRascunho] = useState<Rascunho | null>(() => (abrirNoCampo && temLacuna(post) ? rascunhoDe(post) : null));
  // "Completar agora" percorre os [PREENCHER] um por toque: o próximo da lista e o pedido de foco (muda a cada toque,
  // para o foco e a rolagem rodarem mesmo com o formulário já aberto e na mesma rede).
  const [proximaLacuna, setProximaLacuna] = useState(abrirNoCampo ? 1 : 0);
  const [pedidoLacuna, setPedidoLacuna] = useState(abrirNoCampo ? 1 : 0);
  const alvoLacuna = useRef<Marcador | null>(abrirNoCampo ? (marcadoresDo(rascunhoDe(post), post, !!daCena)[0] ?? null) : null);
  const grupoEdicao = useRef<HTMLDivElement>(null);
  const [avisoCanva, setAvisoCanva] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  // Integração com o Canva ligada no servidor: o botão abre o design pronto para editar em vez de só baixar a arte.
  const [canvaLigado, setCanvaLigado] = useState(false);
  const [abrindoCanva, setAbrindoCanva] = useState(false);
  const [editorAberto, setEditorAberto] = useState(false);
  const [criandoImagem, setCriandoImagem] = useState(false);
  const [erroImagem, setErroImagem] = useState("");
  // Rodada 11: a imagem com IA é uma capa (créditos do piloto); sem saldo, o botão vira o aviso com o contato.
  const custoCapa = useCustoDaAcao("capa_ia");
  const [ajustando, setAjustando] = useState(false);
  // Último ajuste pedido: o que mudou e a personalização de antes, para desfazer.
  const [ajuste, setAjuste] = useState<{ mudancas: string[]; anterior: Personalizacao } | null>(null);
  const s = Math.min(slide, total - 1);
  const [pngLocal, setPngLocal] = useState<{ chave: string; url: string } | null>(null);
  const chaveLocal = cenaLocal ? `${s}:${hashCena(cenaLocal)}` : "";
  useEffect(() => {
    if (!cenaLocal) return;
    let vivo = true;
    let url = "";
    pngDaCenaLocal(cenaLocal, s, marcaDaAnalise(analise), 1080).then(
      (b) => {
        url = URL.createObjectURL(b);
        if (vivo) setPngLocal({ chave: chaveLocal, url });
      },
      () => vivo && setErroArte(true),
    );
    return () => {
      vivo = false;
      if (url) setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    // A chave resume a cena e a lâmina: a mesma cena não pede o PNG de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveLocal]);
  const base = daCena
    ? cenaLocal
      ? pngLocal?.chave === chaveLocal
        ? pngLocal.url
        : ""
      : urlPngDaCena(analise.id, original.id, (daCena as { versao: number }).versao, s)
    : urlArte(analise, original, { ...pers, slide: s, tamanho: "feed" });
  const src = tentativa && base && !base.startsWith("blob:") ? `${base}${base.includes("?") ? "&" : "?"}r=${tentativa}` : base;
  const carregandoArte = !src || carregada !== src;

  /** A imagem chegou (pelo aviso ou já pronta do cache): tira o carregando e, na cena, guarda a proporção. */
  function artePronta(el: HTMLImageElement) {
    if (carregada !== src) setCarregada(src);
    setErroArte(false);
    if (daCena && el.naturalWidth && el.naturalHeight) setProporcao(el.naturalWidth / el.naturalHeight);
  }
  const pal = analise.brand.paleta;
  const cores = [...new Set([pal.primaria, pal.secundaria, pal.destaque].map((c) => c.toLowerCase()))];
  const corAtual = (pers.cor ?? pal.primaria).toLowerCase();
  // Com a conta, a capa com foto que não combina com o negócio bloqueia (e trocar a foto solta na hora).
  const itensRevisao = itensDeRevisao(post, contextoDaCapa(fotosFora, pers));
  // Publicar só pede "Revisei" pelo que bloqueia (Rodada 8.1, o servidor confere igual). Sugestão não trava; o
  // [PREENCHER] trava pelo problema "preencher" da checagem, que "Revisei" não libera.
  const revisar = itensRevisao.filter((i) => i.nivel === "bloqueia" && i.texto !== ITEM_PREENCHER).map((i) => i.texto);
  // Pautas da Rodada 6 em diante: o "Por que este post" com a prova toma o lugar do nome do padrão e do "Mais sobre esta ideia".
  const temPorQue = !!porQueDoPost(original);
  const aprovado = decisao === "aprovado";
  const personalizado = editado || !!pers.cor || !!pers.template;
  const aceitaFoto = TEMPLATES_COM_FOTO.includes(template);
  // O que muda a peça publicada: texto, modelo, cor, foto, as fotos das lâminas e a arte do editor. Mudou, a checagem roda de novo.
  const chaveConteudo = JSON.stringify([pers.edicao ?? null, pers.template ?? null, pers.cor ?? null, pers.foto ?? null, pers.fotos_laminas ?? null, daCena ? ("versao" in daCena ? daCena.versao : hashCena(cenaLocal!)) : null]);
  // A peça da rede da aba (post aprovado, com conta): a legenda que cabe na rede. Se passou do limite, o servidor
  // encurta uma vez com a IA e guarda na edição do post; aqui a edição local acompanha.
  // Só quando dá para publicar daqui nesta rede (conta conectada e nada publicado ou agendado ainda): encurtar custa IA.
  const redePeca =
    aprovado && publicacoes.ativo && publicavel(rede) && publicacoes.redes?.disponivel && publicacoes.redes.contas.some((c) => c.rede === rede) && !publicacaoDe(publicacoes.lista, original.id, rede)
      ? rede
      : null;
  const chavePeca = `${rede}|${chaveConteudo}`;
  const [pecaRede, setPecaRede] = useState<{ chave: string; peca: Peca | null } | null>(null);
  // Redes em que a IA encurtou a legenda nesta visita: o aviso fica até a pessoa sair (a próxima leitura já vem pronta).
  const [encurtadas, setEncurtadas] = useState<Rede[]>([]);
  useEffect(() => {
    if (!redePeca) return;
    let vivo = true;
    lerPeca(publicacoes.analiseId, original.id, redePeca).then(
      (p) => {
        if (!vivo) return;
        setPecaRede({ chave: chavePeca, peca: p });
        if (p.gerada) setEncurtadas((l) => (l.includes(redePeca) ? l : [...l, redePeca]));
        if (p.gerada && p.legenda && p.legenda !== post.legendas[redePeca]) onPers({ ...pers, edicao: { ...pers.edicao, legendas: { ...pers.edicao?.legendas, [redePeca]: p.legenda } } });
      },
      () => vivo && setPecaRede({ chave: chavePeca, peca: null }),
    );
    return () => {
      vivo = false;
    };
    // A chave resume a rede e o conteúdo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redePeca, chavePeca]);
  const pecaAtual = redePeca && pecaRede?.chave === chavePeca ? pecaRede : null;
  const pecaDaRede =
    pecaAtual?.peca?.legenda || (aprovado && publicacoes.ativo && pecas.chave === chaveConteudo ? (pecas.porRede[rede]?.peca.legenda ?? "") : "");

  function novaArte(p: Personalizacao) {
    onPers(p);
  }

  function alternarAjuste() {
    setRascunho(null);
    setAjuste(null);
    setAjustando((a) => !a);
  }

  function alternarTexto() {
    setAjustando(false);
    setRascunho(rascunho ? null : rascunhoDe(post));
  }

  const rascunhoDaVez = rascunho ?? rascunhoDe(post);
  const lacunas = marcadoresDo(rascunhoDaVez, post, !!daCena);

  /**
   * "Completar agora" / "Próximo dado": abre a edição (se fechada), troca para a rede da legenda quando o marcador está
   * nela e leva o foco ao próximo [PREENCHER], com ele selecionado. Um por toque, em volta.
   */
  function irParaLacuna() {
    if (!lacunas.length) return;
    setAjustando(false);
    const i = proximaLacuna % lacunas.length;
    alvoLacuna.current = lacunas[i];
    setProximaLacuna(i + 1);
    if (lacunas[i].rede && lacunas[i].rede !== rede) setRede(lacunas[i].rede);
    if (!rascunho) setRascunho(rascunhoDaVez);
    setPedidoLacuna((n) => n + 1);
  }

  useEffect(() => {
    const alvo = alvoLacuna.current;
    if (!pedidoLacuna || !alvo) return;
    const el = grupoEdicao.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-campo="${alvo.campo}"]`);
    if (!el) return;
    // O marcador mais perto de onde estava (o texto pode ter mudado um pouco desde a lista).
    const achados = [...el.value.matchAll(/\[PREENCHER[^\]]*\]/gi)];
    const m = achados.sort((a, b) => Math.abs((a.index ?? 0) - alvo.inicio) - Math.abs((b.index ?? 0) - alvo.inicio))[0];
    el.focus({ preventScroll: true });
    // O marcador fica selecionado: é só digitar o dado por cima.
    if (m) el.setSelectionRange(m.index ?? 0, (m.index ?? 0) + m[0].length);
    el.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [pedidoLacuna]);

  /** "Completar agora" com um dado; "Próximo dado: 2 de 3" com mais de um. */
  const rotuloLacuna = lacunas.length > 1 ? `Próximo dado: ${(proximaLacuna % lacunas.length) + 1} de ${lacunas.length}` : "Completar agora";

  async function criarImagem(p: Personalizacao = pers) {
    setErroImagem("");
    setCriandoImagem(true);
    try {
      // "Gerar outra" pede uma cena diferente; a primeira usa a variação 0, que acha a imagem já criada se houver.
      const { url } = await criarImagemIA(analise, original, p, p.foto ? 1 + Math.floor(Math.random() * 50) : 0);
      setSlide(0); // no carrossel, a imagem vai na capa
      if (url !== p.foto) novaArte({ ...p, foto: url });
    } catch (e) {
      setErroImagem((e as Error).message);
    } finally {
      setCriandoImagem(false);
    }
  }

  async function copiar() {
    const texto = pecaDaRede ? pecaDaRede : legendaDe(rede) + (rede !== "linkedin" && post.hashtags.length && !post.legendas[rede].includes("#") ? "\n\n" + post.hashtags.map((h) => "#" + h).join(" ") : "");
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1600);
    } catch {
      /* sem permissão de área de transferência */
    }
  }

  useEffect(() => {
    let vivo = true;
    void estadoCanva().then((e) => {
      if (vivo) setCanvaLigado(e.ligado);
    });
    return () => {
      vivo = false;
    };
  }, []);

  /** Com a integração: o servidor monta o design no Canva e a aba nova vai direto para ele (ou para o login). */
  async function abrirDesignNoCanva() {
    if (abrindoCanva) return;
    // A aba abre já no clique: depois de um await o navegador bloquearia a janela nova.
    const aba = window.open("", "_blank");
    if (aba) {
      aba.opener = null;
      mostrarAbrindo(aba);
    }
    setAbrindoCanva(true);
    setAvisoCanva(null);
    try {
      // Caminhos como a urlArte monta (relativos): o servidor só aceita artes do próprio site.
      const artes = Array.from({ length: total }, (_, k) => urlArte(analise, original, { ...pers, slide: k, tamanho: "feed" }));
      const r = await abrirNoCanva(analise.id, original.id, artes, post.gancho);
      if (aba) aba.location.href = r.url;
      else window.open(r.url, "_blank", "noopener,noreferrer");
      setAvisoCanva({
        tipo: "ok",
        texto:
          r.status === "login"
            ? "Entre no Canva na outra aba. O post abre lá em seguida, pronto para editar."
            : `O post abriu no Canva, em outra aba.${total > 1 ? " Cada lâmina virou uma página." : ""} Para mudar o texto, escreva por cima da arte.`,
      });
    } catch (e) {
      aba?.close();
      setAvisoCanva({ tipo: "erro", texto: `${(e as Error).message} Se preferir, baixe a arte e arraste para o Canva.` });
    } finally {
      setAbrindoCanva(false);
    }
  }

  async function paraCanva() {
    if (canvaLigado) return abrirDesignNoCanva();
    // Abre a aba antes do download: depois de um await o navegador bloquearia a janela nova.
    window.open(urlCanva(post.rede_principal), "_blank", "noopener,noreferrer");
    setAvisoCanva({ tipo: "ok", texto: "A arte foi baixada. No Canva, arraste o arquivo para editar." });
    for (let k = 0; k < total; k++) {
      await onBaixar(urlArte(analise, original, { ...pers, slide: k, tamanho: "feed" }), `${post.id}${total > 1 ? `-slide-${k + 1}` : ""}.png`);
    }
  }

  function salvarEdicao() {
    if (!rascunho) return;
    const legendas = { ...pers.edicao?.legendas };
    for (const [r, t] of Object.entries(rascunho.legendas) as [Rede, string][]) {
      // A legenda com a palavra do material aprovado, sem outra mudança, não é edição (a guardada fica como está).
      if (t === original.legendas[r] || t === legendaParaMostrar(original.legendas[r], palavraAprovada)) delete legendas[r];
      else legendas[r] = t;
    }
    const mudouGancho = rascunho.gancho !== original.gancho;
    const mudouSlides = JSON.stringify(rascunho.slides) !== JSON.stringify(original.slides);
    const edicao = {
      ...(mudouGancho ? { gancho: rascunho.gancho } : {}),
      ...(mudouSlides ? { slides: rascunho.slides } : {}),
      ...(Object.keys(legendas).length ? { legendas } : {}),
    };
    const novo = { ...pers, edicao: Object.keys(edicao).length ? edicao : null };
    // Só mostra o carregando quando a URL da arte muda (legenda não entra na arte).
    onPers(novo);
    // Só avisa quando o texto mudou de fato desde a última vez que foi salvo.
    if (JSON.stringify(novo.edicao ?? null) !== JSON.stringify(pers.edicao ?? null)) onEdicao?.(novo.edicao);
    setRascunho(null);
  }

  /** Post ajustado pelo motor: entra como edição do cartão (o mesmo caminho do Customizar) e vira "editado". */
  function aplicarAjuste(r: { post: PostGerado; mudancas: string[]; refazerCapa: boolean }) {
    const edicao = edicaoDoAjuste(original, r.post);
    const novo = { ...pers, edicao };
    onPers(novo);
    onEdicao?.(edicao);
    setAjuste({ mudancas: r.mudancas, anterior: pers });
    if (daCena) void levarPostParaCena(r.post);
    setAjustando(false);
    // A capa com IA foi feita para o texto antigo: o motor pede outra quando o assunto mudou.
    if (r.refazerCapa && aceitaFoto && pers.foto) void criarImagem(novo);
  }

  /** Post com arte editada: o texto novo entra nas caixas ligadas da cena salva, e o cartão redesenha. */
  async function levarPostParaCena(novoPost: PostGerado) {
    try {
      if (cenas.conta) {
        const r = await lerCenaDaConta(analise.id, original.id);
        if (!r.cena) return;
        const nova = aplicarPostNaCena(r.cena, novoPost);
        if (nova === r.cena) return;
        const g = await gravarCenaNaConta(analise.id, original.id, nova, r.versao);
        cenas.guardar(original.id, { versao: g.versao, laminas: nova.laminas.length });
      } else {
        const atual = lerCenaLocal(analise.id, original.id);
        if (!atual) return;
        const nova = aplicarPostNaCena(atual, novoPost);
        if (nova !== atual && gravarCenaLocal(analise.id, original.id, nova)) cenas.guardar(original.id, { cena: nova });
      }
    } catch {
      /* a arte fica como estava; o texto do post já mudou */
    }
  }

  /** Apaga a arte editada: o cartão volta a desenhar pelo modelo. */
  async function voltarAoModelo() {
    setRascunho(null);
    if (cenas.conta) await apagarCenaDaConta(analise.id, original.id).catch(() => undefined);
    else apagarCenaLocal(analise.id, original.id);
    cenas.guardar(original.id, null);
  }

  function desfazerAjuste() {
    if (!ajuste) return;
    const antes = ajuste.anterior;
    onPers(antes);
    onEdicao?.(antes.edicao ?? null);
    setAjuste(null);
  }

  const cabecalho = (
    <header className="flex items-center justify-between gap-3 border-b border-tinta/10 px-4 py-2.5">
      {selecao && <CaixaSelecao {...selecao} rotulo={`Selecionar o post ${indice + 1}`} />}
      <p className="min-w-0 flex-1 text-xs text-tinta-3">
        <span className="font-semibold text-tinta">Post {indice + 1}</span> · {NOMES_REDE[post.rede_principal]} · {NOMES_TEMPLATE[template]}
        {post.trilho && (
          <span className={`ml-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${post.trilho === "founder" ? "bg-salvia/10 text-salvia" : "bg-papel-2 text-tinta-2"}`}>
            {post.trilho === "founder" ? "Founder" : "Empresa"}
          </span>
        )}
        {post.origem_tema === "founder" && <SeloFounder className="ml-1.5" />}
        {editado && <span className="ml-1.5 inline-flex rounded-full bg-limao/60 px-2 py-0.5 text-[11px] font-semibold text-tinta">editado</span>}
      </p>
      {publicado ? (
        <p className="shrink-0 rounded-full bg-aprovado px-2.5 py-1 text-xs font-semibold tabular-nums text-white">
          Publicado{publicado.publicado_em ? ` ${new Date(publicado.publicado_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}` : ""}
        </p>
      ) : (
        agenda && (
          <p className="shrink-0 rounded-full bg-tinta px-2.5 py-1 text-xs font-semibold tabular-nums text-papel">
            Postar {diaCurto(agenda.data)} · {agenda.horario}
          </p>
        )
      )}
    </header>
  );

  if (decisao === "pulado") {
    return (
      <article className="flex flex-col overflow-hidden rounded-3xl border border-dashed border-tinta/20 bg-papel/60">
        {cabecalho}
        <Recusado titulo={post.gancho} onDesfazer={() => onDecidir?.(null)} />
      </article>
    );
  }

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-3xl border bg-white transition hover:shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] ${aprovado ? "border-aprovado ring-2 ring-aprovado/60" : selecao?.marcado ? "border-tinta ring-2 ring-tinta/40" : "border-tinta/10"}`}
      style={{ animation: `subir .6s ${foco ? 0 : Math.min(indice, 8) * 0.06}s both` }}
    >
      {!compacto && cabecalho}

      {post.fidelidade_publicacao?.estado === "bloqueado" && (
        <div role="status" className="mx-4 mt-4 rounded-xl border border-tinta/20 bg-papel px-4 py-3 text-sm">
          <p className="font-semibold">Rascunho bloqueado: confira os fatos</p>
          <p className="mt-1">{post.fidelidade_publicacao.motivos.join(" ")}</p>
          <button type="button" onClick={() => { setAjustando(false); setRascunho(rascunhoDe(post)); }} className={`${LINK} mt-1`}>Editar texto e salvar para conferir</button>
        </div>
      )}

      {!foco && (
        <TresLinhas
          enderecamento={post.enderecamento}
          padrao={temPorQue ? undefined : post.padrao_referencia?.nome?.trim() ? padraoLegivel(post.padrao_referencia.nome.trim()) : nomeDoPadrao(post.padrao_inspirador)}
          fonte={post.padrao_referencia?.fonte_url}
          origem={post.origem_tema}
          veioDe={veioDe}
          onIrPara={origens.irPara}
        />
      )}
      {/* Rodada 17: de qual caso da memória veio a história (em foco também: é quando o founder decide). */}
      <OrigemDaHistoria origem={original.origem_caso} onIrPara={origens.irPara} />

      {/* A arte do modelo é 4:5; a da cena vai na proporção dela, sem cortar. */}
      <div className="relative aspect-[4/5] overflow-hidden bg-papel-2" style={daCena && proporcao ? { aspectRatio: String(proporcao) } : undefined}>
        {carrossel && <CarrosselArte imagens={carrossel} alt={`Arte do post: ${post.gancho}`} />}
        {carregandoArte && !carrossel && !erroArte && <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-papel-3/60" />}
        {(criandoImagem || capaAuto === "pintando") && (
          <div className="absolute inset-x-3 bottom-3 z-10 rounded-2xl bg-tinta/85 px-4 py-3 text-papel backdrop-blur-sm" role="status">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-limao" />
              {capaAuto === "pintando" && !criandoImagem ? "Pintando a capa com IA" : "Criando a imagem com IA"}
            </p>
            <p className="mt-0.5 text-xs leading-snug text-papel/80">Leva uns 20 a 40 segundos. O texto do post entra por cima, com as cores da sua marca.</p>
          </div>
        )}
        {!carrossel && src && (
          <img
            key={src}
            src={src}
            alt={`Arte do post: ${post.gancho}`}
            loading="lazy"
            ref={(el) => {
              if (el?.complete && el.naturalWidth > 0 && carregada !== src) artePronta(el);
            }}
            onLoad={(e) => artePronta(e.currentTarget)}
            onError={() => {
              setCarregada(src);
              setErroArte(true);
            }}
            className={`h-full w-full ${daCena ? "object-contain" : "object-cover"}`}
          />
        )}
        {erroArte && !carrossel && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-papel-2 p-6 text-center">
            <p className="text-sm text-tinta-2">Não deu para desenhar esta arte agora.</p>
            <button
              type="button"
              onClick={() => {
                setErroArte(false);
                setCarregada(null);
                setTentativa((t) => t + 1);
              }}
              className="rounded-full border border-tinta/20 bg-white px-4 py-1.5 text-sm font-semibold transition hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              Tentar de novo
            </button>
          </div>
        )}
        {total > 1 && !carrossel && (
          <>
            <SetaLamina lado="esquerda" rotulo="Slide anterior" onClick={() => setSlide((x) => Math.max(0, x - 1))} disabled={s === 0} />
            <SetaLamina lado="direita" rotulo="Próximo slide" onClick={() => setSlide((x) => Math.min(total - 1, x + 1))} disabled={s === total - 1} />
            <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5">
              {Array.from({ length: total }).map((_, k) => (
                <span key={k} className={`h-1.5 rounded-full transition-all ${k === s ? "w-5 bg-white" : "w-1.5 bg-white/50"}`} />
              ))}
            </div>
          </>
        )}
      </div>

      {daCena && (
        <div className="flex flex-wrap items-center gap-x-3 border-b border-tinta/10 px-4 text-sm text-tinta-2" role={confirmarModelo ? "group" : undefined} aria-label={confirmarModelo ? "Voltar ao modelo" : undefined}>
          {confirmarModelo ? (
            <>
              <span className="py-2">Isso apaga o que você mudou no editor.</span>
              <button
                type="button"
                onClick={() => {
                  setConfirmarModelo(false);
                  void voltarAoModelo();
                }}
                className={LINK}
              >
                Voltar ao modelo
              </button>
              <button type="button" onClick={() => setConfirmarModelo(false)} className={`${LINK} text-tinta-2`}>
                Manter a arte
              </button>
            </>
          ) : (
            <>
              <span>Arte editada</span>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={() => setConfirmarModelo(true)} className={LINK}>
                Voltar ao modelo
              </button>
            </>
          )}
        </div>
      )}

      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <h3 className="font-display text-xl font-semibold leading-snug tracking-[-0.01em]">{post.gancho}</h3>
        <div className="mt-3 flex gap-1 border-b border-tinta/10" role="tablist" aria-label="Legenda por rede">
          {ORDEM_REDES.map((r) => (
            <button
              key={r}
              type="button"
              role="tab"
              aria-selected={rede === r}
              onClick={() => setRede(r)}
              className={`-mb-px inline-flex min-h-11 items-center gap-1 border-b-2 px-2 text-xs font-semibold transition ${rede === r ? "border-tinta text-tinta" : "border-transparent text-tinta-3 hover:text-tinta"} focus-visible:outline-2 focus-visible:outline-pauta`}
            >
              {NOMES_REDE[r]}
              <MarcaPublicacao estado={publicacaoDe(publicacoes.lista, original.id, r)?.estado} />
            </button>
          ))}
        </div>

        {rascunho ? (
          <div ref={grupoEdicao} className="mt-3 space-y-3 rounded-2xl bg-papel p-3" role="group" aria-label="Editar texto do post">
            {lacunas.length > 0 && (
              // Com o formulário aberto, o próximo dado fica aqui, perto dos campos (a caixa de revisão pode estar fora da tela).
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pauta/40 bg-white px-3 py-1.5">
                <p className="text-xs font-semibold text-pauta-escura">{lacunas.length === 1 ? "Falta 1 dado seu" : `Faltam ${lacunas.length} dados seus`}</p>
                <button type="button" onClick={irParaLacuna} className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                  {rotuloLacuna}
                </button>
              </div>
            )}
            {src && !daCena && (
              <div className="flex items-center gap-3">
                <img src={src} alt="" className="h-20 w-16 shrink-0 rounded-lg bg-papel-2 object-cover" />
                <p className="text-xs leading-relaxed text-tinta-3">A arte muda quando você salva.</p>
              </div>
            )}
            {daCena && (
              <p className="text-xs leading-relaxed text-tinta-2">
                A arte deste post foi editada no editor. Mude o texto, as cores e as fotos da arte por lá; aqui fica a legenda.{" "}
                <button type="button" onClick={() => setEditorAberto(true)} className="font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                  Editar arte
                </button>
              </p>
            )}
            {!daCena && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center" role="radiogroup" aria-label="Cor principal">
                  {cores.map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={corAtual === c}
                      aria-label={`Usar a cor ${c}`}
                      onClick={() => novaArte({ ...pers, cor: c })}
                      className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-pauta"
                    >
                      <span
                        aria-hidden="true"
                        className={`h-7 w-7 rounded-full border-2 transition ${corAtual === c ? "scale-110 border-tinta" : "border-white shadow-[0_0_0_1px_rgba(0,0,0,.15)]"}`}
                        style={{ background: c }}
                      />
                    </button>
                  ))}
                  <label className="relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-within:outline-2 focus-within:outline-offset-[-2px] focus-within:outline-pauta" title="Outra cor">
                    <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-tinta/40 text-xs text-tinta-2">
                      +
                    </span>
                    <input
                      type="color"
                      value={corAtual}
                      onChange={(e) => novaArte({ ...pers, cor: e.target.value })}
                      aria-label="Escolher outra cor"
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                  </label>
                </div>
                <select
                  value={template}
                  onChange={(e) => {
                    setSlide(0);
                    novaArte({ ...pers, template: e.target.value as TemplateId });
                  }}
                  aria-label="Modelo da arte"
                  className="ml-auto h-11 rounded-full border border-tinta/15 bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  {(Object.keys(NOMES_TEMPLATE) as TemplateId[]).map((t) => (
                    <option key={t} value={t}>
                      {NOMES_TEMPLATE[t]}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!daCena && (
              <>
                <label className="block text-xs font-medium text-tinta-3">
                  Frase da capa
                  <input
                    data-campo="gancho"
                    value={rascunho.gancho}
                    maxLength={LIMITES_EDICAO.gancho}
                    onChange={(e) =>
                      setRascunho({
                        ...rascunho,
                        gancho: e.target.value,
                        // Capa e 1ª lâmina com o mesmo texto: mudam juntas.
                        slides: rascunho.ligado ? rascunho.slides.map((x, j) => (j === 0 ? { ...x, titulo: e.target.value.slice(0, LIMITES_EDICAO.titulo) } : x)) : rascunho.slides,
                      })
                    }
                    className={`${CAMPO} mt-1`}
                  />
                </label>
                {rascunho.slides.map((sl, k) => (
                  <fieldset key={k} className="space-y-1.5">
                    <legend className="text-xs font-medium text-tinta-3">
                      {rascunho.slides.length > 1 ? `Lâmina ${k + 1}` : "Texto de apoio"}
                      {k === 0 && rascunho.ligado && rascunho.slides.length > 1 ? " (o título é a frase da capa)" : ""}
                    </legend>
                    {!(k === 0 && rascunho.ligado) && (
                      <input
                        aria-label={`Título da lâmina ${k + 1}`}
                        data-campo={`titulo-${k}`}
                        value={sl.titulo}
                        maxLength={LIMITES_EDICAO.titulo}
                        onChange={(e) => setRascunho({ ...rascunho, slides: rascunho.slides.map((x, j) => (j === k ? { ...x, titulo: e.target.value } : x)) })}
                        className={CAMPO}
                      />
                    )}
                    <textarea
                      aria-label={`Texto da lâmina ${k + 1}`}
                      data-campo={`texto-${k}`}
                      value={sl.texto}
                      rows={2}
                      maxLength={LIMITES_EDICAO.texto}
                      onChange={(e) => setRascunho({ ...rascunho, slides: rascunho.slides.map((x, j) => (j === k ? { ...x, texto: e.target.value } : x)) })}
                      className={CAMPO}
                    />
                  </fieldset>
                ))}
              </>
            )}
            <label className="block text-xs font-medium text-tinta-3">
              Legenda do {NOMES_REDE[rede]}
              <textarea
                data-campo={`legenda-${rede}`}
                value={rascunho.legendas[rede] ?? legendaDe(rede)}
                rows={6}
                onChange={(e) => setRascunho({ ...rascunho, legendas: { ...rascunho.legendas, [rede]: e.target.value } })}
                className={`${CAMPO} mt-1`}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={salvarEdicao}
                className="h-11 rounded-full bg-tinta px-4 text-sm font-semibold text-papel transition hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Salvar
              </button>
              <button type="button" onClick={() => setRascunho(null)} className={`${BOTAO_SECUNDARIO} h-11`}>
                Cancelar
              </button>
              {personalizado && !daCena && (
                <button
                  type="button"
                  onClick={() => {
                    setSlide(0);
                    // A imagem criada com IA fica (a da capa e as das lâminas): ela foi paga e tem botão próprio para tirar.
                    onPers({ ...(pers.foto ? { foto: pers.foto } : {}), ...(pers.fotos_laminas ? { fotos_laminas: pers.fotos_laminas, ...(pers.chaves_laminas ? { chaves_laminas: pers.chaves_laminas } : {}) } : {}), ...(pers.revisado ? { revisado: true } : {}) });
                    setRascunho(null);
                  }}
                  className="ml-auto inline-flex min-h-11 items-center text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Voltar ao original
                </button>
              )}
            </div>
          </div>
        ) : (
          <Legenda key={rede} texto={pecaDaRede || legendaDe(rede)} />
        )}
        {!rascunho && redePeca && pecaAtual?.peca && (encurtadas.includes(redePeca) || !pecaAtual.peca.cabe) && (
          <p role={pecaAtual.peca.cabe ? "status" : "alert"} className={`mt-2 rounded-xl px-3 py-2 text-xs leading-snug ${pecaAtual.peca.cabe ? "bg-papel text-tinta-2" : "bg-pauta/10 text-pauta-escura"}`}>
            {pecaAtual.peca.cabe
              ? `A legenda passava do limite do ${NOME_REDE_PUBLICAR[redePeca]}: encurtamos. Confira antes de publicar.`
              : `A legenda passa do limite do ${NOME_REDE_PUBLICAR[redePeca]} (${LIMITE_LEGENDA[redePeca].toLocaleString("pt-BR")} caracteres). Encurte em Editar texto.`}
          </p>
        )}

        {ajustando && !rascunho && (
          <PedirAjuste
            ajustar={async (instrucao) => {
              const r = await pedirAjuste(analise.id, post, instrucao);
              return r.status === "ok" ? { status: "ok", resultado: { post: r.post, mudancas: r.mudancas, refazerCapa: r.refazer_capa } } : r;
            }}
            onAjustado={aplicarAjuste}
            onFechar={() => setAjustando(false)}
          />
        )}
        {ajuste && !ajustando && (
          <AjusteFeito
            mudancas={ajuste.mudancas}
            onDesfazer={desfazerAjuste}
            onOutro={() => {
              setAjuste(null);
              setAjustando(true);
            }}
            onFechar={() => setAjuste(null)}
          />
        )}

        <RevisaoNiveis
          itens={itensRevisao}
          onCompletar={lacunas.length ? irParaLacuna : undefined}
          rotuloCompletar={rotuloLacuna}
          onPreencherRegistro={origens.irPara ? () => origens.irPara!("registro") : undefined}
          pedidoKit={post.pedido_kit}
          onMandarFotos={origens.irPara ? (pedido) => pedirFotosDoKit(pedido, origens.irPara!) : undefined}
          onPreencherFicha={origens.irPara ? () => origens.irPara!("ficha") : undefined}
        />
        {/* Rodada 11, Onda C: quem comenta a palavra recebe por DM o texto aprovado e o PDF do carrossel. */}
        {cenas.conta && temItemSalvavel(original) && <MaterialPorDm postId={original.id} legenda={original.legendas.instagram} />}
        <FalasUsadasNoPost post={original} />
        {temPorQue ? (
          <PorQueEste post={original} nicho={nichoDaAnalise(analise)} />
        ) : (
          <>
            {post.por_que && (
              <details className="group/porque mt-3 rounded-2xl bg-papel px-3 py-2 text-xs leading-relaxed text-tinta-2">
                <summary className="cursor-pointer list-none font-semibold text-tinta [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                  Mais sobre esta ideia <span aria-hidden="true" className="inline-block transition group-open/porque:rotate-90">›</span>
                </summary>
                <p className="mt-1">{post.por_que}</p>
              </details>
            )}
            {nichoDaAnalise(analise) && <ViraisParecidos post={original} nicho={analise.nicho} className={post.por_que ? "mt-1" : "mt-2"} />}
          </>
        )}

        {erroImagem && (
          <p className="mt-3 rounded-xl bg-pauta/10 px-3 py-2 text-xs leading-snug text-pauta-escura" role="alert">
            {erroImagem}
          </p>
        )}
        {/* Rodada 14: o viral pedia o founder e a conta não tem foto dele (só no post do founder). */}
        <AvisoFotoDoFounder analiseId={analise.id} post={original} />
        <AvisoRostoNoCartao
          analise={analise}
          post={original}
          indice={indice}
          pers={pers}
          rosto={rosto}
          ocupado={criandoImagem}
          custoCapa={custoCapa}
          onMudar={novaArte}
          onSemRosto={(p) => void criarImagem(p)}
        />
        {/* A foto de IA do founder já tem o aviso acima; a legenda "Sua foto" só vale para foto de verdade. */}
        {aceitaFoto && pers.foto && !criandoImagem && !erroImagem && !(pers.foto.startsWith("midia:") && rosto.capaIA) && (
          <p className="mt-3 text-center text-xs text-tinta-3">{pers.foto.startsWith("midia:") ? "Sua foto, texto do seu post." : "Imagem criada com IA, texto do seu post."}</p>
        )}

        {/* Rodada 19: a fala de verdade do cliente, ligada ao caso do post (só com a conta ligada). Na aba "Hoje" (foco) também, onde se decide. */}
        {(onDecidir || foco) && !publicado && <PerguntaDaFala post={original} />}

        {/* Na aba "Hoje", Aprovar e Recusar ficam numa barra fixa da própria aba, sempre à vista. */}
        {/* Publicado: já está no ar; recusar ou desaprovar aqui não tira o post da rede. */}
        {!foco && onDecidir && !publicado && <AprovarRecusar decisao={decisao} onDecidir={onDecidir} pedirMotivo={pedirMotivo} />}
        {!foco && aprovado && onResultado && <JaPostei atual={resultado} onSalvar={onResultado} semLink={linkNaAba} />}
        {/* Duas ações à vista: mudar o post com a IA (ou o texto, sem conta) e mudar a arte. Aprovado, as de postar
            sobem para a vista. O resto fica em "Mais opções". */}
        <div className={`${foco ? "mt-3" : "mt-2"} grid grid-cols-2 gap-2`}>
          {podeAjustar ? (
            <button type="button" aria-expanded={ajustando} onClick={alternarAjuste} className={ACAO}>
              Pedir ajuste
            </button>
          ) : (
            <button type="button" aria-expanded={!!rascunho} onClick={alternarTexto} className={ACAO}>
              Editar texto
            </button>
          )}
          <button ref={botaoEditarArte} type="button" onClick={() => setEditorAberto(true)} className={ACAO} title="Abre a arte no editor: textos, cores, fotos e lâminas">
            Editar arte
          </button>
          {aprovado && (
            <>
              <button type="button" onClick={copiar} className={ACAO}>
                {copiado ? <span className="text-aprovado">Copiado ✓</span> : "Copiar legenda"}
              </button>
              <button type="button" onClick={() => onBaixar(base, `${post.id}${total > 1 ? `-slide-${s + 1}` : ""}.png`)} className={ACAO}>
                Baixar arte
              </button>
            </>
          )}
        </div>
        {aprovado && publicacoes.ativo && (!redePeca || pecaAtual) && (
          <Publicar
            postId={original.id}
            rede={rede}
            chave={chaveConteudo}
            legenda={pecaDaRede || legendaDe(rede)}
            revisar={revisar}
            revisado={!!pers.revisado}
            onRevisado={(v) => {
              const { revisado: _antes, ...resto } = pers;
              void _antes;
              onPers(v ? { ...resto, revisado: true } : resto);
            }}
            onChecagem={(r, c) =>
              setPecas((p) => {
                const porRede = p.chave === chaveConteudo ? { ...p.porRede } : {};
                if (c) porRede[r] = c;
                else delete porRede[r];
                return { chave: chaveConteudo, porRede };
              })
            }
          />
        )}
        <button
          type="button"
          aria-expanded={mais}
          aria-controls={idMais}
          onClick={() => setMais((m) => !m)}
          className="mt-1 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full text-sm font-semibold text-tinta-2 transition-colors hover:bg-tinta/5 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Mais opções
          <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className={`transition-transform ${mais ? "rotate-180" : ""}`}>
            <path d="M5 7.5 10 12.5l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {mais && (
          <div id={idMais} className="mt-1 grid grid-cols-2 gap-2">
            {podeAjustar && (
              <button type="button" aria-expanded={!!rascunho} onClick={alternarTexto} className={ACAO_MAIS}>
                Editar texto
              </button>
            )}
            {!aprovado && (
              <>
                <button type="button" onClick={copiar} className={ACAO_MAIS}>
                  {copiado ? <span className="text-aprovado">Copiado ✓</span> : "Copiar legenda"}
                </button>
                <button type="button" onClick={() => onBaixar(base, `${post.id}${total > 1 ? `-slide-${s + 1}` : ""}.png`)} className={ACAO_MAIS}>
                  Baixar arte
                </button>
              </>
            )}
            {canvaLigado && (
              <button
                type="button"
                onClick={() => void paraCanva()}
                disabled={abrindoCanva}
                aria-busy={abrindoCanva}
                className={ACAO_MAIS}
                title="Abre este post no Canva, pronto para editar"
              >
                {abrindoCanva ? "Abrindo no Canva…" : "Editar no Canva"}
              </button>
            )}
            {aceitaFoto && custoCapa && !custoCapa.cabe && <AvisoSemCreditos className="col-span-2" />}
            {aceitaFoto && !(custoCapa && !custoCapa.cabe) && (
              <button
                type="button"
                onClick={() => void criarImagem()}
                disabled={criandoImagem}
                aria-busy={criandoImagem}
                className={`${ACAO_MAIS} col-span-2 flex-col py-2 leading-tight`}
              >
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="h-2 w-2 rounded-full bg-pauta" />
                  {criandoImagem ? "Criando a imagem…" : pers.foto?.startsWith("midia:") ? "Trocar por imagem com IA" : pers.foto ? "Gerar outra imagem" : "Criar imagem com IA"}
                </span>
                <span className="mt-0.5 text-xs font-normal text-tinta-3">
                  A IA cria uma imagem de fundo; leva uns 30 segundos.{custoCapa ? ` A imagem ${textoDoCustoDasImagens(custoCapa.creditos)}.` : ""}
                </span>
              </button>
            )}
            {aceitaFoto && pers.foto && !criandoImagem && (
              <button
                type="button"
                onClick={() => {
                  marcarSemCapa(analise.id, original.id);
                  novaArte({ ...pers, foto: null });
                }}
                className={`${ACAO_MAIS} col-span-2`}
              >
                Usar o modelo sem foto
              </button>
            )}
          </div>
        )}
        {editorAberto && (
          <EditorDoPost
            analise={analise}
            post={original}
            pers={pers}
            onFechar={({ edicao }) => {
              setEditorAberto(false);
              setTimeout(() => botaoEditarArte.current?.focus({ preventScroll: false }), 0);
              // O texto mudado na arte vira a edição do post (legenda e aprovação usam). O aprendizado o editor já mandou.
              if (JSON.stringify(edicao ?? null) !== JSON.stringify(pers.edicao ?? null)) onPers({ ...pers, edicao });
            }}
          />
        )}
        {avisoCanva && (
          <p className={`mt-2 text-xs leading-snug ${avisoCanva.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`} role={avisoCanva.tipo === "erro" ? "alert" : "status"}>
            {avisoCanva.texto}
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * A legenda inteira no cartão. Longa (mais de umas 8 linhas), aparece cortada com um degradê e o botão para ler
 * tudo, em vez de uma caixa com rolagem por dentro que esconde o fim.
 */
function Legenda({ texto }: { texto: string }) {
  const id = useId();
  const [inteira, setInteira] = useState(false);
  const [longa, setLonga] = useState(false);
  const caixa = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el || inteira) return;
    const medir = () => setLonga(el.scrollHeight > el.clientHeight + 2);
    // O observador mede na hora em que começa a observar e de novo quando a largura muda.
    const obs = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    if (obs) obs.observe(el);
    else queueMicrotask(medir);
    return () => obs?.disconnect();
  }, [texto, inteira]);
  return (
    <div className="mt-3 flex flex-1 flex-col">
      <div className="relative">
        <p id={id} ref={caixa} className={`whitespace-pre-line text-sm leading-relaxed text-tinta-2 ${inteira ? "" : "max-h-[11.5rem] overflow-hidden"}`}>
          {comLacunas(texto)}
        </p>
        {longa && !inteira && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-white to-white/0" />}
      </div>
      {(longa || inteira) && (
        <button
          type="button"
          aria-expanded={inteira}
          aria-controls={id}
          onClick={() => setInteira((v) => !v)}
          className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          {inteira ? "Mostrar menos" : "Ler a legenda inteira"}
        </button>
      )}
    </div>
  );
}

/** Marca pequena na aba da rede: publicado, agendado, saindo ou não publicou. */
function MarcaPublicacao({ estado }: { estado?: string }) {
  if (!estado || estado === "cancelado") return null;
  const texto = estado === "publicado" ? "publicado" : estado === "agendado" ? "agendado" : estado === "publicando" ? "publicando" : "não publicou";
  const cor = estado === "publicado" ? "bg-aprovado" : estado === "falhou" ? "bg-pauta-escura" : "bg-tinta-3";
  return (
    <>
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${cor}`} />
      <span className="sr-only">({texto})</span>
    </>
  );
}
