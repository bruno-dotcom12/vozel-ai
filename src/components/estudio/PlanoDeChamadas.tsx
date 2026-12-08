"use client";

// Rodada 15 (plano de chamadas, aprovado pelo Bruno em 04/10): o bloco curto antes de TODA geração de posts (primeira
// pauta, junto dos mockups, e cada pauta nova). "Como você quer que o seu público responda?": o recomendado aceita com um
// toque; "Ajustar" abre um contador por tipo (a soma nunca passa da pauta; o que sobra o motor decide); "Escrever outra
// coisa" leva uma instrução livre à geração. Sem tocar em nada, vale o recomendado. Quem usa guarda a escolha na conta
// (preferencias.plano_chamadas) e a passa de volta em `inicial` na próxima vez.
import { useEffect, useId, useState } from "react";
import { MAX_DESCRICAO_MATERIAL, MAX_OBSERVACAO_CHAMADAS, OFERTAS_DIRECT, TIPOS_CHAMADA, type OfertaDirect, type TipoChamada } from "@/lib/motor/constantes";
import type { PlanoChamadas } from "@/lib/motor/contrato";
import {
  ajustar,
  caberNaPauta,
  contagemDe,
  linhaDaEvidencia,
  ofertaLimpa,
  planoParaGerar,
  recomendadoNaPauta,
  resumoDoPlano,
  sobraParaOMotor,
  somaDe,
  temMaterial,
  TETO_POR_TIPO,
  tipoDaChamada,
  type Contagem,
  type RecomendacaoChamadas,
} from "@/lib/client/plano-chamadas";

export interface PropsPlanoDeChamadas {
  /** Quantos posts a pauta vai ter (a soma das chamadas nunca passa disto). */
  quantidade: number;
  /** A recomendação (recomendarPlano). null: ainda carregando. */
  recomendacao: RecomendacaoChamadas | null;
  /** A última escolha guardada na conta: vem marcada. Ausente: o recomendado. */
  inicial?: PlanoChamadas | null;
  /** O plano como está agora (também logo ao abrir), para ir junto da geração. */
  onChange: (plano: PlanoChamadas) => void;
  /** Bloqueia enquanto a geração roda. */
  desabilitado?: boolean;
}

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

