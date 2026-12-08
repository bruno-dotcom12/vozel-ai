"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  avisoDoNome,
  CAMPOS_VAZIOS,
  camposDaFala,
  errosDaFala,
  falaDosCampos,
  idDaFala,
  LIMITES_FALA,
  MAX_FALAS,
  mensagemDeFalas,
  type CamposFala,
} from "@/lib/client/falas";
import type { FalaReal } from "@/lib/motor/contrato";

/** Uma história que o founder já contou (item da memória) a que uma frase pode ser ligada. */
export type HistoriaDaMemoria = { id: string; texto: string };

const CAMPO =
  "h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const AREA =
  "block w-full resize-y rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors [field-sizing:content] placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const AJUDA = "mt-1 text-[0.8125rem] leading-snug text-tinta-3";
const LINK =
  "inline-flex min-h-11 items-center px-3 text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-40";
const BOTAO =
  "tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30";
const BOTAO_CLARO =
  "tocavel inline-flex h-11 items-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-40";

/** A frase de por que pedimos isso, igual no onboarding, em Sobre você e na aprovação. */
export const PORQUE_DAS_FALAS = "O post não inventa o que um cliente disse. Com uma frase de verdade, ele fica mais vivo.";
export const AVISO_DA_FALA = "A frase só volta em posts que contam essa mesma história.";

const corta = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);

/**
 * O formulário de uma frase: de que história é, o que a pessoa disse do jeito que disse, quem disse, se pode citar o nome e,
 * se quiser, a qual história já contada ela pertence. Quem usa decide o que acontece ao guardar (`onSalvar` pode demorar).
 */
