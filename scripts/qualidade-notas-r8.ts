// Mais 150 posts para as notas do Bruno (/admin/notas), feitos como na vida real (frente de qualidade, 01/10).
// Teto do Bruno: US$ 18 no total (texto, retratos e capas), registrado no custos_ia como prova. Fases, uma de cada vez:
//
//   --founders  25 founders fictícios (um por nicho), escritos pelo Sonnet 5.5: site, onboarding e memória.
//               data/qualidade/founders-ficticios/<nicho>.json (vão para o git: servem ao programa de qualidade).
//   --retratos  3 retratos de cada founder, de pessoas INVENTADAS, no gpt-image-2 medium. Vão para o R2
//               (qualidade/notas-r8/retratos/) e uma cópia local em data/qualidade/founders-ficticios/fotos/ (fora do git).
//   --pautas    1 pauta por founder no motor do ar (Sonnet 5.5, esforço baixo, roteiros separados, duração padrão):
//               20 normais e 5 de CONTROLE com o Haiku 4.5. 4 posts e 2 roteiros cada. Os retratos entram como as fotos
//               que o founder enviou (sem banco); o post com capa que não usar retrato ganha a capa ilustrativa por IA
//               (src/lib/imagem, gpt-image-2 low), também no R2 (qualidade/notas-r8/capas/). Nada vai para o banco de
//               clientes: o armazenamento das pautas é local e temporário. data/qualidade/founders-ficticios/pautas/.
//   --amostra   Monta data/qualidade/amostra-notas.json: os 150 novos (com os 30 de controle misturados) e depois os
//               itens da amostra anterior que o Bruno ainda não avaliou (notas_posts, só leitura). Versão nova.
//
//   npx tsx --tsconfig tsconfig.json scripts/qualidade-notas-r8.ts --founders|--retratos|--pautas|--amostra
// Cada fase pula o que já está pronto e para antes de passar do teto (gasto.json soma por parte).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const RAIZ = process.cwd();
const PASTA = path.join(RAIZ, "data/qualidade/founders-ficticios");
const FOTOS = path.join(PASTA, "fotos");
const PAUTAS = path.join(PASTA, "pautas");
const GASTO = path.join(PASTA, "gasto.json");
const PREFIXO_R2 = "qualidade/notas-r8";
/** Teto de cada resposta do "conte o seu negócio" no onboarding (respostaFounder, motor/contrato.ts). */
const MAX_RESPOSTA_FOUNDER = 600;
const TETO_USD = 18;
/** Estimativa do próximo passo de cada parte: o script para antes se o passo puder furar o teto. */
const PASSO_USD = { texto: 0.06, retrato: 0.08, pauta: 0.45, capa: 0.04 };

/** 25 nichos: 17 dos 21 antigos e 8 dos novos. Os de CONTROLE (Haiku) estão espalhados. */
export const NICHOS_R8 = [
  "saas-b2b", "fintech", "edtech", "ecommerce-dtc", "marketing-agencias", "servicos-locais", "advocacia", "contabilidade",
  "arquitetura", "consultoria", "odontologia", "estetica", "nutricao", "psicologia", "fitness", "alimentacao", "pets",
  "medicina", "imobiliario", "seguros", "agro", "turismo", "fisioterapia", "fotografia", "escolas",
] as const;
const CONTROLE = new Set<string>(["marketing-agencias", "consultoria", "fitness", "agro", "escolas"]);
/** Sementes para os 25 não saírem parecidos: cidade, idade e gênero vêm daqui, não do modelo. */
const CIDADES = ["Belo Horizonte", "Recife", "Curitiba", "Porto Alegre", "Salvador", "Goiânia", "Florianópolis", "Campinas", "Fortaleza", "Belém", "Vitória", "Londrina", "São Luís", "Natal", "Ribeirão Preto", "Joinville", "Cuiabá", "Juiz de Fora", "Maceió", "Uberlândia", "Santos", "Campo Grande", "Teresina", "Sorocaba", "Niterói"];
const IDADES = [34, 41, 29, 52, 38, 45, 31, 57, 36, 43, 27, 49, 39, 33, 46, 55, 30, 48, 42, 35, 60, 37, 44, 32, 50];

