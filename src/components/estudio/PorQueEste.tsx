"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useState, type ReactNode } from "react";
import { ROTULO_GATILHO_COMPARTILHAR, ROTULO_GATILHO_SALVAR } from "@/lib/radar/analise-contrato";
import type { GatilhoCompartilhar, GatilhoSalvar, RespostaVirais } from "@/lib/radar/contrato";
import { buscarParecidos, pedidoDoPost } from "@/lib/client/virais";
import type { Nicho, PostGerado } from "@/lib/types";
import { NotaDaOrigem, ViralMini, nomeDoNicho } from "./ViralMini";

type PostComPorque = PostGerado & {
  por_que_este?: { frase?: unknown; prova?: unknown; nota_prova?: unknown };
  gatilho_salvar?: GatilhoSalvar;
  gatilho_compartilhar?: GatilhoCompartilhar;
};

/** O porquê do post, quando o motor mandou (pautas da Rodada 6 em diante). Pautas antigas: null. */
export function porQueDoPost(post: PostGerado): { frase: string; prova: string | null; nota: string | null } | null {
  const p = (post as PostComPorque).por_que_este;
  // Pautas antigas guardaram "…." (reticências seguidas de ponto): a tela mostra só as reticências.
  const frase = typeof p?.frase === "string" ? p.frase.trim().replace(/…[.\s]+$/u, "…") : "";
  if (!frase) return null;
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return { frase, prova: texto(p?.prova), nota: texto(p?.nota_prova) };
}

/** Os dois gatilhos em português simples ("nenhum" e valor desconhecido não aparecem). */
export function gatilhosDoPost(post: PostGerado): { salvar: string | null; compartilhar: string | null } {
  const p = post as PostComPorque;
  return {
    salvar: (p.gatilho_salvar && ROTULO_GATILHO_SALVAR[p.gatilho_salvar]) || null,
    compartilhar: (p.gatilho_compartilhar && ROTULO_GATILHO_COMPARTILHAR[p.gatilho_compartilhar]) || null,
  };
}

/**
 * Rodada 13: o post real de que este nasceu (viral_origem), em português simples: a miniatura (pela rota que assina o
 * link do bucket privado), o número e, se veio de um nicho parecido, uma nota curta. Nunca o @ nem o nome do perfil.
 * Revisão: este é o único lugar do número do viral e da nota de emprestado no "Por que este post"; o motivo do
 * casamento não aparece (é insumo; o founder lê o por_que_este do post final). Peça antiga: null.
 */
export function origemDoPost(post: PostGerado): { miniatura: string | null; frase: string; nota: string | null } | null {
  const v = post.viral_origem;
  if (!v) return null;
  const onde = v.so_forma ? "de outro nicho, só na forma," : v.emprestado ? "de um negócio parecido com o seu" : "do seu nicho";
  const numero = typeof v.numero === "string" && v.numero.trim() ? `teve ${v.numero.trim()}` : "foi muito salvo e compartilhado";
  // Pauta de verificação da R13: o motivo do casamento é escrito antes do post e não acompanha as reescritas; virou
  // insumo de quem escreve (e fica no admin). O founder lê o porquê escrito com o post final (por_que_este, conferido
  // por comPorQueDoPostFinal) e, aqui, só o número do código.
  const frase = `Nasceu de um post real ${onde} que ${numero}.`;
  return {
    miniatura: v.miniatura ? `/api/virais/miniatura?caminho=${encodeURIComponent(v.miniatura)}` : null,
    frase,
    nota: v.so_forma
      ? `O seu nicho ainda tem poucos exemplos; pegamos só a forma deste post (a estrutura e o gancho), que é de ${nomeDoNicho(v.nicho)}. O assunto é seu.`
      : v.emprestado ? `O seu nicho ainda tem poucos exemplos; este é de ${nomeDoNicho(v.nicho)}, que fala com um público parecido.` : null,
  };
}

