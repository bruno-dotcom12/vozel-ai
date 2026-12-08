"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PedidoKit } from "@/lib/motor/contrato";
import { Chip } from "@/components/onboarding/ui";
import { EntrevistaConversa } from "@/components/gravacao/EntrevistaConversa";
import { EntrevistaSemana } from "@/components/gravacao/EntrevistaSemana";
import { Gravador } from "@/components/gravacao/Gravador";
import {
  apagarDaMemoria,
  carregarMemoria,
  contarNaMemoria,
  editarNaMemoria,
  GRUPOS_MEMORIA,
  mensagemDaMemoria,
  ORIGEM_MEMORIA,
  usoDoItem,
  type EstiloMemoria,
  type EstilosMemoria,
  type ItemMemoria,
  type PerfilMemoria,
  type TipoMemoria,
} from "@/lib/client/memoria";
import { conversaNaTela } from "@/lib/client/conversa";
import { limiteDoTexto } from "@/lib/memoria/contrato";
import { AprendidoComVoce } from "./Aprendizado";
import { ApagarConta } from "./ApagarConta";
import { PautaDomingo } from "./PautaDomingo";
import { DuracaoDosVideos } from "./DuracaoDosVideos";
import { QuemApareceNasImagens } from "./QuemApareceNasImagens";
import { RitmoDaConta } from "./RitmoDaConta";
import { PedidoNaEntrevista } from "./PedidoNaEntrevista";
import { usePedidoRosto } from "./pedidoRosto";
import { usePedidoVariedade } from "./pedidoVariedade";
import { RegistroProfissional } from "./RegistroProfissional";
import { SuaHistoria } from "./SuaHistoria";
import { SuaMarca } from "./SuaMarca";
import { SuasFalas } from "./SuasFalas";
import { AvisosPorEmail } from "./AvisosPorEmail";
import { MinhaEmpresa } from "./MinhaEmpresa";
import { PerfisAdmirados } from "./PerfisAdmirados";
import { EVENTO_IR_PARA, SuasFotos } from "./SuasFotos";
import { SuasRedes } from "./SuasRedes";

type Filtro = "tudo" | PerfilMemoria;
const FILTROS: { id: Filtro; nome: string }[] = [
  { id: "tudo", nome: "Tudo" },
  { id: "founder", nome: "Você" },
  { id: "empresa", nome: "Empresa" },
];

/** O que cada grupo guarda, numa linha, para quem bate o olho saber o que tem ali. */
const SOBRE_O_GRUPO: Record<TipoMemoria, string> = {
  historia: "Casos com começo, virada e fim.",
  opiniao: "O que você pensa do seu mercado.",
  prova: "Resultados que mostram que funciona.",
  cliente: "Quem compra de você e por quê.",
  objecao: "As dúvidas que aparecem antes da compra.",
  frase: "Jeitos seus de dizer as coisas.",
  bastidor: "Como as coisas funcionam por dentro.",
  dado: "Números que você citou.",
};

/** Sugestões do "Grave o que quiser": tocar numa deixa a gravação com esse assunto. */
const SUGESTOES: { id: string; nome: string; pergunta: string; exemplo: string }[] = [
  { id: "evento", nome: "Um evento que você foi", pergunta: "Conte sobre um evento que você foi e o que tirou dele.", exemplo: "Ex.: fui num encontro de clínicas e todo mundo reclamava da mesma coisa: paciente que falta." },
  { id: "cliente", nome: "Um cliente desta semana", pergunta: "Conte sobre um cliente desta semana.", exemplo: "Ex.: um cliente quase cancelou na terça e mudou de ideia quando mostrei o relatório." },
  { id: "bastidor", nome: "Um bastidor", pergunta: "Conte um bastidor do seu trabalho.", exemplo: "Ex.: toda segunda eu reviso os contratos da semana antes de abrir o e-mail." },
  { id: "opiniao", nome: "Uma opinião", pergunta: "Qual opinião sua sobre o seu mercado pouca gente tem coragem de dizer?", exemplo: "Ex.: desconto na primeira compra atrai o cliente errado." },
];
const EXEMPLO_LIVRE = "Ex.: semana passada uma cliente cancelou porque achou o preço alto. Voltou dois meses depois dizendo que a planilha dela deu errado.";

const LIMITE_NOVO = 6000;
/** Grupo com mais itens que isso começa fechado em "Ver mais". */
const VISIVEIS_POR_GRUPO = 4;
/** Depois de contar algo novo, confere mais algumas vezes se os itens já aparecem na lista. */
const TENTATIVAS_NOVOS = 3;
const ESPERA_NOVOS = 1500;

