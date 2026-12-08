// Rodada 14 (volta 1 do juiz, arte): gera src/lib/render/larguras-fontes.ts, a largura de avanço REAL de cada letra das
// fontes embutidas (assets/fonts), lida das tabelas cmap, hmtx e head de cada .ttf. A medida do texto da arte
// (pecas/diagrama.ts) usa essas larguras no lugar da média por família: a quebra estimada passa a ser a do desenho
// (o título que a média dava em 2 linhas e o Satori quebrava em 3 invadia o corpo). Sem IA, sem rede.
//
//   npx tsx --tsconfig tsconfig.json scripts/r14-larguras-fontes.ts
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FONTES_EMBUTIDAS } from "@/lib/render/fonts";

const RAIZ = process.cwd();
/** As letras medidas: o português de todo dia, números, pontuação e símbolos comuns. O espaço vem à parte. */
export const LETRAS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ.,;:!?¡¿'\"“”‘’()[]{}-–—_%$€£/\\&@#*+=<>|~^°ºª§…•→←↑↓·×÷";

function tabelas(buf: Buffer): Map<string, { off: number; len: number }> {
  const n = buf.readUInt16BE(4);
  const out = new Map<string, { off: number; len: number }>();
  for (let k = 0; k < n; k++) {
    const r = 12 + k * 16;
    out.set(buf.toString("latin1", r, r + 4), { off: buf.readUInt32BE(r + 8), len: buf.readUInt32BE(r + 12) });
  }
  return out;
}

/** Glifo de cada código pelo cmap (formato 4 ou 12, Unicode). */
function cmapDe(buf: Buffer, off: number): (cp: number) => number {
  const n = buf.readUInt16BE(off + 2);
  let melhor: { fmt: number; at: number } | null = null;
  for (let k = 0; k < n; k++) {
    const r = off + 4 + k * 8;
    const plat = buf.readUInt16BE(r);
    const enc = buf.readUInt16BE(r + 2);
    const at = off + buf.readUInt32BE(r + 4);
    const fmt = buf.readUInt16BE(at);
    const unicode = (plat === 3 && (enc === 1 || enc === 10)) || plat === 0;
    if (!unicode || (fmt !== 4 && fmt !== 12)) continue;
    if (!melhor || (fmt === 12 && melhor.fmt === 4)) melhor = { fmt, at };
  }
  if (!melhor) throw new Error("sem cmap Unicode");
  const { fmt, at } = melhor;
  if (fmt === 12) {
    const grupos = buf.readUInt32BE(at + 12);
    return (cp) => {
      for (let g = 0; g < grupos; g++) {
        const r = at + 16 + g * 12;
        const ini = buf.readUInt32BE(r);
        const fim = buf.readUInt32BE(r + 4);
        if (cp >= ini && cp <= fim) return buf.readUInt32BE(r + 8) + (cp - ini);
      }
      return 0;
    };
  }
  const seg = buf.readUInt16BE(at + 6) / 2;
  const fins = at + 14;
  const inicios = fins + seg * 2 + 2;
  const deltas = inicios + seg * 2;
  const ranges = deltas + seg * 2;
  return (cp) => {
    for (let s = 0; s < seg; s++) {
      const fim = buf.readUInt16BE(fins + s * 2);
      if (cp > fim) continue;
      const ini = buf.readUInt16BE(inicios + s * 2);
      if (cp < ini) return 0;
      const delta = buf.readInt16BE(deltas + s * 2);
      const ro = buf.readUInt16BE(ranges + s * 2);
      if (!ro) return (cp + delta) & 0xffff;
      const g = buf.readUInt16BE(ranges + s * 2 + ro + (cp - ini) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };
}

function larguras(arquivo: string): { espaco: number; w: number[] } {
  const buf = readFileSync(arquivo);
  const t = tabelas(buf);
  const head = t.get("head")!;
  const hhea = t.get("hhea")!;
  const hmtx = t.get("hmtx")!;
  const upem = buf.readUInt16BE(head.off + 18);
  const nMetricas = buf.readUInt16BE(hhea.off + 34);
  const glifo = cmapDe(buf, t.get("cmap")!.off);
  const avanco = (g: number) => buf.readUInt16BE(hmtx.off + Math.min(g, nMetricas - 1) * 4) / upem;
  const em = (ch: string) => {
    const g = glifo(ch.codePointAt(0)!);
    return g ? Math.round(avanco(g) * 1000) / 1000 : -1;
  };
  return { espaco: em(" "), w: [...LETRAS].map(em) };
}

const linhas: string[] = [];
for (const [familia, pesos] of Object.entries(FONTES_EMBUTIDAS)) {
  const porPeso: string[] = [];
  for (const [peso, arq] of Object.entries(pesos)) {
    const caminho = path.join(RAIZ, "assets/fonts", arq!);
    try {
      const { espaco, w } = larguras(caminho);
      porPeso.push(`    ${peso}: { espaco: ${espaco}, w: [${w.join(",")}] },`);
    } catch (e) {
      console.warn(`${arq}: ${(e as Error).message}`);
    }
  }
  if (porPeso.length) linhas.push(`  ${JSON.stringify(familia)}: {\n${porPeso.join("\n")}\n  },`);
}

const saida = `// GERADO por scripts/r14-larguras-fontes.ts (não editar à mão): largura de avanço real de cada letra das fontes
// embutidas (assets/fonts), em frações do tamanho da letra (em). -1: a fonte não tem a letra. Puro (sem Node).
export const LETRAS_MEDIDAS = ${JSON.stringify(LETRAS)};

export interface LargurasFonte {
  espaco: number;
  /** Largura de cada letra de LETRAS_MEDIDAS, na mesma ordem. */
  w: number[];
}

export const LARGURAS_FONTES: Record<string, Record<number, LargurasFonte>> = {
${linhas.join("\n")}
};
`;
const destino = path.join(RAIZ, "src/lib/render/larguras-fontes.ts");
writeFileSync(destino, saida);
console.log(`${path.relative(RAIZ, destino)}: ${linhas.length} famílias`);
