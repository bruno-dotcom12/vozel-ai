"use client";

import { useEffect, useId, useState } from "react";
import { aprovarMaterial, lerMaterial, urlPreviaMaterial, type EstadoMaterial } from "@/lib/client/material";
import { LIMITES_MATERIAL } from "@/lib/caixa/contrato-onda-c";
import { linkDoContato, type ContatoMaterial, type TipoContato } from "@/lib/material/dm";
import { palavraDaChamada } from "@/lib/motor/chamada-material";
import { definirPalavraAprovada, legendaParaMostrar } from "./palavraMaterial";

const CAMPO =
  "h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const TIPOS: { id: TipoContato; nome: string; rotulo: string; exemplo: string }[] = [
  { id: "whatsapp", nome: "WhatsApp", rotulo: "WhatsApp com DDD", exemplo: "(19) 99876-5432" },
  { id: "agenda", nome: "Agenda", rotulo: "Link da agenda", exemplo: "cal.com/seu-nome" },
  { id: "site", nome: "Site", rotulo: "Endereço do site", exemplo: "seusite.com.br" },
];

/** A palavra como vale: maiúsculas, letras e números, sem espaço (até 30). */
const palavraDaTela = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LIMITES_MATERIAL.palavra);

function contatoValido(c: ContatoMaterial, postId: string) {
  try {
    linkDoContato(c, { id: postId, gancho: "", slides: [] });
    return true;
  } catch {
    return false;
  }
}

type Form = { palavra: string; texto: string; tipo: TipoContato; valores: Record<TipoContato, string> };
const formDe = (m: EstadoMaterial): Form => ({
  palavra: m.palavra,
  texto: m.texto_dm,
  tipo: m.contato.tipo,
  valores: { whatsapp: "", agenda: "", site: "", [m.contato.tipo]: m.contato.valor },
});
const igual = (a: Form, b: Form) => a.palavra === b.palavra && a.texto.trim() === b.texto.trim() && a.tipo === b.tipo && a.valores[a.tipo].trim() === b.valores[b.tipo].trim();

/**
 * "Material por DM" na revisão do post com item salvável (Rodada 11, Onda C): quem comenta a palavra recebe, por DM, o
 * texto aprovado aqui e o PDF do carrossel com o contato do founder. Começa recolhido; sem aprovação nada sai sozinho,
 * e mudar o material aprovado pede aprovar de novo. Só com a conta.
 */
