// Auditoria da banca 5 (pedido do Bruno, 12/10): onde algo cobre o rosto AMPLIADO (cabelo, testa, queixo e pescoço, com margem de 8% da altura do rosto) e quais telas são só cor + frase.
// Lê os broll.json e os rostos-final.json, mede a 5 quadros por segundo, e grava quadros reais dos F.mp4 com a caixa do rosto (vermelho) e o elemento (amarelo) desenhados.
//   R22_DADOS=<repo principal> npx tsx --tsconfig tsconfig.json scripts/r22-auditoria-banca5.ts
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DADOS } from "./r22-banca-cortes";
import { intersecta } from "../src/lib/video/layout-rosto";
import { posicaoDoGanchoDaEdicao } from "../src/lib/video/legenda";
import type { EdicaoVideo } from "../src/lib/video/contrato";
import type { Retangulo } from "../src/lib/video/broll/elementos";
import type { RostoEmPixels, RostosNoFinal } from "../src/lib/video/rosto-quadros";
import type { ElementoNoVideo, TarefaBroll } from "../src/lib/video/tarefa-midia";
import { caminhoFfmpeg } from "../src/lib/video/transcricao";

const SAIDA = process.env.R22_AUD_SAIDA ? path.resolve(process.env.R22_AUD_SAIDA) : path.join(DADOS, "data/qualidade/r22/banca-imagens-5");
const BRACOS = (process.env.R22_AUD_BRACOS ?? "A,B").split(",");
/** O gancho de 2 linhas (caixa branca) nos primeiros 3 s: ~775 x 235 px a partir de y = 250 (medido pela auditoria da Prisma); só estimativa da caixa, o quadro-prova mostra a real. */
const GANCHO: Retangulo = { x: 152, y: 250, w: 776, h: 235 };
const OUT = path.join(SAIDA, "auditoria");
const SLUGS = ["estetica-draerickamarinho-18112319633013873", "bruno-img2613", "bruno-8b50", "pets-dantedogworks-18117429812013598", "bruno-img2614"];
const TEXTO = new Set(["tela_cheia", "palavra_chave", "riscado", "lista", "antes_depois", "notificacao", "comentarios", "check", "busca"]);

/** O rosto inteiro: o retângulo do detector mais cabelo e testa (50% da altura acima), queixo e pescoço (50% abaixo), 15% de cada lado e a margem de 8% da altura. */
export function caixaAmpliada(r: RostoEmPixels): Retangulo {
  const { x, y, w, h } = r.rosto;
  const m = 0.08 * h;
  const cima = 0.5 * h + m, baixo = 0.5 * h + m, lado = 0.15 * w + m;
  return { x: x - lado, y: y - cima, w: w + 2 * lado, h: h + cima + baixo };
}
const area = (a: Retangulo, b: Retangulo) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const cheio = (e: ElementoNoVideo) => e.rect.w >= 1080 && e.rect.h >= 1920;
const rostoEm = (rs: RostosNoFinal[], t: number): RostoEmPixels[] => rs.filter((r) => r.t_ms <= t + 200).slice(-1)[0]?.rostos ?? [];

