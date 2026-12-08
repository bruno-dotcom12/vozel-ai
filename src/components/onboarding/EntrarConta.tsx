"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  criarConta,
  enderecoDoGoogle,
  googleNaTela,
  entrarComSenha,
  ErroConta,
  lerSessao,
  mensagemDaConta,
  navegacao,
  pedirNovaSenha,
  reenviarConfirmacao,
} from "@/lib/client/conta";
import { voltaSegura } from "@/lib/auth/retorno";
import type { ControleConta } from "./useConta";

const CAMPO =
  "h-12 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-5 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none aria-[invalid=true]:border-pauta-escura";
const BOTAO =
  "tocavel h-12 w-full shrink-0 rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-progress disabled:opacity-60";
const BOTAO_GOOGLE =
  "tocavel flex h-12 w-full items-center justify-center gap-3 rounded-full border border-tinta/20 bg-white px-5 text-base font-semibold text-tinta transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-progress disabled:opacity-60";
const LINK =
  "inline-flex min-h-11 items-center text-sm font-medium text-tinta-2 underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta disabled:cursor-not-allowed disabled:opacity-40";
const ROTULO = "block text-sm font-semibold text-tinta";
/** Segundos até poder pedir outro e-mail. */
const INTERVALO_REENVIO = 30;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LISTA = "/lista-de-espera#inscricao";

type Aba = "entrar" | "criar";
type Etapa = "form" | "confira" | "esqueci" | "esqueci-enviado";

/** Página atual do app, sem os avisos da tela, para o link do e-mail abrir no mesmo ponto. */
function paginaAtual(): string {
  const u = new URL(window.location.href);
  for (const k of ["entrar", "aba"]) u.searchParams.delete(k);
  return u.pathname + (u.search || "");
}

function GoogleG() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/**
 * Entrar e criar conta. Duas abas ("Entrar" e "Criar conta"), com o Google no topo das duas.
 * - Dentro do /app (TelaAjustes), recebe `conta` e avisa quando a pessoa entrou.
 * - Na página /entrar, sem `conta`: confere se já há sessão e, ao entrar, vai para a `volta` (o /app por padrão).
 * Depois de criar a conta, a tela "Confira seu e-mail" (com reenviar): a conta só fica pronta com o link.
 */
