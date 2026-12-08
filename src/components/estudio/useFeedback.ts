"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { EdicaoRoteiro } from "@/lib/client/ajuste";
import { antesEDepois, apagarDecisaoEmFila, corpoDecisao, corpoDecisaoRoteiro, enviarDecisaoEmFila, type EscolhaRecusa } from "@/lib/client/aprendizado";
import type { EdicaoPost } from "@/lib/client/artes";
import { resumirPreferencias, type Decisao, type ResultadoPost } from "@/lib/feedback";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { Analise, PostGerado } from "@/lib/types";

/** "Recusar" vira "pulado" no registro, como no baralho antigo. */
export type Escolha = Decisao["decisao"];

/** Números que o founder informa depois de postar. Campo sem dado fica null. */
export type Numeros = Pick<ResultadoPost, "alcance" | "curtidas" | "comentarios" | "salvamentos" | "compartilhamentos">;
export interface Postado extends Numeros {
  link?: string;
}

/**
 * Resultado de post guardado no navegador: o registro da API mais o link, que só fica aqui. `pelo_app`: publicado
 * pelo app (a Forja registra como postado); vale como postado mesmo sem os números.
 */
export type ResultadoLocal = ResultadoPost & { link?: string; pelo_app?: { em: string | null; rede: string } };

/**
 * Vídeo não tem formato no registro da API (/api/feedback só aceita formatos de post estático),
 * então decisão e números dos roteiros ficam só no navegador.
 */
export interface VideoLocal {
  analise_id: string;
  roteiro_id: string;
  titulo: string;
  rede: RoteiroVideo["rede"];
  decisao?: Escolha;
  resultado?: Postado;
}

interface Historico {
  decisoes: Decisao[];
  resultados: ResultadoLocal[];
  videos: VideoLocal[];
}

// Mesma chave que o baralho usava: o histórico sobrevive a uma nova análise do mesmo site.
function chave(dominio: string) {
  return `socialai:historico:${dominio}`;
}
const SEM_PUBLICADOS: { post_id: string; rede: string; link: string | null; publicado_em: string | null }[] = [];
const VAZIO: Historico = { decisoes: [], resultados: [], videos: [] };

function lerHistorico(dominio: string): Historico {
  try {
    const h = JSON.parse(localStorage.getItem(chave(dominio)) ?? "null") as Partial<Historico> | null;
    return {
      decisoes: Array.isArray(h?.decisoes) ? h.decisoes : [],
      resultados: Array.isArray(h?.resultados) ? h.resultados : [],
      videos: Array.isArray(h?.videos) ? h.videos : [],
    };
  } catch {
    return VAZIO;
  }
}
/** Apaga decisões e números guardados neste navegador para o domínio (a demo dos jurados começa do zero). */
export function limparHistorico(dominio: string) {
  try {
    localStorage.removeItem(chave(dominio));
  } catch {
    /* navegador sem armazenamento: não há o que apagar */
  }
}
function gravarHistorico(dominio: string, h: Historico) {
  try {
    localStorage.setItem(
      chave(dominio),
      JSON.stringify({ decisoes: h.decisoes.slice(-500), resultados: h.resultados.slice(-500), videos: h.videos.slice(-200) }),
    );
  } catch {
    /* navegador sem armazenamento: segue só em memória */
  }
}
function enviar(corpo: object) {
  return fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) }).catch(() => undefined);
}

// Fila única de envios: aprovar vários de uma vez manda um registro por vez, sem travar a tela nem disparar dezenas de pedidos juntos.
let fila: Promise<unknown> = Promise.resolve();
function enviarEmFila(corpos: object[]) {
  for (const c of corpos) fila = fila.then(() => enviar(c));
}

/** (curtidas + comentários + salvos + compartilhamentos) / alcance, a mesma conta de resumirPreferencias. Sem alcance, null. */
export function engajamento(n: Partial<Numeros> | undefined): number | null {
  if (!n?.alcance || n.alcance <= 0) return null;
  return ((n.curtidas ?? 0) + (n.comentarios ?? 0) + (n.salvamentos ?? 0) + (n.compartilhamentos ?? 0)) / n.alcance;
}

