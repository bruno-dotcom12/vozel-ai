"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EVENTO_FOTOS_LAMINAS, lerChavesLaminas, lerFotosLaminas, type Personalizacao } from "@/lib/client/artes";
import { fotoDaBiblioteca, lerRefeitas, lerSemCapa, pedirCapa, precisaCapa, precisaRefazerInternas, refazerCapa, refazerInternas, type EstadoCapa } from "@/lib/client/capas";
import { gravarFoto } from "@/lib/client/artes";
import type { Analise, PostGerado } from "@/lib/types";

/** Painel: pede a capa de cada post que precisa, uma vez, e guarda a URL na personalização do post. */
export function useCapasAutomaticas(
  analise: Analise,
  pers: Record<string, Personalizacao>,
  mudarPers: (id: string, p: Personalizacao) => void,
  pronto: boolean,
): Record<string, EstadoCapa> {
  const [estados, setEstados] = useState<Record<string, EstadoCapa>>({});
  const iniciados = useRef(new Set<string>());
  const persRef = useRef(pers);
  const mudarRef = useRef(mudarPers);
  useEffect(() => {
    persRef.current = pers;
    mudarRef.current = mudarPers;
  });
  useEffect(() => {
    if (!pronto) return;
    const recusadas = lerSemCapa(analise.id);
    // A checagem do lote trocou a história do post depois da capa pintada ao vivo: outra capa, uma vez. Foto real
    // (da biblioteca ou escolhida pela pessoa) e capa que a pessoa tirou ficam como estão.
    const refeitas = lerRefeitas(analise.id);
    for (const post of analise.posts) {
      const foto = persRef.current[post.id]?.foto;
      if (!post.refazer_capa || iniciados.current.has(post.id) || refeitas.has(post.id) || recusadas.has(post.id) || fotoDaBiblioteca(post) || foto?.startsWith("midia:") || !precisaCapa(analise, post)) continue;
      iniciados.current.add(post.id);
      setEstados((e) => ({ ...e, [post.id]: "pintando" }));
      refazerCapa(analise, post)
        .then((url) => {
          mudarRef.current(post.id, { ...persRef.current[post.id], foto: url });
          setEstados((e) => ({ ...e, [post.id]: "pronta" }));
        })
        // Falhou: fica a capa de antes (se houver), que ainda é uma capa boa.
        .catch(() => setEstados((e) => ({ ...e, [post.id]: persRef.current[post.id]?.foto ? "pronta" : "erro" })));
    }
    // Foto real da biblioteca escolhida pelo motor (também no bastidor, que não ganha capa por IA): entra direto.
    for (const post of analise.posts) {
      const real = fotoDaBiblioteca(post);
      if (!real || analise.origem === "demo" || iniciados.current.has(post.id) || recusadas.has(post.id) || persRef.current[post.id]?.foto) continue;
      iniciados.current.add(post.id);
      gravarFoto(analise.id, post.id, real);
      mudarRef.current(post.id, { ...persRef.current[post.id], foto: real });
    }
    // R15C: imagem de lâmina que nasceu da prévia e perdeu a lâmina dela (o texto final mudou ou o divisor mudou as
    // posições): pede de novo, do texto final. A arte já não mostra a imagem velha (fotosDasLaminasAtuais).
    for (const post of analise.posts) {
      if (analise.origem === "demo" || iniciados.current.has(post.id) || recusadas.has(post.id) || !precisaRefazerInternas(analise.id, post)) continue;
      iniciados.current.add(post.id);
      void refazerInternas(analise, post).catch(() => undefined);
    }
    for (const post of analise.posts) {
      if (iniciados.current.has(post.id) || recusadas.has(post.id) || !precisaCapa(analise, post, persRef.current[post.id]?.foto)) continue;
      iniciados.current.add(post.id);
      setEstados((e) => ({ ...e, [post.id]: "pintando" }));
      pedirCapa(analise, post)
        .then((url) => {
          mudarRef.current(post.id, { ...persRef.current[post.id], foto: url });
          setEstados((e) => ({ ...e, [post.id]: "pronta" }));
        })
        .catch(() => setEstados((e) => ({ ...e, [post.id]: "erro" })));
    }
  }, [analise, pronto]);
  return estados;
}

