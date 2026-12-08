// Dispara as rotas de cron do vozel.ai. Sem dependências. As rotas exigem Authorization: Bearer <CRON_SECRET> e
// respondem só contagens, sem e-mail nem dado de conta. O Worker espera a resposta (até ~5 min, o teto da função na
// Vercel Hobby): esperar a rede não conta no limite de CPU da Cloudflare.
//   "*/10 * * * SUN,MON": pauta de domingo.
//   "17 * * * *": radar do nicho (coleta e análise dos virais), números dos posts publicados pela Zernio e os Reels
//   agendados que chegaram à véspera (vão para a Zernio com link novo).
//   "*/10 * * * *": caixa de entrada (respostas que venceram a espera e comentários do LinkedIn) e os avisos (segundo
//   aviso da primeira hora, reunião de sexta e lembrete dos perfis-alvo; cada um com a sua trava, sem repetir).

const PAUTA = "/api/cron/pauta-domingo";
const POR_HORA = ["/api/cron/radar", "/api/cron/metricas", "/api/cron/reels-agendados"];
const DE_10_EM_10 = ["/api/cron/caixa", "/api/cron/avisos"];
const PRAZO_MS = 6 * 60 * 1000;

/** Rotas de cada gatilho. Gatilho desconhecido: a pauta de domingo (o comportamento de antes). */
export function rotasDoCron(cron) {
  if (cron === "17 * * * *") return POR_HORA;
  if (cron === "*/10 * * * *") return DE_10_EM_10;
  return [PAUTA];
}

async function disparar(env, caminho) {
  if (!env.CRON_SECRET || !env.APP_URL) {
    console.error("[cron] faltam CRON_SECRET (wrangler secret put) ou APP_URL (wrangler.toml)");
    return;
  }
  const url = `${env.APP_URL.replace(/\/+$/, "")}${caminho}`;
  const inicio = Date.now();
  try {
    const r = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${env.CRON_SECRET}`, "User-Agent": "vozel-cron-worker" },
      signal: AbortSignal.timeout(PRAZO_MS),
    });
    const corpo = (await r.text()).slice(0, 300);
    console.log(`[cron] ${r.status} em ${Math.round((Date.now() - inicio) / 1000)}s: ${corpo}`);
  } catch (e) {
    console.error(`[cron] falhou em ${Math.round((Date.now() - inicio) / 1000)}s: ${e && e.name ? e.name : "erro"}`);
  }
}

const worker = {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(Promise.all(rotasDoCron(controller.cron).map((c) => disparar(env, c))));
  },
};

export default worker;
