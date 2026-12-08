"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Chip } from "@/components/onboarding/ui";
import { ErroConta } from "@/lib/client/conta";
import { clienteRosto, ESPERA_EXEMPLO_MS, mensagemDoRosto, modoExemploRosto } from "@/lib/client/rosto";
import { textoDoCusto } from "@/lib/client/creditos";
import { AvisoSemCreditos, useCustoDaAcao } from "@/components/creditos/Creditos";
import { ESTILOS_ROSTO, INTERVALO_CONSULTA_MS, MAX_ESTILOS_POR_PEDIDO, estiloPorId, textoDoErroDaFoto, type EstadoRosto, type Gerada, type UsoEstilo } from "@/lib/rosto/estilos";

const BOTAO =
  "tocavel inline-flex h-11 items-center justify-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel transition-colors hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const ACAO = "inline-flex min-h-11 items-center text-[0.8125rem] text-tinta-2 " + LINK;

const quando = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
};

/**
 * "Crie fotos novas suas com IA", dentro de Suas fotos: primeiro o consentimento (o que fazemos, o que nunca fazemos,
 * desligar quando quiser), depois os estilos prontos, o acompanhamento, e a grade das criadas com o selo
 * "Criada com IA", para aprovar, recusar ou apagar. Só as aprovadas entram nos posts.
 * Rodada 10: os estilos vêm agrupados pelo tipo de post, e cada criada pendente aparece lado a lado com a foto original,
 * com Aprovar e Descartar. `onAprovada` avisa Suas fotos para trazer a aprovada para a grade.
 */
