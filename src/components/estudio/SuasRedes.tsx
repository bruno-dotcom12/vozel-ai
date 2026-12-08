"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { contaDeOutraMarca, desconectarRede, lerRedes, linkParaConectar, mensagemDoPublicar, nomeDaConta, papelDa, voltaDaPagina, NOME_REDE_PUBLICAR, type ContaDeRede, type EstadoRedes, type PapelDaConta, type RedePublicavel } from "@/lib/client/publicar";
import { ErroConta } from "@/lib/client/conta";
import { PublicacoesContexto } from "./publicacoes-contexto";

const BOTAO =
  "inline-flex h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Os lugares para conectar (Rodada 8): o Instagram da empresa, o Instagram pessoal do founder (conta de autoridade) e
 * o LinkedIn pessoal. Uma conta por lugar; o founder escolhe, por post, para qual delas ele vai.
 */
const LUGARES: { rede: RedePublicavel; papel: PapelDaConta; o_que: string }[] = [
  { rede: "instagram", papel: "empresa", o_que: "O perfil profissional da empresa. Precisa ser conta profissional." },
  { rede: "instagram", papel: "pessoal", o_que: "O seu perfil, como profissional ou criador de conteúdo. Para os posts em que você fala por você." },
  { rede: "linkedin", papel: "pessoal", o_que: "O seu perfil pessoal. Os posts saem com o seu nome." },
];

/** Lê e tira da URL a volta do login da rede (redes=ok|erro, rede, motivo). */
function lerVolta(): { tipo: "ok" | "erro"; texto: string } | null {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  const volta = url.searchParams.get("redes");
  if (volta !== "ok" && volta !== "erro") return null;
  const rede = url.searchParams.get("rede");
  const nome = rede === "linkedin" || rede === "instagram" ? NOME_REDE_PUBLICAR[rede] : "a rede";
  const motivo = url.searchParams.get("motivo")?.trim();
  for (const k of ["redes", "rede", "motivo"]) url.searchParams.delete(k);
  window.history.replaceState(null, "", url.href);
  return volta === "ok"
    ? { tipo: "ok", texto: `Pronto: o ${nome} está conectado. Os posts aprovados já podem sair daqui.` }
    : { tipo: "erro", texto: `Não deu para conectar o ${nome}.${motivo ? ` ${motivo}` : ""} Tente de novo.` };
}

/**
 * "Suas redes" em Sobre você: conectar o LinkedIn pessoal, o Instagram da empresa e o Instagram pessoal pelo login da própria
 * rede, para publicar e agendar os posts aprovados daqui. Guardamos só qual conta foi conectada. Sem a publicação
 * ligada no servidor, a seção explica e o resto do app segue igual (copiar a legenda e baixar a arte).
 */
