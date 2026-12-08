"use client";

import { useId } from "react";
import { bestTextOn } from "@/lib/color";
import { TIPOS_CONTA } from "@/lib/contexto/contrato";
import type { BrandProfile, TipoConta } from "@/lib/types";

const ROTULO_TIPO: Record<TipoConta, string> = { pessoal: "Pessoal", criador: "Criador", empresa: "Empresa" };
const REDES_DO_TIPO = [
  { id: "instagram", nome: "Instagram" },
  { id: "tiktok", nome: "TikTok" },
] as const;

/** O @ que a prévia mostra: o da conta, quando a gente já sabe (aceita link ou @); senão um exemplo. */
export function arrobaDaPrevia(brand: Pick<BrandProfile, "handles">): string {
  const bruto = (brand.handles.instagram ?? "").trim().replace(/[/?#]+$/, "");
  const ultimo = bruto.split(/[/?#]/).filter(Boolean).pop() ?? "";
  const limpo = ultimo.replace(/^@+/, "").replace(/\s+/g, "");
  return /^[\w.]{1,40}$/.test(limpo) ? `@${limpo}` : "@suaempresa";
}

/** Um post pequeno, só para mostrar onde o @ ficaria. As linhas são traços: a prévia não inventa texto de post. */
function PostPequeno({ fundo, arroba }: { fundo: string; arroba: string | null }) {
  const texto = bestTextOn(fundo);
  return (
    <div aria-hidden="true" className="flex aspect-[4/5] w-full flex-col rounded-xl p-3 shadow-[0_0_0_1px_rgba(22,19,15,.1)]" style={{ background: fundo, color: texto }}>
      <div className="h-4 text-[11px] font-semibold leading-4 tracking-tight">{arroba}</div>
      <div className="mt-auto space-y-1.5">
        <div className="h-2.5 w-11/12 rounded-full" style={{ background: texto, opacity: 0.85 }} />
        <div className="h-2.5 w-9/12 rounded-full" style={{ background: texto, opacity: 0.85 }} />
        <div className="h-2 w-6/12 rounded-full" style={{ background: texto, opacity: 0.4 }} />
      </div>
    </div>
  );
}

const MARCA_FOCO = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-pauta";

/**
 * Parte de marca do onboarding: o @ no topo dos posts (padrão sem @, com prévia lado a lado) e o tipo da conta no
 * Instagram e no TikTok, que decide quais músicas a conta pode usar.
 */
export function ArrobaETipoConta({
  brand,
  paleta,
  mostrarArroba,
  onArroba,
  tipoConta,
  onTipoConta,
}: {
  brand: Pick<BrandProfile, "handles">;
  paleta: { primaria: string };
  mostrarArroba: boolean;
  onArroba: (mostrar: boolean) => void;
  tipoConta: { instagram?: TipoConta; tiktok?: TipoConta };
  onTipoConta: (rede: "instagram" | "tiktok", tipo: TipoConta) => void;
}) {
  const id = useId();
  const arroba = arrobaDaPrevia(brand);
  const opcoes = [
    { valor: false, nome: "Sem @", arroba: null },
    { valor: true, nome: "Com @", arroba },
  ];

  return (
    <div className="mt-5 space-y-6 border-t border-tinta/10 pt-4">
      <div>
        <p id={`${id}-arroba`} className="text-sm font-semibold text-tinta">
          Mostrar meu @ no topo dos posts?
        </p>
        <p className="mt-0.5 text-sm text-tinta-3">Muita gente prefere o post limpo. Você pode mudar quando quiser.</p>
        <div role="radiogroup" aria-labelledby={`${id}-arroba`} className="mt-3 grid grid-cols-2 gap-3">
          {opcoes.map((o) => {
            const marcado = mostrarArroba === o.valor;
            return (
              <label
                key={o.nome}
                className={`block cursor-pointer rounded-2xl border-2 p-2 transition ${MARCA_FOCO} ${marcado ? "border-tinta bg-white" : "border-transparent bg-papel hover:border-tinta/20"}`}
              >
                <input type="radio" name={`${id}-arroba`} aria-label={o.nome} checked={marcado} onChange={() => onArroba(o.valor)} className="sr-only" />
                <PostPequeno fundo={paleta.primaria} arroba={o.arroba} />
                <span className="mt-2 flex min-h-8 items-center justify-center text-sm font-semibold text-tinta">{o.nome}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold text-tinta">Que tipo de conta você tem?</p>
        <p className="mt-0.5 text-sm text-tinta-3">Perguntamos para sugerir músicas que a sua conta pode usar. Pode deixar em branco a rede que você não usa.</p>
        <div className="mt-3 space-y-3">
          {REDES_DO_TIPO.map((rede) => (
            <div key={rede.id}>
              <p id={`${id}-${rede.id}`} className="text-sm text-tinta-2">
                Tipo da conta no {rede.nome}
              </p>
              <div role="radiogroup" aria-labelledby={`${id}-${rede.id}`} className="mt-1.5 grid grid-cols-3 gap-2">
                {TIPOS_CONTA.map((tipo) => {
                  const marcado = tipoConta[rede.id] === tipo;
                  return (
                    <label
                      key={tipo}
                      className={`flex min-h-11 cursor-pointer items-center justify-center rounded-full border-2 px-2 text-sm font-semibold transition ${MARCA_FOCO} ${marcado ? "border-tinta bg-tinta text-papel" : "border-tinta/15 bg-white text-tinta hover:border-tinta/40"}`}
                    >
                      <input type="radio" name={`${id}-${rede.id}`} aria-label={ROTULO_TIPO[tipo]} checked={marcado} onChange={() => onTipoConta(rede.id, tipo)} className="sr-only" />
                      {ROTULO_TIPO[tipo]}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-tinta-3">Pessoal é o perfil comum. Criador é de quem produz conteúdo. Empresa é o perfil comercial.</p>
      </div>
    </div>
  );
}
