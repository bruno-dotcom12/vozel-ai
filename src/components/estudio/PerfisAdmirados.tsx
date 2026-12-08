"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { carregarContextoConta, ErroConta, gravarContextoConta } from "@/lib/client/conta";
import { carregarEstadosAdmirados, mensagemDeResultados, type EstadoAdmirado } from "@/lib/client/resultados";
import { MAX_ADMIRADOS, usuarioInstagram } from "@/lib/resultados/contrato";

/**
 * Pedaços digitados ou colados: vírgula, ponto e vírgula e linha separam sempre; espaço só separa quando cada pedaço
 * é um @ ou um link ("@a @b" são dois; "fulano de tal" é um só, e inválido).
 */
export function separarPerfis(bruto: string): string[] {
  return bruto
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => {
      const pedacos = p.split(/\s+/);
      return pedacos.length > 1 && pedacos.every((x) => x.startsWith("@") || /instagram\.com\//i.test(x)) ? pedacos : [p];
    });
}

/** O mesmo texto no onboarding e em Sobre você. */
const DESCRICAO =
  "Até 5 perfis do Instagram, do seu mercado ou de fora. Depois de conferidos, entram no radar do seu nicho: a gente acompanha os posts que mais salvam deles e usa como referência de formato e gancho, nunca como texto para copiar.";

/** O que cada estado diz embaixo do @ (só em Sobre você, onde o perfil já foi mandado ao radar). */
const ESTADO: Record<EstadoAdmirado, { texto: string; cor: string; ponto: string }> = {
  acompanhando: { texto: "Acompanhando", cor: "text-tinta-2", ponto: "bg-aprovado" },
  a_conferir: { texto: "Vamos conferir este perfil", cor: "text-tinta-3", ponto: "bg-tinta/30" },
  nao_encontrado: { texto: "Não achamos como conta profissional do Instagram", cor: "text-pauta-escura", ponto: "bg-pauta" },
};

/** Tempo em que "Desfazer" fica à mão depois de tirar um perfil. */
const TEMPO_DESFAZER_MS = 8000;

/**
 * Até 5 perfis do Instagram que o founder admira: digitar o @ ou colar o link, Enter ou "Adicionar". Colar vários
 * (separados por vírgula, espaço ou linha) adiciona todos. Tirar um deixa "Desfazer" à mão por alguns segundos.
 * Com `estados` (Sobre você), cada perfil diz se já está sendo acompanhado. Controlado: `valor` são os usuários sem @,
 * em minúsculas.
 */
