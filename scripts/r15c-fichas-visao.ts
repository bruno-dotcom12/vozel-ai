// Rodada 15C, Fase 2, item 1 (Vitral): as 24 fichas de design completadas pela leitura das lâminas com visão (Gemini
// Flash, o mesmo modelo do DNA do radar), a partir da mídia guardada em .radar-midia/<nicho>/<id>/l<n>.jpg, sem abrir o
// Instagram. Cada campo leva a origem em `_origem` ("bruno" ou "imagem"): o que o Bruno disse (a ficha da Fase 1, com
// `_evidencia`) nunca é sobrescrito. Gasto no livro data/qualidade/r15b/gasto.json; para antes do teto do pedido.
//
//   npx tsx scripts/r15c-fichas-visao.ts [--teto 0.4] [--refazer]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { carregarEnv } from "./r13-auditoria-cadeia";

const RAIZ = process.cwd();
const FICHAS = path.join(RAIZ, "data/referencias-bruno/design/fichas.json");
const LEITURAS = path.join(RAIZ, "data/referencias-bruno/design/leituras-visao.json");
const GASTO = path.join(RAIZ, "data/qualidade/r15b/gasto.json");
const MIDIA = [path.join(RAIZ, ".radar-midia"), path.join(RAIZ, "../social.Ai-1/.radar-midia")].find(existsSync)!;
const argv = process.argv;
const TETO = argv.includes("--teto") ? Number(argv[argv.indexOf("--teto") + 1]) : 0.4;
const MAX_LAMINAS = 6;

/** Os campos que a visão preenche (os do ficha-modelo.json, mais os tokens de composição desta rodada). */
export const SISTEMA = `Você é diretor de arte e lê posts de Instagram (carrossel ou imagem única) de perfis brasileiros. Recebe as lâminas em ordem.
Preencha a ficha de design do post, só com o que se vê nas imagens. Quando não der para ver, use null. Responda só com JSON:
{
 "arquetipo": "editorial" | "jornal" | "dados" | "foto_real" | "minimal" | "cor_chapada" | "ilustrado" | "print",
 "fonte_titulo": {"categoria": "serifa_display" | "serifa_texto" | "grotesca" | "geometrica" | "condensada" | "mono" | "manuscrita", "google_font_parecida": "nome de uma fonte do Google Fonts parecida", "peso": 400 a 900},
 "fonte_corpo": {"categoria": ..., "google_font_parecida": ..., "peso": ...} ou null,
 "contraste_peso": "alto" | "medio" | "baixo",
 "caixa": "alta" | "baixa" | "mista",
 "tamanho_titulo_px": número (altura de letra estimada numa lâmina de 1080 de largura),
 "tamanho_corpo_px": número ou null,
 "palavras_por_lamina": {"media": número, "maximo": número},
 "paleta": {"fundo": "#hex", "superficie": "#hex" ou null, "texto": "#hex", "acento": "#hex" ou null},
 "fundo_tipo": "solido" | "gradiente" | "foto_cheia" | "foto_recortada" | "textura_papel" | "grade",
 "foto_presenca": "nenhuma" | "so_capa" | "algumas" | "maioria" | "todas",
 "foto_tratamento": "crua_celular" | "documental" | "estudio" | "duotone" | "preto_e_branco" | "recorte_sem_fundo" | "grao_filme" ou null,
 "foto_origem": "real_cliente" | "banco" | "ia" | "ilustracao" | "nenhuma",
 "veu_sobre_foto": "nenhum" | "leve" | "forte" ou null (quanto a foto atrás do texto está apagada por uma camada),
 "grifo_estilo": "marcador" | "sublinhado" | "palavra_cor" | "caixa_invertida" | "italico_serifa" | "circulo_a_mao" | "nenhum",
 "grifo_por_lamina": número,
 "grade": {"alinhamento": "esquerda" | "centro" | "direita", "posicao_titulo": "topo" | "centro" | "base"},
 "capa_padrao": "numero_lista" | "pergunta" | "afirmacao_polemica" | "foto_rosto" | "dado_gigante" | "print",
 "lamina2_segunda_capa": true | false,
 "ritmo": "sequência das lâminas com T (texto), F (foto), D (dado), P (print), R (respiro), CTA",
 "elemento_assinatura": "o elemento gráfico que se repete e assina o perfil, em poucas palavras",
 "navegacao": "seta" | "numero_pagina" | "barra_progresso" | "nenhuma",
 "cta_estilo": "o pedido da última lâmina, em poucas palavras" ou null,
 "tokens": lista com os que aparecem: "foto_atras_do_texto", "tweet_com_foto", "tweet_sem_foto", "passo_a_passo_com_imagem", "varias_imagens_frase_no_meio", "frase_de_impacto_sobre_foto", "lista_numerada", "numero_gigante", "letra_a_mao",
 "observacao": "uma frase, em português, sobre o que dá personalidade ao design"
}
Nunca descreva o rosto de ninguém nem diga quem é a pessoa. Texto em português, sem travessão.`;

