// Rodada 22, banca 12: a tabela vídeo → receita de legenda do catálogo (SEM CUSTO), na ordem da banca, com o contexto, as candidatas, os vetos, o acento com contraste e o que falta.
//   R22_DADOS=<repo principal> npx tsx --tsconfig tsconfig.json scripts/r22-legenda-receitas.ts
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { escolherReceitaDeLegenda, visualDaReceita } from "../src/lib/video/legenda-catalogo";

const D = process.env.R22_DADOS ?? "/Users/brunoarantes/Hackton-Ai/social.Ai-1";
const SLUGS = ["estetica-draerickamarinho-18112319633013873", "pets-dantedogworks-18117429812013598", "bruno-img2613", "bruno-img2614", "bruno-8b50"];
const usadas = new Set<string>();
const fontes = path.join(process.cwd(), "assets/fonts");
for (const slug of SLUGS) {
  const r = JSON.parse(readFileSync(path.join(D, "data/qualidade/r22/roteiro-12", `${slug}.json`), "utf8")) as { legenda: { plano: { contexto: string; contextoUsado?: string; acento: { texto: string } } } };
  const L = r.legenda.plano;
  const e = escolherReceitaDeLegenda({ contexto: L.contextoUsado ?? L.contexto, semente: slug, acento: L.acento.texto, ultimas: [], usadasNaBanca: usadas });
  usadas.add(e.receita.id);
  const v = visualDaReceita(e.receita, L.acento.texto);
  const arquivos = [e.receita.fonte.arquivo, e.receita.fonteForte?.arquivo, e.receita.fonteLeve?.arquivo, e.receita.fonteConceito?.arquivo].filter(Boolean) as string[];
  const faltam = arquivos.filter((a) => !existsSync(path.join(fontes, `${a}.ttf`)));
  console.log(`${slug.slice(0, 24).padEnd(25)} contexto ${e.contextoDoCatalogo}${e.trocouDeContexto ? ` → ${e.contextoUsado}` : ""}\n   → ${e.receita.id} | ${e.receita.fonte.pedida}${e.receita.fonte.substituicao ? ` (${e.receita.fonte.substituicao})` : ""} | grifo ${e.receita.grifo.mecanismo} ${v.acento} (${v.contraste}:1) | ${e.receita.palavras} pal/tela, ${e.receita.linhaPx} px, ${e.receita.posicao}, impacto ${e.receita.impacto.existe ? `até ${e.receita.impacto.escalaMax}x` : "não"}\n   candidatas ${e.candidatas.join(", ") || "—"} | vetadas ${e.vetadas.map((x) => `${x.id} (${x.motivo})`).join("; ") || "—"} | fontes ${faltam.length ? `FALTAM ${faltam.join(", ")}` : "ok em assets/fonts"}${v.alertas.length ? ` | alertas: ${v.alertas.join("; ")}` : ""}`);
}
