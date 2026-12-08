"use client";

/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { CarrosselArte } from "@/components/estudio/CarrosselArte";
import { comLacunas } from "@/components/estudio/Partes";
import { cenasParaMostrar } from "@/components/estudio/roteiro-exibicao";
import { duracaoVideo, NOMES_REDE, NOMES_REDE_VIDEO } from "@/components/estudio/rotulos";
import { artesProntas, totalSlides, urlArte } from "@/lib/client/artes";
import type { ViralOrigem } from "@/lib/motor/contrato";
import type { CapaReceita, LaminaReceita } from "@/lib/radar/analise-contrato";
import type { ArteNota, ItemNota } from "@/lib/qualidade/notas";
import { FORMATOS } from "@/lib/virais/catalogo";
import { NICHOS, type Analise, type Formato, type PostGerado, type Rede } from "@/lib/types";

const nomeNicho = (id: string) => NICHOS.find((n) => n.id === id)?.nome ?? id;
const nomeRede = (r: string) => NOMES_REDE[r as Rede] ?? NOMES_REDE_VIDEO[r as keyof typeof NOMES_REDE_VIDEO] ?? r;
const nomeFormato = (f: string) => (f === "roteiro" ? "Roteiro de vídeo" : (FORMATOS[f as Formato]?.nome ?? f));

/** As lâminas da arte como o estúdio desenha: prontas da demo ou /api/render com o post na URL. */
export function urlsDaArte(arte: ArteNota): string[] {
  const analise = { origem: arte.origem, brand: { ...arte.brand, paleta: { ...arte.brand.paleta, todas: [] } } } as unknown as Analise;
  const post = { ...arte.post, legendas: { instagram: "", linkedin: "", x: "", facebook: "" } } as PostGerado;
  const prontas = artesProntas(analise, post);
  if (prontas) return prontas;
  // Fundo da capa (retrato do founder ou capa por IA, amostra r8b): o link assinado que a rota admin já trocou.
  const foto = arte.foto && /^https:\/\//.test(arte.foto) ? arte.foto : undefined;
  return Array.from({ length: totalSlides(post, post.template) }, (_, k) => urlArte(analise, post, { slide: k, tamanho: "feed", ...(foto ? { foto } : {}) }));
}

/** O post (ou roteiro) como o founder veria no estúdio, sem "por que este", sem origem e sem nota da banca. */
export function VerPost({ item }: { item: ItemNota }) {
  return (
    <article aria-label="Post para dar nota" className="overflow-hidden rounded-3xl border border-tinta/10 bg-white">
      <p className="retranca flex flex-wrap gap-x-2 gap-y-0.5 px-4 pt-4 text-tinta-3 sm:px-5">
        <span className="text-tinta">{item.marca}</span>
        <span aria-hidden="true">·</span>
        <span>{nomeNicho(item.nicho)}</span>
        <span aria-hidden="true">·</span>
        <span>{nomeFormato(item.formato)}</span>
        <span aria-hidden="true">·</span>
        <span>{nomeRede(item.rede)}</span>
      </p>
      {item.roteiro ? <Roteiro item={item} /> : <Post item={item} />}
    </article>
  );
}