export function FormularioFala({
  inicial = CAMPOS_VAZIOS,
  historias = [],
  rotuloSalvar = "Guardar a frase",
  ocupado = false,
  erro = "",
  onSalvar,
  onCancelar,
  titulo = "Uma frase que um cliente já disse",
  nivel = "h4",
  semTitulo = false,
}: {
  inicial?: CamposFala;
  historias?: HistoriaDaMemoria[];
  rotuloSalvar?: string;
  ocupado?: boolean;
  erro?: string;
  onSalvar: (c: CamposFala) => void;
  onCancelar?: () => void;
  titulo?: string;
  nivel?: "h3" | "h4";
  /** O título já está na página em volta (a seção do onboarding). */
  semTitulo?: boolean;
}) {
  const id = useId();
  const [c, setC] = useState<CamposFala>(inicial);
  const [tentou, setTentou] = useState(false);
  const primeiro = useRef<HTMLTextAreaElement>(null);
  const erros = tentou ? errosDaFala(c) : {};
  const avisoNome = avisoDoNome(c);
  const Titulo = nivel;
  // A história ligada pode ter saído da lista (apagada ou desativada): mostra assim mesmo, para não trocar sem o founder ver.
  const ligadaForaDaLista = !!c.memoria_id && !historias.some((h) => h.id === c.memoria_id);

  useEffect(() => {
    primeiro.current?.focus();
  }, []);

  const mudar = (m: Partial<CamposFala>) => setC((atual) => ({ ...atual, ...m }));
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setTentou(true);
    const faltas = errosDaFala(c);
    if (Object.keys(faltas).length) {
      const primeiroErro = (["caso", "fala", "quem", "nome"] as const).find((k) => faltas[k]);
      if (primeiroErro) document.getElementById(`${id}-${primeiroErro}`)?.focus();
      return;
    }
    onSalvar(c);
  }
  const erroDe = (k: "caso" | "fala" | "quem" | "nome") =>
    erros[k] ? (
      <p id={`${id}-${k}-erro`} role="alert" className="mt-1 text-sm text-pauta-escura">
        {erros[k]}
      </p>
    ) : null;
  const liga = (k: "caso" | "fala" | "quem" | "nome") => ({
    "aria-invalid": erros[k] ? true : undefined,
    "aria-describedby": [`${id}-${k}-ajuda`, erros[k] ? `${id}-${k}-erro` : ""].filter(Boolean).join(" "),
  });

  return (
    <form onSubmit={enviar} noValidate aria-label={titulo} className="space-y-4">
      {!semTitulo && (
        <Titulo className="font-display text-lg font-semibold tracking-[-0.01em]">{titulo}</Titulo>
      )}
      <div>
        <label htmlFor={`${id}-caso`} className="text-sm font-medium text-tinta-2">
          De que história é esta frase?
        </label>
        <textarea
          ref={primeiro}
          id={`${id}-caso`}
          value={c.caso}
          onChange={(e) => mudar({ caso: e.target.value })}
          maxLength={LIMITES_FALA.caso}
          rows={2}
          className={`${AREA} mt-1`}
          {...liga("caso")}
        />
        <p id={`${id}-caso-ajuda`} className={AJUDA}>
          Conte em uma linha, como: a cliente que achou que o aparelho tinha acabado.
        </p>
        {erroDe("caso")}
      </div>

      <div>
        <label htmlFor={`${id}-fala`} className="text-sm font-medium text-tinta-2">
          O que a pessoa disse, do jeito que disse
        </label>
        <textarea
          id={`${id}-fala`}
          value={c.fala}
          onChange={(e) => mudar({ fala: e.target.value })}
          maxLength={LIMITES_FALA.fala}
          rows={3}
          className={`${AREA} mt-1 min-h-[6rem]`}
          {...liga("fala")}
        />
        <p id={`${id}-fala-ajuda`} className={AJUDA}>
          Copie as palavras dela, sem arrumar. Quanto mais específica, melhor: o detalhe que só ela diria. Só frase que você ouviu de verdade vai entre aspas num post.
        </p>
        <p className="mt-1 text-xs tabular-nums text-tinta-3" aria-live="polite">{`${c.fala.length} de ${LIMITES_FALA.fala}`}</p>
        {erroDe("fala")}
      </div>

      <div>
        <label htmlFor={`${id}-quem`} className="text-sm font-medium text-tinta-2">
          Quem disse?
        </label>
        <input
          id={`${id}-quem`}
          value={c.quem}
          onChange={(e) => mudar({ quem: e.target.value })}
          maxLength={LIMITES_FALA.quem}
          autoComplete="off"
          className={`${CAMPO} mt-1`}
          {...liga("quem")}
        />
        <p id={`${id}-quem-ajuda`} className={AJUDA}>
          Uma cliente, o gestor, um paciente. Sem o nome.
        </p>
        {erroDe("quem")}
      </div>

      <div className="rounded-2xl bg-papel px-4 py-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-tinta">
          <input
            type="checkbox"
            checked={c.pode_citar_nome}
            onChange={(e) => mudar({ pode_citar_nome: e.target.checked })}
            className="h-5 w-5 shrink-0 accent-[#ff4a1c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          />
          Posso citar este cliente pelo nome
        </label>
        {c.pode_citar_nome && (
          <div className="mt-2">
            <label htmlFor={`${id}-nome`} className="text-sm font-medium text-tinta-2">
              Nome
            </label>
            <input
              id={`${id}-nome`}
              value={c.nome}
              onChange={(e) => mudar({ nome: e.target.value })}
              maxLength={LIMITES_FALA.nome}
              autoComplete="off"
              className={`${CAMPO} mt-1`}
              {...liga("nome")}
            />
            <p id={`${id}-nome-ajuda`} className={AJUDA}>
              Se você marcar, o post pode dizer o nome. Se não marcar, o post diz só “uma cliente”.
            </p>
            {erroDe("nome")}
          </div>
        )}
        {avisoNome && (
          <p role="status" className="mt-2 text-sm leading-snug text-pauta-escura">
            {avisoNome}
          </p>
        )}
      </div>

      {(historias.length > 0 || ligadaForaDaLista) && (
        <div>
          <label htmlFor={`${id}-memoria`} className="text-sm font-medium text-tinta-2">
            Esta frase é de qual história que você já contou? <span className="font-normal text-tinta-3">(opcional)</span>
          </label>
          <select id={`${id}-memoria`} value={c.memoria_id} onChange={(e) => mudar({ memoria_id: e.target.value })} className={`${CAMPO} mt-1 py-0`}>
            <option value="">Nenhuma em especial</option>
            {ligadaForaDaLista && <option value={c.memoria_id}>Uma história que você já contou</option>}
            {historias.map((h) => (
              <option key={h.id} value={h.id}>
                {corta(h.texto, 70)}
              </option>
            ))}
          </select>
        </div>
      )}

      <p className="text-sm leading-relaxed text-tinta-2">{AVISO_DA_FALA}</p>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={ocupado} aria-busy={ocupado} className={BOTAO}>
          {ocupado ? "Guardando…" : rotuloSalvar}
        </button>
        {onCancelar && (
          <button type="button" onClick={onCancelar} disabled={ocupado} className={BOTAO_CLARO}>
            Cancelar
          </button>
        )}
        {erro && (
          <span role="alert" className="text-sm text-pauta-escura">
            {erro}
          </span>
        )}
      </div>
    </form>
  );
}