const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const CAMPO =
  "w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none";
const BOTAO =
  "tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const ACAO = "inline-flex min-h-11 items-center text-sm text-tinta-2 " + LINK;
/** Ações de cada item: menores e mais apagadas que o texto, que é o que importa. */
const ACAO_ITEM = "inline-flex min-h-11 items-center text-[0.8125rem] text-tinta-3 " + LINK;
const TITULO_SECAO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";

const semAssinar = () => () => {};
const entrevistaDeExemplo = () => new URLSearchParams(window.location.search).get("entrevista") === "exemplo";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function focarGravacao() {
  const alvo = document.getElementById("grave-o-que-quiser");
  alvo?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  document.getElementById("memoria-novo")?.focus({ preventScroll: true });
}

/** Item apontado: `alvo` é "#memoria-<id>"; `vez` muda a cada pedido, para destacar de novo o mesmo item. */
type Ancora = { alvo: string; vez: number };

/**
 * Item que o "Veio de" do cartão pediu para mostrar: pelo evento do painel (EVENTO_IR_PARA, com "memoria-<id>") ou
 * pelo endereço (`#memoria-<id>`). Como os grupos começam recolhidos e a lista chega depois, o grupo do item abre
 * sozinho e a linha rola até a vista e fica destacada por 2 s quando aparece.
 */
function useAncora(): Ancora {
  const [ancora, setAncora] = useState<Ancora>({ alvo: "", vez: 0 });
  useEffect(() => {
    const apontar = (alvo: string) => setAncora((a) => ({ alvo, vez: a.vez + 1 }));
    const doEndereco = () => window.location.hash.startsWith("#memoria-") && apontar(window.location.hash);
    // O painel repete o aviso até o item existir: só conta como pedido novo o primeiro de cada sequência.
    let ultimo = { alvo: "", em: 0 };
    const doPainel = (e: Event) => {
      const alvo = (e as CustomEvent<string>).detail;
      if (typeof alvo !== "string" || !alvo.startsWith("memoria-")) return;
      const agora = Date.now();
      const repetido = ultimo.alvo === alvo && agora - ultimo.em < 1000;
      ultimo = { alvo, em: agora };
      if (!repetido) apontar(`#${alvo}`);
    };
    doEndereco();
    window.addEventListener("hashchange", doEndereco);
    window.addEventListener(EVENTO_IR_PARA, doPainel);
    return () => {
      window.removeEventListener("hashchange", doEndereco);
      window.removeEventListener(EVENTO_IR_PARA, doPainel);
    };
  }, []);
  return ancora;
}

/** Atalhos do topo: a página tem três partes e, no celular, cada uma é longa. */
const PARTES = [
  { id: "parte-entrevista", nome: "Entrevista" },
  { id: "ficha", nome: "Sua história" },
  { id: "marca", nome: "Sua marca" },
  { id: "parte-fotos", nome: "Fotos" },
  { id: "parte-redes", nome: "Redes" },
  { id: "parte-admirados", nome: "Perfis que admira" },
  { id: "pauta-domingo", nome: "E-mail" },
  { id: "parte-contou", nome: "O que você contou" },
] as const;
const ATALHO =
  "inline-flex min-h-11 items-center rounded-full border border-tinta/15 bg-white px-4 text-sm font-medium text-tinta transition-colors hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * Aba "Sobre você", de cima para baixo: o que já sabemos em números simples, com o convite para contar mais;
 * a entrevista da semana em destaque, sempre com o "Grave o que quiser" ao lado; a memória em cartões por tipo,
 * com a origem de cada item, quantas vezes entrou em post e as ações de corrigir, desativar e apagar; e por fim
 * o que aprendemos com as recusas e edições e o jeito de escrever. Só existe com a conta ligada.
 */