export function PlanoDeChamadas({ quantidade, recomendacao, inicial, onChange, desabilitado }: PropsPlanoDeChamadas) {
  const id = useId();
  // "O que você pode mandar no direct?" (volta final): sem material, o material no direct some da recomendação e do
  // contador; a oferta vai sempre para a geração (o motor escreve a chamada de direct por ela).
  const [ofertaTipo, setOfertaTipo] = useState<OfertaDirect | null>(inicial?.oferta_direct?.tipo ?? null);
  const [descricao, setDescricao] = useState(inicial?.oferta_direct?.descricao ?? "");
  const oferta = ofertaLimpa(ofertaTipo, descricao);
  const comMaterial = temMaterial(oferta);
  const recomendado = recomendadoNaPauta(recomendacao, quantidade, comMaterial);
  const [modo, setModo] = useState<PlanoChamadas["modo"]>(inicial?.modo ?? "recomendado");
  // O contador parte da escolha guardada; sem ela, do recomendado (quem abre "Ajustar" parte do que já viu). Só vira
  // estado quando a pessoa mexe; até lá acompanha a recomendação e a quantidade da pauta.
  const [mexida, setMexida] = useState<Contagem | null>(null);
  const contagem = caberNaPauta(mexida ?? (inicial?.modo === "escolhido" ? contagemDe(inicial.chamadas) : contagemDe(recomendado)), quantidade);
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const [escrever, setEscrever] = useState(!!inicial?.observacao);
  const veioDaUltima = !!inicial;

  // Avisa quem usa só quando o plano muda de verdade (a contagem é recalculada a cada render; o conteúdo, não).
  const plano = planoParaGerar(modo, comMaterial ? contagem : { ...contagem, material_dm: 0 }, observacao, oferta);
  const chave = JSON.stringify(plano);
  useEffect(() => {
    onChange(JSON.parse(chave) as PlanoChamadas);
    // onChange de quem usa pode mudar a cada render; o plano (pela chave) é o que importa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  const soma = somaDe(contagem);
  const sobra = sobraParaOMotor(modo === "recomendado" ? somaDe(contagemDe(recomendado)) : soma, quantidade);
  const opcao = (m: PlanoChamadas["modo"]) =>
    `flex w-full min-h-11 items-start gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors ${FOCO} disabled:opacity-60 ${
      modo === m ? "border-tinta bg-white" : "border-tinta/15 bg-white/60 hover:border-tinta/35"
    }`;
  const bolinha = (m: PlanoChamadas["modo"]) => (
    <span aria-hidden="true" className={`mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${modo === m ? "border-tinta" : "border-tinta/40"}`}>
      {modo === m && <span className="h-2 w-2 rounded-full bg-tinta" />}
    </span>
  );

  return (
    <section aria-labelledby={`${id}-titulo`} className="mt-8">
      <h3 id={`${id}-titulo`} className={TITULO}>
        Como você quer que o seu público responda?
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        Cada post termina pedindo uma coisa só. Escolha o que pedir nesta pauta de {quantidade === 1 ? "1 post" : `${quantidade} posts`}.
      </p>

      <fieldset className="mt-5" disabled={desabilitado}>
        <legend className="text-sm font-semibold text-tinta">O que você pode mandar no direct?</legend>
        <div role="radiogroup" aria-label="O que você pode mandar no direct?" className="mt-2 flex flex-wrap gap-2">
          {OFERTAS_DIRECT.map((o) => {
            const ativo = ofertaTipo === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => setOfertaTipo(o.id)}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors ${FOCO} disabled:opacity-60 ${
                  ativo ? "border-tinta bg-tinta text-papel" : "border-tinta/20 bg-white text-tinta hover:border-tinta/40"
                }`}
              >
                {o.nome}
              </button>
            );
          })}
        </div>
        {ofertaTipo === "material" && (
          <div className="mt-3">
            <label htmlFor={`${id}-material`} className="block text-sm text-tinta-2">
              Qual material você manda para quem pede? Por exemplo: a planilha de controle de caixa; o guia de primeiros passos.
            </label>
            <input
              id={`${id}-material`}
              type="text"
              value={descricao}
              maxLength={MAX_DESCRICAO_MATERIAL}
              onChange={(e) => setDescricao(e.target.value)}
              aria-describedby={`${id}-material-conta`}
              className={`mt-2 h-12 w-full rounded-2xl border border-tinta/20 bg-white px-4 text-base text-tinta ${FOCO}`}
            />
            <p id={`${id}-material-conta`} className="mt-1 text-right text-xs tabular-nums text-tinta-3">
              {descricao.length}/{MAX_DESCRICAO_MATERIAL}
            </p>
          </div>
        )}
        <p className="mt-2 text-xs leading-relaxed text-tinta-3">
          {comMaterial
            ? "Um post pode pedir que comentem uma palavra para receber esse material no direct."
            : ofertaTipo === "produto"
              ? "A chamada de direct apresenta o seu produto."
              : "Sem material para mandar, nenhum post promete material no direct."}
        </p>
      </fieldset>

      {recomendacao === null ? (
        <div className="mt-4 h-24 animate-pulse rounded-2xl bg-white" role="status" aria-label="Carregando a recomendação" />
      ) : (
        <div role="radiogroup" aria-labelledby={`${id}-titulo`} className="mt-4 flex flex-col gap-2.5">
          <button type="button" role="radio" aria-checked={modo === "recomendado"} disabled={desabilitado} onClick={() => setModo("recomendado")} className={opcao("recomendado")}>
            {bolinha("recomendado")}
            <span className="min-w-0">
              <span className="block font-semibold text-tinta">Recomendado para você</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-tinta-2">
                {!recomendado.length
                  ? "O motor escolhe a chamada de cada post."
                  : recomendacao.quantidade === quantidade && recomendacao.resumo && recomendado.length === recomendacao.chamadas.length
                    ? recomendacao.resumo
                    : resumoDoPlano(recomendado)}
              </span>
            </span>
          </button>
          {modo === "recomendado" && recomendado.length > 0 && (
            <ul className="-mt-1 mb-1 flex flex-col gap-3 px-4 pt-1 sm:pl-11" aria-label="Por que este plano">
              {recomendado.map((r) => (
                <li key={r.tipo} className="text-sm leading-relaxed">
                  <span className="font-semibold text-tinta">{r.rotulo || tipoDaChamada(r.tipo).nome}.</span> <span className="text-tinta-2">{r.porque}</span>{" "}
                  <span className="text-tinta-3">Tende a trazer {r.tende_a}.</span>
                </li>
              ))}
              {linhaDaEvidencia(recomendacao) && <li className="text-xs text-tinta-3">{linhaDaEvidencia(recomendacao)}</li>}
            </ul>
          )}

          <button type="button" role="radio" aria-checked={modo === "escolhido"} disabled={desabilitado} onClick={() => setModo("escolhido")} className={opcao("escolhido")}>
            {bolinha("escolhido")}
            <span className="min-w-0">
              <span className="block font-semibold text-tinta">Ajustar</span>
              <span className="mt-0.5 block text-sm leading-relaxed text-tinta-2">
                {modo === "escolhido" && soma > 0 ? resumoDoPlano(TIPOS_CHAMADA.map((t) => ({ tipo: t.id, quantidade: contagem[t.id] ?? 0 }))) : "Você diz quantos posts de cada tipo."}
              </span>
            </span>
          </button>
          {modo === "escolhido" && (
            <Contadores contagem={contagem} quantidade={quantidade} desabilitado={desabilitado} semMaterial={!comMaterial} onAjustar={(tipo, d) => setMexida(ajustar(contagem, tipo, d, quantidade))} />
          )}
        </div>
      )}

      {sobra && recomendacao !== null && (
        <p className="mt-2 text-sm text-tinta-3" aria-live="polite">
          {sobra}
        </p>
      )}

      <div className="mt-4">
        {!escrever ? (
          <button
            type="button"
            disabled={desabilitado}
            onClick={() => setEscrever(true)}
            aria-expanded={false}
            aria-controls={`${id}-obs`}
            className={`inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta ${FOCO}`}
          >
            Escrever outra coisa
          </button>
        ) : (
          <div>
            <label htmlFor={`${id}-obs`} className="block text-sm font-semibold text-tinta">
              Escrever outra coisa
            </label>
            <p id={`${id}-obs-ajuda`} className="mt-0.5 text-xs leading-relaxed text-tinta-3">
              Vai para a geração como pedido seu. Por exemplo: quero que comentem a cidade; nada de pedir para seguir.
            </p>
            <textarea
              id={`${id}-obs`}
              value={observacao}
              disabled={desabilitado}
              maxLength={MAX_OBSERVACAO_CHAMADAS}
              rows={3}
              aria-describedby={`${id}-obs-ajuda ${id}-obs-conta`}
              onChange={(e) => setObservacao(e.target.value)}
              className={`mt-2 w-full resize-y rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed text-tinta placeholder:text-tinta-3 ${FOCO}`}
            />
            <p id={`${id}-obs-conta`} className="mt-1 text-right text-xs tabular-nums text-tinta-3">
              {observacao.length}/{MAX_OBSERVACAO_CHAMADAS}
            </p>
          </div>
        )}
      </div>

      {veioDaUltima && <p className="mt-2 text-xs text-tinta-3">Veio marcado como na sua última pauta. Se mudou de ideia, mude aqui.</p>}
    </section>
  );
}

function Contadores({ contagem: todas, quantidade, desabilitado, semMaterial, onAjustar }: { contagem: Contagem; quantidade: number; desabilitado?: boolean; semMaterial?: boolean; onAjustar: (tipo: TipoChamada, delta: 1 | -1) => void }) {
  // Sem material para mandar, o material no direct nem aparece (e não conta na soma).
  const contagem = semMaterial ? { ...todas, material_dm: 0 } : todas;
  const tipos = TIPOS_CHAMADA.filter((t) => !(semMaterial && t.id === "material_dm"));
  const soma = somaDe(contagem);
  const cheio = soma >= quantidade;
  const botao = `grid h-11 w-11 place-items-center rounded-full border border-tinta/20 bg-white text-lg leading-none text-tinta transition-colors hover:border-tinta/45 disabled:opacity-35 ${FOCO}`;
  return (
    <div className="-mt-1 mb-1 px-1 sm:pl-9">
      <ul className="flex flex-col divide-y divide-tinta/10">
        {tipos.map((t) => {
          const n = contagem[t.id] ?? 0;
          const teto = TETO_POR_TIPO[t.id];
          return (
            <li key={t.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-tinta">{t.nome}</span>
                <span className="block text-xs leading-snug text-tinta-3">
                  Pede {t.pede}. Tende a trazer {t.tende}.{teto ? ` No máximo ${teto} por pauta.` : ""}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5">
                <button type="button" className={botao} disabled={desabilitado || n <= 0} onClick={() => onAjustar(t.id, -1)} aria-label={`Menos um post: ${t.nome}`}>
                  <span aria-hidden="true">−</span>
                </button>
                <span className="w-6 text-center text-base font-semibold tabular-nums text-tinta" aria-label={`${n} ${n === 1 ? "post" : "posts"}: ${t.nome}`}>
                  {n}
                </span>
                <button type="button" className={botao} disabled={desabilitado || cheio || (teto !== undefined && n >= teto)} onClick={() => onAjustar(t.id, 1)} aria-label={`Mais um post: ${t.nome}`}>
                  <span aria-hidden="true">+</span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-1 text-xs tabular-nums text-tinta-3" aria-live="polite">
        {soma} de {quantidade} {quantidade === 1 ? "post" : "posts"} com chamada escolhida.
      </p>
    </div>
  );
}
