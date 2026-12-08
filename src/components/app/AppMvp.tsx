"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { AoVivo } from "@/components/estudio/AoVivo";
import { AvisoCanva } from "@/components/estudio/AvisoCanva";
import { Carregando } from "@/components/estudio/Carregando";
import { Formulario, type DadosFormulario } from "@/components/estudio/Formulario";
import { useAba } from "@/components/estudio/abas";
import { Painel } from "@/components/estudio/Painel";
import { useGeracao } from "@/components/estudio/useGeracao";
import { TelaAjustes } from "@/components/onboarding/TelaAjustes";
import { useConta } from "@/components/onboarding/useConta";
import type { Preferencias } from "@/lib/motor/contrato";
import { NICHOS, type Analise, type BrandProfile } from "@/lib/types";
import { urlDoApp } from "@/lib/client/parametros";
import { ANTECIPADA_LIGADA, assinaturaDaGeracao } from "@/lib/client/antecipada";
import { preferenciasDaBanca, type PreparoBanca } from "@/lib/banca/jurados";
import { limparHistorico } from "@/components/estudio/useFeedback";
import { MenuPautas, SuasPautas } from "@/components/estudio/SuasPautas";
import { dominioDe } from "@/components/estudio/useGeracao";
import { AvisoSaldoCurto, AvisoSemCreditos, AvisoSemCreditosDaTela } from "@/components/creditos/Creditos";
import { AcoesDoCabecalho } from "./AcoesDoCabecalho";
import { MSG_SEM_CREDITOS } from "@/lib/creditos/contrato";
import { abrirPauta, listarPautas, type PautaDaConta } from "@/lib/client/pautas-conta";
import { guardarPautaLocal, lerPautaLocal, marcarPautaNaUrl, pautasLocais, quandoDaPauta } from "@/lib/client/pautas";

/** "Outro site" leva a /app?outro=1: a pessoa quer começar por outro site, sem cair na última pauta dela. */
const querOutroSite = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("outro");

gsap.registerPlugin(useGSAP);

/**
 * Página do MVP em camadas: tela 1 (site, para quem, @), tela 2 (ajustes já preenchidos, com a tela 3 opcional)
 * e o resultado. Com `direto` (exemplos prontos), pula a tela 2 e gera na hora, como antes.
 * Sem site (`dados.semSite`), a tela 2 começa pela tela da empresa e a marca é montada no navegador.
 * Com `banca` (demo de jurado), não há tela 2: gera na hora com a configuração do jurado, mostra as fases e entrega
 * a análise pronta, com uma passagem suave das fases para o painel.
 * Com `conta` (NEXT_PUBLIC_CONTA_ENABLED, fora do modo demo), a tela 2 pede o login e guarda o contexto na conta;
 * o cabeçalho ganha um "Sair" discreto. Exemplos prontos e demo de jurado seguem sem login.
 */
/** A pauta da conta: a pedida no endereço ou a última do site. null quando não há. */
function buscarNaConta(pedida: string | null, site: string | null): Promise<PautaDaConta | null> {
  return (pedida ? Promise.resolve(pedida) : listarPautas({ site: site ?? undefined, limite: 1 }).then((l) => l[0]?.id ?? null)).then((id) =>
    id ? abrirPauta(id) : null,
  );
}

