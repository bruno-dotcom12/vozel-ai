"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AvisoSemCreditos, useCustoDaAcao } from "@/components/creditos/Creditos";
import { textoDoCusto, textoDoSaldoCurto } from "@/lib/client/creditos";
import { AjustesRedes, CampoQuantidade, type Redes } from "./AjustesRedes";
import { DURACOES, PORQUE_DURACAO, ehDuracao, type DuracaoVideo } from "@/components/estudio/duracao";
import { SeuRitmo, type GravaVideo, type TempoSemana } from "./SeuRitmo";
import { registroDoNicho } from "@/lib/conhecimento/registro";
import { dominioDe } from "@/components/estudio/useGeracao";
import type { DadosFormulario } from "@/components/estudio/Formulario";
import { brandSemSite } from "@/lib/brand/sem-site";
import {
  fraseDoTom,
  lerEmpresaSalva,
  lerPreferenciasSalvas,
  normalizarLink,
  PERFIS,
  PERGUNTAS_FOUNDER,
  saberSalvo,
  salvarEmpresa,
  salvarPreferencias,
  sugestoesPadrao,
  tipoDaInspiracao,
  type PerfilAlvo,
  type RedeArroba,
} from "@/lib/client/onboarding";
import { FORMATOS_MOTOR, FREQUENCIAS, OBJETIVOS, REGUAS_TOM, estagioSugerido, type FormatoMotor, type Frequencia, type ObjetivoId } from "@/lib/motor/constantes";
import { conhecimentoPreenchido, type ConhecimentoFounder, type FalaReal, type PlanoChamadas, type Preferencias, type SugestoesOnboarding, type TomDeVoz } from "@/lib/motor/contrato";
import { PlanoDeChamadas } from "@/components/estudio/PlanoDeChamadas";
import { ProximasHistorias } from "@/components/estudio/ProximasHistorias";
import { useHistorias } from "@/components/estudio/useHistorias";
import { planoVaiNaGeracao } from "@/lib/client/plano-chamadas";
import { useRecomendacaoChamadas } from "@/components/estudio/useRecomendacaoChamadas";
import { NICHOS, type BrandProfile } from "@/lib/types";
import { BARRA_FIXA, PassoSaber, SABER_VAZIO, type Saber } from "./PassoSaber";
import { TelaTurbinar, TURBO_VAZIO, type Turbo } from "./TelaTurbinar";
import { EMPRESA_VAZIA, empresaParaMarca, TelaSemSite, type Empresa } from "./TelaSemSite";
import { CampoConcorrentes, useConcorrentes } from "./Concorrentes";
import { CampoAdmirados } from "@/components/estudio/PerfisAdmirados";
import { CaixaLeitura, Chip } from "./ui";
import { MateriaisEmpresa, useMateriaisEmpresa } from "./MateriaisEmpresa";
import { ResumoNegocio, useResumoNegocio } from "./ResumoNegocio";
import type { ContextoConfirmado } from "@/lib/contexto/contrato";
import { linhaDoFounder, type PreparoBanca } from "@/lib/banca/jurados";
import { contaValePara, type PerfisDaConta } from "@/lib/client/conta";
import { comFichaDoFounder } from "@/lib/client/ficha-marca";
import { assinaturaDaGeracao, criarPoliticaAntecipada, decidirAntecipada, ESPERA_ANTECIPAR_MS } from "@/lib/client/antecipada";
import { EntrarConta } from "./EntrarConta";
import { EscolherMockups, escolhasDasOpinioes, opinioesGuardadas, useMockups, type OpinioesMockups } from "./Mockups";
import type { EscolhasMockups, OpiniaoMockup } from "@/lib/mockups/contrato";
import { envolveEmpresa, envolveFounder, FOUNDER_TELA_VAZIO, MAX_PILARES, ParaQuem, type FounderTela } from "./ParaQuem";
import type { ControleConta } from "./useConta";

const SUBTITULO = "font-display text-lg font-semibold tracking-[-0.01em]";

type Regua = keyof TomDeVoz;

function descreverRegua(v: number, esquerda: string, direita: string) {
  if (v < 0.2) return `bem ${esquerda}`;
  if (v < 0.4) return `mais ${esquerda}`;
  if (v <= 0.6) return "no meio";
  if (v <= 0.8) return `mais ${direita}`;
  return `bem ${direita}`;
}

async function postar<T>(caminho: string, corpo: unknown, ms: number): Promise<T> {
  const res = await fetch(caminho, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(ms),
  });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

/** Aceita só o que a interface conhece, para uma resposta estranha do backend não quebrar os chips. */
function sugestaoValida(s: Partial<SugestoesOnboarding> | null, padrao: SugestoesOnboarding): SugestoesOnboarding {
  if (!s || typeof s !== "object") return padrao;
  const objetivos = (s.objetivos ?? []).filter((o) => OBJETIVOS.some((x) => x.id === o)).slice(0, 2);
  const formatos = (s.formatos ?? []).filter((f) => FORMATOS_MOTOR.some((x) => x.id === f));
  const tom = { ...padrao.tom_de_voz };
  for (const r of REGUAS_TOM) {
    const v = Number(s.tom_de_voz?.[r.id]);
    if (Number.isFinite(v)) tom[r.id] = Math.min(1, Math.max(0, v));
  }
  return {
    nicho: s.nicho || padrao.nicho,
    publico_alvo: typeof s.publico_alvo === "string" ? s.publico_alvo.trim().slice(0, 300) : padrao.publico_alvo,
    objetivos: objetivos.length ? objetivos : padrao.objetivos,
    tom_de_voz: tom,
    exemplo_tom: s.exemplo_tom?.trim() || fraseDoTom(tom),
    formatos: formatos.length ? formatos : padrao.formatos,
    frequencia: FREQUENCIAS.some((f) => f.id === s.frequencia) ? (s.frequencia as Frequencia) : padrao.frequencia,
    porque_frequencia: s.porque_frequencia?.trim() || padrao.porque_frequencia,
  };
}

// "Exemplos" (Rodada 5): tipos de post desenhados com a marca, sem IA, para marcar antes de gerar. É a última etapa.
const ETAPAS = ["Para quem", "Materiais", "Tom", "Redes", "Resumo", "Exemplos"] as const;
type EtapaId = (typeof ETAPAS)[number];
/** Demo de jurado: sem a etapa de materiais (ninguém vai subir arquivo); uma linha no resumo avisa que dá. */
const ETAPAS_BANCA: readonly EtapaId[] = ["Para quem", "Tom", "Redes", "Resumo"];
/** Sem site, o formulário da empresa já pede os materiais (A6 da auditoria): a etapa própria sairia repetida. */
const ETAPAS_SEM_SITE: readonly EtapaId[] = ETAPAS.filter((e) => e !== "Materiais");
const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta";
const CARTAO = "mt-6 space-y-7 rounded-3xl border border-tinta/10 bg-white p-5 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:p-8";

/**
 * Tela 2: "A gente entendeu isso. Ajusta o que estiver errado."
 * Lê o site, pede as sugestões ao /api/inferir e mostra tudo já marcado, um bloco por vez:
 * para quem, materiais, tom, redes e o resumo final. O resumo do negócio é analisado sozinho
 * enquanto a pessoa passa pelas etapas; ao gerar, o que está na tela vira o contexto confirmado.
 * Sem site (`dados.semSite`), começa pela tela da empresa e monta a marca com `brandSemSite`, sem abrir /api/brand.
 * Com `banca` (demo de jurado), tudo já vem respondido: marca, sugestões, as três perguntas e o resumo. Nada é
 * pedido ao servidor (nem /api/brand, /api/inferir, /api/contexto ou /api/concorrentes); a pessoa só confere e segue.
 * Com `conta` (NEXT_PUBLIC_CONTA_ENABLED), a pessoa entra por e-mail antes das perguntas; o que está na conta vale
 * mais que o localStorage, e "Para quem é o post" sobe para o primeiro bloco, com os perfis do founder e da empresa.
 */
