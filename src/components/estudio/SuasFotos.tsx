"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ErroConta } from "@/lib/client/conta";
import { modoExemploRosto } from "@/lib/client/rosto";
import { esquecerCacheDoRosto } from "@/lib/client/rosto-no-cartao";
import type { PedidoKit } from "@/lib/motor/contrato";
import { FotosComIA } from "./FotosComIA";
import { ANCORA_ENVIO_FOTOS, ANCORA_PERGUNTA_FOTO, assinarPedidoKit, lerPedidoKit, limparPedidoKit, resumoDoKit } from "./kit";
import { atualizarPedidoRosto, usePedidoRosto } from "./pedidoRosto";
import { pedidoDeFotosVariadas, useAlimentarPedidoVariedade } from "./pedidoVariedade";
import {
  apagarMidia,
  descreverMidia,
  enviarFotos,
  importarFotos,
  lerMidia,
  liberarMarca,
  listarMidias,
  marcarMidia,
  mensagemDasMidias,
  responderSouEu,
  resumoDoEnvio,
  rotuloMarcacao,
  selosDaMidia,
  usarMesmoAssim,
  type Marcacao,
  type Midia,
} from "@/lib/client/midias";

/** Enquanto alguma foto está sendo analisada, confere de novo a cada tanto. */
const INTERVALO_ANALISE_MS = 2500;
/**
 * Depois de marcar "sou eu" ou "é da equipe", o servidor reanalisa as outras fotos com essa de referência: a lista
 * é consultada de novo por este tempo, para as outras mudarem na tela sem recarregar.
 */
const REANALISE_MS = 45_000;
const INTERVALO_REANALISE_MS = 3000;
const MARCACOES: Marcacao[] = ["founder", "equipe", "nao_usar"];

const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const ACAO = "inline-flex min-h-11 items-center text-[0.8125rem] text-tinta-3 " + LINK;

/**
 * "Suas fotos" na aba Sobre você: enviar várias de uma vez, ver o que a IA viu em cada uma (em linguagem simples),
 * marcar "sou eu", "é da equipe" ou "não usar", e apagar. As fotos boas entram nas capas dos próximos posts.
 * Se o servidor ainda não tem a biblioteca de mídias, a seção não aparece.
 */
/** Evento de "levar até o item" (o "Veio de" do cartão), com a âncora no `detail`. */
export const EVENTO_IR_PARA = "vozel:ir-para";

/** Quantas fotos a grade mostra antes do "Ver todas": duas linhas no celular, uma no computador. */
const FOTOS_VISIVEIS = 4;

