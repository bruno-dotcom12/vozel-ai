"use client";

import { useContext, useEffect, useState } from "react";
import {
  cancelarAgendamento,
  checarPublicacao,
  contaDeOutraMarca,
  contaPadrao,
  doCampoData,
  LINK_DA_REDE,
  mensagemDoPublicar,
  nomeDaConta,
  NOME_REDE_PUBLICAR,
  paraCampoData,
  publicar,
  papelDa,
  publicavel,
  quandoCurto,
  tentarDeNovo,
  type Checagem,
  type ContaDeRede,
  type FonteSugestao,
  type Publicacao,
  type RedePublicavel,
} from "@/lib/client/publicar";
import { gravarDestino, idsDoDestino, lerDestinos } from "@/lib/client/agendar-lote";
import { ErroConta } from "@/lib/client/conta";
import type { Rede } from "@/lib/types";
import { PublicacoesContexto } from "./publicacoes-contexto";
import { NOMES_REDE } from "./rotulos";

const BOTAO =
  "inline-flex h-11 items-center justify-center rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50";
const PRIMARIO = `${BOTAO} bg-tinta text-papel hover:bg-tinta-2`;
const SECUNDARIO = `${BOTAO} border border-tinta/20 text-tinta hover:border-tinta/40 hover:bg-papel`;
const LINK =
  "inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/**
 * As publicações que valem deste post nesta rede, a mais nova de cada conta (Rodada 9: a mesma peça pode ir à conta da
 * empresa e à pessoal). Publicação sem conta (de antes da Rodada 8) vale para a rede inteira.
 */
export function publicacoesDe(lista: Publicacao[], postId: string, rede: Rede): Publicacao[] {
  const porConta = new Map<string, Publicacao>();
  for (const p of lista) if (p.post_id === postId && p.rede === rede && p.estado !== "cancelado") porConta.set(p.conta?.id ?? "", p);
  return [...porConta.values()];
}

/** "@poddclipsss" (ou o nome), para dizer em qual conta. */
const curta = (c: Pick<ContaDeRede, "nome" | "usuario">) => (c.usuario ? `@${c.usuario.replace(/^@/, "")}` : c.nome);

/** A publicação que vale deste post nesta rede (a mais nova que não foi cancelada). */
export function publicacaoDe(lista: Publicacao[], postId: string, rede: Rede): Publicacao | null {
  return lista.filter((p) => p.post_id === postId && p.rede === rede && p.estado !== "cancelado").at(-1) ?? null;
}

/** "Eu mesmo publico": copia a legenda e abre o app (ou o site) da rede. */
function EuMesmo({ rede, legenda, destaque = false }: { rede: Rede; legenda: string; destaque?: boolean }) {
  const [feito, setFeito] = useState(false);
  async function ir() {
    // A aba abre no clique: depois de um await o navegador bloquearia a janela nova.
    window.open(LINK_DA_REDE[rede], "_blank", "noopener,noreferrer");
    try {
      await navigator.clipboard.writeText(legenda);
    } catch {
      /* sem permissão de área de transferência: a legenda segue na tela */
    }
    setFeito(true);
  }
  return (
    <>
      <button type="button" onClick={() => void ir()} className={destaque ? SECUNDARIO : LINK}>
        Eu mesmo publico
      </button>
      {feito && (
        <p role="status" className="basis-full text-xs text-tinta-2">
          Legenda copiada e o {NOMES_REDE[rede]} aberto em outra aba. Baixe a arte e publique por lá.
        </p>
      )}
    </>
  );
}

/**
 * Publicar o post aprovado na rede da aba: Publicar agora (com confirmação), Agendar (com a sugestão de horário) ou
 * Eu mesmo publico. Antes, a checagem do servidor: o que bloqueia aparece com a explicação e o botão não sai.
 * Depois, o estado: agendado (cancelar), publicando, publicado (ver o post) ou não publicou (motivo e tentar de novo).
 * `chave` muda quando o texto ou a arte mudam: a checagem roda de novo. `onChecagem` passa a peça (a legenda da rede)
 * para o cartão mostrar.
 */
