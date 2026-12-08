/**
 * Preflight da prova em empresas inéditas: só leitura do site (GET), sem IA e sem escrita remota. Confirma que o domínio responde, que
 * o texto é legível e quantas fotos reais utilizáveis (tamanho mínimo) o motor encontra. Grava brand.json e o resumo.
 *   npx tsx scripts/r22-prova-preflight.ts <marca> <url>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

async function main() {
  const [marca, url] = process.argv.slice(2);
  if (!marca || !url) throw new Error("uso: <marca> <url>");
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0" } });
  const { readBrand } = await import("../src/lib/brand");
  const brand = await readBrand({ url }, { completa: true });
  const fotos = (brand.fotos_site ?? []).map(f => ({ url: f.url, largura: f.largura, altura: f.altura, tipo: f.tipo, alt: f.alt }));
  // Mede cada foto (GET) para saber quantas servem de fundo inteiro: lado menor de pelo menos 600 px.
  const sharp = (await import("sharp")).default;
  const medidas = await Promise.all(fotos.map(async f => {
    try {
      const x = await fetch(f.url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0" } });
      if (!x.ok) return { ...f, http: x.status };
      const m = await sharp(Buffer.from(await x.arrayBuffer())).metadata();
      return { ...f, http: x.status, largura: m.width, altura: m.height };
    } catch { return { ...f, http: 0 }; }
  }));
  const uteis = medidas.filter(f => Math.min(f.largura ?? 0, f.altura ?? 0) >= 600);
  const resumo = { marca, url, http: r.status, final: r.url, nome: brand.nome, dominio: brand.dominio, paragrafos: brand.paragrafos.length, h1: brand.headings.h1, description: brand.description, handles: brand.handles, fotos: fotos.length, fotos_uteis_600: uteis.length, medidas: medidas.map(f => ({ url: f.url, http: f.http, largura: f.largura, altura: f.altura, alt: f.alt })), amostra: uteis.slice(0, 8) };
  const dir = path.join("data/qualidade/r21/prova-inedita", marca);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "preflight.json"), JSON.stringify(resumo, null, 2));
  console.log(JSON.stringify(resumo, null, 2));
}
main().catch(e => { console.error(e); process.exit(1); });
