"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import type { FichaMarca } from "@/lib/brand/ficha";
import { falaDeCitarConcorrente, lerFichaMarca, salvarFichaMarca } from "@/lib/client/ficha-marca";
import type { RegionalismoLido } from "@/lib/motor/marca-voz";

const TITULO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";
const CAMPO =
  "h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const MAX_NUNCA = 6;

/** `regional` nulo: o founder ainda não marcou (o motor lê da conta). Depois de marcar, a escolha dele vale. */
type Campos = { posicionamento: string; tom: string; nunca: string[]; cita: boolean; regional: { usa: boolean; jeito: string } | null };
const LIMITE_JEITO = 60;
// "Citar concorrente" sai da lista: o interruptor abaixo decide (auditoria da noite, A7).
const daFicha = (f: FichaMarca | null): Campos => ({
  posicionamento: f?.posicionamento ?? "",
  tom: f?.tom ?? "",
  nunca: (f?.nunca_faria ?? []).filter((x) => !falaDeCitarConcorrente(x)),
  cita: f?.cita_concorrente === true,
  regional: f?.fala_regional ? { usa: f.fala_regional.usa, jeito: f.fala_regional.jeito ?? "" } : null,
});
/** "gaúcho" vira "jeito gaúcho"; o "tu" e o "teu" e o que não tem região ganham frase própria. */
const descreverJeito = (j: string) => (j === "com tu" ? "o “tu” e o “teu”" : j === "regional" ? "expressões da região" : `jeito ${j}`);
/** O que o sistema leu: do contexto da marca ou das legendas (com as palavras que a conta usa). */
const fraseDaLeitura = (d: RegionalismoLido) =>
  d.origem === "conta"
    ? `Pelo que lemos das suas legendas, a marca fala com ${descreverJeito(d.jeito)}${d.marcas.length ? ` (usa: ${d.marcas.slice(0, 4).join(", ")})` : ""}.`
    : `Pelo que lemos da sua marca, ela fala com ${descreverJeito(d.jeito)}.`;
const AREA =
  "mt-1 block w-full resize-y rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors [field-sizing:content] placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const iguais = (a: Campos, b: Campos) =>
  a.posicionamento.trim() === b.posicionamento.trim() &&
  a.tom.trim() === b.tom.trim() &&
  a.cita === b.cita &&
  a.nunca.join("\n") === b.nunca.join("\n") &&
  a.regional?.usa === b.regional?.usa &&
  (a.regional?.jeito.trim() ?? "") === (b.regional?.jeito.trim() ?? "");

/**
 * "Sua marca", em Sobre você (Rodada 10, #marca): a ficha da marca que a leitura do site montou (brand/ficha.ts), para
 * o founder ver e corrigir: como a marca se posiciona, o jeito de falar, o que ela nunca faria e o interruptor de citar
 * concorrente pelo nome. Desligado por padrão: ligado, é o pedido por escrito que libera a guarda do portão. Sem
 * empresa confirmada (ou sem conta), não aparece.
 */