export function TelaAjustes({
  dados,
  onGerar,
  onAntecipar,
  onDescartarAntecipada,
  banca = null,
  conta = null,
  rapido = false,
  nova = rapido,
  voltar,
}: {
  dados: DadosFormulario;
  banca?: PreparoBanca | null;
  conta?: ControleConta | null;
  /**
   * "Gerar pauta nova" de quem já tem pauta: abre um resumo curto do que já sabemos, com Gerar e "Ajustar antes",
   * em vez das perguntas e etapas de novo. Sem nada guardado, segue o caminho inteiro.
   */
  rapido?: boolean;
  /**
   * Veio de "Gerar pauta nova": cobra o preço da pauta nova. Sem isso, é o onboarding, um custo só (a primeira pauta),
   * anunciado no topo do primeiro passo (auditoria da noite, A1 e A5).
   */
  nova?: boolean;
  /** Volta para a pauta que estava aberta, sem gerar nada. */
  voltar?: { rotulo: string; onVoltar: () => void };
  /** `redes` volta com os @, a quantidade e a paleta do print, que agora são escolhidos aqui. */
  onGerar: (p: Preferencias, brand: BrandProfile | null, redes: Partial<DadosFormulario>) => void;
  /**
   * Primeira pauta antecipada: nos Exemplos, com tudo pronto, a tela pede para a pauta começar antes do clique (com o
   * mesmo pedido que o clique mandaria). Ausente: não antecipa.
   */
  onAntecipar?: (p: Preferencias, brand: BrandProfile | null, redes: Partial<DadosFormulario>) => void;
  /** A pessoa mudou algo que muda a pauta, ou saiu dos Exemplos: a pauta antecipada é descartada. */
  onDescartarAntecipada?: () => void;
}) {
  const semSite = !!dados.semSite;
  const dominio = dominioDe(dados.url);
  const materiais = useMateriaisEmpresa(dados.semSite ? "empresa-sem-site-desta-sessao" : dominio);
  const perfilInicial: PerfilAlvo = banca?.perfil ?? dados.perfil ?? "empresa";
  const [carregando, setCarregando] = useState(!banca);
  const [brand, setBrand] = useState<BrandProfile | null>(banca?.brand ?? null);
  const [sugestao, setSugestao] = useState<SugestoesOnboarding>(() => banca?.sugestao ?? sugestoesPadrao(perfilInicial));
  const [daUltimaVez, setDaUltimaVez] = useState(false);

  const [perfil, setPerfil] = useState<PerfilAlvo>(perfilInicial);
  // Conta ligada (e o servidor confirmou): login, contexto na conta e o seletor de "para quem" à vista.
  const comConta = !!conta && conta.fase !== "desligada" && !banca;
  // Rodada 17: no resumo de "Gerar pauta nova", as histórias que ficaram fora dos posts; uma pode entrar na pauta nova.
  const historias = useHistorias(comConta && rapido);
  const [historiaEscolhida, setHistoriaEscolhida] = useState<string | null>(null);
  const textoDaHistoria = historias.lista.find((h) => h.id === historiaEscolhida)?.texto;
  // Com a conta, "para quem" só conta como escolhido quando a pessoa escolheu (agora, na tela 1 ou da última vez).
  const [escolheuPerfil, setEscolheuPerfil] = useState(!!dados.perfil);
  const [erroPerfil, setErroPerfil] = useState("");
  const [erroNome, setErroNome] = useState("");
  const [founderTela, setFounderTela] = useState<FounderTela>(() => founderDaTela1(dados.founder, dados.redeFounder));
  const [nomePerfilEmpresa, setNomePerfilEmpresa] = useState("");
  /** Perfis como vieram da conta, para gravar de volta sem perder tom, X e foto. */
  const perfisConta = useRef<PerfisDaConta>({});
  /** Respostas das três perguntas guardadas antes, para o "Pular por agora" não apagar nada. */
  const saberGuardado = useRef<ConhecimentoFounder | undefined>(undefined);
  /** Contexto confirmado da última vez: as gravações de cada etapa (antes do resumo) não podem apagá-lo. */
  const contextoGuardado = useRef<ContextoConfirmado | undefined>(undefined);
  /** Etapa concluída esperando para ser gravada na conta (depois que o estado novo pintar e a leitura terminar). */
  const etapaConcluida = useRef<{ perfis: boolean } | null>(null);
  /**
   * "Outro site": a conta já tem uma empresa confirmada e este site é outro. A análise roda avulsa: nada vai para a
   * conta (contexto nem perfis); o localStorage deste site segue. Trocar de empresa é só em Sobre você.
   */
  const [empresaDaConta, setEmpresaDaConta] = useState<string | null>(null);
  const avulsa = useRef(false);
  const [founder, setFounder] = useState<{ valor: string; rede: RedeArroba }>(() =>
    banca?.founder ? { valor: banca.founder.valor, rede: banca.founder.rede } : { valor: dados.founder ?? "", rede: dados.redeFounder ?? "linkedin" },
  );
  const [redes, setRedes] = useState<Redes>(() => {
    const rede = (["instagram", "linkedin", "x"] as const).find((r) => dados[r]) ?? "instagram";
    return { empresa: { valor: dados[rede] ?? "", rede }, facebook: dados.facebook, quantidade: dados.quantidade, paletaInstagram: dados.paletaInstagram };
  });
  const [publico, setPublico] = useState(sugestao.publico_alvo);
  const [objetivos, setObjetivos] = useState<ObjetivoId[]>(sugestao.objetivos);
  const [tom, setTom] = useState<TomDeVoz>(sugestao.tom_de_voz);
  const [mexeuNoTom, setMexeuNoTom] = useState(false);
  const [formatos, setFormatos] = useState<FormatoMotor[]>(sugestao.formatos);
  const [frequencia, setFrequencia] = useState<Frequencia>(sugestao.frequencia);
  const [duracao, setDuracao] = useState<DuracaoVideo>("padrao");
  // Rodada 9: as duas perguntas do ritmo (tempo por semana e se grava vídeo) sugerem o estágio.
  const [tempoSemana, setTempoSemana] = useState<TempoSemana | undefined>(undefined);
  const [gravaVideo, setGravaVideo] = useState<GravaVideo | undefined>(undefined);
  // Rodada 9: o registro no conselho (CRO, CRM, OAB...), pedido uma vez nos nichos regulados.
  const [registro, setRegistro] = useState("");
  // O campo só aparece quando o nicho sugerido pede registro em anúncio (nunca na demo do jurado).
  const registroPedido = banca ? null : registroDoNicho(sugestao.nicho);
  const [detalhes, setDetalhes] = useState(false);
  const [turbo, setTurbo] = useState<Turbo>(TURBO_VAZIO);
  // Passo "O que só você sabe" vem antes dos ajustes e aproveita o tempo de leitura do site.
  const [passo, setPasso] = useState<"empresa" | "rapido" | "saber" | "ajustes">(semSite ? "empresa" : rapido && !banca ? "rapido" : "saber");
  const [etapa, setEtapa] = useState(0);
  const etapas: readonly EtapaId[] = banca ? ETAPAS_BANCA : semSite ? ETAPAS_SEM_SITE : ETAPAS;
  const ultima = etapas.length - 1;
  const qual = etapas[etapa];
  const grifos = banca ? { grifos: banca.grifos } : null;
  const [empresa, setEmpresa] = useState<Empresa>(EMPRESA_VAZIA);
  const concorrentes = useConcorrentes();
  /** Perfis do Instagram que o founder admira (até 5, sem @): entram no radar do nicho depois de conferidos. */
  const [admirados, setAdmirados] = useState<string[]>([]);
  const [objetivoLivre, setObjetivoLivre] = useState("");
  const execucao = useRef(0);
  const [saber, setSaber] = useState<Saber>(() => (banca ? { ...SABER_VAZIO, ...banca.saber } : SABER_VAZIO));
  const [usarSaber, setUsarSaber] = useState(true);
  // Rodada 19: as frases que clientes já disseram (falas reais), ligadas ao caso. Vão para o motor com as respostas acima.
  const [falas, setFalas] = useState<FalaReal[]>([]);
  // Clicou em gerar com leitura ou análise em andamento: gera sozinho quando terminar.
  const [esperando, setEsperando] = useState(false);
  /** A fala gravada no turbo ainda está sendo guardada: gerar espera a transcrição entrar. */
  const [falaGuardando, setFalaGuardando] = useState(false);
  const [erroGerar, setErroGerar] = useState("");
  // Rodada 11: custo da pauta em créditos do piloto; sem saldo, o botão de gerar vira o aviso com o contato.
  // Sem conta ou com os créditos fora do ar, null: tudo segue como antes. Auditoria da noite (A1): o onboarding é um
  // custo só (primeira_pauta, com a leitura do negócio e a pesquisa); "Gerar pauta nova" é pauta_nova.
  const custoPauta = useCustoDaAcao(nova ? "pauta_nova" : "primeira_pauta");
  const semSaldoPauta = !!custoPauta && !custoPauta.cabe;
  const assinatura = JSON.stringify({ dominio: brand?.dominio, descricao: brand?.description, saber: usarSaber ? saber : {}, publico, materiais: materiais.estado.revisao, paleta: redes.paletaInstagram, empresa: semSite ? empresa : null });

  const resumo = useResumoNegocio({
    entrada: brand ? { brand, founder: usarSaber ? saber : {}, materiais: materiais.materiais, publico, ...(semSite ? { descricaoManual: empresa.descricao } : {}) } : null,
    revisao: materiais.estado.revisao,
    chaveEntrada: assinatura,
    pendente: materiais.pendente,
    // Começa depois dos materiais, para não pagar uma análise a cada arquivo que entra.
    ativo: passo === "ajustes" && ETAPAS.indexOf(qual) >= 2 && !carregando,
    preparado: banca?.entendimento,
    onAnalisado: (c) => {
      // Pesquisa de novo só quando a análise achou outro nicho: cada busca na web custa centavos.
      const p = concorrentes.pesquisa;
      if (brand && concorrentes.status !== "carregando" && (!p || (p.nicho ?? "outro") !== c.entendimento.nicho)) concorrentes.buscar(brand, c.entendimento.publico, c);
    },
  });

  /** Escolhas dos exemplos guardadas da última vez: valem enquanto a pessoa não marcar nada de novo. */
  const mockupsGuardados = useRef<EscolhasMockups | undefined>(undefined);
  // Rodada 15 (plano de chamadas): a última escolha guardada (vem marcada) e o plano de agora, que vai na geração.
  const [planoGuardado, setPlanoGuardado] = useState<PlanoChamadas | undefined>(undefined);
  const [planoChamadas, setPlanoChamadas] = useState<PlanoChamadas | null>(null);
  // A recomendação do plano de chamadas: a rota leve /api/plano-chamadas (sem IA, o acervo do Ocre), com o nicho, os
  // objetivos, a quantidade e o @ da empresa; falhou, o padrão por objetivo. A demo dos jurados não tem o bloco.
  const recomendacaoChamadas = useRecomendacaoChamadas(
    {
      nicho: sugestao.nicho || "outro",
      tipo_de_conta: perfil === "founder" ? "founder_pessoal" : null,
      objetivos,
      quantidade: redes.quantidade,
      conta: empresa.semRede.instagram ? null : empresa.redes.instagram,
    },
    !banca,
  );
  /** Opiniões dadas agora nos exemplos (undefined: ainda não mexeu; aí valem as guardadas). */
  const [opinioes, setOpinioes] = useState<OpinioesMockups | undefined>(undefined);
  /** O que vai em preferencias.mockups: null quando a pessoa desmarcou tudo (nada a preferir nem evitar). */
  const [escolhasMockups, setEscolhasMockups] = useState<EscolhasMockups | null | undefined>(undefined);
  const naEtapaExemplos = passo === "ajustes" && qual === "Exemplos" && !!brand && !carregando;
  const pedidoMockups = naEtapaExemplos && brand ? { brand, preferencias: montarPreferencias(contextoParaExemplos()) } : null;
  const mockups = useMockups(pedidoMockups, naEtapaExemplos ? assinatura : "");
  const opinioesNaTela = opinioes ?? (mockups.fase === "pronto" ? opinioesGuardadas(mockups.mockups, mockupsGuardados.current) : {});

  function opinar(id: string, opiniao: OpiniaoMockup | null) {
    if (mockups.fase !== "pronto") return;
    const novas = { ...opinioesNaTela };
    if (opiniao) novas[id] = opiniao;
    else delete novas[id];
    setOpinioes(novas);
    setEscolhasMockups(escolhasDasOpinioes(mockups.mockups, novas) ?? null);
  }

  /** Contexto confirmado para os exemplos: o do resumo, se já dá para montar; senão, o da última vez. */
  function contextoParaExemplos(): ContextoConfirmado | undefined {
    const c = resumo.montar();
    return typeof c === "string" ? contextoGuardado.current : c;
  }

  function aplicarSugestao(s: SugestoesOnboarding) {
    setPublico(s.publico_alvo);
    setObjetivos(s.objetivos);
    setTom(s.tom_de_voz);
    setMexeuNoTom(false);
    setFormatos(s.formatos);
    setFrequencia(s.frequencia);
  }

  /**
   * Pega as sugestões do /api/inferir e aplica o que a pessoa ajustou da última vez nesta marca.
   * Com `pronta` (sem site), a marca já vem montada; sem ela, o site é lido pelo /api/brand.
   */
  async function carregar(pronta?: BrandProfile, publicoInformado = "") {
    const minha = ++execucao.current;
    const vivo = () => execucao.current === minha;
    setCarregando(true);
    let b: BrandProfile | null = pronta ?? null;
    if (!pronta) {
      const handles = { instagram: dados.instagram || undefined, linkedin: dados.linkedin || undefined, x: dados.x || undefined, facebook: dados.facebook || undefined };
      try {
        b = await postar<BrandProfile>(
          "/api/brand",
          { url: dados.url, ...handles, paletaInstagram: dados.paletaInstagram.length ? dados.paletaInstagram : undefined },
          25000,
        );
      } catch {
        b = null; // a geração tenta de novo e mostra o erro com calma
      }
    }
    const padrao = sugestoesPadrao(perfilInicial);
    let s = padrao;
    try {
      s = sugestaoValida(await postar<Partial<SugestoesOnboarding>>("/api/inferir", b ? { brand: b } : { url: dados.url }, 15000), padrao);
    } catch {
      /* sem inferência, seguem os padrões locais */
    }
    if (!vivo()) return;
    // O público que o founder escreveu vale mais que o deduzido.
    if (publicoInformado.trim()) s = { ...s, publico_alvo: publicoInformado.trim().slice(0, 300) };
    setBrand(b);
    setSugestao(s);
    const dominioSalvo = pronta ? pronta.dominio : dominioDe(dados.url);
    const salvasAntes = lerPreferenciasSalvas(dominioSalvo);
    // Links salvos entram antes da busca, para a busca não marcar nada por cima da escolha antiga.
    concorrentes.restaurar(salvasAntes?.concorrentes ?? []);
    // Com site, a pesquisa de concorrentes e do que está em alta sai agora, em segundo plano, enquanto a
    // pessoa responde as perguntas. Sem site, sai quando o resumo da empresa fica pronto.
    if (!pronta && b) concorrentes.buscar(b, s.publico_alvo);
    let salvas = salvasAntes;
    // Com a conta, a gravação de cada etapa pode acontecer antes de "para quem" ser escolhido, e o servidor completa
    // perfil_alvo com "empresa". Então "empresa" só conta como escolha quando há perfil da empresa guardado.
    let perfisLidos: PerfisDaConta | null = null;
    if (conta && !banca) {
      // O que está na conta vale mais que o localStorage. Conta vazia com localStorage: leva o local para a conta.
      const daConta = await conta.esperarConta();
      if (!vivo()) return;
      if (daConta) {
        const ctx = daConta.contexto;
        const empresaConta = ctx?.dados?.contexto_empresa?.empresa?.trim().toLowerCase().replace(/^www\./, "") || null;
        avulsa.current = !!empresaConta && empresaConta !== dominioSalvo.toLowerCase().replace(/^www\./, "");
        setEmpresaDaConta(avulsa.current ? empresaConta : null);
        perfisLidos = daConta.perfis;
        perfisConta.current = daConta.perfis;
        // Na análise avulsa, o founder é o mesmo, mas o perfil da empresa da conta não é o deste site.
        aplicarPerfisDaConta(avulsa.current ? { founder: daConta.perfis.founder } : daConta.perfis, b);
        if (ctx && contaValePara(ctx.dados, dominioSalvo)) {
          salvas = ctx.dados;
          concorrentes.restaurar(ctx.dados.concorrentes ?? []);
        } else if (ctx && !ctx.dados && salvasAntes) {
          void conta.salvarAgora(salvasAntes);
        }
      }
    }
    if (salvas) {
      setDaUltimaVez(true);
      saberGuardado.current = salvas.conhecimento_founder;
      contextoGuardado.current = salvas.contexto_empresa;
      mockupsGuardados.current = salvas.mockups;
      setPlanoGuardado(salvas.plano_chamadas);
      const perfilEscolhido = !perfisLidos || salvas.perfil_alvo !== "empresa" || !!salvas.perfis?.empresa || !!perfisLidos.empresa;
      if (!dados.perfil && salvas.perfil_alvo && perfilEscolhido) {
        setPerfil(salvas.perfil_alvo);
        setEscolheuPerfil(true);
      }
      setPublico(salvas.publico_alvo?.trim() || s.publico_alvo);
      setObjetivos(salvas.objetivos.length ? salvas.objetivos : s.objetivos);
      setTom(salvas.tom_de_voz ?? s.tom_de_voz);
      setMexeuNoTom(!!salvas.tom_de_voz);
      setFormatos(salvas.formatos_permitidos.length ? salvas.formatos_permitidos : s.formatos);
      setFrequencia(salvas.frequencia_escolhida ?? s.frequencia);
      setDuracao(ehDuracao(salvas.duracao_video) ? salvas.duracao_video : "padrao");
      setTempoSemana(salvas.tempo_semana);
      setGravaVideo(salvas.grava_video);
      setRegistro(salvas.registro_profissional ?? "");
      const f = salvas.founder ?? {};
      if (!dados.founder) {
        const rede = (["linkedin", "instagram", "x"] as const).find((r) => f[r]);
        // Só preenche se a pessoa não escreveu o @ na tela da empresa.
        if (rede) setFounder((atual) => (atual.valor.trim() ? atual : { valor: f[rede] ?? "", rede }));
      }
      // Perfil do founder na tela da conta: só completa o que ainda está vazio.
      setFounderTela((atual) => ({
        ...atual,
        nome: atual.nome || f.nome || "",
        instagram: atual.instagram || f.instagram || "",
        linkedin: atual.linkedin || f.linkedin || "",
      }));
      const cf = salvas.conhecimento_founder;
      // Só preenche se a pessoa ainda não começou a escrever enquanto o site carregava.
      // Respostas antigas (com as perguntas da versão anterior) ficam guardadas, mas a tela mostra só as três novas.
      if (cf) setSaber((atual) => (Object.values(atual).some((v) => v.trim()) ? atual : { ...SABER_VAZIO, ...saberSalvo(cf) }));
      const falasSalvas = salvas.falas_reais;
      if (falasSalvas?.length) setFalas((atual) => (atual.length ? atual : falasSalvas));
      setObjetivoLivre(salvas.objetivo_livre ?? "");
      setAdmirados(salvas.perfis_admirados ?? []);
      const insp = salvas.inspiracoes.map((i) => i.url).slice(0, 3);
      setTurbo({
        inspiracoes: [...insp, "", "", ""].slice(0, 3),
        brandBook: salvas.brand_book_texto ?? "",
        fala: f.transcricao_audio ?? "",
        proibicoes: salvas.proibicoes,
      });
    } else {
      setDaUltimaVez(false);
      aplicarSugestao(s);
      // Nada guardado para resumir: o resumo curto dá lugar às perguntas.
      setPasso((p) => (p === "rapido" ? "saber" : p));
    }
    setCarregando(false);
  }

  /** Perfis salvos na conta preenchem a tela onde ainda está vazio (a conta vem antes do localStorage). */
  function aplicarPerfisDaConta(perfis: PerfisDaConta, b: BrandProfile | null) {
    const f = perfis.founder;
    if (f) {
      setFounderTela((atual) => ({
        nome: atual.nome || f.nome || "",
        instagram: atual.instagram || f.instagram || "",
        linkedin: atual.linkedin || f.linkedin_url || "",
        pilares: atual.pilares.some((x) => x.trim()) ? atual.pilares : [...(f.pilares ?? []), "", "", ""].slice(0, MAX_PILARES),
      }));
    }
    const e = perfis.empresa;
    setNomePerfilEmpresa((atual) => atual || e?.nome || b?.nome || "");
    if (e?.instagram) setRedes((r) => (r.empresa.valor.trim() ? r : { ...r, empresa: { valor: e.instagram ?? "", rede: "instagram" } }));
  }

  useEffect(() => {
    // Demo de jurado: marca e respostas já vieram prontas no primeiro render.
    if (banca) return;
    if (semSite) {
      // Quem já contou sobre a empresa antes não precisa digitar tudo de novo.
      const salva = lerEmpresaSalva<Empresa>();
      if (salva) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setEmpresa({
          ...EMPRESA_VAZIA,
          ...salva,
          redes: { ...EMPRESA_VAZIA.redes, ...salva.redes },
          semRede: { ...EMPRESA_VAZIA.semRede, ...salva.semRede },
          paleta: Array.isArray(salva.paleta) ? salva.paleta : [],
        });
      }
    } else {
      carregar();
    }
    // Invalida a leitura em andamento quando a tela sai (a resposta atrasada não mexe em nada).
    const exec = execucao;
    return () => {
      exec.current++;
    };
    // Roda uma vez por site; a tela é remontada quando os dados mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Sem site: a marca nasce do que a pessoa contou. Só pede sugestões de novo se nome ou descrição mudaram. */
  function confirmarEmpresa() {
    const b = brandSemSite(empresaParaMarca(empresa));
    salvarEmpresa(empresa);
    const mesmaMarca = brand?.dominio === b.dominio && !carregando;
    setBrand(b);
    // Rodada 13: com o @ do Instagram e sem print, as cores da marca vêm do feed (sem IA). Chegam depois; até lá,
    // vale a paleta do nicho. Falha ou feed sem cor: fica a do nicho.
    const arroba = empresa.semRede.instagram ? "" : empresa.redes.instagram.trim();
    if (arroba && !empresa.paleta.length) {
      postar<{ cores?: string[] }>("/api/brand/cores-feed", { instagram: arroba }, 15000)
        .then((r) => {
          const cores = (r.cores ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3);
          if (!cores.length) return;
          const comCores = { ...empresa, paleta: cores };
          salvarEmpresa(comCores);
          setEmpresa((atual) => (atual.nome === empresa.nome && atual.redes.instagram === empresa.redes.instagram && !atual.paleta.length ? { ...atual, paleta: cores } : atual));
          setBrand((atual) => (atual?.dominio === b.dominio ? brandSemSite(empresaParaMarca(comCores)) : atual));
        })
        .catch(() => {});
    }
    if (!mesmaMarca) carregar(b, empresa.publico);
    else if (empresa.publico.trim() && !publico.trim()) setPublico(empresa.publico.trim().slice(0, 300));
    concluirEtapa();
    setPasso("saber");
    window.scrollTo({ top: 0 });
  }

  const frase = useMemo(() => (mexeuNoTom ? fraseDoTom(tom) : sugestao.exemplo_tom), [mexeuNoTom, tom, sugestao.exemplo_tom]);
  const nicho = resumo.draft?.fonte === "ia" ? (NICHOS.find((n) => n.id === resumo.draft!.nicho)?.nome ?? resumo.draft.segmento) : "";

  function alternarObjetivo(id: ObjetivoId) {
    setObjetivos((atual) => (atual.includes(id) ? atual.filter((o) => o !== id) : [...atual, id].slice(-2)));
  }

  function alternarFormato(id: FormatoMotor) {
    setFormatos((atual) => (atual.includes(id) ? (atual.length > 1 ? atual.filter((f) => f !== id) : atual) : [...atual, id]));
  }

  function montarPreferencias(contexto?: ContextoConfirmado): Preferencias {
    const arroba = founder.valor.trim();
    const inspiracoes = turbo.inspiracoes
      .map(normalizarLink)
      .filter((u): u is string => !!u)
      .slice(0, 3)
      .map((url) => ({ url, tipo: tipoDaInspiracao(url) }));
    const conhecimento = usarSaber
      ? conhecimentoPreenchido({
          problema_cliente: saber.problema_cliente.slice(0, 600),
          objecao_cliente: saber.objecao_cliente.slice(0, 600),
          diferencial: saber.diferencial.slice(0, 600),
          crenca_contraria: saber.crenca_contraria.slice(0, 600),
          historia: saber.historia.slice(0, 600),
          caso_com_numero: saber.caso_com_numero.slice(0, 600),
        })
      : null;
    const objetivoEscrito = objetivoLivre.trim().slice(0, 200);
    const alvo = (contexto?.entendimento.publico || publico).trim();
    const perfis = comConta ? montarPerfis() : undefined;
    // Rodada 10: refazer o onboarding não apaga a ficha da marca que o founder editou em Sobre você.
    const contextoFinal = contexto ? comFichaDoFounder(contexto, contextoGuardado.current) : undefined;
    return {
      ...(contextoFinal ? { contexto_empresa: contextoFinal } : {}),
      perfil_alvo: perfil,
      ...(alvo ? { publico_alvo: alvo.slice(0, 300) } : {}),
      ...(conhecimento ? { conhecimento_founder: conhecimento } : {}),
      ...(usarSaber && falas.length ? { falas_reais: falas } : {}),
      founder: {
        ...(comConta ? founderDasPreferencias(founderTela, founder) : arroba ? { [founder.rede]: arroba } : {}),
        ...(turbo.fala.trim() ? { transcricao_audio: turbo.fala.trim().slice(0, 6000) } : {}),
      },
      ...(perfis ? { perfis } : {}),
      objetivos,
      ...(objetivoEscrito ? { objetivo_livre: objetivoEscrito } : {}),
      ...(textoDaHistoria ? { historia_pedida: textoDaHistoria.slice(0, 300) } : {}),
      tom_de_voz: tom,
      formatos_permitidos: formatos,
      frequencia_escolhida: frequencia,
      duracao_video: duracao,
      ...(tempoSemana ? { tempo_semana: tempoSemana } : {}),
      ...(gravaVideo ? { grava_video: gravaVideo } : {}),
      ...(registroPedido && registro.trim() ? { registro_profissional: registro.trim().slice(0, 60) } : {}),
      proibicoes: turbo.proibicoes,
      inspiracoes,
      ...(turbo.brandBook.trim() ? { brand_book_texto: turbo.brandBook.trim().slice(0, 20000) } : {}),
      noticias: [],
      concorrentes: concorrentes.finais(),
      perfis_admirados: admirados,
      ...(concorrentes.pesquisa ? { pesquisa_mercado: concorrentes.pesquisa } : {}),
      ...(mockupsEscolhidos() ? { mockups: mockupsEscolhidos() } : {}),
      // O plano de chamadas desta pauta (fica guardado e vem marcado na próxima); sem a tela dele, o guardado.
      ...(planoVaiNaGeracao(planoChamadas ?? planoGuardado) ? { plano_chamadas: (planoChamadas ?? planoGuardado)! } : {}),
    };
  }

  /** Escolhas dos exemplos para as preferências: as de agora, ou as guardadas se a pessoa não mexeu. */
  function mockupsEscolhidos(): EscolhasMockups | undefined {
    return escolhasMockups === undefined ? mockupsGuardados.current : (escolhasMockups ?? undefined);
  }

  /** Perfis de quem assina, só dos envolvidos. Parte do que veio da conta, para não perder tom, X e foto. */
  function montarPerfis(): PerfisDaConta | undefined {
    const out: PerfisDaConta = {};
    if (envolveFounder(perfil)) {
      const ig = founderTela.instagram.trim().slice(0, 200);
      const li = normalizarLink(founderTela.linkedin);
      const nome = founderTela.nome.trim().slice(0, 120);
      out.founder = {
        ...perfisConta.current.founder,
        nome: nome || undefined,
        instagram: ig || undefined,
        linkedin_url: li && li.length <= 500 ? li : undefined,
        pilares: founderTela.pilares.map((x) => x.trim().slice(0, 120)).filter(Boolean).slice(0, MAX_PILARES),
      };
    }
    if (envolveEmpresa(perfil)) {
      const arroba = semSite ? "" : redes.empresa.valor.trim();
      const ig = semSite ? empresa.redes.instagram.trim() : redes.empresa.rede === "instagram" ? arroba : "";
      const li = semSite ? normalizarLink(empresa.redes.linkedin) : redes.empresa.rede === "linkedin" ? normalizarLink(arroba) : null;
      const nome = (semSite ? empresa.nome : nomePerfilEmpresa || brand?.nome || "").trim().slice(0, 300);
      out.empresa = {
        ...perfisConta.current.empresa,
        nome: nome || undefined,
        instagram: ig.slice(0, 200) || undefined,
        linkedin_url: li && li.length <= 500 ? li : perfisConta.current.empresa?.linkedin_url,
        pilares: perfisConta.current.empresa?.pilares ?? [],
      };
    }
    return out.founder || out.empresa ? out : undefined;
  }

  /**
   * O que fica guardado (localStorage e conta). "Pular por agora" tira as respostas só da geração:
   * as que já estavam guardadas continuam lá para a próxima vez.
   */
  function paraGuardar(pedido: Preferencias): Preferencias {
    // A história pedida vale só para esta pauta: nunca fica nas preferências guardadas.
    const p: Preferencias = { ...pedido };
    delete p.historia_pedida;
    if (usarSaber) return p;
    const naTela = conhecimentoPreenchido(saberSalvo(saber as ConhecimentoFounder));
    const guardado = naTela ?? conhecimentoPreenchido(saberGuardado.current);
    // Pular tira as respostas só da geração; as frases de clientes ficam guardadas como as respostas.
    const base: Preferencias = falas.length ? { ...p, falas_reais: falas } : p;
    return guardado ? { ...base, conhecimento_founder: guardado } : base;
  }

  /** Grava onde hoje grava o localStorage e, com a conta, também nela (com debounce) e nos perfis. */
  function guardar(dominioGuardado: string, p: Preferencias) {
    const g = paraGuardar(p);
    salvarPreferencias(dominioGuardado, g);
    if (!comConta || !conta || avulsa.current) return;
    conta.salvar(g);
    if (p.perfis) conta.salvarPerfis(p.perfis);
  }

  /**
   * Com a conta, cada etapa concluída já fica guardada (não só ao gerar), pelo mesmo debounce e controle de versão.
   * Antes do resumo, o contexto confirmado é o da última vez. Sem "para quem" escolhido, os perfis não vão.
   */
  function guardarEtapa(comPerfis: boolean) {
    if (!comConta || !conta || banca || avulsa.current) return;
    const dominioGuardado = semSite ? brand?.dominio : dominio;
    if (!dominioGuardado) return;
    const p = montarPreferencias(contextoGuardado.current);
    const { perfis, ...semPerfis } = p;
    const g = paraGuardar(escolheuPerfil ? p : semPerfis);
    salvarPreferencias(dominioGuardado, g);
    conta.salvar(g);
    if (comPerfis && escolheuPerfil && perfis) conta.salvarPerfis(perfis);
  }

  /** Marca a etapa como concluída; a gravação sai no efeito abaixo, com o estado já atualizado. */
  function concluirEtapa(comPerfis = false) {
    if (!comConta) return;
    etapaConcluida.current = { perfis: comPerfis || !!etapaConcluida.current?.perfis };
  }

  useEffect(() => {
    const pedido = etapaConcluida.current;
    // A leitura do site e da conta ainda em andamento: grava quando terminar, para não passar por cima da conta.
    if (!pedido || carregando) return;
    etapaConcluida.current = null;
    guardarEtapa(pedido.perfis);
    // `guardarEtapa` lê o estado atual; o que dispara é a troca de etapa ou o fim da leitura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passo, etapa, carregando]);

  /** Com a conta, quem inclui o founder precisa dizer o nome (ele assina os posts). */
  function faltaNome(): boolean {
    if (!comConta || !escolheuPerfil || !envolveFounder(perfil) || founderTela.nome.trim()) return false;
    setErroNome("Escreva seu nome para seguir. Ele assina os seus posts.");
    return true;
  }

  /** `pronto`: contexto confirmado da última vez (resumo curto), sem refazer a análise do negócio. */
  function gerar(pronto?: ContextoConfirmado) {
    setErroGerar("");
    if (comConta && !escolheuPerfil) {
      setErroPerfil("Escolha para quem é o post antes de gerar.");
      irEtapa(0);
      return;
    }
    if (faltaNome()) {
      irEtapa(0);
      return;
    }
    if (banca) {
      // Nada a esperar nem a salvar: a análise já está pronta e a próxima visita começa do zero.
      const arroba = redes.empresa.valor.trim();
      onGerar(montarPreferencias(), banca.brand, {
        instagram: redes.empresa.rede === "instagram" ? arroba : "",
        linkedin: redes.empresa.rede === "linkedin" ? arroba : "",
        x: redes.empresa.rede === "x" ? arroba : "",
        facebook: redes.facebook.trim(),
        quantidade: redes.quantidade,
        paletaInstagram: redes.paletaInstagram,
        perfil,
      });
      return;
    }
    // Material ainda sendo lido, resumo ainda sem análise ou fala gravada ainda sendo guardada: espera e gera
    // sozinho, sem mandar a pessoa voltar.
    if (!pronto && (falaGuardando || (brand && (materiais.pendente || !resumo.pronto)))) {
      if (brand && !resumo.pronto && !materiais.pendente && !resumo.ocupado) void resumo.analisar();
      setEsperando(true);
      return;
    }
    const pedido = montarPedido(pronto);
    if (typeof pedido === "string") {
      setErroGerar(pedido);
      return;
    }
    guardar(pedido.dominioGuardado, pedido.p);
    onGerar(pedido.p, pedido.brand, pedido.redes);
  }

  /**
   * O pedido que o clique em gerar manda (e o que a pauta antecipada usa, para as duas assinaturas baterem):
   * preferências, a marca e as redes. Texto: o resumo não fecha (a mensagem para a pessoa).
   */
  function montarPedido(pronto?: ContextoConfirmado): { p: Preferencias; brand: BrandProfile | null; redes: Partial<DadosFormulario>; dominioGuardado: string } | string {
    let contexto: ContextoConfirmado | undefined = pronto;
    if (brand && !contexto) {
      const c = resumo.montar();
      if (typeof c === "string") return c;
      contexto = c;
    }
    const p = montarPreferencias(contexto);
    const quem = comConta
      ? { perfil, ...founderDaUrl(founderTela) }
      : { perfil, founder: founder.valor.trim() || undefined, redeFounder: founder.valor.trim() ? founder.rede : undefined };
    if (semSite) {
      const dadosEmpresa = empresaParaMarca(empresa);
      const b = brandSemSite(dadosEmpresa);
      const h = dadosEmpresa.handles ?? {};
      return {
        p,
        brand: b,
        dominioGuardado: b.dominio,
        redes: {
          url: b.url,
          instagram: h.instagram ?? "",
          linkedin: h.linkedin ?? "",
          x: h.x ?? "",
          facebook: h.facebook ?? "",
          quantidade: redes.quantidade,
          paletaInstagram: dadosEmpresa.paleta ?? [],
          ...quem,
        },
      };
    }
    const arroba = redes.empresa.valor.trim();
    return {
      p,
      brand: redes.paletaInstagram.length ? null : brand,
      dominioGuardado: dominio,
      redes: {
        instagram: redes.empresa.rede === "instagram" ? arroba : "",
        linkedin: redes.empresa.rede === "linkedin" ? arroba : "",
        x: redes.empresa.rede === "x" ? arroba : "",
        facebook: redes.facebook.trim(),
        quantidade: redes.quantidade,
        paletaInstagram: redes.paletaInstagram,
        ...quem,
      },
    };
  }

  // ---------- Primeira pauta antecipada (nos Exemplos, antes do clique) ----------
  const politicaAntecipada = useRef(criarPoliticaAntecipada());
  // Pronto para antecipar: nos Exemplos, com os exemplos já na tela, o resumo confirmado, os materiais lidos, a fala
  // guardada, "para quem" escolhido e o nome de quem assina. Qualquer mudança no pedido muda a assinatura.
  const prontoParaAntecipar =
    !!onAntecipar &&
    !banca &&
    naEtapaExemplos &&
    mockups.fase !== "carregando" &&
    !esperando &&
    !falaGuardando &&
    // O que chega sozinho e muda o pedido (a pesquisa de concorrentes, a análise do resumo) precisa ter terminado:
    // senão a pauta antecipada é descartada sem a pessoa ter mudado nada.
    concorrentes.status !== "carregando" &&
    !resumo.ocupado &&
    !(brand && (materiais.pendente || !resumo.pronto)) &&
    (!comConta || escolheuPerfil) &&
    !(comConta && escolheuPerfil && envolveFounder(perfil) && !founderTela.nome.trim()) &&
    // Auditoria final (B1): só depois de a pessoa opinar em algum exemplo. Antes disso, a opinião que ela ia dar mudava o
    // pedido e a pauta já começada não servia mais.
    Object.keys(opinioesNaTela).length > 0;
  const temporizadorAntecipada = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimaAssinatura = useRef<string | null>(null);
  /** A assinatura do pedido que o clique mandaria agora (null: ainda não dá para antecipar). Só em efeito e evento. */
  function assinaturaAgora(): { assinatura: string; pedido: Exclude<ReturnType<typeof montarPedido>, string> } | null {
    if (!prontoParaAntecipar) return null;
    const pedido = montarPedido();
    if (typeof pedido === "string") return null;
    return { assinatura: assinaturaDaGeracao({ ...dados, ...pedido.redes }, pedido.p), pedido };
  }
  // Depois de cada render: com o pedido pronto, agenda (com espera); fora dos Exemplos, descarta o que estava sendo
  // escrito. Auditoria final (B1): a pauta que já começou fica, mesmo com o pedido mudado ou algo passageiro (o clique
  // espera por ela e nunca começa outra).
  useEffect(() => {
    if (!onAntecipar) return;
    const agoraAss = assinaturaAgora()?.assinatura ?? null;
    const chave = `${naEtapaExemplos}|${agoraAss}`;
    if (chave === ultimaAssinatura.current) return;
    ultimaAssinatura.current = chave;
    if (temporizadorAntecipada.current) clearTimeout(temporizadorAntecipada.current);
    const r = decidirAntecipada(politicaAntecipada.current, { naExemplos: naEtapaExemplos, assinatura: agoraAss });
    if (r.descartar) onDescartarAntecipada?.();
    if (!r.agendar || !agoraAss) return;
    const politica = politicaAntecipada.current;
    // Espera a pessoa parar de marcar exemplos: marcar de novo em seguida não gasta nada.
    temporizadorAntecipada.current = setTimeout(() => {
      const atual = assinaturaAgora();
      if (!atual || atual.assinatura !== agoraAss) return;
      politica.comecou(agoraAss);
      onAntecipar(atual.pedido.p, atual.pedido.brand, atual.pedido.redes);
    }, ESPERA_ANTECIPAR_MS);
  });
  useEffect(
    () => () => {
      if (temporizadorAntecipada.current) clearTimeout(temporizadorAntecipada.current);
    },
    [],
  );

  useEffect(() => {
    if (!esperando || falaGuardando || (brand && (materiais.pendente || !resumo.pronto))) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsperando(false);
    gerar();
    // `gerar` lê o estado atual; o que importa aqui é a leitura e a análise terminarem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esperando, falaGuardando, brand, materiais.pendente, resumo.pronto]);

  function irPara(p: typeof passo) {
    setPasso(p);
    window.scrollTo({ top: 0 });
  }

  function irEtapa(n: number) {
    setEtapa(Math.max(0, Math.min(ultima, n)));
    window.scrollTo({ top: 0 });
  }

  /** Próxima etapa. Com a conta, "para quem" precisa ser escolhido antes de sair do primeiro bloco. */
  function avancar() {
    if (qual === "Para quem" && comConta && !escolheuPerfil) {
      setErroPerfil("Escolha uma das três opções para seguir.");
      return;
    }
    if (qual === "Para quem" && faltaNome()) {
      document.getElementById("founder-nome")?.focus();
      return;
    }
    concluirEtapa(qual === "Para quem");
    irEtapa(etapa + 1);
  }

  /** Resumo curto: gera com o que já está guardado. Falta quem assina: abre a primeira etapa para escolher. */
  function gerarRapido() {
    if (comConta && (!escolheuPerfil || (envolveFounder(perfil) && !founderTela.nome.trim()))) {
      if (!escolheuPerfil) setErroPerfil("Escolha para quem é o post antes de gerar.");
      else faltaNome();
      setPasso("ajustes");
      irEtapa(0);
      return;
    }
    gerar(contextoGuardado.current);
  }

  if (comConta && conta && (conta.fase === "verificando" || conta.fase === "fora")) return <EntrarConta conta={conta} />;

  // Uma linha, no topo de cada passo, quando a análise é avulsa (Outro site com a empresa da conta já confirmada).
  const avisoAvulsa = empresaDaConta ? (
    <p className="mb-5 rounded-2xl bg-papel-2 px-4 py-3 text-sm leading-snug text-tinta-2">
      <strong className="font-semibold text-tinta">Análise avulsa:</strong> não muda a sua empresa nem o que o vozel.ai sabe sobre você. Para trocar de empresa, use Sobre
      você.
    </p>
  ) : null;

  // Auditoria da noite (A5): o custo do onboarding no topo do primeiro passo, antes de a pessoa preencher tudo; sem saldo
  // para ele, o aviso com o contato no mesmo lugar.
  const custoNoComeco =
    nova || !custoPauta ? null : custoPauta.cabe ? (
      <p className="mb-5 rounded-2xl bg-papel-2 px-4 py-3 text-sm leading-snug text-tinta-2">
        A primeira pauta {textoDoCusto(custoPauta.creditos)}, já com a leitura do seu negócio, a pesquisa do seu mercado e as capas. Só desconta quando você clicar em
        Gerar.
      </p>
    ) : (
      <AvisoSemCreditos className="mb-5" texto={textoDoSaldoCurto("A primeira pauta", custoPauta.creditos, custoPauta.saldo)} />
    );

  if (passo === "empresa") {
    return (
      <>
      {custoNoComeco}
      <TelaSemSite
        materiais={materiais}
        empresa={empresa}
        onChange={setEmpresa}
        founder={founder}
        onFounder={setFounder}
        concorrentes={concorrentes}
        onContinuar={confirmarEmpresa}
      />
      </>
    );
  }

  const nomeEmpresa = empresa.nome.trim() || "a sua empresa";
  const blocoChamadas = (
    <PlanoDeChamadas
      key={planoGuardado ? JSON.stringify(planoGuardado) : "recomendado"}
      quantidade={redes.quantidade}
      recomendacao={recomendacaoChamadas}
      inicial={planoGuardado ?? null}
      onChange={setPlanoChamadas}
      desabilitado={esperando}
    />
  );

  if (passo === "rapido") {
    const respondidasAntes = PERGUNTAS_FOUNDER.filter((p) => saber[p.id].trim()).length;
    const quemAssina = ({ founder: "Você", empresa: "A empresa", ambos: "Você e a empresa" } as const)[perfil];
    const nomesObjetivos = objetivos.map((o) => OBJETIVOS.find((x) => x.id === o)?.nome).filter(Boolean);
    const linhas: [string, string][] = [
      ["Marca", brand?.nome ?? dominio],
      ...(comConta && escolheuPerfil && quemAssina ? [["Quem assina", founderTela.nome.trim() && envolveFounder(perfil) ? `${quemAssina} (${founderTela.nome.trim()})` : quemAssina] as [string, string]] : []),
      ["Para quem você escreve", publico.trim() || "a gente deduz pelo site"],
      ["O que você quer", nomesObjetivos.length ? nomesObjetivos.join(" e ") : "a gente sugere"],
      ["O que você contou", respondidasAntes ? `${respondidasAntes} de 3 perguntas respondidas` : "nenhuma pergunta respondida ainda"],
      ["Quantos posts", `${redes.quantidade}`],
    ];
    return (
      <div className="animate-subir">
        {voltar && (
          <button type="button" onClick={voltar.onVoltar} className={`mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-tinta-2 ${LINK} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta`}>
            <span aria-hidden>←</span> {voltar.rotulo}
          </button>
        )}
        {avisoAvulsa}
        <h1 className="text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl">Uma pauta nova com o que você já contou</h1>
        <p className="mt-3 text-lg leading-relaxed text-tinta-2">Não precisa responder tudo de novo. Confira e gere; se algo mudou, ajuste antes.</p>
        {carregando ? (
          <div className={CARTAO} role="status" aria-live="polite">
            <p className="text-sm text-tinta-2">
              Buscando o que você já contou <span className="inline-block animate-pisca text-pauta">▍</span>
            </p>
            <div className="space-y-4" aria-hidden>
              {[40, 64, 52, 36].map((w) => (
                <div key={w} className="h-5 animate-pulse rounded-full bg-papel" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>
        ) : (
          <dl className="mt-6 divide-y divide-tinta/10 rounded-3xl border border-tinta/10 bg-white px-5 py-2 shadow-[0_30px_60px_-40px_rgba(22,19,15,.35)] sm:px-8 sm:py-3">
            {linhas.map(([rotulo, valor]) => (
              <div key={rotulo} className="grid gap-0.5 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="text-sm text-tinta-3">{rotulo}</dt>
                <dd className="text-base text-tinta">{valor}</dd>
              </div>
            ))}
          </dl>
        )}
        {!carregando && comConta && (
          <ProximasHistorias
            historias={historias.lista}
            escolhida={historiaEscolhida}
            erro={historias.erro}
            onEscolher={setHistoriaEscolhida}
            onDescartar={(id) => {
              if (id === historiaEscolhida) setHistoriaEscolhida(null);
              void historias.descartar(id);
            }}
          />
        )}
        {!carregando && blocoChamadas}
        <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-tinta/10 bg-papel/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:mt-8 sm:border-0 sm:bg-transparent sm:p-0">
          {/* O custo acima do botão, no tamanho do texto (auditoria da noite, P2). */}
          {custoPauta?.cabe && <p className="w-full text-sm text-tinta-2">Esta pauta {textoDoCusto(custoPauta.creditos)}.</p>}
          {semSaldoPauta ? <AvisoSemCreditos className="flex-1" /> : <button
            type="button"
            onClick={gerarRapido}
            disabled={carregando}
            aria-disabled={esperando}
            className={`tocavel h-12 flex-1 rounded-full px-7 text-base font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-progress disabled:opacity-60 sm:h-14 sm:flex-none sm:text-lg ${esperando ? "cursor-progress bg-pauta-escura/70" : "bg-pauta-escura hover:bg-pauta-funda"}`}
          >
            {esperando ? "Terminando o resumo…" : "Gerar a pauta"}
          </button>}
          <button
            type="button"
            onClick={() => irPara("saber")}
            disabled={carregando}
            className={`inline-flex min-h-11 shrink-0 items-center text-base font-medium text-tinta-2 ${LINK} disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta`}
          >
            Ajustar antes
          </button>
        </div>
        {esperando && (
          <p role="status" className="mt-3 text-sm text-tinta-3">
            A pauta começa sozinha assim que terminar. Não precisa clicar de novo.
          </p>
        )}
        {erroGerar && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {erroGerar}
          </p>
        )}
      </div>
    );
  }


  if (passo === "saber") {
    return (
      <>
      {avisoAvulsa}
      {!semSite && custoNoComeco}
      <PassoSaber
        instagram={dados.url.includes("instagram.com/")}
        saber={saber}
        onChange={setSaber}
        falas={falas}
        onFalas={setFalas}
        lendo={carregando && !semSite ? dominio : null}
        espera={
          carregando && semSite
            ? `Enquanto isso, a gente prepara as sugestões para ${nomeEmpresa}.`
            : concorrentes.status === "carregando"
              ? "Enquanto você responde, a gente pesquisa seus concorrentes e o que está em alta no seu mercado."
              : null
        }
        semSite={semSite}
        leitura={grifos}
        onVoltar={semSite ? () => irPara("empresa") : rapido ? () => irPara("rapido") : voltar?.onVoltar}
        rotuloVoltar={semSite ? undefined : rapido ? "Voltar ao resumo" : voltar?.rotulo}
        onContinuar={(usar) => {
          setUsarSaber(usar);
          // O @ do founder que veio da tela da empresa (sem site) aparece no perfil dele.
          if (comConta && founder.valor.trim()) setFounderTela((f) => completarComArroba(f, founder));
          concluirEtapa();
          setPasso("ajustes");
          setEtapa(0);
          window.scrollTo({ top: 0 });
        }}
      />
      </>
    );
  }

  const respondidas = usarSaber ? PERGUNTAS_FOUNDER.filter((p) => saber[p.id].trim()).length : 0;

  if (carregando) {
    return (
      <div role="status" aria-live="polite">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{semSite ? `Pensando em ${nomeEmpresa}` : `Lendo ${dominio}`}</h1>
        <p className="mt-3 text-tinta-2">
          {semSite ? "Montando as sugestões com o que você contou, para você só corrigir." : "Tirando do site o que dá para tirar, para você só corrigir."}{" "}
          <span className="inline-block animate-pisca text-pauta">▍</span>
        </p>
        <div className="mt-8 space-y-6 rounded-3xl border border-tinta/10 bg-white p-5 sm:p-8" aria-hidden>
          {[5, 4, 6].map((n, i) => (
            <div key={i}>
              <div className="h-4 w-32 animate-pulse rounded-full bg-papel-2" />
              <div className="mt-3 flex flex-wrap gap-2">
                {Array.from({ length: n }).map((_, k) => (
                  <span key={k} className="h-10 animate-pulse rounded-full bg-papel" style={{ width: `${5 + ((k * 37) % 5)}rem` }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const deOnde = semSite ? "pelo que você contou" : brand?.instagram ? "pelo seu Instagram" : "pelo seu site";
  const titulos = ({
    "Para quem": { titulo: "Para quem é e o que você quer", sub: `A gente já preencheu ${deOnde}. Confira e siga.` },
    Materiais: { titulo: "Tem algum material da empresa?", sub: "Opcional. A IA usa para acertar produto, tom e cores. Dá para pular." },
    Tom: { titulo: "Como a sua marca fala", sub: "Arraste até soar como você. A frase embaixo muda junto." },
    Redes:
      semSite || comConta
        ? { titulo: "Quantos posts", sub: "O resto a gente já ajustou. Se quiser, mude nos detalhes." }
        : { titulo: "Onde você posta", sub: "" },
    Resumo: banca
      ? { titulo: "A gente entendeu isso.", sub: "Confira o resumo e gere a sua pauta." }
      : { titulo: "A gente entendeu isso. Ajusta o que estiver errado.", sub: "" },
    Exemplos: {
      titulo: "Quais destes você postaria?",
      sub: "Exemplos com a sua marca. Marque os que têm a sua cara e os que você não quer: a primeira pauta segue isso. Marcar é opcional.",
    },
  } satisfies Record<EtapaId, { titulo: string; sub: string }>)[qual];
  const enterAvanca = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      avancar();
    }
  };
  const campoPublico = (
    <input
      id="ajuste-publico"
      value={publico}
      onChange={(e) => setPublico(e.target.value)}
      onKeyDown={enterAvanca}
      maxLength={300}
      placeholder="Ex.: dona de clínica pequena que perde paciente no WhatsApp"
      autoComplete="off"
      className="mt-3 h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta"
    />
  );

  return (
    <div className="animate-subir" key={etapa}>
      <button
        type="button"
        onClick={() => (etapa === 0 ? irPara("saber") : irEtapa(etapa - 1))}
        className={`mb-4 inline-flex min-h-11 items-center gap-1 text-sm text-tinta-2 ${LINK} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta`}
      >
        <span aria-hidden>←</span> {etapa === 0 ? "Voltar para as perguntas" : "Voltar"}
      </button>
      {avisoAvulsa}

      <div className="flex items-center gap-3" aria-hidden>
        <div className="flex gap-1.5">
          {etapas.map((nome, i) => (
            <span key={nome} className={`h-1.5 w-8 rounded-full transition-colors duration-500 ${i <= etapa ? "bg-pauta" : "bg-tinta/10"}`} />
          ))}
        </div>
        <span className="text-sm tabular-nums text-tinta-3">
          {etapa + 1} de {etapas.length}
        </span>
      </div>
      <p className="sr-only" aria-live="polite">{`Etapa ${etapa + 1} de ${etapas.length}: ${qual}`}</p>

      <h1 className="mt-4 text-balance font-display text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl">{titulos.titulo}</h1>
      {titulos.sub && <p className="mt-3 text-lg leading-relaxed text-tinta-2">{titulos.sub}</p>}

      {qual === "Para quem" && (
        <div className={CARTAO}>
          {comConta && (
            <ParaQuem
              perfil={escolheuPerfil ? perfil : null}
              onPerfil={(p) => {
                setPerfil(p);
                setEscolheuPerfil(true);
                setErroPerfil("");
              }}
              founder={founderTela}
              onFounder={(f) => {
                setFounderTela(f);
                if (f.nome.trim()) setErroNome("");
              }}
              erroNome={erroNome}
              empresa={
                semSite
                  ? { nome: empresa.nome, arroba: { valor: empresa.redes.instagram, rede: "instagram" }, resumo: resumoRedes(empresa), onEditar: () => irPara("empresa") }
                  : {
                      nome: nomePerfilEmpresa,
                      onNome: setNomePerfilEmpresa,
                      arroba: redes.empresa,
                      onArroba: (a) => setRedes((r) => ({ ...r, empresa: a })),
                    }
              }
              erro={erroPerfil}
            />
          )}
          <div>
            <label htmlFor="ajuste-publico" className={`block ${SUBTITULO}`}>
              Quem você quer atingir?
            </label>
            {!grifos && <p className="mt-1 text-sm text-tinta-3">Quanto mais específico, mais a pessoa se reconhece no post.</p>}
            {grifos && publico.trim() ? (
              <CaixaLeitura className="mt-3" texto={publico} grifos={grifos.grifos} editor={campoPublico} />
            ) : (
              campoPublico
            )}
          </div>
          <fieldset>
            <legend className={SUBTITULO}>O que você quer com os posts</legend>
            <p className="mt-1 text-sm text-tinta-3">Até 2. Se marcar um terceiro, o mais antigo sai.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {OBJETIVOS.map((o) => (
                <Chip key={o.id} ativo={objetivos.includes(o.id)} onClick={() => alternarObjetivo(o.id)}>
                  {o.nome}
                </Chip>
              ))}
            </div>
            {!banca && (
              <>
                <label htmlFor="ajuste-objetivo-livre" className="mt-4 block text-sm text-tinta-2">
                  Ou escreva com as suas palavras <span className="text-tinta-3">(opcional)</span>
                </label>
                <input
                  id="ajuste-objetivo-livre"
                  value={objetivoLivre}
                  onChange={(e) => setObjetivoLivre(e.target.value)}
                  onKeyDown={enterAvanca}
                  maxLength={200}
                  autoComplete="off"
                  placeholder="Ex.: fechar 10 clínicas novas até dezembro"
                  className="mt-1 h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta"
                />
              </>
            )}
          </fieldset>
          {registroPedido && (
            <div>
              <label htmlFor="ajuste-registro" className={`block ${SUBTITULO}`}>
                {registroPedido.rotulo} <span className="font-sans text-sm font-normal text-tinta-3">(opcional)</span>
              </label>
              <p className="mt-1 text-sm text-tinta-3">O seu conselho pede o registro nos posts. Escreva uma vez e ele entra sozinho onde precisar.</p>
              <input
                id="ajuste-registro"
                value={registro}
                onChange={(e) => setRegistro(e.target.value)}
                onKeyDown={enterAvanca}
                maxLength={60}
                autoComplete="off"
                placeholder={registroPedido.exemplo}
                className="mt-2 h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta"
              />
            </div>
          )}
        </div>
      )}

      {qual === "Materiais" && (
        <div className={CARTAO}>
          <MateriaisEmpresa controle={materiais} titulo={false} />
        </div>
      )}

      {qual === "Tom" && (
        <div className={CARTAO}>
          <fieldset>
            <legend className="sr-only">Tom de voz</legend>
            <div className="space-y-4">
              {REGUAS_TOM.map((r) => {
                const v = tom[r.id as Regua];
                return (
                  <div key={r.id} className="grid grid-cols-[4.75rem_minmax(0,1fr)_4.75rem] items-center gap-2 text-sm sm:grid-cols-[6rem_minmax(0,1fr)_6rem] sm:gap-3">
                    <span className="text-tinta-2" aria-hidden>
                      {r.esquerda}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(v * 100)}
                      onChange={(e) => {
                        setTom((t) => ({ ...t, [r.id]: Number(e.target.value) / 100 }));
                        setMexeuNoTom(true);
                      }}
                      aria-label={`De ${r.esquerda} a ${r.direita}`}
                      aria-valuetext={descreverRegua(v, r.esquerda, r.direita)}
                      className="h-11 w-full min-w-0 cursor-pointer accent-tinta"
                    />
                    <span className="text-right text-tinta-2" aria-hidden>
                      {r.direita}
                    </span>
                  </div>
                );
              })}
            </div>
            <figure className="mt-5 rounded-2xl bg-papel px-4 py-4 sm:px-5">
              <figcaption className="text-xs font-medium text-tinta-3">Soaria assim</figcaption>
              <blockquote className="mt-1.5 font-display text-lg font-medium leading-snug tracking-[-0.01em] text-tinta" aria-live="polite">
                “{frase}”
              </blockquote>
            </figure>
          </fieldset>
        </div>
      )}

      {qual === "Redes" && (
        <div className={CARTAO}>
          {semSite ? (
            <CampoQuantidade valor={redes.quantidade} onChange={(quantidade) => setRedes((r) => ({ ...r, quantidade }))} />
          ) : comConta ? (
            <AjustesRedes redes={redes} onChange={setRedes} founder={founder} onFounder={setFounder} titulo="sr-only" soExtras />
          ) : (
            <AjustesRedes
              redes={redes}
              onChange={setRedes}
              founder={founder}
              onFounder={setFounder}
              titulo="sr-only"
              banca={banca ? { founder: linhaDoFounder(banca) } : null}
            />
          )}

          {!banca && (
            <div className="border-t border-tinta/10 pt-5">
              <SeuRitmo
                tempo={tempoSemana}
                grava={gravaVideo}
                frequencia={frequencia}
                onTempo={(t) => {
                  setTempoSemana(t);
                  setFrequencia(estagioSugerido({ tempo_semana: t, grava_video: gravaVideo }).frequencia);
                }}
                onGrava={(g) => {
                  setGravaVideo(g);
                  setFrequencia(estagioSugerido({ tempo_semana: tempoSemana, grava_video: g }).frequencia);
                }}
                onFrequencia={setFrequencia}
              />
            </div>
          )}

          <div className="border-t border-tinta/10 pt-5">
            {!banca && (
              <button type="button" onClick={() => setDetalhes((v) => !v)} aria-expanded={detalhes} aria-controls="ajustar-detalhes" className={`text-sm font-medium text-tinta-2 ${LINK}`}>
                {detalhes ? "Fechar os detalhes" : comConta ? "Ajustar detalhes (formatos, duração dos vídeos e extras)" : "Ajustar detalhes (quem assina, formatos, duração dos vídeos e extras)"}
              </button>
            )}
            {!detalhes && (
              <p className={`text-sm text-tinta-3 ${banca ? "" : "mt-2"}`}>
                Já deixamos pronto: {comConta ? "" : `quem assina (${PERFIS.find((p) => p.id === perfil)?.nome.toLowerCase()}), `}
                {formatos.length} {formatos.length === 1 ? "formato" : "formatos"} e frequência{" "}
                {FREQUENCIAS.find((f) => f.id === frequencia)?.nome.toLowerCase()}, com vídeos de {DURACOES.find((d) => d.id === duracao)?.faixa}.
              </p>
            )}
            {detalhes && !banca && (
              <div id="ajustar-detalhes" className="mt-6 space-y-8">
                <fieldset hidden={comConta}>
                  <legend className={SUBTITULO}>Quem assina os posts</legend>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {PERFIS.map((p) => (
                      <Chip key={p.id} ativo={perfil === p.id} onClick={() => setPerfil(p.id)}>
                        {p.nome}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className={SUBTITULO}>Formatos</legend>
                  <p className="mt-1 text-sm text-tinta-3">Marque quantos quiser. Pelo menos um fica ligado.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {FORMATOS_MOTOR.map((f) => (
                      <Chip key={f.id} ativo={formatos.includes(f.id)} onClick={() => alternarFormato(f.id)}>
                        {f.nome}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className={SUBTITULO}>Duração dos vídeos</legend>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {DURACOES.map((d) => (
                      <Chip key={d.id} ativo={duracao === d.id} onClick={() => setDuracao(d.id)}>
                        {d.nome}, {d.faixa}
                      </Chip>
                    ))}
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-tinta-2">{PORQUE_DURACAO}</p>
                </fieldset>
                <TelaTurbinar turbo={turbo} onChange={setTurbo} onOcupado={setFalaGuardando} />
              </div>
            )}
          </div>
        </div>
      )}

      {qual === "Exemplos" && (
        <EscolherMockups
          estado={brand ? mockups : { fase: "erro", mensagem: "Sem o site aberto, não dá para desenhar os exemplos agora. Pode gerar assim mesmo." }}
          marca={{
            nome: brand?.nome ?? nomeEmpresa,
            handle: (brand?.handles?.instagram ?? brand?.handles?.linkedin ?? brand?.dominio ?? "").replace(/^@/, ""),
            logo: brand?.logo ?? null,
            dominio: brand?.dominio,
          }}
          opinioes={opinioesNaTela}
          onOpinar={opinar}
        />
      )}
      {qual === "Exemplos" && !banca && (
        <div className="mt-8 rounded-3xl border border-tinta/10 bg-white p-5 sm:p-8">
          <CampoAdmirados valor={admirados} onChange={setAdmirados} titulo={SUBTITULO} />
        </div>
      )}
      {qual === "Exemplos" && !banca && blocoChamadas}

      {qual === "Resumo" && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-tinta-2">
            <span>
              <strong className="text-tinta">{brand?.nome ?? dominio}</strong>
              {nicho ? ` · ${nicho}` : ""}
              {brand ? "" : " · não consegui abrir o site agora, então usei um ponto de partida comum"}
            </span>
          </div>

          {daUltimaVez && (
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-sm text-tinta-2">
              {semSite ? "Trouxe os ajustes que você fez da última vez para esta empresa." : "Trouxe os ajustes que você fez da última vez neste site."}
              <button
                type="button"
                onClick={() => {
                  aplicarSugestao(sugestao);
                  setDaUltimaVez(false);
                }}
                className={`inline-flex min-h-11 items-center ${LINK}`}
              >
                {semSite ? "usar a sugestão nova" : "usar o que o site sugere"}
              </button>
            </p>
          )}

          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-sm text-tinta-2">
            <span>
              <strong className="text-tinta">Sobre o seu negócio:</strong>{" "}
              {banca && respondidas
                ? "suas respostas viram assunto de post."
                : respondidas
                  ? `${respondidas} de 3 respondidas, e elas viram assunto de post.`
                  : `pulado por agora. Os posts saem só do ${semSite ? "que você contou" : "site"}.`}
            </span>
            <button type="button" onClick={() => irPara("saber")} className={`inline-flex min-h-11 items-center px-1 ${LINK}`}>
              {respondidas ? "editar" : "responder agora"}
            </button>
          </p>

          {semSite && (
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-tinta/10 bg-white px-4 py-3 text-sm text-tinta-2">
              <span>
                <strong className="text-tinta">Sua empresa e redes:</strong> {resumoRedes(empresa)}
              </span>
              <button type="button" onClick={() => irPara("empresa")} className={`inline-flex min-h-11 items-center px-1 ${LINK}`}>
                editar
              </button>
            </p>
          )}

          <div className={CARTAO}>
            <ResumoNegocio controle={resumo} leitura={grifos} />
            {!banca && (
              <CampoConcorrentes
                controle={concorrentes}
                titulo={SUBTITULO}
                publico={
                  brand
                    ? {
                        valor: resumo.draft?.publico ?? publico,
                        onChange: (v) => (resumo.draft ? resumo.editar({ publico: v }) : setPublico(v)),
                        onBuscar: (v) => {
                          const c = resumo.montar();
                          concorrentes.buscar(brand, v, typeof c === "string" ? undefined : { ...c, entendimento: { ...c.entendimento, publico: v } });
                        },
                      }
                    : undefined
                }
              />
            )}
          </div>
          {banca && <p className="mt-3 text-sm text-tinta-3">Se quiser, dá para enviar logo, PDF e planilhas da empresa para a IA acertar ainda mais.</p>}
        </>
      )}

      {/* Barra fixa no celular: a próxima ação nunca some da tela. Na demo do jurado, fixa em qualquer tela. Na última
          etapa, fora da demo, o "Gerar minha pauta" fica no fim da lista: gerar custa e rolar os exemplos com o polegar
          não pode disparar uma pauta. */}
      {/* O custo acima do botão de gerar, no tamanho do texto (auditoria da noite, P2). */}
      {!banca && etapa === ultima && custoPauta?.cabe && <p className="mt-8 text-sm text-tinta-2">Esta pauta {textoDoCusto(custoPauta.creditos)}.</p>}
      <div
        className={
          banca
            ? BARRA_FIXA
            : etapa === ultima
              ? `${custoPauta?.cabe ? "mt-3" : "mt-8"} flex items-center gap-4`
              : "sticky bottom-0 z-10 -mx-4 mt-6 flex items-center gap-4 border-t border-tinta/10 bg-papel/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:mt-8 sm:border-0 sm:bg-transparent sm:p-0"
        }
      >
        {etapa < ultima ? (
          <>
            <button
              type="button"
              onClick={avancar}
              className="tocavel h-12 flex-1 rounded-full bg-pauta-escura px-7 text-base font-semibold text-white transition-colors hover:bg-pauta-funda focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta sm:h-14 sm:flex-none sm:text-lg"
            >
              Continuar <span aria-hidden>→</span>
            </button>
            {qual === "Materiais" && !materiais.estado.itens.length && (
              <button
                type="button"
                onClick={() => {
                  concluirEtapa();
                  irEtapa(etapa + 1);
                }}
                className={`inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-tinta-2 ${LINK}`}
              >
                Pular por agora
              </button>
            )}
          </>
        ) : semSaldoPauta ? (
          <AvisoSemCreditos className="flex-1" />
        ) : (
          <button
            type="button"
            onClick={() => gerar()}
            aria-disabled={esperando}
            className={`tocavel h-12 flex-1 rounded-full px-7 text-base font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta sm:h-14 sm:flex-none sm:text-lg ${esperando ? "cursor-progress bg-pauta-escura/70" : "bg-pauta-escura hover:bg-pauta-funda"}`}
          >
            {esperando
              ? falaGuardando
                ? "Terminando de guardar a gravação…"
                : materiais.pendente
                  ? "Terminando de ler os materiais…"
                  : "Terminando o resumo…"
              : "Gerar minha pauta"}
          </button>
        )}
      </div>
      {esperando && (
        <p role="status" className="mt-3 text-sm text-tinta-3">
          A pauta começa sozinha assim que terminar. Não precisa clicar de novo.
        </p>
      )}
      {erroGerar && <p role="alert" className="mt-3 text-sm text-pauta-escura">{erroGerar}</p>}
    </div>
  );
}

const NOMES_REDES = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" } as const;

/** "Instagram e LinkedIn" ou "nenhuma rede ainda", para o resumo da tela de ajustes. */
function resumoRedes(e: Empresa): string {
  const com = (Object.keys(NOMES_REDES) as (keyof typeof NOMES_REDES)[]).filter((r) => !e.semRede[r] && e.redes[r].trim()).map((r) => NOMES_REDES[r]);
  const redes = com.length ? (com.length === 1 ? com[0] : `${com.slice(0, -1).join(", ")} e ${com[com.length - 1]}`) : "nenhuma rede ainda";
  return `${e.nome.trim()}, ${redes}.`;
}

/** Perfil do founder que já veio da tela 1 (@ ou link com a rede). */
function founderDaTela1(valor?: string, rede?: RedeArroba): FounderTela {
  return completarComArroba(FOUNDER_TELA_VAZIO, { valor: valor ?? "", rede: rede ?? "linkedin" });
}

/** Põe o @ ou link do founder no campo da rede certa, se ele ainda estiver vazio. X fica no founder das preferências. */
function completarComArroba(f: FounderTela, a: { valor: string; rede: RedeArroba }): FounderTela {
  const v = a.valor.trim();
  if (!v) return f;
  if (a.rede === "instagram" && !f.instagram.trim()) return { ...f, instagram: v };
  if (a.rede === "linkedin" && !f.linkedin.trim()) return { ...f, linkedin: v };
  return f;
}

/** `founder` das preferências a partir do perfil na tela (com a conta). O X, que não está no perfil, segue do campo antigo. */
function founderDasPreferencias(f: FounderTela, antigo: { valor: string; rede: RedeArroba }): Preferencias["founder"] {
  const nome = f.nome.trim().slice(0, 120);
  const ig = f.instagram.trim().slice(0, 200);
  const li = f.linkedin.trim().slice(0, 200);
  const x = antigo.rede === "x" ? antigo.valor.trim().slice(0, 200) : "";
  return { ...(nome ? { nome } : {}), ...(ig ? { instagram: ig } : {}), ...(li ? { linkedin: li } : {}), ...(x ? { x } : {}) };
}

/** Founder no endereço do app (para "tentar de novo"): o Instagram primeiro, depois o LinkedIn. */
function founderDaUrl(f: FounderTela): { founder?: string; redeFounder?: RedeArroba } {
  if (f.instagram.trim()) return { founder: f.instagram.trim(), redeFounder: "instagram" };
  if (f.linkedin.trim()) return { founder: f.linkedin.trim(), redeFounder: "linkedin" };
  return {};
}
