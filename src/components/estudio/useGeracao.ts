"use client";

import { useRef, useState } from "react";
import { avisarCreditosMudaram, avisarSemCreditos, erroDeCredito } from "@/lib/client/creditos";
import { ehSemSite } from "@/lib/brand/sem-site";
import { lerLinhasJson } from "@/lib/client/ao-vivo";
import { pautaChegando } from "@/lib/client/pauta-na-conta";
import type { EventoAoVivo, Preferencias } from "@/lib/motor/contrato";
import type { Analise, BrandProfile, PostGerado } from "@/lib/types";
import type { Etapa } from "./Carregando";
import type { DadosFormulario } from "./Formulario";

/** O que a tela ao vivo mostra enquanto a análise é escrita. */
export interface EstadoAoVivo {
  resumo: { concorrentes: string[]; em_alta: string[]; virais_ao_vivo: number } | null;
  /** Posts já prontos, por índice. `previa` diz se vieram da escrita ao vivo da IA. */
  posts: Record<number, { post: PostGerado; previa: boolean }>;
  escrevendo: { indice: number; gancho: string | null } | null;
  /**
   * Posts recém-escritos, ainda na checagem (evento "capa"), por índice: só para pintar a capa antes. O texto deles
   * não é o final e nunca aparece na tela.
   */
  capas?: Record<number, PostGerado>;
}

export const AO_VIVO_VAZIO: EstadoAoVivo = { resumo: null, posts: {}, escrevendo: null, capas: {} };

/** Partes da análise que chegam depois dos posts (motor em paralelo). A tela marca "preparando" onde elas aparecem. */
export type Faltando = "calendario" | "roteiros" | "estrategia" | "benchmark";

/**
 * "posts_prontos": os posts já passaram pelas checagens e a análise é usável (mesmo id e mesmos posts da final,
 * com calendário e roteiros provisórios). O "final" chega depois e é fundido. Só no motor em paralelo.
 */
type PostsProntos = { tipo: "posts_prontos"; analise: Analise; faltando?: Faltando[] };
type Evento = EventoAoVivo | PostsProntos;

const AVISO_SEM_FINAL = "Os posts estão prontos, mas o calendário e os roteiros não terminaram desta vez. Gere de novo para completar.";

/** Aplica um evento do stream ao que a tela ao vivo mostra. */
function reduzirAoVivo(s: EstadoAoVivo, e: Evento): EstadoAoVivo {
  if (e.tipo === "inicio") return { ...s, resumo: { concorrentes: e.concorrentes, em_alta: e.em_alta, virais_ao_vivo: e.virais_ao_vivo } };
  if (e.tipo === "escrevendo") return { ...s, escrevendo: { indice: e.indice, gancho: e.gancho } };
  if (e.tipo === "capa") return { ...s, capas: { ...s.capas, [e.indice]: e.post } };
  if (e.tipo === "post") return { ...s, posts: { ...s.posts, [e.indice]: { post: e.post, previa: e.previa } } };
  return s;
}

/**
 * Primeira pauta antecipada: começa nos Exemplos do onboarding, antes do clique, e guarda os eventos sem mostrar.
 * `ligado`: a execução da tela que passou a mostrar este job (o clique com a mesma assinatura).
 */
interface JobAntecipado {
  assinatura: string;
  ctl: AbortController;
  brand: BrandProfile | null;
  aoVivo: EstadoAoVivo;
  parcial: { analise: Analise; faltando: Faltando[] } | null;
  fim: Analise | null;
  erro: string | null;
  ligado: number | null;
  confirmado: boolean;
  /** "Gerar pauta nova" com "Ajustar antes": a confirmação cobra como pauta nova, não como a primeira (Forja). */
  nova: boolean;
  /** Solta as gravações na pauta (personalizações) que esperam a pauta entrar na conta (lib/client/pauta-na-conta). */
  soltarConta: (() => void) | null;
  inicio: number;
  promessa: Promise<void>;
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Nova tentativa da confirmação depois de 404 ou falha de rede. */
const ESPERAS_CONFIRMAR_MS = [1500, 4000];
const agora = () => Date.now();

/** Lê JSON da API; se vier HTML (timeout da plataforma) ou erro, vira uma mensagem legível. */
async function lerResposta(res: Response, mensagemPadrao: string) {
  const txt = await res.text();
  let dados: { erro?: string } | null = null;
  try {
    dados = JSON.parse(txt);
  } catch {
    throw new Error(mensagemPadrao);
  }
  // Créditos do piloto (Rodada 11): sem crédito, a frase com o contato e o aviso da tela.
  const credito = erroDeCredito(res.status, dados);
  if (credito) {
    avisarSemCreditos();
    throw new Error(credito);
  }
  if (!res.ok) throw new Error(dados?.erro ?? mensagemPadrao);
  return dados as never;
}

export const dominioDe = (url: string) => url.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0].toLowerCase();

