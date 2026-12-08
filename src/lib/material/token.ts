// Link público do PDF do material (Rodada 11): /m/<token>. O link assinado do R2 dura no máximo 7 dias, e a DM fica na
// caixa da pessoa por meses; então o link que vai na DM é nosso, sem banco: o token carrega a chave do arquivo no R2,
// assinada com HMAC, e a página /m/ devolve um link assinado curto a cada clique. Só servidor (crypto do Node).
import { createHmac, timingSafeEqual } from "node:crypto";

const PASTA = "materiais/";
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const assinar = (chave: string, segredo: string) => b64(createHmac("sha256", segredo).update(`material:${chave}`).digest()).slice(0, 32);

export function tokenMaterial(chave: string, segredo: string): string {
  return `${b64(chave)}.${assinar(chave, segredo)}`;
}

/** A chave do arquivo, ou null se o token foi mexido, é de outro segredo ou aponta fora da pasta de materiais. */
export function lerTokenMaterial(token: string, segredo: string): string | null {
  const [parte, assinatura] = token.split(".");
  if (!parte || !assinatura || token.length > 600) return null;
  const chave = Buffer.from(parte, "base64url").toString("utf8");
  if (!chave.startsWith(PASTA) || chave.includes("..")) return null;
  const esperada = Buffer.from(assinar(chave, segredo));
  const veio = Buffer.from(assinatura);
  return esperada.length === veio.length && timingSafeEqual(esperada, veio) ? chave : null;
}

/** O link público do material: síncrono e puro (o envio do Ocre testa sem R2). */
export function urlDoMaterial(token: string, origemApp: string): string {
  return `${origemApp.replace(/\/+$/, "")}/m/${token}`;
}
