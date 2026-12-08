"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { postEditado, type EdicaoPost, type Personalizacao } from "@/lib/client/artes";
import { corpoDecisao, enviarDecisaoEmFila } from "@/lib/client/aprendizado";
import { gravarCenaNaConta, infoDaFoto, lerCenaDaConta, pngDaCenaLocal, urlPngDaCena } from "@/lib/client/cenas";
import { ErroConta } from "@/lib/client/conta";
import type { Cena } from "@/lib/editor/cena";
import { cenaDoModelo, type FotoInfo } from "@/lib/editor/do-modelo";
import { edicaoDosVinculos, postDaCena } from "@/lib/editor/vinculos";
import { comFotosDasLaminas } from "@/lib/imagem/chave-lamina";
import type { Analise, PostGerado } from "@/lib/types";
import { CenasContexto } from "./cenas-contexto";
import { EditorArte, type EstadoSalvar } from "./EditorArte";
import { AjusteNoEditor, BaixarNoEditor, PainelEnviar, PainelFotos, PainelModelos } from "./PaineisPost";
import { edicaoDaCena, gravarCenaLocal, hashCena, juntarEdicao, lerCenaLocal } from "./salvar";

/** Espera entre a última mudança e o salvamento. */
const ESPERA_SALVAR_MS = 1000;
/** Depois de uma falha, tenta de novo em. */
const ESPERA_NOVA_TENTATIVA_MS = 5000;

/** `midia:<id>` vira a rota que redireciona para a URL assinada; o resto vai como veio. */
export function resolverMidia(src: string): string | null {
  return src.startsWith("midia:") ? `/api/conta/midias/${encodeURIComponent(src.slice(6))}/arquivo` : src;
}

/** A foto da capa: a do cartão ou, sem ela, a mídia que o motor escolheu para o post. */
export function fotoDoPost(post: PostGerado, pers: Personalizacao = {}): string | null {
  return pers.foto ?? (post.midia_id ? `midia:${post.midia_id}` : null);
}

/**
 * A cena do post a partir do modelo, com o que o founder já mudou no cartão (texto, modelo, cor, foto e as fotos das lâminas). `fotoInfo`
 * (tamanho, rosto e foco da mídia) faz o recorte da foto sair igual ao do cartão, sem cortar o rosto. Sai no
 * tamanho do cartão (feed, 4:5) em qualquer rede: abrir o editor mostra a mesma arte que o cartão mostrava.
 */
export function cenaDoPost(analise: Analise, post: PostGerado, pers: Personalizacao = {}, fotoInfo: FotoInfo | null = null): Cena {
  // R18: as fotos de todas as lâminas (não só a da capa) vêm da personalização, cada uma na lâmina do seu texto.
  return cenaDoModelo(comFotosDasLaminas(postEditado(post, pers), pers), analise.brand, pers.template ?? post.template, "feed", fotoDoPost(post, pers), {
    tom: analise.tom_de_voz,
    cor: pers.cor ?? null,
    fotoInfo,
  });
}

/** Nome, @ e logo da marca, que os blocos dos modelos desenham (não moram na cena). */
export function marcaDaAnalise(analise: Analise) {
  const b = analise.brand;
  const handle = (b.handles?.instagram ?? b.handles?.linkedin ?? b.dominio ?? "").replace(/^@/, "");
  return { nome: b.nome, handle, logo: b.logo ?? null, dominio: b.dominio };
}

export function paletaDaAnalise(analise: Analise): string[] {
  const p = analise.brand.paleta;
  return [...new Set([p.primaria, p.texto, p.destaque, p.secundaria, p.fundo].filter(Boolean).map((c) => c.toLowerCase()))];
}

const nomeArquivo = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "arte";

/**
 * O editor aberto a partir do cartão do post, por cima de tudo (portal no body: as abas animadas do painel
 * prenderiam um elemento fixo). Abre a cena salva (conta ou este navegador) ou monta pelo modelo; salva sozinho
 * 1 s depois da última mudança; ao fechar, o texto das caixas ligadas volta para o post (`onFechar` recebe a edição).
 */