export function TelaMemoria({
  origemFotos,
  pauta,
  nicho,
  pedidosKit,
}: {
  origemFotos?: { site?: string; instagram?: string };
  /** Rodada 10: o que o motor pediu nesta pauta (pedido_kit dos posts), para o aviso em Suas fotos. */
  pedidosKit?: PedidoKit[];
  /** Nicho da pauta aberta: nos regulados (CRO, CRM, OAB...), o registro profissional aparece aqui (#registro). */
  nicho?: string | null;
  /** A pauta aberta: se for de outro site que não a empresa da conta, aparece "Esta é a minha empresa". */
  pauta?: { analiseId: string; dominio: string; nome: string };
} = {}) {
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro">("carregando");
  // Fotos por IA: o pedido das fotos que liberam os estilos sérios e de perfil (só com consentimento ativo).
  const pedidoRosto = usePedidoRosto();
  // R18: uma foto séria e uma de perfil, quando só há um tipo (Suas fotos alimenta). Com o aceite da IA, o pedido do rosto já diz o mesmo.
  const pedidoVariedade = usePedidoVariedade();
  const [erroCarga, setErroCarga] = useState("");
  const [itens, setItens] = useState<ItemMemoria[]>([]);
  const [estilo, setEstilo] = useState<EstilosMemoria>({});
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  const [novos, setNovos] = useState<Set<string>>(() => new Set());
  const [regrasAtivas, setRegrasAtivas] = useState(0);
  // "Grave o que quiser" fica recolhido abaixo da entrevista: uma porta principal (a entrevista), a outra à mão.
  const [livre, setLivre] = useState(false);
  // O que aprendemos e o jeito de escrever: para ler de vez em quando, então começa recolhido.
  const [aprendidoAberto, setAprendidoAberto] = useState(false);
  // `?entrevista=exemplo`: a entrevista em conversa roda com um founder de exemplo, sem sair do aparelho.
  const conversaDeExemplo = useSyncExternalStore(semAssinar, entrevistaDeExemplo, () => false);
  const vivo = useRef(true);
  const ancora = useAncora();

  const carregar = useCallback(
    () =>
      carregarMemoria().then(
        (r) => {
          if (!vivo.current) return null;
          setItens(r.itens);
          setEstilo(r.estilo);
          setFase("pronta");
          return r.itens;
        },
        (e: unknown) => {
          if (!vivo.current) return null;
          setErroCarga(mensagemDaMemoria(e));
          setFase((f) => (f === "pronta" ? f : "erro"));
          return null;
        },
      ),
    [],
  );

  useEffect(() => {
    vivo.current = true;
    void carregar();
    return () => {
      vivo.current = false;
    };
  }, [carregar]);

  /**
   * Recarrega até os itens novos aparecerem (a extração pode terminar um pouco depois da resposta).
   * Sem ids conhecidos (ex.: fala transcrita, cuja extração roda à parte), tenta todas as vezes por garantia.
   */
  async function mostrarNovos(ids: string[] | null) {
    if (ids) setNovos(new Set(ids));
    for (let i = 0; i <= TENTATIVAS_NOVOS; i++) {
      const lista = await carregar();
      if (!lista || !vivo.current) return;
      if (ids && ids.every((id) => lista.some((x) => x.id === id))) return;
      if (i < TENTATIVAS_NOVOS) await espera(ESPERA_NOVOS);
    }
  }

  const trocar = (item: ItemMemoria) => setItens((l) => l.map((x) => (x.id === item.id ? item : x)));
  const tirar = (id: string) => setItens((l) => l.filter((x) => x.id !== id));

  const doFiltro = filtro === "tudo" ? itens : itens.filter((i) => i.perfil === filtro);
  const contagem = (f: Filtro) => (f === "tudo" ? itens.length : itens.filter((i) => i.perfil === f).length);
  const grupos = GRUPOS_MEMORIA.map((g) => ({ ...g, itens: doFiltro.filter((i) => i.tipo === g.tipo) })).filter((g) => g.itens.length);
  const vazia = fase === "pronta" && !itens.length;
  const livreAberto = livre || vazia;

  function contarMais() {
    // A porta principal é a entrevista em conversa: com uma pergunta aberta, "Contar mais" leva até ela.
    const resposta = document.querySelector<HTMLElement>("#parte-entrevista [data-gravar], #parte-entrevista #gravador-texto");
    if (resposta && !resposta.closest("[hidden]")) {
      const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      document.getElementById("parte-entrevista")?.scrollIntoView?.({ behavior: suave ? "smooth" : "auto", block: "start" });
      resposta.focus({ preventScroll: true });
      return;
    }
    setLivre(true);
    if (livreAberto) return focarGravacao();
    // Abre primeiro; o campo só existe depois de pintar.
    requestAnimationFrame(focarGravacao);
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 sm:pt-10">
      <header>
        <h2 id="titulo-memoria" className="text-balance font-display text-[1.75rem] font-semibold leading-[1.1] tracking-[-0.025em] sm:text-4xl">
          O que sabemos sobre você
        </h2>
        <Resumo fase={fase} itens={itens} regrasAtivas={regrasAtivas} />
        {pauta && <MinhaEmpresa pauta={pauta} />}
        <button
          type="button"
          onClick={contarMais}
          className="tocavel mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-pauta-escura px-5 text-sm font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-white" />
          {vazia ? "Contar a primeira" : "Contar mais"}
        </button>
      </header>

      <nav aria-label="Partes desta página" className="mt-6 flex flex-wrap gap-2">
        {PARTES.map((p) => (
          <a key={p.id} href={`#${p.id}`} className={ATALHO}>
            {p.nome}
          </a>
        ))}
      </nav>

      <section
        id="parte-entrevista"
        aria-labelledby="titulo-entrevista"
        className="mt-8 scroll-mt-24 rounded-[2rem] bg-papel-2 px-4 pb-4 pt-6 sm:px-6 sm:pb-6 sm:pt-7"
      >
        <h3 id="titulo-entrevista" className={TITULO_SECAO}>
          Entrevista da semana
        </h3>
        <PedidoNaEntrevista pedidos={pedidosKit ?? []} extra={pedidoRosto ?? pedidoVariedade} />
        {/* A conversa só aparece com NEXT_PUBLIC_ENTREVISTA_CONVERSA (ou no exemplo); senão, as perguntas da semana. */}
        {conversaNaTela() || conversaDeExemplo ? (
          <>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2 sm:text-base">
              Uma pergunta por vez, e a próxima puxa o fio do que você contou. Responda falando ou escrevendo, e pare quando quiser.
            </p>
            <EntrevistaConversa className="mt-5" exemplo={conversaDeExemplo} onConcluida={() => void carregar()} />
          </>
        ) : (
          <>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2 sm:text-base">
              Não precisa responder tudo. Mas quanto mais você conta, mais os posts soam como você.
            </p>
            <EntrevistaSemana className="mt-5" onConcluida={() => void carregar()} />
          </>
        )}
        {livreAberto ? (
          <GraveOQueQuiser
            vazio={vazia}
            onGuardado={(ids) => {
              // Quem acabou de contar continua vendo o campo e o aviso, mesmo quando a memória deixa de estar vazia.
              setLivre(true);
              return mostrarNovos(ids);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setLivre(true)}
            aria-expanded={false}
            className="mt-4 flex min-h-14 w-full items-center justify-between gap-3 rounded-3xl border border-tinta/10 bg-white px-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            <span>
              <span className="block font-semibold text-tinta">Prefere falar livre?</span>
              <span className="block text-sm text-tinta-2">Grave ou escreva o que quiser, sem pergunta.</span>
            </span>
            <span aria-hidden="true" className="text-xl text-tinta-3">
              +
            </span>
          </button>
        )}
      </section>

      <SuaHistoria />

      <SuaMarca />

      <SuasFalas memoria={itens} />

      <div id="parte-fotos" className="scroll-mt-24">
        <SuasFotos origem={origemFotos} pedidos={pedidosKit} />
      </div>

      <QuemApareceNasImagens />

      <div id="parte-redes" className="scroll-mt-24">
        <SuasRedes />
      </div>

      <PerfisAdmirados />

      <PautaDomingo />

      <RegistroProfissional nicho={nicho} />

      <RitmoDaConta />

      <DuracaoDosVideos />

      <AvisosPorEmail />

      {fase === "carregando" && (
        <div role="status" aria-live="polite" className="mt-12">
          <p className="text-sm text-tinta-3">Buscando o que você já contou…</p>
          <div className="mt-4 space-y-3" aria-hidden>
            {[0, 1, 2].map((k) => (
              <div key={k} className="h-24 animate-pulse rounded-3xl bg-white" />
            ))}
          </div>
        </div>
      )}

      {fase === "erro" && (
        <div className="mt-12 rounded-3xl border border-pauta/30 bg-pauta/5 px-5 py-4">
          <p role="alert" className="text-tinta-2">
            {erroCarga}
          </p>
          <button type="button" onClick={() => void carregar()} className={`mt-2 ${ACAO}`}>
            Tentar de novo
          </button>
        </div>
      )}

      {vazia && (
        <section aria-labelledby="memoria-vazia" className="mt-12 rounded-3xl border border-dashed border-tinta/20 px-5 py-8 text-center sm:px-8">
          <h3 id="memoria-vazia" className="font-display text-xl font-semibold tracking-[-0.01em]">
            Ainda não guardamos nada sobre você
          </h3>
          <p className="mx-auto mt-2 max-w-md text-tinta-2">
            Responda uma pergunta da entrevista ou grave uma história de cliente, uma opinião sobre o seu mercado ou um resultado com número.
          </p>
        </section>
      )}

      {fase === "pronta" && itens.length > 0 && (
        <section id="parte-contou" aria-labelledby="titulo-contou" className="mt-14 scroll-mt-24">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            <h3 id="titulo-contou" className={TITULO_SECAO}>
              O que você já contou
            </h3>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Mostrar itens de">
              {FILTROS.map((f) => (
                <Chip key={f.id} ativo={filtro === f.id} onClick={() => setFiltro(f.id)}>
                  {f.nome}
                  <span className="tabular-nums opacity-70">{contagem(f.id)}</span>
                </Chip>
              ))}
            </div>
          </div>
          <p className="mt-1.5 max-w-xl text-sm text-tinta-3">Os posts usam estes itens com as suas palavras. Corrija o que estiver errado e desative o que não quer ver em post.</p>

          {!grupos.length && <p className="mt-6 text-tinta-2">{filtro === "empresa" ? "Nada guardado sobre a empresa ainda." : "Nada guardado sobre você ainda."}</p>}

          {/* Um cartão só, com um grupo por linha: recolhidos, cabem numa tela do celular. */}
          <div className="mt-6 divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white">
            {grupos.map((g) => (
              <GrupoMemoria key={g.tipo} tipo={g.tipo} nome={g.nome} itens={g.itens} novos={novos} ancora={ancora} onTrocar={trocar} onTirar={tirar} />
            ))}
          </div>
        </section>
      )}

      {/* Continua montado quando recolhido: o número de preferências aprendidas aparece no resumo do topo. */}
      <div className="mt-14 border-t border-tinta/10 pt-6">
        <button
          type="button"
          onClick={() => setAprendidoAberto((v) => !v)}
          aria-expanded={aprendidoAberto}
          aria-controls="parte-aprendido"
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          <span className={TITULO_SECAO}>O que aprendemos com as suas escolhas</span>
          <span aria-hidden="true" className={`text-xl text-tinta-3 transition-transform ${aprendidoAberto ? "rotate-45" : ""}`}>
            +
          </span>
        </button>
        <div id="parte-aprendido" hidden={!aprendidoAberto}>
          <AprendidoComVoce filtro={filtro} onRegrasAtivas={setRegrasAtivas} />
          {fase === "pronta" && <Estilo estilo={estilo} filtro={filtro} />}
        </div>
      </div>

      <ApagarConta />
    </div>
  );
}

/** Uma frase com o que já sabemos, em números simples. */
function Resumo({ fase, itens, regrasAtivas }: { fase: "carregando" | "pronta" | "erro"; itens: ItemMemoria[]; regrasAtivas: number }) {
  const base = "mt-3 max-w-xl text-base leading-relaxed text-tinta-2 sm:text-lg";
  if (fase !== "pronta" || !itens.length) {
    return (
      <p className={base}>
        Tudo aqui sai do que você conta. Quanto mais você fala da sua rotina, dos seus clientes e do que pensa, mais os posts soam como você.
      </p>
    );
  }
  const emPost = itens.filter((i) => i.usado_em_posts > 0).length;
  const n = (x: number) => <strong className="font-semibold tabular-nums text-tinta">{x}</strong>;
  return (
    <p className={base}>
      Guardamos {n(itens.length)} {itens.length === 1 ? "coisa que você contou" : "coisas que você contou"}
      {emPost > 0 ? (
        <>
          , e {n(emPost)} {emPost === 1 ? "já entrou em post" : "já entraram em posts"}.
        </>
      ) : (
        ". Elas entram nos próximos posts."
      )}
      {regrasAtivas > 0 && (
        <>
          {" "}
          Também aprendemos {n(regrasAtivas)} {regrasAtivas === 1 ? "preferência sua" : "preferências suas"} de escrita.
        </>
      )}
    </p>
  );
}

/** "Grave o que quiser": sempre à mão, com sugestões de assunto. Voz ou texto vão para a memória. */
function GraveOQueQuiser({ vazio, onGuardado }: { vazio: boolean; onGuardado: (ids: string[] | null) => Promise<void> }) {
  const [texto, setTexto] = useState("");
  const [tema, setTema] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const curto = texto.trim().length < 3;
  const sugestao = SUGESTOES.find((s) => s.id === tema);

  async function enviar() {
    if (curto || enviando) return;
    setEnviando(true);
    setAviso(null);
    try {
      const r = await contarNaMemoria(texto);
      setTexto("");
      setAviso(
        r.inseridos
          ? { tipo: "ok", texto: r.inseridos === 1 ? "Pronto. Guardamos 1 item novo." : `Pronto. Guardamos ${r.inseridos} itens novos.` }
          : { tipo: "ok", texto: "Nada novo entrou. Isso já estava guardado ou não trouxe um fato que vire post." },
      );
      if (r.ids.length) await onGuardado(r.ids);
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDaMemoria(e) });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div id="grave-o-que-quiser" className={`mt-4 scroll-mt-24 rounded-3xl border bg-white p-5 sm:p-7 ${vazio ? "border-pauta/40" : "border-tinta/10"}`}>
      <h4 className="font-display text-xl font-semibold tracking-[-0.01em]">
        <label htmlFor="memoria-novo">Grave o que quiser</label>
      </h4>
      <p className="mt-1 text-sm leading-relaxed text-tinta-2">Sem pergunta, do seu jeito. A gente separa em partes e guarda com as suas palavras.</p>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Sugestões de assunto">
        {SUGESTOES.map((s) => (
          <Chip key={s.id} ativo={tema === s.id} onClick={() => setTema(tema === s.id ? null : s.id)}>
            {s.nome}
          </Chip>
        ))}
      </div>

      <Gravador className="mt-5" fonte="manual" alimentarMemoria semEscrever pergunta={sugestao?.pergunta} rotuloGravar="Gravar outro assunto" onTranscrito={() => void onGuardado(null)} />

      <div className="mt-5 border-t border-tinta/10 pt-4">
        <p className="text-sm font-medium text-tinta-2">Prefere escrever?</p>
        <textarea
          id="memoria-novo"
          rows={3}
          maxLength={LIMITE_NOVO}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={sugestao?.exemplo ?? EXEMPLO_LIVRE}
          className={`mt-2 ${CAMPO}`}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => void enviar()} disabled={curto || enviando} aria-busy={enviando} className={BOTAO}>
            {enviando ? "Guardando…" : "Guardar"}
          </button>
          {enviando && (
            <span role="status" className="text-sm text-tinta-3">
              Separando em itens. Leva alguns segundos.
            </span>
          )}
          {!enviando && aviso && (
            <span role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
              {aviso.texto}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Um tipo de memória num cartão: nome, quantos, o que guarda e os itens, com "Ver mais" quando são muitos. */
function GrupoMemoria({
  tipo,
  nome,
  itens,
  novos,
  ancora,
  onTrocar,
  onTirar,
}: {
  tipo: TipoMemoria;
  nome: string;
  itens: ItemMemoria[];
  novos: Set<string>;
  /** Item pedido pelo "Veio de": o grupo com esse item abre inteiro. */
  ancora: Ancora;
  onTrocar: (i: ItemMemoria) => void;
  onTirar: (id: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  // O grupo começa recolhido (só nome, quantos e o que guarda); item novo abre o grupo sozinho.
  const [expandido, setExpandido] = useState(false);
  const temNovo = itens.some((i) => novos.has(i.id));
  const apontado = itens.find((i) => ancora.alvo === `#memoria-${i.id}`)?.id;
  const mostrar = expandido || temNovo || !!apontado;
  // Item novo (ou o apontado pelo endereço) nunca fica escondido atrás do "Ver mais".
  const temNovoEscondido = itens.slice(VISIVEIS_POR_GRUPO).some((i) => novos.has(i.id) || i.id === apontado);
  const visiveis = aberto || temNovoEscondido ? itens : itens.slice(0, VISIVEIS_POR_GRUPO);
  const escondidos = itens.length - visiveis.length;
  return (
    <section aria-labelledby={`grupo-${tipo}`} className={`px-5 sm:px-6 ${mostrar ? "pb-2 pt-2" : ""}`}>
      <h4 id={`grupo-${tipo}`}>
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          aria-expanded={mostrar}
          aria-controls={`itens-${tipo}`}
          className="flex min-h-12 w-full items-center justify-between gap-3 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          <span>
            <span className="flex items-baseline gap-2 font-display text-lg font-semibold tracking-[-0.01em]">
              {nome}
              <span className="text-sm font-normal tabular-nums text-tinta-3">{itens.length}</span>
            </span>
            {mostrar && <span className="mt-0.5 block text-sm font-normal text-tinta-3">{SOBRE_O_GRUPO[tipo]}</span>}
          </span>
          <span aria-hidden="true" className={`shrink-0 text-xl text-tinta-3 transition-transform ${mostrar ? "rotate-45" : ""}`}>
            +
          </span>
        </button>
      </h4>
      {mostrar && (
        <>
      <ul id={`itens-${tipo}`} className="mt-1 divide-y divide-tinta/10">
        {visiveis.map((item) => (
          <LinhaMemoria key={item.id} item={item} novo={novos.has(item.id)} apontado={item.id === apontado ? ancora.vez : 0} onTrocar={onTrocar} onTirar={onTirar} />
        ))}
      </ul>
      {escondidos > 0 && (
        <button type="button" onClick={() => setAberto(true)} className={`${ACAO} mb-2 font-semibold`}>
          Ver mais {escondidos}
        </button>
      )}
      {aberto && itens.length > VISIVEIS_POR_GRUPO && !temNovoEscondido && (
        <button type="button" onClick={() => setAberto(false)} className={`${ACAO} mb-2`}>
          Mostrar menos
        </button>
      )}
        </>
      )}
    </section>
  );
}

/** Um item: texto, origem, uso em posts e as ações (editar no lugar, desativar ou ativar, apagar com confirmação). */
function LinhaMemoria({
  item,
  novo,
  apontado = 0,
  onTrocar,
  onTirar,
}: {
  item: ItemMemoria;
  novo: boolean;
  /** Diferente de 0 quando o "Veio de" apontou para este item (muda a cada pedido). */
  apontado?: number;
  onTrocar: (i: ItemMemoria) => void;
  onTirar: (id: string) => void;
}) {
  const [modo, setModo] = useState<"ver" | "editar" | "apagar">("ver");
  const [rascunho, setRascunho] = useState(item.texto);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLTextAreaElement>(null);
  const linha = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (modo === "editar") campo.current?.focus();
  }, [modo]);

  // Veio de um "Veio de" do cartão: a linha rola até a vista e fica destacada por 2 s.
  useEffect(() => {
    const el = linha.current;
    if (!apontado || !el) return;
    const suave = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView?.({ block: "center", behavior: suave ? "smooth" : "auto" });
    el.animate?.(
      [
        { backgroundColor: "rgb(255 74 28 / 0.16)", boxShadow: "0 0 0 2px rgb(200 53 14 / 0.6)" },
        { backgroundColor: "rgb(255 74 28 / 0.16)", boxShadow: "0 0 0 2px rgb(200 53 14 / 0.6)", offset: 0.75 },
        { backgroundColor: "rgb(255 74 28 / 0)", boxShadow: "0 0 0 2px rgb(200 53 14 / 0)" },
      ],
      { duration: 2000, easing: "ease-out" },
    );
  }, [apontado]);

  async function rodar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await acao();
    } catch (e) {
      setErro(mensagemDaMemoria(e));
    } finally {
      setOcupado(false);
    }
  }

  const salvar = () =>
    rodar(async () => {
      const t = rascunho.trim();
      if (!t) {
        setErro("O item não pode ficar vazio. Se não quer mais, apague.");
        return;
      }
      if (t !== item.texto) onTrocar(await editarNaMemoria(item.id, { texto: t }));
      setModo("ver");
    });
  const alternarAtivo = () => rodar(async () => onTrocar(await editarNaMemoria(item.id, { ativo: !item.ativo })));
  const apagar = () =>
    rodar(async () => {
      await apagarDaMemoria(item.id);
      onTirar(item.id);
    });

  return (
    <li id={`memoria-${item.id}`} ref={linha} className={`scroll-mt-24 py-4 ${novo ? "-mx-3 rounded-2xl bg-pauta/5 px-3" : apontado ? "-mx-3 rounded-2xl px-3" : ""}`} aria-busy={ocupado}>
      {modo === "editar" ? (
        <div>
          <label htmlFor={`editar-${item.id}`} className="sr-only">
            Corrigir o item
          </label>
          <textarea
            ref={campo}
            id={`editar-${item.id}`}
            rows={3}
            maxLength={limiteDoTexto(item.tipo)}
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setRascunho(item.texto);
                setModo("ver");
              }
            }}
            className={CAMPO}
          />
          <div className="mt-2 flex flex-wrap items-center gap-4">
            <button type="button" onClick={() => void salvar()} disabled={ocupado} className={BOTAO}>
              {ocupado ? "Salvando…" : "Salvar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setRascunho(item.texto);
                setErro("");
                setModo("ver");
              }}
              className={ACAO}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <p className={`max-w-[65ch] text-base leading-relaxed [overflow-wrap:anywhere] ${item.ativo ? "text-tinta" : "text-tinta-3"}`}>{item.texto}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tinta-3">
          {novo && <span className="rounded-full bg-pauta-escura px-2 py-0.5 font-semibold text-white">novo</span>}
          <span className={item.usado_em_posts > 0 ? "font-medium text-salvia" : ""}>{usoDoItem(item.usado_em_posts)}</span>
          <span>
            <span>{ORIGEM_MEMORIA[item.fonte]}</span> <span aria-hidden>·</span> <span>{item.perfil === "empresa" ? "sobre a empresa" : "sobre você"}</span>
          </span>
          {!item.ativo && <span className="rounded-full bg-tinta/10 px-2 py-0.5 font-medium text-tinta-2">desativado, fica fora dos posts</span>}
        </p>
        {modo === "ver" && (
          <div className="-my-1 flex flex-wrap items-center gap-x-4">
            <button type="button" onClick={() => setModo("editar")} disabled={ocupado} className={ACAO_ITEM}>
              Editar
            </button>
            <button type="button" onClick={() => void alternarAtivo()} disabled={ocupado} className={ACAO_ITEM}>
              {item.ativo ? "Desativar" : "Ativar"}
            </button>
            <button type="button" onClick={() => setModo("apagar")} disabled={ocupado} className={ACAO_ITEM}>
              Apagar
            </button>
          </div>
        )}
      </div>

      {modo === "apagar" && (
        <div role="group" aria-label="Confirmar apagar" className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-pauta/5 px-3 py-2">
          <span className="text-sm text-tinta-2">Apagar de vez? Os posts não vão mais usar isso.</span>
          <button
            type="button"
            onClick={() => void apagar()}
            disabled={ocupado}
            className="tocavel inline-flex h-11 items-center rounded-full bg-pauta-escura px-4 text-sm font-semibold text-white hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            {ocupado ? "Apagando…" : "Sim, apagar"}
          </button>
          <button type="button" onClick={() => setModo("ver")} className={ACAO}>
            Cancelar
          </button>
        </div>
      )}

      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </li>
  );
}