/** A origem à vista, sem precisar abrir nada: miniatura ao lado da frase. */
function Origem({ origem }: { origem: NonNullable<ReturnType<typeof origemDoPost>> }) {
  const [semImagem, setSemImagem] = useState(false);
  return (
    <div role="group" aria-label="De onde veio este post" className="mt-2 flex items-start gap-3">
      {origem.miniatura && !semImagem && (
        <img
          src={origem.miniatura}
          alt="Capa do post real que inspirou este"
          loading="lazy"
          onError={() => setSemImagem(true)}
          className="aspect-[4/5] w-14 shrink-0 rounded-lg bg-papel-3/70 object-cover shadow-[0_0_0_1px_rgba(22,19,15,.08)]"
        />
      )}
      <div className="min-w-0 pt-0.5">
        <p className="text-xs leading-snug text-tinta-2">{origem.frase}</p>
        {origem.nota && <p className="mt-1 text-xs leading-snug text-tinta-3">{origem.nota}</p>}
      </div>
    </div>
  );
}

/**
 * "Por que este post": a frase do motor (o padrão que mais salva e compartilha no nicho, com o fato do founder), a
 * prova em números calculada pelo servidor e o que faz alguém salvar ou mandar o post. Embaixo, "Ver virais
 * parecidos" abre 3 exemplos reais do nicho. Nunca porcentagem, nunca "viral garantido".
 */
/** `nicho` null: a análise não tem nicho de verdade (sem_nicho); a frase aparece, os virais parecidos não. */
export function PorQueEste({ post, nicho }: { post: PostGerado; nicho: Nicho | null }) {
  const origem = origemDoPost(post);
  // Com viral de origem, o número e a nota de emprestado moram só na origem (pautas antigas guardaram os dois também
  // na prova e na nota do porquê).
  const porque = ((p) => (p && origem ? { ...p, prova: null, nota: null } : p))(porQueDoPost(post));
  const gatilhos = gatilhosDoPost(post);
  const idTitulo = useId();
  if (!porque && !origem) return null;
  // À vista só a frase e a prova, para Aprovar e Recusar ficarem perto. O resto abre com os virais parecidos.
  // A limitação da prova ("ainda juntando casos como este") fica fora do destaque: em letra menor, junto dos exemplos.
  const extra =
    gatilhos.salvar || gatilhos.compartilhar || porque?.nota ? (
      <>
        {(gatilhos.salvar || gatilhos.compartilhar) && (
          <dl className="flex flex-wrap gap-1.5 text-xs">
            {gatilhos.salvar && <Gatilho rotulo="Por que salvam" valor={gatilhos.salvar} />}
            {gatilhos.compartilhar && <Gatilho rotulo="Por que compartilham" valor={gatilhos.compartilhar} />}
          </dl>
        )}
        {porque?.nota && <p className="text-xs leading-snug text-tinta-3">{porque.nota}</p>}
      </>
    ) : null;
  return (
    <section aria-labelledby={idTitulo} className="mt-3 rounded-2xl bg-papel px-3.5 pt-2.5">
      <h4 id={idTitulo} className="text-xs font-semibold uppercase tracking-[0.06em] text-tinta-3">
        Por que este post
      </h4>
      {porque && <p className="mt-0.5 text-sm font-semibold leading-snug text-tinta">{porque.frase}</p>}
      {origem && <Origem origem={origem} />}
      {porque?.prova && (
        <p className="mt-1 flex gap-1.5 text-xs leading-snug text-tinta-2">
          <span aria-hidden="true" className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-pauta" />
          <span>{porque.prova}</span>
        </p>
      )}
      {nicho ? <ViraisParecidos post={post} nicho={nicho} extra={extra} /> : <div className="space-y-1.5 pb-2.5 pt-1.5">{extra}</div>}
    </section>
  );
}

function Gatilho({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-white px-2.5 py-1 leading-snug shadow-[0_0_0_1px_rgba(22,19,15,.08)]">
      <dt className="inline text-tinta-3">{rotulo}: </dt>
      <dd className="inline font-semibold text-tinta">{valor}</dd>
    </div>
  );
}