export function EditorDoPost({
  analise,
  post,
  pers,
  onFechar,
}: {
  analise: Analise;
  post: PostGerado;
  pers: Personalizacao;
  /** `edicao`: a edição do post com o texto que mudou na arte (null se nada mudou em relação ao gerado). */
  onFechar: (r: { edicao: EdicaoPost | null }) => void;
}) {
  const { conta, guardar } = useContext(CenasContexto);
  const [inicio, setInicio] = useState<Cena | null>(null);
  // Tamanho, rosto e foco da foto da capa (mídia da conta), para o modelo recortar igual ao cartão.
  const [fotoInfo, setFotoInfo] = useState<FotoInfo | null>(null);
  // A cena da conta não veio: não abre editável (gravar por cima apagaria a salva).
  const [falhaAbrir, setFalhaAbrir] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  // Muda quando a pessoa escolhe a cena da outra aba: o editor reabre com ela.
  const [chaveEditor, setChaveEditor] = useState(0);
  const [resolvendo, setResolvendo] = useState(false);
  const [erroConflito, setErroConflito] = useState("");
  const [estado, setEstado] = useState<EstadoSalvar | undefined>(undefined);
  const versao = useRef<number | undefined>(undefined);
  const pendente = useRef<Cena | null>(null);
  const ultima = useRef<Cena | null>(null);
  const salvando = useRef<Promise<void> | null>(null);
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A nova tentativa depois de uma falha chama o gravar mais recente.
  const gravarDeNovo = useRef<() => void>(() => {});
  const marca = marcaDaAnalise(analise);
  // Cena de referência do aprendizado: o que o founder muda à mão a partir dela vira "editado". O ajuste por IA
  // manda o dele pelo servidor, então depois de um ajuste a referência passa a ser a cena ajustada.
  const referencia = useRef<Cena | null>(null);
  const editado = postEditado(post, pers);

  /** Manda para o aprendizado o texto ligado que mudou à mão desde a referência (só com a conta). */
  function aprenderAte(cena: Cena) {
    const base = referencia.current;
    referencia.current = cena;
    if (!conta || !base) return;
    const ed = edicaoDosVinculos(cena, postDaCena(base, editado));
    if (ed) enviarDecisaoEmFila(corpoDecisao(analise.id, post, "editado", { edicao: ed }));
  }

  // Abre a cena salva; sem ela, monta pelo modelo com o que o cartão já tem. Com conta e sem conseguir ler, mostra o erro.
  useEffect(() => {
    let vivo = true;
    if (tentativa) queueMicrotask(() => vivo && setFalhaAbrir(false));
    const doModelo = async () => {
      const info = conta ? await infoDaFoto(fotoDoPost(post, pers)) : null;
      if (vivo) setFotoInfo(info);
      return cenaDoPost(analise, post, pers, info);
    };
    const abrir = (c: Cena) => {
      if (!vivo) return;
      referencia.current = c;
      setInicio(c);
    };
    if (!conta) {
      const local = lerCenaLocal(analise.id, post.id);
      void (local ? Promise.resolve(local) : doModelo()).then(abrir);
    } else
      lerCenaDaConta(analise.id, post.id).then(
        async (r) => {
          if (!vivo) return;
          versao.current = r.versao;
          abrir(r.cena ?? (await doModelo()));
        },
        () => vivo && setFalhaAbrir(true),
      );
    return () => {
      vivo = false;
    };
    // Abre uma vez por post: o que o founder muda depois fica na cena.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conta, analise.id, post.id, tentativa]);

  /** Grava o que está pendente, um pedido por vez. */
  const gravar = useCallback(async (): Promise<void> => {
    if (salvando.current) await salvando.current;
    const cena = pendente.current;
    if (!cena) return;
    pendente.current = null;
    if (!conta) {
      setEstado(gravarCenaLocal(analise.id, post.id, cena) ? "local" : "erro");
      guardar(post.id, { cena });
      return;
    }
    setEstado("salvando");
    const tarefa = gravarCenaNaConta(analise.id, post.id, cena, versao.current).then(
      (r) => {
        versao.current = r.versao;
        guardar(post.id, { versao: r.versao, laminas: cena.laminas.length });
        setEstado(pendente.current ? "pendente" : "salvo");
      },
      (e: unknown) => {
        if (e instanceof ErroConta && e.status === 409) {
          // Outra aba gravou antes: a cena daqui fica guardada até a pessoa escolher qual vale.
          pendente.current ??= cena;
          setEstado("conflito");
          return;
        }
        pendente.current ??= cena;
        setEstado("erro");
        if (relogio.current) clearTimeout(relogio.current);
        relogio.current = setTimeout(() => gravarDeNovo.current(), ESPERA_NOVA_TENTATIVA_MS);
      },
    );
    salvando.current = tarefa.finally(() => {
      salvando.current = null;
    });
    await salvando.current;
  }, [conta, analise.id, post.id, guardar]);
  useEffect(() => {
    gravarDeNovo.current = () => void gravar();
  }, [gravar]);

  const aoMudar = useCallback(
    (cena: Cena) => {
      ultima.current = cena;
      pendente.current = cena;
      setEstado("pendente");
      if (relogio.current) clearTimeout(relogio.current);
      relogio.current = setTimeout(() => void gravar(), ESPERA_SALVAR_MS);
    },
    [gravar],
  );

  // Saiu da página com mudança pendente: tenta gravar (sem conta, grava na hora). Só na saída de verdade: rodar a
  // cada troca do `gravar` gravava durante a edição e, com o painel recriando funções, virava um laço.
  useEffect(
    () => () => {
      if (relogio.current) clearTimeout(relogio.current);
      if (pendente.current) gravarDeNovo.current();
    },
    [],
  );

  /** Conflito: grava a cena daqui por cima da da outra aba (lendo a versão atual antes). */
  async function manterMinha() {
    setResolvendo(true);
    setErroConflito("");
    try {
      const r = await lerCenaDaConta(analise.id, post.id);
      versao.current = r.versao;
      pendente.current ??= ultima.current;
      setEstado("pendente");
      await gravar();
    } catch {
      setErroConflito("Não deu para falar com o servidor. Tente de novo.");
    } finally {
      setResolvendo(false);
    }
  }

  /** Conflito: descarta a cena daqui e reabre o editor com a da outra aba. */
  async function usarDaOutraAba() {
    setResolvendo(true);
    setErroConflito("");
    try {
      const r = await lerCenaDaConta(analise.id, post.id);
      versao.current = r.versao;
      pendente.current = null;
      ultima.current = null;
      const c = r.cena ?? cenaDoPost(analise, post, pers, fotoInfo);
      referencia.current = c;
      setInicio(c);
      setChaveEditor((k) => k + 1);
      setEstado("salvo");
    } catch {
      setErroConflito("Não deu para falar com o servidor. Tente de novo.");
    } finally {
      setResolvendo(false);
    }
  }

  async function fechar(cena: Cena) {
    // Com conflito aberto, nada fecha antes da escolha (senão a edição daqui se perderia).
    if (estado === "conflito") return;
    if (relogio.current) clearTimeout(relogio.current);
    if (pendente.current) await gravar();
    aprenderAte(cena);
    // Mudou se o editor já avisou alguma mudança ou se a cena que volta é outra que a do começo (o aviso da última
    // mudança pode ainda não ter chegado quando a pessoa fecha logo depois de um ajuste).
    const mudou = ultima.current ?? (inicio && hashCena(cena) !== hashCena(inicio) ? cena : null);
    onFechar({ edicao: mudou ? juntarEdicao(pers.edicao, edicaoDaCena(cena, post, postEditado(post, pers))) : (pers.edicao ?? null) });
  }

  /**
   * PNG de uma lâmina: com a cena gravada na conta, grava o que falta e usa a rota da conta (a mesma arte do
   * servidor); sem conta ou sem nada gravado, desenha a cena aqui. Baixar sem mexer não grava nada.
   */
  async function png(cena: Cena, lamina: number): Promise<Blob> {
    if (!conta || (!versao.current && !pendente.current)) return pngDaCenaLocal(cena, lamina, marca);
    if (pendente.current) {
      if (relogio.current) clearTimeout(relogio.current);
      await gravar();
    }
    if (!versao.current) return pngDaCenaLocal(cena, lamina, marca);
    const res = await fetch(urlPngDaCena(analise.id, post.id, versao.current ?? 0, lamina));
    if (!res.ok) throw new Error(`arte ${res.status}`);
    return res.blob();
  }

  if (typeof document === "undefined") return null;
  if (falhaAbrir)
    return createPortal(
      <div
        role="alertdialog"
        aria-labelledby="erro-abrir-arte"
        className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-papel px-6 text-center"
      >
        <h2 id="erro-abrir-arte" className="font-display text-2xl font-semibold tracking-[-0.02em]">
          Não deu para abrir a arte agora
        </h2>
        <p className="max-w-sm text-tinta-2">A arte salva deste post não carregou. Para não apagar o que você já fez nela, o editor só abre depois de ler.</p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => setTentativa((t) => t + 1)}
            className="h-11 rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Tentar de novo
          </button>
          <button
            type="button"
            onClick={() => onFechar({ edicao: pers.edicao ?? null })}
            className="h-11 rounded-full border border-tinta/15 px-5 text-sm font-semibold hover:border-tinta/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
          >
            Voltar
          </button>
        </div>
      </div>,
      document.body,
    );
  return createPortal(
    inicio ? (
      <>
        <EditorArte
          key={chaveEditor}
          cenaInicial={inicio}
          titulo={editado.gancho}
          marca={marca}
          paleta={paletaDaAnalise(analise)}
          resolverMidia={resolverMidia}
          estadoSalvar={estado}
          onMudar={aoMudar}
          onFechar={(c) => void fechar(c)}
          paineis={{
            modelos: (api) => <PainelModelos api={api} analise={analise} post={editado} marca={marca} foto={fotoDoPost(post, pers)} cor={pers.cor ?? null} fotoInfo={fotoInfo} />,
            fotos: (api) => <PainelFotos api={api} analise={analise} post={post} pers={pers} conta={conta} />,
            enviar: (api) => <PainelEnviar conta={conta} onEnviadas={() => api.abrirPainel("fotos")} />,
          }}
          acoesTopo={(api) => (
            <>
              {conta && (
                <AjusteNoEditor
                  api={api}
                  analiseId={analise.id}
                  postId={post.id}
                  aoAjustar={(antes, depois) => {
                    aprenderAte(antes);
                    referencia.current = depois;
                  }}
                />
              )}
              <BaixarNoEditor api={api} nome={nomeArquivo(editado.gancho)} png={png} />
            </>
          )}
        />
        {estado === "conflito" && (
          <div className="fixed inset-0 z-[90] flex items-center justify-center bg-tinta/40 p-4">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="conflito-titulo"
              aria-describedby="conflito-texto"
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_30px_80px_-30px_rgba(22,19,15,.5)]"
            >
              <h2 id="conflito-titulo" className="font-display text-xl font-semibold tracking-[-0.01em]">
                Esta arte mudou em outra aba
              </h2>
              <p id="conflito-texto" className="mt-2 text-sm leading-relaxed text-tinta-2">
                Enquanto você editava aqui, ela foi salva em outro lugar. Escolha qual fica: a outra some.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={resolvendo}
                  onClick={() => void manterMinha()}
                  className="h-11 rounded-full bg-tinta px-5 text-sm font-semibold text-papel hover:bg-tinta-2 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Ficar com a desta aba
                </button>
                <button
                  type="button"
                  disabled={resolvendo}
                  onClick={() => void usarDaOutraAba()}
                  className="h-11 rounded-full border border-tinta/15 px-5 text-sm font-semibold hover:border-tinta/40 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta"
                >
                  Usar a da outra aba
                </button>
              </div>
              {erroConflito && (
                <p role="alert" className="mt-3 text-sm text-pauta-escura">
                  {erroConflito}
                </p>
              )}
            </div>
          </div>
        )}
      </>
    ) : (
      <div role="status" aria-live="polite" className="fixed inset-0 z-[60] flex items-center justify-center bg-papel text-tinta-2">
        Abrindo a arte…
      </div>
    ),
    document.body,
  );
}