const temEstilo = (e?: EstiloMemoria) => !!e && (!!e.tom || e.palavras_que_usa.length > 0 || e.palavras_proibidas.length > 0);

/** O jeito de escrever que a memória aprendeu, só para ler. */
function Estilo({ estilo, filtro }: { estilo: EstilosMemoria; filtro: Filtro }) {
  const perfis = (["founder", "empresa"] as const).filter((p) => (filtro === "tudo" || filtro === p) && temEstilo(estilo[p]));
  if (!perfis.length) return null;
  return (
    <section aria-labelledby="titulo-estilo" className="mt-14">
      <h3 id="titulo-estilo" className={TITULO_SECAO}>
        Seu jeito de escrever
      </h3>
      <p className="mt-1.5 text-sm text-tinta-3">A gente aprende isso das suas falas e textos, para os posts soarem como você.</p>
      <div className={`mt-5 grid gap-4 ${perfis.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {perfis.map((p) => {
          const e = estilo[p]!;
          return (
            <div key={p} className="rounded-3xl border border-tinta/10 bg-white px-5 py-5">
              <p className="text-sm font-semibold text-tinta-3">{p === "founder" ? "Você" : "A empresa"}</p>
              {e.tom && (
                <p className="mt-2 text-balance font-display text-xl font-medium leading-snug tracking-[-0.01em] text-tinta">
                  <span className="sr-only">Tom: </span>
                  <span>{e.tom}</span>
                </p>
              )}
              <Palavras titulo={p === "founder" ? "Palavras que você usa" : "Palavras que a marca usa"} lista={e.palavras_que_usa} />
              <Palavras titulo={p === "founder" ? "Palavras que você evita" : "Palavras que a marca evita"} lista={e.palavras_proibidas} riscado />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Palavras({ titulo, lista, riscado = false }: { titulo: string; lista: string[]; riscado?: boolean }) {
  if (!lista.length) return null;
  return (
    <div className="mt-4">
      <p className="text-xs font-medium text-tinta-3">{titulo}</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label={titulo}>
        {lista.map((w) => (
          <li key={w} className={`rounded-full px-2.5 py-1 text-sm ${riscado ? "bg-papel text-tinta-3 line-through decoration-pauta/70" : "bg-papel-2/70 text-tinta"}`}>
            {w}
          </li>
        ))}
      </ul>
    </div>
  );
}
