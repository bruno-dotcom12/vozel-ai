"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { definirNovaSenha, ErroConta, mensagemDaConta, navegacao } from "@/lib/client/conta";

const CAMPO =
  "mt-2 h-12 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-5 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none aria-[invalid=true]:border-pauta-escura";
const BOTAO =
  "tocavel h-12 w-full rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-progress disabled:opacity-60";

/** Senha nova depois do link de "Esqueci a senha". Pronto: segue para o app. */
export function NovaSenha() {
  const id = useId();
  const [senha, setSenha] = useState("");
  const [repetida, setRepetida] = useState("");
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [venceu, setVenceu] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setErro("");
    setVenceu(false);
    if (senha.length < 8) return setErro("A senha precisa ter pelo menos 8 caracteres.");
    if (senha !== repetida) return setErro("As duas senhas não estão iguais. Digite de novo.");
    setOcupado(true);
    try {
      await definirNovaSenha(senha);
      navegacao.ir("/app");
    } catch (err) {
      setErro(mensagemDaConta(err));
      setVenceu(err instanceof ErroConta && err.status === 401);
      setOcupado(false);
    }
  }

  const erroId = `${id}-erro`;
  return (
    <div className="animate-subir">
      <h1 className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl">Escolha a senha nova</h1>
      <p className="mt-3 text-lg leading-relaxed text-tinta-2">Pelo menos 8 caracteres. Depois é só entrar com ela.</p>
      <form
        onSubmit={enviar}
        noValidate
        className="mt-8 space-y-4 rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-8"
      >
        <div>
          <label htmlFor={`${id}-senha`} className="block text-sm font-semibold text-tinta">
            Senha nova
          </label>
          <input
            id={`${id}-senha`}
            type={ver ? "text" : "password"}
            autoComplete="new-password"
            value={senha}
            maxLength={72}
            onChange={(e) => setSenha(e.target.value)}
            aria-invalid={!!erro && !venceu}
            aria-describedby={erro ? erroId : undefined}
            className={CAMPO}
          />
        </div>
        <div>
          <label htmlFor={`${id}-repetida`} className="block text-sm font-semibold text-tinta">
            Repita a senha
          </label>
          <input
            id={`${id}-repetida`}
            type={ver ? "text" : "password"}
            autoComplete="new-password"
            value={repetida}
            maxLength={72}
            onChange={(e) => setRepetida(e.target.value)}
            aria-invalid={!!erro && !venceu}
            aria-describedby={erro ? erroId : undefined}
            className={CAMPO}
          />
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-tinta-2">
          <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} className="h-5 w-5 accent-pauta-escura" />
          Mostrar as senhas
        </label>
        <button type="submit" disabled={ocupado} className={BOTAO}>
          {ocupado ? "Salvando..." : "Salvar e entrar"}
        </button>
        {erro && (
          <div id={erroId} role="alert" className="text-sm text-pauta-escura">
            <p>{erro}</p>
            {venceu && (
              <Link href="/entrar?aba=esqueci" className="mt-1 inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">
                Pedir outro link
              </Link>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
