"use client";

import type { PerfilAlvo, RedeArroba } from "@/lib/client/onboarding";
import { CampoArroba, Chip } from "./ui";

/** Com a conta ligada, as três opções aparecem sem nenhuma marcada até a pessoa escolher. */
export const PERFIS_CONTA: { id: PerfilAlvo; nome: string }[] = [
  { id: "founder", nome: "Você" },
  { id: "empresa", nome: "A empresa" },
  { id: "ambos", nome: "Os dois" },
];

export const MAX_PILARES = 3;

/** O que a tela edita do perfil do founder. */
export interface FounderTela {
  nome: string;
  instagram: string;
  linkedin: string;
  pilares: string[];
}
export const FOUNDER_TELA_VAZIO: FounderTela = { nome: "", instagram: "", linkedin: "", pilares: ["", "", ""] };

export const envolveFounder = (p: PerfilAlvo | null) => p === "founder" || p === "ambos";
export const envolveEmpresa = (p: PerfilAlvo | null) => p === "empresa" || p === "ambos";

const SUBTITULO = "font-display text-lg font-semibold tracking-[-0.01em]";
const CAMPO =
  "mt-1 h-11 w-full min-w-0 rounded-full border border-tinta/20 bg-white px-4 text-base outline-none transition-colors placeholder:text-tinta-3 focus:border-tinta focus-visible:outline-none";
const LINK = "underline decoration-tinta/30 underline-offset-4 hover:text-tinta hover:decoration-tinta";
const EXEMPLOS_PILAR = ["Ex.: vendas pelo WhatsApp", "Ex.: bastidores de quem empreende", "Ex.: gestão de clínica pequena"];

/**
 * "Para quem é o post", em destaque no primeiro bloco dos ajustes (só com a conta ligada).
 * Você, a empresa ou os dois, sem padrão marcado. Envolvendo o founder, pede nome, Instagram, LinkedIn e até
 * 3 temas; envolvendo a empresa, nome e @ (quase sempre já vêm do site).
 */
export function ParaQuem({
  perfil,
  onPerfil,
  founder,
  onFounder,
  empresa,
  erro,
  erroNome,
}: {
  perfil: PerfilAlvo | null;
  onPerfil: (p: PerfilAlvo) => void;
  founder: FounderTela;
  onFounder: (f: FounderTela) => void;
  /** Sem `onNome` (caminho sem site), nome e redes aparecem só para conferir, com o link para editar na tela da empresa. */
  empresa: {
    nome: string;
    onNome?: (v: string) => void;
    arroba: { valor: string; rede: RedeArroba };
    onArroba?: (a: { valor: string; rede: RedeArroba }) => void;
    resumo?: string;
    onEditar?: () => void;
  };
  erro?: string;
  /** Envolvendo o founder, o nome é obrigatório: a mensagem aparece embaixo do campo. */
  erroNome?: string;
}) {
  const pilares = [...founder.pilares, "", "", ""].slice(0, MAX_PILARES);
  return (
    <div className="space-y-6">
      <fieldset aria-describedby={erro ? "para-quem-erro" : undefined}>
        <legend className={SUBTITULO}>Para quem é o post</legend>
        <p className="mt-1 text-sm text-tinta-3">Muda o jeito de escrever: na sua voz, na voz da marca ou nas duas.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PERFIS_CONTA.map((p) => (
            <Chip key={p.id} ativo={perfil === p.id} onClick={() => onPerfil(p.id)}>
              {p.nome}
            </Chip>
          ))}
        </div>
        {erro && (
          <p id="para-quem-erro" role="alert" className="mt-2 text-sm text-pauta-escura">
            {erro}
          </p>
        )}
      </fieldset>

      {envolveFounder(perfil) && (
        <fieldset className="animate-subir space-y-4 rounded-2xl bg-papel px-4 py-4 sm:px-5">
          <legend className="sr-only">Seu perfil</legend>
          <div>
            <p className="text-sm font-semibold text-tinta">Seu perfil</p>
            <p className="mt-0.5 text-sm text-tinta-3">Só o nome é obrigatório. Instagram, LinkedIn e temas deixam os posts mais a sua cara.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="founder-nome" className="text-sm text-tinta-2">
                Seu nome
              </label>
              <input
                id="founder-nome"
                value={founder.nome}
                onChange={(e) => onFounder({ ...founder, nome: e.target.value })}
                maxLength={120}
                autoComplete="name"
                placeholder="Como você assina"
                required
                aria-invalid={erroNome ? true : undefined}
                aria-describedby={erroNome ? "founder-nome-erro" : undefined}
                className={CAMPO}
              />
              {erroNome && (
                <p id="founder-nome-erro" role="alert" className="mt-1.5 text-sm text-pauta-escura">
                  {erroNome}
                </p>
              )}
            </div>
            <label className="block">
              <span className="text-sm text-tinta-2">
                Seu Instagram <span className="text-tinta-3">(opcional)</span>
              </span>
              <input
                id="founder-instagram"
                value={founder.instagram}
                onChange={(e) => onFounder({ ...founder, instagram: e.target.value })}
                maxLength={200}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                placeholder="@voce"
                className={CAMPO}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-sm text-tinta-2">
                Seu LinkedIn <span className="text-tinta-3">(opcional, o link do perfil)</span>
              </span>
              <input
                id="founder-linkedin"
                value={founder.linkedin}
                onChange={(e) => onFounder({ ...founder, linkedin: e.target.value })}
                maxLength={500}
                inputMode="url"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                placeholder="linkedin.com/in/voce"
                className={CAMPO}
              />
            </label>
          </div>
          <div>
            <p className="text-sm text-tinta-2">
              Do que você quer ser lembrado? <span className="text-tinta-3">(até 3 temas, opcional)</span>
            </p>
            <div className="mt-1 grid gap-2 sm:grid-cols-3">
              {pilares.map((v, i) => (
                <input
                  key={i}
                  value={v}
                  onChange={(e) => {
                    const novos = [...pilares];
                    novos[i] = e.target.value;
                    onFounder({ ...founder, pilares: novos });
                  }}
                  maxLength={120}
                  autoComplete="off"
                  aria-label={`Tema ${i + 1}`}
                  placeholder={EXEMPLOS_PILAR[i]}
                  className={CAMPO}
                />
              ))}
            </div>
          </div>
        </fieldset>
      )}

      {envolveEmpresa(perfil) && (
        <fieldset className="animate-subir space-y-3 rounded-2xl bg-papel px-4 py-4 sm:px-5">
          <legend className="sr-only">Perfil da empresa</legend>
          <p className="text-sm font-semibold text-tinta">Perfil da empresa</p>
          {empresa.onNome && empresa.onArroba ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm text-tinta-2">Nome da empresa</span>
                <input
                  id="empresa-nome-perfil"
                  value={empresa.nome}
                  onChange={(e) => empresa.onNome?.(e.target.value)}
                  maxLength={300}
                  autoComplete="organization"
                  className={CAMPO}
                />
              </label>
              <CampoArroba
                id="ajuste-empresa"
                rotulo="@ da empresa"
                valor={empresa.arroba.valor}
                rede={empresa.arroba.rede}
                onChange={(valor, rede) => empresa.onArroba?.({ valor, rede })}
              />
            </div>
          ) : (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-tinta-2">
              <span>{empresa.resumo}</span>
              {empresa.onEditar && (
                <button type="button" onClick={empresa.onEditar} className={LINK}>
                  editar
                </button>
              )}
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
