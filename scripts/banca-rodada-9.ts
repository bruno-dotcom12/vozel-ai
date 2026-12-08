// Banca cega da Rodada 9: motor do ar x motor com conhecimento (CONHECIMENTO_ENABLED), em 3 founders fictícios da Lente
// (data/qualidade/founders-ficticios/), em processo e sem banco de cliente. Teto de US$ 8. Duas fases:
//
//   --gerar   2 pautas por braço por founder (odontologia, saas-b2b, alimentacao), uma de cada vez, com o motor do ar
//             (Sonnet 5.5, esforço baixo, roteiros separados, sem editor final), sem fotos. Guarda cada pauta, o custo,
//             o tempo total, o tempo do 1º post checado e os tokens do prefixo em docs/pesquisa/banca-r9/. Para antes de
//             passar do teto.
//   --cega    Junta os pares (mesmo founder e mesma ordem), sorteia A e B e escreve o material do revisor sem nada que
//             denuncie o braço (ids, revisão, principio_aplicado). Gabarito em docs/pesquisa/banca-r9/gabarito.json.
//
//   npx tsx --tsconfig tsconfig.json scripts/banca-rodada-9.ts --gerar|--cega
// Os auxiliares (armazenamento local, entrada e memória do founder) são cópias pequenas dos de
// scripts/qualidade-notas-r8.ts, que não pode ser importado sem rodar.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const RAIZ = process.cwd();
const FOUNDERS = path.join(RAIZ, "data/qualidade/founders-ficticios");
const PASTA = path.join(RAIZ, "docs/pesquisa/banca-r9");
const TETO_USD = 8;
const PASSO_USD = 0.6;
const NICHOS = ["odontologia", "saas-b2b", "alimentacao"] as const;
const POR_BRACO = 2;
const BRACOS = ["atual", "conhecimento"] as const;
const MAX_RESPOSTA_FOUNDER = 600;

interface FounderFicticio {
  nicho: string;
  empresa: { nome: string; cidade: string; titulo_site: string; descricao_site: string; secoes_site: string[]; paragrafos_site: string[]; paleta: string[] };
  founder: { nome: string; fala_onboarding: string };
  publico_alvo: string;
  objetivos: string[];
  perfil_alvo: "founder" | "empresa" | "ambos";
  tom_de_voz: { formal_descontraido: number; tecnico_simples: number; serio_humor: number; cauteloso_provocador: number };
  conhecimento: Record<string, string>;
  entendimento: { negocio: string; segmento: string; publico: string };
  pilares: string[];
  memoria: { tipo: string; texto: string }[];
  estilo: { tom: string; palavras_que_usa: string[]; palavras_proibidas: string[]; tamanho_frase: "curta" | "media" | "longa"; emojis: boolean };
}

function carregarEnv() {
  for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  // O motor do ar (R8): Sonnet 5.5, esforço baixo, sem editor final, roteiros separados.
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
  process.env.EDITOR_FINAL = "0";
  delete process.env.ROTEIROS_SEPARADOS;
}

/** O store em modo local (pastas temporárias), sem banco: as pautas não vão para o banco de clientes. */
async function storeLocal() {
  const guardadas = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const cwd = process.cwd();
  const tmp = path.join(os.tmpdir(), "vozel-banca-r9");
  mkdirSync(tmp, { recursive: true });
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.chdir(tmp);
  try {
    await import("@/lib/store");
  } finally {
    process.chdir(cwd);
    if (guardadas.url) process.env.NEXT_PUBLIC_SUPABASE_URL = guardadas.url;
    if (guardadas.key) process.env.SUPABASE_SERVICE_ROLE_KEY = guardadas.key;
  }
}

const caber = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