export function AppMvp({
  dados,
  direto = false,
  totalVirais,
  viraisPorNicho,
  exemplos,
  banca = null,
  conta = false,
  pauta = null,
}: {
  dados: DadosFormulario | null;
  conta?: boolean;
  /** Pauta pedida na URL (?pauta=): abre essa em vez de pedir outra. */
  pauta?: string | null;
  direto?: boolean;
  totalVirais: number;
  /** Posts da base por nicho (a geração ao vivo diz o número do nicho da pessoa). */
  viraisPorNicho?: Record<string, number>;
  exemplos: { nome: string; dominio: string }[];
  banca?: PreparoBanca | null;
}) {
  const router = useRouter();
  const g = useGeracao(totalVirais);
  // Rodada 11: a pauta parou por falta de crédito (a frase do servidor traz o aviso).
  const semCreditoNaPauta = !!g.erro && g.erro.includes(MSG_SEM_CREDITOS);
  const contaCtl = useConta(conta);
  const [indo, setIndo] = useState(false);
  const [ultimas, setUltimas] = useState<{ chave?: string; dados?: DadosFormulario; preferencias?: Preferencias; brand?: BrandProfile | null; nova?: boolean }>({});
  const chave = dados ? JSON.stringify(dados) + (direto ? ":direto" : "") : "";

  function gerarBanca(d: DadosFormulario, b: PreparoBanca) {
    const preferencias = preferenciasDaBanca(b);
    const completos: DadosFormulario = { ...d, instagram: d.instagram || b.instagram, perfil: b.perfil, quantidade: b.analise.posts.length };
    // Cada jurado começa com os posts por decidir, mesmo que o aparelho já tenha passado pela demo antes.
    limparHistorico(b.dominio);
    g.gerar(completos, { preferencias, brand: b.brand, pronta: b.analise });
  }

  // Exemplo pronto gera assim que a página abre; site novo volta para a tela de ajustes.
  // Demo de jurado também gera na hora, sem perguntas: tudo sai da configuração do jurado.
  useEffect(() => {
    if (dados && banca) gerarBanca(dados, banca);
    else if (dados && direto) g.gerar(dados);
    else g.reiniciar();
    // A chave resume os dados; `g.gerar` muda a cada render e não deve disparar outra geração.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  // Pauta guardada: recarregar ou voltar outro dia abre a última pauta do site (ou a da URL), com o que já foi feito.
  // "procurando" segura a tela de perguntas até saber se há uma; "nenhuma" deixa gerar como sempre.
  const [procura, setProcura] = useState<"procurando" | "achou" | "nenhuma">(banca || direto ? "nenhuma" : "procurando");
  // A pauta aberta veio da busca pela última do site (e não do link ?pauta=): só aí vale "a última deste site".
  const [ultimaDoSite, setUltimaDoSite] = useState(false);
  const [daConta, setDaConta] = useState<PautaDaConta | null>(null);
  const [novaPauta, setNovaPauta] = useState(false);
  // A pauta que a pessoa deixou em "Gerar pauta nova": a URL já não a tem, mas a página ainda recebe o id antigo.
  const [deixada, setDeixada] = useState<string | null>(null);
  const pedida = pauta && pauta !== deixada ? pauta : null;
  const dentro = contaCtl.fase === "dentro";
  const siteDaBusca = dados && !dados.semSite ? dominioDe(dados.url) : null;
  // Com a conta ligada, a busca da pauta sai junto com a sessão, sem esperar a resposta dela: quem está dentro ganha
  // uma ida ao servidor (a sessão sozinha levava ~1 s). Sem sessão, o pedido volta 401 e é descartado ou refeito.
  const adiantada = useRef<{ chave: string; p: Promise<PautaDaConta | null> } | null>(null);
  useEffect(() => {
    if (!conta || contaCtl.fase !== "verificando" || banca || direto || (!pedida && !siteDaBusca)) return;
    const chaveBusca = `${pedida ?? ""}|${siteDaBusca ?? ""}`;
    if (adiantada.current?.chave === chaveBusca) return;
    const p = buscarNaConta(pedida, siteDaBusca);
    p.catch(() => {});
    adiantada.current = { chave: chaveBusca, p };
  }, [conta, contaCtl.fase, pedida, siteDaBusca, banca, direto]);
  useEffect(() => {
    if (banca || direto || (novaPauta && !pedida)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setProcura("nenhuma");
      return;
    }
    if (contaCtl.fase === "verificando") return;
    const site = dados && !dados.semSite ? dominioDe(dados.url) : null;
    if (!pedida && !site) {
      // Quem volta com a conta (sem site nem pauta no endereço) cai na última pauta dele, e não no começo do
      // onboarding. "Outro site" (?outro=1) e "Gerar pauta nova" seguem para o formulário.
      if (dentro && !querOutroSite()) {
        let vivo = true;
        listarPautas({ limite: 1 }).then(
          (l) => {
            if (!vivo) return;
            const u = l[0];
            if (u) router.replace(`/app?${new URLSearchParams({ url: u.site, pauta: u.id })}`);
            else setProcura("nenhuma");
          },
          () => vivo && setProcura("nenhuma"),
        );
        return () => {
          vivo = false;
        };
      }
      setProcura("nenhuma");
      return;
    }
    if (pedida && g.analise?.id === pedida) return;
    if (pedida) setNovaPauta(false);
    let vivo = true;
    setProcura("procurando");
    const abrirLocal = () => {
      const id = pedida ?? (site ? pautasLocais(site)[0]?.id : undefined);
      const a = id ? lerPautaLocal(id) : null;
      if (!vivo) return;
      if (a) {
        g.abrir(a);
        marcarPautaNaUrl(a.id);
        setUltimaDoSite(!pedida);
        setProcura("achou");
      } else setProcura("nenhuma");
    };
    // A busca adiantada vale se for desta mesma pauta/site; se falhou (sessão ainda não valia), é refeita agora.
    const cedo = adiantada.current?.chave === `${pedida ?? ""}|${site ?? ""}` ? adiantada.current.p : null;
    adiantada.current = null;
    if (!dentro) abrirLocal();
    else
      (cedo ? cedo.catch(() => buscarNaConta(pedida, site)) : buscarNaConta(pedida, site))
        .then(
          (p) => {
            if (!vivo) return;
            if (!p) return abrirLocal();
            setDaConta(p);
            g.abrir(p.analise);
            marcarPautaNaUrl(p.analise.id);
            setUltimaDoSite(!pedida);
            setProcura("achou");
          },
          () => abrirLocal(),
        );
    return () => {
      vivo = false;
    };
    // `g` muda a cada render; o que decide abrir é o site, a pauta pedida e a sessão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, pedida, contaCtl.fase, novaPauta, banca, direto]);

  // Pauta nova pronta: o id vai para a URL (recarregar cai nela) e, sem conta, fica guardada no aparelho.
  useEffect(() => {
    const a = g.analise;
    if (g.fase !== "pronto" || !a || banca || direto) return;
    marcarPautaNaUrl(a.id);
    if (!dentro) guardarPautaLocal(a);
  }, [g.fase, g.analise, banca, direto, dentro]);

  // A pauta aberta quando a pessoa pediu outra: a tela de ajustes oferece voltar para ela sem gerar nada.
  const [anterior, setAnterior] = useState<{ analise: Analise; daConta: PautaDaConta | null } | null>(null);

  function gerarOutra() {
    if (g.analise) setAnterior({ analise: g.analise, daConta: daConta?.analise.id === g.analise.id ? daConta : null });
    setNovaPauta(true);
    setDeixada(pauta);
    setDaConta(null);
    marcarPautaNaUrl(null);
    g.reiniciar();
    window.scrollTo({ top: 0 });
  }

  function voltarParaAnterior() {
    if (!anterior) return;
    setDaConta(anterior.daConta);
    g.abrir(anterior.analise);
    marcarPautaNaUrl(anterior.analise.id);
    setAnterior(null);
    window.scrollTo({ top: 0 });
  }

  function gerarComAjustes(preferencias: Preferencias, brand: BrandProfile | null, redes: Partial<DadosFormulario>) {
    if (!dados) return;
    setAnterior(null);
    const completos = { ...dados, ...redes };
    // Veio de "Gerar pauta nova": o servidor não pode devolver a mesma pauta guardada para a mesma marca.
    const nova = novaPauta || undefined;
    setUltimas({ chave, dados: completos, preferencias, brand, nova });
    window.scrollTo({ top: 0 });
    g.gerar(completos, { preferencias, brand, nova, assinatura: assinaturaDaGeracao(completos, { preferencias, nova: !!nova }) });
  }

  // Pauta antecipada nos Exemplos: só com a conta e fora da demo. Vale para a primeira pauta e para "Gerar pauta nova"
  // com "Ajustar antes" (o resumo rápido não passa pelos Exemplos, então lá nada é antecipado).
  const podeAntecipar = ANTECIPADA_LIGADA && conta && contaCtl.fase === "dentro" && !banca && !direto;
  function anteciparComAjustes(preferencias: Preferencias, brand: BrandProfile | null, redes: Partial<DadosFormulario>) {
    if (!dados || !podeAntecipar) return;
    const completos = { ...dados, ...redes };
    const nova = novaPauta || undefined;
    g.antecipar(completos, { preferencias, brand, nova, assinatura: assinaturaDaGeracao(completos, { preferencias, nova: !!nova }) });
  }

  function ir(d: DadosFormulario) {
    setIndo(true);
    router.push(urlDoApp(d));
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIndo(false);
  }, [chave]);

  // Título da aba do navegador com a pauta aberta ("Pauta da Cora · vozel.ai"); ao sair, volta o da página.
  const nomeDaMarca = g.fase === "pronto" ? g.analise?.brand.nome?.trim() : "";
  useEffect(() => {
    if (!nomeDaMarca) return;
    const antes = document.title;
    document.title = `Pauta da ${nomeDaMarca} · vozel.ai`;
    return () => {
      document.title = antes;
    };
  }, [nomeDaMarca]);

  const pronto = g.fase === "pronto" && g.analise;
  // Demo de jurado: as fases saem (fade e subida) antes de o painel entrar, sem troca seca de tela.
  const fases = useRef<HTMLElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const [fasesSairam, setFasesSairam] = useState<string | null>(null);
  const mostrarPainel = !!pronto && (!banca || fasesSairam === g.analise!.id);
  const mostrarFases = !!dados && (g.fase === "trabalhando" || ((direto || !!banca) && g.fase === "parado") || (!!banca && !!pronto && !mostrarPainel));
  useGSAP(
    () => {
      if (!banca || !pronto || mostrarPainel) return;
      const id = g.analise!.id;
      const el = fases.current;
      const reduz = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!el || reduz) {
        setFasesSairam(id);
        return;
      }
      gsap.to(el, { autoAlpha: 0, y: -24, scale: 0.985, duration: 0.5, ease: "power2.in", onComplete: () => setFasesSairam(id) });
    },
    { dependencies: [banca, pronto, mostrarPainel] },
  );
  useGSAP(
    () => {
      if (!banca || !mostrarPainel || !painel.current) return;
      window.scrollTo({ top: 0 });
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      // Só opacidade: transform aqui prenderia as barras fixas (Aprovar e Recusar, abas) dentro do painel.
      // O deslize de entrada fica com o próprio cartão do post.
      gsap.fromTo(painel.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.55, ease: "power2.out", clearProps: "opacity,visibility" });
    },
    { dependencies: [banca, mostrarPainel] },
  );
  const [aba, irAba] = useAba();
  // Lugar no cabeçalho onde o painel coloca as abas do computador.
  const [slotAbas, setSlotAbas] = useState<HTMLDivElement | null>(null);
  // Lugar no cabeçalho para o botão "Chegou algo?" (o painel coloca, com a conta).
  const [slotAcoes, setSlotAcoes] = useState<HTMLDivElement | null>(null);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      {/* Opaco: o texto que rola não passa por trás do cabeçalho. */}
      <header className="sticky top-0 z-40 border-b border-tinta/10 bg-papel">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/" className="shrink-0 font-display text-xl font-semibold tracking-[-0.02em]">
              vozel.ai
            </Link>
            {dados && (
              // No celular com a conta, o saldo divide o espaço: o selo some (auditoria da noite, A2: virava "S95 créditos").
              <span className={`truncate rounded-full bg-papel-2 px-3 py-1 text-sm text-tinta-2 ${pronto ? "hidden max-w-48 sm:inline lg:hidden" : contaCtl.fase === "dentro" ? "hidden sm:inline" : ""}`}>
                {g.dominio || (dados.semSite ? "Sem site" : dados.url)}
              </span>
            )}
          </div>
          {pronto && <div ref={setSlotAbas} className="hidden lg:block" />}
          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            {pronto && <div ref={setSlotAcoes} className="contents" />}
            <AcoesDoCabecalho
              dentro={contaCtl.fase === "dentro"}
              email={contaCtl.email}
              onSair={() => void contaCtl.sair()}
              compacto={!!pronto}
              outro={dados ? { href: "/app?outro=1", rotulo: dados.semSite ? "Recomeçar" : dados.url.includes("instagram.com/") ? "Outro perfil" : "Outro site" } : null}
            />
          </div>
        </div>
      </header>

      {/* Na demo do jurado, a barra do Continuar tem fundo da largura da tela: o excesso lateral é cortado aqui. */}
      <main className={`flex-1 ${banca ? "overflow-x-clip" : ""}`}>
        <AvisoCanva />
        {contaCtl.fase === "dentro" && <AvisoSemCreditosDaTela className="mx-auto max-w-6xl px-4 pt-4 sm:px-6" />}
        {!dados && (
          <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6 sm:py-24">
            <h1 className="font-display text-[2.4rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-5xl">Comece pelo seu site.</h1>
            <p className="mt-4 text-lg leading-relaxed text-tinta-2">A gente lê o site, faz três perguntas sobre o negócio e monta a sua semana. Sem site? Tudo bem, é só contar sobre a empresa.</p>
            <div className="mt-10">
              <Formulario onEnviar={ir} ocupado={indo} />
            </div>
            <p className="mt-3 text-sm text-tinta-3">
              ver exemplo:{" "}
              {exemplos.map((ex, i) => (
                <Fragment key={ex.dominio}>
                  <Link href={urlDoApp({ url: ex.dominio }, true)} className="inline-flex min-h-11 items-center underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta">
                    {ex.nome}
                  </Link>
                  {i < exemplos.length - 1 ? ", " : ""}
                </Fragment>
              ))}
            </p>
            {contaCtl.fase !== "verificando" && <SuasPautas conta={dentro} />}
          </section>
        )}

        {dados && !direto && !banca && g.fase === "parado" && procura === "procurando" && (
          <p role="status" aria-live="polite" className="mx-auto max-w-2xl px-4 py-16 text-tinta-2 sm:px-6">
            Abrindo sua última pauta…
          </p>
        )}

        {dados && !direto && !banca && g.fase === "parado" && procura === "nenhuma" && (
          <section className={`mx-auto max-w-2xl px-4 sm:px-6 ${banca ? "pb-0 pt-6 sm:pt-8" : "py-12 sm:py-16"}`}>
            <TelaAjustes
              key={chave}
              dados={dados}
              onGerar={gerarComAjustes}
              onAntecipar={podeAntecipar ? anteciparComAjustes : undefined}
              onDescartarAntecipada={g.descartarAntecipada}
              conta={conta ? contaCtl : null}
              rapido={!!anterior}
              nova={novaPauta}
              voltar={anterior ? { rotulo: `Voltar para a pauta de ${quandoDaPauta(anterior.analise.criadoEm)}`, onVoltar: voltarParaAnterior } : undefined}
            />
          </section>
        )}

        {mostrarFases && dados && (
          <section ref={fases} className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-20">
            <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Preparando as ideias de hoje</h1>
            <p className="mt-3 text-tinta-2">
              {dados.semSite ? "Estamos pensando na sua empresa e no seu mercado." : "Estamos lendo a sua marca e o seu mercado."} Não feche esta página.
            </p>
            <div className="mt-8">
              {g.brand && (g.aoVivo.resumo || Object.keys(g.aoVivo.posts).length || g.aoVivo.escrevendo) ? (
                <AoVivo
                  estado={g.aoVivo}
                  quantidade={g.quantidade || dados.quantidade}
                  totalVirais={totalVirais}
                  viraisPorNicho={viraisPorNicho}
                  brand={g.brand}
                  nicho={ultimas.preferencias?.contexto_empresa?.entendimento?.nicho ?? ultimas.preferencias?.pesquisa_mercado?.nicho}
                  publico={ultimas.preferencias?.publico_alvo}
                  postsProntos={g.postsProntos}
                  onPronto={g.abrirParcial}
                />
              ) : (
                <Carregando
                  etapas={g.etapas}
                  brand={g.brand}
                  dominio={g.dominio || (dados.semSite ? "sua empresa" : dados.url)}
                  posts={g.previa?.posts.map((p) => ({ gancho: p.gancho, imagem: p.imagem ?? null }))}
                  nicho={NICHOS.find((n) => n.id === g.previa?.nicho)?.nome ?? g.previa?.nicho}
                  publico={banca ? banca.sugestao.publico_alvo : undefined}
                  totalVirais={totalVirais}
                  quantidade={g.previa?.posts.length}
                />
              )}
            </div>
          </section>
        )}

        {dados && g.fase === "erro" && (
          <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6 sm:py-24">
            {/* Rodada 11: sem crédito não é falha para tentar de novo: o aviso com o contato e só a saída. */}
            {semCreditoNaPauta ? (
              <>
                <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Seus créditos acabaram</h1>
                <AvisoSemCreditos className="mt-3 text-base" />
              </>
            ) : (
              <>
                <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">Não deu certo desta vez</h1>
                <p className="mt-3 rounded-2xl border border-pauta/30 bg-pauta/5 px-4 py-3 text-tinta-2" role="alert">
                  {g.erro}
                </p>
              </>
            )}
            <div className="mt-8 flex flex-wrap gap-3">
              {!semCreditoNaPauta && <button
                type="button"
                onClick={() => (ultimas.chave === chave ? g.gerar(ultimas.dados ?? dados, ultimas) : g.gerar(dados))}
                className="inline-flex h-12 items-center rounded-full bg-pauta-escura px-6 font-semibold text-white transition-colors hover:bg-pauta-funda"
              >
                Tentar de novo
              </button>}
              <Link href="/app?outro=1" className="inline-flex h-12 items-center rounded-full border border-tinta/15 bg-white px-6 font-medium transition-colors hover:border-tinta">
                {dados.semSite ? "Começar de novo" : "Usar outro site"}
              </Link>
            </div>
          </section>
        )}

        {mostrarPainel && g.analise && !banca && !direto && (
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3 sm:px-6">
            <p className="text-xs text-tinta-3">
              {g.completando ? "Pauta nova" : `Pauta de ${quandoDaPauta(g.analise.criadoEm)}`}
              {procura === "achou" && ultimaDoSite && " · a última que você fez neste site"}
            </p>
            <div className="flex items-center gap-4">
              <MenuPautas conta={dentro} atual={g.analise.id} />
              <button
                type="button"
                onClick={gerarOutra}
                // Secundário: o que a tela pede primeiro é decidir o post, não fazer outra pauta.
                className="inline-flex h-11 items-center rounded-full border border-tinta/20 px-4 text-sm font-semibold text-tinta transition-colors hover:border-tinta/40 hover:bg-papel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
              >
                Gerar pauta nova
              </button>
            </div>
            {/* Auditoria da noite (A5): sem saldo para outra pauta, o aviso aparece aqui, antes do clique. */}
            <AvisoSaldoCurto acao="pauta_nova" oQue="Uma pauta nova" className="mt-2 w-full" />
          </div>
        )}
        {mostrarPainel && g.analise && (
          <div ref={painel}>
            <Painel
              key={g.analise.id}
              daConta={daConta?.analise.id === g.analise.id ? daConta : null}
              analise={g.analise}
              aba={aba}
              onAba={irAba}
              slotAbas={slotAbas}
              slotAcoes={slotAcoes}
              jurado={!!banca}
              memoria={conta && !banca && contaCtl.fase === "dentro"}
              preparando={g.completando}
              avisoFinal={g.avisoFinal}
              foraDaConta={g.foraDaConta === g.analise.id}
              aprender={conta && !banca && !direto && contaCtl.fase === "dentro"}
            />
          </div>
        )}
      </main>
    </div>
  );
}
