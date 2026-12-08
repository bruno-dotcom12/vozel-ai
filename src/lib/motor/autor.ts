// Rodada 14 ("quem fala assina", docs/rodada-14-motor-viral.md): no print de tweet e em toda peça em primeira pessoa
// do founder, quem assina a arte é a PESSOA (nome, @ e foto da conta), nunca a marca. Na r13, o print saiu com
// "@cobrafacil: meu cunhado": uma empresa com cunhado é o primeiro sinal de texto inventado. Puro (sem banco, sem IA).
import type { AutorPeca } from "./contrato";
import type { ContextoMotor } from "./contexto";

const semArroba = (t: string | null | undefined) => (t ?? "").trim().replace(/^@+/, "").replace(/^https?:\/\/(www\.)?(instagram|x|twitter)\.com\//i, "").replace(/[/?#].*$/, "");

/**
 * Quem assina as peças do founder: o nome dele (perfil do founder, ficha ou contexto), o @ REAL que ele deu (perfil do
 * founder, Instagram ou X) e, quando a conta tem, uma foto dele ("midia:<id>": a real primeiro; a criada com IA e
 * aprovada por ele serve de avatar). Sem nome do founder, null (a arte fica com a marca e o texto vai para a voz da
 * marca). Rodada 14 (auditoria, achado 10): o código NUNCA monta um @ a partir do nome ("Rodrigo Teixeira" virava
 * "@rodrigoteixeira", que pode ser a conta de outra pessoa real). Sem @ real, `arroba` vem vazio: a arte desenha só o
 * nome, sem a linha do @.
 */
export function autorDoFounder(ctx: Pick<ContextoMotor, "founder" | "perfis" | "ficha_founder" | "midias_founder">): AutorPeca | null {
  const nome = (ctx.perfis?.founder?.nome || ctx.ficha_founder?.nome || ctx.founder?.nome || "").trim();
  if (!nome) return null;
  const arroba = semArroba(ctx.perfis?.founder?.instagram) || semArroba(ctx.founder?.arroba?.instagram) || semArroba(ctx.founder?.arroba?.x) || semArroba(ctx.perfis?.founder?.x);
  const fotos = (ctx.midias_founder ?? []).filter((m) => m.pessoas === "founder" && m.cena !== "pessoal");
  const foto = fotos.find((m) => !m.gerada_ia) ?? fotos[0];
  return { nome, arroba: arroba ? `@${arroba}` : "", ...(foto ? { foto: `midia:${foto.id}` } : {}), selo: false };
}