async function montarEntrada(f: FounderFicticio) {
  const { brandSemSite } = await import("@/lib/brand/sem-site");
  const { preferenciasSchema } = await import("@/lib/motor/contrato");
  const base = brandSemSite({ nome: f.empresa.nome, descricao: f.empresa.descricao_site, publico: f.publico_alvo, paleta: f.empresa.paleta });
  const brand = {
    ...base,
    title: f.empresa.titulo_site,
    og: { ...base.og, title: f.empresa.titulo_site },
    headings: { h1: [f.empresa.titulo_site], h2: f.empresa.secoes_site.slice(0, 8) },
    paragrafos: f.empresa.paragrafos_site.slice(0, 12),
    avisos: [],
  };
  const tom = f.tom_de_voz;
  const pref = preferenciasSchema.parse({
    contexto_empresa: {
      versao: 1, empresa: base.dominio, revisao: 0, materiais: [],
      entendimento: { ...f.entendimento, nicho: f.nicho, evidencias: [], duvidas: [], fonte: "ia" },
      ...(f.empresa.paleta.length >= 3 ? { paleta: { primaria: f.empresa.paleta[0], secundaria: f.empresa.paleta[1], destaque: f.empresa.paleta[2] } } : {}),
    },
    perfil_alvo: f.perfil_alvo,
    publico_alvo: f.publico_alvo.slice(0, 300),
    founder: { nome: f.founder.nome, transcricao_audio: f.founder.fala_onboarding.slice(0, 6000) },
    objetivos: f.objetivos.slice(0, 2),
    tom_de_voz: tom,
    conhecimento_founder: Object.fromEntries(Object.entries(f.conhecimento).map(([k, v]) => [k, caber(String(v ?? ""), MAX_RESPOSTA_FOUNDER)])),
    perfis: { founder: { nome: f.founder.nome, tom, pilares: f.pilares.slice(0, 8) }, empresa: { nome: f.empresa.nome, tom, pilares: f.pilares.slice(0, 8), marca: { cores: f.empresa.paleta.slice(0, 8), fontes: [] } } },
  });
  return { brand, pref };
}

function memoriaDoFounder(f: FounderFicticio) {
  const e = f.estilo;
  return {
    itens: f.memoria.map((m, i) => ({ id: `${f.nicho}-m${i + 1}`, perfil: "founder" as const, tipo: m.tipo as "historia", texto: m.texto, fonte: "onboarding" as const, usado_em_posts: 0, similaridade: null })),
    estilo: { founder: { tom: e.tom ?? null, palavras_que_usa: (e.palavras_que_usa ?? []).slice(0, 15), palavras_proibidas: (e.palavras_proibidas ?? []).slice(0, 15), ganchos_preferidos: [], tamanho_frase: e.tamanho_frase ?? null, emojis: e.emojis ?? null } },
  };
}

const gastoTotal = () => (existsSync(PASTA) ? readdirSync(PASTA).filter((f) => /^(atual|conhecimento)-/.test(f)).reduce((s, f) => s + (JSON.parse(readFileSync(path.join(PASTA, f), "utf8")).usd ?? 0), 0) : 0);

async function gerar() {
  carregarEnv();
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto, comTarefa } = await import("@/lib/llm/medidor");
  mkdirSync(PASTA, { recursive: true });
  for (let rodada = 1; rodada <= POR_BRACO; rodada++) {
    for (const nicho of NICHOS) {
      const f = JSON.parse(readFileSync(path.join(FOUNDERS, `${nicho}.json`), "utf8")) as FounderFicticio;
      for (const braco of BRACOS) {
        const arquivo = path.join(PASTA, `${braco}-${nicho}-${rodada}.json`);
        if (existsSync(arquivo)) continue;
        if (gastoTotal() + PASSO_USD > TETO_USD) {
          console.log(`Parei: US$ ${gastoTotal().toFixed(3)} gastos; a próxima pauta pode passar de US$ ${TETO_USD}.`);
          return;
        }
        process.env.CONHECIMENTO_ENABLED = braco === "conhecimento" ? "1" : "";
        const { brand, pref } = await montarEntrada(f);
        const memoria = memoriaDoFounder(f);
        // O tempo do 1º post checado e o tamanho do prefixo saem das linhas do motor.
        let primeiroPost: number | null = null;
        let prefixo: number | null = null;
        const info = console.info;
        console.info = (...a: unknown[]) => {
          const t = a.map(String).join(" ");
          const m = t.match(/post \d+ checado aos ([\d.]+)s/);
          if (m && primeiroPost === null) primeiroPost = Number(m[1]);
          const w = t.match(/\[ia\] aquecer .*?cache_escrita=(\d+)/);
          if (w && prefixo === null) prefixo = Number(w[1]);
        };
        const t0 = Date.now();
        try {
          const r = await medirCusto(() => comTarefa(`prova:banca-rodada-9:${braco}`, () => analisar(brand as never, {
            quantidade: 6, preferencias: pref, forcarNovo: true, antecipada: true, email: null,
            identificadores: [`prova:banca-rodada-9:${nicho}`],
            memoria: { buscar: async () => memoria as never, marcarUsados: async () => undefined },
          })));
          writeFileSync(arquivo, JSON.stringify({ braco, nicho, rodada, usd: Math.round(r.dolares * 10000) / 10000, ms: Date.now() - t0, primeiro_post_s: primeiroPost, cache_escrita_prefixo: prefixo, analise: r.valor }, null, 1) + "\n");
          process.stdout.write(`${braco} ${nicho} ${rodada}: ${r.valor.posts.length} posts, ${r.valor.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s, 1º post ${primeiroPost ?? "?"} s, princípios ${r.valor.posts.map((p) => p.principio_aplicado ?? "-").join(",")}\n`);
        } finally {
          console.info = info;
        }
      }
    }
  }
  process.stdout.write(`gasto total: US$ ${gastoTotal().toFixed(3)}\n`);
}