function etapasIniciais(dominio: string, quantidade: number, totalVirais: number, semSite?: { comPrint: boolean }): Etapa[] {
  const inicio: Etapa[] = semSite
    ? [
        { id: "abrir", texto: "Montando a marca com o que você contou", estado: "andando" },
        {
          id: "paleta",
          texto: semSite.comPrint ? "Usando as cores do print do Instagram nas artes" : "Escolhendo uma paleta neutra para as artes",
          estado: "pendente",
        },
      ]
    : dominio.startsWith("instagram.com/")
      ? [
          { id: "abrir", texto: `Abrindo ${dominio.replace("instagram.com/", "@")} e lendo a bio e os últimos posts`, estado: "andando" },
          { id: "paleta", texto: "Tirando as cores da foto de perfil e do feed", estado: "pendente" },
        ]
      : [
          { id: "abrir", texto: `Abrindo ${dominio} e lendo o que a empresa diz sobre si`, estado: "andando" },
          { id: "paleta", texto: "Tirando paleta, fontes e logo do código do site", estado: "pendente" },
        ];
  return [
    ...inicio,
    { id: "nicho", texto: "Entendendo o seu mercado, o público e o tom de voz", estado: "pendente" },
    { id: "virais", texto: `Comparando com ${totalVirais} posts da base de virais`, estado: "pendente" },
    { id: "escrever", texto: `Escrevendo estratégia e ${quantidade} ideias de post`, estado: "pendente" },
    { id: "artes", texto: "Diagramando as artes na identidade da marca", estado: "pendente" },
  ];
}

export interface OpcoesGeracao {
  /** Escolhas das telas 2 e 3. Sem elas, o motor segue só com a leitura do site, como antes. */
  preferencias?: Preferencias;
  /** Marca já lida na tela 2, para não abrir o site duas vezes. */
  brand?: BrandProfile | null;
  /**
   * Demo de jurado: a análise já vem pronta e nada é pedido ao servidor. As fases correm num ritmo fixo
   * (cerca de 8 s no total), cada uma visível, para a tela de redação ter tempo de ser lida.
   */
  pronta?: Analise;
  /** "Gerar pauta nova": com a conta, o servidor pula o cache e escreve outra pauta em vez de devolver a mesma. */
  nova?: boolean;
  /**
   * Assinatura do pedido (src/lib/client/antecipada.ts). Com uma pauta antecipada em andamento ou pronta, o clique só
   * se liga a ela, sem gerar de novo (mesmo que a assinatura tenha mudado depois de ela começar).
   */
  assinatura?: string;
}

/** Quanto tempo cada fase fica na tela no modo jurado, em ms. Soma cerca de 8 s. */
const RITMO_PRONTA: [string, number][] = [
  ["abrir", 1200],
  ["paleta", 1700],
  ["nicho", 1400],
  ["virais", 1500],
  ["escrever", 1700],
  ["artes", 1300],
];

