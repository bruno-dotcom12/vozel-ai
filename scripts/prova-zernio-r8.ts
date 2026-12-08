// Prova real da Rodada 8 (A8), só na conta de teste @poddclipsss: 1 Reels, 1 carrossel com texto alternativo e 1
// Trial Reel (graduação MANUAL), pela mesma criarPost do app. Confere o estado do post na Zernio e o registro do
// webhook. A Zernio não apaga post publicado no Instagram (unpublish não é suportado): os links saem no fim para apagar
// no app. Vídeos: renders nossos (video-vertical e video-fala-post), nunca de terceiros.
//   npx tsx --tsconfig tsconfig.json scripts/prova-zernio-r8.ts [--so-trial]
import { readFileSync } from "node:fs";
import sharp from "sharp";
import type { NovoPost, PostZernio } from "@/lib/publicacao/zernio";

const CONTA_TESTE = "poddclipsss";
const ESPERA_MAX_MS = 6 * 60_000;

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

/** Lâmina de teste 1080x1350 em JPEG, com o texto escrito na arte (o mesmo que vai no texto alternativo). */
async function lamina(titulo: string, linha: string, cor: string): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350">
    <rect width="100%" height="100%" fill="${cor}"/>
    <text x="90" y="560" font-family="Helvetica, Arial, sans-serif" font-size="92" font-weight="700" fill="#ffffff">${titulo}</text>
    <text x="90" y="680" font-family="Helvetica, Arial, sans-serif" font-size="48" fill="#ffffff">${linha}</text>
    <text x="90" y="1260" font-family="Helvetica, Arial, sans-serif" font-size="32" fill="#ffffffaa">vozel.ai · teste interno</text>
  </svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer());
}

async function main() {
  carregarEnv();
  const z = await import("@/lib/publicacao/zernio");
  const chave = process.env.ZERNIO_API_KEY;
  const base = (process.env.ZERNIO_API_URL || z.ZERNIO_URL_PADRAO).replace(/\/+$/, "");
  const get = async (caminho: string) => {
    const r = await fetch(`${base}${caminho}`, { headers: { Authorization: `Bearer ${chave}`, Accept: "application/json" } });
    return { status: r.status, dados: (await r.json().catch(() => null)) as Record<string, unknown> | null };
  };

  // Trava: só a @poddclipsss, conta saudável do perfil do vozel.
  const contas = (await get("/accounts")).dados?.accounts as { _id: string; username?: string; platform: string; isActive?: boolean }[];
  const conta = contas?.find((c) => c.platform === "instagram" && c.username === CONTA_TESTE && c.isActive);
  if (!conta) throw new Error(`conta @${CONTA_TESTE} ativa não encontrada`);
  console.log(`conta: @${conta.username} (${conta._id})`);

  const carimbo = new Date().toISOString().slice(0, 16).replace("T", " ");
  const subirVideo = (arquivo: string, nome: string) => z.subirArquivo(new Uint8Array(readFileSync(arquivo)), nome, "video/mp4", 120_000);

  // --so-trial: só o Trial Reel (o Reels e o carrossel já saíram às 23:14 de 30/09; não repetir).
  const soTrial = process.argv.includes("--so-trial");
  const provas: { nome: string; post: Omit<NovoPost, "rede" | "contaId" | "quando" | "idempotencia"> }[] = [];
  if (!soTrial) {
    const textos = ["Lâmina 1 de 3. Publicar sem atrito.", "Lâmina 2 de 3. Texto alternativo em cada imagem.", "Lâmina 3 de 3. Teste interno do vozel.ai."];
    const imagens = await Promise.all([
      lamina("Publicar sem atrito", "Teste interno do vozel.ai", "#1f3a5f"),
      lamina("Texto alternativo", "Cada imagem leva o seu", "#2f5d50"),
      lamina("Teste interno", "Pode apagar depois", "#5a3d6b"),
    ]);
    const urls = await Promise.all(imagens.map((b, i) => z.subirImagem(b, `prova-r8-${i + 1}.jpg`, "image/jpeg")));
    const reels = await subirVideo("video-vertical/renders/master.mp4", "prova-r8-reels.mp4");
    provas.push(
      { nome: "Reels", post: { texto: `Teste interno do vozel.ai: Reels publicado pela API (${carimbo}).`, imagens: [], video: { url: reels } } },
      { nome: "Carrossel com texto alternativo", post: { texto: `Teste interno do vozel.ai: carrossel com texto alternativo (${carimbo}).`, imagens: urls, textosAlternativos: textos } },
    );
  }
  const trial = await subirVideo("video-fala-post/renders/master.mp4", "prova-r8-trial.mp4");
  provas.push({ nome: "Trial Reel (MANUAL)", post: { texto: `Teste interno do vozel.ai: Trial Reel, só para quem não segue (${carimbo}).`, imagens: [], video: { url: trial }, teste: { graduacao: "MANUAL" } } });

  const criados: { nome: string; id: string }[] = [];
  for (const p of provas) {
    const criado = await z.criarPost({ ...p.post, rede: "instagram", contaId: conta._id, quando: null, idempotencia: `prova-r8-${p.nome}-${carimbo}` });
    console.log(`criado: ${p.nome} -> ${criado._id} (${criado.status})`);
    criados.push({ nome: p.nome, id: criado._id });
  }

  // Espera cada um sair (ou falhar).
  const inicio = Date.now();
  const finais = new Map<string, PostZernio>();
  while (finais.size < criados.length && Date.now() - inicio < ESPERA_MAX_MS) {
    await new Promise((r) => setTimeout(r, 15_000));
    for (const c of criados) {
      if (finais.has(c.id)) continue;
      const p = await z.buscarPost(c.id);
      const plat = p?.platforms?.[0];
      if (plat && ["published", "failed"].includes(plat.status ?? "")) finais.set(c.id, p!);
    }
  }

  console.log("\nResultado:");
  for (const c of criados) {
    const p = finais.get(c.id) ?? (await z.buscarPost(c.id));
    const plat = p?.platforms?.[0];
    console.log(`- ${c.nome}: ${plat?.status ?? p?.status ?? "?"} ${plat?.platformPostUrl ?? ""} ${plat?.errorMessage ? `erro: ${plat.errorMessage}` : ""}`);
  }

  // O que o webhook recebeu (registro de entregas da Zernio) para estes posts.
  const logs = (await get("/webhooks/logs?limit=50")).dados?.logs as Record<string, unknown>[] | undefined;
  console.log("\nWebhook:");
  for (const l of logs ?? []) {
    const bruto = JSON.stringify(l);
    const c = criados.find((x) => bruto.includes(x.id));
    if (c) console.log(`- ${c.nome}: ${String(l.event)} -> HTTP ${String(l.statusCode ?? l.status)} em ${String(l.createdAt ?? "")}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