async function cega() {
  const { cenasParaMostrar } = await import("@/components/estudio/roteiro-exibicao");
  const ler = (f: string) => JSON.parse(readFileSync(path.join(PASTA, f), "utf8")) as { braco: string; nicho: string; rodada: number; analise: import("@/lib/types").Analise };
  const linhas = [
    "# Banca cega: pautas de posts e roteiros de vídeo (material para o revisor)",
    "",
    "Três negócios brasileiros fictícios. Para cada rodada há duas pautas, A e B, em ordem sorteada, feitas para o mesmo negócio e o mesmo contexto. Cada pauta tem posts (carrossel ou arte única) e roteiros de vídeo curtos para o dono gravar com o celular.",
    "",
  ];
  const gabarito: { rodada: number; nicho: string; A: string; B: string }[] = [];
  let n = 0;
  for (let rodada = 1; rodada <= POR_BRACO; rodada++) {
    for (const nicho of NICHOS) {
      const a = `atual-${nicho}-${rodada}.json`;
      const b = `conhecimento-${nicho}-${rodada}.json`;
      if (!existsSync(path.join(PASTA, a)) || !existsSync(path.join(PASTA, b))) continue;
      const f = JSON.parse(readFileSync(path.join(FOUNDERS, `${nicho}.json`), "utf8")) as FounderFicticio;
      const par = Math.random() < 0.5 ? [ler(a), ler(b)] : [ler(b), ler(a)];
      n++;
      gabarito.push({ rodada: n, nicho, A: `${par[0].braco} ${par[0].analise.id}`, B: `${par[1].braco} ${par[1].analise.id}` });
      linhas.push(`## Rodada ${n}`, "", `Negócio: ${f.empresa.nome} (${f.entendimento.segmento}). Público: ${f.publico_alvo}`, "");
      par.forEach((s, k) => {
        linhas.push(`### Pauta ${k === 0 ? "A" : "B"}`, "");
        s.analise.posts.forEach((p, j) => {
          linhas.push(`**Post ${j + 1}** (${p.rede_principal}, ${p.formato})`, `- Gancho: ${p.gancho}`);
          p.slides.forEach((sl, m) => linhas.push(`- Lâmina ${m + 1}: ${[sl.titulo, sl.texto].filter((x) => x?.trim()).join(" / ")}`));
          linhas.push(`- Legenda: ${(p.legendas[p.rede_principal] ?? p.legendas.instagram ?? "").replace(/\n+/g, " ⏎ ")}`, "");
        });
        (s.analise.roteiros ?? []).forEach((r, j) => {
          linhas.push(`**Vídeo ${j + 1}: ${r.titulo}** (~${r.duracao_seg} s)`, `- Primeiros 3 segundos (falado): ${r.gancho}`);
          if (r.gancho_tela) linhas.push(`- Escrito no vídeo nos 3 primeiros segundos: ${r.gancho_tela}`);
          cenasParaMostrar(r).cenas.forEach((cn, m) => linhas.push(`- Cena ${m + 1}: ${cn.fala}${cn.tela ? ` (Escrito no vídeo: ${cn.tela})` : ""}${(cn as { como_gravar?: string }).como_gravar ? ` (Como gravar: ${(cn as { como_gravar?: string }).como_gravar})` : ""}`));
          linhas.push(`- Chamada final: ${r.chamada_final?.trim() || "(vazia)"}`, "");
        });
      });
    }
  }
  writeFileSync(path.join(RAIZ, "docs/pesquisa/banca-rodada-9-cega.md"), linhas.join("\n") + "\n");
  writeFileSync(path.join(PASTA, "gabarito.json"), JSON.stringify(gabarito, null, 2) + "\n");
  process.stdout.write(`${n} rodadas no material\n`);
}

