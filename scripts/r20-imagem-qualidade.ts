// R20 (frente B2): a mesma foto cheia (atrás da lâmina 4:5 inteira) em low e medium, em pé, para medir custo e tempo.
// Uma cena fixa, sem IA de texto (a direção é escrita aqui, sem o Claude); só o gpt-image-2 gasta. Tamanhos: 1024x1536
// (2:3, cortado para 4:5 na arte) e 1024x1280 (4:5, o que o código pede). Preço pela tabela do livro (llm/custo.ts).
//   npx tsx --tsconfig tsconfig.json scripts/r20-imagem-qualidade.ts <pasta de saída>
import { mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gerarImagemOpenAI, type Qualidade } from "@/lib/imagem/openai";
import { montarPromptImagem } from "@/lib/imagem/direcao";
import { TAMANHO_COLUNA, TAMANHO_RETRATO } from "@/lib/imagem/dna";
import { PRECOS_IMAGEM } from "@/lib/llm/custo";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const saida = process.argv[2];
if (!saida) throw new Error("passe a pasta de saída");
const chave = process.env.OPENAI_API_KEY ?? "";
if (!chave) throw new Error("sem OPENAI_API_KEY");

const e = {
  post: { id: "r20-teste", gancho: "O café que esfria enquanto você responde o WhatsApp", slides: [{ titulo: "x", texto: "y" }, { titulo: "x", texto: "y" }], formato: "carrossel", rede_principal: "instagram", template: "capa-gancho" },
  brand: { nome: "Padaria Teste", dominio: "padaria.teste", paleta: { primaria: "#8a3b12", secundaria: "#f2c14e", destaque: "#2d6a4f", fundo: "#fbf7f0", texto: "#1b1b1b" } },
} as never;
const d = {
  estilo: "fotografia" as const,
  cena: "Early morning inside a small neighborhood bakery in Brazil: a baker in a flour-dusted apron, seen from the side, pulls a tray of golden French rolls out of a stone oven; warm light from the oven, steam rising, wooden shelves with bread baskets behind, a little flour floating in the air.",
  origem: "regra" as const,
};

const preco = PRECOS_IMAGEM["gpt-image-2"];
const casos: { tamanho: typeof TAMANHO_RETRATO; qualidade: Qualidade }[] = [
  { tamanho: TAMANHO_COLUNA, qualidade: "low" },
  { tamanho: TAMANHO_COLUNA, qualidade: "medium" },
  { tamanho: TAMANHO_RETRATO, qualidade: "low" },
  { tamanho: TAMANHO_RETRATO, qualidade: "medium" },
];

async function main() {
await mkdir(saida!, { recursive: true });
const linhas: Record<string, unknown>[] = [];
for (const c of casos) {
  const prompt = montarPromptImagem(e, d, c.tamanho);
  const t0 = Date.now();
  try {
    const img = await gerarImagemOpenAI(prompt, { chave, modelo: "gpt-image-2", qualidade: c.qualidade, tamanho: c.tamanho.openai, timeoutMs: 150_000 });
    const ms = Date.now() - t0;
    const dolares = (img.uso.entrada * preco.entrada + img.uso.saida * preco.saida) / 1e6;
    const nome = `${c.tamanho.openai}-${c.qualidade}.jpg`;
    await writeFile(path.join(saida!, nome), img.bytes);
    linhas.push({ arquivo: nome, tamanho: c.tamanho.openai, qualidade: c.qualidade, segundos: +(ms / 1000).toFixed(1), entrada: img.uso.entrada, saida: img.uso.saida, dolares: +dolares.toFixed(4), kb: Math.round(img.bytes.length / 1024) });
  } catch (err) {
    linhas.push({ tamanho: c.tamanho.openai, qualidade: c.qualidade, erro: (err as Error).message, segundos: +((Date.now() - t0) / 1000).toFixed(1) });
  }
  console.log(JSON.stringify(linhas[linhas.length - 1]));
}
await writeFile(path.join(saida!, "medidas.json"), JSON.stringify({ prompt: montarPromptImagem(e, d, TAMANHO_RETRATO), linhas }, null, 2));
console.log("total US$", linhas.reduce((s, l) => s + ((l.dolares as number) ?? 0), 0).toFixed(4));
}

void main();