/**
 * R18: as imagens das lâminas que a frente de imagem devolve ficam no navegador (client/artes.ts) e agora também vão para a
 * personalização do post, que o Painel guarda na conta junto com o post: o editor e a publicação leem de lá (antes só a foto
 * da capa chegava). Ao abrir, o que já estava só no navegador sobe, mas só onde a personalização ainda não tem foto (a da
 * conta vale); depois, cada imagem nova (o evento de gravarFotosLaminas) atualiza a do post.
 */
export function useFotosDasLaminas(
  analise: Analise,
  pers: Record<string, Personalizacao>,
  mudarPers: (id: string, p: Personalizacao) => void,
  pronto: boolean,
): void {
  const persRef = useRef(pers);
  const mudarRef = useRef(mudarPers);
  useEffect(() => {
    persRef.current = pers;
    mudarRef.current = mudarPers;
  });
  const subir = useCallback(
    (postId: string, soSeFaltar: boolean) => {
      const fotos = lerFotosLaminas(analise.id)[postId];
      if (!fotos || !Object.keys(fotos).length) return;
      const atual = persRef.current[postId];
      if (soSeFaltar && atual?.fotos_laminas && Object.keys(atual.fotos_laminas).length) return;
      const chaves = lerChavesLaminas(analise.id)[postId];
      // Nada a mudar: não manda para a conta de novo.
      if (JSON.stringify(atual?.fotos_laminas ?? null) === JSON.stringify(fotos) && JSON.stringify(atual?.chaves_laminas ?? null) === JSON.stringify(chaves ?? null)) return;
      mudarRef.current(postId, { ...atual, fotos_laminas: fotos, ...(chaves ? { chaves_laminas: chaves } : {}) });
    },
    [analise.id],
  );
  useEffect(() => {
    if (!pronto) return;
    for (const post of analise.posts) subir(post.id, true);
  }, [analise, pronto, subir]);
  useEffect(() => {
    const ouvir = (e: Event) => {
      const { analiseId, postId } = ((e as CustomEvent).detail ?? {}) as { analiseId?: string; postId?: string };
      if (analiseId === analise.id && postId && analise.posts.some((p) => p.id === postId)) subir(postId, false);
    };
    window.addEventListener(EVENTO_FOTOS_LAMINAS, ouvir);
    return () => window.removeEventListener(EVENTO_FOTOS_LAMINAS, ouvir);
  }, [analise, subir]);
}

/** Tela ao vivo: pede a capa de cada prévia assim que ela chega, com a prévia borrada quando o servidor manda. */
export function useCapasAoVivo(analise: Analise, previas: PostGerado[]): Record<string, { estado: EstadoCapa; url?: string; parcial?: string }> {
  const [capas, setCapas] = useState<Record<string, { estado: EstadoCapa; url?: string; parcial?: string }>>({});
  const iniciados = useRef(new Set<string>());
  useEffect(() => {
    for (const post of previas) {
      // Foto real da biblioteca: não pede nada, entra pronta no retorno (mesmo no bastidor).
      if (iniciados.current.has(post.id) || fotoDaBiblioteca(post) || !precisaCapa(analise, post)) continue;
      iniciados.current.add(post.id);
      setCapas((c) => ({ ...c, [post.id]: { estado: "pintando" } }));
      pedirCapa(analise, post, (parcial) => setCapas((c) => ({ ...c, [post.id]: { ...c[post.id], estado: "pintando", parcial } })))
        .then((url) => setCapas((c) => ({ ...c, [post.id]: { estado: "pronta", url } })))
        .catch(() => setCapas((c) => ({ ...c, [post.id]: { estado: "erro" } })));
    }
  }, [analise, previas]);
  return useMemo(() => {
    const reais = previas.flatMap((p) => {
      const url = fotoDaBiblioteca(p);
      return url ? [[p.id, { estado: "pronta" as const, url }] as const] : [];
    });
    return reais.length ? { ...capas, ...Object.fromEntries(reais) } : capas;
  }, [capas, previas]);
}
