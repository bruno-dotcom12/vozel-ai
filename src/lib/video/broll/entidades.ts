// Rodada 22, banca 8 (Bruno: "se o founder fala GNT e Globoplay, aparecem as logos ou o nome da empresa na tela"): a ENTIDADE nomeada na fala (marca, produto, empresa, pessoa pública, lugar) vira o NOME
// escrito em destaque na palavra e, quando há fonte lícita, o logo ao lado. Fonte lícita = arquivo que o founder enviou ou que está licenciado em catalogo/logos/<nome-sem-acento>.png|svg|jpg
// (nunca raspado da web, nunca link: entra como data URI). Sem arquivo: só o nome. Puro (a leitura do arquivo recebe o sistema de arquivos por parâmetro).
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { PedidoDeElemento } from "./planejador-elementos";

export const MAX_LOGO_BYTES = 60_000;
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", svg: "image/svg+xml" };

/** O logo da entidade como data URI, ou null (sem arquivo lícito ou grande demais). */
export function logoDaEntidade(nome: string, pastas: readonly string[], fs: { existe: (f: string) => boolean; ler: (f: string) => Buffer } = { existe: existsSync, ler: (f) => readFileSync(f) }): string | null {
  const base = norm(nome);
  if (!base) return null;
  for (const pasta of pastas) for (const ext of Object.keys(MIME)) {
    const f = path.join(pasta, `${base}.${ext}`);
    if (!fs.existe(f)) continue;
    const bytes = fs.ler(f);
    if (bytes.length > MAX_LOGO_BYTES) continue;
    return `data:${MIME[ext]};base64,${bytes.toString("base64")}`;
  }
  return null;
}

/** Põe o logo (quando há) em cada pedido de entidade. */
export function comLogos(pedidos: readonly PedidoDeElemento[], pastas: readonly string[], fs?: Parameters<typeof logoDaEntidade>[2]): PedidoDeElemento[] {
  return pedidos.map((p) => {
    if (p.modelo !== "entidade" || !p.texto) return p;
    const logo = logoDaEntidade(p.texto, pastas, fs);
    return logo ? { ...p, logo } : p;
  });
}
