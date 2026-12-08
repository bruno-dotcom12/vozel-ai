"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type Estado = { fase: "enviando" } | { fase: "pronto"; email?: string } | { fase: "erro"; mensagem: string } | { fase: "sem-token" };

const TITULO = "text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl";
const LINK = "inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-4 hover:decoration-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

/** Descadastra ao abrir e diz o resultado. Falhou: explica e deixa tentar de novo, sem pedir login. */
export function ConfirmarDescadastro({ token, nome = "a pauta de domingo" }: { token: string; nome?: string }) {
  const [estado, setEstado] = useState<Estado>(token ? { fase: "enviando" } : { fase: "sem-token" });
  const titulo = useRef<HTMLHeadingElement>(null);

  const descadastrar = useCallback(async () => {
    setEstado({ fase: "enviando" });
    try {
      const r = await fetch("/api/email/descadastro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token }) });
      const corpo = (await r.json().catch(() => ({}))) as { ok?: boolean; email?: string; erro?: string };
      if (r.ok && corpo.ok) setEstado({ fase: "pronto", email: corpo.email });
      else
        setEstado({
          fase: "erro",
          mensagem: r.status === 400 || r.status === 404 ? "Este link não é válido. Use o link do e-mail mais recente ou desligue em Sobre você, na sua conta." : "Não deu para concluir agora. Tente de novo em alguns segundos.",
        });
    } catch {
      setEstado({ fase: "erro", mensagem: "Sem conexão agora. Confira a internet e tente de novo." });
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o clique no e-mail é a confirmação; aqui só executa.
    if (token) void descadastrar();
  }, [token, descadastrar]);

  // O resultado ganha o foco, para o leitor de tela anunciar o que aconteceu.
  useEffect(() => {
    if (estado.fase !== "enviando") titulo.current?.focus();
  }, [estado.fase]);

  if (estado.fase === "enviando") {
    return (
      <p role="status" className="text-lg text-tinta-2">
        Desligando {nome}…
      </p>
    );
  }

  if (estado.fase === "sem-token") {
    return (
      <section aria-labelledby="descadastro-titulo">
        <h1 id="descadastro-titulo" ref={titulo} tabIndex={-1} className={`${TITULO} outline-none`}>
          Falta o código do link
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-tinta-2">
          Abra o link &quot;Parar de receber&quot; direto do e-mail. Se preferir, desligue em Sobre você, na sua conta.
        </p>
        <Link href="/app" className={`mt-6 text-tinta ${LINK}`}>
          Ir para a minha conta
        </Link>
      </section>
    );
  }

  if (estado.fase === "erro") {
    return (
      <section aria-labelledby="descadastro-titulo">
        <h1 id="descadastro-titulo" ref={titulo} tabIndex={-1} className={`${TITULO} outline-none`}>
          Ainda não saímos da lista
        </h1>
        <p role="alert" className="mt-4 text-lg leading-relaxed text-tinta-2">
          {estado.mensagem}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
          <button
            type="button"
            onClick={() => void descadastrar()}
            className="tocavel inline-flex h-12 items-center rounded-full bg-tinta px-6 font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Tentar de novo
          </button>
          <Link href="/app" className={`text-tinta-2 ${LINK}`}>
            Desligar na minha conta
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="descadastro-titulo">
      <h1 id="descadastro-titulo" ref={titulo} tabIndex={-1} className={`${TITULO} outline-none`}>
        Pronto. Você não vai mais receber {nome}.
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-tinta-2">
        {estado.email ? `Tiramos ${estado.email} da lista. ` : ""}Sua conta e suas pautas continuam como estão. Se mudar de ideia, é só ligar de novo em Sobre você.
      </p>
      <Link href="/app" className={`mt-6 text-tinta ${LINK}`}>
        Ir para a minha conta
      </Link>
    </section>
  );
}