interface Achado { arm: string; video: string; modelo: string; ini: number; fim: number; t: number; frac: number }
function main() {
  mkdirSync(OUT, { recursive: true });
  const ff = caminhoFfmpeg();
  const achados: Achado[] = [];
  const telasTexto: { arm: string; video: string; modelo: string; ini: number; fim: number }[] = [];
  const resumo: string[] = [];
  for (const slug of SLUGS) {
    const rostosBase = JSON.parse(readFileSync(path.join(DADOS, "data/qualidade/r22/banca-imagens-4", slug, "rostos-final.json"), "utf8")) as RostosNoFinal[];
    for (const arm of BRACOS) {
      // Banca 11: com o enquadre aberto o rosto muda de lugar; a pasta do braço guarda o rostos-final.json JÁ transformado (quando existe)
      const arqRostos = path.join(SAIDA, arm, slug, "rostos-final.json");
      const rostos = existsSync(arqRostos) ? (JSON.parse(readFileSync(arqRostos, "utf8")) as RostosNoFinal[]) : rostosBase;
      const b = JSON.parse(readFileSync(path.join(SAIDA, arm, slug, "broll.json"), "utf8")) as TarefaBroll;
      let quadros = 0, cobertos = 0;
      for (const e of b.elementos ?? []) {
        if (cheio(e)) {
          if (TEXTO.has(e.elemento.modelo)) telasTexto.push({ arm, video: slug, modelo: e.elemento.modelo, ini: e.ini_ms, fim: e.fim_ms });
          continue;
        }
        let pior: Achado | null = null;
        for (let t = e.ini_ms; t < e.fim_ms; t += 200) {
          // com uma imagem em tela cheia na tela a pessoa não aparece (corte planejado, contado à parte): o elemento sobre a imagem não cobre rosto nenhum
          if ((b.insercoes ?? []).some((i) => i.cobertura === "tela_cheia" && t >= i.ini_ms && t < i.fim_ms)) continue;
          const rs = rostoEm(rostos, t);
          if (!rs.length) continue;
          quadros++;
          const frac = Math.max(...rs.map((r) => { const c = caixaAmpliada(r); return intersecta(e.rect, c) ? area(e.rect, c) / (e.rect.w * e.rect.h) : 0; }));
          if (frac > 0) { cobertos++; if (!pior || frac > pior.frac) pior = { arm, video: slug, modelo: e.elemento.modelo, ini: e.ini_ms, fim: e.fim_ms, t, frac }; }
        }
        if (pior) achados.push(pior);
      }
      // Banca 8: o gancho fica onde a análise do rosto manda (acima do cabelo ou abaixo do queixo); a faixa vem de gancho-posicao.ts (se não há edicao-C.json no braço, a faixa fixa de antes)
      const arqEd = path.join(SAIDA, arm, slug, "edicao-C.json");
      const gp = existsSync(arqEd) ? posicaoDoGanchoDaEdicao(JSON.parse(readFileSync(arqEd, "utf8")) as EdicaoVideo, rostos) : null;
      const GANCHO_REAL: Retangulo = gp ? { x: 64, y: gp.y0, w: 952, h: gp.y1 - gp.y0 } : GANCHO;
      if (gp) console.log(`  gancho de ${slug.slice(0, 22)}: ${gp.onde} (y ${gp.y0}–${gp.y1}, letra ${Math.round(gp.escala * 100)}%)`);
      let ganchoCobre = 0, ganchoQuadros = 0;
      for (let t = 0; t < 3000; t += 200) { const rs = rostoEm(rostos, t); if (!rs.length) continue; ganchoQuadros++; if (rs.some((r) => intersecta(GANCHO_REAL, caixaAmpliada(r)))) ganchoCobre++; }
      if (ganchoCobre) achados.push({ arm, video: slug, modelo: "gancho", ini: 0, fim: 3000, t: 1500, frac: ganchoCobre / Math.max(1, ganchoQuadros) });
      const imgsCheias = (b.insercoes ?? []).filter((i) => i.cobertura === "tela_cheia");
      const msCheia = imgsCheias.reduce((s2, i) => s2 + (i.fim_ms - i.ini_ms), 0);
      resumo.push(`| ${slug.slice(0, 26)} | ${arm} | ${(b.elementos ?? []).length} | ${cobertos}/${quadros} | ${achados.filter((a) => a.arm === arm && a.video === slug).length} | ${telasTexto.filter((x) => x.arm === arm && x.video === slug).length} | gancho ${ganchoCobre}/${ganchoQuadros} | ${imgsCheias.length} imagens, ${(msCheia / 1000).toFixed(1)} s sem rosto |`);
    }
  }
  // quadros-prova: os 3 piores de cada vídeo/braço, com a caixa do rosto (vermelho) e o elemento (amarelo)
  const imagens: { arq: string; legenda: string }[] = [];
  const desenhar = (a: Achado, rects: { r: Retangulo; cor: string }[], nome: string) => {
    const arq = path.join(OUT, `${nome}.jpg`);
    const filtros = rects.map(({ r, cor }) => `drawbox=x=${Math.round(r.x)}:y=${Math.round(r.y)}:w=${Math.round(r.w)}:h=${Math.round(r.h)}:color=${cor}:t=6`).concat("scale=540:-2").join(",");
    execFileSync(ff, ["-y", "-loglevel", "error", "-ss", String(a.t / 1000), "-i", path.join(SAIDA, a.arm, a.video, "F.mp4"), "-frames:v", "1", "-vf", filtros, "-q:v", "3", arq]);
    return arq;
  };
  for (const slug of SLUGS) for (const arm of BRACOS) {
    const rostos = JSON.parse(readFileSync(path.join(DADOS, "data/qualidade/r22/banca-imagens-4", slug, "rostos-final.json"), "utf8")) as RostosNoFinal[];
    const b = JSON.parse(readFileSync(path.join(SAIDA, arm, slug, "broll.json"), "utf8")) as TarefaBroll;
    achados.filter((a) => a.arm === arm && a.video === slug).sort((x, y) => y.frac - x.frac).slice(0, 3).forEach((a, k) => {
      const e = (b.elementos ?? []).find((x) => x.ini_ms === a.ini) ?? { rect: GANCHO } as ElementoNoVideo;
      const nome = `cobre-${arm}-${slug.slice(0, 14)}-${k + 1}`;
      imagens.push({ arq: desenhar(a, [...rostoEm(rostos, a.t).map((r) => ({ r: caixaAmpliada(r), cor: "red" })), { r: e.rect, cor: "yellow" }], nome), legenda: `${arm} ${slug.slice(0, 22)} ${(a.t / 1000).toFixed(1)} s: ${a.modelo} cobre ${(a.frac * 100).toFixed(0)}% do próprio retângulo dentro da caixa ampliada do rosto` });
    });
    telasTexto.filter((x) => x.arm === arm && x.video === slug).slice(0, 2).forEach((x, k) => {
      const nome = `telatexto-${arm}-${slug.slice(0, 14)}-${k + 1}`;
      imagens.push({ arq: desenhar({ arm, video: slug, modelo: x.modelo, ini: x.ini, fim: x.fim, t: x.ini + 700, frac: 0 }, [], nome), legenda: `${arm} ${slug.slice(0, 22)} ${((x.ini + 700) / 1000).toFixed(1)} s: tela cheia só de cor + texto (${x.modelo})` });
    });
  }
  const md = `# Auditoria da banca 5 (rosto ampliado e telas só cor + frase)\n\nCaixa ampliada = retângulo do detector + 50% da altura acima (cabelo, testa) e abaixo (queixo, pescoço), 15% da largura de cada lado e margem de 8% da altura. Medido a 5 quadros por segundo nos elementos que não são tela cheia.\n\n| vídeo | braço | elementos | quadros cobertos / medidos | itens que tocam | telas cheias só cor+texto | gancho (quadros que tocam) | imagens em tela cheia (rosto some) |\n|---|---|---|---|---|---|---|---|\n${resumo.join("\n")}\n\nTotal de elementos que tocam a caixa ampliada: ${achados.length}; telas cheias só com cor e texto: ${telasTexto.length}.\n\n${imagens.map((i) => `- ${path.basename(i.arq)}: ${i.legenda}`).join("\n")}\n`;
  writeFileSync(path.join(OUT, "auditoria.md"), md);
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Auditoria da banca 5</title><body style="font:15px system-ui;max-width:1100px;margin:20px auto;padding:0 16px"><h1>Auditoria da banca 5</h1><p>Vermelho = caixa ampliada do rosto (cabelo, testa, queixo, pescoço, margem 8%). Amarelo = o elemento.</p><pre style="white-space:pre-wrap">${md.split("\n\n")[2]}</pre><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">${imagens.map((i) => `<figure style="margin:0"><img src="${path.basename(i.arq)}" style="width:100%;border-radius:8px"><figcaption style="font-size:12px">${i.legenda}</figcaption></figure>`).join("")}</div></body></html>`;
  writeFileSync(path.join(OUT, "auditoria.html"), html);
  console.log(md.split("\n\n").slice(2, 4).join("\n\n"));
  console.log(`${imagens.length} imagens em ${OUT}`);
  void existsSync;
}
main();