const ORIGEM_DA_FALA: Record<NonNullable<FalaReal["origem"]>, string> = {
  onboarding: "Contada ao montar a sua conta",
  aprovacao: "Contada ao aprovar um post",
};

/** Uma frase guardada: as palavras dela, quem disse, a história e as ações. */
export function CartaoDaFala({
  fala,
  historia,
  onEditar,
  onApagar,
  desabilitado = false,
  confirmandoApagar,
  onPedirApagar,
  onManter,
}: {
  fala: FalaReal;
  /** O texto da história ligada, quando a memória está à mão. */
  historia?: string;
  onEditar: () => void;
  onApagar: () => void;
  desabilitado?: boolean;
  confirmandoApagar: boolean;
  onPedirApagar: () => void;
  onManter: () => void;
}) {
  const nomeCitavel = fala.pode_citar_nome && fala.nome?.trim() ? fala.nome.trim() : null;
  return (
    <div>
      <blockquote className="text-base leading-relaxed text-tinta">“{fala.fala}”</blockquote>
      <p className="mt-1 text-sm leading-snug text-tinta-2">
        {fala.quem}
        {nomeCitavel ? `, ${nomeCitavel}` : ""}. Na história: {fala.caso}
      </p>
      <p className="mt-1 text-xs leading-snug text-tinta-3">
        {[
          nomeCitavel ? "Pode citar o nome" : "Sem o nome nos posts",
          historia ? `Ligada a: ${corta(historia, 60)}` : fala.memoria_id ? "Ligada a uma história que você contou" : "",
          fala.origem ? ORIGEM_DA_FALA[fala.origem] : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {confirmandoApagar ? (
        <div role="group" aria-label="Confirmar" className="-ml-3 mt-1 flex flex-wrap items-center gap-x-1">
          <span className="pl-3 text-sm font-medium text-tinta">Apagar esta frase?</span>
          <button type="button" onClick={onApagar} disabled={desabilitado} className={LINK}>
            Apagar
          </button>
          <button type="button" onClick={onManter} disabled={desabilitado} className={LINK}>
            Manter
          </button>
        </div>
      ) : (
        <div className="-ml-3 mt-1 flex flex-wrap items-center">
          <button type="button" data-editar={fala.id} onClick={onEditar} disabled={desabilitado} aria-label={`Editar: ${corta(fala.fala, 40)}`} className={LINK}>
            Editar
          </button>
          <button type="button" onClick={onPedirApagar} disabled={desabilitado} aria-label={`Apagar: ${corta(fala.fala, 40)}`} className={LINK}>
            Apagar
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * A lista de frases com o formulário para acrescentar, editar e apagar. Quem usa diz o que guardar: no onboarding vai para o
 * estado da tela, em Sobre você vai para o contexto da conta. Uma gravação por vez; se falhar, o formulário fica aberto com o erro.
 */
export function EditorDeFalas({
  falas,
  historias = [],
  origem,
  onAcrescentar,
  onEditar,
  onApagar,
  rotuloAcrescentar,
  semTituloNaNova = false,
}: {
  falas: FalaReal[];
  historias?: HistoriaDaMemoria[];
  /** Onde o founder deu a frase; em Sobre você não se sabe, e fica sem. */
  origem?: NonNullable<FalaReal["origem"]>;
  onAcrescentar: (f: FalaReal) => void | Promise<void>;
  onEditar: (id: string, f: FalaReal) => void | Promise<void>;
  onApagar: (id: string) => void | Promise<void>;
  rotuloAcrescentar?: string;
  /** O formulário de acrescentar já tem o título na página em volta (a seção do onboarding). */
  semTituloNaNova?: boolean;
}) {
  const [editando, setEditando] = useState<string | "nova" | null>(null);
  const [apagando, setApagando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const botaoNova = useRef<HTMLButtonElement>(null);
  const voltarPara = useRef<string | null>(null);
  const cheia = falas.length >= MAX_FALAS;
  const textoDaHistoria = (id?: string) => historias.find((h) => h.id === id)?.texto;

  // Fechou o formulário: o foco volta para o botão que o abriu (o da fala editada ou o de acrescentar).
  useEffect(() => {
    if (editando !== null || voltarPara.current === null) return;
    const id = voltarPara.current;
    const daFala = [...document.querySelectorAll<HTMLElement>("[data-editar]")].find((el) => el.dataset.editar === id);
    const alvo = id === "nova" ? botaoNova.current : (daFala ?? botaoNova.current);
    voltarPara.current = null;
    alvo?.focus();
  }, [editando]);

  const abrir = (qual: string) => {
    setErro("");
    setApagando(null);
    setEditando(qual);
  };
  const fechar = () => {
    voltarPara.current = editando;
    setErro("");
    setEditando(null);
  };

  async function guardar(fazer: () => void | Promise<void>, aoFim?: () => void) {
    setOcupado(true);
    setErro("");
    try {
      await fazer();
      aoFim?.();
    } catch (e) {
      setErro(mensagemDeFalas(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div>
      {falas.length > 0 && (
        <ul className="divide-y divide-tinta/10 rounded-2xl border border-tinta/10 bg-white px-4">
          {falas.map((f, i) => {
            const id = idDaFala(f, i);
            return (
              <li key={id} className="py-3">
                {editando === id ? (
                  <FormularioFala
                    titulo="Editar a frase"
                    inicial={camposDaFala(f)}
                    historias={historias}
                    rotuloSalvar="Guardar"
                    ocupado={ocupado}
                    erro={erro}
                    onCancelar={fechar}
                    onSalvar={(c) => void guardar(() => onEditar(id, falaDosCampos(c, { id: f.id, origem: f.origem })), fechar)}
                  />
                ) : (
                  <CartaoDaFala
                    fala={{ ...f, id }}
                    historia={textoDaHistoria(f.memoria_id)}
                    desabilitado={ocupado}
                    confirmandoApagar={apagando === id}
                    onPedirApagar={() => {
                      setErro("");
                      setApagando(id);
                    }}
                    onManter={() => setApagando(null)}
                    onEditar={() => abrir(id)}
                    onApagar={() => void guardar(() => onApagar(id), () => setApagando(null))}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {erro && editando === null && (
        <p role="alert" className="mt-2 text-sm text-pauta-escura">
          {erro}
        </p>
      )}

      {editando === "nova" ? (
        <div className={`${falas.length ? "mt-4" : ""} rounded-2xl border border-tinta/10 bg-white p-4 sm:p-5`}>
          <FormularioFala
            semTitulo={semTituloNaNova}
            historias={historias}
            ocupado={ocupado}
            erro={erro}
            onCancelar={fechar}
            onSalvar={(c) => void guardar(() => onAcrescentar(falaDosCampos(c, origem ? { origem } : {})), fechar)}
          />
        </div>
      ) : cheia ? (
        <p className={`${falas.length ? "mt-3" : ""} text-sm text-tinta-2`}>{`Você guardou o máximo, ${MAX_FALAS} frases. Apague alguma para acrescentar outra.`}</p>
      ) : (
        <button
          ref={botaoNova}
          type="button"
          onClick={() => abrir("nova")}
          disabled={ocupado}
          aria-expanded={false}
          className={`${falas.length ? "mt-3" : ""} ${BOTAO_CLARO}`}
        >
          {rotuloAcrescentar ?? (falas.length ? "Acrescentar outra frase" : "Acrescentar uma frase")}
        </button>
      )}
    </div>
  );
}
