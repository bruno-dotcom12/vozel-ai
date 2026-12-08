"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { lerSessao, mensagemDeApagar, navegacao, pedirParaApagarConta } from "@/lib/client/conta";

const TITULO_SECAO = "font-display text-xl font-semibold tracking-[-0.015em] sm:text-2xl";
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";
const ABRIR = `inline-flex min-h-11 items-center text-sm text-pauta-escura underline decoration-pauta-escura/40 underline-offset-4 transition-colors hover:decoration-pauta-escura ${FOCO}`;
const CAMPO = "w-full rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none";
const SECUNDARIO = `tocavel inline-flex h-11 items-center rounded-full border border-tinta/20 bg-white px-5 text-sm font-semibold text-tinta transition-colors hover:border-tinta disabled:cursor-not-allowed disabled:opacity-40 ${FOCO}`;
const PERIGO = `tocavel inline-flex h-11 items-center rounded-full bg-pauta-escura px-5 text-sm font-semibold text-white transition-colors hover:bg-pauta-funda disabled:cursor-not-allowed disabled:opacity-40 ${FOCO}`;

/**
 * R18: apagar a própria conta, no fim de Sobre você (direito de apagar da LGPD, o mesmo que a Política de Privacidade promete).
 * Fechado, é um link discreto. Aberto, diz o que se perde e que não volta, e só libera o botão quando a pessoa digita o e-mail
 * da conta. O servidor confere o e-mail de novo. Pronto, a sessão já não vale: o botão final leva ao início.
 */
export function ApagarConta() {
  const idTitulo = useId();
  const idCampo = useId();
  const idErro = useId();
  const idPainel = useId();
  // undefined: lendo a sessão. null: não deu para saber o e-mail.
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [fase, setFase] = useState<"pronto" | "apagando" | "feito">("pronto");
  const [erro, setErro] = useState("");
  const enviando = useRef(false);
  const campo = useRef<HTMLInputElement>(null);
  const abrir = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let vivo = true;
    lerSessao().then(
      (s) => vivo && setEmail(s.email),
      () => vivo && setEmail(null),
    );
    return () => {
      vivo = false;
    };
  }, []);
  useEffect(() => {
    if (aberto) campo.current?.focus();
  }, [aberto, email]);

  const confere = !!email && texto.trim().toLowerCase() === email.toLowerCase();

  function fechar() {
    setAberto(false);
    setTexto("");
    setErro("");
    queueMicrotask(() => abrir.current?.focus());
  }

  async function apagar() {
    if (!confere || enviando.current) return;
    enviando.current = true;
    setErro("");
    setFase("apagando");
    try {
      await pedirParaApagarConta(texto);
      setFase("feito");
    } catch (e) {
      setErro(mensagemDeApagar(e));
      setFase("pronto");
    } finally {
      enviando.current = false;
    }
  }

  return (
    <section aria-labelledby={idTitulo} className="mt-14 border-t border-tinta/10 pt-6">
      <h3 id={idTitulo} className={TITULO_SECAO}>
        Sua conta
      </h3>

      {fase === "feito" ? (
        <div className="mt-4 max-w-xl rounded-3xl border border-tinta/10 bg-white px-5 py-5">
          <p role="status" className="font-semibold text-tinta">
            A sua conta foi apagada.
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-tinta-2">Já saímos da sua conta. Se um dia quiser voltar, é só criar uma nova.</p>
          <button type="button" onClick={() => navegacao.ir("/")} className={`mt-4 ${SECUNDARIO}`}>
            Ir para o início
          </button>
        </div>
      ) : (
        <>
          <p className="mt-1.5 max-w-xl text-sm text-tinta-3">Quer sair de vez? Você pode apagar a conta e tudo o que está nela.</p>
          {!aberto && (
            <button ref={abrir} type="button" onClick={() => setAberto(true)} className={`mt-2 ${ABRIR}`}>
              Apagar minha conta
            </button>
          )}
          {aberto && (
            <div
              role="group"
              aria-labelledby={idPainel}
              onKeyDown={(e) => {
                if (e.key === "Escape" && fase !== "apagando") fechar();
              }}
              className="mt-4 max-w-xl rounded-3xl border border-pauta/40 bg-white px-5 py-5"
            >
              <h4 id={idPainel} className="font-semibold text-tinta">
                Apagar a minha conta
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-tinta-2">Isto apaga a conta inteira e não tem como desfazer. Vai embora:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-tinta-2">
                <li>o seu login e tudo o que você contou: história, marca, entrevistas e as escolhas que fez nas pautas;</li>
                <li>as pautas, os posts, as artes e os roteiros;</li>
                <li>as fotos, vídeos e áudios que você enviou e as fotos criadas com IA;</li>
                <li>as redes que você ligou deixam de publicar por aqui.</li>
              </ul>
              <p className="mt-3 text-sm leading-relaxed text-tinta-2">
                Posts que já saíram nas suas redes continuam lá, e a autorização de cada rede continua do lado dela: você tira nas configurações do Instagram ou do LinkedIn.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-tinta-2">
                Ficam só os registros de cobrança e de uso do serviço e as cópias de segurança, que são substituídas em até 30 dias. Os detalhes estão na{" "}
                <Link href="/privacidade" target="_blank" className="underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta">
                  Política de Privacidade
                </Link>
                .
              </p>

              {email === undefined && <p className="mt-4 text-sm text-tinta-3">Conferindo a sua conta…</p>}
              {email === null && (
                <p className="mt-4 text-sm text-tinta-2">Não conseguimos confirmar o e-mail da conta agora. Recarregue a página e tente de novo.</p>
              )}
              {email && (
                <div className="mt-4">
                  <label htmlFor={idCampo} className="block text-sm font-medium text-tinta">
                    Para confirmar, digite o e-mail da conta: <span className="break-all font-semibold">{email}</span>
                  </label>
                  <input
                    ref={campo}
                    id={idCampo}
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    disabled={fase === "apagando"}
                    aria-invalid={!!erro}
                    aria-describedby={erro ? idErro : undefined}
                    className={`mt-2 ${CAMPO}`}
                  />
                </div>
              )}
              {erro && (
                <p id={idErro} role="alert" className="mt-3 text-sm font-medium text-pauta-escura">
                  {erro}
                </p>
              )}
              <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm text-tinta-3">
                {fase === "apagando" ? "Apagando a conta. Isso pode levar alguns instantes, não feche a página." : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {email && (
                  <button type="button" onClick={() => void apagar()} disabled={!confere || fase === "apagando"} className={PERIGO}>
                    Apagar tudo e sair
                  </button>
                )}
                <button type="button" onClick={fechar} disabled={fase === "apagando"} className={SECUNDARIO}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
