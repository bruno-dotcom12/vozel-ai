/**
 * R22: sobe ao R2 os MP4 de Reels virais que já estão em .radar-midia/ (coletados antes do guardado no cron).
 *
 * NÃO RODAR sem autorização do Bruno: o envio escreve no bucket de vídeos do R2 (radar/<nicho>/<id>/video.mp4).
 *
 *   npx tsx scripts/r22-subir-mp4-locais.ts                 # padrão: só lista (local, sem rede, sem R2)
 *   AUTORIZADO_PELO_BRUNO=1 npx tsx scripts/r22-subir-mp4-locais.ts --enviar
 *
 * Só envia com as duas travas (variável + --enviar). Não sobrescreve o que já existe no R2. Respeita
 * RADAR_VIDEO_MAX_MB (50 MB sem a variável; use RADAR_VIDEO_MAX_MB=100 para incluir os maiores).
 * Credenciais: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_VIDEOS (lidas de .env.local).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { chaveDoVideoNoR2, tetoVideoRadar } from "../src/lib/radar/dna";

const RAIZ = process.env.RADAR_MIDIA_RAIZ ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
const ENV_LOCAL = path.join(RAIZ, ".env.local");

interface Entrada { id: string; nicho: string; arquivos: string[]; falhas?: string[] }

function planejar() {
  const indice = JSON.parse(readFileSync(path.join(RAIZ, ".radar-midia/indice.json"), "utf8")) as Entrada[];
  const teto = tetoVideoRadar();
  const itens: { id: string; nicho: string; arquivo: string; bytes: number; chave: string }[] = [];
  const grandes: { id: string; mb: number }[] = [];
  for (const e of indice) {
    if (!/^\d+$/.test(e.id)) continue;
    const rel = e.arquivos.find((f) => f.endsWith("/video.mp4"));
    if (!rel) continue;
    const arquivo = path.resolve(RAIZ, rel);
    if (!arquivo.startsWith(path.join(RAIZ, ".radar-midia") + "/") || !existsSync(arquivo)) continue;
    const bytes = statSync(arquivo).size;
    if (bytes > teto) { grandes.push({ id: e.id, mb: Math.round(bytes / 1e5) / 10 }); continue; }
    itens.push({ id: e.id, nicho: e.nicho, arquivo, bytes, chave: chaveDoVideoNoR2(e.nicho, e.id) });
  }
  return { itens, grandes, teto };
}

async function main() {
  const { itens, grandes, teto } = planejar();
  const total = itens.reduce((a, i) => a + i.bytes, 0);
  console.log(`MP4 locais prontos para subir: ${itens.length} (${Math.round(total / 1e6)} MB); acima do teto de ${Math.round(teto / 1e6)} MB: ${grandes.length} ${grandes.map((g) => `${g.id} ${g.mb}MB`).join(", ")}`);
  const enviar = process.argv.includes("--enviar");
  if (!enviar) { console.log("Modo lista: nada foi enviado. Para enviar: AUTORIZADO_PELO_BRUNO=1 ... --enviar"); return; }
  if (process.env.AUTORIZADO_PELO_BRUNO !== "1") throw Error("Envio bloqueado: falta AUTORIZADO_PELO_BRUNO=1 (só com autorização do Bruno).");
  for (const l of readFileSync(ENV_LOCAL, "utf8").split("\n")) { const m = l.match(/^(R2_[A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
  const { r2 } = await import("../src/lib/video/r2");
  const { guardarVideoNoR2 } = await import("../src/lib/radar/dna");
  const nuvem = r2();
  if (!nuvem) throw Error("R2 não configurado (R2_* ausentes).");
  let enviados = 0, jaTinham = 0, falhas = 0;
  for (const i of itens) {
    try {
      if ((await nuvem.tamanho(i.chave)) !== null) { jaTinham++; continue; }
      const caminho = await guardarVideoNoR2(i.nicho, i.id, readFileSync(i.arquivo), nuvem, teto);
      if (caminho) { enviados++; console.log("ok", caminho); } else { falhas++; console.log("falhou", i.id); }
    } catch (e) { falhas++; console.error("erro", i.id, e instanceof Error ? e.message.slice(0, 120) : e); }
  }
  console.log(`fim: ${enviados} enviados, ${jaTinham} já estavam no R2, ${falhas} falhas`);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
