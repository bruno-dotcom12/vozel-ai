"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_CLIPES } from "@/lib/video/contrato";
import { ACEITA_VIDEO, cancelarVideo, enviarVideo, foiCancelado, lerMetadados, mensagemDoEnvio, problemaDoClipe, tamanhoLegivel, type Metadados } from "@/lib/client/video";
import { BOTAO_SECUNDARIO } from "../Partes";

type Item = {
  chave: number;
  arquivo: File;
  meta: Metadados;
  estado: "fila" | "enviando" | "enviado" | "erro";
  enviados: number;
  id?: string;
  erro?: string;
};

const LINK_PEQUENO =
  "inline-flex min-h-11 items-center px-1 text-xs font-semibold text-tinta-2 underline decoration-tinta/30 underline-offset-2 hover:text-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta";

function legenda(i: Item): string {
  if (i.estado === "enviado") return "Enviado";
  if (i.estado === "fila") return "Na fila";
  if (i.estado === "erro") return "Não enviou";
  return `Enviando ${Math.floor((i.enviados / Math.max(1, i.arquivo.size)) * 100)}%`;
}

/**
 * Campo opcional da tela de envio: vídeos curtos do próprio negócio (loja, produto, rotina) que a edição usa como
 * imagem de apoio. Sobem um de cada vez, pelo mesmo caminho do vídeo principal (links assinados, em partes, direto
 * para o R2). A fila segue mesmo se a tela trocar de etapa; só "Remover" para um envio.
 */