type Estado = { tipo: "carregando" } | { tipo: "ok"; resposta: RespostaVirais } | { tipo: "erro"; mensagem: string };
type Resultado = Exclude<Estado, { tipo: "carregando" }> & { vez: string };

/**
 * O link "Ver virais parecidos" e a lista que ele abre: até 3 posts reais do nicho no mesmo padrão, começando pelos
 * que o motor usou de referência. Só busca quando a pessoa abre (e uma vez por padrão nesta visita).
 */
export function ViraisParecidos({ post, nicho, className = "", extra = null }: { post: PostGerado; nicho: Nicho; className?: string; extra?: ReactNode }) {
  const idLista = useId();
  const [aberto, setAberto] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const pedido = pedidoDoPost(nicho, post);
  const chave = JSON.stringify(pedido);
  // O resultado vale para o pedido e a tentativa da vez; até ele chegar, a lista mostra o carregando.
  const vez = `${chave}|${tentativa}`;
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const estado: Estado = resultado?.vez === vez ? resultado : { tipo: "carregando" };

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    buscarParecidos(pedido).then(
      (resposta) => vivo && setResultado({ tipo: "ok", resposta, vez }),
      (e: Error) => vivo && setResultado({ tipo: "erro", mensagem: e.message, vez }),
    );
    return () => {
      vivo = false;
    };
    // A chave resume o pedido (nicho, padrão e referências).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, vez]);

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={idLista}
        onClick={() => setAberto((a) => !a)}
        className="-ml-0.5 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
      >
        {aberto ? "Esconder os virais parecidos" : "Ver virais parecidos"}
        <svg width="14" height="14" viewBox="0 0 20 20" aria-hidden="true" className={`transition-transform ${aberto ? "rotate-180" : ""}`}>
          <path d="M5 7.5 10 12.5l5-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto && (
        <div id={idLista} className="space-y-2 pb-3">
          {extra}
          {estado.tipo === "carregando" && (
            <div role="status" aria-label="Buscando virais parecidos" className="space-y-2 py-1">
              {[0, 1, 2].map((k) => (
                <div key={k} aria-hidden="true" className="flex gap-3">
                  <div className="aspect-[4/5] w-16 shrink-0 animate-pulse rounded-lg bg-papel-3/70" />
                  <div className="flex-1 space-y-1.5 pt-1">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-papel-3/70" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-papel-3/50" />
                    <div className="h-2.5 w-5/6 animate-pulse rounded bg-papel-3/50" />
                  </div>
                </div>
              ))}
            </div>
          )}
          {estado.tipo === "erro" && (
            <p role="alert" className="flex flex-wrap items-center gap-x-2 text-xs leading-snug text-pauta-escura">
              {estado.mensagem}
              <button
                type="button"
                onClick={() => setTentativa((t) => t + 1)}
                className="inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Tentar de novo
              </button>
            </p>
          )}
          {estado.tipo === "ok" &&
            (estado.resposta.virais.length ? (
              <>
                <NotaDaOrigem virais={estado.resposta.virais.slice(0, 3)} radar_ligado={estado.resposta.radar_ligado} nicho={nicho} />
                <ul className="space-y-0.5" aria-label="Virais parecidos do seu nicho">
                  {estado.resposta.virais.slice(0, 3).map((v) => (
                    <li key={v.id}>
                      <ViralMini viral={v} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="text-[13px] leading-snug text-tinta-2">
                <p className="font-semibold text-tinta">Ainda juntando exemplos do seu nicho.</p>
                <p className="mt-0.5">
                  {estado.resposta.radar_ligado
                    ? `O radar lê perfis de ${nomeDoNicho(nicho)} toda noite; os primeiros aparecem aqui.`
                    : `Assim que tivermos posts fortes de ${nomeDoNicho(nicho)}, eles aparecem aqui.`}
                </p>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