export function EntrarConta({ conta, volta: voltaDada }: { conta?: ControleConta; volta?: string }) {
  const id = useId();
  const [aba, setAba] = useState<Aba>("entrar");
  const [etapa, setEtapa] = useState<Etapa>("form");
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [verSenha, setVerSenha] = useState(false);
  const [termos, setTermos] = useState(false);
  const [ocupado, setOcupado] = useState<"" | "form" | "google" | "reenviar">("");
  const [erro, setErro] = useState("");
  const [codigoErro, setCodigoErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [espera, setEspera] = useState(0);
  const [indisponivel, setIndisponivel] = useState(false);
  const [conferindo, setConferindo] = useState(!conta);
  const titulo = useRef<HTMLHeadingElement>(null);
  const abas = useRef<Record<Aba, HTMLButtonElement | null>>({ entrar: null, criar: null });

  /** Para onde voltar depois de entrar: a página atual do app (dentro dele) ou a `volta` da busca (na /entrar). */
  function destino(): string {
    if (conta) return paginaAtual();
    if (voltaDada) return voltaSegura(voltaDada);
    return voltaSegura(new URL(window.location.href).searchParams.get("volta"));
  }

  function concluir(e: string | null) {
    if (conta) conta.entrou(e);
    else navegacao.ir(destino());
  }

  // Avisos que chegam pelo endereço: link vencido e a aba pedida. O endereço fica limpo depois.
  useEffect(() => {
    const u = new URL(window.location.href);
    const pedida = u.searchParams.get("aba");
    const falhou = u.searchParams.get("entrar") === "falhou";
    if (!pedida && !falhou) return;
    if (pedida === "criar") setAba("criar");
    if (pedida === "esqueci") setEtapa("esqueci");
    if (falhou) {
      setErro(
        pedida === "esqueci"
          ? "O link para trocar a senha venceu ou foi aberto em outro navegador. Peça outro abaixo."
          : "O link do e-mail venceu ou foi aberto em outro navegador. Se você acabou de criar a conta, ela já pode estar confirmada: tente entrar com e-mail e senha.",
      );
    }
    window.history.replaceState(null, "", paginaAtual());
  }, []);

  // Na /entrar: quem já tem sessão vai direto; login desligado no servidor mostra um aviso no lugar do formulário.
  useEffect(() => {
    if (conta) return;
    let vivo = true;
    lerSessao()
      .then((s) => {
        if (!vivo) return;
        if (!s.ligada) setIndisponivel(true);
        else if (s.dentro) navegacao.ir(destino());
      })
      .catch(() => {})
      .finally(() => vivo && setConferindo(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta]);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  // Quem confirmou o e-mail (ou entrou) em outra aba volta para esta já logado.
  useEffect(() => {
    if (etapa !== "confira") return;
    const conferir = () => {
      if (document.visibilityState !== "visible") return;
      lerSessao()
        .then((s) => {
          if (s.dentro) concluir(s.email ?? email);
        })
        .catch(() => {});
    };
    window.addEventListener("focus", conferir);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      window.removeEventListener("focus", conferir);
      document.removeEventListener("visibilitychange", conferir);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etapa, email]);

  function limparAvisos() {
    setErro("");
    setCodigoErro("");
    setAviso("");
  }

  function irPara(nova: Etapa, novaAba?: Aba) {
    limparAvisos();
    if (novaAba) setAba(novaAba);
    setEtapa(nova);
    setTimeout(() => titulo.current?.focus(), 0);
  }

  function falhar(err: unknown) {
    setErro(mensagemDaConta(err));
    setCodigoErro(err instanceof ErroConta ? err.codigo : "");
  }

  function emailValido(): boolean {
    if (EMAIL_OK.test(email.trim())) return true;
    setErro("Confira o e-mail. Parece que falta alguma coisa.");
    setCodigoErro("email");
    return false;
  }

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    limparAvisos();
    if (!emailValido()) return;
    if (!senha) {
      setErro("Digite a sua senha.");
      setCodigoErro("senha");
      return;
    }
    setOcupado("form");
    try {
      const r = await entrarComSenha(email, senha);
      concluir(r.email);
    } catch (err) {
      falhar(err);
      setOcupado("");
    }
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    limparAvisos();
    if (!nome.trim()) {
      setErro("Conte como você se chama.");
      setCodigoErro("nome");
      return;
    }
    if (!emailValido()) return;
    if (senha.length < 8) {
      setErro("A senha precisa ter pelo menos 8 caracteres.");
      setCodigoErro("senha");
      return;
    }
    if (!termos) {
      setErro("Para criar a conta, marque que você aceita os termos.");
      setCodigoErro("termos");
      return;
    }
    setOcupado("form");
    try {
      await criarConta({ nome, email, senha, termos, volta: destino() });
      setSenha("");
      setEspera(INTERVALO_REENVIO);
      irPara("confira");
    } catch (err) {
      falhar(err);
    } finally {
      setOcupado("");
    }
  }

  async function reenviar() {
    if (ocupado || espera > 0) return;
    limparAvisos();
    if (!emailValido()) return;
    setOcupado("reenviar");
    try {
      await reenviarConfirmacao(email, destino());
      setEspera(INTERVALO_REENVIO);
      if (etapa === "confira") setAviso("Mandamos outro e-mail.");
      else irPara("confira");
    } catch (err) {
      falhar(err);
    } finally {
      setOcupado("");
    }
  }

  async function esqueci(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    limparAvisos();
    if (!emailValido()) return;
    setOcupado("form");
    try {
      await pedirNovaSenha(email);
      irPara("esqueci-enviado");
    } catch (err) {
      falhar(err);
    } finally {
      setOcupado("");
    }
  }

  async function google() {
    if (ocupado) return;
    limparAvisos();
    setOcupado("google");
    try {
      navegacao.ir(await enderecoDoGoogle(destino()));
    } catch (err) {
      falhar(err);
      setOcupado("");
    }
  }

  function teclaNaAba(e: React.KeyboardEvent) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const proxima: Aba = e.key === "Home" ? "entrar" : e.key === "End" ? "criar" : aba === "entrar" ? "criar" : "entrar";
    limparAvisos();
    setAba(proxima);
    abas.current[proxima]?.focus();
  }

  if (conta?.fase === "verificando" || conferindo) {
    return (
      <div role="status" aria-live="polite">
        <div className="h-9 w-64 animate-pulse rounded-full bg-papel-2" />
        <div className="mt-4 h-5 w-80 max-w-full animate-pulse rounded-full bg-papel-2" />
        <span className="sr-only">Conferindo se você já entrou</span>
      </div>
    );
  }

  if (indisponivel) {
    return (
      <div className="animate-subir">
        <h1 className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl">Entrar ainda não está disponível</h1>
        <p className="mt-3 text-lg leading-relaxed text-tinta-2">
          Estamos abrindo aos poucos. Entre na lista de espera e avisamos por e-mail.{" "}
          <a href={LISTA} className="font-semibold text-tinta underline underline-offset-4">
            Ir para a lista de espera
          </a>
        </p>
      </div>
    );
  }

  const erroId = `${id}-erro`;
  const descrito = (campo: string) => (erro && (codigoErro === campo || (campo === "email" && codigoErro === "invalid_input")) ? erroId : undefined);
  const invalido = (campo: string) => !!descrito(campo);

  const cabecalho: Record<Etapa, { h: string; p: React.ReactNode }> = {
    form:
      aba === "entrar"
        ? {
            h: conta ? "Entre para guardar suas respostas" : "Entre no vozel.ai",
            p: "Tudo o que você responder fica salvo na sua conta e volta em qualquer aparelho.",
          }
        : { h: "Crie sua conta", p: "Por enquanto, só para convidados. Use o e-mail em que você recebeu o convite." },
    confira: {
      h: "Confira seu e-mail",
      p: (
        <>
          Mandamos um link para <strong className="font-semibold text-tinta">{email.trim()}</strong>. Clique nele para confirmar a conta. Depois é só
          entrar com seu e-mail e senha.
        </>
      ),
    },
    esqueci: { h: "Criar uma senha nova", p: "Digite o e-mail da sua conta. Mandamos um link para você escolher a senha nova." },
    "esqueci-enviado": {
      h: "Confira seu e-mail",
      p: (
        <>
          Se houver uma conta com <strong className="font-semibold text-tinta">{email.trim()}</strong>, mandamos um link para criar a senha nova. Abra o
          link neste mesmo navegador.
        </>
      ),
    },
  };

  const mensagens = (
    <>
      {erro && (
        <div id={erroId} role="alert" className="mt-4 text-sm text-pauta-escura">
          <p>{erro}</p>
          {codigoErro === "sem_convite" && (
            <a href={LISTA} className="mt-1 inline-flex min-h-11 items-center font-semibold text-tinta underline underline-offset-4">
              Entrar na lista de espera
            </a>
          )}
          {codigoErro === "email_nao_confirmado" && (
            <button type="button" onClick={() => void reenviar()} disabled={!!ocupado || espera > 0} className={LINK}>
              {ocupado === "reenviar" ? "Enviando..." : espera > 0 ? `Reenviar o e-mail em ${espera}s` : "Reenviar o e-mail"}
            </button>
          )}
        </div>
      )}
      {aviso && !erro && (
        <p role="status" className="mt-4 text-sm text-tinta-2">
          {aviso}
        </p>
      )}
    </>
  );

  const campoEmail = (
    <div>
      <label htmlFor={`${id}-email`} className={ROTULO}>
        E-mail
      </label>
      <input
        id={`${id}-email`}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="voce@suaempresa.com.br"
        aria-invalid={invalido("email")}
        aria-describedby={descrito("email")}
        className={`${CAMPO} mt-2`}
      />
    </div>
  );

  const campoSenha = (nova: boolean) => (
    <div>
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={`${id}-senha`} className={ROTULO}>
          Senha
        </label>
        {!nova && (
          <button type="button" onClick={() => irPara("esqueci")} className={LINK}>
            Esqueci a senha
          </button>
        )}
      </div>
      <div className="relative mt-2">
        <input
          id={`${id}-senha`}
          type={verSenha ? "text" : "password"}
          autoComplete={nova ? "new-password" : "current-password"}
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          minLength={nova ? 8 : undefined}
          maxLength={72}
          aria-invalid={invalido("senha")}
          aria-describedby={[nova ? `${id}-dica` : "", descrito("senha") ?? ""].filter(Boolean).join(" ") || undefined}
          className={`${CAMPO} pr-24`}
        />
        <button
          type="button"
          onClick={() => setVerSenha((v) => !v)}
          aria-pressed={verSenha}
          aria-controls={`${id}-senha`}
          className="absolute inset-y-0 right-1 my-1 rounded-full px-4 text-sm font-medium text-tinta-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-tinta"
        >
          {verSenha ? "Ocultar" : "Mostrar"}
        </button>
      </div>
      {nova && (
        <p id={`${id}-dica`} className="mt-2 text-sm text-tinta-3">
          Pelo menos 8 caracteres.
        </p>
      )}
    </div>
  );

  const { h, p } = cabecalho[etapa];

  return (
    <div className="animate-subir">
      <h1 ref={titulo} tabIndex={-1} className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] outline-none sm:text-4xl">
        {h}
      </h1>
      <p className="mt-3 text-lg leading-relaxed text-tinta-2">{p}</p>

      <div className="mt-8 rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-8">
        {etapa === "form" && (
          <>
            <div role="tablist" aria-label="Entrar ou criar conta" className="grid grid-cols-2 gap-1 rounded-full bg-papel-2 p-1">
              {(["entrar", "criar"] as const).map((a) => (
                <button
                  key={a}
                  ref={(el) => {
                    abas.current[a] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${id}-aba-${a}`}
                  aria-selected={aba === a}
                  aria-controls={`${id}-painel`}
                  tabIndex={aba === a ? 0 : -1}
                  onKeyDown={teclaNaAba}
                  onClick={() => {
                    limparAvisos();
                    setAba(a);
                  }}
                  className={`tocavel h-11 rounded-full text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta ${
                    aba === a ? "bg-white text-tinta shadow-sm" : "text-tinta-2 hover:text-tinta"
                  }`}
                >
                  {a === "entrar" ? "Entrar" : "Criar conta"}
                </button>
              ))}
            </div>

            <div role="tabpanel" id={`${id}-painel`} aria-labelledby={`${id}-aba-${aba}`} className="mt-6">
              {googleNaTela() && <>
                <button type="button" onClick={() => void google()} disabled={!!ocupado} className={BOTAO_GOOGLE}>
                  <GoogleG />
                  {ocupado === "google" ? "Abrindo o Google..." : "Entrar com Google"}
                </button>

                <div className="my-6 flex items-center gap-3 text-sm text-tinta-3" aria-hidden="true">
                  <span className="h-px flex-1 bg-tinta/10" />
                  ou com e-mail
                  <span className="h-px flex-1 bg-tinta/10" />
                </div>
              </>}

              {aba === "entrar" ? (
                <form onSubmit={entrar} noValidate className="space-y-4">
                  {campoEmail}
                  {campoSenha(false)}
                  <button type="submit" disabled={!!ocupado} className={`${BOTAO} mt-2`}>
                    {ocupado === "form" ? "Entrando..." : "Entrar"}
                  </button>
                </form>
              ) : (
                <form onSubmit={criar} noValidate className="space-y-4">
                  <div>
                    <label htmlFor={`${id}-nome`} className={ROTULO}>
                      Seu nome
                    </label>
                    <input
                      id={`${id}-nome`}
                      autoComplete="name"
                      value={nome}
                      maxLength={80}
                      onChange={(e) => setNome(e.target.value)}
                      aria-invalid={invalido("nome")}
                      aria-describedby={descrito("nome")}
                      className={`${CAMPO} mt-2`}
                    />
                  </div>
                  {campoEmail}
                  {campoSenha(true)}
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed text-tinta-2">
                    <input
                      type="checkbox"
                      checked={termos}
                      onChange={(e) => setTermos(e.target.checked)}
                      aria-invalid={invalido("termos")}
                      aria-describedby={descrito("termos")}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-pauta-escura"
                    />
                    <span>Li e aceito os <a href="/termos" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-tinta">termos de uso</a> e a <a href="/privacidade" target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-tinta">política de privacidade</a> do vozel.ai.</span>
                  </label>
                  <button type="submit" disabled={!!ocupado} className={`${BOTAO} mt-2`}>
                    {ocupado === "form" ? "Criando..." : "Criar conta"}
                  </button>
                </form>
              )}
              {mensagens}
            </div>
          </>
        )}

        {etapa === "confira" && (
          <div>
            <p className="text-base leading-relaxed text-tinta-2">Não chegou? Olhe a caixa de spam ou de promoções.</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
              <button type="button" onClick={() => void reenviar()} disabled={!!ocupado || espera > 0} className={LINK}>
                {ocupado === "reenviar" ? "Enviando..." : espera > 0 ? `Reenviar o e-mail em ${espera}s` : "Reenviar o e-mail"}
              </button>
              <button type="button" onClick={() => irPara("form", "entrar")} className={LINK}>
                Já confirmei: entrar
              </button>
            </div>
            {mensagens}
          </div>
        )}

        {etapa === "esqueci" && (
          <form onSubmit={esqueci} noValidate className="space-y-4">
            {campoEmail}
            <button type="submit" disabled={!!ocupado} className={`${BOTAO} mt-2`}>
              {ocupado === "form" ? "Enviando..." : "Mandar o link"}
            </button>
            <button type="button" onClick={() => irPara("form", "entrar")} className={LINK}>
              Voltar para entrar
            </button>
            {mensagens}
          </form>
        )}

        {etapa === "esqueci-enviado" && (
          <div>
            <p className="text-base leading-relaxed text-tinta-2">Não chegou? Olhe a caixa de spam ou de promoções.</p>
            <button type="button" onClick={() => irPara("form", "entrar")} className={`${LINK} mt-2`}>
              Voltar para entrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