/** Lê a marca e gera a análise, mostrando as etapas reais enquanto espera. */
export function useGeracao(totalVirais: number) {
  const [fase, setFase] = useState<"parado" | "trabalhando" | "pronto" | "erro">("parado");
  const [etapas, setEtapas] = useState<Etapa[]>([]);
  const [brand, setBrand] = useState<BrandProfile | null>(null);
  const [analise, setAnalise] = useState<Analise | null>(null);
  /** Análise pronta do modo jurado, mostrada nas fases (ganchos e miniaturas) antes do painel. */
  const [previa, setPrevia] = useState<Analise | null>(null);
  const [dominio, setDominio] = useState("");
  const [erro, setErro] = useState("");
  const [aoVivo, setAoVivo] = useState<EstadoAoVivo>(AO_VIVO_VAZIO);
  /**
   * Quantos posts foram pedidos ao motor nesta geração. É a que a tela ao vivo deve mostrar: a da URL
   * (padrão 6) não sabe da escolha feita na tela de ajustes.
   */
  const [quantidade, setQuantidade] = useState(0);
  /** Análise usável que chegou antes do fim ("posts_prontos"), com o que ainda falta. */
  const [parcial, setParcial] = useState<{ analise: Analise; faltando: Faltando[] } | null>(null);
  /** O painel abriu com a análise parcial e o resto ainda está chegando. */
  const [completando, setCompletando] = useState<Faltando[] | null>(null);
  /** O resto não chegou depois de o painel abrir: um aviso no painel em vez da tela de erro. */
  const [avisoFinal, setAvisoFinal] = useState("");
  /** Rodada 20: a pauta (id) que a confirmação não conseguiu pôr na conta; o painel avisa antes de a pessoa editar. */
  const [foraDaConta, setForaDaConta] = useState<string | null>(null);
  const execucao = useRef(0);
  const abertoCedo = useRef(false);
  const job = useRef<JobAntecipado | null>(null);

  const marcar = (id: string, estado: Etapa["estado"]) => setEtapas((es) => es.map((e) => (e.id === id ? { ...e, estado } : e)));

  /** Volta ao estado inicial (quando a pessoa troca de site sem sair da página). */
  function reiniciar() {
    descartarAntecipada();
    execucao.current++;
    setFase("parado");
    setEtapas([]);
    setBrand(null);
    setAnalise(null);
    setPrevia(null);
    setErro("");
    setAoVivo(AO_VIVO_VAZIO);
    setQuantidade(0);
    setParcial(null);
    setCompletando(null);
    setAvisoFinal("");
    abertoCedo.current = false;
  }

  /** Abre uma pauta já pronta (guardada na conta ou no aparelho), sem gerar nada. */
  function abrir(a: Analise) {
    descartarAntecipada();
    execucao.current++;
    abertoCedo.current = false;
    setErro("");
    setParcial(null);
    setCompletando(null);
    setAvisoFinal("");
    setAoVivo(AO_VIVO_VAZIO);
    setPrevia(null);
    setBrand(a.brand);
    setDominio(a.brand.dominio);
    setQuantidade(a.posts.length);
    setEtapas([]);
    setAnalise(a);
    setFase("pronto");
  }

  /**
   * Abre o painel com a análise parcial (a tela ao vivo chama quando os posts e as capas terminaram).
   * O "final" é fundido quando chegar, sem voltar à tela ao vivo.
   */
  function abrirParcial() {
    if (!parcial || abertoCedo.current || fase !== "trabalhando") return;
    abertoCedo.current = true;
    setAnalise(parcial.analise);
    setCompletando(parcial.faltando.length ? parcial.faltando : ["calendario", "roteiros"]);
    setFase("pronto");
  }

  /** Pede a análise ao servidor em stream. `antecipada`: sem registrar a pauta na conta até o clique confirmar. */
  function pedirAnalise(b: BrandProfile, d: DadosFormulario, opcoes: OpcoesGeracao, extra: { antecipada?: boolean; sinal?: AbortSignal } = {}) {
    const handles = { instagram: d.instagram || undefined, linkedin: d.linkedin || undefined, x: d.x || undefined, facebook: d.facebook || undefined };
    return fetch("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: extra.sinal,
      body: JSON.stringify({
        brand: b,
        ...handles,
        quantidade: d.quantidade,
        stream: true,
        ...(opcoes.nova ? { nova: true } : {}),
        ...(opcoes.preferencias ? { preferencias: opcoes.preferencias } : {}),
        ...(extra.antecipada ? { antecipada: true } : {}),
      }),
    });
  }

  /** Espelha na tela o que chegou para o job, se ele é o que a tela mostra agora. */
  function espelhar(j: JobAntecipado, f: () => void) {
    if (j.ligado !== null && j.ligado === execucao.current) f();
  }

  /**
   * Com o job ligado e a pauta final chegada, a pauta entra na conta (uma vez). Auditoria final (B1): o servidor grava a
   * pauta só no fim, então confirmar nos posts prontos dava 404 e a pauta não ia para a conta. Agora confirma no
   * "final" (já gravada); 404 ou falha de rede tenta de novo duas vezes. O resto só fica no log.
   */
  /** O painel pode abrir com os posts prontos antes da confirmação: as gravações na pauta esperam por ela. */
  function marcarChegando(j: JobAntecipado) {
    const id = j.parcial?.analise.id ?? j.fim?.id;
    if (j.ligado === null || j.confirmado || j.soltarConta || !id) return;
    j.soltarConta = pautaChegando(id);
  }

  function confirmar(j: JobAntecipado) {
    const id = j.fim?.id;
    if (j.confirmado || j.ligado === null || !id) return;
    marcarChegando(j);
    j.confirmado = true;
    const soltar = () => {
      j.soltarConta?.();
      j.soltarConta = null;
    };
    void (async () => {
      for (let tentativa = 0; tentativa <= ESPERAS_CONFIRMAR_MS.length; tentativa++) {
        if (tentativa) await espera(ESPERAS_CONFIRMAR_MS[tentativa - 1]);
        try {
          const r = await fetch("/api/analyze/confirmar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ analise_id: id, ...(j.nova ? { nova: true } : {}) }) });
          if (r.status === 402) avisarSemCreditos();
          else avisarCreditosMudaram();
          if (r.ok) return;
          // 404: a pauta ainda não foi gravada; 5xx: o lote não entrou na conta (Rodada 20). Os dois tentam de novo.
          if (r.status !== 404 && r.status < 500) {
            setForaDaConta(id);
            return console.error(`[antecipada] a pauta não foi confirmada (${r.status})`);
          }
        } catch {
          // Sem rede: tenta de novo.
        }
      }
      setForaDaConta(id);
      console.error("[antecipada] a pauta não foi confirmada depois de 3 tentativas");
    })().finally(soltar);
  }

  /** Aborta a pauta antecipada que ninguém está vendo (a pessoa mudou algo, voltou ou saiu). */
  function descartarAntecipada() {
    const j = job.current;
    if (!j || j.ligado !== null) return;
    j.ctl.abort();
    job.current = null;
  }

  /**
   * Começa a primeira pauta antes do clique (Exemplos do onboarding) e guarda os eventos sem mostrar. Mesma assinatura
   * já em andamento: nada a fazer. Outra: descarta a anterior.
   */
  function antecipar(d: DadosFormulario, opcoes: OpcoesGeracao & { assinatura: string }) {
    const atual = job.current;
    if (atual && atual.assinatura === opcoes.assinatura && !atual.erro) return;
    descartarAntecipada();
    const ctl = new AbortController();
    const j: JobAntecipado = {
      assinatura: opcoes.assinatura,
      ctl,
      brand: opcoes.brand ?? null,
      aoVivo: AO_VIVO_VAZIO,
      parcial: null,
      fim: null,
      erro: null,
      ligado: null,
      confirmado: false,
      nova: !!opcoes.nova,
      soltarConta: null,
      inicio: agora(),
      promessa: Promise.resolve(),
    };
    job.current = j;
    j.promessa = (async () => {
      try {
        let b = opcoes.brand ?? null;
        if (!b) {
          const rb = await fetch("/api/brand", {
            method: "POST",
            headers: { "content-type": "application/json" },
            signal: ctl.signal,
            body: JSON.stringify({ url: d.url, instagram: d.instagram || undefined, linkedin: d.linkedin || undefined, x: d.x || undefined, facebook: d.facebook || undefined, paletaInstagram: d.paletaInstagram.length ? d.paletaInstagram : undefined }),
          });
          b = (await lerResposta(rb, "Não consegui ler esse site.")) as BrandProfile;
          j.brand = b;
          espelhar(j, () => setBrand(b));
        }
        const ra = await pedirAnalise(b, d, opcoes, { antecipada: true, sinal: ctl.signal });
        if (!ra.ok || !(ra.headers.get("content-type") ?? "").includes("ndjson")) {
          j.fim = await lerResposta(ra, "O motor demorou demais para responder.");
        } else {
          await lerLinhasJson<Evento>(ra, (e) => {
            if (e.tipo === "erro") throw new Error(e.mensagem);
            if (e.tipo === "posts_prontos") {
              j.parcial = { analise: e.analise, faltando: Array.isArray(e.faltando) ? e.faltando : [] };
              espelhar(j, () => setParcial(j.parcial));
              marcarChegando(j);
            } else if (e.tipo === "final") {
              j.fim = e.analise;
              if (j.ligado !== null) confirmar(j);
            }
            else {
              j.aoVivo = reduzirAoVivo(j.aoVivo, e);
              espelhar(j, () => setAoVivo(j.aoVivo));
            }
          });
        }
        if (!j.fim && !ctl.signal.aborted) throw new Error("A geração parou no meio.");
      } catch (e) {
        if (!ctl.signal.aborted) j.erro = e instanceof Error ? e.message : "erro";
      } finally {
        if (j.ligado !== null) confirmar(j);
        // Sem a pauta final, ela não vai entrar na conta: quem esperava por ela segue agora (e não até o prazo).
        if (!j.fim) {
          j.soltarConta?.();
          j.soltarConta = null;
        }
      }
    })();
  }

  /** O clique reaproveita o job antecipado: a tela ao vivo começa de onde ele está, e o fim segue o de sempre. */
  async function ligar(j: JobAntecipado, d: DadosFormulario, opcoes: OpcoesGeracao): Promise<void> {
    const minha = ++execucao.current;
    j.ligado = minha;
    const semSite = !!opcoes.brand?.sem_site || ehSemSite(d.url) || !!d.semSite;
    const dom = semSite ? (opcoes.brand?.nome ?? "sua empresa") : dominioDe(d.url);
    setDominio(dom);
    setErro("");
    setAnalise(null);
    setPrevia(null);
    setCompletando(null);
    setAvisoFinal("");
    abertoCedo.current = false;
    setQuantidade(d.quantidade);
    setBrand(j.brand);
    setAoVivo(j.aoVivo);
    setParcial(j.parcial);
    // As etapas de leitura já passaram; a escrita está em andamento (ou terminou).
    setEtapas(
      etapasIniciais(dom, d.quantidade, totalVirais, semSite ? { comPrint: d.paletaInstagram.length > 0 } : undefined).map((e) =>
        e.id === "artes" ? e : e.id === "escrever" ? { ...e, estado: j.fim ? "feito" : "andando" } : { ...e, estado: "feito" },
      ),
    );
    setFase("trabalhando");
    marcarChegando(j);
    confirmar(j);
    await j.promessa;
    if (execucao.current !== minha) return;
    job.current = null;
    const a = j.fim;
    if (!a) {
      // A antecipada falhou: se o painel já abriu com os posts, avisa; senão, gera de novo do jeito de sempre.
      if (abertoCedo.current) {
        setCompletando(null);
        setAvisoFinal(AVISO_SEM_FINAL);
        return;
      }
      return gerar(d, { ...opcoes, assinatura: undefined });
    }
    if (abertoCedo.current) {
      setAnalise(a);
      setCompletando(null);
      return;
    }
    // Pronta antes do clique: um respiro curto só para a tela ao vivo aparecer, e o painel abre.
    await espera(Math.max(300, 1200 - (agora() - j.inicio)));
    if (execucao.current !== minha) return;
    setAnalise(a);
    setFase("pronto");
  }

  async function gerar(d: DadosFormulario, opcoes: OpcoesGeracao = {}): Promise<void> {
    const antecipado = job.current;
    // Auditoria final (B1): com uma pauta antecipada em andamento ou pronta, o clique espera por ela e nunca começa outra,
    // mesmo que algo nos Exemplos tenha mudado depois de ela começar (era uma geração inteira a mais).
    if (opcoes.assinatura && antecipado && !antecipado.erro && !antecipado.ctl.signal.aborted) {
      return ligar(antecipado, d, opcoes);
    }
    descartarAntecipada();
    const minha = ++execucao.current;
    const vivo = () => execucao.current === minha;
    // Sem site não há domínio para mostrar: vale o nome que a pessoa deu à empresa.
    const semSite = !!opcoes.brand?.sem_site || ehSemSite(d.url) || !!d.semSite;
    const dom = semSite ? (opcoes.brand?.nome ?? "sua empresa") : dominioDe(d.url);
    setDominio(dom);
    setErro("");
    setBrand(null);
    setAnalise(null);
    setAoVivo(AO_VIVO_VAZIO);
    setParcial(null);
    setCompletando(null);
    setAvisoFinal("");
    abertoCedo.current = false;
    setQuantidade(d.quantidade);
    setEtapas(etapasIniciais(dom, d.quantidade, totalVirais, semSite ? { comPrint: d.paletaInstagram.length > 0 } : undefined));
    setFase("trabalhando");
    const inicio = agora();

    setPrevia(opcoes.pronta ?? null);
    if (opcoes.pronta) {
      const a = opcoes.pronta;
      for (let i = 0; i < RITMO_PRONTA.length; i++) {
        const [id, ms] = RITMO_PRONTA[i];
        await espera(ms);
        if (!vivo()) return;
        marcar(id, "feito");
        // A marca chega quando a paleta começa, para as cores caírem na tela durante a fase.
        if (id === "abrir") setBrand(opcoes.brand ?? a.brand);
        if (RITMO_PRONTA[i + 1]) marcar(RITMO_PRONTA[i + 1][0], "andando");
      }
      // Respiro para a cena das artes terminar antes do painel.
      await espera(1400);
      if (!vivo()) return;
      setAnalise(a);
      setFase("pronto");
      return;
    }

    try {
      const handles = { instagram: d.instagram || undefined, linkedin: d.linkedin || undefined, x: d.x || undefined, facebook: d.facebook || undefined };
      let b: BrandProfile;
      if (opcoes.brand) {
        b = opcoes.brand;
        await espera(350);
      } else if (semSite) {
        // Sem site não há o que abrir; a marca só existe depois da tela da empresa.
        throw new Error("Faltou contar sobre a empresa. Volte e preencha o nome e o que vocês fazem.");
      } else {
        const rb = await fetch("/api/brand", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: d.url, ...handles, paletaInstagram: d.paletaInstagram.length ? d.paletaInstagram : undefined }),
        });
        b = await lerResposta(rb, "Não consegui ler esse site.");
      }
      if (!vivo()) return;
      marcar("abrir", "feito");
      marcar("paleta", "andando");
      await espera(450);
      setBrand(b);
      marcar("paleta", "feito");
      marcar("nicho", "andando");

      // As etapas de escrita avançam enquanto a resposta não chega; a última só fecha com a resposta.
      const avancos = ["nicho", "virais", "escrever"];
      let k = 0;
      const timer = setInterval(() => {
        if (k < avancos.length - 1) {
          marcar(avancos[k], "feito");
          marcar(avancos[k + 1], "andando");
          k++;
        }
      }, 1400);
      let ra: Response;
      try {
        ra = await pedirAnalise(b, d, opcoes);
      } finally {
        clearInterval(timer);
      }
      // Guardado num objeto: atribuição dentro do callback não é vista pelo controle de tipos.
      const fim: { analise: Analise | null } = { analise: null };
      if (!ra.ok || !(ra.headers.get("content-type") ?? "").includes("ndjson")) {
        fim.analise = await lerResposta(ra, "O motor demorou demais para responder. Tente de novo ou use um dos exemplos.");
      } else {
        await lerLinhasJson<Evento>(ra, (e) => {
          if (!vivo()) return;
          if (e.tipo === "inicio" || e.tipo === "escrevendo" || e.tipo === "capa" || e.tipo === "post") setAoVivo((s) => reduzirAoVivo(s, e));
          else if (e.tipo === "posts_prontos") setParcial({ analise: e.analise, faltando: Array.isArray(e.faltando) ? e.faltando : [] });
          else if (e.tipo === "final") fim.analise = e.analise;
          else if (e.tipo === "erro") throw new Error(e.mensagem);
        });
        if (!fim.analise) throw new Error("A geração parou no meio. Tente de novo em instantes.");
      }
      const a = fim.analise;
      avisarCreditosMudaram();
      if (!vivo()) return;
      // O painel já está aberto com a parcial: a final entra no lugar, sem as esperas da tela de etapas.
      if (abertoCedo.current) {
        setAnalise(a);
        setCompletando(null);
        return;
      }
      for (const id of avancos) marcar(id, "feito");
      marcar("artes", "andando");
      // Um respiro mínimo para a pessoa conseguir ler o que aconteceu, mesmo quando vem do cache.
      await espera(Math.max(600, 3600 - (agora() - inicio)));
      marcar("artes", "feito");
      // Respiro para a cena das artes terminar antes do painel.
      await espera(1400);
      if (!vivo()) return;
      setAnalise(a);
      setFase("pronto");
    } catch (e) {
      if (!vivo()) return;
      // Depois de o painel abrir, falha no resto não derruba a tela: os posts ficam e um aviso explica.
      if (abertoCedo.current) {
        setCompletando(null);
        setAvisoFinal(AVISO_SEM_FINAL);
        return;
      }
      setErro(e instanceof TypeError ? "Sem conexão com o servidor. Confira a internet e tente de novo." : (e as Error).message);
      setFase("erro");
    }
  }

  return {
    fase,
    etapas,
    brand,
    analise,
    previa,
    dominio,
    erro,
    aoVivo,
    quantidade,
    /** Chegou o "posts_prontos": dá para abrir o painel antes do fim. */
    postsProntos: !!parcial,
    completando,
    avisoFinal,
    /** Rodada 20: id da pauta que não entrou na conta (a confirmação falhou); null quando nenhuma. */
    foraDaConta,
    abrirParcial,
    abrir,
    gerar,
    reiniciar,
    /** Primeira pauta antecipada (Exemplos do onboarding): começa antes do clique; o clique com a mesma assinatura se liga a ela. */
    antecipar,
    descartarAntecipada,
  };
}
