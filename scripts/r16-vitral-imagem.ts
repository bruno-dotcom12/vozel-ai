// Rodada 16, Fase 2 (Vitral, docs/rodada-16/pedido-fase2-vitral.md, itens 1 e 2). Teto da Vitral: US$ 0,45 (o Bruno
// subiu de 0,30 para as 4 cenas com a capa em medium, como em produção, depois de a calibração custar US$ 0,17).
//
//   npx tsx --tsconfig tsconfig.json scripts/r16-vitral-imagem.ts --calibrar
//       As fotos da amostra r15c pela conferência de antes (sem o texto da lâmina) e pela nova (com o texto e a cena),
//       no Gemini Flash como em produção (IMAGEM_CONFERIR=gemini). Saída: data/qualidade/r16/gente-na-foto/calibragem.json.
//   npx tsx --tsconfig tsconfig.json scripts/r16-vitral-imagem.ts --gente
//       Item 1: cenas reais da r15c que pedem gente, geradas pelo caminho de produção (criarImagensDoPost, gente
//       anônima no automático) e conferidas como em produção. Saída: data/qualidade/r16/gente-na-foto/.
//   npx tsx --tsconfig tsconfig.json scripts/r16-vitral-imagem.ts --folha
//       Sem IA: a folha de contato (folha-contato.png) com o que passou e o que a conferência recusou.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR16, conferirTetoR16, gastoR16 } from "./r16-gasto";
import { carregarEnv } from "./r13-auditoria-cadeia";

const RAIZ = process.cwd();
const R15C = path.join(RAIZ, "data/qualidade/r15c/amostra");
const SAIDA = path.join(RAIZ, "data/qualidade/r16/gente-na-foto");
const TETO = 0.45;
const tem = (f: string) => process.argv.includes(f);

/** O sistema da conferência com gente ANTES da R16 (r15-arte 822fdee), para comparar. */
const SISTEMA_ANTES = `Você confere imagens que vão virar lâmina de post de uma marca. Responda só com JSON: {"ok": true, "motivo": ""}.
"ok" é false se a imagem tiver qualquer letra, palavra, número, logotipo, marca d'água ou tela com interface legível, ou se mostrar uma criança. Também é false se a foto tiver cara de estúdio ou de banco de imagem (pessoa posando para a câmera, retrato posado, sorriso de propaganda, fundo de estúdio) ou cara forte de IA (pele de plástico, rosto ou mãos deformados, dedos a mais). Texto borrado ou falso também conta. Em "motivo", diga em poucas palavras o que achou.
Não reprova: gente adulta com o rosto natural (de frente, de lado, de costas, em movimento), animal, mãos e símbolo gráfico simples sem letras (seta, ponto de exclamação, ícone, forma). Na dúvida que não seja texto, logo, tela legível, criança, pose de estúdio ou cara forte de IA, aprove.
Caso contrário, "ok" é true e "motivo" fica vazio.`;

interface Slide { titulo?: string; texto?: string; cena?: string }
interface PostR15c { id: string; gancho: string; slides: Slide[]; direcao_capa?: { cena?: string } }