const arg = (n: string) => process.argv.includes(n);
/** --limite N: no máximo N imagens nesta rodada (para conferir antes de gerar todas). */
const LIMITE = process.argv.includes("--limite") ? Number(process.argv[process.argv.indexOf("--limite") + 1]) || Infinity : Infinity;
let feitas = 0;

function carregarEnv() {
  // Variáveis do .env.local, sem imprimir nenhuma.
  for (const l of readFileSync(path.join(RAIZ, ".env.local"), "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  // O motor do ar: Sonnet 5.5 com esforço baixo, sem editor final, roteiros separados e em paralelo (padrão do código).
  process.env.ANTHROPIC_EFFORT_POSTS = "low";
  process.env.EDITOR_FINAL = "0";
  delete process.env.ROTEIROS_SEPARADOS;
  delete process.env.MOTOR_PARALELO;
  delete process.env.ANTHROPIC_MODEL_POSTS;
  process.env.OPENAI_IMAGE_MODEL = "gpt-image-2";
  // As 25 pautas passam do limite de pautas por e-mail e do teto global padrão: este é um script de prova.
  process.env.LIMITE_ANALISES_POR_EMAIL = "1000";
  process.env.LIMITE_GLOBAL_DIA = "1000";
}

/**
 * O armazenamento das pautas fica local e temporário: o store é criado sem as chaves do Supabase e numa pasta do
 * sistema. As chaves voltam depois, para o radar (só leitura) e o livro de custos (custos_ia) funcionarem.
 */
async function storeLocal() {
  const guardadas = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const cwd = process.cwd();
  const tmp = path.join(os.tmpdir(), "vozel-qualidade-notas-r8");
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

// ---------- Livro de gasto por parte ----------

type Parte = "texto" | "retratos" | "capas";
interface Gasto { texto: number; retratos: number; capas: number }
const lerGasto = (): Gasto => (existsSync(GASTO) ? JSON.parse(readFileSync(GASTO, "utf8")) : { texto: 0, retratos: 0, capas: 0 });
const totalGasto = (g: Gasto) => g.texto + g.retratos + g.capas;
function somarGasto(parte: Parte, usd: number) {
  const g = lerGasto();
  g[parte] = Math.round((g[parte] + usd) * 10000) / 10000;
  writeFileSync(GASTO, JSON.stringify(g, null, 2) + "\n");
}
/** true: o próximo passo cabe no teto. */
function cabe(passo: number): boolean {
  const g = lerGasto();
  if (totalGasto(g) + passo <= TETO_USD) return true;
  console.log(`Parei: US$ ${totalGasto(g).toFixed(3)} gastos (texto ${g.texto.toFixed(3)}, retratos ${g.retratos.toFixed(3)}, capas ${g.capas.toFixed(3)}); o próximo passo pode passar de US$ ${TETO_USD}.`);
  return false;
}

// ---------- Founders ----------

export interface FounderFicticio {
  nicho: string;
  empresa: { nome: string; cidade: string; titulo_site: string; descricao_site: string; secoes_site: string[]; paragrafos_site: string[]; paleta: string[] };
  founder: { nome: string; idade: number; genero: "feminino" | "masculino"; aparencia: string; fala_onboarding: string };
  publico_alvo: string;
  objetivos: string[];
  perfil_alvo: "founder" | "empresa" | "ambos";
  tom_de_voz: { formal_descontraido: number; tecnico_simples: number; serio_humor: number; cauteloso_provocador: number };
  conhecimento: { problema_cliente: string; objecao_cliente: string; diferencial: string; crenca_contraria: string; historia: string; caso_com_numero: string };
  entendimento: { negocio: string; segmento: string; publico: string };
  pilares: string[];
  memoria: { tipo: string; texto: string }[];
  estilo: { tom: string; palavras_que_usa: string[]; palavras_proibidas: string[]; tamanho_frase: "curta" | "media" | "longa"; emojis: boolean };
  retratos?: { key: string; cena: string; descricao: string }[];
}

const SISTEMA_FOUNDER = `Você cria founders FICTÍCIOS brasileiros para testar um produto que escreve posts de redes sociais. Tudo é inventado: nenhuma empresa real, nenhuma pessoa real, nenhum famoso, nenhum nome de marca existente. Escreva como a pessoa escreveria e falaria de verdade: português do Brasil comum, sem travessão, sem cara de texto de IA, com detalhes concretos do dia a dia do negócio. Nunca escreva "grátis", "gratuito" nem "de graça". Responda só com JSON, sem nada fora dele.`;

function pedidoFounder(nicho: string, nomeNicho: string, k: number): string {
  const genero = k % 2 === 0 ? "feminino" : "masculino";
  return `Crie um founder fictício do nicho "${nomeNicho}" (id ${nicho}), ${genero === "feminino" ? "uma mulher" : "um homem"} de ${IDADES[k]} anos, com um negócio pequeno ou médio em ${CIDADES[k]}.

Formato (JSON):
{
 "nicho": "${nicho}",
 "empresa": {"nome": "nome inventado", "cidade": "${CIDADES[k]}", "titulo_site": "título da página inicial", "descricao_site": "a descrição do site, 1 a 2 frases", "secoes_site": ["4 a 6 títulos de seção do site"], "paragrafos_site": ["5 a 7 parágrafos do site, como estão escritos lá: o que faz, para quem, como funciona, diferencial, depoimento de cliente com nome só do primeiro nome"], "paleta": ["#hex", "#hex", "#hex"]},
 "founder": {"nome": "nome e sobrenome inventados", "idade": ${IDADES[k]}, "genero": "${genero}", "aparencia": "uma frase em inglês descrevendo a aparência (traços, cabelo, estilo de roupa no trabalho) para um retrato de uma pessoa inventada", "fala_onboarding": "o que a pessoa falou em 1 minuto no onboarding contando o negócio, com as palavras dela, 120 a 200 palavras"},
 "publico_alvo": "uma frase",
 "objetivos": ["1 ou 2 de: autoridade_founder, gerar_clientes, lancar_produto, contratar, atrair_investidor, comunidade"],
 "perfil_alvo": "founder | empresa | ambos",
 "tom_de_voz": {"formal_descontraido": 0.0, "tecnico_simples": 0.0, "serio_humor": 0.0, "cauteloso_provocador": 0.0},
 "conhecimento": {"problema_cliente": "", "objecao_cliente": "", "diferencial": "", "crenca_contraria": "", "historia": "uma história real do negócio, com começo, virada e fim", "caso_com_numero": "um resultado com número, plausível e modesto"},
 "entendimento": {"negocio": "o que a empresa faz, 2 a 3 frases", "segmento": "", "publico": ""},
 "pilares": ["3 ou 4 assuntos que a pessoa quer sustentar"],
 "memoria": [{"tipo": "historia | opiniao | prova | cliente | objecao | frase | bastidor | dado", "texto": "até 400 caracteres (história e cliente até 700), com as palavras da pessoa"}],
 "estilo": {"tom": "uma frase", "palavras_que_usa": ["4 a 8 expressões dela"], "palavras_proibidas": ["2 a 4"], "tamanho_frase": "curta | media | longa", "emojis": false}
}

Regras:
- "memoria": 14 itens, de pelo menos 6 tipos diferentes, com pelo menos 3 histórias e 2 casos de cliente. Fatos coerentes entre si, com o site e com a fala.
- Réguas do tom de 0 a 1, coerentes com a pessoa.
- Em saúde, advocacia, seguros e imóveis: a pessoa não promete resultado, cura, prazo, causa ganha, cobertura total nem valorização.
- Tudo inventado e plausível para o Brasil de 2026.`;
}

async function founders() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { extrairJson } = await import("@/lib/engine/schema");
  const { NICHOS } = await import("@/lib/types");
  const llm = provedorConfigurado("editor");
  if (!llm) throw new Error("Sem chave da Anthropic.");
  mkdirSync(PASTA, { recursive: true });
  for (const [k, nicho] of NICHOS_R8.entries()) {
    const arquivo = path.join(PASTA, `${nicho}.json`);
    if (existsSync(arquivo)) continue;
    if (!cabe(PASSO_USD.texto)) return;
    const nome = NICHOS.find((n) => n.id === nicho)?.nome ?? nicho;
    const { valor, dolares } = await medirCusto(() => llm.gerar(SISTEMA_FOUNDER, pedidoFounder(nicho, nome, k)));
    somarGasto("texto", dolares);
    const f = extrairJson(valor) as FounderFicticio;
    if (!f?.empresa?.nome || !Array.isArray(f.memoria) || f.memoria.length < 8) {
      console.error(`${nicho}: resposta fora do formato; pulei (rode de novo)`);
      continue;
    }
    f.nicho = nicho;
    writeFileSync(arquivo, JSON.stringify(f, null, 2) + "\n");
    console.log(`${nicho}: ${f.founder.nome} (${f.founder.idade}), ${f.empresa.nome}, ${f.memoria.length} itens de memória, US$ ${dolares.toFixed(4)}`);
  }
}

// ---------- Retratos ----------

const CENAS_RETRATO = [
  { cena: "retrato", serve: ["capa", "citacao"], pedido: "a natural portrait looking at the camera, relaxed and confident, in their workplace" },
  { cena: "negocio", serve: ["capa", "bastidor"], pedido: "at work, explaining something with a hand gesture, mid-conversation, candid" },
  { cena: "negocio", serve: ["bastidor", "capa"], pedido: "doing the hands-on part of the job in their workplace, candid documentary moment" },
] as const;

function promptRetrato(f: FounderFicticio, k: number): string {
  const c = CENAS_RETRATO[k];
  return [
    `Photorealistic smartphone-quality photo of a fictional Brazilian ${f.founder.genero === "feminino" ? "woman" : "man"}, about ${f.founder.idade} years old, who runs a small business: ${f.entendimento.negocio}`,
    `Appearance: ${f.founder.aparencia}`,
    `Scene: ${c.pedido}. Setting coherent with the business in ${f.empresa.cidade}.`,
    "This is an invented person: the face must not resemble any real, public or famous person.",
    "Natural light, realistic skin, no retouching look. No text, letters, numbers, logos or brand names anywhere in the image. No children.",
  ].join("\n");
}

async function retratos() {
  const { gerarImagemOpenAI } = await import("@/lib/imagem/openai");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { r2 } = await import("@/lib/video/r2");
  const cliente = r2();
  const chave = process.env.OPENAI_API_KEY;
  if (!cliente || !chave) throw new Error("Falta o R2 ou a chave da OpenAI.");
  mkdirSync(FOTOS, { recursive: true });
  for (const nicho of NICHOS_R8) {
    const arquivo = path.join(PASTA, `${nicho}.json`);
    if (!existsSync(arquivo)) continue;
    const f = JSON.parse(readFileSync(arquivo, "utf8")) as FounderFicticio;
    f.retratos ??= [];
    for (let k = f.retratos.length; k < CENAS_RETRATO.length; k++) {
      if (feitas++ >= LIMITE || !cabe(PASSO_USD.retrato)) return;
      // Uma falha (rede, R2) não derruba os outros: o retrato fica para a próxima rodada.
      let img: Awaited<ReturnType<typeof gerarImagemOpenAI>>;
      const key = `${PREFIXO_R2}/retratos/${nicho}-${k + 1}.jpg`;
      try {
        const r = await medirCusto(() => gerarImagemOpenAI(promptRetrato(f, k), { chave, modelo: "gpt-image-2", qualidade: "medium" }));
        somarGasto("retratos", r.dolares);
        img = r.valor;
        await cliente.gravar(key, img.bytes, img.tipo);
      } catch (e) {
        console.error(`${nicho} retrato ${k + 1} falhou: ${e instanceof Error ? e.message : "erro"}`);
        break;
      }
      writeFileSync(path.join(FOTOS, `${nicho}-${k + 1}.jpg`), img.bytes);
      f.retratos.push({ key, cena: CENAS_RETRATO[k].cena, descricao: `${f.founder.nome}, ${CENAS_RETRATO[k].pedido.replace(/,.*$/, "")}` });
      writeFileSync(arquivo, JSON.stringify(f, null, 2) + "\n");
      console.log(`${nicho} retrato ${k + 1}: pronto`);
    }
  }
}

// ---------- Pautas ----------

/** Corta no fim da última frase que cabe (as telas do onboarding têm teto por campo). */
function caber(t: string, max: number): string {
  if (t.length <= max) return t;
  let out = "";
  for (const fr of t.split(/(?<=[.!?])\s+/)) {
    if ((out ? `${out} ${fr}` : fr).length > max) break;
    out = out ? `${out} ${fr}` : fr;
  }
  return out || t.slice(0, max);
}

/** O founder como as telas do onboarding mandariam: marca (site), preferências e memória. */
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
      // O contexto é da marca pelo domínio (contexto/revisao.ts confere).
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

/** A memória como a busca devolveria: todos os itens, com o estilo do founder. */
function memoriaDoFounder(f: FounderFicticio) {
  const itens = f.memoria.map((m, i) => ({
    id: `${f.nicho}-m${i + 1}`, perfil: "founder" as const, tipo: m.tipo as "historia", texto: m.texto, fonte: "onboarding" as const, usado_em_posts: 0, similaridade: null,
  }));
  const e = f.estilo;
  return {
    itens,
    estilo: {
      founder: {
        tom: e.tom ?? null, palavras_que_usa: (e.palavras_que_usa ?? []).slice(0, 15), palavras_proibidas: (e.palavras_proibidas ?? []).slice(0, 15),
        ganchos_preferidos: [], tamanho_frase: e.tamanho_frase ?? null, emojis: e.emojis ?? null,
      },
    },
  };
}

/** Os retratos como as fotos que o founder enviou e marcou "Sou eu" (sem banco). */
function midiasDoFounder(f: FounderFicticio) {
  const agora = new Date().toISOString();
  return (f.retratos ?? []).map((r, i) => ({
    id: randomUUIDDe(`${f.nicho}|${r.key}`), origem: "upload" as const, caminho: r.key, url_origem: null, largura: 1536, altura: 1024,
    status: "analisada" as const, erro: null, marcacao: "founder" as const, usada_em: 0, ultimo_uso: null, criado_em: agora,
    analise: {
      pessoas: "founder" as const, quantas_pessoas: 1, ambiente: "local de trabalho", marca_visivel: false, clima: "natural",
      descricao: r.descricao, rosto: null, foco: { x: 0.5, y: 0.35 }, cena: r.cena as "retrato" | "negocio",
      serve_para: [...CENAS_RETRATO[i].serve], qualidade: 4, texto_na_imagem: null, ideia_de_post: "",
    },
  }));
}

/** UUID estável a partir de um texto (o mesmo retrato tem sempre o mesmo id). */
function randomUUIDDe(s: string): string {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Armazenamento da capa por IA no R2 (o mesmo contrato do bucket do app). A URL é o caminho "r2:...". */
async function armazenamentoR2() {
  const { r2 } = await import("@/lib/video/r2");
  const cliente = r2();
  if (!cliente) throw new Error("Falta o R2.");
  return {
    urlPublica: (c: string) => `r2:${PREFIXO_R2}/capas/${c}`,
    existe: async (c: string) => (await cliente.tamanho(`${PREFIXO_R2}/capas/${c}`).catch(() => null)) !== null,
    subir: async (c: string, bytes: Buffer, tipo: string) => cliente.gravar(`${PREFIXO_R2}/capas/${c}`, bytes, tipo),
  };
}

async function pautas() {
  await storeLocal();
  const { analisar } = await import("@/lib/engine");
  const { medirCusto, comTarefa } = await import("@/lib/llm/medidor");
  const { escolherMidias, midiasParaContexto, aceitaFoto } = await import("@/lib/midias/escolha");
  const { pessoasDaMidia } = await import("@/lib/midias/contrato");
  const { criarImagemDoPost } = await import("@/lib/imagem");
  const arm = await armazenamentoR2();
  mkdirSync(PAUTAS, { recursive: true });
  for (const nicho of NICHOS_R8) {
    const saida = path.join(PAUTAS, `${nicho}.json`);
    const arqFounder = path.join(PASTA, `${nicho}.json`);
    if (!existsSync(arqFounder)) continue;
    const f = JSON.parse(readFileSync(arqFounder, "utf8")) as FounderFicticio;
    // Sem os 3 retratos, a pauta sairia sem as fotos do founder: espera os retratos.
    if ((f.retratos?.length ?? 0) < CENAS_RETRATO.length) continue;
    const controle = CONTROLE.has(nicho);
    let feita = existsSync(saida) ? (JSON.parse(readFileSync(saida, "utf8")) as { analise: import("@/lib/types").Analise; capas: Record<string, string>; controle: boolean }) : null;

    if (!feita) {
      if (feitas++ >= LIMITE || !cabe(PASSO_USD.pauta)) return;
      if (controle) process.env.ANTHROPIC_MODEL_POSTS = "claude-haiku-4-5";
      else delete process.env.ANTHROPIC_MODEL_POSTS;
      const { brand, pref } = await montarEntrada(f);
      const memoria = memoriaDoFounder(f);
      const todas = midiasDoFounder(f);
      const contexto = midiasParaContexto(todas as never).map((m) => ({
        id: m.id, pessoas: pessoasDaMidia(m) ?? "desconhecido", ...(m.analise!.cena ? { cena: m.analise!.cena } : {}),
        descricao: m.analise!.descricao, ideia_de_post: m.analise!.ideia_de_post, serve_para: m.analise!.serve_para,
      }));
      const t0 = Date.now();
      const r = await medirCusto(() => comTarefa(`prova:qualidade-notas-r8:${controle ? "controle" : "otimizado"}`, () => analisar(brand as never, {
        quantidade: 4,
        preferencias: pref,
        forcarNovo: true,
        antecipada: true,
        identificadores: [`prova:qualidade-notas-r8:${nicho}`],
        email: null,
        memoria: { buscar: async () => memoria as never, marcarUsados: async () => undefined },
        midias: {
          carregar: async () => ({ todas: todas as never, contexto: contexto as never }),
          // Sem embedding da foto (não há banco): vale a regra do trilho, como no app sem similaridade.
          escolher: async (posts, ts, enviadas) => new Map([...escolherMidias(posts as never, ts, null, enviadas)].map(([p, m]) => [p, m.id])),
          marcarUsadas: async () => undefined,
        },
      })));
      delete process.env.ANTHROPIC_MODEL_POSTS;
      somarGasto("texto", r.dolares);
      feita = { analise: r.valor, capas: {}, controle };
      writeFileSync(saida, JSON.stringify({ ...feita, nicho, usd: r.dolares, ms: Date.now() - t0 }, null, 1) + "\n");
      console.log(`${nicho}${controle ? " (CONTROLE)" : ""}: ${r.valor.posts.length} posts, ${r.valor.roteiros?.length ?? 0} roteiros, US$ ${r.dolares.toFixed(3)}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }

    // Capa ilustrativa por IA no post com capa que não usou retrato (bastidor fica sem: ali só vale foto real).
    // --sem-capas: só a pauta (a capa vem numa rodada seguinte, por exemplo enquanto a OpenAI está sem crédito).
    if (arg("--sem-capas")) continue;
    for (const p of feita.analise.posts) {
      if (feita.capas[p.id] || p.midia_id || !aceitaFoto(p) || p.template === "bastidor") continue;
      if (!cabe(PASSO_USD.capa)) return;
      try {
        const { valor, dolares } = await medirCusto(() => criarImagemDoPost(
          { post: p, brand: feita!.analise.brand, contexto: { nicho: feita!.analise.nicho, publico: f.publico_alvo, resumo: f.entendimento.negocio } },
          { armazenamento: arm, pasta: `${nicho}` },
        ));
        somarGasto("capas", dolares);
        feita.capas[p.id] = valor.url;
        writeFileSync(saida, JSON.stringify({ ...JSON.parse(readFileSync(saida, "utf8")), capas: feita.capas }, null, 1) + "\n");
        console.log(`${nicho} capa ${p.id}: US$ ${dolares.toFixed(4)}`);
      } catch (e) {
        console.error(`${nicho} capa ${p.id} falhou: ${e instanceof Error ? e.message : "erro"}`);
      }
    }
  }
}

/** Sem API: monta a entrada de cada founder pronto e confere com os schemas do motor e da memória. */
async function checar() {
  const { estiloMemoriaSchema, TIPOS_MEMORIA } = await import("@/lib/memoria/contrato");
  for (const nicho of NICHOS_R8) {
    const arq = path.join(PASTA, `${nicho}.json`);
    if (!existsSync(arq)) continue;
    const f = JSON.parse(readFileSync(arq, "utf8")) as FounderFicticio;
    const problemas: string[] = [];
    try { await montarEntrada(f); } catch (e) { problemas.push(`preferências: ${e instanceof Error ? e.message.slice(0, 200) : "erro"}`); }
    const m = memoriaDoFounder(f);
    if (!estiloMemoriaSchema.safeParse(m.estilo.founder).success) problemas.push("estilo fora do schema");
    const tipos = new Set(f.memoria.map((x) => x.tipo));
    const ruins = f.memoria.filter((x) => !(TIPOS_MEMORIA as readonly string[]).includes(x.tipo)).length;
    if (ruins) problemas.push(`${ruins} itens com tipo desconhecido`);
    const texto = JSON.stringify(f);
    if (/—|–/.test(texto)) problemas.push("travessão");
    if (/gr[aá]tis|gratuit|de gra[cç]a/i.test(texto)) problemas.push("grátis");
    console.log(`${nicho}: ${problemas.length ? problemas.join("; ") : "ok"} (${f.memoria.length} itens, ${tipos.size} tipos, ${f.retratos?.length ?? 0} retratos)`);
  }
}

// ---------- Amostra ----------

async function amostra() {
  const { montarEstoque, FRACAO_CONTROLE } = await import("@/lib/qualidade/notas");
  type Amostra = import("@/lib/qualidade/notas").AmostraNotas;
  type Item = import("@/lib/qualidade/notas").ItemNota;
  type Candidato = import("@/lib/qualidade/notas").Candidato;
  const anterior = JSON.parse(readFileSync(path.join(RAIZ, "data/qualidade/amostra-notas.json"), "utf8")) as Amostra;
  const hash = (s: string, n = 10) => createHash("sha1").update(s).digest("hex").slice(0, n);

  const fortes: Candidato[] = [];
  const controle: Candidato[] = [];
  for (const nicho of NICHOS_R8) {
    const arq = path.join(PAUTAS, `${nicho}.json`);
    if (!existsSync(arq)) continue;
    const j = JSON.parse(readFileSync(arq, "utf8")) as { analise: import("@/lib/types").Analise; capas: Record<string, string>; controle: boolean };
    const a = j.analise;
    const f = JSON.parse(readFileSync(path.join(PASTA, `${nicho}.json`), "utf8")) as FounderFicticio;
    const retratoDe = new Map(midiasDoFounder(f).map((m) => [m.id, `r2:${m.caminho}`]));
    const marca = {
      nome: a.brand.nome, dominio: a.brand.dominio, url: a.brand.url, logo: null, handles: {},
      paleta: { primaria: a.brand.paleta.primaria, secundaria: a.brand.paleta.secundaria, destaque: a.brand.paleta.destaque, fundo: a.brand.paleta.fundo, texto: a.brand.paleta.texto },
      fontes: { titulo: a.brand.fontes?.titulo || "Inter", corpo: a.brand.fontes?.corpo || "Inter" },
    };
    const lista = j.controle ? controle : fortes;
    const fonte = { origem: `qualidade-r8:${nicho}${j.controle ? ":controle" : ""}`, forca: j.controle ? 4 : 7, controle: j.controle };
    for (const p of a.posts) {
      const id = `q-${hash(`${nicho}|${p.id}`)}`;
      const foto = p.midia_id ? retratoDe.get(p.midia_id) : j.capas[p.id];
      const legenda = p.legendas?.[p.rede_principal] || Object.values(p.legendas ?? {}).find(Boolean) || "";
      const item: Item = {
        id, tipo: "post", nicho: a.nicho, marca: a.brand.nome, rede: p.rede_principal, formato: p.formato,
        post: { gancho: p.gancho, slides: p.slides, legenda, hashtags: p.hashtags ?? [] },
        arte: {
          origem: "ia",
          post: {
            id, rede_principal: p.rede_principal, formato: p.formato, template: p.template, gancho: p.gancho.slice(0, 300),
            slides: p.slides.slice(0, 8).map((s) => ({ titulo: s.titulo.slice(0, 300), texto: s.texto.slice(0, 700) })),
            hashtags: (p.hashtags ?? []).slice(0, 12), padrao_inspirador: "", por_que: "", ...(p.destaque ? { destaque: p.destaque.slice(0, 160) } : {}),
          },
          brand: marca,
          ...(foto ? { foto } : {}),
        },
      };
      lista.push({ item, fonte });
    }
    for (const r of a.roteiros ?? []) {
      const id = `q-${hash(`${nicho}|${r.id}`)}`;
      lista.push({
        item: {
          id, tipo: "roteiro", nicho: a.nicho, marca: a.brand.nome, rede: r.rede ?? "instagram", formato: "roteiro",
          roteiro: {
            titulo: r.titulo, duracao_seg: r.duracao_seg, gancho: r.gancho, ...(r.gancho_tela ? { gancho_tela: r.gancho_tela } : {}),
            cenas: r.cenas.map((c) => (c.tela ? { fala: c.fala, tela: c.tela } : { fala: c.fala })), chamada_final: r.chamada_final ?? "",
            legenda: r.legenda ?? "", ...(r.dica_gravacao ? { dica_gravacao: r.dica_gravacao } : {}),
          },
        },
        fonte,
      });
    }
  }

  // Os itens da amostra anterior que o Bruno ainda não avaliou (as notas dele, só leitura).
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const r = await c.from("notas_posts").select("item_id").eq("amostra_versao", anterior.versao);
  if (r.error) throw new Error(`notas_posts: ${r.error.message}`);
  const avaliados = new Set((r.data ?? []).map((x) => (x as { item_id: string }).item_id));
  const antigos = anterior.itens.filter((it) => !avaliados.has(it.id));

  const semente = hash([...fortes, ...controle].map((x) => x.item.id).sort().join(","), 12);
  const novos = montarEstoque(fortes, controle, semente);
  const versao = `r8b-${hash(`${semente}|${antigos.map((x) => x.id).join(",")}`, 8)}`;
  const nova: Amostra = {
    versao,
    criado_em: new Date().toISOString().slice(0, 10),
    descricao:
      `${novos.length} posts e roteiros novos de 25 founders fictícios (um por nicho), no motor do ar, com retratos e capas por IA; ` +
      `~${Math.round(FRACAO_CONTROLE * 100)}% de controle (Haiku 4.5) misturado. Depois, ${antigos.length} itens da amostra ${anterior.versao} ` +
      `ainda sem nota. Montado por scripts/qualidade-notas-r8.ts.`,
    itens: [...novos.map((x) => x.item), ...antigos],
    fontes: { ...Object.fromEntries(novos.map((x) => [x.item.id, x.fonte])), ...Object.fromEntries(antigos.map((it) => [it.id, anterior.fontes[it.id]]).filter(([, f]) => f)) },
  };
  writeFileSync(path.join(RAIZ, "data/qualidade/amostra-notas.json"), JSON.stringify(nova, null, 1) + "\n");
  const comFoto = novos.filter((x) => x.item.arte?.foto).length;
  console.log(`amostra ${versao}: ${novos.length} novos (fortes ${novos.filter((x) => !x.fonte.controle).length}, controle ${novos.filter((x) => x.fonte.controle).length}, ${comFoto} com imagem) + ${antigos.length} antigos sem nota (${avaliados.size} avaliados ficaram fora) = ${nova.itens.length}`);
  console.log(`primeiros 30: ${novos.slice(0, 30).map((x) => (x.fonte.controle ? "C" : x.item.tipo === "roteiro" ? "r" : "p")).join("")}`);
}

const fase = arg("--founders") ? founders : arg("--retratos") ? retratos : arg("--pautas") ? pautas : arg("--amostra") ? amostra : arg("--checar") ? checar : null;
if (!fase) {
  console.error("Use --founders, --retratos, --pautas ou --amostra.");
  process.exit(1);
}
carregarEnv();
fase()
  .then(() => {
    const g = lerGasto();
    console.log(`gasto: texto US$ ${g.texto.toFixed(3)}, retratos US$ ${g.retratos.toFixed(3)}, capas US$ ${g.capas.toFixed(3)}, total US$ ${totalGasto(g).toFixed(3)} de ${TETO_USD}`);
  })
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