/**
 * Aprovar, recusar e "já postei" de cada post e roteiro. Grava no histórico local da marca e,
 * para posts, manda para POST /api/feedback, que é o que ensina o motor.
 * Com `aprender` (conta ligada e a pessoa dentro), cada decisão de post também vai para /api/conta/decisoes,
 * com os motivos da recusa e o antes e depois das edições: é daí que saem as regras aprendidas.
 * Desfazer apaga o registro local e, com a conta, a decisão guardada (na mesma fila do envio, então aprovar e desfazer
 * logo em seguida chegam na ordem). Sem isso, a pauta reaberta traria de volta a decisão desfeita.
 */
export function useFeedback(
  analise: Analise,
  {
    aprender = false,
    decisoesDaConta = [],
    publicados = SEM_PUBLICADOS,
  }: {
    aprender?: boolean;
    /** Decisões guardadas na conta (pauta reaberta em outro dia ou aparelho): entram onde este navegador não tem. */
    decisoesDaConta?: { tipo: "post" | "roteiro"; post_id: string; decisao: "aprovado" | "recusado" | "editado" }[];
    /** Posts publicados pelo app: contam como postados (saem do "a postar" e entram em Postados). */
    publicados?: { post_id: string; rede: string; link: string | null; publicado_em: string | null }[];
  } = {},
) {
  const dominio = analise.brand.dominio;
  const [hist, setHist] = useState<Historico>(VAZIO);
  // Domínio cujo histórico já foi lido: até lá, a aba "Hoje" não sabe qual post ainda está pendente.
  const [lido, setLido] = useState("");

  // Lê depois de montar, para o HTML do servidor e o do navegador baterem.
  useEffect(() => {
    const local = lerHistorico(dominio);
    // A conta sabe o que foi aprovado e recusado nesta pauta; o navegador pode não saber (outro aparelho, cache limpo).
    const daConta: Decisao[] = [];
    for (const d of decisoesDaConta) {
      if (d.tipo !== "post" || d.decisao === "editado") continue;
      if (local.decisoes.some((x) => x.analise_id === analise.id && x.post_id === d.post_id)) continue;
      const post = analise.posts.find((p) => p.id === d.post_id);
      if (!post) continue;
      daConta.push({
        analise_id: analise.id,
        post_id: post.id,
        dominio,
        nicho: analise.nicho,
        formato: post.formato,
        template: post.template,
        padrao: (post.padrao_inspirador ?? "").slice(0, 80),
        rede: post.rede_principal,
        decisao: d.decisao === "aprovado" ? "aprovado" : "pulado",
      });
    }
    const juntas = daConta.length ? { ...local, decisoes: [...local.decisoes, ...daConta] } : local;
    if (daConta.length) gravarHistorico(dominio, juntas);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHist(juntas);
    setLido(dominio);
    // As decisões da conta chegam junto com a pauta: basta ler quando a marca ou a pauta mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dominio, analise.id]);

  const mudar = useCallback(
    (f: (h: Historico) => Historico) => {
      setHist((h) => {
        const novo = f(h);
        gravarHistorico(dominio, novo);
        return novo;
      });
    },
    [dominio],
  );

  const decidir = useCallback(
    (post: PostGerado, escolha: Escolha | null, recusa?: EscolhaRecusa) => {
      const mesmo = (x: { post_id: string; analise_id: string }) => x.post_id === post.id && x.analise_id === analise.id;
      if (!escolha) {
        mudar((h) => ({ ...h, decisoes: h.decisoes.filter((x) => !mesmo(x)) }));
        if (aprender) apagarDecisaoEmFila(analise.id, post.id);
        return;
      }
      const d: Decisao = {
        analise_id: analise.id,
        post_id: post.id,
        dominio,
        nicho: analise.nicho,
        formato: post.formato,
        template: post.template,
        padrao: (post.padrao_inspirador ?? "").slice(0, 80),
        rede: post.rede_principal,
        decisao: escolha,
      };
      mudar((h) => ({ ...h, decisoes: [...h.decisoes.filter((x) => !mesmo(x)), d] }));
      enviar({ tipo: "decisao", ...d });
      if (aprender) enviarDecisaoEmFila(corpoDecisao(analise.id, post, escolha === "aprovado" ? "aprovado" : "recusado", { recusa }));
    },
    [analise.id, analise.nicho, dominio, mudar, aprender],
  );

  /** Edição salva no cartão: com a conta, manda o antes e o depois. Sem mudança de texto, não manda nada. */
  const editar = useCallback(
    (post: PostGerado, edicao: EdicaoPost | null) => {
      if (!aprender) return;
      const ad = antesEDepois(post, edicao);
      if (ad) enviarDecisaoEmFila(corpoDecisao(analise.id, post, "editado", { edicao: ad }));
    },
    [analise.id, aprender],
  );

  /** Edição do roteiro de vídeo (à mão ou pedida ao motor): com a conta, vai como "editado" com antes e depois. */
  const editarRoteiro = useCallback(
    (roteiro: RoteiroVideo, edicao: EdicaoRoteiro | null) => {
      if (!aprender) return;
      const corpo = corpoDecisaoRoteiro(analise.id, roteiro, edicao);
      if (corpo) enviarDecisaoEmFila(corpo);
    },
    [analise.id, aprender],
  );

  /**
   * Mesma decisão para vários posts e roteiros de uma vez (aprovar todos, aprovar selecionados).
   * Grava tudo no histórico numa só atualização e manda os posts para a API em fila, um de cada vez.
   */
  const decidirVarios = useCallback(
    (posts: PostGerado[], roteiros: RoteiroVideo[], escolha: Escolha) => {
      if (!posts.length && !roteiros.length) return;
      const novas: Decisao[] = posts.map((post) => ({
        analise_id: analise.id,
        post_id: post.id,
        dominio,
        nicho: analise.nicho,
        formato: post.formato,
        template: post.template,
        padrao: (post.padrao_inspirador ?? "").slice(0, 80),
        rede: post.rede_principal,
        decisao: escolha,
      }));
      const ids = new Set(posts.map((p) => p.id));
      const rids = new Set(roteiros.map((r) => r.id));
      mudar((h) => {
        const videos = [...h.videos];
        for (const rot of roteiros) {
          const k = videos.findIndex((x) => x.roteiro_id === rot.id && x.analise_id === analise.id);
          const atual = k >= 0 ? videos[k] : { analise_id: analise.id, roteiro_id: rot.id, titulo: rot.titulo, rede: rot.rede };
          if (k >= 0) videos.splice(k, 1);
          videos.push({ ...atual, decisao: escolha });
        }
        return {
          ...h,
          decisoes: [...h.decisoes.filter((x) => !(x.analise_id === analise.id && ids.has(x.post_id))), ...novas],
          videos: rids.size ? videos : h.videos,
        };
      });
      enviarEmFila(novas.map((d) => ({ tipo: "decisao", ...d })));
      if (aprender) for (const post of posts) enviarDecisaoEmFila(corpoDecisao(analise.id, post, escolha === "aprovado" ? "aprovado" : "recusado"));
    },
    [analise.id, analise.nicho, dominio, mudar, aprender],
  );

  /** Desfaz decisões (o "desfazer" depois de aprovar vários): no histórico local e, com a conta, as dos posts guardadas nela. */
  const desfazerVarios = useCallback(
    (postIds: string[], roteiroIds: string[]) => {
      const ids = new Set(postIds);
      const rids = new Set(roteiroIds);
      mudar((h) => ({
        ...h,
        decisoes: h.decisoes.filter((x) => !(x.analise_id === analise.id && ids.has(x.post_id))),
        videos: h.videos.map((v) => (v.analise_id === analise.id && rids.has(v.roteiro_id) ? { ...v, decisao: undefined } : v)),
      }));
      if (aprender) for (const id of postIds) apagarDecisaoEmFila(analise.id, id);
    },
    [analise.id, mudar, aprender],
  );

  const salvarResultado = useCallback(
    (post: PostGerado, v: Postado) => {
      const { link, ...numeros } = v;
      const r: ResultadoPost = { analise_id: analise.id, post_id: post.id, dominio, formato: post.formato, ...numeros };
      mudar((h) => ({
        ...h,
        resultados: [...h.resultados.filter((x) => !(x.post_id === r.post_id && x.analise_id === r.analise_id)), { ...r, ...(link ? { link } : {}) }],
      }));
      enviar({ tipo: "resultado", ...r });
    },
    [analise.id, dominio, mudar],
  );

  const mudarVideo = useCallback(
    (rot: RoteiroVideo, f: (v: VideoLocal) => VideoLocal) => {
      mudar((h) => {
        const atual = h.videos.find((x) => x.roteiro_id === rot.id && x.analise_id === analise.id) ?? {
          analise_id: analise.id,
          roteiro_id: rot.id,
          titulo: rot.titulo,
          rede: rot.rede,
        };
        const outros = h.videos.filter((x) => x !== atual);
        return { ...h, videos: [...outros, f(atual)] };
      });
    },
    [analise.id, mudar],
  );
  const decidirVideo = useCallback((rot: RoteiroVideo, escolha: Escolha | null) => mudarVideo(rot, (v) => ({ ...v, decisao: escolha ?? undefined })), [mudarVideo]);
  const salvarVideo = useCallback((rot: RoteiroVideo, resultado: Postado) => mudarVideo(rot, (v) => ({ ...v, resultado })), [mudarVideo]);

  const daAnalise = useMemo(() => {
    const decisoes: Record<string, Escolha> = {};
    const resultados: Record<string, ResultadoLocal> = {};
    const videos: Record<string, VideoLocal> = {};
    for (const d of hist.decisoes) if (d.analise_id === analise.id) decisoes[d.post_id] = d.decisao;
    for (const r of hist.resultados) if (r.analise_id === analise.id) resultados[r.post_id] = r;
    for (const p of publicados) {
      const post = analise.posts.find((x) => x.id === p.post_id);
      if (!post) continue;
      const antes = resultados[p.post_id];
      const pelo_app = { em: p.publicado_em, rede: p.rede };
      resultados[p.post_id] = antes
        ? { ...antes, pelo_app, ...(antes.link || !p.link ? {} : { link: p.link }) }
        : { analise_id: analise.id, post_id: post.id, dominio, formato: post.formato, alcance: null, curtidas: null, comentarios: null, salvamentos: null, compartilhamentos: null, pelo_app, ...(p.link ? { link: p.link } : {}) };
    }
    for (const v of hist.videos) if (v.analise_id === analise.id) videos[v.roteiro_id] = v;
    return { decisoes, resultados, videos };
  }, [hist, analise.id, analise.posts, dominio, publicados]);

  // Publicado pelo app conta em Postados, mesmo sem "Já postei" neste navegador.
  const resumo = useMemo(() => {
    const doApp = Object.values(daAnalise.resultados).filter((r) => r.pelo_app && !hist.resultados.some((x) => x.analise_id === r.analise_id && x.post_id === r.post_id));
    return resumirPreferencias(hist.decisoes, doApp.length ? [...hist.resultados, ...doApp] : hist.resultados);
  }, [hist, daAnalise.resultados]);
  const aprovados =
    Object.values(daAnalise.decisoes).filter((d) => d === "aprovado").length + Object.values(daAnalise.videos).filter((v) => v.decisao === "aprovado").length;

  return { ...daAnalise, carregado: lido === dominio, resumo, aprovados, aprender, decidir, editar, editarRoteiro, decidirVarios, desfazerVarios, salvarResultado, decidirVideo, salvarVideo };
}

export type Feedback = ReturnType<typeof useFeedback>;
