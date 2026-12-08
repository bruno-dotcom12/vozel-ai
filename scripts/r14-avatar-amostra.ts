// SÓ PARA A AMOSTRA da Rodada 14 (decisão do Bruno, 03/10): os founders fictícios não têm foto, então o avatar do
// print-tweet usa o retrato de IA de uma pessoa INVENTADA (feito na R8 por scripts/qualidade-notas-r8.ts, cópia local em
// data/qualidade/founders-ficticios/fotos/<nicho>-1.jpg, fora do git). Rodada 15 (decisão do Bruno, 04/10): o rosto vai
// SEM o selo "IA · teste" (ninguém poria "IA" na foto de perfil); o aviso de que é teste fica no rótulo da amostra.
// NUNCA no produto: lá o avatar é a foto real do founder ("Sou eu", src/lib/motor/autor.ts) e, sem ela, o logo.
// Não gasta nada (só recorta o retrato que já existe).
//
//   npx tsx --tsconfig tsconfig.json scripts/r14-avatar-amostra.ts [nicho ...]     (gera os avatares e lista)
// Saída: data/qualidade/r14/avatares/<nicho>.jpg (400x400, o círculo do print recorta).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
/** Onde estão os retratos (a pasta é ignorada pelo git; numa worktree, aponte para a pasta principal). */
const FOTOS = process.env.FOTOS_FICTICIOS || path.join(RAIZ, "data/qualidade/founders-ficticios/fotos");
const SAIDA = path.join(RAIZ, "data/qualidade/r15/avatares");
export const ROTULO_TESTE = "rosto de IA de pessoa inventada (só na amostra de teste)";

export interface AutorAmostra {
  nome: string;
  arroba: string;
  /** Caminho local do avatar marcado (a amostra converte em data URI para o render). */
  foto: string;
  selo: false;
  /** Sempre true: o avatar é de teste e não pode ir para o produto. */
  teste_ia: true;
  rotulo: string;
}


/** O avatar de teste do founder fictício do nicho, sem selo (gera na primeira vez); null sem retrato. */
export async function avatarDaAmostra(nicho: string): Promise<string | null> {
  const destino = path.join(SAIDA, `${nicho}.jpg`);
  if (existsSync(destino)) return destino;
  const origem = path.join(FOTOS, `${nicho}-1.jpg`);
  if (!existsSync(origem)) return null;
  const sharp = (await import("sharp")).default;
  const lado = 400;
  // Recorte no rosto: o retrato é de meio corpo; um quadrado de ~60% da largura, perto do topo, pega cabeça e ombros.
  const img = sharp(readFileSync(origem));
  const { width: w = lado, height: h = lado } = await img.metadata();
  const q = Math.round(Math.min(w, h) * 0.6);
  const area = { left: Math.round((w - q) / 2), top: Math.min(h - q, Math.round(h * 0.04)), width: q, height: q };
  const buf = await img.extract(area).resize(lado, lado).jpeg({ quality: 84 }).toBuffer();
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(destino, buf);
  return destino;
}

/** Quem assina o print-tweet da amostra: o founder fictício do nicho, com o avatar de teste. */
export async function autorDaAmostra(nicho: string): Promise<AutorAmostra | null> {
  const arquivo = path.join(RAIZ, "data/qualidade/founders-ficticios", `${nicho}.json`);
  if (!existsSync(arquivo)) return null;
  const f = JSON.parse(readFileSync(arquivo, "utf8")) as { founder?: { nome?: string } };
  const nome = f.founder?.nome?.trim();
  const foto = await avatarDaAmostra(nicho);
  if (!nome || !foto) return null;
  // Sem @ inventado (auditoria R14, achado 10): um @ montado do nome pode ser de outra pessoa real.
  return { nome, arroba: "", foto, selo: false, teste_ia: true, rotulo: ROTULO_TESTE };
}

if (process.argv[1]?.endsWith("r14-avatar-amostra.ts")) {
  const nichos = process.argv.slice(2);
  const lista = nichos.length ? nichos : ["fintech", "saas-b2b", "edtech", "ecommerce-dtc", "marketing-agencias", "psicologia", "fitness", "alimentacao", "pets", "medicina", "imobiliario"];
  (async () => {
    for (const n of lista) {
      const a = await autorDaAmostra(n);
      console.log(n, a ? `${a.nome} ${a.arroba} ${path.relative(RAIZ, a.foto)}` : "sem retrato");
    }
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