export function CampoAdmirados({
  valor,
  onChange,
  titulo,
  idTitulo,
  estados,
  ocupado = false,
}: {
  valor: string[];
  onChange: (v: string[]) => void;
  /** Classe do título (cada tela tem o seu tamanho). */
  titulo: string;
  /** id do título, para a seção que envolve o campo se nomear por ele (sem repetir o título escondido). */
  idTitulo?: string;
  estados?: Record<string, EstadoAdmirado>;
  ocupado?: boolean;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const [tirado, setTirado] = useState<{ usuario: string; indice: number } | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const cheio = valor.length >= MAX_ADMIRADOS;
  useEffect(() => {
    if (!tirado) return;
    const t = setTimeout(() => setTirado(null), TEMPO_DESFAZER_MS);
    return () => clearTimeout(t);
  }, [tirado]);

  function adicionar(bruto: string) {
    const partes = separarPerfis(bruto);
    if (!partes.length) return;
    const novos: string[] = [];
    const invalidos: string[] = [];
    for (const p of partes) {
      const u = usuarioInstagram(p);
      if (!u) invalidos.push(p);
      else if (!valor.includes(u) && !novos.includes(u)) novos.push(u);
    }
    const vagas = MAX_ADMIRADOS - valor.length;
    if (novos.length) onChange([...valor, ...novos.slice(0, vagas)]);
    setTexto(invalidos.join(" "));
    setErro(
      invalidos.length
        ? `${invalidos.length === 1 ? "Esse não parece" : "Esses não parecem"} um perfil do Instagram. Use o @ (ex.: @perfil) ou o link do perfil.`
        : novos.length > vagas
          ? `Cabem ${MAX_ADMIRADOS} perfis. Tire um para trocar.`
          : "",
    );
  }

  function tirar(u: string) {
    setTirado({ usuario: u, indice: valor.indexOf(u) });
    onChange(valor.filter((x) => x !== u));
    setErro("");
    requestAnimationFrame(() => campo.current?.focus());
  }

  function desfazer() {
    if (!tirado || valor.includes(tirado.usuario) || valor.length >= MAX_ADMIRADOS) return setTirado(null);
    const novo = [...valor];
    novo.splice(Math.min(tirado.indice, novo.length), 0, tirado.usuario);
    onChange(novo);
    setTirado(null);
  }

  return (
    <fieldset aria-busy={ocupado}>
      <legend id={idTitulo} className={titulo}>
        Perfis que você admira <span className="font-sans text-sm font-normal text-tinta-3">(opcional)</span>
      </legend>
      <p id={`${id}-dica`} className="mt-1 max-w-xl text-sm text-tinta-3">
        {DESCRICAO}
      </p>

      {valor.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Perfis escolhidos">
          {valor.map((u) => {
            const e = estados?.[u] ? ESTADO[estados[u]] : null;
            return (
            <li key={u} className={`inline-flex min-h-11 items-center gap-1 border border-tinta/15 bg-white pr-0.5 text-sm font-medium text-tinta ${e ? "rounded-2xl py-1 pl-3.5" : "rounded-full pl-3.5"}`}>
              <span className="flex min-w-0 flex-col">
                <a
                  href={`https://www.instagram.com/${u}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate underline decoration-transparent underline-offset-2 hover:decoration-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  @{u}
                </a>
                {e && (
                  <span className={`flex items-center gap-1.5 text-xs font-normal leading-snug ${e.cor}`}>
                    <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.ponto}`} />
                    {e.texto}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => tirar(u)}
                disabled={ocupado}
                aria-label={`Tirar @${u}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-tinta-3 transition-colors hover:bg-papel-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-pauta disabled:opacity-50"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </li>
            );
          })}
        </ul>
      )}
      {tirado && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-tinta-2" role="status">
          Tirou @{tirado.usuario}.
          <button
            type="button"
            onClick={desfazer}
            disabled={ocupado}
            className="inline-flex min-h-11 items-center font-semibold text-tinta underline decoration-tinta/30 underline-offset-2 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-50"
          >
            Desfazer
          </button>
        </p>
      )}

      <label htmlFor={`${id}-campo`} className="mt-4 block text-sm font-medium text-tinta">
        @ ou link do perfil no Instagram
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
        <input
          ref={campo}
          id={`${id}-campo`}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            if (erro) setErro("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              adicionar(texto);
            }
          }}
          onPaste={(e) => {
            const colado = e.clipboardData.getData("text");
            if (/[\s,;]/.test(colado.trim())) {
              e.preventDefault();
              adicionar(colado);
            }
          }}
          disabled={cheio || ocupado}
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          maxLength={300}
          placeholder={cheio ? `Limite de ${MAX_ADMIRADOS} atingido` : "Ex.: @perfil ou instagram.com/perfil"}
          aria-invalid={!!erro}
          aria-describedby={`${id}-dica${erro ? ` ${id}-erro` : ""}`}
          className="h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta disabled:cursor-not-allowed disabled:bg-papel"
        />
        <button
          type="button"
          onClick={() => adicionar(texto)}
          disabled={cheio || ocupado || !texto.trim()}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-50"
        >
          Adicionar
        </button>
      </div>
      {erro ? (
        <p id={`${id}-erro`} role="alert" className="mt-1.5 pl-4 text-xs text-pauta-escura">
          {erro}
        </p>
      ) : (
        valor.length > 0 && (
          <p className="mt-1.5 pl-4 text-xs tabular-nums text-tinta-3" aria-live="polite">
            {valor.length} de {MAX_ADMIRADOS}{estados ? "" : " · vamos conferir cada perfil antes de acompanhar"}
          </p>
        )
      )}
    </fieldset>
  );
}

/**
 * "Perfis que você admira" em Sobre você: lê e grava no contexto da conta (preferencias.perfis_admirados). Cada
 * mudança grava sozinha; se o contexto mudou em outro aparelho, relê e grava de novo por cima só este campo.
 */
export function PerfisAdmirados() {
  const [fase, setFase] = useState<"carregando" | "pronta" | "erro">("carregando");
  const [valor, setValor] = useState<string[]>([]);
  const [status, setStatus] = useState<"" | "salvando" | "salvo" | "erro">("");
  const [erro, setErro] = useState("");
  const [estados, setEstados] = useState<Record<string, EstadoAdmirado>>({});
  const versao = useRef(0);
  const dados = useRef<Awaited<ReturnType<typeof carregarContextoConta>>["dados"]>(null);

  const carregar = useCallback(async () => {
    const c = await carregarContextoConta();
    versao.current = c.versao;
    dados.current = c.dados;
    return c;
  }, []);
  // O estado de cada perfil no radar. Falhou: fica sem estado (o texto geral diz que conferimos antes).
  const lerEstados = useCallback(() => {
    carregarEstadosAdmirados().then(
      (l) => setEstados(Object.fromEntries(l.map((x) => [x.usuario, x.estado]))),
      () => undefined,
    );
  }, []);

  useEffect(() => {
    let vivo = true;
    carregar().then(
      (c) => {
        if (!vivo) return;
        setValor(c.dados?.perfis_admirados ?? []);
        setFase("pronta");
        if (c.dados?.perfis_admirados?.length) lerEstados();
      },
      (e: unknown) => {
        if (!vivo) return;
        setErro(mensagemDeResultados(e, "carregar os perfis"));
        setFase("erro");
      },
    );
    return () => {
      vivo = false;
    };
  }, [carregar, lerEstados]);

  async function gravar(novo: string[]) {
    const antes = valor;
    setValor(novo);
    setStatus("salvando");
    const tentar = () => gravarContextoConta(versao.current, { ...(dados.current ?? { objetivos: [] }), perfis_admirados: novo } as Parameters<typeof gravarContextoConta>[1]);
    try {
      let salvo;
      try {
        salvo = await tentar();
      } catch (e) {
        // O contexto mudou em outra aba ou aparelho: relê e grava só este campo por cima da versão nova.
        if (!(e instanceof ErroConta && e.status === 409)) throw e;
        await carregar();
        salvo = await tentar();
      }
      versao.current = salvo.versao;
      dados.current = salvo.dados;
      setStatus("salvo");
      // Perfil novo entra "a conferir" até o radar olhar; o resto mantém o estado que tinha.
      setEstados((m) => Object.fromEntries(novo.map((u) => [u, m[u] ?? "a_conferir"])));
    } catch (e) {
      setValor(antes);
      setStatus("erro");
      setErro(mensagemDeResultados(e, "salvar"));
    }
  }

  return (
    <section id="parte-admirados" aria-labelledby="titulo-admirados" className="mt-14 scroll-mt-24">
      {fase === "carregando" ? (
        <div aria-busy="true">
          <h3 id="titulo-admirados" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
            Perfis que você admira
          </h3>
          <div className="mt-3 h-11 max-w-md animate-pulse rounded-full bg-white" aria-hidden="true" />
        </div>
      ) : fase === "erro" ? (
        <div>
          <h3 id="titulo-admirados" className="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl">
            Perfis que você admira
          </h3>
          <p className="mt-2 text-tinta-2">{erro}</p>
        </div>
      ) : (
        <>
          <CampoAdmirados
            idTitulo="titulo-admirados"
            valor={valor}
            onChange={(v) => void gravar(v)}
            ocupado={status === "salvando"}
            estados={estados}
            titulo="font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl"
          />
          <p className="mt-1 min-h-5 pl-4 text-xs text-tinta-3" role="status" aria-live="polite">
            {status === "salvando" ? "Salvando…" : status === "salvo" ? "Salvo." : status === "erro" ? <span className="text-pauta-escura">{erro}</span> : ""}
          </p>
        </>
      )}
    </section>
  );
}
