// Teste de modelo do ajuste de post, roteiro e arte: Sonnet 5.5 (produção) x Haiku 4.5, nos mesmos 20 pedidos
// (docs/pesquisa/teste-modelo-ajuste.md). Mesmas funções do app; só o modelo muda. Custo no livro custos_ia como prova.
// Saída em .teste-modelos/ajuste/: respostas.json (com custo e tempo), cego/ (A e B sorteados, para o revisor) e
// chave.json (o sorteio, que o revisor não vê).
//   npx tsx --tsconfig tsconfig.json scripts/teste-modelo-ajuste.ts
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";

const PASTA = ".teste-modelos/ajuste";
const TETO_USD = 0.6;

function carregarEnv() {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const existe = (p: string) => stat(p).then(() => true, () => false);
function sorteio(semente: number) {
  let s = semente >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

// Os 10 de 30/09 (pesquisa-sonnet-5-5.md), no primeiro post da Pipefy.
const POST_PIPEFY = [
  "Deixa o gancho mais curto e direto, com no máximo 10 palavras.",
  "Muda o tom para algo mais pessoal, como se eu estivesse contando para um amigo que também tem empresa.",
  "Tira o slide 4 e junta o que ele diz no slide 3.",
  "Troca a chamada final para convidar a pessoa a contar nos comentários qual processo mais trava na empresa dela.",
  "A legenda do LinkedIn está longa demais, corta pela metade sem perder a ideia principal.",
];
const ARTE_PIPEFY = [
  "Muda o fundo da capa para a cor principal da marca.",
  "O título da capa está pequeno, aumenta ele.",
  "Troca o título da capa por: O processo que ninguém desenhou custa caro",
  "Deixa o título da capa alinhado à esquerda.",
  "Coloca uma lâmina no final com a frase Salve para mostrar para o seu time.",
];
// Os 10 novos.
const POST_CORA = [
  "Reescreve o slide 2 em uma frase só.",
  "Coloca a expressão pequena empresa no gancho, sem deixar ele mais longo.",
  "Deixa o tom mais sério, para quem é diretor financeiro.",
];
const ARTE_CORA = [
  "Deixa o título da capa em branco.",
  "Coloca o título da capa todo em letra maiúscula.",
  "Tira a última lâmina.",
];
const ROTEIRO = [
  "Encurta o roteiro para uns 25 segundos.",
  "Troca o gancho por uma pergunta.",
  "Tira a cena 3.",
  "Muda a chamada final para convidar a pessoa a me mandar uma mensagem no direct.",
];

/** O roteiro "Funciona mesmo?" da conta de teste (Método Claro, .teste-video/pauta-video-banca.md). */
const ROTEIRO_TESTE = {
  id: "PoVWGSyg-v1", titulo: "Duvidar se funciona é justo, e você tem 7 dias", rede: "instagram" as const, duracao_seg: 35,
  gancho: "Funciona mesmo? É a dúvida que mais recebo, e é justa.", gancho_tela: "Funciona mesmo?",
  cenas: [
    { fala: "Se você está na menopausa, deve ter visto muita promessa por aí. Desconfiar faz sentido.", tela: "Desconfiar faz sentido" },
    { fala: "Eu não quero que você acredite em mim só porque eu falei.", tela: "Sem fé cega" },
    { fala: "Você olha com calma, e a decisão continua sendo sua." },
  ],
  chamada_final: "Quer ver como funciona? Entra no site do Método Claro e tira sua dúvida.",
  legenda: "Funciona mesmo? Essa é a pergunta que mais chega para mim, e eu acho justo. Olhe com calma antes de decidir.",
  dica_gravacao: "Grave em pé, de frente para uma janela com luz natural, falando devagar como numa conversa com uma amiga.",
};

async function main() {
  carregarEnv();
  const { provedorConfigurado } = await import("@/lib/llm");
  const { medirCusto } = await import("@/lib/llm/medidor");
  const { ajustarPost, ajustarRoteiro } = await import("@/lib/aprendizado/ajuste");
  const { ajustarCena } = await import("@/lib/editor/ajuste");
  const { cenaDoModelo } = await import("@/lib/editor/do-modelo");
  const { demoPorId } = await import("@/lib/engine/demo");
  type Cena = ReturnType<typeof cenaDoModelo>;
  type RoteiroVideo = import("@/lib/motor/contrato").RoteiroVideo;

  const sonnet = provedorConfigurado("posts");
  const haiku = provedorConfigurado("rapido");
  if (!sonnet || !haiku) throw new Error("sem Claude configurado");
  await mkdir(path.join(PASTA, "cego"), { recursive: true });

  const pecas = (id: string) => {
    const a = demoPorId(id);
    if (!a) throw new Error(`demo ${id}`);
    const post = a.posts[0];
    const cena = cenaDoModelo(post, a.brand, post.template ?? "capa-gancho", undefined, null);
    const p = a.brand.paleta;
    const marca = { cores: p ? [p.primaria, p.secundaria, p.destaque, p.fundo, p.texto] : [], fontes: cena.fontes };
    return { post, cena, marca };
  };
  const pipefy = pecas("pipefy");
  const cora = pecas("cora");
  const textosDaCena = (c: Cena) => c.laminas.map((l, i) => ({ lamina: i + 1, fundo: l.fundo, textos: l.camadas.flatMap((x) => (x.tipo === "texto" ? [{ texto: x.texto, tamanho: x.tamanho, alinhamento: x.alinhamento, cor: x.cor }] : [])) }));
  const resumoPost = (p: typeof pipefy.post) => ({ gancho: p.gancho, slides: p.slides, chamada_final: p.chamada_final, legenda_linkedin: p.legendas?.linkedin, legenda_instagram: p.legendas?.instagram });
  const resumoRoteiro = (r: RoteiroVideo) => ({ titulo: r.titulo, duracao_seg: r.duracao_seg, gancho: r.gancho, gancho_tela: r.gancho_tela, cenas: r.cenas, chamada_final: r.chamada_final, legenda: r.legenda });

  const pedidos = [
    ...POST_PIPEFY.map((instrucao) => ({ tipo: "post" as const, peca: "pipefy", instrucao })),
    ...ARTE_PIPEFY.map((instrucao) => ({ tipo: "arte" as const, peca: "pipefy", instrucao })),
    ...POST_CORA.map((instrucao) => ({ tipo: "post" as const, peca: "cora", instrucao })),
    ...ARTE_CORA.map((instrucao) => ({ tipo: "arte" as const, peca: "cora", instrucao })),
    ...ROTEIRO.map((instrucao) => ({ tipo: "roteiro" as const, peca: "metodo-claro", instrucao })),
  ];

  const arq = path.join(PASTA, "respostas.json");
  const respostas: Record<string, unknown>[] = (await existe(arq)) ? JSON.parse(await readFile(arq, "utf8")) : [];
  const gasto = () => respostas.reduce((s, r) => s + Number(r.usd ?? 0), 0);
  const bracos = [{ id: "sonnet", llm: sonnet }, { id: "haiku", llm: haiku }];

  for (const [i, p] of pedidos.entries()) {
    for (const b of bracos) {
      if (respostas.some((r) => r.n === i + 1 && r.braco === b.id)) continue;
      if (gasto() > TETO_USD) { console.log(`teto de US$ ${TETO_USD}`); break; }
      const t0 = Date.now();
      let resultado: unknown = null;
      let erro: string | null = null;
      let usd = 0;
      try {
        const base = p.peca === "cora" ? cora : pipefy;
        const { valor, dolares } = await medirCusto(async () => {
          if (p.tipo === "post") return ajustarPost(structuredClone(base.post), p.instrucao, { llm: b.llm, rapido: haiku, regras: [] });
          if (p.tipo === "arte") return ajustarCena(structuredClone(base.cena), 0, p.instrucao, { llm: b.llm, marca: base.marca, regras: [], midias: [] });
          return ajustarRoteiro(structuredClone(ROTEIRO_TESTE) as RoteiroVideo, p.instrucao, { llm: b.llm, regras: [] });
        });
        usd = dolares;
        const v = valor as { status: string; pergunta?: string; mudancas?: string[]; post?: typeof pipefy.post; cena?: Cena; roteiro?: RoteiroVideo };
        resultado = v.status === "pergunta" ? { pergunta: v.pergunta } : {
          mudancas: v.mudancas,
          peca: p.tipo === "post" ? resumoPost(v.post!) : p.tipo === "arte" ? textosDaCena(v.cena!) : resumoRoteiro(v.roteiro!),
        };
      } catch (e) {
        erro = e instanceof Error ? `${e.name}: ${e.message.slice(0, 200)}` : "erro";
      }
      respostas.push({ n: i + 1, ...p, braco: b.id, ms: Date.now() - t0, usd, erro, resultado });
      await writeFile(arq, JSON.stringify(respostas, null, 2));
      console.log(`${i + 1} ${p.tipo} ${b.id}: ${erro ? `ERRO ${erro}` : "ok"} ${((Date.now() - t0) / 1000).toFixed(1)} s US$ ${usd.toFixed(4)}`);
    }
  }

  // Pacote cego: a peça original, o pedido e A e B sorteados.
  const rand = sorteio(20261002);
  const chave: Record<string, { A: string; B: string }> = {};
  for (const [i, p] of pedidos.entries()) {
    const n = String(i + 1).padStart(2, "0");
    const s = respostas.find((r) => r.n === i + 1 && r.braco === "sonnet");
    const h = respostas.find((r) => r.n === i + 1 && r.braco === "haiku");
    if (!s || !h) continue;
    const aSonnet = rand() < 0.5;
    chave[n] = aSonnet ? { A: "sonnet", B: "haiku" } : { A: "haiku", B: "sonnet" };
    const base = p.peca === "cora" ? cora : pipefy;
    const original = p.tipo === "post" ? resumoPost(base.post) : p.tipo === "arte" ? textosDaCena(base.cena) : resumoRoteiro(ROTEIRO_TESTE as RoteiroVideo);
    const lado = (r: Record<string, unknown>) => (r.erro ? { erro: "não respondeu" } : r.resultado);
    await writeFile(path.join(PASTA, "cego", `${n}.json`), JSON.stringify({
      tipo: p.tipo, pedido: p.instrucao, original, A: lado(aSonnet ? s : h), B: lado(aSonnet ? h : s),
    }, null, 2));
  }
  await writeFile(path.join(PASTA, "chave.json"), JSON.stringify(chave, null, 2));
  console.log(`\nTotal US$ ${gasto().toFixed(4)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
