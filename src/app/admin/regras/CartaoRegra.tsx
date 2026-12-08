"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { LIMITE_FRASE_NOTA, LIMITE_PERGUNTA, LIMITE_PRINCIPIO, type Validacao } from "@/lib/regras-motor/contrato";
import {
  acoesDoEstado,
  agruparOrigem,
  descreverAlcance,
  quando,
  rotuloCriterio,
  rotuloFormato,
  ROTULO_BALDE,
  type ErroRegras,
  type NotaDeOrigem,
  type PedidoDecisao,
  type RegraDaTela,
} from "@/lib/client/regras-motor";

const MIN_PRINCIPIO = 20;
const MIN_PERGUNTA = 10;
/** Quantas notas de origem aparecem de cara; as outras ficam numa sanfona. */
const NOTAS_A_VISTA = 2;

const BOTAO =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full bg-pauta-escura px-6 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_2 =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const CAMPO =
  "mt-1.5 w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed placeholder:text-tinta-3 focus:border-tinta";

const DECISAO_EM: Record<RegraDaTela["estado"], string> = {
  proposta: "Decidida",
  aprovada: "Aprovada",
  ligada: "Aprovada",
  reprovada_na_prova: "Aprovada",
  recusada: "Recusada",
  desligada: "Desligada",
};
const VENCEDOR = { com: "Ganhou o post com a regra", sem: "Ganhou o post sem a regra", empate: "Empate" } as const;
const CERTEZA = { baixa: "baixa", media: "média", alta: "alta" } as const;

type Modo = "ver" | "editar" | "recusar" | "desligar";