/**
 * --diagnostico: a pauta da Lente (saas-b2b, 4 posts, motor do ar) com e sem as fotos do founder, guardando cada linha
 * [ia] (tipo, modelo, tempo) e as etapas, para achar por que a revisão de português passou do prazo (pedido do Maestro).
 */
async function diagnostico() {
  carregarEnv();
  process.env.CONHECIMENTO_ENABLED = "";
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto, comTarefa } = await import("@/lib/llm/medidor");
  const f = JSON.parse(readFileSync(path.join(FOUNDERS, "saas-b2b.json"), "utf8")) as FounderFicticio & { retratos?: { key: string; cena: string; descricao: string }[] };
  const agora = new Date().toISOString();
  const fotos = (f.retratos ?? []).map((r, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i + 1}`, origem: "upload" as const, caminho: r.key, url_origem: null, largura: 1536, altura: 1024,
    status: "analisada" as const, erro: null, marcacao: "founder" as const, usada_em: 0, ultimo_uso: null, criado_em: agora,
    analise: { pessoas: "founder" as const, quantas_pessoas: 1, ambiente: "local de trabalho", marca_visivel: false, clima: "natural", descricao: r.descricao, rosto: null, foco: { x: 0.5, y: 0.35 }, cena: r.cena, serve_para: ["capa", "bastidor"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
  }));
  const { escolherMidias, midiasParaContexto } = await import("@/lib/midias/escolha");
  const { pessoasDaMidia } = await import("@/lib/midias/contrato");
  for (const comFotos of [true, false]) {
    const { brand, pref } = await montarEntrada(f);
    const linhas: string[] = [];
    const info = console.info;
    const erro = console.error;
    console.info = (...a: unknown[]) => { const t = a.map(String).join(" "); if (/^\[ia\]|etapas:|não rodou|português de novo/.test(t)) linhas.push(t); };
    console.error = (...a: unknown[]) => { linhas.push(`ERRO ${a.map(String).join(" ")}`); };
    const t0 = Date.now();
    try {
      const contexto = midiasParaContexto(fotos as never).map((m) => ({ id: m.id, pessoas: pessoasDaMidia(m) ?? "desconhecido", ...(m.analise!.cena ? { cena: m.analise!.cena } : {}), descricao: m.analise!.descricao, ideia_de_post: m.analise!.ideia_de_post, serve_para: m.analise!.serve_para }));
      const r = await medirCusto(() => comTarefa("prova:diagnostico-portugues", () => analisar(brand as never, {
        quantidade: 4, preferencias: pref, forcarNovo: true, antecipada: true, email: null, identificadores: ["prova:diagnostico-portugues"],
        memoria: { buscar: async () => memoriaDoFounder(f) as never, marcarUsados: async () => undefined },
        ...(comFotos ? { midias: { carregar: async () => ({ todas: fotos as never, contexto: contexto as never }), escolher: async (posts: never, ts: never, enviadas: never) => new Map([...escolherMidias(posts, ts, null, enviadas)].map(([p, m]) => [p, (m as { id: string }).id])), marcarUsadas: async () => undefined } } : {}),
      } as never)));
      process.stdout.write(`\n=== ${comFotos ? "COM fotos" : "SEM fotos"}: US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
    } finally {
      console.info = info;
      console.error = erro;
    }
    for (const l of linhas) process.stdout.write(`${l.slice(0, 260)}\n`);
  }
}

(process.argv.includes("--diagnostico") ? diagnostico() : process.argv.includes("--cega") ? cega() : process.argv.includes("--gerar") ? gerar() : Promise.reject(new Error("Use --gerar ou --cega."))).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