export function SuasRedes() {
  const [estado, setEstado] = useState<EstadoRedes | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [indo, setIndo] = useState<string | null>(null);
  const [desligar, setDesligar] = useState<string | null>(null);
  const [desligando, setDesligando] = useState(false);
  const secao = useRef<HTMLElement>(null);
  // A marca da pauta aberta: conta do Instagram de outra marca ganha um aviso.
  const { marca } = useContext(PublicacoesContexto);
  // Voltou do login da rede: quando as redes carregarem, a página rola até aqui, com o aviso à vista.
  const rolar = useRef(false);
  useEffect(() => {
    if (!rolar.current || (!estado && !erro)) return;
    rolar.current = false;
    requestAnimationFrame(() => secao.current?.scrollIntoView?.({ block: "start" }));
  }, [estado, erro]);

  const carregar = useCallback(
    () =>
      lerRedes().then(
        (r) => {
          setEstado(r);
          setErro("");
        },
        (e: unknown) => {
          // Rota ainda não existe ou publicação desligada: explica como indisponível.
          if (e instanceof ErroConta && (e.status === 404 || e.status === 503)) setEstado({ disponivel: false, contas: [] });
          else setErro(mensagemDoPublicar(e));
        },
      ),
    [],
  );

  useEffect(() => {
    const volta = lerVolta();
    let vivo = true;
    queueMicrotask(() => vivo && volta && setAviso(volta));
    rolar.current = !!volta;
    void carregar();
    return () => {
      vivo = false;
    };
  }, [carregar]);

  async function conectar(rede: RedePublicavel, papel: PapelDaConta) {
    setIndo(`${rede}:${papel}`);
    setAviso(null);
    try {
      window.location.assign(await linkParaConectar(rede, voltaDaPagina(), papel));
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDoPublicar(e, rede) });
      setIndo(null);
    }
  }

  async function confirmarDesligar(c: ContaDeRede) {
    setDesligando(true);
    try {
      await desconectarRede(c.id);
      setEstado((s) => (s ? { ...s, contas: s.contas.filter((x) => x.id !== c.id) } : s));
      setAviso({ tipo: "ok", texto: `O ${nomeDaConta(c)} foi desconectado. O que já foi publicado continua lá.` });
      setDesligar(null);
    } catch (e) {
      setAviso({ tipo: "erro", texto: mensagemDoPublicar(e, c.rede) });
    } finally {
      setDesligando(false);
    }
  }

  return (
    <section ref={secao} aria-labelledby="titulo-redes" className="mt-14 scroll-mt-24">
      <h3 id="titulo-redes" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
        Suas redes
      </h3>
      <p className="mt-1.5 max-w-xl text-sm text-tinta-3">
        Conecte para publicar ou agendar daqui os posts que você aprovar. Só sai o que você aprovou. Nunca curtimos, comentamos, seguimos ou mandamos mensagem por você.
      </p>

      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-4 rounded-2xl px-4 py-3 text-sm ${aviso.tipo === "erro" ? "bg-pauta/10 text-pauta-escura" : "bg-aprovado/10 text-tinta"}`}>
          {aviso.texto}
        </p>
      )}

      {!estado && !erro && (
        <div role="status" aria-live="polite" className="mt-5">
          <span className="sr-only">Buscando suas redes…</span>
          <div aria-hidden className="space-y-2">
            {[0, 1].map((k) => (
              <div key={k} className="h-20 animate-pulse rounded-3xl bg-white" />
            ))}
          </div>
        </div>
      )}

      {erro && (
        <div className="mt-5 rounded-3xl border border-pauta/30 bg-pauta/5 px-5 py-4">
          <p role="alert" className="text-sm text-tinta-2">
            {erro}
          </p>
          <button type="button" onClick={() => void carregar()} className={`${BOTAO} mt-2 border border-tinta/15 bg-white text-tinta hover:border-tinta/40`}>
            Tentar de novo
          </button>
        </div>
      )}

      {estado && !estado.disponivel && (
        <div className="mt-5 rounded-3xl bg-papel-2 px-5 py-4 text-sm text-tinta-2">
          <p className="font-semibold text-tinta">Publicar pelo app ainda não está ligado aqui.</p>
          <p className="mt-1">{estado.motivo ?? "Por enquanto, aprove o post, copie a legenda e baixe a arte para publicar no app da rede."}</p>
        </div>
      )}

      {estado?.disponivel && (
        <ul className="mt-5 space-y-2" aria-label="Redes para publicar">
          {[
            ...LUGARES,
            // Conta conectada num lugar que a tela não lista (ex.: página do LinkedIn): aparece também, para poder desconectar.
            ...estado.contas
              .filter((c) => !LUGARES.some((l) => l.rede === c.rede && l.papel === papelDa(c)))
              .map((c) => ({ rede: c.rede, papel: papelDa(c), o_que: "" })),
          ].map(({ rede, papel, o_que }) => {
            const c = estado.contas.find((x) => x.rede === rede && papelDa(x) === papel) ?? null;
            const chave = `${rede}:${papel}`;
            const nome = nomeDaConta({ rede, papel });
            const reconectar = c?.situacao === "reconectar";
            return (
              <li key={chave} className={`rounded-3xl border bg-white px-4 py-3.5 sm:px-5 ${reconectar ? "border-pauta/40" : "border-tinta/10"}`}>
                <div className="flex flex-wrap items-center gap-3">
                  {c?.foto ? (
                    <img src={c.foto} alt="" className="h-11 w-11 shrink-0 rounded-full bg-papel-2 object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-papel-2 text-sm font-semibold text-tinta-2">
                      {rede === "linkedin" ? "in" : "ig"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-tinta">{nome}</p>
                    {c ? (
                      <p className="truncate text-sm text-tinta-2">
                        {c.nome}
                        {c.usuario ? ` · @${c.usuario.replace(/^@/, "")}` : ""}
                      </p>
                    ) : (
                      <p className="text-sm text-tinta-3">{o_que}</p>
                    )}
                  </div>
                  {c && !reconectar ? (
                    <button type="button" onClick={() => setDesligar(c.id)} aria-expanded={desligar === c.id} className={`${BOTAO} text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta`}>
                      Desconectar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void conectar(rede, papel)}
                      disabled={!!indo}
                      aria-busy={indo === chave}
                      aria-label={reconectar ? `Conectar de novo o ${nome}` : `Conectar o ${nome}`}
                      className={`${BOTAO} bg-tinta text-papel hover:bg-tinta-2`}
                    >
                      {indo === chave ? "Abrindo…" : reconectar ? "Conectar de novo" : "Conectar"}
                    </button>
                  )}
                </div>
                {reconectar && (
                  <p className="mt-2 text-sm font-medium text-pauta-escura">
                    {c?.situacao_motivo || "A rede desconectou esta conta."} Enquanto isso, os agendados dela não saem.
                  </p>
                )}
                {c && papel === "empresa" && contaDeOutraMarca(c, marca) && (
                  <p className="mt-2 text-sm font-medium text-pauta-escura">
                    Esta conta é {c.nome}, não {marca!.nome}. Se não for a conta da empresa, desconecte e conecte a certa antes de publicar.
                  </p>
                )}
                {c && desligar === c.id && (
                  <div role="group" aria-label={`Desconectar o ${nome}`} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-papel px-3 py-2.5">
                    <span className="text-sm text-tinta-2">Desconectar? Os agendados desta conta não saem mais; o que já foi publicado fica.</span>
                    <button
                      type="button"
                      onClick={() => void confirmarDesligar(c)}
                      disabled={desligando}
                      className={`${BOTAO} bg-pauta-escura text-white hover:bg-pauta-funda`}
                    >
                      {desligando ? "Desconectando…" : "Sim, desconectar"}
                    </button>
                    <button type="button" onClick={() => setDesligar(null)} className={`${BOTAO} text-tinta-2 hover:text-tinta`}>
                      Manter
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {estado?.disponivel && <p className="mt-3 text-xs text-tinta-3">X e Facebook: por enquanto, copie a legenda e publique no app da rede.</p>}
    </section>
  );
}