export function FotosComIA({ onAprovada }: { onAprovada?: () => void } = {}) {
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro" | "fora">("carregando");
  const [erro, setErro] = useState("");
  const [estado, setEstado] = useState<EstadoRosto | null>(null);
  const vivo = useRef(true);
  const exemplo = modoExemploRosto();
  const [aberto, setAberto] = useState(false);

  const carregar = useCallback(
    () =>
      clienteRosto()
        .estado()
        .then(
          (e) => {
            if (!vivo.current) return;
            setEstado(e);
            setFase("pronta");
          },
          (e: unknown) => {
            if (!vivo.current) return;
            if (e instanceof ErroConta && e.status === 404) setFase("fora");
            else {
              setErro(mensagemDoRosto(e));
              setFase((f) => (f === "pronta" ? f : "erro"));
            }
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

  // Fotos sendo criadas (ou o preparo): consulta de novo até terminar.
  const ocupado = !!estado && (estado.preparo === "preparando" || estado.geradas.some((g) => g.estado === "gerando"));
  const [volta, setVolta] = useState(0);
  useEffect(() => {
    if (!ocupado) return;
    const t = setTimeout(
      () => {
        void carregar().then(() => vivo.current && setVolta((v) => v + 1));
      },
      exemplo ? Math.min(INTERVALO_CONSULTA_MS, ESPERA_EXEMPLO_MS / 2) : INTERVALO_CONSULTA_MS,
    );
    return () => clearTimeout(t);
  }, [ocupado, volta, carregar, exemplo]);

  if (fase === "fora") return null;

  // Recolhido por padrão (a aba "Sobre você" é longa no celular). O título diz o que espera a pessoa, e um toque abre.
  const esperandoVoce = estado ? estado.geradas.filter((g) => g.estado === "pendente").length : 0;
  const mostrar = aberto || fase === "erro";
  const situacao = ocupado ? "criando…" : esperandoVoce ? `${esperandoVoce} esperando você` : "";

  return (
    <section aria-labelledby="titulo-fotos-ia" className={`mt-10 rounded-[2rem] bg-papel-2 px-4 sm:px-6 ${mostrar ? "pb-5 pt-4" : "py-2"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h4 id="titulo-fotos-ia" className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setAberto((v) => !v)}
            aria-expanded={mostrar}
            aria-controls="fotos-ia-conteudo"
            className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left font-display text-xl font-semibold tracking-[-0.01em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            <span>
              Crie fotos novas suas com IA
              {situacao && <span className="ml-2 align-middle font-sans text-sm font-medium text-pauta-escura">{situacao}</span>}
            </span>
            <span aria-hidden="true" className={`shrink-0 font-sans text-xl font-normal text-tinta-3 transition-transform ${mostrar ? "rotate-45" : ""}`}>
              +
            </span>
          </button>
        </h4>
        {exemplo && <span className="rounded-full bg-tinta px-2.5 py-0.5 text-[11px] font-semibold text-papel">Dados de exemplo</span>}
      </div>
      <div id="fotos-ia-conteudo" hidden={!mostrar}>
      <p className="mt-1 max-w-xl text-sm leading-relaxed text-tinta-2">
        A partir das fotos em que você aparece, a IA cria outras: novos ângulos, expressões, roupas e lugares. As capas variam sem você precisar fazer um ensaio.
      </p>

      {fase === "carregando" && <div className="mt-5 h-40 animate-pulse rounded-3xl bg-white/70" aria-hidden />}
      {fase === "erro" && (
        <div className="mt-5 rounded-3xl bg-white px-5 py-4">
          <p role="alert" className="text-tinta-2">
            {erro}
          </p>
          <button type="button" onClick={() => void carregar()} className={`mt-2 ${ACAO}`}>
            Tentar de novo
          </button>
        </div>
      )}
      {fase === "pronta" && estado && !estado.consentimento.dado && <Consentimento referencias={estado.referencias} onAutorizado={(e) => setEstado(e)} estado={estado} />}
      {fase === "pronta" && estado && estado.consentimento.dado && <Criar estado={estado} onEstado={setEstado} onRecarregar={() => void carregar()} onAprovada={onAprovada} />}
      </div>
    </section>
  );
}

/** O texto de consentimento: claro, curto, com o que fazemos, o que nunca fazemos e como desligar. */
function Consentimento({ estado, referencias, onAutorizado }: { estado: EstadoRosto; referencias: number; onAutorizado: (e: EstadoRosto) => void }) {
  const [aceito, setAceito] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  async function autorizar() {
    setEnviando(true);
    setErro("");
    try {
      const consentimento = await clienteRosto().consentir();
      onAutorizado({ ...estado, consentimento });
    } catch (e) {
      setErro(mensagemDoRosto(e));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="mt-5 rounded-3xl bg-white p-5 sm:p-6">
      <h5 className="text-base font-semibold text-tinta">Antes de começar, o combinado</h5>
      <div className="mt-3 grid gap-5 sm:grid-cols-2">
        <div>
          <p className="text-sm font-semibold text-tinta">O que a gente faz</p>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-tinta-2">
            <li>Usa só as fotos que você marcou como Sou eu.</li>
            <li>Cria fotos suas em lugares neutros: escritório, estúdio, rua, café, fundo liso.</li>
            <li>Marca toda foto criada com o selo Criada com IA. Ela só entra num post depois que você aprovar.</li>
            <li>Nos posts de bastidor e de resultado, a sua foto real continua na frente.</li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-tinta">O que a gente nunca faz</p>
          <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-tinta-2">
            <li>Criar o rosto de outra pessoa: equipe, cliente ou qualquer pessoa real.</li>
            <li>Inventar fatos: palco, evento, cliente na cena, logo de outra marca, antes e depois.</li>
            <li>Usar suas fotos para qualquer outra coisa além dos seus posts.</li>
          </ul>
        </div>
      </div>
      <p className="mt-4 rounded-2xl bg-papel px-4 py-3 text-sm leading-relaxed text-tinta-2">
        Você pode desligar quando quiser. Ao desligar, paramos de usar suas fotos como referência e apagamos as criadas que você ainda não aprovou. As criadas que você já aprovou deixam de entrar nos posts: ficam guardadas, e você pode apagá-las quando quiser. Se quiser, marque a publicação como feita com IA no Instagram.
      </p>
      {referencias === 0 && (
        <p className="mt-3 text-sm text-pauta-escura">Para criar, marque ao menos uma foto sua como Sou eu na grade acima. Fotos com mais de uma pessoa não servem de referência.</p>
      )}
      <label className="mt-4 flex items-start gap-3 text-sm leading-relaxed text-tinta">
        <input type="checkbox" checked={aceito} onChange={(e) => setAceito(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#ff4a1c]" />
        <span>Entendi e autorizo a vozel.ai a criar fotos novas minhas com IA, a partir das fotos que marquei como Sou eu.</span>
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void autorizar()} disabled={!aceito || enviando} aria-busy={enviando} className={BOTAO}>
          {enviando ? "Guardando…" : "Autorizar e continuar"}
        </button>
        {erro && (
          <span role="alert" className="text-sm text-pauta-escura">
            {erro}
          </span>
        )}
      </div>
    </div>
  );
}

/** Com o consentimento: estilos, pedir, acompanhar, a grade das criadas e desligar. */
/** Grupos de estilo pelo tipo de post (cada estilo aparece no primeiro grupo dele). */
const GRUPOS: [UsoEstilo, string][] = [
  ["opiniao", "Para opinião"],
  ["tutorial", "Para tutorial"],
  ["capa", "Para capa"],
];

function Criar({ estado, onEstado, onRecarregar, onAprovada }: { estado: EstadoRosto; onEstado: (e: EstadoRosto) => void; onRecarregar: () => void; onAprovada?: () => void }) {
  const [escolhidos, setEscolhidos] = useState<string[]>([]);
  const [pedindo, setPedindo] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [desligando, setDesligando] = useState<"nao" | "confirmar" | "indo">("nao");
  const { limites } = estado;
  const restam = Math.max(0, limites.por_mes - limites.usados_mes);
  const semReferencia = estado.referencias === 0;
  const criando = estado.geradas.filter((g) => g.estado === "gerando").length;
  // Rodada 11: créditos do piloto, por foto. Sem saldo para o pedido, o botão de criar vira o aviso com o contato.
  const custo = useCustoDaAcao("foto_founder_ia");
  const quantas = Math.max(1, escolhidos.length);
  const totalCreditos = custo ? custo.creditos * quantas : 0;
  const semSaldo = !!custo && custo.saldo < totalCreditos;
  // Rodada 18 (decisão do Bruno, 07/10): a trava dos estilos sérios e de perfil virou aviso. Todos os estilos aparecem, e
  // quem escolhe um que pede foto séria ou de perfil que ainda não há lê o aviso de idade (texto pronto do servidor, igual
  // para estilos que pedem o mesmo: aparece uma vez). `estilos_liberados` já não esconde nada.
  const avisosDosEscolhidos = [...new Set(escolhidos.flatMap((id) => estado.avisos_de_estilo?.[id] ?? []))];

  function alternar(id: string) {
    setEscolhidos((l) => (l.includes(id) ? l.filter((x) => x !== id) : l.length >= MAX_ESTILOS_POR_PEDIDO ? l : [...l, id]));
  }

  async function pedir() {
    setPedindo(true);
    setAviso(null);
    try {
      const novas = await clienteRosto().gerar({ estilos: escolhidos });
      onEstado({ ...estado, geradas: [...novas, ...estado.geradas], limites: { ...limites, usados_mes: limites.usados_mes + novas.length } });
      setEscolhidos([]);
      setAviso({ tipo: "ok", texto: novas.length === 1 ? "Pedimos 1 foto. Leva de 30 segundos a 2 minutos." : `Pedimos ${novas.length} fotos. Levam de 30 segundos a 2 minutos.` });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDoRosto(e) });
    } finally {
      setPedindo(false);
    }
  }

  async function desligar() {
    setDesligando("indo");
    try {
      const r = await clienteRosto().revogar();
      setAviso({ tipo: "ok", texto: r.apagadas ? `Desligado. Paramos de usar suas fotos como referência e apagamos ${r.apagadas === 1 ? "1 foto não aprovada" : `${r.apagadas} fotos não aprovadas`}.` : "Desligado. Paramos de usar suas fotos como referência." });
      onRecarregar();
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDoRosto(e) });
    } finally {
      setDesligando("nao");
    }
  }

  const trocar = (g: Gerada) => onEstado({ ...estado, geradas: estado.geradas.map((x) => (x.id === g.id ? g : x)) });
  const pendentes = estado.geradas.filter((g) => g.estado === "pendente");
  const resto = estado.geradas.filter((g) => g.estado !== "pendente");
  const tirar = (id: string) => onEstado({ ...estado, geradas: estado.geradas.filter((x) => x.id !== id) });

  return (
    <div className="mt-5 space-y-5">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-2">
        <span>
          Autorizado{estado.consentimento.em ? ` em ${quando(estado.consentimento.em)}` : ""}. Usando {estado.referencias === 1 ? "1 foto sua" : `${estado.referencias} fotos suas`} como referência.
        </span>
        {desligando === "nao" && (
          <button type="button" onClick={() => setDesligando("confirmar")} className={ACAO}>
            Desligar
          </button>
        )}
      </p>
      {desligando !== "nao" && (
        <div role="group" aria-label="Confirmar desligar" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-pauta/5 px-4 py-3">
          <span className="text-sm text-tinta-2">Desligar? Paramos de usar suas fotos como referência e apagamos as criadas que você não aprovou. As aprovadas deixam de entrar nos posts, mas ficam guardadas.</span>
          <button
            type="button"
            onClick={() => void desligar()}
            disabled={desligando === "indo"}
            className="tocavel inline-flex h-11 items-center rounded-full bg-pauta-escura px-4 text-sm font-semibold text-white hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            {desligando === "indo" ? "Desligando…" : "Sim, desligar"}
          </button>
          <button type="button" onClick={() => setDesligando("nao")} className={ACAO}>
            Cancelar
          </button>
        </div>
      )}

      {estado.preparo === "preparando" && (
        <p role="status" className="flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm text-tinta-2">
          <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
          Preparando suas fotos de referência. É só desta vez.
        </p>
      )}

      <div className="rounded-3xl bg-white p-5">
        <p className="text-sm font-semibold text-tinta">Escolha de 1 a {MAX_ESTILOS_POR_PEDIDO} estilos, pensando no post</p>
        <div className="mt-3 space-y-3" role="group" aria-label="Estilos">
          {GRUPOS.filter(([uso]) => ESTILOS_ROSTO.some((e) => e.bomPara[0] === uso)).map(([uso, titulo]) => (
            <div key={uso}>
              <p className="text-xs font-medium text-tinta-3">{titulo}</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {ESTILOS_ROSTO.filter((e) => e.bomPara[0] === uso).map((e) => (
                  <Chip key={e.id} ativo={escolhidos.includes(e.id)} onClick={() => alternar(e.id)} titulo={e.descricao} disabled={!escolhidos.includes(e.id) && escolhidos.length >= MAX_ESTILOS_POR_PEDIDO}>
                    {e.nome}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
        {/* O aviso de idade do(s) estilo(s) escolhido(s): a região fica sempre montada para o leitor de tela anunciar quando muda. */}
        <div aria-live="polite">
          {avisosDosEscolhidos.map((a) => (
            <p key={a} className="mt-3 rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm leading-relaxed text-tinta-2">
              {a}
            </p>
          ))}
        </div>
        {estado.falta_para_liberar && <p className="mt-3 text-sm text-tinta-2">{estado.falta_para_liberar}</p>}
        {escolhidos.length > 0 && <p className="mt-3 text-xs text-tinta-3">{escolhidos.map((id) => estiloPorId(id)?.descricao).join(" ")}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {semSaldo ? (
            <AvisoSemCreditos className="w-full" />
          ) : (
            <button type="button" onClick={() => void pedir()} disabled={!escolhidos.length || pedindo || semReferencia || escolhidos.length > restam} aria-busy={pedindo} className={BOTAO}>
              {pedindo ? "Pedindo…" : escolhidos.length > 1 ? `Criar ${escolhidos.length} fotos` : "Criar foto"}
            </button>
          )}
          <span className="text-xs text-tinta-3">
            Neste mês: {limites.usados_mes} de {limites.por_mes}
          </span>
        </div>
        {custo && !semSaldo && escolhidos.length > 0 && (
          <p className="mt-2 text-xs text-tinta-3">
            {escolhidos.length > 1 ? `As ${escolhidos.length} fotos usam ${totalCreditos} créditos.` : `A foto ${textoDoCusto(totalCreditos)}.`}
          </p>
        )}
        {semReferencia && <p className="mt-3 text-sm text-pauta-escura">Marque ao menos uma foto sua como Sou eu na grade acima para servir de referência.</p>}
        {aviso && (
          <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
            {aviso.texto}
          </p>
        )}
      </div>

      {pendentes.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-tinta">Para aprovar</p>
          <p className="mt-0.5 text-sm text-tinta-2">Compare com a sua foto. Só as que você aprovar entram nos posts.</p>
          <ul className="mt-3 space-y-3" aria-label="Para aprovar">
            {pendentes.map((g) => (
              <Comparar key={g.id} g={g} onTrocar={trocar} onAprovada={onAprovada} />
            ))}
          </ul>
        </div>
      )}

      {resto.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-tinta">
            Criadas com IA
            {criando > 0 && <span className="ml-2 font-normal text-tinta-3">{criando === 1 ? "1 sendo criada" : `${criando} sendo criadas`}</span>}
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3" aria-label="Fotos criadas com IA">
            {resto.map((g) => (
              <CartaoGerada key={g.id} g={g} onTirar={tirar} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Aprovar ou descartar uma criada pendente, com o estado de ocupado e o erro. */
function useDecisao(g: Gerada, onTrocar: (g: Gerada) => void, onAprovada?: () => void) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  async function decidir(d: "aprovada" | "recusada") {
    setOcupado(true);
    setErro("");
    try {
      onTrocar(await clienteRosto().decidir(g.id, d));
      if (d === "aprovada") onAprovada?.();
    } catch (e) {
      setErro(mensagemDoRosto(e));
    } finally {
      setOcupado(false);
    }
  }
  return { ocupado, erro, decidir };
}

/** A criada ao lado da foto original, com Aprovar e Descartar: decidir com um toque, vendo se parece com você. */
function Comparar({ g, onTrocar, onAprovada }: { g: Gerada; onTrocar: (g: Gerada) => void; onAprovada?: () => void }) {
  const { ocupado, erro, decidir } = useDecisao(g, onTrocar, onAprovada);
  const estilo = estiloPorId(g.estilo)?.nome ?? "Foto criada";
  const idAviso = useId();
  return (
    <li className="max-w-xl rounded-3xl bg-white p-3 sm:p-4" aria-busy={ocupado}>
      <div className={`grid gap-2 sm:gap-3 ${g.referencia_url ? "grid-cols-2" : "max-w-[50%] grid-cols-1"}`}>
        {g.referencia_url && (
          <figure>
            <div className="aspect-[4/5] overflow-hidden rounded-2xl bg-papel">
              <img src={g.referencia_url} alt="Sua foto original" loading="lazy" className="h-full w-full object-cover" />
            </div>
            <figcaption className="mt-1.5 text-xs text-tinta-3">Sua foto</figcaption>
          </figure>
        )}
        <figure>
          <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-papel">
            <img src={g.url} alt={`Foto criada com IA: ${estilo}`} loading="lazy" className="h-full w-full object-cover" />
            <span className="absolute left-1.5 top-1.5 rounded-full bg-tinta/85 px-2 py-0.5 text-[11px] font-semibold text-papel">Criada com IA</span>
          </div>
          <figcaption className="mt-1.5 text-xs text-tinta-3">{estilo}</figcaption>
        </figure>
      </div>
      {/* R18: o aviso de idade (quando o estilo pedia foto séria ou de perfil que ainda não há) vem antes dos botões e os descreve. */}
      {g.aviso && (
        <p id={idAviso} className="mt-3 rounded-2xl border border-pauta/40 bg-pauta/5 px-3 py-2 text-xs leading-relaxed text-tinta-2">
          {g.aviso}
        </p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void decidir("aprovada")}
          disabled={ocupado}
          aria-describedby={g.aviso ? idAviso : undefined}
          className="h-11 rounded-full bg-tinta text-sm font-semibold text-papel hover:bg-tinta-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Aprovar
        </button>
        <button
          type="button"
          onClick={() => void decidir("recusada")}
          disabled={ocupado}
          className="h-11 rounded-full border border-tinta/15 bg-white text-sm font-semibold text-tinta hover:border-tinta/40 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          Descartar
        </button>
      </div>
      {erro && (
        <p role="alert" className="mt-2 text-xs text-pauta-escura">
          {erro}
        </p>
      )}
    </li>
  );
}

function CartaoGerada({ g, onTirar }: { g: Gerada; onTirar: (id: string) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const estilo = estiloPorId(g.estilo)?.nome ?? "Foto criada";

  async function rodar(f: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await f();
    } catch (e) {
      setErro(mensagemDoRosto(e));
    } finally {
      setOcupado(false);
    }
  }
  const apagar = () =>
    rodar(async () => {
      await clienteRosto().apagar(g.id);
      onTirar(g.id);
    });

  return (
    <li className={`flex flex-col ${g.estado === "recusada" ? "opacity-60" : ""}`} aria-busy={ocupado}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl bg-white">
        {g.estado === "gerando" ? (
          <div role="status" className="flex h-full w-full flex-col items-center justify-center gap-2 bg-white text-center">
            <span aria-hidden="true" className="h-2.5 w-2.5 animate-pisca rounded-full bg-pauta" />
            <span className="px-3 text-xs font-semibold text-tinta-2">Criando {estilo.toLowerCase()}…</span>
          </div>
        ) : g.estado === "erro" ? (
          <div className="flex h-full w-full items-center justify-center bg-white px-3 text-center text-xs text-pauta-escura">{g.erro_texto ?? textoDoErroDaFoto(g.erro) ?? "Não deu para criar esta foto."}</div>
        ) : (
          <img src={g.url} alt={`Foto criada com IA: ${estilo}`} loading="lazy" className="h-full w-full object-cover" />
        )}
        {/* Os selos numa fileira que quebra linha: no cartão estreito, um não cobre o outro. */}
        {g.estado !== "gerando" && g.estado !== "erro" && (
          <span className="absolute inset-x-1.5 top-1.5 flex flex-wrap gap-1">
            <span className="rounded-full bg-tinta/85 px-2 py-0.5 text-[11px] font-semibold text-papel">Criada com IA</span>
            {g.estado === "aprovada" && <span className="rounded-full bg-aprovado px-2 py-0.5 text-[11px] font-semibold text-white">Aprovada</span>}
          </span>
        )}
      </div>
      <p className="mt-1.5 text-xs text-tinta-3">{estilo}</p>
      {(g.estado === "aprovada" || g.estado === "recusada" || g.estado === "erro") && (
        <button type="button" onClick={() => void apagar()} disabled={ocupado} className={`${ACAO} self-start`}>
          {ocupado ? "Apagando…" : "Apagar"}
        </button>
      )}
      {erro && (
        <p role="alert" className="mt-1 text-xs text-pauta-escura">
          {erro}
        </p>
      )}
    </li>
  );
}