/** As fotos da r15c com o texto da lâmina e a cena gravada (quando o escritor gravou). */
function fotosDaR15c() {
  const pautas = path.join(R15C, "pautas");
  const out: { vaga: string; i: number; arquivo: string; slide: Slide | undefined; cena: string; gancho: string }[] = [];
  for (const arq of ["fintech-vaga4", "ecommerce-dtc-vaga7", "psicologia-vaga11", "pets-vaga15", "imobiliario", "saas-b2b", "fintech-vaga3"]) {
    const p = JSON.parse(readFileSync(path.join(pautas, `${arq}.json`), "utf8")) as { analise: { posts: PostR15c[] }; fotosLaminas?: Record<string, Record<string, string>> };
    for (const [id, fotos] of Object.entries(p.fotosLaminas ?? {})) {
      const post = p.analise.posts.find((x) => x.id === id);
      if (!post) continue;
      for (const [k, origem] of Object.entries(fotos)) {
        const i = Number(k);
        const arquivo = origem.replace(/^.*\/data\/qualidade\/r15c\//, path.join(RAIZ, "data/qualidade/r15c") + "/");
        if (!existsSync(arquivo)) continue;
        const s = post.slides[i];
        out.push({ vaga: arq, i, arquivo, slide: s, cena: (i === 0 ? post.direcao_capa?.cena : s?.cena) ?? "", gancho: post.gancho });
      }
    }
  }
  return out;
}

async function calibrar() {
  const { GeminiLLM } = await import("@/lib/llm");
  const { extrairJson } = await import("@/lib/engine/schema");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { conferidorDaCapa, conferirImagem, recusaVale } = await import("@/lib/imagem/conferir");
  const { laminaParaConferir } = await import("@/lib/imagem");
  const sharp = (await import("sharp")).default;
  const fotos = fotosDaR15c();
  console.log(`${fotos.length} fotos da r15c`);
  conferirTetoR16("vitral", TETO, fotos.length * 2 * 0.002);
  const env = { ...process.env, IMAGEM_CONFERIR: "gemini" };
  const novo = conferidorDaCapa(env, null)!;
  const antes = new GeminiLLM(process.env.GEMINI_API_KEY!.trim(), "gemini-3.8-flash");
  const linhas = [];
  let gasto = 0;
  for (const f of fotos) {
    const bytes = await sharp(f.arquivo).resize(1024, 1024, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const lamina = laminaParaConferir(f.slide, f.cena, f.gancho);
    const a = await medirCusto(async () => {
      const txt = await antes.gerarComAnexos(SISTEMA_ANTES, "Confira esta imagem.", [{ mime: "image/jpeg", dadosBase64: bytes.toString("base64") }], { temperatura: 0 });
      const j = extrairJson(txt) as { ok?: boolean; motivo?: string };
      return { ok: j.ok !== false || !recusaVale(j.motivo ?? "", true), motivo: j.motivo ?? "" };
    });
    const n = await medirCusto(() => conferirImagem(bytes, novo, { comGente: true, lamina }));
    gasto += a.dolares + n.dolares;
    const linha = { vaga: f.vaga, lamina: f.i + 1, arquivo: path.relative(RAIZ, f.arquivo), texto: lamina.texto, cena_gravada: !!f.cena, antes: a.valor, agora: n.valor };
    linhas.push(linha);
    console.log(`${f.vaga} l${f.i + 1}: antes ${a.valor.ok ? "passa" : `recusa (${a.valor.motivo})`} | agora ${n.valor.ok ? "passa" : `recusa ${n.valor.defeito ?? ""} (${n.valor.motivo})`}`);
  }
  anotarR16("vitral:calibrar-conferencia", "gemini", "gemini-3.8-flash", gasto);
  mkdirSync(SAIDA, { recursive: true });
  writeFileSync(path.join(SAIDA, "calibragem.json"), JSON.stringify({ em: new Date().toISOString(), dolares: gasto, fotos: linhas }, null, 1));
  console.log(`US$ ${gasto.toFixed(4)}; Vitral soma US$ ${gastoR16("vitral").toFixed(3)}`);
}

/** Segunda volta, só a conferência nova (critério afinado), nas fotos em que a primeira errou ou acertou de leve. */
async function recalibrar() {
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { conferidorDaCapa, conferirImagem } = await import("@/lib/imagem/conferir");
  const { laminaParaConferir } = await import("@/lib/imagem");
  const sharp = (await import("sharp")).default;
  const QUAIS = ["pets-vaga15 3", "psicologia-vaga11 5", "psicologia-vaga11 2", "fintech-vaga3 5", "fintech-vaga4 1", "saas-b2b 2"];
  const fotos = fotosDaR15c().filter((f) => QUAIS.includes(`${f.vaga} ${f.i + 1}`));
  conferirTetoR16("vitral", TETO, fotos.length * 0.004);
  const novo = conferidorDaCapa({ ...process.env, IMAGEM_CONFERIR: "gemini" }, null)!;
  const linhas = [];
  let gasto = 0;
  for (const f of fotos) {
    const bytes = await sharp(f.arquivo).resize(1024, 1024, { fit: "inside" }).jpeg({ quality: 85 }).toBuffer();
    const lamina = laminaParaConferir(f.slide, f.cena, f.gancho);
    const n = await medirCusto(() => conferirImagem(bytes, novo, { comGente: true, lamina }));
    gasto += n.dolares;
    linhas.push({ vaga: f.vaga, lamina: f.i + 1, arquivo: path.relative(RAIZ, f.arquivo), texto: lamina.texto, agora: n.valor });
    console.log(`${f.vaga} l${f.i + 1}: ${n.valor.ok ? "passa" : `recusa ${n.valor.defeito ?? ""} (${n.valor.motivo})`}`);
  }
  anotarR16("vitral:recalibrar-conferencia", "gemini", "gemini-3.8-flash", gasto);
  writeFileSync(path.join(SAIDA, "calibragem-2.json"), JSON.stringify({ em: new Date().toISOString(), dolares: gasto, fotos: linhas }, null, 1));
  console.log(`US$ ${gasto.toFixed(4)}; Vitral soma US$ ${gastoR16("vitral").toFixed(3)}`);
}

/**
 * Item 1: a capa da fintech (o Bruno: «melhoraria principalmente a foto inicial com alguma pessoa [...] algo mais
 * apelativo») e três lâminas do mesmo post que contam gente (4 cenas). As cenas gravadas na r15c eram todas "mãos paradas" (a regra
 * sem rosto de antes): saem, e o escritor de cenas de produção (Sonnet) escreve de novo com a regra nova de gente. Imagens
 * pelo gpt-image-2, conferência pelo Gemini como em produção; a recusada também é guardada, para a folha.
 */
async function gente() {
  const { criarImagensDoPost } = await import("@/lib/imagem");
  const { conferidorDaCapa } = await import("@/lib/imagem/conferir");
  const { gerarImagemOpenAI } = await import("@/lib/imagem/openai");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { createHash } = await import("node:crypto");
  const teto = Number(process.argv[process.argv.indexOf("--teto") + 1]) || TETO;
  const qualidadeCapa = tem("--capa-low") ? "low" : "medium";
  conferirTetoR16("vitral", teto, 0.18);
  const pauta = JSON.parse(readFileSync(path.join(R15C, "pautas/fintech-vaga4.json"), "utf8")) as { analise: { posts: (PostR15c & Record<string, unknown>)[]; brand: never; nicho: string } };
  const original = pauta.analise.posts.find((x) => x.id === "bRiOp8Ue-p1")!;
  const slides = [0, 1, 2, 3, original.slides.length - 1].map((k) => {
    const s = { ...original.slides[k] };
    delete s.cena;
    return s;
  });
  const post = { ...original, id: "r16-gente-fintech", slides, direcao_capa: undefined, fotos_laminas: undefined };
  const pasta = path.join(SAIDA, "imagens");
  mkdirSync(pasta, { recursive: true });
  const arm = {
    urlPublica: (c: string) => `local:${path.join(pasta, c)}`,
    existe: async (c: string) => existsSync(path.join(pasta, c)),
    subir: async (c: string, bytes: Buffer) => {
      mkdirSync(path.dirname(path.join(pasta, c)), { recursive: true });
      writeFileSync(path.join(pasta, c), bytes);
    },
  };
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 16);
  // Cada imagem gerada fica guardada (a recusada também) com o prompt; cada conferência, com o veredito.
  const geradas: { arquivo: string; prompt: string; hash: string }[] = [];
  const vereditos: { hash: string; pedido: string; resposta: string }[] = [];
  const openai: typeof gerarImagemOpenAI = async (prompt, o) => {
    const img = await gerarImagemOpenAI(prompt, o);
    const hash = sha(img.bytes);
    const arquivo = path.join(pasta, `gerada-${geradas.length + 1}-${hash}.jpg`);
    writeFileSync(arquivo, img.bytes);
    geradas.push({ arquivo: path.relative(RAIZ, arquivo), prompt, hash });
    return img;
  };
  const base = conferidorDaCapa({ ...process.env, IMAGEM_CONFERIR: "gemini" })!;
  const conferidor = {
    ...base,
    gerarComAnexos: async (s: string, pedido: string, anexos: import("@/lib/llm/anexos").AnexoLLM[], op?: { temperatura?: number }) => {
      const resposta = await base.gerarComAnexos!(s, pedido, anexos, op);
      vereditos.push({ hash: sha(Buffer.from(anexos[0].dadosBase64, "base64")), pedido, resposta });
      return resposta;
    },
  };
  const { valor, dolares } = await medirCusto(() =>
    criarImagensDoPost(
      { post: post as never, brand: pauta.analise.brand, contexto: { nicho: pauta.analise.nicho }, gente: {} },
      { armazenamento: arm as never, pasta: "fintech", maxInternas: 3, conferidor: conferidor as never, config: { provedor: "openai", referencia: false, qualidadeCapa }, geradores: { openai } },
    ),
  );
  anotarR16("vitral:gente-na-foto:fintech", "openai+anthropic+gemini", "gpt-image-2 + claude-sonnet-5-5 + gemini-3.8-flash", dolares);
  const resultado = {
    em: new Date().toISOString(),
    dolares,
    qualidadeCapa,
    slides: slides.map((s, i) => ({ i, titulo: s.titulo, texto: s.texto })),
    fotos_laminas: Object.fromEntries(Object.entries(valor.fotos_laminas).map(([k, v]) => [k, path.relative(RAIZ, v.replace(/^local:/, ""))])),
    capaRecusada: !!valor.capaRecusada,
    geradas: geradas.map((g) => ({ ...g, conferencia: vereditos.filter((v) => v.hash === g.hash).map((v) => ({ pedido: v.pedido, resposta: v.resposta })) })),
  };
  writeFileSync(path.join(SAIDA, "gente-fintech.json"), JSON.stringify(resultado, null, 1));
  for (const g of resultado.geradas) console.log(`${g.arquivo}: ${g.conferencia.map((c) => c.resposta.replace(/\s+/g, " ")).join(" / ") || "sem conferência"}`);
  console.log(`US$ ${dolares.toFixed(4)}; Vitral soma US$ ${gastoR16("vitral").toFixed(3)}`);
}

/**
 * As cenas do escritor de produção (Sonnet) para o post do item 1, sem gerar imagem: quantas passam pelo filtro de cena
 * (lerCenas). Na primeira volta, as 4 caíram (celular, planilha e "not posing"), e a imagem saiu pela cena de reserva.
 * Saída: cenas-sonnet.json (a primeira volta) ou cenas-sonnet-2.json (--depois).
 */
async function cenas() {
  conferirTetoR16("vitral", TETO, 0.03);
  const { SISTEMA_DIRECAO_DNA, montarPedidoCenas, lerCenas, planoSemDna } = await import("@/lib/imagem/dna");
  const { provedorDaDirecao, objetosComTexto } = await import("@/lib/imagem/direcao");
  const { problemasDeCena, lerCenaEstruturada, cenaDosCampos } = await import("@/lib/imagem/cena");
  const { extrairJson } = await import("@/lib/engine/schema");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const pauta = JSON.parse(readFileSync(path.join(R15C, "pautas/fintech-vaga4.json"), "utf8"));
  const original = pauta.analise.posts.find((x: { id: string }) => x.id === "bRiOp8Ue-p1");
  const slides = [0, 1, 2, 3, original.slides.length - 1].map((k: number) => {
    const s = { ...original.slides[k] };
    delete s.cena;
    return s;
  });
  const post = { ...original, id: "r16-gente-fintech", slides, direcao_capa: undefined };
  const itens = planoSemDna(post, {}, 3)!.itens.filter((x) => x.fonte === "gerar") as never[];
  const e = { post, brand: pauta.analise.brand, contexto: { nicho: pauta.analise.nicho } } as never;
  const { valor: txt, dolares } = await medirCusto(() => provedorDaDirecao()!.gerar(SISTEMA_DIRECAO_DNA, montarPedidoCenas(e, itens)));
  anotarR16("vitral:gente-na-foto:cenas", "anthropic", "claude-sonnet-5-5", dolares);
  const j = extrairJson(txt) as { cenas?: unknown[] };
  const lidas = (j.cenas ?? []).map((c) => {
    const p = lerCenaEstruturada(c);
    const cena = p ? cenaDosCampos(p) : "";
    return { i: (c as { i: number }).i, cena, problemas: problemasDeCena(cena), comTexto: objetosComTexto(cena) };
  });
  const aceitas = [...lerCenas(txt).keys()];
  writeFileSync(path.join(SAIDA, tem("--depois") ? "cenas-sonnet-2.json" : "cenas-sonnet.json"), JSON.stringify({ dolares, cruas: j.cenas, lidas, aceitas }, null, 1));
  for (const l of lidas) console.log(`l${l.i + 1}: ${aceitas.includes(l.i) ? "aceita" : `descartada (${[...l.problemas, ...l.comTexto].join(", ")})`} | ${l.cena.slice(0, 160)}`);
  console.log(`US$ ${dolares.toFixed(4)}; Vitral soma US$ ${gastoR16("vitral").toFixed(3)}`);
}

/** Sem IA: a folha de contato do item 1 (as 4 cenas com gente) e do item 2 (antes x agora onde as duas discordam). */
async function folha() {
  const sharp = (await import("sharp")).default;
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const quebrar = (t: string, n: number) => {
    const out: string[] = [];
    let linha = "";
    for (const w of t.replace(/\s+/g, " ").split(" ")) {
      if ((linha + " " + w).trim().length > n) {
        out.push(linha.trim());
        linha = w;
      } else linha += " " + w;
    }
    if (linha.trim()) out.push(linha.trim());
    return out;
  };
  const W = 340;
  const H = 425;
  const LEGENDA = 190;
  const tile = async (arquivo: string, linhas: { t: string; cor?: string; negrito?: boolean }[]) => {
    const img = await sharp(path.join(RAIZ, arquivo)).resize(W, H, { fit: "cover" }).toBuffer();
    let y = H + 24;
    const textos = linhas.flatMap((l) => quebrar(l.t, 44).map((q) => ({ ...l, t: q })));
    const svg = `<svg width="${W}" height="${H + LEGENDA}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#fff"/>${textos
      .slice(0, 8)
      .map((l) => `<text x="10" y="${(y += 20) - 20}" font-family="Helvetica, Arial" font-size="14" fill="${l.cor ?? "#222"}"${l.negrito ? ' font-weight="bold"' : ""}>${esc(l.t)}</text>`)
      .join("")}</svg>`;
    return sharp(Buffer.from(svg)).composite([{ input: img, top: 0, left: 0 }]).png().toBuffer();
  };
  const titulo = async (t: string, largura: number) =>
    sharp(Buffer.from(`<svg width="${largura}" height="56" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#f2f2f2"/><text x="14" y="36" font-family="Helvetica, Arial" font-size="22" font-weight="bold" fill="#111">${esc(t)}</text></svg>`)).png().toBuffer();
  const VERDE = "#1b7a3a";
  const VERMELHO = "#b42318";

  const gente = JSON.parse(readFileSync(path.join(SAIDA, "gente-fintech.json"), "utf8")) as { slides: { i: number; titulo: string; texto: string }[]; fotos_laminas: Record<string, string>; geradas: { arquivo: string; prompt: string; conferencia: { resposta: string }[] }[] };
  const linha1 = [];
  for (const [k, arq] of Object.entries(gente.fotos_laminas)) {
    const s = gente.slides[Number(k)];
    const g = gente.geradas.find((x) => readFileSync(path.join(RAIZ, x.arquivo)).equals(readFileSync(path.join(RAIZ, arq))));
    const ok = g?.conferencia.every((c) => /"ok":\s*true/.test(c.resposta)) ?? true;
    linha1.push(await tile(arq, [{ t: `Lâmina ${Number(k) + 1}${k === "0" ? " (capa)" : ""}`, negrito: true }, { t: [s.titulo, s.texto].filter(Boolean).join(". ") }, { t: ok ? "Conferência: passou" : "Conferência: recusou", cor: ok ? VERDE : VERMELHO, negrito: true }]));
  }
  const cal = JSON.parse(readFileSync(path.join(SAIDA, "calibragem.json"), "utf8")) as { fotos: { vaga: string; lamina: number; arquivo: string; texto: string; antes: { ok: boolean; motivo: string }; agora: { ok: boolean; motivo: string; defeito?: string } }[] };
  const cal2 = existsSync(path.join(SAIDA, "calibragem-2.json")) ? (JSON.parse(readFileSync(path.join(SAIDA, "calibragem-2.json"), "utf8")) as { fotos: { vaga: string; lamina: number; agora: { ok: boolean; motivo: string; defeito?: string } }[] }).fotos : [];
  // A segunda volta (critério afinado) vale onde rodou; nas outras, o veredito é o da primeira redação, e a legenda diz.
  const final = cal.fotos.map((f) => {
    const v2 = cal2.find((x) => x.vaga === f.vaga && x.lamina === f.lamina)?.agora;
    return { ...f, agora: v2 ?? f.agora, primeiraRedacao: !v2 };
  });
  const diferentes = final.filter((f) => f.antes.ok !== f.agora.ok);
  const verdito = (v: { ok: boolean; motivo: string; defeito?: string }) => (v.ok ? "passa" : `recusa${v.defeito ? ` (${v.defeito === "cena" ? "cena" : "cara de IA"})` : ""}: ${v.motivo}`);
  const linha2 = [];
  for (const f of diferentes) {
    linha2.push(await tile(f.arquivo, [{ t: `${f.vaga}, lâmina ${f.lamina}`, negrito: true }, { t: f.texto.slice(0, 120) }, { t: `Antes: ${verdito(f.antes)}`, cor: f.antes.ok ? VERDE : VERMELHO }, { t: `Agora${f.primeiraRedacao ? " (1ª redação do critério)" : ""}: ${verdito(f.agora)}`, cor: f.agora.ok ? VERDE : VERMELHO, negrito: true }]));
  }
  const porLinha = 4;
  const largura = W * porLinha;
  const blocos: { input: Buffer; top: number; left: number }[] = [];
  let y = 0;
  const secao = async (t: string, tiles: Buffer[]) => {
    blocos.push({ input: await titulo(t, largura), top: y, left: 0 });
    y += 56;
    tiles.forEach((b, k) => blocos.push({ input: b, top: y + Math.floor(k / porLinha) * (H + LEGENDA), left: (k % porLinha) * W }));
    y += Math.ceil(tiles.length / porLinha) * (H + LEGENDA);
  };
  await secao("Item 1: gente na foto (fintech, capa e lâminas; cenas de produção, conferência do Gemini)", linha1);
  await secao(`Item 2: conferência antes x agora nas fotos da r15c (${diferentes.length} de ${final.length} mudaram)`, linha2);
  const out = path.join(SAIDA, "folha-contato.png");
  await sharp({ create: { width: largura, height: y, channels: 3, background: "#ffffff" } }).composite(blocos).png().toFile(out);
  console.log(`${path.relative(RAIZ, out)}: ${linha1.length} + ${linha2.length} fotos`);
}

async function main() {
  carregarEnv();
  if (tem("--calibrar")) return calibrar();
  if (tem("--recalibrar")) return recalibrar();
  if (tem("--gente")) return gente();
  if (tem("--cenas")) return cenas();
  if (tem("--folha")) return folha();
  console.log("Use --calibrar, --gente ou --folha.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
