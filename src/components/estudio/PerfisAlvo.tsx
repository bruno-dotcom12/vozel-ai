"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ErroConta } from "@/lib/client/conta";
import {
  MAX_PERFIS_ALVO,
  apagarPerfilAlvo,
  lerPerfisAlvo,
  linkDoLinkedin,
  mensagemDosAvisos,
  rascunharComentario,
  salvarPerfilAlvo,
  type PerfisAlvo as Dados,
} from "@/lib/client/avisos";

const CAMPO =
  "w-full rounded-2xl border border-tinta/15 bg-white px-3 py-2.5 text-base text-tinta placeholder:text-tinta-3 focus-visible:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pauta";
const PRIMARIO =
  "tocavel inline-flex h-11 items-center justify-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30";
const SECUNDARIO =
  "inline-flex h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 text-sm font-semibold text-tinta transition hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:opacity-60";
const LINK =
  "inline-flex min-h-11 items-center px-1 text-sm font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** Escrever o comentário: o post colado vira um rascunho; o founder copia, abre o post e publica à mão. */
function EscreverComentario({ dados, perfilInicial, onRascunho }: { dados: Dados; perfilInicial: string; onRascunho: (hoje: number) => void }) {
  const [perfil, setPerfil] = useState(perfilInicial);
  const [link, setLink] = useState("");
  const [texto, setTexto] = useState("");
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState("");
  const [comentario, setComentario] = useState<{ texto: string; link: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const acabou = dados.rascunhos_hoje >= dados.limite_dia;

  async function pedir(e: FormEvent) {
    e.preventDefault();
    const l = linkDoLinkedin(link);
    if (!l) return setErro("Cole o link do post no LinkedIn.");
    if (!texto.trim()) return setErro("Cole também o texto do post, para o comentário falar dele.");
    setIndo(true);
    setErro("");
    try {
      const r = await rascunharComentario({ link: l, texto: texto.trim().slice(0, 3000), ...(perfil ? { perfil_id: perfil } : {}) });
      setComentario({ texto: r.comentario, link: l });
      setCopiado(false);
      onRascunho(r.rascunhos_hoje);
    } catch (e) {
      setErro(mensagemDosAvisos(e));
    } finally {
      setIndo(false);
    }
  }

  async function copiar() {
    if (!comentario) return;
    try {
      await navigator.clipboard.writeText(comentario.texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    } catch {
      setErro("Não deu para copiar. Selecione o texto e copie à mão.");
    }
  }

  return (
    <div className="rounded-3xl border border-tinta/10 bg-white p-4 sm:p-5">
      <form onSubmit={pedir} className="space-y-3">
        <p className="text-base font-semibold text-tinta">Escrever um comentário</p>
        {dados.perfis.length > 0 && (
          <label className="block text-sm text-tinta-2">
            De quem é o post
            <select value={perfil} onChange={(e) => setPerfil(e.target.value)} className={`${CAMPO} mt-1 h-11 py-0`}>
              <option value="">Outro perfil</option>
              {dados.perfis.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="block text-sm text-tinta-2">
          Link do post
          <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoComplete="off" placeholder="linkedin.com/posts/…" className={`${CAMPO} mt-1`} />
        </label>
        <label className="block text-sm text-tinta-2">
          Texto do post
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={4} maxLength={3000} placeholder="Cole aqui o que a pessoa escreveu" className={`${CAMPO} mt-1 resize-y`} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={indo || acabou} aria-busy={indo} className={PRIMARIO}>
            {indo ? "Escrevendo…" : comentario ? "Escrever outro" : "Escrever o comentário"}
          </button>
          <span className="text-xs tabular-nums text-tinta-3">
            {dados.rascunhos_hoje} de {dados.limite_dia} hoje
          </span>
        </div>
      </form>
      {erro && (
        <p role="alert" className="mt-3 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
      {comentario && (
        <div className="mt-4 border-t border-tinta/10 pt-4">
          <label htmlFor="comentario-rascunho" className="text-xs font-semibold text-tinta-2">
            Rascunho. Mude o que quiser antes de copiar.
          </label>
          <textarea
            id="comentario-rascunho"
            value={comentario.texto}
            onChange={(e) => setComentario({ ...comentario, texto: e.target.value })}
            rows={Math.min(8, Math.max(3, Math.ceil(comentario.texto.length / 45)))}
            className={`${CAMPO} mt-1 resize-y bg-papel/40 text-[15px] leading-relaxed`}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copiar()} className={PRIMARIO}>
              {copiado ? "Copiado" : "Copiar"}
            </button>
            <a href={comentario.link} target="_blank" rel="noreferrer" className={SECUNDARIO}>
              Abrir o post
            </a>
          </div>
          <p className="mt-2 text-xs text-tinta-3">Comente você mesmo no LinkedIn, de preferência nos primeiros 30 minutos do post.</p>
        </div>
      )}
    </div>
  );
}

/**
 * Perfis-alvo do LinkedIn (em Resultados, #perfis-alvo): a lista de perfis do nicho e de clientes escolhida pelo
 * founder, e o rascunho de comentário para o post que ele colar. O vozel nunca publica: o founder copia e comenta à mão.
 */
export function PerfisAlvo() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [fora, setFora] = useState(false);
  const [erro, setErro] = useState("");
  const [novo, setNovo] = useState({ nome: "", url: "", motivo: "" });
  const [salvando, setSalvando] = useState(false);
  const [abrirForm, setAbrirForm] = useState(false);

  useEffect(() => {
    let vivo = true;
    lerPerfisAlvo().then(
      (d) => {
        if (!vivo) return;
        setDados(d);
        if (window.location.hash === "#perfis-alvo") requestAnimationFrame(() => document.getElementById("perfis-alvo")?.scrollIntoView?.({ block: "start" }));
      },
      (e: unknown) => {
        if (!vivo) return;
        if (e instanceof ErroConta && (e.status === 404 || e.status === 401)) setFora(true);
        else setErro(mensagemDosAvisos(e));
      },
    );
    return () => {
      vivo = false;
    };
  }, []);

  async function adicionar(e: FormEvent) {
    e.preventDefault();
    if (!dados) return;
    const url = linkDoLinkedin(novo.url);
    if (!novo.nome.trim() || !url) return setErro("Diga o nome e cole o link do perfil no LinkedIn.");
    setSalvando(true);
    setErro("");
    try {
      const p = await salvarPerfilAlvo({ nome: novo.nome.trim(), url, ...(novo.motivo.trim() ? { motivo: novo.motivo.trim() } : {}) });
      setDados({ ...dados, perfis: [...dados.perfis.filter((x) => x.id !== p.id), p] });
      setNovo({ nome: "", url: "", motivo: "" });
      setAbrirForm(false);
    } catch (e) {
      setErro(mensagemDosAvisos(e));
    } finally {
      setSalvando(false);
    }
  }

  async function alternar(id: string) {
    if (!dados) return;
    const p = dados.perfis.find((x) => x.id === id);
    if (!p) return;
    try {
      const salvo = await salvarPerfilAlvo({ nome: p.nome, url: p.url, ...(p.motivo ? { motivo: p.motivo } : {}), ativo: !p.ativo });
      setDados({ ...dados, perfis: dados.perfis.map((x) => (x.id === id ? salvo : x)) });
    } catch (e) {
      setErro(mensagemDosAvisos(e));
    }
  }

  async function tirar(id: string) {
    if (!dados) return;
    try {
      await apagarPerfilAlvo(id);
      setDados({ ...dados, perfis: dados.perfis.filter((x) => x.id !== id) });
    } catch (e) {
      setErro(mensagemDosAvisos(e));
    }
  }

  if (fora) return null;

  return (
    <section id="perfis-alvo" aria-labelledby="titulo-perfis-alvo" className="scroll-mt-24">
      <h2 id="titulo-perfis-alvo" className="font-display text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
        Comentar no LinkedIn
      </h2>
      <p className="mt-2 max-w-xl text-tinta-2">
        Comentar cedo nos posts de quem o seu cliente segue põe o seu nome na frente dele. Escolha os perfis; a gente lembra e escreve um rascunho. Você publica à mão.
      </p>
      {!dados ? (
        !erro && <div className="mt-6 h-40 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando os perfis" />
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <div>
            {dados.perfis.length > 0 ? (
              <ul className="divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white px-4 sm:px-5">
                {dados.perfis.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                    <div className="min-w-0 flex-1">
                      <a href={p.url} target="_blank" rel="noreferrer" className={`font-semibold underline decoration-tinta/20 underline-offset-2 hover:decoration-tinta ${p.ativo ? "text-tinta" : "text-tinta-3"}`}>
                        {p.nome}
                      </a>
                      {p.motivo && <p className="truncate text-xs text-tinta-3">{p.motivo}</p>}
                    </div>
                    <button type="button" onClick={() => void alternar(p.id)} aria-pressed={p.ativo} className={LINK}>
                      {p.ativo ? "Pausar lembrete" : "Lembrar de novo"}
                    </button>
                    <button type="button" onClick={() => void tirar(p.id)} className={LINK} aria-label={`Tirar ${p.nome} da lista`}>
                      Tirar
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-3xl border border-dashed border-tinta/20 px-5 py-4 text-sm text-tinta-2">
                Nenhum perfil ainda. Comece por 3 a 5: quem o seu cliente lê e os clientes que você quer perto.
              </p>
            )}
            {dados.perfis.length < MAX_PERFIS_ALVO &&
              (abrirForm ? (
                <form onSubmit={adicionar} className="mt-3 space-y-2 rounded-3xl border border-tinta/10 bg-white p-4">
                  <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Nome" maxLength={120} aria-label="Nome" className={CAMPO} />
                  <input value={novo.url} onChange={(e) => setNovo({ ...novo, url: e.target.value })} inputMode="url" placeholder="linkedin.com/in/…" aria-label="Link do perfil" className={CAMPO} />
                  <input value={novo.motivo} onChange={(e) => setNovo({ ...novo, motivo: e.target.value })} placeholder="Por que ele (opcional)" maxLength={200} aria-label="Por que este perfil" className={CAMPO} />
                  <div className="flex gap-2">
                    <button type="submit" disabled={salvando} className={PRIMARIO}>
                      {salvando ? "Salvando…" : "Salvar perfil"}
                    </button>
                    <button type="button" onClick={() => setAbrirForm(false)} className={SECUNDARIO}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <button type="button" onClick={() => setAbrirForm(true)} className={`${SECUNDARIO} mt-3`}>
                  Adicionar perfil
                </button>
              ))}
          </div>
          <EscreverComentario dados={dados} perfilInicial="" onRascunho={(hoje) => setDados((d) => (d ? { ...d, rascunhos_hoje: hoje } : d))} />
        </div>
      )}
      {erro && (
        <p role="alert" className="mt-3 text-sm text-pauta-escura">
          {erro}
        </p>
      )}
    </section>
  );
}
