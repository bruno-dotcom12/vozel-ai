"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAdmin } from "@/components/admin/useAdmin";
import {
  aplicarTecla,
  APROVARIA,
  campoPendente,
  CRITERIOS,
  LOTE_MAIS,
  primeiroPendente,
  rascunhoCompleto,
  rascunhoDaNota,
  rascunhoVazio,
  ROTULO_APROVARIA,
  ROTULO_CRITERIO,
  type Campo,
  type ItemNota,
  type NotaGravada,
  type Rascunho,
} from "@/lib/qualidade/notas";
import { BotaoGravar } from "@/components/onboarding/ui";
import { useFalaNotas } from "./useFalaNotas";
import { VerPost, ViralDeOrigem } from "./VerPost";

const CHAVE_QUEM = "vozel_notas_quem";
const chaveRascunhos = (versao: string, quem: string) => `vozel_notas_rascunhos:${versao}:${quem}`;

interface Dados {
  versao: string;
  total: number;
  ate: number;
  itens: ItemNota[];
}

type Salva = Pick<NotaGravada, "aprovaria" | "nota" | "gancho" | "salvaria" | "mandaria" | "voz" | "mudaria">;

const BOTAO =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full bg-pauta-escura px-6 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_2 =
  "tocavel inline-flex min-h-12 items-center justify-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
const OPCAO =
  "tocavel flex min-h-11 items-center justify-center rounded-xl border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const opcao = (marcada: boolean) => `${OPCAO} ${marcada ? "border-tinta bg-tinta text-papel" : "border-tinta/15 bg-white text-tinta hover:border-tinta/50"}`;

function lerLocal(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? "";
  } catch {
    return "";
  }
}
function gravarLocal(chave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch {
    /* navegação privada: vale só nesta aba */
  }
}