export function SuasFotos({
  origem,
  pedidos = [],
}: {
  origem?: { site?: string; instagram?: string };
  /** Rodada 10: o que o motor pediu nesta pauta (pedido_kit dos posts), para o aviso "Esta semana ajuda". */
  pedidos?: PedidoKit[];
} = {}) {
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro" | "fora">("carregando");
  // Rodada 10: o pedido do post que trouxe o founder até aqui ("Mandar fotos" no cartão), mostrado junto do envio.
  const pedidoAtivo = useSyncExternalStore(assinarPedidoKit, lerPedidoKit, () => null);
  // Fotos por IA: o que falta para liberar os estilos sérios e de perfil (some quando liberar).
  const pedidoRosto = usePedidoRosto();
  const semana = resumoDoKit(pedidos);
  // A grade mostra as primeiras; o resto fica atrás de "Ver todas" (a aba já é longa no celular).
  const [todasAsFotos, setTodasAsFotos] = useState(false);
  // Rodada 8.1: as fotos do site ou do Instagram que não combinam com o negócio ficam no fim, numa seção recolhida.
  const [foraAberta, setForaAberta] = useState(false);
  // "Veio de: foto sua" no cartão leva até a foto: se ela está atrás do "Ver todas", abre a grade inteira.
  useEffect(() => {
    const ir = (e: Event) => {
      const ancora = (e as CustomEvent<string>).detail;
      if (typeof ancora === "string" && ancora.startsWith("midia-")) {
        setTodasAsFotos(true);
        setForaAberta(true);
      }
    };
    window.addEventListener(EVENTO_IR_PARA, ir);
    return () => window.removeEventListener(EVENTO_IR_PARA, ir);
  }, []);
  const [erro, setErro] = useState("");
  const [midias, setMidias] = useState<Midia[]>([]);
  // R18: o pedido de uma foto séria e uma de perfil, quando as fotos "Sou eu" só têm um tipo (o topo da entrevista lê o mesmo).
  useAlimentarPedidoVariedade(midias);
  const pedidoVariedade = pedidoDeFotosVariadas(midias);
  // R17: "É você?" nas fotos do Instagram que parecem ser do founder: uma por vez.
  const [respondendo, setRespondendo] = useState(false);
  const [erroPergunta, setErroPergunta] = useState("");
  const [enviando, setEnviando] = useState<{ feitas: number; total: number } | null>(null);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const vivo = useRef(true);

  const carregar = useCallback(
    () =>
      listarMidias({ limite: 100 }).then(
        (m) => {
          if (!vivo.current) return;
          setMidias(m);
          setFase("pronta");
        },
        (e: unknown) => {
          if (!vivo.current) return;
          if (e instanceof ErroConta && e.status === 404) setFase("fora");
          else {
            setErro(mensagemDasMidias(e));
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

  // Fotos em análise: acompanha cada uma até sair de "pendente". `volta` reagenda a próxima consulta mesmo quando
  // nada mudou (a lista de pendentes igual não dispararia o efeito de novo).
  const pendentes = midias.filter((m) => m.status === "pendente").map((m) => m.id).join(",");
  const [volta, setVolta] = useState(0);
  useEffect(() => {
    if (!pendentes) return;
    const t = setTimeout(() => {
      void Promise.all(pendentes.split(",").map((id) => lerMidia(id).catch(() => null))).then((novas) => {
        if (!vivo.current) return;
        setMidias((l) => l.map((m) => novas.find((n) => n?.id === m.id) ?? m));
        setVolta((v) => v + 1);
      });
    }, INTERVALO_ANALISE_MS);
    return () => clearTimeout(t);
  }, [pendentes, volta]);

  const [importando, setImportando] = useState(false);
  const podeImportar = !!(origem?.site || origem?.instagram);

  async function importar() {
    if (!origem || importando) return;
    setImportando(true);
    setAviso(null);
    try {
      const r = await importarFotos(origem);
      setMidias((l) => [...r.midias.filter((m) => !l.some((x) => x.id === m.id)), ...l]);
      const resumo = resumoDoEnvio(r, "trazidas");
      setAviso({ tipo: resumo.tipo, texto: resumo.texto });
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDasMidias(e) });
    } finally {
      setImportando(false);
    }
  }

  async function enviar(arquivos: File[]) {
    if (!arquivos.length || enviando) return;
    setAviso(null);
    setEnviando({ feitas: 0, total: arquivos.length });
    try {
      const r = await enviarFotos(arquivos, (feitas, total) => setEnviando({ feitas, total }));
      setMidias((l) => [...r.midias.filter((m) => !l.some((x) => x.id === m.id)), ...l]);
      const resumo = resumoDoEnvio(r);
      setAviso({ tipo: resumo.tipo, texto: resumo.texto });
      // Fotos novas chegaram: o pedido do post foi atendido, e o das fotos por IA pode ter sido.
      if (r.midias.length) {
        limparPedidoKit();
        void atualizarPedidoRosto();
      }
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDasMidias(e) });
    } finally {
      setEnviando(null);
      if (campo.current) campo.current.value = "";
    }
  }

  // Reanálise em andamento: até quando consultar a lista de novo.
  const [reanaliseAte, setReanaliseAte] = useState(0);
  const [voltaLista, setVoltaLista] = useState(0);
  useEffect(() => {
    if (!reanaliseAte) return;
    const t = setTimeout(() => {
      if (Date.now() > reanaliseAte) {
        setReanaliseAte(0);
        return;
      }
      void listarMidias({ limite: 100 }).then(
        (lista) => {
          if (!vivo.current) return;
          setMidias((atuais) => atuais.map((m) => lista.find((n) => n.id === m.id) ?? m));
          setVoltaLista((v) => v + 1);
        },
        () => vivo.current && setVoltaLista((v) => v + 1),
      );
    }, INTERVALO_REANALISE_MS);
    return () => clearTimeout(t);
  }, [reanaliseAte, voltaLista]);

  // Foto aberta nos detalhes (ao tocar na miniatura).
  const [aberta, setAberta] = useState<string | null>(null);
  const detalhe = midias.find((m) => m.id === aberta) ?? null;

  // Sem a biblioteca no servidor, a seção some (o exemplo das fotos com IA ainda aparece, para ver a tela).
  if (fase === "fora") return modoExemploRosto() ? <FotosComIA /> : null;
  const trocar = (m: Midia) => {
    setMidias((l) => l.map((x) => (x.id === m.id ? m : x)));
    // Marcar "Sou eu" pode liberar os estilos sérios e de perfil das fotos por IA.
    void atualizarPedidoRosto();
    if (m.marcacao === "founder" || m.marcacao === "equipe") setReanaliseAte(Date.now() + REANALISE_MS);
  };
  const tirar = (id: string) => setMidias((l) => l.filter((x) => x.id !== id));
  const perguntas = midias.filter((m) => m.pergunta_founder);
  const daVez = perguntas[0] ?? null;
  async function responder(souEu: boolean) {
    if (!daVez || respondendo) return;
    setRespondendo(true);
    setErroPergunta("");
    try {
      trocar(await responderSouEu(daVez.id, souEu));
      // O aviso do lote lê a biblioteca (e guarda por um tempo): a próxima leitura tem de ser nova.
      esquecerCacheDoRosto();
    } catch (e) {
      // 409: ela já foi respondida em outro lugar; a lista é lida de novo e a pergunta some.
      if (e instanceof ErroConta && e.status === 409) {
        setErroPergunta("Essa pergunta já foi respondida em outro lugar.");
        esquecerCacheDoRosto();
        void carregar();
      } else setErroPergunta(mensagemDasMidias(e));
    } finally {
      setRespondendo(false);
    }
  }
  const principais = midias.filter((m) => !m.fora_do_negocio);
  const foraDoNegocio = midias.filter((m) => m.fora_do_negocio);

  return (
    <section aria-labelledby="titulo-fotos" className="mt-14">
      <h3 id="titulo-fotos" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
        Suas fotos
      </h3>
      <p className="mt-1.5 max-w-xl text-sm text-tinta-3">
        Fotos suas, da equipe e do dia a dia. A IA olha cada uma e usa as boas nas capas. Quando nenhuma serve, a capa sai ilustrada, sem rosto de pessoa real.
      </p>

      {semana && (
        <div className="mt-4 max-w-xl rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-sm leading-relaxed text-tinta-2">
          <p className="font-semibold text-tinta">{semana.titulo}</p>
          <ul className="mt-1 space-y-0.5">
            {semana.linhas.map((l, k) => {
              // O pedido do post que trouxe o founder até aqui fica marcado na lista, sem repetir embaixo.
              const veioDaqui = pedidoAtivo?.texto === pedidos[k]?.texto;
              return (
                <li key={l} className={veioDaqui ? "flex items-center gap-2 font-semibold text-tinta" : undefined}>
                  {veioDaqui && <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-pauta" />}
                  {l}
                </li>
              );
            })}
          </ul>
          {pedidos.some((p) => p.numero) && <p className="mt-1 text-tinta-3">O número você pode contar na entrevista da semana, aqui em Sobre você.</p>}
        </div>
      )}

      {/* Pedido que já está no aviso da semana (ou é o resumo dela) não se repete aqui. */}
      {pedidoAtivo && pedidoAtivo.texto !== semana?.titulo && pedidoAtivo.texto !== pedidoVariedade?.texto && !pedidos.some((p) => p.texto === pedidoAtivo.texto) && (
        <p role="status" className="mt-4 max-w-xl rounded-2xl border border-pauta/40 bg-pauta/5 px-4 py-3 text-sm leading-relaxed text-tinta-2">
          {pedidoAtivo.texto}
        </p>
      )}

      {pedidoRosto && (
        <div className="mt-4 flex max-w-xl flex-col items-start gap-3 rounded-2xl border border-tinta/10 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-sm leading-relaxed text-tinta-2 sm:flex-1">
            <span className="font-medium text-tinta">{pedidoRosto.texto}</span> Depois de enviar, marque como Sou eu.
          </p>
          <button
            type="button"
            onClick={() => campo.current?.click()}
            disabled={!!enviando}
            className="tocavel inline-flex h-11 shrink-0 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Mandar fotos
          </button>
        </div>
      )}

      {/* R18: o pedido de fotos variadas. Com o aceite das fotos por IA o pedido acima já diz o mesmo: não repete. */}
      {pedidoVariedade && !pedidoRosto && (
        <div className="mt-4 flex max-w-xl flex-col items-start gap-3 rounded-2xl border border-tinta/10 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-sm leading-relaxed text-tinta-2">
            <span className="font-medium text-tinta">{pedidoVariedade.texto}</span> Depois de enviar, marque como Sou eu.
          </p>
          <button
            type="button"
            onClick={() => campo.current?.click()}
            disabled={!!enviando}
            className="tocavel inline-flex h-11 shrink-0 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Mandar fotos
          </button>
        </div>
      )}

      {fase === "pronta" && daVez && (
        <div id={ANCORA_PERGUNTA_FOTO} role="group" aria-label="Confirmar foto do Instagram" aria-busy={respondendo} className="mt-4 max-w-xl rounded-2xl border border-pauta/40 bg-white p-4">
          <div className="flex gap-4">
            <img src={daVez.url} alt="Foto do seu Instagram" className="h-32 w-24 shrink-0 rounded-xl bg-papel-2 object-cover" />
            <div className="min-w-0">
              <p className="text-base font-semibold leading-snug text-tinta">Esta foto do seu Instagram parece ser você. É você?</p>
              {perguntas.length > 1 && (
                <p className="mt-0.5 text-xs text-tinta-3">
                  Foto 1 de {perguntas.length}
                </p>
              )}
              <p className="mt-1.5 text-sm leading-snug text-tinta-2">Só as fotos que você confirmar entram nos posts. As outras nunca são usadas como rosto.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void responder(true)}
                  disabled={respondendo}
                  className="tocavel inline-flex min-h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Sim, sou eu
                </button>
                <button
                  type="button"
                  onClick={() => void responder(false)}
                  disabled={respondendo}
                  className="tocavel inline-flex min-h-11 items-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta hover:border-tinta disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Não sou eu
                </button>
              </div>
            </div>
          </div>
          {erroPergunta && (
            <p role="alert" className="mt-3 text-sm text-pauta-escura">
              {erroPergunta}
            </p>
          )}
        </div>
      )}

      <label
        id={ANCORA_ENVIO_FOTOS}
        // Espaço interno em estilo inline: o título nunca encosta na borda tracejada.
        style={{ padding: "28px 24px" }}
        className={`mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pauta ${enviando ? "border-pauta/40 bg-pauta/5" : "border-tinta/20 bg-white hover:border-tinta/40"}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void enviar([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name)));
        }}
      >
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-tinta-2">
          <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-3" />
        </svg>
        <span className="font-semibold text-tinta">{enviando ? `Enviando ${enviando.feitas} de ${enviando.total}…` : "Enviar fotos"}</span>
        <span className="text-sm text-tinta-3">Escolha várias de uma vez ou arraste para cá. JPEG, PNG, WebP ou HEIC, até 15 MB cada.</span>
        <input ref={campo} type="file" accept="image/*,.heic,.heif" multiple className="sr-only" disabled={!!enviando} onChange={(e) => void enviar([...(e.target.files ?? [])])} />
      </label>
      {podeImportar && (
        <button
          type="button"
          onClick={() => void importar()}
          disabled={importando || !!enviando}
          aria-busy={importando}
          className="mt-3 inline-flex min-h-11 items-center rounded-full border border-tinta/15 bg-white px-4 text-sm font-semibold text-tinta hover:border-tinta/40 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          {importando ? "Buscando fotos…" : origem?.site && origem?.instagram ? "Trazer fotos do site e do Instagram" : origem?.site ? "Trazer fotos do site" : "Trazer fotos do Instagram"}
        </button>
      )}
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}

      {fase === "carregando" && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((k) => (
            <div key={k} className="aspect-[4/5] animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      )}
      {fase === "erro" && (
        <div className="mt-5 rounded-3xl border border-pauta/30 bg-pauta/5 px-5 py-4">
          <p role="alert" className="text-tinta-2">
            {erro}
          </p>
          <button type="button" onClick={() => void carregar()} className={`mt-2 ${ACAO}`}>
            Tentar de novo
          </button>
        </div>
      )}
      {fase === "pronta" && principais.length === 0 && (
        <p className="mt-5 text-sm text-tinta-2">
          {foraDoNegocio.length ? "Ainda não há foto que combine com o seu negócio." : "Nenhuma foto ainda."} Mande três ou quatro suas, do trabalho e do dia a dia: já dá para as capas usarem.
        </p>
      )}
      {fase === "pronta" && principais.length > 0 && (
        <>
          <ul className="mt-5 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3" aria-label="Fotos guardadas">
            {(todasAsFotos ? principais : principais.slice(0, FOTOS_VISIVEIS)).map((m) => (
              <Miniatura key={m.id} m={m} onAbrir={() => setAberta(m.id)} />
            ))}
          </ul>
          {principais.length > FOTOS_VISIVEIS && (
            <button type="button" onClick={() => setTodasAsFotos((v) => !v)} aria-expanded={todasAsFotos} className={`mt-2 ${ACAO} font-semibold`}>
              {todasAsFotos ? "Mostrar menos" : `Ver todas as ${principais.length} fotos`}
            </button>
          )}
        </>
      )}
      {fase === "pronta" && foraDoNegocio.length > 0 && (
        <details
          open={foraAberta}
          onToggle={(e) => setForaAberta((e.currentTarget as HTMLDetailsElement).open)}
          className="mt-6 rounded-2xl border border-tinta/10 bg-white/60 px-4 py-1"
        >
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
            Não combinam com o seu negócio ({foraDoNegocio.length})
          </summary>
          <p className="max-w-xl text-xs leading-snug text-tinta-3">
            Vieram do site ou do Instagram e não falam do que você faz, por isso as capas não usam. Se alguma servir, abra e toque em &ldquo;Usar mesmo assim&rdquo;.
          </p>
          <ul className="mb-3 mt-3 grid grid-cols-3 gap-2 md:grid-cols-5" aria-label="Fotos que não combinam com o seu negócio">
            {foraDoNegocio.map((m) => (
              <Miniatura key={m.id} m={m} onAbrir={() => setAberta(m.id)} />
            ))}
          </ul>
        </details>
      )}
      <FotosComIA onAprovada={() => void carregar()} />
      {detalhe && (
        <FotoDetalhe
          m={detalhe}
          onTrocar={trocar}
          onTirar={(id) => {
            tirar(id);
            setAberta(null);
          }}
          onFechar={() => {
            const id = aberta;
            setAberta(null);
            // O foco volta para a miniatura que abriu o detalhe.
            setTimeout(() => document.querySelector<HTMLElement>(`[data-miniatura="${CSS.escape(id ?? "")}"]`)?.focus(), 0);
          }}
        />
      )}
    </section>
  );
}

function FotoDetalhe({ m, onTrocar, onTirar, onFechar }: { m: Midia; onTrocar: (m: Midia) => void; onTirar: (id: string) => void; onFechar: () => void }) {
  const celular = useCelular();
  const painel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    painel.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [onFechar]);
  const [ocupado, setOcupado] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState("");
  const d = descreverMidia(m);

  async function rodar(f: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    try {
      await f();
    } catch (e) {
      setErro(mensagemDasMidias(e));
    } finally {
      setOcupado(false);
    }
  }

  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div aria-hidden="true" onClick={onFechar} style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(22,19,15,.45)" }} />
      <div
        ref={painel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Foto: ${d.titulo}`}
        aria-busy={ocupado}
        style={
          celular
            ? { position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 71, maxHeight: "92vh", overflowY: "auto", paddingBottom: "env(safe-area-inset-bottom)" }
            : { position: "fixed", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: 440, maxHeight: "88vh", overflowY: "auto", zIndex: 71 }
        }
        className={`flex flex-col overflow-hidden bg-white outline-none ${celular ? "rounded-t-3xl" : "rounded-3xl"}`}
      >
        <div className="relative bg-papel-2">
          <img src={m.url} alt={m.analise?.descricao ?? "Foto enviada"} className="mx-auto block max-h-[46vh] w-full object-contain" />
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar"
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 text-lg text-tinta shadow-sm focus-visible:outline-2 focus-visible:outline-pauta"
          >
            ×
          </button>
          {m.status === "pendente" && (
            <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-tinta-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 animate-pisca rounded-full bg-pauta" />
              Analisando
            </span>
          )}
          {m.usada_em > 0 && <span className="absolute right-2 top-2 rounded-full bg-aprovado px-2.5 py-1 text-[11px] font-semibold text-white">{m.usada_em === 1 ? "Em 1 post" : `Em ${m.usada_em} posts`}</span>}
        </div>
        <div className="flex flex-1 flex-col px-3.5 pb-3 pt-3">
          <p className={`text-sm leading-snug ${m.status === "analisada" ? "text-tinta" : "text-tinta-3"}`}>{d.titulo}</p>
          {d.detalhes.length > 0 && <p className="mt-1 text-xs text-tinta-3">{d.detalhes.join(" · ")}</p>}
          {d.ideia && (
            <p className="mt-2 rounded-xl bg-papel px-2.5 py-1.5 text-xs leading-snug text-tinta-2">
              <span className="font-semibold text-tinta">Ideia de post: </span>
              {d.ideia}
            </p>
          )}
          {m.analise?.marca_outra && (
            <div className="mt-2 rounded-xl border border-tinta/10 px-2.5 py-2 text-xs leading-snug text-tinta-2">
              <p>
                Aparece a marca <span className="font-semibold text-tinta">{m.analise.marca_outra}</span>.{" "}
                {m.analise.marca_liberada ? "Você liberou: a foto pode ir para a capa assim." : "Por isso ela só vai para a capa se você liberar."}
              </p>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void rodar(async () => onTrocar(await liberarMarca(m.id, !m.analise?.marca_liberada)))}
                className="mt-1 inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                {m.analise.marca_liberada ? "Não usar com essa marca" : "Usar mesmo assim"}
              </button>
            </div>
          )}
          {(m.fora_do_negocio || m.analise?.negocio_liberado) && (
            <div className="mt-2 rounded-xl border border-tinta/10 px-2.5 py-2 text-xs leading-snug text-tinta-2">
              <p>
                {m.fora_do_negocio
                  ? `Veio do ${m.origem === "instagram" ? "Instagram" : "site"} e não fala do que você faz, por isso as capas não usam.`
                  : "Você liberou: esta foto pode ir para as capas."}
              </p>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void rodar(async () => onTrocar(await usarMesmoAssim(m.id, !!m.fora_do_negocio)))}
                className="mt-1 inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                {m.fora_do_negocio ? "Usar mesmo assim" : "Voltar a evitar"}
              </button>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Quem está na foto">
            {MARCACOES.map((x) => (
              <button
                key={x}
                type="button"
                aria-pressed={m.marcacao === x}
                disabled={ocupado}
                onClick={() => void rodar(async () => onTrocar(await marcarMidia(m.id, m.marcacao === x ? null : x)))}
                className="inline-flex min-h-11 items-center rounded-full border border-tinta/15 px-3.5 text-sm font-medium text-tinta-2 transition-colors hover:border-tinta/40 aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-papel disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                {rotuloMarcacao(x)}
              </button>
            ))}
          </div>
          <div className="mt-auto pt-2">
            {!apagando ? (
              <button type="button" onClick={() => setApagando(true)} disabled={ocupado} className={ACAO}>
                Apagar
              </button>
            ) : (
              <div role="group" aria-label="Confirmar apagar" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-pauta/5 px-2.5 py-2">
                <span className="text-xs text-tinta-2">Apagar a foto? Os posts param de usar.</span>
                <button
                  type="button"
                  onClick={() =>
                    void rodar(async () => {
                      await apagarMidia(m.id);
                      onTirar(m.id);
                    })
                  }
                  className="inline-flex min-h-11 items-center rounded-full bg-pauta-escura px-4 text-sm font-semibold text-white hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
                >
                  {ocupado ? "Apagando…" : "Sim, apagar"}
                </button>
                <button type="button" onClick={() => setApagando(false)} className={ACAO}>
                  Cancelar
                </button>
              </div>
            )}
          </div>
          {erro && (
            <p role="alert" className="mt-2 text-xs text-pauta-escura">
              {erro}
            </p>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

const CELULAR = "(max-width: 767px)";
function assinarTela(avisar: () => void) {
  const m = window.matchMedia?.(CELULAR);
  m?.addEventListener?.("change", avisar);
  return () => m?.removeEventListener?.("change", avisar);
}
/** Tela de celular: os detalhes da foto abrem como folha de baixo. */
function useCelular(): boolean {
  return useSyncExternalStore(assinarTela, () => !!window.matchMedia?.(CELULAR).matches, () => false);
}

/** Miniatura da grade: a foto e poucos selos; tocar abre os detalhes e as ações. */
function Miniatura({ m, onAbrir }: { m: Midia; onAbrir: () => void }) {
  const d = descreverMidia(m);
  const selos = selosDaMidia(m).filter((x) => x.tipo !== "combina" && x.tipo !== "analisando");
  return (
    // A âncora deixa o "Veio de: foto sua" do cartão trazer até esta foto.
    <li id={`midia-${m.id}`} className={`scroll-mt-24 rounded-xl ${m.marcacao === "nao_usar" ? "opacity-60" : ""}`}>
      <button
        type="button"
        data-miniatura={m.id}
        onClick={onAbrir}
        aria-label={`Ver a foto: ${d.titulo}`}
        className="relative block aspect-square w-full overflow-hidden rounded-2xl bg-papel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
        {m.status === "pendente" && (
          <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-tinta-2">
            <span aria-hidden="true" className="h-1.5 w-1.5 animate-pisca rounded-full bg-pauta" />
            Analisando
          </span>
        )}
        {m.usada_em > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-aprovado px-2 py-0.5 text-[11px] font-semibold text-white">{m.usada_em === 1 ? "1 post" : `${m.usada_em} posts`}</span>}
        {(selos.length > 0 || m.marcacao === "nao_usar") && (
          <span className="absolute inset-x-1.5 bottom-1.5 flex flex-wrap gap-1">
            {m.marcacao === "nao_usar" && <span className="rounded-full bg-tinta/85 px-2 py-0.5 text-[11px] font-semibold text-papel">Não usar</span>}
            {selos.map((x) => (
              <span key={x.tipo} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.tipo === "marca" || x.tipo === "pergunta" ? "bg-pauta-escura text-white" : "bg-white/95 text-tinta"}`}>
                {x.texto}
              </span>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}
