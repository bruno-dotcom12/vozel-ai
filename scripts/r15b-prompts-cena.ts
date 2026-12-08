// Rodada 15B, G (prova sem custo): para os três casos que o juiz reprovou na amostra final (capa da psicologia com o
// coração proibido, agência com a reunião de banco de imagem, pets com a ilustração no meio de um post com foto), o
// plano das imagens e o prompt NOVO que iria ao gerador, montados pela regra (sem chamada paga), ao lado da cena antiga.
// A geração das imagens novas espera o ok do Bruno (referências de design em data/referencias-bruno/design).
//
//   npx tsx scripts/r15b-prompts-cena.ts   →  data/qualidade/r15b/imagens/prompts.md
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cenaDeEstudio, cenaGenerica } from "@/lib/imagem/cena";
import { direcaoPorRegra, montarPromptImagem, type EntradaImagem } from "@/lib/imagem/direcao";
import { cenaPorRegra, montarPromptDna, planejarImagens, type ItemPlano, type PostDoPlano } from "@/lib/imagem/dna";
import { estiloVisualDoPost } from "@/lib/imagem/estilo-do-post";
import type { PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const SAIDA = path.join(RAIZ, "data/qualidade/r15b/imagens");
const CASOS = [
  { nicho: "psicologia", id: "r15-fc7a3f51b8", lamina: 0, juiz: "um coração com o sinal de proibido sobre papel quadriculado; lê-se 'proibido amar', nada de cansaço ou terapia" },
  { nicho: "marketing-agencias", id: "r15-5d36e80a39", lamina: 0, juiz: "foto de banco de imagem com rostos (reunião de escritório genérica), não a copa de Salvador" },
  { nicho: "pets", id: "r15-ee80e60de3", lamina: 1, juiz: "ilustração com cara de IA logo depois da capa com foto (dois estilos no mesmo carrossel)" },
];

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 10);
const relativo = (arq: string) => (arq.includes("data/qualidade/") ? arq.slice(arq.indexOf("data/qualidade/")) : arq);

function principal() {
  mkdirSync(SAIDA, { recursive: true });
  const md: string[] = [
    "# R15B, G: imagem pela cena (prova sem custo)",
    "",
    "Os três casos que o juiz reprovou na amostra final. Para cada um: o que saiu, o plano novo e o prompt que iria ao gerador",
    "pela regra (sem IA; com IA, a direção escreve as cinco partes da cena e passa pelos mesmos filtros). Nenhuma imagem",
    "nova foi gerada: a prova com imagem espera o ok do Bruno.",
    "",
  ];
  for (const c of CASOS) {
    const pauta = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/r15/amostra/pautas", `${c.nicho}.json`), "utf8"));
    const a = pauta.analise;
    const post = (a.posts as PostGerado[]).find((p) => `r15-${hash(`${c.nicho}|${p.id}`)}` === c.id)!;
    const e = { post, brand: a.brand, contexto: { nicho: a.nicho, publico: a.publico, resumo: a.resumo_negocio } } as unknown as EntradaImagem;
    const antiga = post.direcao_capa?.cena ?? "";
    const imagemAntiga = pauta.fotosLaminas?.[post.id]?.[String(c.lamina)] ?? "(foto do kit da amostra)";
    md.push(`## ${a.brand.nome} (${c.nicho}), lâmina ${c.lamina + 1}`, "");
    md.push(`- **Texto da lâmina:** ${JSON.stringify([post.slides[c.lamina]?.titulo, post.slides[c.lamina]?.texto].filter(Boolean).join(": "))}`);
    md.push(`- **O juiz viu:** ${c.juiz}. Imagem antiga: \`${relativo(imagemAntiga)}\`.`);
    if (antiga) md.push(`- **Cena antiga do redator:** "${antiga}". Filtro novo: ${[...cenaGenerica(antiga), ...(cenaDeEstudio(antiga) ? ["estúdio"] : [])].join("; ") || "passa"}.`);
    const plano = planejarImagens(post as unknown as PostDoPlano, {});
    md.push(`- **Estilo do post (novo):** ${estiloVisualDoPost(post)}${plano ? `; plano: ${plano.itens.map((x) => `${x.i + 1}=${x.fonte}${x.fonte === "gerar" ? `/${x.gente}` : ""}`).join(", ")}` : "; sem DNA (capa pela direção)"}.`);
    let prompt: string;
    if (plano) {
      const it = plano.itens.find((x): x is Extract<ItemPlano, { fonte: "gerar" }> => x.i === c.lamina && x.fonte === "gerar");
      if (!it) {
        md.push(`- **Plano novo:** a lâmina ${c.lamina + 1} não vai para a IA (${plano.itens.find((x) => x.i === c.lamina)?.motivo ?? "sem imagem"}).`, "");
        continue;
      }
      md.push(`- **Lâmina do viral:** ${it.lamina.imagem.tipo}, quem ${it.lamina.imagem.quem}; vira foto (${it.gente}).`);
      prompt = montarPromptDna(e, it, cenaPorRegra(e, it), false);
    } else {
      prompt = montarPromptImagem(e, direcaoPorRegra(e));
    }
    md.push("", "Prompt novo (regra, sem IA):", "", "```", prompt, "```", "");
  }
  writeFileSync(path.join(SAIDA, "prompts.md"), md.join("\n"));
  console.log(`prompts em ${path.relative(RAIZ, path.join(SAIDA, "prompts.md"))}`);
}

principal();