function Post({ item }: { item: ItemNota }) {
  const p = item.post;
  if (!p) return null;
  return (
    <div className="mt-3">
      {item.arte ? <Arte key={item.id} arte={item.arte} alt={`Arte do post: ${p.gancho}`} /> : <LaminasEmTexto slides={p.slides} gancho={p.gancho} />}
      <div className="px-4 pb-5 pt-4 sm:px-5">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-tinta-3">Legenda</p>
        <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-tinta">{comLacunas(p.legenda)}</p>
        {p.hashtags.length > 0 && !p.legenda.includes("#") && (
          <p className="mt-2 text-sm text-tinta-2">{p.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")}</p>
        )}
      </div>
    </div>
  );
}

function Arte({ arte, alt }: { arte: ArteNota; alt: string }) {
  const urls = urlsDaArte(arte);
  const [erro, setErro] = useState(false);
  return (
    <div className="relative aspect-[4/5] overflow-hidden bg-papel-2">
      {urls.length > 1 ? (
        <CarrosselArte imagens={urls} alt={alt} />
      ) : erro ? (
        <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-tinta-2">Não deu para desenhar esta arte agora.</p>
      ) : (
        <img src={urls[0]} alt={alt} onError={() => setErro(true)} className="h-full w-full object-cover" />
      )}
    </div>
  );
}

/** Post sem arte guardada: as lâminas em texto, na ordem, como cartões. */
function LaminasEmTexto({ slides, gancho }: { slides: { titulo: string; texto: string }[]; gancho: string }) {
  const lista = slides.length ? slides : [{ titulo: gancho, texto: "" }];
  return (
    <ol className="space-y-2 px-4 sm:px-5" aria-label="Lâminas do post">
      {lista.map((s, k) => (
        <li key={k} className={`rounded-2xl px-4 py-3 ${k === 0 ? "bg-tinta text-papel" : "bg-papel-2 text-tinta"}`}>
          <p className={`text-[11px] font-semibold tabular-nums ${k === 0 ? "text-limao" : "text-tinta-3"}`}>
            {lista.length > 1 ? `Lâmina ${k + 1} de ${lista.length}` : "Imagem"}
          </p>
          {s.titulo && <p className={`mt-0.5 font-display font-semibold leading-snug ${k === 0 ? "text-xl" : "text-base"}`}>{comLacunas(s.titulo)}</p>}
          {s.texto && <p className={`mt-0.5 text-sm leading-relaxed ${k === 0 ? "text-papel/85" : "text-tinta-2"}`}>{comLacunas(s.texto)}</p>}
        </li>
      ))}
    </ol>
  );
}

function Roteiro({ item }: { item: ItemNota }) {
  const r = item.roteiro!;
  const { cenas, telaDoGancho } = cenasParaMostrar(r);
  const tela = r.gancho_tela || telaDoGancho;
  const duracao = duracaoVideo(r.duracao_seg);
  return (
    <div className="px-4 pb-5 pt-2 sm:px-5">
      <h3 className="font-display text-xl font-semibold leading-snug text-tinta">{r.titulo}</h3>
      {duracao && <p className="mt-0.5 text-xs text-tinta-3">Vídeo de {duracao}</p>}
      <div className="mt-3 rounded-2xl bg-limao/50 px-4 py-3">
        <p className="text-xs font-semibold text-tinta">Primeiros 3 segundos, olhando para a câmera</p>
        <p className="mt-1 font-display text-lg font-semibold leading-snug text-tinta">{comLacunas(r.gancho)}</p>
        {tela && (
          <p className="mt-1 text-xs text-tinta-2">
            <span className="font-semibold text-tinta-3">Na tela:</span> {tela}
          </p>
        )}
      </div>
      {cenas.length > 0 && (
        <ol className="mt-4 space-y-3">
          {cenas.map((c, k) => (
            <li key={k} className="grid grid-cols-[1.75rem_1fr] gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-papel-2 text-xs font-semibold tabular-nums text-tinta">{k + 1}</span>
              <div className="min-w-0 text-sm leading-relaxed">
                <p className="text-tinta">{comLacunas(c.fala)}</p>
                {c.tela && (
                  <p className="mt-0.5 text-xs text-tinta-2">
                    <span className="font-semibold text-tinta-3">Na tela:</span> {c.tela}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {r.chamada_final && (
        <div className="mt-4 border-t border-tinta/10 pt-3 text-sm">
          <p className="text-xs font-semibold text-tinta-3">Para fechar</p>
          <p className="mt-0.5 leading-relaxed text-tinta">{comLacunas(r.chamada_final)}</p>
        </div>
      )}
      {r.legenda && (
        <div className="mt-4 border-t border-tinta/10 pt-3">
          <p className="text-xs font-semibold text-tinta-3">Legenda</p>
          <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-tinta-2">{comLacunas(r.legenda)}</p>
        </div>
      )}
      {r.dica_gravacao && <p className="mt-3 rounded-2xl bg-papel px-3 py-2 text-xs leading-relaxed text-tinta-2">{r.dica_gravacao}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- viral de origem (Rodada 13)

/**
 * O post real de que a peça nasceu, para o Bruno julgar a adaptação. Vem de `arte.post.viral_origem` (o que o motor
 * guarda no post) e, se o estoque trouxer, de `viral_receita` (gancho, mecanismo e lâminas da receita do radar).
 */
export interface ViralDaNota {
  origem: ViralOrigem;
  gancho: string | null;
  mecanismo: string | null;
  laminas: LaminaReceita[];
}

type ItemComViral = ItemNota & {
  arte?: ArteNota & { post: ArteNota["post"] & { viral_origem?: ViralOrigem } };
  /** O roteiro não tem arte: o Reels de origem vem no próprio roteiro (scripts/r13-amostra.ts, itemDoRoteiro). */
  roteiro?: NonNullable<ItemNota["roteiro"]> & { viral_origem?: ViralOrigem };
  viral_receita?: { texto_gancho?: string; mecanismo?: string; laminas?: LaminaReceita[] };
};

export function viralDaNota(item: ItemNota): ViralDaNota | null {
  const i = item as ItemComViral;
  const origem = i.arte?.post.viral_origem ?? i.roteiro?.viral_origem;
  if (!origem) return null;
  const r = i.viral_receita;
  return { origem, gancho: r?.texto_gancho?.trim() || null, mecanismo: r?.mecanismo?.trim() || null, laminas: Array.isArray(r?.laminas) ? r.laminas : [] };
}

const NOME_LAYOUT: Record<CapaReceita["layout"], string> = {
  "foto-cheia": "foto cheia",
  "foto-metade": "metade foto, metade texto",
  "so-tipografia": "só texto",
  "numero-gigante": "número gigante",
  print: "print de post",
  "pessoa-falando": "pessoa falando",
  colagem: "colagem",
  objeto: "objeto em destaque",
};

/** A capa da receita numa linha: molde, onde fica o texto, tamanho, caixa alta, destaque e fundo. */
export function capaEmTexto(c: CapaReceita): string {
  return [
    NOME_LAYOUT[c.layout] ?? c.layout,
    `texto ${c.tamanho_texto} no ${c.posicao_texto}`,
    c.caixa_alta ? "caixa alta" : null,
    c.destaque !== "nenhum" ? `destaque em ${c.destaque}` : null,
    `fundo ${c.fundo}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ViralDeOrigem({ item }: { item: ItemNota }) {
  const v = viralDaNota(item);
  const [semImagem, setSemImagem] = useState(false);
  if (!v) return null;
  const { origem } = v;
  return (
    <section aria-label="Post real de origem" className="mt-4 rounded-3xl border border-tinta/10 bg-white p-4 sm:p-5">
      <p className="retranca text-tinta-3">Nasceu deste post real</p>
      <div className="mt-2 flex items-start gap-3">
        {origem.miniatura && !semImagem && (
          <img
            src={`/api/virais/miniatura?caminho=${encodeURIComponent(origem.miniatura)}`}
            alt="Capa do post real de origem"
            loading="lazy"
            onError={() => setSemImagem(true)}
            className="aspect-[4/5] w-24 shrink-0 rounded-xl bg-papel-2 object-cover"
          />
        )}
        <div className="min-w-0 space-y-1 text-sm leading-snug text-tinta-2">
          <p>
            {nomeNicho(origem.nicho)} · {nomeFormato(origem.formato)}
            {origem.numero && <span className="font-semibold text-tinta"> · {origem.numero}</span>}
          </p>
          {origem.so_forma ? <p className="text-xs text-pauta-escura">Só a forma, de outro nicho (o nicho da marca tem poucos modelos): a estrutura, o ritmo e o gancho; o assunto é da marca.</p> : origem.emprestado && <p className="text-xs text-pauta-escura">Emprestado de outro nicho, escolhido pela semelhança com a marca (o nicho dela ainda não tinha modelo que servisse).</p>}
          {origem.motivo && (
            <p>
              <span className="font-semibold text-tinta-3">Por que casa com a marca:</span> {origem.motivo}
            </p>
          )}
          {v.gancho && <p className="font-display text-base font-semibold text-tinta">{v.gancho}</p>}
          {v.mecanismo && (
            <p>
              <span className="font-semibold text-tinta-3">Mecanismo:</span> {v.mecanismo}
            </p>
          )}
          <p className="text-xs">
            <span className="font-semibold text-tinta-3">Capa:</span> {capaEmTexto(origem.capa)}
          </p>
        </div>
      </div>
      {v.laminas.length > 0 && (
        <ol className="mt-3 space-y-1.5 text-xs leading-snug text-tinta-2" aria-label="Lâminas da receita">
          {v.laminas.map((l, k) => (
            <li key={k} className="grid grid-cols-[1.5rem_1fr] gap-1.5">
              <span className="tabular-nums text-tinta-3">{k + 1}.</span>
              <span>
                <span className="font-semibold text-tinta">{l.funcao}</span>
                {l.texto && <> · {l.texto}</>}
                {l.ponte && <span className="text-tinta-3"> → {l.ponte}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
