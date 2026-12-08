"use client";
import React, { useEffect, useId, useRef, useState } from "react";
import { avisarCreditosMudaram, avisarSemCreditos, erroDeCredito } from "@/lib/client/creditos";
import { MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";
import { AvisoSemCreditos } from "@/components/creditos/Creditos";
import { contextoConfirmadoSchema, entendimentoSchema, type ContextoConfirmado, type Entendimento, type Material } from "@/lib/contexto/contrato";
import { resumoManual, type EntradaEntendimento } from "@/lib/contexto/base";
import { isNeutral } from "@/lib/color";
import type { BrandProfile, TipoConta } from "@/lib/types";
import { nichosPorGrupo } from "@/components/estudio/rotulos";
import { CAMPO_CONTEXTO } from "./MateriaisEmpresa";
import { CaixaLeitura } from "./ui";
import { ArrobaETipoConta } from "./ArrobaETipoConta";
import { CampoHex, CartaoDaCor } from "./ConfirmarCor";
import { origemDaCor } from "@/lib/contexto/cor";

type Paleta = { primaria: string; secundaria: string; destaque: string };
type Edicoes = Partial<Pick<Entendimento, "negocio" | "segmento" | "publico" | "nicho">>;

export type RascunhoContexto = {
  empresa: string;
  chave: string;
  entendimento: Entendimento;
  edicoes: Edicoes;
  /** Cores escolhidas à mão. `null` segue a automática: a da logo enviada ou, sem logo, a do site. */
  paleta: Paleta | null;
  /** R22: @ no topo dos posts. Sem escolha: sem @ (o padrão). */
  mostrarArroba?: boolean;
  /** R22: tipo da conta em cada rede; sem resposta, a rede fica de fora. */
  tipoConta?: { instagram?: TipoConta; tiktok?: TipoConta };
  /** R22: o founder respondeu "Sim, é essa a cor da marca". */
  corConfirmada?: boolean;
};

const PAPEIS = [
  { id: "primaria", nome: "Principal" },
  { id: "secundaria", nome: "Secundária" },
  { id: "destaque", nome: "Destaque" },
] as const;

/** A logo enviada manda na paleta; sem logo, ficam as cores lidas do site. */
export function paletaAutomatica(brand: BrandProfile, materiais: Material[]): Paleta {
  const site = { primaria: brand.paleta.primaria, secundaria: brand.paleta.secundaria, destaque: brand.paleta.destaque };
  const logo = materiais.find((m) => m.origem === "logo" && m.cores.length)?.cores.map((c) => c.hex.toLowerCase()) ?? [];
  if (!logo.length) return site;
  return { primaria: logo[0], secundaria: logo[1] ?? site.secundaria, destaque: logo[2] ?? site.destaque };
}

/** Cores que dá para escolher: as da paleta atual, as dos materiais e as mais usadas no site. */
function coresCandidatas(brand: BrandProfile, materiais: Material[], atual: Paleta): string[] {
  const todas = [
    atual.primaria, atual.secundaria, atual.destaque,
    ...materiais.flatMap((m) => m.cores.map((c) => c.hex)),
    brand.paleta.primaria, brand.paleta.secundaria, brand.paleta.destaque,
    // Marca guardada numa pauta antiga pode vir sem `todas`.
    ...(brand.paleta.todas ?? []).map((c) => c.hex).filter((h) => !isNeutral(h)),
  ].map((h) => h.toLowerCase());
  return [...new Set(todas)].slice(0, 10);
}

/**
 * Resumo do negócio que orienta os posts. A análise com IA sai sozinha (a partir da etapa dos materiais)
 * e sai de novo só quando site, respostas, público ou materiais mudam. O founder corrige os campos e,
 * ao gerar, o que está na tela vira o contexto confirmado: não há botão de analisar nem de confirmar.
 */
export function useResumoNegocio({ entrada, revisao, chaveEntrada, pendente, ativo, onAnalisado, preparado }: {
  entrada: EntradaEntendimento | null;
  revisao: number;
  chaveEntrada: string;
  /** Material ainda sendo lido: a análise espera por ele. */
  pendente: boolean;
  /** Liga a análise automática. */
  ativo: boolean;
  onAnalisado?: (c: ContextoConfirmado) => void;
  /** Demo de jurado: o resumo já vem pronto e nunca chama /api/contexto. As edições continuam valendo. */
  preparado?: Entendimento;
}) {
  const [salvo, setSalvo] = useState<RascunhoContexto | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  // Última chave analisada (deu certo ou não), para não repetir uma chamada paga à toa.
  const [analisadaPara, setAnalisadaPara] = useState("");
  const controller = useRef<AbortController | null>(null);
  const dominio = entrada?.brand.dominio ?? "";

  function novo(): RascunhoContexto | null {
    return entrada ? { empresa: dominio, chave: chaveEntrada, entendimento: preparado ?? resumoManual(entrada), edicoes: {}, paleta: null } : null;
  }
  function base(prev: RascunhoContexto | null) {
    return prev?.empresa === dominio ? prev : novo();
  }
  // Fonte mudou e a análise nova ainda não voltou: parte do manual e mantém só o que o founder escreveu.
  function derivar(r: RascunhoContexto): Entendimento {
    return preparado || r.chave === chaveEntrada ? r.entendimento : { ...resumoManual(entrada!), ...r.edicoes, evidencias: [], fonte: "manual" };
  }
  const atual = base(salvo);
  const draft = atual ? derivar(atual) : null;
  const automatica = entrada ? paletaAutomatica(entrada.brand, entrada.materiais) : null;
  const paleta = atual?.paleta ?? automatica;
  const mostrarArroba = atual?.mostrarArroba ?? false;
  const tipoConta = atual?.tipoConta ?? {};
  const origemCor = paleta ? origemDaCor({ paleta, materiais: entrada?.materiais ?? [], escolhida: !!atual?.paleta, confirmou: !!atual?.corConfirmada }) : "estimada";

  function montar(ent?: Entendimento): ContextoConfirmado | string {
    if (!entrada || !draft || !paleta) return "Sem site lido, não há contexto para confirmar.";
    const e = ent ?? draft;
    const b = entrada.brand;
    const negocio = (e.negocio.trim() || b.description?.trim() || b.title?.trim() || b.nome).slice(0, 1200);
    const mudouCor = PAPEIS.some(({ id }) => paleta[id].toLowerCase() !== b.paleta[id].toLowerCase());
    const c = contextoConfirmadoSchema.safeParse({ versao: 1, empresa: dominio, revisao, entendimento: { ...e, negocio }, materiais: entrada.materiais, ...(mudouCor ? { paleta } : {}), ...(mostrarArroba ? { mostrar_arroba: true } : {}), ...(Object.keys(tipoConta).length ? { tipo_conta: tipoConta } : {}), origem_cor: origemCor });
    return c.success ? c.data : c.error.issues[0]?.message || "Revise o contexto antes de gerar.";
  }

  async function analisar() {
    if (!entrada || !atual || !draft || preparado) return;
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    const chave = chaveEntrada;
    const editou = Object.keys(atual.edicoes).length > 0;
    setOcupado(true);
    setErro("");
    setAnalisadaPara(chave);
    const timer = setTimeout(() => ctrl.abort(), 55_000);
    try {
      const res = await fetch("/api/contexto", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...entrada, ...(editou ? { descricaoManual: draft.negocio, publico: draft.publico } : {}) }),
        signal: ctrl.signal,
      });
      const data = await res.json();
      // Créditos do piloto (Rodada 11): sem crédito, o aviso com o contato no lugar do erro.
      const credito = erroDeCredito(res.status, data);
      if (credito) {
        avisarSemCreditos();
        throw new Error(credito);
      }
      if (!res.ok) throw new Error(data.erro || "Não consegui analisar agora.");
      avisarCreditosMudaram();
      if (ctrl.signal.aborted) return;
      const ia = entendimentoSchema.parse(data.entendimento);
      // O que o founder corrigiu enquanto a IA pensava continua valendo.
      const edicoes = base(salvo)?.edicoes ?? {};
      const final = { ...ia, ...edicoes };
      setSalvo((prev) => {
        const b = base(prev)!;
        return { ...b, chave, entendimento: { ...ia, ...b.edicoes } };
      });
      const c = montar(final);
      if (typeof c !== "string") onAnalisado?.(c);
    } catch (e) {
      if (!ctrl.signal.aborted) setErro(e instanceof Error ? e.message : "Não consegui analisar agora.");
    } finally {
      clearTimeout(timer);
      if (controller.current === ctrl) setOcupado(false);
    }
  }

  useEffect(() => {
    if (preparado || !ativo || !entrada || pendente || analisadaPara === chaveEntrada) return;
    // Espera um instante: quem volta e muda o público não dispara uma análise por letra.
    const t = setTimeout(() => void analisar(), 900);
    return () => clearTimeout(t);
    // `analisar` muda a cada render; a chave resume tudo o que a análise lê.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativo, pendente, chaveEntrada, analisadaPara, !!entrada]);

  useEffect(() => () => controller.current?.abort(), []);

  function editar(update: Edicoes) {
    setSalvo((prev) => {
      const b = base(prev)!;
      return { ...b, chave: chaveEntrada, entendimento: { ...derivar(b), ...update, evidencias: [] }, edicoes: { ...b.edicoes, ...update } };
    });
  }

  function escolherCor(papel: keyof Paleta, hex: string) {
    setSalvo((prev) => {
      const b = base(prev)!;
      return { ...b, chave: b.chave, paleta: { ...(b.paleta ?? automatica!), [papel]: hex } };
    });
  }

  function confirmarCor() {
    setSalvo((prev) => ({ ...base(prev)!, corConfirmada: true }));
  }

  function escolherArroba(mostrar: boolean) {
    setSalvo((prev) => ({ ...base(prev)!, mostrarArroba: mostrar }));
  }

  function escolherTipoConta(rede: "instagram" | "tiktok", tipo: TipoConta) {
    setSalvo((prev) => {
      const b = base(prev)!;
      return { ...b, tipoConta: { ...b.tipoConta, [rede]: tipo } };
    });
  }

  return {
    entrada,
    draft,
    paleta,
    mostrarArroba,
    tipoConta,
    origemCor,
    confirmarCor,
    escolherArroba,
    escolherTipoConta,
    /** De onde vieram as cores, para explicar na tela. */
    origemPaleta: atual?.paleta ? ("escolhida" as const) : entrada?.materiais.some((m) => m.origem === "logo" && m.cores.length) ? ("logo" as const) : ("site" as const),
    candidatas: entrada && paleta ? coresCandidatas(entrada.brand, entrada.materiais, paleta) : [],
    ocupado,
    erro,
    /** Já existe análise para o que está na tela (ou ela nem é possível, sem site). */
    pronto: !entrada || (!ocupado && !pendente && (!!preparado || analisadaPara === chaveEntrada)),
    analisar,
    editar,
    escolherCor,
    montar,
  };
}
export type ControleResumo = ReturnType<typeof useResumoNegocio>;

/** `leitura` (demo de jurado): cada resposta vira uma caixa de ler, com grifos e um "editar" discreto. */
export function ResumoNegocio({ controle, leitura = null }: { controle: ControleResumo; leitura?: { grifos: string[] } | null }) {
  const id = useId();
  const { draft, entrada, paleta, ocupado, erro } = controle;
  const [trocarCores, setTrocarCores] = useState(false);
  if (!draft || !entrada || !paleta) return null;
  const pensando = ocupado && draft.fonte !== "ia";

  return (
    <section id="contexto-empresa" aria-labelledby={`${id}-titulo`} aria-busy={ocupado} className="min-w-0 scroll-mt-24">
      <h2 id={`${id}-titulo`} className="font-display text-lg font-semibold tracking-[-0.01em]">Seu negócio</h2>
      <p role="status" aria-live="polite" className="mt-1 text-sm text-tinta-3">
        {pensando ? (
          <>Juntando o site, suas respostas e os materiais… <span className="inline-block animate-pisca text-pauta">▍</span></>
        ) : draft.fonte === "ia" ? (
          "Resumo feito pela IA com o que você trouxe. Mude o que estiver errado."
        ) : (
          "Ponto de partida com o que você contou. Mude o que estiver errado."
        )}
      </p>

      {pensando ? (
        <div className="mt-4 space-y-3" aria-hidden>
          {[3, 1, 1].map((linhas, i) => (
            <div key={i} className="animate-pulse rounded-2xl bg-papel" style={{ height: `${linhas * 1.5 + 1.5}rem` }} />
          ))}
        </div>
      ) : leitura ? (
        <div className="mt-4 space-y-3">
          <div className="text-sm">
            <p>O que a empresa faz</p>
            <CaixaLeitura
              className="mt-1"
              texto={draft.negocio}
              grifos={leitura.grifos}
              editor={
                <label className="block">
                  <span className="sr-only">O que a empresa faz</span>
                  <textarea className={`mt-1 ${CAMPO_CONTEXTO}`} rows={3} maxLength={1200} value={draft.negocio} onChange={(e) => controle.editar({ negocio: e.target.value })} />
                </label>
              }
            />
          </div>
          {/* Mercado e categoria já aparecem na linha de cima ("NOZ · SaaS B2B"); aqui ficam só os textos para ler. */}
          <div className="text-sm">
            <p>Público</p>
            <CaixaLeitura
              className="mt-1"
              texto={draft.publico}
              grifos={leitura.grifos}
              editor={
                <label className="block">
                  <span className="sr-only">Público</span>
                  <input className={`mt-1 ${CAMPO_CONTEXTO}`} maxLength={300} value={draft.publico} onChange={(e) => controle.editar({ publico: e.target.value })} />
                </label>
              }
            />
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <label className="block text-sm">
            O que a empresa faz
            <textarea className={`mt-1 ${CAMPO_CONTEXTO}`} rows={3} maxLength={1200} value={draft.negocio} onChange={(e) => controle.editar({ negocio: e.target.value })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Mercado ou segmento
              <input className={`mt-1 ${CAMPO_CONTEXTO}`} maxLength={200} value={draft.segmento} onChange={(e) => controle.editar({ segmento: e.target.value })} placeholder="Ex.: preparação para avaliações de inglês" />
            </label>
            <label className="block text-sm">
              Categoria de referência
              <select className={`mt-1 ${CAMPO_CONTEXTO}`} value={draft.nicho} onChange={(e) => controle.editar({ nicho: e.target.value as Entendimento["nicho"] })}>
                <option value="outro">Outro / ainda não definido</option>
                {nichosPorGrupo().map((g) => (
                  <optgroup key={g.id} label={g.nome}>
                    {g.nichos.map((n) => (
                      <option key={n.id} value={n.id}>{n.nome}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            Público
            <input className={`mt-1 ${CAMPO_CONTEXTO}`} maxLength={300} value={draft.publico} onChange={(e) => controle.editar({ publico: e.target.value })} />
          </label>
        </div>
      )}

      {/* No máximo duas perguntas, opcionais: o resto fica para a entrevista da semana. */}
      {!pensando && draft.fonte === "ia" && draft.duvidas.length > 0 && (
        <div className="mt-3 rounded-2xl bg-papel px-4 py-3 text-sm text-tinta-2">
          <p className="font-medium text-tinta">Se quiser, conte depois (não precisa agora):</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {draft.duvidas.slice(0, 2).map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      {draft.evidencias.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="min-h-10 cursor-pointer py-2 text-tinta-2 underline decoration-tinta/30 underline-offset-4">De onde a IA tirou isso</summary>
          {draft.evidencias.map((e, i) => (
            <p key={i} className="mt-2 break-words">
              <strong>{entrada.materiais.find((m) => m.id === e.fonte)?.nome ?? e.fonte}:</strong> {e.trecho}
            </p>
          ))}
        </details>
      )}
      {erro && erro.includes(MSG_SEM_CREDITOS) ? (
        <div className="mt-3 space-y-2">
          <AvisoSemCreditos />
          <p className="text-sm text-tinta-3">Dá para seguir com o resumo acima.</p>
        </div>
      ) : erro ? (
        <p className="mt-3 text-sm text-tinta-3">A análise da IA não saiu agora ({erro.replace(/\.$/, "")}). Dá para seguir com o resumo acima.</p>
      ) : null}

      <div className="mt-5 border-t border-tinta/10 pt-4">
        {controle.origemCor === "estimada" ? (
          <CartaoDaCor
            paleta={paleta}
            de={controle.origemPaleta === "logo" ? "logo" : "site"}
            aberto={trocarCores}
            onSim={controle.confirmarCor}
            onTrocar={() => setTrocarCores((v) => !v)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex" aria-hidden>
              {PAPEIS.map(({ id: k }) => (
                <span key={k} className="-ml-1.5 h-7 w-7 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(22,19,15,.08)] first:ml-0" style={{ background: paleta[k] }} />
              ))}
            </span>
            <p className="text-sm text-tinta-2">
              <strong className="text-tinta">Cores dos posts</strong>{" "}
              {controle.origemPaleta === "logo" ? "tiradas da sua logo" : controle.origemPaleta === "escolhida" ? "escolhidas por você" : controle.origemCor === "confirmada" ? "com a cor da marca confirmada por você" : "tiradas do seu site"}.{" "}
              <button type="button" aria-expanded={trocarCores} onClick={() => setTrocarCores((v) => !v)} className="inline-flex min-h-11 items-center px-1 align-middle underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta">
                {trocarCores ? "fechar" : "trocar"}
              </button>
            </p>
          </div>
        )}
        {trocarCores && (
          <div className="mt-4 space-y-3">
            <CampoHex onUsar={(hex) => controle.escolherCor("primaria", hex)} />
            {PAPEIS.map(({ id: k, nome }) => (
              <fieldset key={k} className="flex flex-wrap items-center gap-2">
                <legend className="mb-1.5 w-full text-sm text-tinta-2">{nome}</legend>
                {controle.candidatas.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-pressed={paleta[k] === hex}
                    aria-label={`${nome}: ${hex}`}
                    onClick={() => controle.escolherCor(k, hex)}
                    className={`tocavel h-9 w-9 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${paleta[k] === hex ? "border-tinta" : "border-white shadow-[0_0_0_1px_rgba(22,19,15,.12)]"}`}
                    style={{ background: hex }}
                  />
                ))}
              </fieldset>
            ))}
          </div>
        )}
      </div>

      <ArrobaETipoConta
        brand={entrada.brand}
        paleta={paleta}
        mostrarArroba={controle.mostrarArroba}
        onArroba={controle.escolherArroba}
        tipoConta={controle.tipoConta}
        onTipoConta={controle.escolherTipoConta}
      />
    </section>
  );
}