const CAMPOS = [
  "arquetipo", "fonte_titulo", "fonte_corpo", "contraste_peso", "caixa", "tamanho_titulo_px", "tamanho_corpo_px", "palavras_por_lamina",
  "paleta", "fundo_tipo", "foto_presenca", "foto_tratamento", "foto_origem", "grifo_estilo", "grifo_por_lamina", "grade", "capa_padrao",
  "lamina2_segunda_capa", "ritmo", "elemento_assinatura", "navegacao", "cta_estilo",
] as const;
/** Campos novos desta rodada (não estão no modelo): os tokens de composição e o véu sobre a foto. */
const EXTRAS = ["tokens", "veu_sobre_foto", "observacao"] as const;

type Ficha = Record<string, unknown> & { ref_id: string; nicho: string; _evidencia: Record<string, string>; _origem?: Record<string, string> };

function laminas(nicho: string, id: string): string[] {
  const dirs = [path.join(MIDIA, nicho, id), ...readdirSync(MIDIA).map((n) => path.join(MIDIA, n, id))];
  const dir = dirs.find(existsSync);
  if (!dir) return [];
  return readdirSync(dir)
    .filter((f) => /^l\d+\.(jpe?g|png|webp)$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .slice(0, MAX_LAMINAS)
    .map((f) => path.join(dir, f));
}

const lerJson = <T,>(f: string, padrao: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : padrao);

/** Junta: o que o Bruno disse fica; o que a imagem leu entra só no que estava null. */
export function juntar(ficha: Ficha, lida: Record<string, unknown> | null): Ficha {
  const origem: Record<string, string> = {};
  const out: Ficha = { ...ficha };
  for (const c of [...CAMPOS, ...EXTRAS]) {
    if (ficha._evidencia?.[c] !== undefined) origem[c] = "bruno";
    else if (lida && lida[c] !== undefined && lida[c] !== null && !(Array.isArray(lida[c]) && !(lida[c] as unknown[]).length)) {
      out[c] = lida[c];
      origem[c] = "imagem";
    } else if (!(c in out)) out[c] = null;
  }
  // A frase, as notas e o que ele pediu para mudar são dele.
  for (const c of ["notas_gosto", "anti_padroes", "gosto", "design_destaques", "conteudo_destaques", "pediu_para_mudar", "bruno"]) origem[c] = "bruno";
  out._origem = origem;
  return out;
}

async function principal() {
  carregarEnv();
  const { fonteGeminiAcervo, gerarJsonGemini } = await import("@/lib/acervo/gemini");
  const fonte = fonteGeminiAcervo();
  if (!fonte) throw new Error("Sem GEMINI_API_KEY.");
  const fichas = JSON.parse(readFileSync(FICHAS, "utf8")) as Ficha[];
  const leituras = lerJson<Record<string, Record<string, unknown> | null>>(LEITURAS, {});
  const gasto = lerJson<{ tarefa: string; provedor: string; modelo: string; dolares: number; em: string }[]>(GASTO, []);
  let total = 0;
  for (const f of fichas) {
    const id = f.ref_id.replace(/^ig-/, "");
    if (leituras[f.ref_id] && !argv.includes("--refazer")) continue;
    const arqs = laminas(f.nicho, id);
    if (!arqs.length) {
      console.log(`${f.ref_id}: sem mídia guardada, fica só com o que o Bruno disse`);
      leituras[f.ref_id] = null;
      continue;
    }
    if (total >= TETO) {
      console.log(`parei no teto (US$ ${total.toFixed(3)})`);
      break;
    }
    const imagens = await Promise.all(arqs.map(async (a) => ({ mime: "image/jpeg" as const, base64: (await sharp(a).resize(768, 768, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer()).toString("base64") })));
    try {
      const r = await gerarJsonGemini(SISTEMA, `Post de @${f.usuario}, nicho ${f.nicho}, ${f.formato}, ${arqs.length} lâmina(s) a seguir.`, imagens, { ...fonte, rotulo: "r15c-fichas", maxSaida: 4000 });
      total += r.dolares;
      gasto.push({ tarefa: `r15c-fichas-visao:${f.ref_id}`, provedor: "google", modelo: fonte.modelo, dolares: Number(r.dolares.toFixed(6)), em: new Date().toISOString() });
      leituras[f.ref_id] = JSON.parse(r.texto) as Record<string, unknown>;
      console.log(`${f.ref_id} @${f.usuario}: ${arqs.length} lâminas, US$ ${r.dolares.toFixed(4)}`);
    } catch (e) {
      const d = (e as { dolares?: number }).dolares ?? 0;
      total += d;
      if (d) gasto.push({ tarefa: `r15c-fichas-visao:${f.ref_id}:falhou`, provedor: "google", modelo: fonte.modelo, dolares: Number(d.toFixed(6)), em: new Date().toISOString() });
      console.error(`${f.ref_id}: ${(e as Error).message}`);
    }
    writeFileSync(LEITURAS, JSON.stringify(leituras, null, 1) + "\n");
    writeFileSync(GASTO, JSON.stringify(gasto, null, 1) + "\n");
  }
  const completas = fichas.map((f) => juntar(f, leituras[f.ref_id] ?? null));
  writeFileSync(FICHAS, JSON.stringify(completas, null, 1) + "\n");
  console.log(`fichas completas; gasto desta volta US$ ${total.toFixed(4)}`);
}

if (process.argv[1]?.endsWith("r15c-fichas-visao.ts")) principal().catch((e) => {
  console.error(e);
  process.exit(1);
});