export function Publicar({
  postId,
  rede,
  chave,
  legenda,
  revisar = [],
  revisado: jaRevisado = false,
  onRevisado,
  onChecagem,
}: {
  postId: string;
  rede: Rede;
  chave: string;
  /** Legenda que o cartão mostra (para o Eu mesmo publico enquanto a checagem não chega). */
  legenda: string;
  /** "Precisa revisar antes de postar" do post: publicar só depois de marcar "Revisei". */
  revisar?: string[];
  /** Já marcado antes (guardado na personalização do post). */
  revisado?: boolean;
  /** Marcou ou desmarcou "Revisei": o cartão guarda na personalização. */
  onRevisado?: (v: boolean) => void;
  onChecagem?: (rede: RedePublicavel, c: Checagem | null) => void;
}) {
  const ctx = useContext(PublicacoesContexto);
  const pubs = publicacoesDe(ctx.lista, postId, rede);
  const redePub = publicavel(rede) ? rede : null;
  // A rede pode ter duas contas (empresa e pessoal). Rodada 9: a peça vai a uma ou às duas; vale a escolha deste post
  // (a mesma do calendário, se for desta rede), senão a padrão. Conta que a rede derrubou não publica.
  const daRede = redePub ? (ctx.redes?.contas ?? []).filter((c) => c.rede === redePub) : [];
  const ativas = daRede.filter((c) => c.situacao !== "reconectar");
  // As contas onde a peça ainda não saiu (publicação antiga, sem conta, ocupa a rede inteira).
  const livres = pubs.some((p) => !p.conta) ? [] : ativas.filter((c) => !pubs.some((p) => p.conta?.id === c.id));
  const [escolhidas, setEscolhidas] = useState<string[]>(() => (typeof window === "undefined" ? [] : idsDoDestino(lerDestinos(ctx.analiseId)[postId])));
  // Já saiu numa conta: "Publicar também" abre o formulário para a outra.
  const [tambem, setTambem] = useState(false);
  const marcadas = livres.filter((c) => escolhidas.includes(c.id));
  const padrao = redePub ? contaPadrao(livres, redePub) : null;
  const contasSel = marcadas.length ? marcadas : padrao ? [padrao] : [];
  const conta = contasSel[0] ?? null;
  const caiu = !conta && daRede.length > 0 && !pubs.length;
  const pode = !!redePub && !!ctx.redes?.disponivel && !!conta && (!pubs.length || tambem);

  function marcarConta(id: string, marcar: boolean) {
    const atuais = contasSel.map((c) => c.id);
    const novas = marcar ? [...new Set([...atuais, id])] : atuais.filter((x) => x !== id);
    if (!novas.length) return; // sempre fica ao menos uma
    setEscolhidas(novas);
    gravarDestino(ctx.analiseId, postId, novas.join(","));
  }

  const [checagem, setChecagem] = useState<{ chave: string; c: Checagem | null; erro: string } | null>(null);
  const [modo, setModo] = useState<"nada" | "confirmar" | "agendar">("nada");
  const [quando, setQuando] = useState("");
  // Hora de quando o formulário de agendar abriu: agendar antes disso (mais um minuto) não vale.
  const [minimo, setMinimo] = useState(0);
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const [revisei, setRevisei] = useState(jaRevisado);
  const precisaRevisar = revisar.length > 0;
  const revisado = precisaRevisar && revisei;
  const chaveChecar = `${ctx.analiseId}|${postId}|${rede}|${conta?.id ?? ""}|${chave}|${revisado ? "revisado" : ""}`;

  useEffect(() => {
    if (!pode || !redePub) return;
    let vivo = true;
    checarPublicacao(ctx.analiseId, postId, redePub, revisado, conta?.id).then(
      (c) => {
        if (!vivo) return;
        setChecagem({ chave: chaveChecar, c, erro: "" });
        onChecagem?.(redePub, c);
      },
      (e: unknown) => vivo && setChecagem({ chave: chaveChecar, c: null, erro: mensagemDoPublicar(e, redePub) }),
    );
    return () => {
      vivo = false;
    };
    // A chave resume o que muda a checagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pode, chaveChecar]);

  if (!ctx.ativo) return null;

  // Já tem publicação nesta rede: o estado de cada uma, com a conta; e, se sobra conta, "Publicar também".
  if (pubs.length && redePub && (!livres.length || !tambem || !ctx.redes?.disponivel)) {
    const dizerConta = ativas.length > 1 || pubs.length > 1;
    return (
      <div>
        {pubs.map((p) => {
          const c = ativas.find((x) => x.id === p.conta?.id) ?? daRede.find((x) => x.id === p.conta?.id);
          return <EstadoDaPublicacao key={p.id} pub={p} rede={redePub} conta={dizerConta && c ? curta(c) : undefined} />;
        })}
        {livres.length > 0 && ctx.redes?.disponivel && (
          <button type="button" onClick={() => setTambem(true)} className={`${SECUNDARIO} mt-2`}>
            Publicar também no {livres.length === 1 ? curta(livres[0]) : `outro ${NOME_REDE_PUBLICAR[redePub]}`}
          </button>
        )}
      </div>
    );
  }

  // X e Facebook: só pelo app da rede, por enquanto.
  if (!redePub)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 rounded-2xl bg-papel px-3 py-1 text-sm text-tinta-2">
        <span className="py-2">No {NOMES_REDE[rede]}, por enquanto, você publica pelo app.</span>
        <EuMesmo rede={rede} legenda={legenda} />
      </div>
    );

  const nome = NOME_REDE_PUBLICAR[redePub];
  if (!ctx.redes) return null;
  if (!ctx.redes.disponivel || !conta)
    return (
      <div className="mt-3 flex flex-wrap items-center gap-x-3 rounded-2xl bg-papel px-3 py-1 text-sm text-tinta-2">
        {ctx.redes.disponivel ? (
          <>
            <span className="py-2">{caiu ? `O ${nome} desconectou a sua conta. Conecte de novo para publicar daqui.` : `Conecte o seu ${nome} para publicar daqui.`}</span>
            {ctx.irParaRedes && (
              <button type="button" onClick={ctx.irParaRedes} className={LINK}>
                Conectar em Suas redes
              </button>
            )}
          </>
        ) : (
          <span className="py-2">Publicar pelo app ainda não está ligado.</span>
        )}
        <EuMesmo rede={rede} legenda={legenda} />
      </div>
    );

  const atual = checagem?.chave === chaveChecar ? checagem : null;
  const c = atual?.c ?? null;
  // O "Precisa revisar" aparece na caixa própria, com o "Revisei"; não repete na lista.
  const bloqueios = c?.problemas.filter((p) => p.bloqueia && !(precisaRevisar && p.codigo === "precisa_revisar")) ?? [];
  const avisos = c?.problemas.filter((p) => !p.bloqueia) ?? [];
  const bloqueado = !c || bloqueios.length > 0 || (precisaRevisar && !revisei) || c.problemas.some((p) => p.bloqueia && p.codigo === "precisa_revisar" && !revisei);
  const deOutra = contasSel.find((x) => papelDa(x) === "empresa" && contaDeOutraMarca(x, ctx.marca));
  const outraMarca = deOutra
    ? contasSel.length > 1
      ? `A conta ${deOutra.nome} não parece ser da ${ctx.marca!.nome}.`
      : `Esta conta é ${deOutra.nome}, não ${ctx.marca!.nome}.`
    : null;
  const legendaDaRede = c?.peca.legenda || legenda;

  async function mandar(quandoIso: string | null) {
    if (!redePub) return;
    setIndo(true);
    setErro("");
    try {
      // Uma publicação por conta, em sequência: se uma falhar, a outra sai mesmo assim e o erro diz qual.
      const falhas: string[] = [];
      let saiu = 0;
      for (const alvo of contasSel) {
        try {
          ctx.trocar(await publicar(ctx.analiseId, postId, redePub, quandoIso, revisado, alvo.id));
          saiu++;
        } catch (e) {
          const msg = mensagemDoPublicar(e, redePub);
          falhas.push(contasSel.length > 1 ? `Não saiu no ${curta(alvo)}: ${msg}` : msg);
          // A checagem do servidor achou algo novo: roda de novo para mostrar.
          if (e instanceof ErroConta && e.codigo === "checagem") setChecagem(null);
        }
      }
      if (falhas.length) setErro(falhas.join(" ") + (saiu ? " A outra conta saiu; tente de novo só esta." : ""));
      if (saiu) {
        setModo("nada");
        setTambem(false);
      }
      ctx.recarregar();
    } finally {
      setIndo(false);
    }
  }

  function abrirAgendar() {
    setErro("");
    setModo("agendar");
    const agora = Date.now();
    setMinimo(agora + 60_000);
    const base = c?.sugestao_horario && new Date(c.sugestao_horario).getTime() > agora + 60_000 ? c.sugestao_horario : new Date(agora + 2 * 3600_000).toISOString();
    setQuando(paraCampoData(base));
  }

  const agendarIso = quando ? doCampoData(quando) : null;
  const noPassado = !!agendarIso && new Date(agendarIso).getTime() < minimo;

  return (
    <section aria-label={`Publicar no ${nome}`} className="mt-3 rounded-2xl bg-papel px-3 py-3">
      {pubs.map((p) => {
        const c = daRede.find((x) => x.id === p.conta?.id);
        return <EstadoDaPublicacao key={p.id} pub={p} rede={redePub} conta={c ? curta(c) : undefined} />;
      })}
      <p className={`text-sm font-semibold text-tinta ${pubs.length ? "mt-3" : ""}`}>
        {pubs.length ? "Publicar também" : `Publicar no ${nome}`}
        <span className="font-normal text-tinta-3"> · {contasSel.map(curta).join(" e ")}</span>
      </p>
      {livres.length > 1 && (
        <fieldset className="mt-2">
          <legend className="text-xs font-medium text-tinta-3">Em quais contas do {nome}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {livres.map((x) => {
              const marcada = contasSel.some((c) => c.id === x.id);
              return (
                <label
                  key={x.id}
                  className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-pauta ${
                    marcada ? "border-tinta bg-tinta text-papel" : "border-tinta/20 bg-white text-tinta hover:border-tinta/40"
                  }`}
                >
                  <input type="checkbox" checked={marcada} onChange={(e) => marcarConta(x.id, e.target.checked)} className="sr-only" />
                  <span aria-hidden="true">{marcada ? "✓" : "+"}</span>
                  {x.nome || (x.usuario ? `@${x.usuario.replace(/^@/, "")}` : nomeDaConta(x))}
                  {x.nome && x.usuario && <span className={`font-normal ${marcada ? "text-papel/80" : "text-tinta-3"}`}>(@{x.usuario.replace(/^@/, "")})</span>}
                  <span className={`font-normal ${marcada ? "text-papel/80" : "text-tinta-3"}`}>· {papelDa(x) === "pessoal" ? "pessoal" : "empresa"}</span>
                </label>
              );
            })}
          </div>
          {contasSel.length > 1 && (
            <p className="mt-1.5 text-xs text-tinta-2">Sai um post em cada conta. Se uma falhar, a outra sai mesmo assim, e você tenta de novo só a que falhou.</p>
          )}
        </fieldset>
      )}
      {outraMarca && (
        <p className="mt-1 text-sm font-medium text-pauta-escura">
          {outraMarca} Confira antes de publicar.
        </p>
      )}
      {precisaRevisar && (
        <div className="mt-2 rounded-xl border border-pauta/40 bg-white px-3 py-2 text-sm">
          <p className="font-semibold text-pauta-escura">Confira antes de publicar</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-tinta-2">
            {revisar.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2.5 font-medium text-tinta">
            <input type="checkbox" checked={revisei} onChange={(e) => {
                setRevisei(e.target.checked);
                onRevisado?.(e.target.checked);
              }} className="h-5 w-5 accent-[#16130f]" />
            Revisei estes pontos
          </label>
        </div>
      )}
      {!atual && (
        <p role="status" className="mt-1 text-sm text-tinta-3">
          Conferindo o post antes de publicar…
        </p>
      )}
      {atual?.erro && (
        <p role="alert" className="mt-1 text-sm text-pauta-escura">
          {atual.erro}
        </p>
      )}
      {bloqueios.length > 0 && (
        <div className="mt-2 rounded-xl border border-pauta/40 bg-white px-3 py-2 text-sm">
          <p className="font-semibold text-pauta-escura">Antes de publicar</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-tinta-2">
            {bloqueios.map((p) => (
              <li key={p.codigo + p.mensagem}>{p.mensagem}</li>
            ))}
          </ul>
        </div>
      )}
      {avisos.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-tinta-2" aria-label="Vale olhar">
          {avisos.map((p) => (
            <li key={p.codigo + p.mensagem}>· {p.mensagem}</li>
          ))}
        </ul>
      )}
      {c && c.peca.laminas > 0 && (
        <p className="mt-1 text-xs text-tinta-3">
          Vai {c.peca.laminas === 1 ? "1 imagem" : `${c.peca.laminas} imagens`} com a legenda do {nome}. A arte é a mesma em todas as redes.
        </p>
      )}

      {modo === "nada" && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setModo("confirmar")} disabled={bloqueado || indo} className={PRIMARIO}>
            Publicar agora
          </button>
          <button type="button" onClick={abrirAgendar} disabled={bloqueado || indo} className={SECUNDARIO}>
            Agendar
          </button>
          <EuMesmo rede={rede} legenda={legendaDaRede} />
        </div>
      )}

      {modo === "confirmar" && (
        <div role="group" aria-label="Confirmar a publicação" className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="basis-full text-sm text-tinta-2">
            {contasSel.length > 1
              ? `Publicar agora nas ${contasSel.length} contas do ${nome} (${contasSel.map(curta).join(" e ")})?`
              : `Publicar agora no ${nome} de ${conta.nome}?`}
            {outraMarca ? ` ${outraMarca}` : " Sai para quem segue você."}
          </span>
          <button type="button" onClick={() => void mandar(null)} disabled={indo} aria-busy={indo} className={PRIMARIO}>
            {indo ? "Publicando…" : "Sim, publicar"}
          </button>
          <button type="button" onClick={() => setModo("nada")} disabled={indo} className={SECUNDARIO}>
            Cancelar
          </button>
        </div>
      )}

      {modo === "agendar" && (
        <form
          className="mt-2.5 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (agendarIso && !noPassado) void mandar(agendarIso);
          }}
        >
          <label className="flex flex-col text-xs font-medium text-tinta-3">
            Quando
            <span className="mt-0.5 font-normal">
              {noPassado
                ? "Escolha um horário daqui a pelo menos um minuto."
                : c?.sugestao_horario
                  ? `Sugestão: ${quandoCurto(c.sugestao_horario)}, ${motivoDaSugestao(c.sugestao_fonte, nome)}.`
                  : "Hora de Brasília, a do seu aparelho."}
            </span>
            <input
              type="datetime-local"
              value={quando}
              onChange={(e) => setQuando(e.target.value)}
              required
              className="mt-1 h-11 rounded-xl border border-tinta/15 bg-white px-3 text-sm text-tinta focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta"
            />
          </label>
          <button type="submit" disabled={indo || !agendarIso || noPassado} aria-busy={indo} className={PRIMARIO}>
            {indo ? "Agendando…" : agendarIso && !noPassado ? `Agendar para ${quandoCurto(agendarIso)}` : "Agendar"}
          </button>
          <button type="button" onClick={() => setModo("nada")} disabled={indo} className={SECUNDARIO}>
            Cancelar
          </button>
        </form>
      )}

      {erro && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}

/** Agendado, publicando, publicado ou não publicou: o que aconteceu e o que dá para fazer. */
function EstadoDaPublicacao({ pub, rede, conta }: { pub: Publicacao; rede: RedePublicavel; conta?: string }) {
  const ctx = useContext(PublicacoesContexto);
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const [cancelar, setCancelar] = useState(false);
  // Com duas contas na rede, cada estado diz a conta: "Agendado ... no Instagram (@poddclipsss)".
  const nome = conta ? `${NOME_REDE_PUBLICAR[rede]} (${conta})` : NOME_REDE_PUBLICAR[rede];

  async function acao(f: () => Promise<Publicacao | null | void>) {
    setIndo(true);
    setErro("");
    try {
      const p = await f();
      if (p) ctx.trocar(p);
      ctx.recarregar();
    } catch (e) {
      setErro(mensagemDoPublicar(e, rede));
    } finally {
      setIndo(false);
    }
  }

  const caixa = "mt-3 flex flex-wrap items-center gap-x-3 rounded-2xl px-3 py-1 text-sm";
  return (
    <div>
      {pub.estado === "publicado" && (
        <div className={`${caixa} bg-aprovado/10 text-tinta`}>
          <span className="py-2 font-semibold">
            Publicado no {nome}
            {pub.publicado_em ? <span className="font-normal text-tinta-2"> · {quandoCurto(pub.publicado_em)}</span> : null}
          </span>
          {pub.link && (
            <a href={pub.link} target="_blank" rel="noopener noreferrer" className={LINK}>
              Ver o post
            </a>
          )}
        </div>
      )}
      {pub.estado === "publicando" && (
        <p role="status" className={`${caixa} bg-papel py-3 text-tinta-2`}>
          <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-pauta" />
          Publicando no {nome}…
        </p>
      )}
      {pub.estado === "agendado" && (
        <div className={`${caixa} bg-papel text-tinta-2`}>
          <span className="py-2">
            <span className="font-semibold text-tinta">Agendado</span> para {pub.agendado_para ? quandoCurto(pub.agendado_para) : "breve"} no {nome}
          </span>
          {cancelar ? (
            <>
              <button type="button" onClick={() => void acao(() => cancelarAgendamento(pub.id))} disabled={indo} className={LINK}>
                {indo ? "Cancelando…" : "Sim, cancelar"}
              </button>
              <button type="button" onClick={() => setCancelar(false)} className={`${LINK} text-tinta-2`}>
                Manter
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setCancelar(true)} className={LINK}>
              Cancelar agendamento
            </button>
          )}
        </div>
      )}
      {pub.estado === "falhou" && (
        <div className={`${caixa} bg-pauta/10 text-tinta`}>
          <span className="py-2">
            <span className="font-semibold text-pauta-escura">Não publicou no {nome}.</span> {pub.motivo ?? "A rede não aceitou agora."}
          </span>
          <button type="button" onClick={() => void acao(() => tentarDeNovo(pub.id))} disabled={indo} aria-busy={indo} className={LINK}>
            {indo ? "Tentando…" : "Tentar de novo"}
          </button>
        </div>
      )}
      {erro && (
        <p role="alert" className="mt-1 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </div>
  );
}

/** De onde veio o horário sugerido, em português simples. */
export function motivoDaSugestao(fonte: FonteSugestao | null, nome: string): string {
  if (fonte === "seu_publico") return `o horário em que o seu público mais responde no ${nome}`;
  if (fonte === "nicho") return "o horário em que mais saem virais no seu nicho";
  if (fonte === "calendario") return "o dia e a hora da sua pauta";
  return `um bom horário para o ${nome}`;
}
