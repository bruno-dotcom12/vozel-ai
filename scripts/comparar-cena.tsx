// Comparação visual da Rodada 4: para cada um dos 8 modelos, desenha a arte antiga (src/lib/render/templates.tsx) e a
// cena nova (cenaDoModelo + LaminaCena) lado a lado, com e sem foto, e grava PNGs numa pasta.
// Uso: npx tsx scripts/comparar-cena.tsx <pasta-de-saida> [dominio-da-demo]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { DEMOS } from "@/lib/engine/demo";
import { TEMPLATES } from "@/lib/engine/schema";
import { cenaDoModelo } from "@/lib/editor/do-modelo";
import { alturaDaLamina, LaminaCena } from "@/lib/editor/LaminaCena";
import { adaptarSlides } from "@/lib/render/adaptar";
import { fontesDaMarca } from "@/lib/render/fonts";
import { Arte, handleDe, totalDeImagens } from "@/lib/render/templates";
import { TAMANHOS, tamanhoPadrao, temaDaMarca } from "@/lib/render/tema";
import type { PostGerado, TemplateId } from "@/lib/types";

const COM_FOTO: TemplateId[] = ["capa-gancho", "citacao", "dado-impacto", "print-x", "bastidor"];
const FOTO_PUBLICA = "/video/demo-poster.jpg";

async function png(el: React.ReactElement, w: number, h: number, fonts: Awaited<ReturnType<typeof fontesDaMarca>>) {
  return Buffer.from(await new ImageResponse(el, { width: w, height: h, fonts }).arrayBuffer());
}

async function main() {
  const saida = process.argv[2];
  if (!saida) throw new Error("Uso: npx tsx scripts/comparar-cena.tsx <pasta-de-saida> [dominio]");
  await mkdir(saida, { recursive: true });
  const analise = DEMOS.find((d) => d.brand.dominio === (process.argv[3] ?? "cora.com.br")) ?? DEMOS[0];
  const brand = analise.brand;
  const base: PostGerado = analise.posts.find((p) => p.template === "capa-gancho") ?? analise.posts[0];
  const fonts = await fontesDaMarca(brand.fontes?.titulo ?? "Inter", brand.fontes?.corpo ?? "Inter", analise.tom_de_voz ?? "");
  const foto = `data:image/jpeg;base64,${(await readFile(path.join(process.cwd(), "public", FOTO_PUBLICA))).toString("base64")}`;
  const marca = { nome: brand.nome, handle: handleDe(brand, base), logo: null, dominio: brand.dominio };
  // A arte antiga usa as fontes pelos nomes "Titulo" e "Corpo"; a cena guarda as famílias de verdade.
  const familia = (f: string) => (f === "titulo" ? "Titulo" : f === "corpo" ? "Corpo" : f);

  for (const template of TEMPLATES) {
    const post: PostGerado = { ...base, template, slides: template === base.template ? base.slides : adaptarSlides(base, template) };
    const tamanho = tamanhoPadrao(post.rede_principal, template === "capa-gancho");
    const { w, h } = TAMANHOS[tamanho];
    for (const comFoto of COM_FOTO.includes(template) ? [false, true] : [false]) {
      const cena = cenaDoModelo(post, brand, template, tamanho, comFoto ? FOTO_PUBLICA : null, { tom: analise.tom_de_voz ?? "" });
      const total = totalDeImagens(template, post);
      const laminas = template === "capa-gancho" ? [...new Set([0, 1, total - 1])] : [0];
      for (const i of laminas) {
        const antiga = await png(<Arte post={post} template={template} slide={i} brand={brand} tema={temaDaMarca(brand)} w={w} h={h} logo={null} foto={comFoto ? foto : null} />, w, h, fonts);
        const nova = await png(
          <LaminaCena cena={cena} lamina={i} largura={w} marca={marca} familia={familia} resolverMidia={(s) => (s === FOTO_PUBLICA ? foto : s.startsWith("midia:") ? null : s)} />,
          w,
          alturaDaLamina(cena, w),
          fonts,
        );
        const nome = `${template}${comFoto ? "-foto" : ""}-l${i + 1}.png`;
        const lado = await sharp({ create: { width: w * 2 + 40, height: h, channels: 3, background: "#888888" } })
          .composite([{ input: antiga, left: 0, top: 0 }, { input: nova, left: w + 40, top: 0 }])
          .png()
          .toBuffer();
        await writeFile(path.join(saida, nome), lado);
        console.log(`${nome}: esquerda = arte antiga, direita = cena nova`);
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