export function ClipesDoNegocio({ roteiroId, postId }: { roteiroId?: string | null; postId?: string | null }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [aviso, setAviso] = useState("");
  const lista = useRef<Item[]>([]);
  const controles = useRef(new Map<number, AbortController>());
  const rodando = useRef(false);
  const proxima = useRef(1);
  // Roteiro e post da hora do envio (a fila segue rodando se a tela mudar), guardados fora do render.
  const alvo = useRef({ roteiroId, postId });
  useEffect(() => {
    alvo.current = { roteiroId, postId };
  }, [roteiroId, postId]);

  function mudar(chave: number, parte: Partial<Item>) {
    lista.current = lista.current.map((i) => (i.chave === chave ? { ...i, ...parte } : i));
    setItens(lista.current);
  }

  async function processar() {
    if (rodando.current) return;
    rodando.current = true;
    try {
      for (let item = lista.current.find((i) => i.estado === "fila"); item; item = lista.current.find((i) => i.estado === "fila")) {
        const c = new AbortController();
        controles.current.set(item.chave, c);
        mudar(item.chave, { estado: "enviando", enviados: 0, erro: undefined });
        try {
          const video = await enviarVideo(item.arquivo, {
            signal: c.signal,
            metadados: item.meta,
            finalidade: "clipe",
            roteiro_id: alvo.current.roteiroId,
            post_id: alvo.current.postId,
            onId: (id) => mudar(item!.chave, { id }),
            onProgresso: (enviados) => mudar(item!.chave, { enviados }),
          });
          mudar(item.chave, { estado: "enviado", id: video.id, enviados: item.arquivo.size });
        } catch (e) {
          if (!foiCancelado(e)) mudar(item.chave, { estado: "erro", erro: mensagemDoEnvio(e) });
        } finally {
          controles.current.delete(item.chave);
        }
      }
    } finally {
      rodando.current = false;
    }
  }

  async function escolher(arquivos: File[]) {
    const vagas = MAX_CLIPES - lista.current.length;
    const aceitos = arquivos.slice(0, Math.max(0, vagas));
    const problemas: string[] = [];
    if (arquivos.length > aceitos.length) problemas.push(`Cabem até ${MAX_CLIPES} clipes. Ficaram só os que couberam.`);
    // A conferência de duração é em paralelo: vídeo que o navegador não abre (HEVC no computador) leva até 5 s.
    const conferidos = await Promise.all(
      aceitos.map(async (arquivo) => {
        const primeiro = problemaDoClipe(arquivo, null);
        const meta = primeiro ? null : await lerMetadados(arquivo);
        return { arquivo, meta, problema: primeiro ?? problemaDoClipe(arquivo, meta!.duracao_s) };
      }),
    );
    const novos: Item[] = [];
    for (const { arquivo, meta, problema } of conferidos) {
      if (problema) problemas.push(`${arquivo.name}: ${problema}`);
      else novos.push({ chave: proxima.current++, arquivo, meta: meta!, estado: "fila", enviados: 0 });
    }
    setAviso(problemas.join(" "));
    if (!novos.length) return;
    lista.current = [...lista.current, ...novos].slice(0, MAX_CLIPES);
    setItens(lista.current);
    void processar();
  }

  function remover(item: Item) {
    controles.current.get(item.chave)?.abort();
    lista.current = lista.current.filter((i) => i.chave !== item.chave);
    setItens(lista.current);
    setAviso("");
    if (item.id) void cancelarVideo(item.id).catch(() => undefined);
  }

  function tentarDeNovo(item: Item) {
    mudar(item.chave, { estado: "fila", erro: undefined });
    void processar();
  }

  // Enquanto algum clipe sobe, o navegador pergunta antes de sair da página (o envio pararia).
  const subindo = itens.some((i) => i.estado === "enviando" || i.estado === "fila");
  useEffect(() => {
    if (!subindo) return;
    const sair = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", sair);
    return () => window.removeEventListener("beforeunload", sair);
  }, [subindo]);

  const cheio = itens.length >= MAX_CLIPES;
  const enviados = itens.filter((i) => i.estado === "enviado").length;
  return (
    <fieldset className="mx-auto mt-2 max-w-md rounded-3xl border border-tinta/10 bg-white px-4 py-4">
      <legend className="px-1 text-sm font-semibold text-tinta">
        Clipes do seu negócio (loja, produto, rotina)
        <span className="ml-2 rounded-full bg-papel-2 px-2 py-0.5 text-[11px] font-medium text-tinta-3">opcional</span>
      </legend>
      <p className="text-sm leading-relaxed text-tinta-2">Vídeos curtos do seu espaço, do produto ou do dia a dia. A gente usa como imagem de apoio no seu vídeo. {`Escolha até ${MAX_CLIPES} vídeos de até 1 min.`}</p>

      <label className={`${BOTAO_SECUNDARIO} mt-3 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta ${cheio ? "pointer-events-none opacity-50" : ""}`}>
        Escolher clipes
        <input
          data-clipes="1"
          type="file"
          multiple
          accept={ACEITA_VIDEO}
          disabled={cheio}
          className="sr-only"
          onChange={(e) => {
            void escolher([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </label>

      {aviso && (
        <p role="alert" className="mt-3 text-sm leading-relaxed text-pauta-escura">
          {aviso}
        </p>
      )}

      {itens.length > 0 && (
        <>
          <ul className="mt-3 divide-y divide-tinta/10" aria-live="polite">
            {itens.map((i) => (
              <li key={i.chave} className="py-2">
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-tinta" title={i.arquivo.name}>
                      {i.arquivo.name}
                    </p>
                    <p className="text-xs tabular-nums text-tinta-3">
                      <span>{legenda(i)}</span> · {tamanhoLegivel(i.arquivo.size)}
                    </p>
                  </div>
                  {i.estado === "erro" && (
                    <button type="button" onClick={() => tentarDeNovo(i)} aria-label={`Tentar de novo: ${i.arquivo.name}`} className={LINK_PEQUENO}>
                      Tentar de novo
                    </button>
                  )}
                  <button type="button" onClick={() => remover(i)} aria-label={`Remover ${i.arquivo.name}`} className={LINK_PEQUENO}>
                    Remover
                  </button>
                </div>
                {i.estado === "enviando" && (
                  <div role="progressbar" aria-label={`Envio de ${i.arquivo.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor((i.enviados / Math.max(1, i.arquivo.size)) * 100)} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-papel-2">
                    <div className="h-full rounded-full bg-pauta transition-[width] duration-300 ease-out" style={{ width: `${Math.max(2, Math.floor((i.enviados / Math.max(1, i.arquivo.size)) * 100))}%` }} />
                  </div>
                )}
                {i.estado === "erro" && i.erro && <p className="mt-1 text-xs leading-relaxed text-pauta-escura">{i.erro}</p>}
              </li>
            ))}
          </ul>
          {enviados > 0 && (
            <p role="status" className="mt-2 text-xs text-tinta-3">
              {enviados === 1 ? "1 clipe enviado" : `${enviados} clipes enviados`}
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