export function SuaMarca() {
  const [fase, setFase] = useState<"carregando" | "pronta" | "fora">("carregando");
  const [campos, setCampos] = useState<Campos>(daFicha(null));
  const [salvos, setSalvos] = useState<Campos>(daFicha(null));
  const [concorrentes, setConcorrentes] = useState<string[]>([]);
  const [semSite, setSemSite] = useState(false);
  const [detectado, setDetectado] = useState<RegionalismoLido | null>(null);
  const [novo, setNovo] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const idChave = useId();

  useEffect(() => {
    let vivo = true;
    lerFichaMarca().then(
      ({ ficha, temEmpresa, semSite: sem, detectado: lido }) => {
        if (!vivo) return;
        if (!temEmpresa) return setFase("fora");
        setSemSite(sem);
        setDetectado(lido);
        setCampos(daFicha(ficha));
        setSalvos(daFicha(ficha));
        setConcorrentes(ficha?.concorrentes ?? []);
        setFase("pronta");
      },
      () => vivo && setFase("fora"),
    );
    return () => {
      vivo = false;
    };
  }, []);

  const mudar = (m: Partial<Campos>) => {
    setCampos((c) => ({ ...c, ...m }));
    setAviso(null);
  };
  const cheia = campos.nunca.length >= MAX_NUNCA;
  function acrescentar() {
    const t = novo.trim().slice(0, 160);
    if (!t || cheia || campos.nunca.some((x) => x.toLowerCase() === t.toLowerCase())) return;
    mudar({ nunca: [...campos.nunca, t] });
    setNovo("");
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando || iguais(campos, salvos)) return;
    setSalvando(true);
    setAviso(null);
    try {
      const f = await salvarFichaMarca({
        posicionamento: campos.posicionamento,
        tom: campos.tom,
        nunca_faria: campos.nunca,
        cita_concorrente: campos.cita,
        ...(campos.regional ? { fala_regional: { usa: campos.regional.usa, ...(campos.regional.jeito.trim() ? { jeito: campos.regional.jeito } : {}) } } : {}),
      });
      setCampos(daFicha(f));
      setSalvos(daFicha(f));
      setAviso({ tipo: "ok", texto: "Pronto. Os próximos posts seguem a sua marca assim." });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para salvar agora. Tente de novo." });
    } finally {
      setSalvando(false);
    }
  }

  if (fase === "fora") return null;

  return (
    <section id="marca" aria-labelledby="titulo-marca" className="mt-14 scroll-mt-24">
      <h3 id="titulo-marca" className={TITULO}>
        Sua marca
      </h3>
      <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-tinta-2">
        {semSite ? "O que você contou da sua marca." : "O que lemos do seu site e do que você contou."} Os posts seguem isto: confira e ajuste se precisar.
      </p>
      {fase === "carregando" ? (
        <div className="mt-5 h-48 animate-pulse rounded-3xl bg-white" role="status" aria-label="Carregando a sua marca" />
      ) : (
        <form onSubmit={salvar} className="mt-5 max-w-xl rounded-3xl border border-tinta/10 bg-white p-5 sm:p-6">
          <label className="block text-sm font-medium text-tinta-2">
            Como a marca se posiciona
            <textarea
              value={campos.posicionamento}
              onChange={(e) => mudar({ posicionamento: e.target.value })}
              maxLength={300}
              rows={3}
              placeholder="Oficina de bairro que explica cada conserto."
              className={AREA}
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-tinta-2">
            Jeito de falar
            <textarea value={campos.tom} onChange={(e) => mudar({ tom: e.target.value })} maxLength={200} rows={2} placeholder="Direto e próximo" className={AREA} />
          </label>

          <div className="mt-5">
            <p id={`${idChave}-nunca`} className="text-sm font-medium text-tinta-2">
              O que a marca nunca faria
            </p>
            {campos.nunca.length > 0 && (
              <ul aria-labelledby={`${idChave}-nunca`} className="mt-2 divide-y divide-tinta/10 rounded-2xl border border-tinta/10">
                {campos.nunca.map((n) => (
                  <li key={n} className="flex items-center justify-between gap-3 pl-4 text-sm text-tinta">
                    <span className="min-w-0 py-2">{n}</span>
                    <button
                      type="button"
                      onClick={() => mudar({ nunca: campos.nunca.filter((x) => x !== n) })}
                      aria-label={`Tirar: ${n}`}
                      className="inline-flex min-h-11 shrink-0 items-center px-4 text-[0.8125rem] text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                    >
                      Tirar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex gap-2">
              <label className="sr-only" htmlFor={`${idChave}-novo`}>
                Acrescentar à lista
              </label>
              <input
                id={`${idChave}-novo`}
                value={novo}
                onChange={(e) => setNovo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    acrescentar();
                  }
                }}
                maxLength={160}
                disabled={cheia}
                placeholder={cheia ? "A lista tem o máximo de 6" : "Ex.: prometer resultado em 1 dia"}
                autoComplete="off"
                className={`${CAMPO} disabled:bg-papel`}
              />
              <button
                type="button"
                onClick={acrescentar}
                disabled={cheia || !novo.trim()}
                className="tocavel inline-flex h-11 shrink-0 items-center rounded-full border border-tinta/15 bg-white px-4 text-sm font-semibold text-tinta hover:border-tinta/40 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Acrescentar
              </button>
            </div>
          </div>

          <div className="mt-5 flex items-start justify-between gap-4 rounded-2xl bg-papel px-4 py-3">
            <div className="min-w-0 text-sm leading-relaxed">
              <p id={`${idChave}-chave`} className="font-medium text-tinta">
                Posso citar concorrentes pelo nome
              </p>
              <p className="text-tinta-2">
                {campos.cita ? "Ligado: os posts podem comparar com outra marca pelo nome." : "Desligado: os posts nunca citam outra marca pelo nome."}
                {concorrentes.length > 0 && ` Concorrentes que conhecemos: ${concorrentes.slice(0, 4).join(", ")}.`}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={campos.cita}
              aria-labelledby={`${idChave}-chave`}
              onClick={() => mudar({ cita: !campos.cita })}
              className="-my-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
            >
              {/* A área de toque tem 44 px; o desenho da chave segue com 28 (auditoria da noite, A11). */}
              <span aria-hidden="true" className={`inline-flex h-7 w-12 items-center rounded-full transition-colors ${campos.cita ? "bg-tinta" : "bg-tinta/50"}`}>
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${campos.cita ? "translate-x-6" : "translate-x-1"}`} />
              </span>
            </button>
          </div>

          <div className="mt-3 rounded-2xl bg-papel px-4 py-3">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 text-sm leading-relaxed">
                <p id={`${idChave}-regional`} className="font-medium text-tinta">
                  Uso expressões da minha região
                </p>
                <p className="text-tinta-2">
                  {campos.regional?.usa
                    ? "Ligado: os posts podem usar o seu jeito de falar. Se o post fala com gente de fora da sua região, a fala fica neutra."
                    : "Desligado: os posts usam um português que qualquer brasileiro entende."}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!!campos.regional?.usa}
                aria-labelledby={`${idChave}-regional`}
                onClick={() => mudar({ regional: campos.regional?.usa ? { usa: false, jeito: "" } : { usa: true, jeito: campos.regional?.jeito ?? "" } })}
                className="-my-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                <span aria-hidden="true" className={`inline-flex h-7 w-12 items-center rounded-full transition-colors ${campos.regional?.usa ? "bg-tinta" : "bg-tinta/50"}`}>
                  <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${campos.regional?.usa ? "translate-x-6" : "translate-x-1"}`} />
                </span>
              </button>
            </div>
            {campos.regional?.usa && (
              <label className="mt-3 block text-sm font-medium text-tinta-2">
                Qual jeito?
                <input
                  name="jeito_regional"
                  value={campos.regional.jeito}
                  onChange={(e) => mudar({ regional: { usa: true, jeito: e.target.value } })}
                  maxLength={LIMITE_JEITO}
                  placeholder="Ex.: o jeito da minha cidade"
                  autoComplete="off"
                  className={`${CAMPO} mt-1`}
                />
              </label>
            )}
            {!campos.regional && detectado && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-tinta/10 pt-3 text-sm">
                <p className="min-w-0 text-tinta-2">{fraseDaLeitura(detectado)}</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => mudar({ regional: { usa: true, jeito: detectado.jeito === "regional" || detectado.jeito === "com tu" ? "" : detectado.jeito } })}
                    className="inline-flex min-h-11 items-center px-3 font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                  >
                    É isso
                  </button>
                  <button
                    type="button"
                    onClick={() => mudar({ regional: { usa: false, jeito: "" } })}
                    className="inline-flex min-h-11 items-center px-3 font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                  >
                    Não uso
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={salvando || iguais(campos, salvos)}
              aria-busy={salvando}
              className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30"
            >
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </form>
      )}
      {aviso && (
        <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`mt-3 text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