async function baixar(resposta: Response, nome: string) {
  const blob = await resposta.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function NotasAdmin() {
  const { adminFetch } = useAdmin();
  const [quem, setQuem] = useState(() => (typeof window === "undefined" ? "Bruno" : lerLocal(CHAVE_QUEM) || "Bruno"));
  const [trocandoQuem, setTrocandoQuem] = useState(false);
  const [dados, setDados] = useState<Dados | null>(null);
  const [salvas, setSalvas] = useState<Record<string, Salva>>({});
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});
  const [atual, setAtual] = useState(0);
  const [msg, setMsg] = useState("");
  const [aviso, setAviso] = useState("");
  const [falhou, setFalhou] = useState<string | null>(null);
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [baixando, setBaixando] = useState<"" | "json" | "csv">("");
  const ultimaTecla = useRef<{ tecla: string; campo: Campo | null; ms: number } | null>(null);
  const campoMudaria = useRef<HTMLTextAreaElement>(null);
  const topo = useRef<HTMLDivElement>(null);

  const carregar = useCallback(
    async (ate?: number) => {
      const r = await adminFetch(`/api/admin/notas?quem=${encodeURIComponent(quem)}${ate ? `&ate=${ate}` : ""}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "Não deu para carregar agora.");
      return d as Dados & { notas: NotaGravada[]; aviso: string };
    },
    [adminFetch, quem],
  );

  // Abre onde parou: as notas de quem vêm do servidor; o rascunho pela metade, do navegador.
  useEffect(() => {
    let vivo = true;
    carregar()
      .then((d) => {
        if (!vivo) return;
        const ja = Object.fromEntries(d.notas.map((n) => [n.item_id, n]));
        let locais: Record<string, Rascunho> = {};
        try {
          locais = JSON.parse(lerLocal(chaveRascunhos(d.versao, quem)) || "{}");
        } catch {
          /* rascunho corrompido: começa limpo */
        }
        setDados(d);
        setSalvas(ja);
        setRascunhos(locais);
        setAtual(primeiroPendente(d.itens, new Set(Object.keys(ja))));
        setAviso(d.aviso ?? "");
        setMsg("");
      })
      .catch((e) => vivo && setMsg(e instanceof Error ? e.message : "Sem conexão."));
    return () => {
      vivo = false;
    };
  }, [carregar, quem]);

  // Rascunho pela metade fica no navegador: fechar a aba no meio de um post não perde o que já foi marcado.
  useEffect(() => {
    if (dados) gravarLocal(chaveRascunhos(dados.versao, quem), Object.keys(rascunhos).length ? JSON.stringify(rascunhos) : null);
  }, [rascunhos, dados, quem]);

  const itens = dados?.itens ?? [];
  const item = itens[atual];
  const rascunho: Rascunho = item ? (rascunhos[item.id] ?? (salvas[item.id] ? rascunhoDaNota(salvas[item.id]) : rascunhoVazio())) : rascunhoVazio();
  const pendente = campoPendente(rascunho);
  const feitas = itens.filter((it) => salvas[it.id]).length;
  const todasFeitas = itens.length > 0 && feitas === itens.length;
  const ouro = Object.values(salvas).filter((s) => s.aprovaria === "sim").length;

  const mudar = useCallback(
    (r: Rascunho) => {
      if (item) setRascunhos((m) => ({ ...m, [item.id]: r }));
    },
    [item],
  );

  // Gravar a fala no "O que mudaria": a transcrição soma ao que já está escrito, no post em que a gravação começou.
  const enviarFala = useCallback(
    async (audio: Blob) => {
      const r = await adminFetch("/api/admin/notas/transcrever", { method: "POST", body: audio, headers: { "content-type": audio.type || "audio/webm" } });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "A transcrição falhou agora. Tente de novo.");
      return String(d.texto ?? "");
    },
    [adminFetch],
  );
  const juntarFala = useCallback(
    (postId: string, texto: string) =>
      setRascunhos((m) => {
        const base = m[postId] ?? (salvas[postId] ? rascunhoDaNota(salvas[postId]) : rascunhoVazio());
        const mudaria = [base.mudaria.trim(), texto.trim()].filter(Boolean).join(" ").slice(0, 600);
        return { ...m, [postId]: { ...base, mudaria } };
      }),
    [salvas],
  );
  const fala = useFalaNotas(enviarFala, juntarFala);

  const ir = useCallback(
    (i: number) => {
      if (!itens.length) return;
      setAtual(Math.max(0, Math.min(itens.length - 1, i)));
      setFalhou(null);
      topo.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [itens.length],
  );

  const salvar = useCallback(async () => {
    if (!dados || !item || !rascunhoCompleto(rascunho)) return;
    const nota = rascunho as Required<Rascunho>;
    const corpo = { versao: dados.versao, item_id: item.id, quem, ...nota, mudaria: nota.mudaria.trim() };
    const antes = salvas[item.id];
    // Segue na hora para o próximo sem nota; se o servidor recusar, volta o aviso com "Tentar de novo".
    setSalvas((m) => ({ ...m, [item.id]: corpo }));
    setRascunhos(({ [item.id]: _, ...resto }) => resto);
    const comNota = new Set([...Object.keys(salvas), item.id]);
    const proximo = itens.findIndex((it, i) => i > atual && !comNota.has(it.id));
    const qualquer = itens.findIndex((it) => !comNota.has(it.id));
    ir(proximo !== -1 ? proximo : qualquer !== -1 ? qualquer : atual);
    try {
      const r = await adminFetch("/api/admin/notas", { method: "POST", body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "Não deu para salvar a nota.");
    } catch (e) {
      setSalvas((m) => {
        const { [item.id]: _, ...resto } = m;
        return antes ? { ...resto, [item.id]: antes } : resto;
      });
      setRascunhos((m) => ({ ...m, [item.id]: nota }));
      setFalhou(item.id);
      setMsg(`Post ${atual + 1}: ${e instanceof Error ? e.message : "não salvou."}`);
    }
  }, [adminFetch, atual, dados, ir, item, itens, quem, rascunho, salvas]);

  // Atalhos: S/E/R ou 1 a 3, os números nas notas, Backspace desfaz, Enter salva, setas andam, M escreve.
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || !item) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo && (alvo.closest("input, textarea, select, [contenteditable=true]") || alvo.getAttribute("role") === "region")) return;
      if (e.key === "Enter") {
        if (alvo?.closest("button, a")) return;
        e.preventDefault();
        void salvar();
        return;
      }
      if (e.key === "ArrowRight") return void (e.preventDefault(), ir(atual + 1));
      if (e.key === "ArrowLeft") return void (e.preventDefault(), ir(atual - 1));
      if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        campoMudaria.current?.focus();
        return;
      }
      const novo = aplicarTecla(rascunho, e.key, ultimaTecla.current, Date.now());
      ultimaTecla.current = { tecla: e.key, campo: campoPendente(rascunho), ms: Date.now() };
      if (!novo) return;
      e.preventDefault();
      mudar(novo);
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [atual, ir, item, mudar, rascunho, salvar]);

  async function maisQuinze() {
    if (!dados || carregandoMais) return;
    setCarregandoMais(true);
    try {
      const d = await carregar(dados.ate + LOTE_MAIS);
      setDados(d);
      setSalvas(Object.fromEntries(d.notas.map((n) => [n.item_id, n])));
      ir(dados.ate);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Sem conexão.");
    } finally {
      setCarregandoMais(false);
    }
  }

  async function exportar(formato: "json" | "csv") {
    if (!dados || baixando) return;
    setBaixando(formato);
    try {
      const r = await adminFetch(`/api/admin/notas?exportar=${formato}`);
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro ?? "Não deu para exportar agora.");
      await baixar(r, `notas-${dados.versao}.${formato}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não deu para exportar agora.");
    } finally {
      setBaixando("");
    }
  }

  if (!dados) return <p className="text-sm text-tinta-2">{msg || "Carregando..."}</p>;

  return (
    <div className="space-y-6" ref={topo}>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-tinta-2">
        {trocandoQuem ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const n = (new FormData(e.currentTarget).get("quem") as string).trim().slice(0, 60);
              if (n) {
                gravarLocal(CHAVE_QUEM, n);
                setDados(null);
                setQuem(n);
              }
              setTrocandoQuem(false);
            }}
          >
            <label htmlFor="quem-nota" className="sr-only">Quem está dando nota</label>
            <input id="quem-nota" name="quem" defaultValue={quem} autoFocus maxLength={60} className="min-h-11 w-40 rounded-xl border border-tinta/20 bg-white px-3 text-base outline-none focus:border-tinta" />
            <button type="submit" className={BOTAO_2}>Usar</button>
          </form>
        ) : (
          <p>
            Notas de <span className="font-semibold text-tinta">{quem}</span>
            <button type="button" onClick={() => setTrocandoQuem(true)} className="ml-2 min-h-11 underline decoration-tinta/30 underline-offset-4 hover:text-pauta">
              trocar
            </button>
          </p>
        )}
        <p className="retranca text-tinta-3">
          {feitas} de {itens.length} com nota · estoque de {dados.total}
        </p>
      </div>

      <Progresso itens={itens} salvas={salvas} atual={atual} onIr={ir} />

      {aviso && <p className="border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">{aviso}</p>}
      {msg && (
        <p role="alert" className="flex flex-wrap items-center gap-3 border border-pauta/40 bg-pauta/5 px-3 py-2 text-sm">
          {msg}
          {falhou && (
            <button
              type="button"
              className="font-semibold underline underline-offset-4"
              onClick={() => {
                const i = itens.findIndex((it) => it.id === falhou);
                setMsg("");
                if (i >= 0) ir(i);
              }}
            >
              Voltar e tentar de novo
            </button>
          )}
        </p>
      )}

      {todasFeitas && (
        <section className="rounded-3xl border-2 border-tinta bg-tinta p-5 text-papel sm:p-6">
          <p className="retranca text-limao">Leva completa</p>
          <p className="mt-2 font-serif text-3xl leading-tight">
            {itens.length} posts com nota{ouro ? `, ${ouro} aprovados sem editar` : ""}.
          </p>
          {dados.ate < dados.total ? (
            <button type="button" onClick={() => void maisQuinze()} disabled={carregandoMais} className={`${BOTAO} mt-4 bg-limao text-tinta hover:bg-limao/80`}>
              {carregandoMais ? "Carregando..." : `Mais ${Math.min(LOTE_MAIS, dados.total - dados.ate)}`}
            </button>
          ) : (
            <p className="mt-2 text-papel/80">Acabou o estoque de posts já gerados. Obrigado!</p>
          )}
        </section>
      )}

      {item && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:items-start">
          <div>
            <p className="retranca mb-2 text-tinta-3">
              Post {atual + 1} de {itens.length}
              {salvas[item.id] && <span className="ml-2 text-aprovado">com nota</span>}
            </p>
            <VerPost key={item.id} item={item} />
            <ViralDeOrigem key={`v-${item.id}`} item={item} />
          </div>

          <form
            className="space-y-5 lg:sticky lg:top-20"
            onSubmit={(e) => {
              e.preventDefault();
              void salvar();
            }}
          >
            <Pergunta titulo="Aprovaria sem editar?" ativa={pendente === "aprovaria"} dica="S, E ou R">
              <div className="grid grid-cols-3 gap-2">
                {APROVARIA.map((a) => (
                  <button key={a} type="button" aria-pressed={rascunho.aprovaria === a} onClick={() => mudar({ ...rascunho, aprovaria: a })} className={`${opcao(rascunho.aprovaria === a)} min-h-12 px-2 text-center leading-tight`}>
                    {ROTULO_APROVARIA[a]}
                  </button>
                ))}
              </div>
            </Pergunta>

            <Pergunta titulo="Nota de 0 a 10" ativa={pendente === "nota"} dica="0 a 9; 1 e 0 para 10">
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">
                {Array.from({ length: 11 }, (_, n) => (
                  <button key={n} type="button" aria-pressed={rascunho.nota === n} aria-label={`Nota ${n}`} onClick={() => mudar({ ...rascunho, nota: n })} className={opcao(rascunho.nota === n)}>
                    {n}
                  </button>
                ))}
              </div>
            </Pergunta>

            {CRITERIOS.map((c) => (
              <Pergunta key={c} titulo={ROTULO_CRITERIO[c]} ativa={pendente === c} dica="1 a 5" compacta>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" aria-pressed={rascunho[c] === n} aria-label={`${ROTULO_CRITERIO[c]}: ${n}`} onClick={() => mudar({ ...rascunho, [c]: n })} className={opcao(rascunho[c] === n)}>
                      {n}
                    </button>
                  ))}
                </div>
              </Pergunta>
            ))}

            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="mudaria" className="text-sm font-semibold text-tinta">
                  O que mudaria <span className="font-normal text-tinta-3">(opcional)</span>
                </label>
                {fala.temMicrofone && (
                  <BotaoGravar
                    gravando={fala.gravando}
                    relogio={fala.relogio}
                    temTexto={!!rascunho.mudaria.trim()}
                    onClick={() => (fala.gravando ? fala.parar() : void fala.gravar(item.id))}
                    rotulo="o que mudaria"
                  />
                )}
              </div>
              <textarea
                id="mudaria"
                ref={campoMudaria}
                rows={2}
                maxLength={600}
                enterKeyHint="send"
                value={rascunho.mudaria}
                onChange={(e) => mudar({ ...rascunho, mudaria: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Escape") e.currentTarget.blur();
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void salvar();
                  }
                }}
                placeholder={fala.temMicrofone ? "Uma frase basta. Ou toque em Gravar e fale (até 2 minutos)." : "Uma frase basta. No celular, o microfone do teclado dita."}
                className="mt-1.5 w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none placeholder:text-tinta-3 focus:border-tinta"
              />
              {fala.transcrevendo && (
                <p role="status" className="mt-1.5 flex items-center gap-2 text-sm text-tinta-2">
                  <span aria-hidden="true" className="h-2 w-2 animate-pisca rounded-full bg-pauta" />
                  Transcrevendo a sua fala…
                </p>
              )}
              {fala.gravando && <p className="mt-1.5 text-xs text-tinta-3">Fale à vontade. Para sozinho em 2 minutos; o texto entra no campo e dá para corrigir antes de salvar.</p>}
              {fala.erro && (
                <p role="alert" className="mt-1.5 text-sm text-pauta-escura">
                  {fala.erro}
                </p>
              )}
            </div>

            <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-tinta/10 bg-papel/95 px-4 py-3 backdrop-blur-sm lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0">
              <button type="button" onClick={() => ir(atual - 1)} disabled={atual === 0} className={BOTAO_2} aria-label="Post anterior">
                ←
              </button>
              <button type="submit" disabled={!rascunhoCompleto(rascunho)} className={`${BOTAO} flex-1`}>
                {salvas[item.id] && !rascunhos[item.id] ? "Seguir" : "Salvar e seguir"}
              </button>
              <button type="button" onClick={() => ir(atual + 1)} disabled={atual >= itens.length - 1} className={BOTAO_2} aria-label="Pular para o próximo post">
                →
              </button>
            </div>

            <p className="hidden text-xs leading-relaxed text-tinta-3 sm:block">
              Teclado: S, E ou R (ou 1 a 3) para aprovaria; depois os números preenchem a pergunta marcada; Backspace desfaz; M escreve o
              que mudaria; Enter salva e segue; setas trocam de post.
            </p>
          </form>
        </div>
      )}

      <section className="border-t border-tinta/10 pt-6">
        <p className="retranca text-tinta-3">Para o juiz</p>
        <p className="mt-1 max-w-2xl text-sm text-tinta-2">
          Todas as notas desta amostra ({dados.versao}), de todos que deram nota, com o texto de cada post. Os aprovados sem editar ficam marcados
          como exemplos de ouro.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void exportar("csv")} disabled={!!baixando} className={BOTAO_2}>
            {baixando === "csv" ? "Baixando..." : "Baixar planilha (CSV)"}
          </button>
          <button type="button" onClick={() => void exportar("json")} disabled={!!baixando} className={BOTAO_2}>
            {baixando === "json" ? "Baixando..." : "Baixar JSON"}
          </button>
          {!todasFeitas && dados.ate < dados.total && (
            <button type="button" onClick={() => void maisQuinze()} disabled={carregandoMais} className={BOTAO_2}>
              {carregandoMais ? "Carregando..." : `Mais ${Math.min(LOTE_MAIS, dados.total - dados.ate)}`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function Pergunta({ titulo, ativa, dica, compacta, children }: { titulo: string; ativa: boolean; dica: string; compacta?: boolean; children: React.ReactNode }) {
  return (
    <fieldset className={`rounded-2xl border-2 px-3 ${compacta ? "py-2" : "py-3"} transition-colors ${ativa ? "border-pauta/60 bg-white" : "border-transparent"}`}>
      <legend className="sr-only">{titulo}</legend>
      <p aria-hidden="true" className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-tinta">
        {titulo}
        {ativa && <span className="hidden text-xs font-normal text-tinta-3 sm:inline">{dica}</span>}
      </p>
      {children}
    </fieldset>
  );
}

/** Uma marca por post da leva: cheia com nota, contornada no atual. Tocar leva ao post. */
function Progresso({ itens, salvas, atual, onIr }: { itens: ItemNota[]; salvas: Record<string, Salva>; atual: number; onIr: (i: number) => void }) {
  const feitas = itens.filter((it) => salvas[it.id]).length;
  return (
    <div>
      <div role="progressbar" aria-label="Posts com nota" aria-valuemin={0} aria-valuemax={itens.length} aria-valuenow={feitas} className="flex gap-[3px]">
        {itens.map((it, i) => (
          <button
            key={it.id}
            type="button"
            tabIndex={-1}
            onClick={() => onIr(i)}
            aria-label={`Ir para o post ${i + 1}`}
            className="group flex h-6 flex-1 items-center"
          >
            <span
              className={`block h-2 w-full rounded-full transition-colors ${salvas[it.id] ? "bg-tinta" : "bg-tinta/15 group-hover:bg-tinta/30"} ${i === atual ? "outline outline-2 outline-offset-1 outline-pauta" : ""}`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