export function CartaoRegra({ regra, onDecidir }: { regra: RegraDaTela; onDecidir: (p: PedidoDecisao) => Promise<ErroRegras | null> }) {
  const [modo, setModo] = useState<Modo>("ver");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<ErroRegras | null>(null);
  const acoes = acoesDoEstado(regra.estado);
  const segurar = regra.validacao?.parecer === "segurar";
  const titulo = `regra-${regra.id}`;
  const botoes = useRef<HTMLDivElement>(null);

  async function enviar(parte: Omit<PedidoDecisao, "id">) {
    setEnviando(true);
    setErro(null);
    setErro(await onDecidir({ id: regra.id, ...parte }));
    setEnviando(false);
  }
  function voltar() {
    setModo("ver");
    setErro(null);
    requestAnimationFrame(() => botoes.current?.querySelector("button")?.focus());
  }

  const alcance = descreverAlcance(regra.alcance);
  const notas = agruparOrigem(regra.origem);
  const datas = [
    `Proposta em ${quando(regra.criada_em)}`,
    regra.decidida_em ? `${DECISAO_EM[regra.estado]} em ${quando(regra.decidida_em)}` : "",
    regra.ligada_em ? `Ligada em ${quando(regra.ligada_em)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article aria-labelledby={titulo} className="border border-tinta/15 bg-white p-4 sm:p-6">
      {segurar && regra.validacao && (
        <div role="note" className="mb-5 border border-pauta/40 bg-pauta/5 px-4 py-3 text-sm">
          <p className="font-semibold text-pauta-escura">A validação recomenda segurar esta regra</p>
          <p className="mt-1 text-tinta-2">{regra.validacao.motivo}</p>
        </div>
      )}

      <h2 id={titulo} className="text-pretty break-words font-serif text-2xl leading-snug text-tinta">
        {regra.principio}
      </h2>

      <dl className="mt-5 space-y-4">
        <Campo rotulo="Onde vale">
          <p>Etapas: {alcance.etapas}.</p>
          <p className="text-tinta-2">Formatos: {alcance.formatos}.</p>
        </Campo>

        <Campo rotulo="De onde veio">
          <ul className="space-y-3">
            {notas.slice(0, NOTAS_A_VISTA).map((n) => (
              <NotaOrigem key={n.nota_id} nota={n} />
            ))}
          </ul>
          {notas.length > NOTAS_A_VISTA && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer text-tinta-2 hover:text-pauta">Mais {notas.length - NOTAS_A_VISTA} {notas.length - NOTAS_A_VISTA === 1 ? "nota" : "notas"}</summary>
              <ul className="space-y-3">
                {notas.slice(NOTAS_A_VISTA).map((n) => (
                  <NotaOrigem key={n.nota_id} nota={n} />
                ))}
              </ul>
            </details>
          )}
        </Campo>

        {regra.pergunta && (
          <Campo rotulo="Pergunta do avaliador">
            <p>{regra.pergunta.texto}</p>
            <p className="text-tinta-2">
              Mede: {rotuloCriterio(regra.pergunta.criterio)}. {regra.pergunta.ruim_se_sim ? "Responder sim tira ponto do post." : "Responder não tira ponto do post."}
            </p>
          </Campo>
        )}

        <Campo rotulo="Trava de regra sob medida">
          {regra.sob_medida.passou ? (
            <p>Passou. A regra é geral: não traz trecho do post, marca, nicho nem pessoa.</p>
          ) : (
            <>
              <p className="font-semibold text-pauta-escura">Não passou. A regra parece feita sob medida para um post.</p>
              <ul className="mt-1 space-y-1 text-tinta-2">
                {regra.sob_medida.achados.map((a, i) => (
                  <li key={i}>
                    “{a.trecho}” {a.de_onde && <span className="text-tinta-3">({a.de_onde})</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Campo>

        <Campo rotulo="Validação">
          {regra.validacao ? <ValidacaoDaRegra v={regra.validacao} /> : <p className="text-tinta-2">Ainda sem validação.</p>}
        </Campo>

        {regra.prova ? (
          <Campo rotulo="Prova curta">
            <p>
              <b className={regra.prova.resultado === "liga" ? "text-aprovado" : "text-pauta-escura"}>{regra.prova.resultado === "liga" ? "Ligou." : "Reprovou."}</b>{" "}
              {regra.prova.resultado === "liga" ? "O post com a regra ganhou ou empatou em todos os pares." : "O post com a regra perdeu em pelo menos um par."}
              {quando(regra.prova.em) && <span className="text-tinta-3"> {quando(regra.prova.em)}</span>}
            </p>
            <ul className="mt-2 space-y-3">
              {regra.prova.pares.map((p, i) => (
                <li key={i}>
                  <p>
                    <span className="font-semibold">{p.pauta}</span> <span className="text-tinta-3">· {rotuloFormato(p.formato)}</span>
                  </p>
                  <p className="text-tinta-2">
                    <b className={p.vencedor === "sem" ? "text-pauta-escura" : "text-tinta"}>{VENCEDOR[p.vencedor]}</b>
                    {p.certeza ? ` (certeza ${CERTEZA[p.certeza]})` : ""}. {p.porque}
                  </p>
                </li>
              ))}
            </ul>
          </Campo>
        ) : (
          regra.estado === "aprovada" && (
            <Campo rotulo="Prova curta">
              <p>Esperando a prova curta. A equipe roda a prova e, se o post com a regra não perder, ela liga sozinha.</p>
            </Campo>
          )
        )}

        {regra.comentario_bruno && (
          <Campo rotulo="Seu recado">
            <p>{regra.comentario_bruno}</p>
          </Campo>
        )}
      </dl>

      <p className="retranca mt-5 text-tinta-3">{datas}</p>

      {acoes.length > 0 && modo === "ver" && (
        <div ref={botoes} className="mt-6 flex flex-wrap gap-2 border-t border-tinta/10 pt-5">
          {acoes.includes("aprovar") && (
            <button type="button" disabled={enviando} onClick={() => void enviar({ acao: "aprovar" })} className={BOTAO}>
              {enviando ? "Salvando..." : "Aprovar"}
            </button>
          )}
          {acoes.includes("editar_e_aprovar") && (
            <button type="button" disabled={enviando} onClick={() => setModo("editar")} className={BOTAO_2}>
              Editar e aprovar
            </button>
          )}
          {acoes.includes("recusar") && (
            <button type="button" disabled={enviando} onClick={() => setModo("recusar")} className={BOTAO_2}>
              Recusar
            </button>
          )}
          {acoes.includes("desligar") && (
            <button type="button" disabled={enviando} onClick={() => setModo("desligar")} className={BOTAO_2}>
              Desligar
            </button>
          )}
        </div>
      )}

      {modo === "editar" && <FormularioEdicao regra={regra} enviando={enviando} onEnviar={(p) => void enviar(p)} onCancelar={voltar} />}
      {modo === "recusar" && (
        <FormularioRecado
          pergunta="Quer dizer por quê? (opcional)"
          dica="Seu recado ajuda a equipe a entender o que não serve."
          confirmar="Recusar esta regra"
          enviando={enviando}
          onEnviar={(comentario) => void enviar({ acao: "recusar", comentario })}
          onCancelar={voltar}
        />
      )}
      {modo === "desligar" && (
        <FormularioRecado
          aviso="Desligar esta regra? O motor deixa de usá-la em até 1 minuto, em todas as contas."
          pergunta="Quer dizer por quê? (opcional)"
          confirmar="Desligar esta regra"
          enviando={enviando}
          onEnviar={(comentario) => void enviar({ acao: "desligar", comentario })}
          onCancelar={voltar}
        />
      )}

      {erro && (
        <div role="alert" className="mt-4 border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">
          <p>{erro.message}</p>
          {erro.achados.length > 0 && (
            <ul className="mt-1 space-y-1">
              {erro.achados.map((a, i) => (
                <li key={i}>
                  “{a.trecho}” {a.de_onde && <span className="text-tinta-3">({a.de_onde})</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
      <dt className="retranca pt-0.5 text-tinta-3">{rotulo}</dt>
      <dd className="min-w-0 break-words text-sm leading-relaxed text-tinta">{children}</dd>
    </div>
  );
}

function NotaOrigem({ nota }: { nota: NotaDeOrigem }) {
  const cabeca = [nota.nicho, nota.formato ? rotuloFormato(nota.formato) : "", nota.balde ? `você marcou: ${ROTULO_BALDE[nota.balde]}` : ""].filter(Boolean).join(" · ");
  return (
    <li>
      {cabeca && <p className="text-tinta-3">{cabeca}</p>}
      {nota.geral && <p>“{nota.geral}”</p>}
      {nota.laminas.map((l) => (
        <p key={l.n}>
          <span className="text-tinta-3">Lâmina {l.n}:</span> “{l.frase}”
        </p>
      ))}
    </li>
  );
}

/** O que a validação da Prisma achou, em frases que o Bruno entende; só o que foi medido. */
export function linhasDaValidacao(v: Validacao): string[] {
  const linhas: string[] = [];
  if (v.duplicata_de) linhas.push("Diz quase o mesmo que uma regra que o motor já tem.");
  for (const c of v.conflitos) linhas.push(`Pode contradizer outra regra: ${c.porque}`);
  if (v.pergunta_no_gabarito) linhas.push(`A pergunta acertou o seu lado em ${v.pergunta_no_gabarito.acertos} de ${v.pergunta_no_gabarito.total} posts que você já avaliou.`);
  if (v.quebra_aprovados.length) linhas.push(`Reprovaria ${v.quebra_aprovados.length} ${v.quebra_aprovados.length === 1 ? "post que você aprovou" : "posts que você aprovou"}.`);
  if (v.falso_positivo_acervo) linhas.push(`Reprovaria ${v.falso_positivo_acervo.reprovados} de ${v.falso_positivo_acervo.total} textos escritos por gente, que não deveriam cair.`);
  return linhas;
}

function ValidacaoDaRegra({ v }: { v: Validacao }) {
  const linhas = linhasDaValidacao(v);
  const segurar = v.parecer === "segurar";
  return (
    <>
      <p>
        <b className={segurar ? "text-pauta-escura" : "text-aprovado"}>{segurar ? "Segurar." : "Seguir."}</b> {segurar ? "Veja o aviso no topo do cartão." : v.motivo}
      </p>
      {linhas.length > 0 && (
        <ul className="mt-1 space-y-1 text-tinta-2">
          {linhas.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Contador({ n, limite, minimo }: { n: number; limite: number; minimo: number }) {
  const curto = n < minimo;
  return (
    <p className={`mt-1 text-xs tabular-nums ${curto ? "text-pauta-escura" : "text-tinta-3"}`}>
      {n} de {limite} caracteres{curto ? `. Precisa de pelo menos ${minimo}.` : ""}
    </p>
  );
}

function FormularioEdicao({ regra, enviando, onEnviar, onCancelar }: { regra: RegraDaTela; enviando: boolean; onEnviar: (p: Omit<PedidoDecisao, "id">) => void; onCancelar: () => void }) {
  const [principio, setPrincipio] = useState(regra.principio);
  const [pergunta, setPergunta] = useState(regra.pergunta?.texto ?? "");
  const [simEDefeito, setSimEDefeito] = useState(regra.pergunta?.ruim_se_sim ?? false);
  const [tirar, setTirar] = useState(false);
  const [recado, setRecado] = useState("");
  const comPergunta = !!regra.pergunta && !tirar;
  const valido = principio.trim().length >= MIN_PRINCIPIO && (!comPergunta || pergunta.trim().length >= MIN_PERGUNTA);

  return (
    <form
      className="mt-6 space-y-5 border-t border-tinta/10 pt-5"
      aria-label="Editar e aprovar"
      onKeyDown={(e) => e.key === "Escape" && onCancelar()}
      onSubmit={(e) => {
        e.preventDefault();
        if (!valido || enviando) return;
        onEnviar({
          acao: "editar_e_aprovar",
          principio: principio.trim(),
          ...(regra.pergunta ? { pergunta: tirar ? null : { ...regra.pergunta, texto: pergunta.trim(), ruim_se_sim: simEDefeito } } : {}),
          ...(recado.trim() ? { comentario: recado.trim() } : {}),
        });
      }}
    >
      <div>
        <label htmlFor={`principio-${regra.id}`} className="text-sm font-semibold">
          A regra que o motor vai seguir
        </label>
        <textarea id={`principio-${regra.id}`} name="principio" autoComplete="off" autoFocus rows={4} maxLength={LIMITE_PRINCIPIO} value={principio} onChange={(e) => setPrincipio(e.target.value)} className={CAMPO} />
        <Contador n={principio.trim().length} limite={LIMITE_PRINCIPIO} minimo={MIN_PRINCIPIO} />
      </div>

      {regra.pergunta && (
        <div className="space-y-3">
          {!tirar && (
            <>
              <div>
                <label htmlFor={`pergunta-${regra.id}`} className="text-sm font-semibold">
                  Pergunta do avaliador
                </label>
                <textarea id={`pergunta-${regra.id}`} name="pergunta" autoComplete="off" rows={3} maxLength={LIMITE_PERGUNTA} value={pergunta} onChange={(e) => setPergunta(e.target.value)} className={CAMPO} />
                <Contador n={pergunta.trim().length} limite={LIMITE_PERGUNTA} minimo={MIN_PERGUNTA} />
              </div>
              <fieldset>
                <legend className="text-sm font-semibold">Quando o avaliador responde sim</legend>
                <div className="mt-1.5 space-y-1">
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input className="h-5 w-5 shrink-0 accent-tinta" type="radio" name={`sim-${regra.id}`} checked={!simEDefeito} onChange={() => setSimEDefeito(false)} />
                    Sim é a resposta certa. Não tira ponto do post.
                  </label>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input className="h-5 w-5 shrink-0 accent-tinta" type="radio" name={`sim-${regra.id}`} checked={simEDefeito} onChange={() => setSimEDefeito(true)} />
                    Sim é o defeito. Tira ponto do post.
                  </label>
                </div>
              </fieldset>
            </>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input className="h-5 w-5 shrink-0 accent-tinta" type="checkbox" checked={tirar} onChange={(e) => setTirar(e.target.checked)} />
            Aprovar só a regra, sem a pergunta do avaliador
          </label>
        </div>
      )}

      <div>
        <label htmlFor={`recado-${regra.id}`} className="text-sm font-semibold">
          Recado <span className="font-normal text-tinta-3">(opcional)</span>
        </label>
        <textarea id={`recado-${regra.id}`} name="recado" autoComplete="off" rows={2} maxLength={LIMITE_FRASE_NOTA} value={recado} onChange={(e) => setRecado(e.target.value)} className={CAMPO} />
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!valido || enviando} className={BOTAO}>
          {enviando ? "Salvando..." : "Aprovar com esta edição"}
        </button>
        <button type="button" onClick={onCancelar} disabled={enviando} className={BOTAO_2}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function FormularioRecado({
  aviso,
  pergunta,
  dica,
  confirmar,
  enviando,
  onEnviar,
  onCancelar,
}: {
  aviso?: string;
  pergunta: string;
  dica?: string;
  confirmar: string;
  enviando: boolean;
  onEnviar: (comentario?: string) => void;
  onCancelar: () => void;
}) {
  const [recado, setRecado] = useState("");
  const id = useId();
  return (
    <form
      className="mt-6 space-y-4 border-t border-tinta/10 pt-5"
      aria-label={confirmar}
      onKeyDown={(e) => e.key === "Escape" && onCancelar()}
      onSubmit={(e) => {
        e.preventDefault();
        if (!enviando) onEnviar(recado.trim() || undefined);
      }}
    >
      {aviso && <p className="text-sm font-semibold">{aviso}</p>}
      <div>
        <label htmlFor={id} className="text-sm font-semibold">
          {pergunta}
        </label>
        <textarea id={id} name="recado" autoComplete="off" autoFocus rows={3} maxLength={LIMITE_FRASE_NOTA} value={recado} onChange={(e) => setRecado(e.target.value)} className={CAMPO} />
        {dica && <p className="mt-1 text-xs text-tinta-3">{dica}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={enviando} className={BOTAO}>
          {enviando ? "Salvando..." : confirmar}
        </button>
        <button type="button" onClick={onCancelar} disabled={enviando} className={BOTAO_2}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