export function MaterialPorDm({ postId, legenda = "" }: { postId: string; /** A legenda do Instagram guardada (com a palavra sugerida). */ legenda?: string }) {
  const id = useId();
  const [aberto, setAberto] = useState(false);
  const [salvo, setSalvo] = useState<EstadoMaterial | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [erroCarga, setErroCarga] = useState(false);
  const [aprovando, setAprovando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    lerMaterial(postId).then(
      (lido) => {
        if (!vivo) return;
        // Sem material salvo, a sugestão é a palavra que a legenda já pede (auditoria da noite, A3: o painel sugeria
        // MATERIAL com a legenda dizendo ESCOLHER). Sem a chamada na legenda, fica a do material.
        const m = lido.salvo ? lido : { ...lido, palavra: palavraDaChamada(legenda) ?? lido.palavra };
        setSalvo(m);
        setForm(formDe(m));
        definirPalavraAprovada(postId, m.aprovado_em ? m.palavra : null);
      },
      () => vivo && setErroCarga(true),
    );
    return () => {
      vivo = false;
    };
    // A legenda só entra na primeira leitura: mudar a legenda depois não reabre o formulário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId]);

  const contato: ContatoMaterial | null = form ? { tipo: form.tipo, valor: form.valores[form.tipo].trim() } : null;
  const valido = !!form && !!contato && form.palavra.length >= 3 && !!form.texto.trim() && contatoValido(contato, postId);
  const aprovado = !!salvo?.aprovado_em;
  const mudou = !!form && !!salvo && !igual(form, formDe(salvo));
  const palavra = form?.palavra || salvo?.palavra || "";
  const quemManda = /a gente te manda/.test(legenda) ? "a gente te manda" : "eu te mando";
  // A legenda guardada tem a palavra sugerida; aprovada com outra, a publicação troca (a Forja faz na hora de publicar).
  const trocaNaLegenda = aprovado && !!salvo && !!legenda && legendaParaMostrar(legenda, salvo.palavra) !== legenda;

  const situacao = !salvo
    ? "Ainda não aprovado. Nada sai sozinho."
    : aprovado && !mudou
      ? `Aprovado: quem comentar ${salvo.palavra} recebe a DM com o PDF.`
      : aprovado && mudou
        ? "Você mudou o material. Aprove de novo para valer."
        : "Ainda não aprovado. Nada sai sozinho.";

  const mudar = (m: Partial<Form>) => {
    setForm((f) => (f ? { ...f, ...m } : f));
    setAviso(null);
  };

  async function aprovar() {
    if (!form || !contato || !valido || aprovando) return;
    setAprovando(true);
    setAviso(null);
    try {
      const m = await aprovarMaterial(postId, { palavra: form.palavra, texto_dm: form.texto.trim(), contato });
      setSalvo(m);
      setForm(formDe(m));
      definirPalavraAprovada(postId, m.palavra);
      setAviso({ tipo: "ok", texto: `Pronto. Quem comentar ${m.palavra} recebe a DM com o PDF.` });
    } catch {
      setAviso({ tipo: "erro", texto: "Não deu para aprovar agora. Tente de novo." });
    } finally {
      setAprovando(false);
    }
  }

  if (erroCarga) return null;
  const tipoAtual = TIPOS.find((t) => t.id === form?.tipo) ?? TIPOS[0];

  return (
    <section aria-labelledby={`${id}-titulo`} className="mt-3 rounded-2xl border border-tinta/10 bg-white">
      <h4 id={`${id}-titulo`} className="m-0">
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-controls={`${id}-conteudo`}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
        >
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-tinta">Material por DM</span>
            <span className={`block text-xs ${aprovado && !mudou ? "text-aprovado" : mudou ? "text-pauta-escura" : "text-tinta-3"}`}>{situacao}</span>
            {trocaNaLegenda && <span className="block text-xs text-tinta-2">{`A legenda vai sair com: Comenta ${salvo!.palavra}`}</span>}
          </span>
          <span aria-hidden="true" className={`shrink-0 text-xl text-tinta-3 transition-transform ${aberto ? "rotate-45" : ""}`}>
            +
          </span>
        </button>
      </h4>
      <div id={`${id}-conteudo`} hidden={!aberto} className="space-y-4 px-4 pb-4">
        {!form ? (
          <div className="h-32 animate-pulse rounded-2xl bg-papel" aria-label="Carregando o material" />
        ) : (
          <>
            <p className="text-sm leading-relaxed text-tinta-2">Quem comentar a palavra recebe por DM este texto e o PDF do carrossel com o seu contato no fim.</p>
            <label className="block text-sm font-medium text-tinta-2">
              Palavra
              <input value={form.palavra} onChange={(e) => mudar({ palavra: palavraDaTela(e.target.value) })} autoComplete="off" className={`${CAMPO} mt-1 font-semibold tracking-wide`} />
            </label>
            <p className="-mt-2 text-xs text-tinta-3">{`Na legenda, termine com: Comenta ${palavra || "PALAVRA"} que ${quemManda} em PDF para salvar.`}</p>
            <label className="block text-sm font-medium text-tinta-2">
              Texto da DM
              <textarea
                value={form.texto}
                onChange={(e) => mudar({ texto: e.target.value })}
                maxLength={LIMITES_MATERIAL.texto_dm}
                rows={5}
                className="mt-1 block w-full resize-y rounded-3xl border border-tinta/20 bg-white px-4 py-3 text-base leading-relaxed outline-none transition-colors focus:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              />
            </label>
            <p className="-mt-3 text-right text-xs tabular-nums text-tinta-3">{`${form.texto.length} de ${LIMITES_MATERIAL.texto_dm}`}</p>
            <fieldset>
              <legend className="text-sm font-medium text-tinta-2">Contato no fim do PDF</legend>
              <div role="radiogroup" aria-label="Contato no fim do PDF" className="mt-1.5 flex flex-wrap gap-2">
                {TIPOS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={form.tipo === t.id}
                    onClick={() => mudar({ tipo: t.id })}
                    className={`tocavel inline-flex h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta ${form.tipo === t.id ? "border-tinta bg-tinta text-papel" : "border-tinta/15 bg-white text-tinta hover:border-tinta/40"}`}
                  >
                    {t.nome}
                  </button>
                ))}
              </div>
              <label className="mt-3 block text-sm font-medium text-tinta-2">
                {tipoAtual.rotulo}
                <input
                  value={form.valores[form.tipo]}
                  onChange={(e) => mudar({ valores: { ...form.valores, [form.tipo]: e.target.value } })}
                  inputMode={form.tipo === "whatsapp" ? "tel" : "url"}
                  placeholder={tipoAtual.exemplo}
                  autoComplete="off"
                  className={`${CAMPO} mt-1`}
                />
              </label>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {valido && contato ? (
                <a href={urlPreviaMaterial(postId, contato)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-tinta underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta">
                  Ver a prévia do PDF
                </a>
              ) : (
                <span className="text-xs text-tinta-3">Escreva o contato para ver a prévia.</span>
              )}
              <button
                type="button"
                onClick={() => void aprovar()}
                disabled={!valido || aprovando || (aprovado && !mudou)}
                aria-busy={aprovando}
                className="tocavel inline-flex h-11 items-center rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:bg-tinta/30"
              >
                {aprovando ? "Aprovando…" : aprovado && mudou ? "Aprovar de novo" : "Aprovar material"}
              </button>
            </div>
          </>
        )}
        {aviso && (
          <p role={aviso.tipo === "erro" ? "alert" : "status"} className={`text-sm ${aviso.tipo === "erro" ? "text-pauta-escura" : "text-tinta-2"}`}>
            {aviso.texto}
          </p>
        )}
      </div>
    </section>
  );
}
