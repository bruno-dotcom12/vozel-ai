/** Prova autorizada 09/10: A original congelado, B reescrita+fidelidade; sem banco/Meta/arte paga. */
import { existsSync, readFileSync, mkdirSync, openSync, closeSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { Orcamento, gravar, ler } from "./r20-amostra-orcamento";
import type { Analise, BrandProfile } from "@/lib/types";
import type { Preferencias } from "@/lib/motor/contrato";

export const PASTA_BANCA = "data/qualidade/r20/banca-09-10";
export const TETO_BANCA = 4.8; // US$0,20 de folga dentro do novo teto US$5; reserva antiga intocada.
export const CHAVES_BANCA = ["FONTE_NATUREZA", "FIDELIDADE_BLOQUEANTE", "PRIMARIA_NA_ARTE", "DECISOES_BRUNO_R20"] as const;
export const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
export function ambienteBanca(braco: "A" | "B") {
  return { ...Object.fromEntries(CHAVES_BANCA.map(k => [k, braco === "B" ? "1" : "0"])), RITMO_POR_FRASE: "0" };
}
export function carregarAmbienteBanca() {
  const arquivo = path.resolve("../social.Ai-1/.env.local");
  if (existsSync(arquivo)) for (const linha of readFileSync(arquivo, "utf8").split("\n")) {
    const m = linha.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  // Nenhum acesso ao banco, nem leitura; somente snapshots e escritores reais.
  for (const k of Object.keys(process.env)) if (k.includes("SUPABASE")) delete process.env[k];
  Object.assign(process.env, { LLM_PROVIDER: "claude", ANTHROPIC_MODEL_POSTS: "claude-sonnet-5-5", ANTHROPIC_EFFORT_POSTS: "low", CUSTOS_IA_DESLIGADO: "1", NOTAS_R19: "1", ALTERNANCIA: "1" });
}
export async function executar(marca: string, pago: boolean) {
  if (!["recallo", "tecer-papel"].includes(marca)) throw Error("Marca fora dos materiais congelados");
  const dir = path.join(PASTA_BANCA, "coordenacao", marca);
  const origem = path.join("data/qualidade/r20/amostra", marca);
  mkdirSync(dir, { recursive: true });
  const trava = path.join(PASTA_BANCA, ".execucao.lock");
  const fd = openSync(trava, "wx", 0o600); writeFileSync(fd, String(process.pid)); closeSync(fd);
  const livro = new Orcamento(PASTA_BANCA, 0, TETO_BANCA);
  try {
    carregarAmbienteBanca(); Object.assign(process.env, ambienteBanca("B"));
    const entradaBytes = readFileSync(path.join(origem, "analise.json"));
    const original = JSON.parse(entradaBytes.toString()).analise as Analise;
    const prefOriginal = ler<Preferencias>(path.join(origem, "preferencias.json"));
    const pesquisaArquivo = path.join(origem, "pesquisa.json");
    const pesquisa = existsSync(pesquisaArquivo) ? ler<{ pesquisa: Preferencias["pesquisa_lote"] }>(pesquisaArquivo).pesquisa : undefined;
    const pref = { ...prefOriginal, ...(pesquisa ? { pesquisa_lote: pesquisa } : {}) };
    const brand = ler<BrandProfile>(path.join(origem, "brand.json"));
    const { extrairNaturezaDaFonte } = await import("@/lib/brand/natureza-fonte");
    // Fixture já congelada na preparação da banca, com proveniência anterior separada da leitura da amostra.
    const fixture = "src/lib/brand/__fixtures__/recallo/e413f98bb9eb.gz";
    const html = marca === "recallo" ? gunzipSync(readFileSync(fixture)).toString("utf8") : null;
    const fonteBrand = { ...brand, ...(html ? { natureza_fontes: extrairNaturezaDaFonte(html, brand.url) } : {}) };
    const { textosDasFontes } = await import("@/lib/motor/checar-numeros");
    const fontes = textosDasFontes(fonteBrand, pref).filter((f): f is string => !!f?.trim());
    const conta = { marca: brand.nome, voz: { tipo: "marca" as const } };
    const snapshot = { textos: fontes, conta };
    const manifest = { marca, analise_sha256: sha(entradaBytes), preferencias_sha256: sha(readFileSync(path.join(origem,"preferencias.json"))), brand_sha256: sha(readFileSync(path.join(origem,"brand.json"))), pesquisa_sha256: existsSync(pesquisaArquivo) ? sha(readFileSync(pesquisaArquivo)) : null, fontes_sha256: sha(JSON.stringify(snapshot)), chaves: { A: ambienteBanca("A"), B: ambienteBanca("B") }, modelo: "claude-sonnet-5-5", esforco: "low", fonte_natureza: html ? { arquivo: fixture, sha256: sha(readFileSync(fixture)), limite: "HTML real anterior da bateria, não identidade byte a byte da leitura da amostra; mesmas fontes congeladas disponíveis para comparação" } : "Contexto manual autorizado sem Meta", fotos: "reutilizadas da amostra; nenhum novo fato visual gerado", teto_novo: 5, freio_operacional: TETO_BANCA, reserva_antiga_usada: 0 };
    if (existsSync(path.join(dir,"manifesto.json")) && JSON.stringify(ler(path.join(dir,"manifesto.json"))) !== JSON.stringify(manifest)) throw Error("Inputs da banca mudaram; não sobrescrever tratamentos congelados");
    gravar(path.join(dir,"manifesto.json"), manifest); gravar(path.join(dir,"fontes.json"), snapshot);
    if (!existsSync(path.join(dir,"A.json"))) gravar(path.join(dir,"A.json"), { analise: original, custo_novo_usd: 0, observacao: "Controle: texto original, com problemas e portões históricos preservados." });
    if (!pago) return;
    if (!process.env.ANTHROPIC_API_KEY) throw Error("Credencial Anthropic ausente; nenhuma substituição");
    livro.instalar(true);
    const { provedorConfigurado } = await import("@/lib/llm");
    const { reescreverPost } = await import("@/lib/motor/ciclo");
    const { conferirFidelidadeFinal } = await import("@/lib/qualidade/fidelidade-final-servidor");
    const { REGRA_NATUREZA } = await import("@/lib/brand/natureza-fonte");
    const llm = provedorConfigurado("posts"); if (!llm) throw Error("Escritor não configurado");
    const posts: Analise["posts"] = [];
    for (const post of original.posts) {
      const arquivo = path.join(dir, `${post.id}-B.json`);
      if (existsSync(arquivo)) { posts.push(ler<{ post: Analise["posts"][number] }>(arquivo).post); continue; }
      const pedido = `Reescreva este post a partir do mesmo contexto e da mesma estratégia congelados abaixo, preservando assunto, público, formato e a técnica desta vaga. Entregue gancho, lâminas e legendas com frases inteiras, usando somente fatos das fontes. Não é apenas revisão de ortografia. Não acrescente número, fala ou resultado. Fotos estão congeladas: preserve as cenas, a ordem e exatamente a quantidade de lâminas, sem inventar cena para caber na foto.\nESTRATÉGIA CONGELADA:\n${JSON.stringify({ estrategia: original.estrategia, estrategia_assunto: post.estrategia_assunto, arquetipo: post.arquetipo, leitor: post.leitor, trilho: post.trilho, chamada_tipo: post.chamada_tipo, viral_origem: post.viral_origem, publico: original.publico, assunto: post.assunto, forma: post.forma, fio_da_historia: post.fio_da_historia, fonte_ideia: post.fonte_ideia, objetivo: post.objetivo, regras_usadas: post.regras_usadas, contexto_empresa: pref.contexto_empresa })}\n${REGRA_NATUREZA}\nFONTES:\n${fontes.join("\n")}`;
      const pedidoArquivo = path.join(dir, `${post.id}-pedido.txt`);
      if (existsSync(pedidoArquivo) && readFileSync(pedidoArquivo,"utf8") !== pedido) throw Error("Pedido congelado mudou; não refazer saída com outro pedido");
      writeFileSync(pedidoArquivo, pedido);
      const arquivoEscrita = path.join(dir, `${post.id}-escrita.json`);
      let escrito = existsSync(arquivoEscrita) ? ler<Analise["posts"][number]>(arquivoEscrita) : null;
      if (!escrito) {
        escrito = await livro.etapa(marca, `reescrita:${post.id}`, () => reescreverPost(llm, post, [{ criterio: "historia", motivo: pedido }], { prazoMs: 240_000 }));
        if (!escrito) throw Error(`Reescrita ${post.id} recusada pelo contrato; resposta paga preservada, não adotar original como B`);
        if (escrito.slides.length !== post.slides.length) { gravar(path.join(dir, `${post.id}-candidato-recusado.json`), escrito); throw Error("Reescrita mudou a quantidade de lâminas congeladas; não adotar fotos por índices diferentes"); }
        escrito = { ...escrito, slides: escrito.slides.map((s, i) => { const { cena: _c, ...semCena } = s; void _c; return { ...semCena, ...(post.slides[i].cena ? { cena: post.slides[i].cena } : {}) }; }) };
        gravar(arquivoEscrita, escrito);
      }
      const final = await livro.etapa(marca, `fidelidade:${post.id}`, () => conferirFidelidadeFinal({ ...original, posts: [escrito!] }, { fontes: snapshot, llm, llmConserto: llm, consertar: true, prazoMs: 240_000, acabar: candidato => { if (candidato.slides.length !== post.slides.length) throw Error("Conserto mudou o mapeamento das fotos congeladas"); return { ...candidato, slides: candidato.slides.map((s, i) => { const { cena: _c, ...semCena } = s; void _c; return { ...semCena, ...(post.slides[i].cena ? { cena: post.slides[i].cena } : {}) }; }) }; } }));
      const tratado = final.posts[0];
      gravar(arquivo, { post: tratado, reescrita_usd: livro.custo(marca, `reescrita:${post.id}`), fidelidade_usd: livro.custo(marca, `fidelidade:${post.id}`), estado: tratado.fidelidade_publicacao?.estado }); posts.push(tratado);
      console.log(`${marca}/${post.id}: B ${tratado.fidelidade_publicacao?.estado}; custo novo comprometido US$ ${livro.total().toFixed(4)}`);
      if (livro.parou) throw Error(livro.parou);
    }
    gravar(path.join(dir,"B.json"), { analise: { ...original, posts, fontes_fidelidade: snapshot }, custo_novo_usd: livro.custo(marca), observacao: "Escrita low com decisões ON e conferência factual; não é vencedor definido por LLM." });
    if (sha(readFileSync(path.join(origem,"analise.json"))) !== manifest.analise_sha256) throw Error("Original sofreu alteração");
  } finally { await livro.aguardar(); livro.restaurar(); unlinkSync(trava); console.log(`Ledger separado ${livro.arquivo()}: US$ ${livro.total().toFixed(4)}`); }
}
if (/r20-banca-09-10\.ts$/.test(process.argv[1] ?? "")) {
  const indiceMarca = process.argv.indexOf("--marca");
  const marca = indiceMarca >= 0 ? process.argv[indiceMarca + 1] : "recallo";
  const pago = process.argv.includes("--gerar");
  if (pago && !process.argv.includes("--liberado")) throw Error("Pago exige --gerar --liberado");
  executar(marca, pago).catch(e => { console.error(e instanceof Error ? e.message : "erro"); process.exitCode = 1; });
}
