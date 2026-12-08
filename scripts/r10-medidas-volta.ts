// Medidas extras da confirmação da 3ª volta (Rodada 10, Prisma), sem IA, nas pastas de cada volta da amostra:
// canal por founder (o SaaS B2B e quem vende para empresa no LinkedIn), chamada "Comenta PALAVRA" nos posts com item
// salvável (material/dm.ts, a mesma regra do motor), ortografia (palavra repetida, hashtag com acento ou repetida),
// "precisa revisar" e tempo e custo por pauta.
//
//   npx tsx --tsconfig tsconfig.json scripts/r10-medidas-volta.ts amostra amostra-v2 amostra-v3
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { PostGerado } from "@/lib/types";

const RAIZ = process.cwd();
const ler = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;

interface Pauta {
  nicho: string;
  usd: number;
  ms: number;
  analise: { publico: string; posts: (PostGerado & { precisa_revisao?: string[] })[]; roteiros?: { rede?: string; legenda?: string; precisa_revisao?: string[] }[] };
}

const CHAMADA_DM = /Comenta \S{2,30} que (?:eu te mando|a gente te manda)/u;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palavra repetida em seguida ("à mão à mão", "de de"), hashtag com acento e hashtag repetida no mesmo texto. */
function ortografia(texto: string): string[] {
  const achados: string[] = [];
  // Fronteira de palavra com acento: o \b do JavaScript não conta "à" e "é" como letra, mesmo com a flag u.
  for (const m of texto.matchAll(/(?<!\p{L})(\p{L}{2,}|\p{L}+\s\p{L}{2,})\s+\1(?!\p{L})/giu)) achados.push(`repetida: "${m[0]}"`);
  const tags = [...texto.matchAll(/#[\p{L}\p{N}_]+/gu)].map((m) => m[0]);
  for (const t of new Set(tags)) if (semAcento(t) !== t) achados.push(`hashtag com acento: ${t}`);
  const vistas = new Set<string>();
  for (const t of tags.map((x) => x.toLowerCase())) {
    if (vistas.has(t)) achados.push(`hashtag repetida: ${t}`);
    vistas.add(t);
  }
  return achados;
}

async function medir(pasta: string) {
  const { temItemSalvavel } = await import("@/lib/material/dm");
  const { publicoEhEmpresa } = await import("@/lib/motor/leitor");
  const dir = path.join(RAIZ, "data/qualidade/r10", pasta, "pautas");
  const arqs = ["saas-b2b", "fintech", "edtech", "ecommerce-dtc", "marketing-agencias", "servicos-locais", "psicologia", "fitness", "alimentacao", "pets", "medicina", "imobiliario"]
    .map((n) => path.join(dir, `${n}.json`))
    .filter(existsSync);
  const pautas = arqs.map((a) => ler<Pauta>(a));
  const canal: Record<string, string> = {};
  let salvaveis = 0;
  let salvaveisComChamada = 0;
  let chamadaSemSalvavel = 0;
  const erros: string[] = [];
  let revisarPosts = 0;
  let revisarRoteiros = 0;
  let posts = 0;
  let roteiros = 0;
  let empresaPosts = 0;
  let empresaNoLinkedin = 0;
  for (const p of pautas) {
    const empresa = publicoEhEmpresa(p.nicho, p.analise.publico);
    const redes = [...p.analise.posts.map((x) => x.rede_principal), ...(p.analise.roteiros ?? []).map((r) => `vídeo ${r.rede ?? "?"}`)];
    canal[p.nicho] = `${empresa ? "empresa" : "final"}: ${Object.entries(redes.reduce<Record<string, number>>((a, r) => ((a[r] = (a[r] ?? 0) + 1), a), {})).map(([r, n]) => `${r} ${n}`).join(", ")}`;
    for (const x of p.analise.posts) {
      posts++;
      if (x.precisa_revisao?.length) revisarPosts++;
      if (empresa) {
        empresaPosts++;
        if (x.rede_principal === "linkedin") empresaNoLinkedin++;
      }
      const legenda = x.legendas?.[x.rede_principal] ?? "";
      const tem = CHAMADA_DM.test(legenda);
      if (temItemSalvavel(x)) {
        salvaveis++;
        if (tem) salvaveisComChamada++;
      } else if (tem) chamadaSemSalvavel++;
      for (const e of ortografia([x.gancho, ...x.slides.flatMap((s) => [s.titulo, s.texto]), legenda].join("\n"))) erros.push(`${p.nicho} ${x.formato}: ${e}`);
    }
    for (const r of p.analise.roteiros ?? []) {
      roteiros++;
      if (r.precisa_revisao?.length) revisarRoteiros++;
      for (const e of ortografia(JSON.stringify(r))) erros.push(`${p.nicho} roteiro: ${e}`);
    }
  }
  return {
    pasta, pautas: pautas.length, posts, roteiros,
    usd_por_pauta: pautas.reduce((s, p) => s + p.usd, 0) / pautas.length,
    s_por_pauta: pautas.reduce((s, p) => s + p.ms, 0) / pautas.length / 1000,
    s_maior_pauta: Math.max(...pautas.map((p) => p.ms)) / 1000,
    precisa_revisar: { posts: revisarPosts, roteiros: revisarRoteiros },
    empresa: { posts: empresaPosts, no_linkedin: empresaNoLinkedin },
    canal,
    comenta_palavra: { posts_com_item_salvavel: salvaveis, com_a_chamada: salvaveisComChamada, chamada_sem_item: chamadaSemSalvavel },
    ortografia: { total: erros.length, exemplos: erros.slice(0, 12) },
  };
}

async function principal() {
  const pastas = process.argv.slice(2);
  const r = [];
  for (const p of pastas) r.push(await medir(p));
  writeFileSync(path.join(RAIZ, "data/qualidade/r10/medidas-voltas.json"), JSON.stringify(r, null, 1) + "\n");
  console.log(JSON.stringify(r, null, 1));
}

principal().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
