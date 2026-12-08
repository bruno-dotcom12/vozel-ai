// Rodada 17: scripts/r17-subir-regras.ts leva ao banco de produção as regras LIGADAS do armazém local
// (data/regras-motor/regras.json), pelas funções criar_regra_motor e mudar_regra_motor. Aqui o núcleo (src/lib/regras-motor/subir.ts)
// roda contra um Supabase de mentira que repete as regras da migração 202610070220: as chaves que cada função aceita, a
// regra "só a proposta não tem decisão", a data de ligação só em ligada ou desligada e o compare-and-set. Nenhuma chamada paga
// e nenhum banco de verdade.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RegraMotor } from "@/lib/regras-motor/contrato";
import { armazemDoArquivo, armazemDoBanco } from "@/lib/regras-motor/repositorio";
import { aplicarSubida, planejarSubida, textoDoPlano } from "@/lib/regras-motor/subir";
import { novaRegra, propostaExemplo, provaQueLiga } from "./r17-regras-fabrica";

// ---------- O banco de mentira: a migração 202610070220 ----------

const CHAVES_DE_CRIAR = ["id", "principio", "pergunta", "alcance", "origem", "proposta", "sob_medida", "validacao", "criada_em"];
const CHAVES_DE_MUDAR = ["estado", "principio", "pergunta", "sob_medida", "validacao", "prova", "comentario_bruno", "decidida_em", "ligada_em"];
type Linha = Record<string, unknown>;

function bancoDeMentira(inicial: Linha[] = []) {
  const linhas = new Map<string, Linha>(inicial.map((l) => [String(l.id), l]));
  const chamadas: { rpc: string; args: Record<string, unknown> }[] = [];
  const estado = { falharAoMudar: false, semTabela: false, mexerNoCampo: null as null | ((l: Linha) => Linha) };
  const confere = (l: Linha) => {
    if (l.estado !== "proposta" && !l.decidida_em) throw Object.assign(new Error("check estado/decidida_em"), { code: "23514" });
    if (l.ligada_em && !["ligada", "desligada"].includes(String(l.estado))) throw Object.assign(new Error("check ligada_em"), { code: "23514" });
  };
  const client = {
    from: (tabela: string) => {
      if (tabela !== "regras_motor") throw new Error(`tabela inesperada: ${tabela}`);
      return {
        select: () => ({
          eq: (_c: string, id: string) => ({
            maybeSingle: async () => (estado.semTabela ? { data: null, error: { code: "42P01", message: "relation does not exist" } } : { data: linhas.get(id) ?? null, error: null }),
          }),
        }),
      };
    },
    rpc: async (nome: string, args: Record<string, unknown>) => {
      chamadas.push({ rpc: nome, args });
      if (estado.semTabela) return { data: null, error: { code: "PGRST202", message: "function not found" } };
      if (nome === "criar_regra_motor") {
        const p = args.p_regra as Linha;
        const fora = Object.keys(p).filter((k) => !CHAVES_DE_CRIAR.includes(k));
        if (fora.length) return { data: null, error: { code: "22023", message: `invalid motor rule (${fora.join(",")})` } };
        if (linhas.has(String(p.id))) return { data: null, error: { code: "23505", message: "duplicate key" } };
        const linha: Linha = {
          id: p.id, estado: "proposta", principio: p.principio, pergunta: p.pergunta ?? null, alcance: p.alcance, origem: p.origem, proposta: p.proposta,
          sob_medida: p.sob_medida, validacao: p.validacao ?? null, prova: null, comentario_bruno: null, criada_em: p.criada_em, decidida_em: null, ligada_em: null,
        };
        linhas.set(String(p.id), linha);
        return { data: linha, error: null };
      }
      if (nome === "mudar_regra_motor") {
        if (estado.falharAoMudar) return { data: null, error: { code: "08006", message: "connection failure" } };
        const campos = args.p_campos as Linha;
        const fora = Object.keys(campos).filter((k) => !CHAVES_DE_MUDAR.includes(k));
        if (fora.length) return { data: null, error: { code: "22023", message: `invalid motor rule change (${fora.join(",")})` } };
        const atual = linhas.get(String(args.p_id));
        if (!atual) return { data: { status: "nao_achou" }, error: null };
        if (!(args.p_de as string[]).includes(String(atual.estado))) return { data: { status: "estado_mudou", regra: atual }, error: null };
        let nova: Linha = { ...atual, ...campos };
        try {
          confere(nova);
        } catch (e) {
          return { data: null, error: e as Error };
        }
        if (estado.mexerNoCampo) nova = estado.mexerNoCampo(nova);
        linhas.set(String(args.p_id), nova);
        return { data: { status: "ok", regra: nova }, error: null };
      }
      return { data: null, error: { code: "42883", message: "unknown function" } };
    },
  };
  return { banco: armazemDoBanco(client as unknown as SupabaseClient), linhas, chamadas, estado };
}

// ---------- O armazém local ----------

let pasta: string;
let arquivo: string;
beforeEach(() => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "subir-regras-"));
  arquivo = path.join(pasta, "regras.json");
});
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

const ligada = (extra: Partial<RegraMotor> = {}) =>
  novaRegra({
    estado: "ligada",
    pergunta: { texto: "Quem lê só o post entende o termo central e o prejuízo de ignorá-lo?", criterio: "historia", ruim_se_sim: false },
    comentario_bruno: "Aprovada pelo Bruno no chat em 07/10",
    decidida_em: "2026-10-07T12:26:49.114Z",
    ligada_em: "2026-10-07T12:28:11.733Z",
    prova: provaQueLiga,
    validacao: { duplicata_de: null, conflitos: [], pergunta_no_gabarito: { acertos: 11, total: 15 }, quebra_aprovados: [], falso_positivo_acervo: null, parecer: "seguir", motivo: "Nenhuma das regras parecidas diz o mesmo.", custo_usd: 0.05, extra: { origem_do_teste: "motor" } },
    ...extra,
  });
const guardar = (regras: RegraMotor[]) => writeFileSync(arquivo, JSON.stringify({ versao: 1, regras }, null, 1) + "\n");
const local = () => armazemDoArquivo(arquivo);
const CAMPOS = ["id", "estado", "principio", "pergunta", "alcance", "origem", "proposta", "sob_medida", "validacao", "prova", "comentario_bruno", "criada_em", "decidida_em", "ligada_em"] as const;

describe("planejarSubida: o que o script faria (seco por padrão)", () => {
  it("só as regras ligadas do arquivo entram; proposta, aprovada, recusada, reprovada e desligada ficam de fora", async () => {
    const a = ligada();
    guardar([a, novaRegra({ estado: "proposta" }), novaRegra({ estado: "aprovada", decidida_em: "2026-10-07T10:00:00.000Z" }), novaRegra({ estado: "recusada", decidida_em: "2026-10-07T10:00:00.000Z" }), novaRegra({ estado: "desligada", decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" })]);
    const { banco, chamadas } = bancoDeMentira();
    const plano = await planejarSubida(local(), banco);
    expect(plano.acoes.map((x) => [x.acao, x.regra.id])).toEqual([["criar", a.id]]);
    expect(plano.ligadasNoArquivo).toBe(1);
    expect(chamadas).toEqual([]); // o seco só lê
  });

  it("sem chaves do banco o plano sai sem consultar (tudo 'criar') e diz que o banco não foi consultado", async () => {
    const a = ligada();
    guardar([a]);
    const plano = await planejarSubida(local(), null);
    expect(plano.consultouOBanco).toBe(false);
    expect(plano.acoes.map((x) => x.acao)).toEqual(["criar"]);
    expect(textoDoPlano(plano, false)).toMatch(/não consultei o banco/i);
  });

  it("o id que já está no banco é pulado, em qualquer estado menos 'proposta'; em 'proposta' (rodada interrompida) é completado", async () => {
    const [jaLigada, jaDesligada, meioFeita, nova] = [ligada(), ligada(), ligada(), ligada()];
    guardar([jaLigada, jaDesligada, meioFeita, nova]);
    const noBanco = (r: RegraMotor, estado: string, extra: Linha = {}): Linha => ({ ...r, estado, ...extra });
    const { banco } = bancoDeMentira([
      noBanco(jaLigada, "ligada"),
      noBanco(jaDesligada, "desligada", { ligada_em: "2026-10-07T12:00:00.000Z" }),
      noBanco(meioFeita, "proposta", { prova: null, comentario_bruno: null, decidida_em: null, ligada_em: null }),
    ]);
    const plano = await planejarSubida(local(), banco);
    const por = Object.fromEntries(plano.acoes.map((x) => [x.regra.id, x.acao]));
    expect(por).toEqual({ [jaLigada.id]: "pular", [jaDesligada.id]: "pular", [meioFeita.id]: "completar", [nova.id]: "criar" });
  });

  it("regra grande demais para uma coluna (o banco recusaria) é barrada no plano, com a coluna e o limite", async () => {
    const grande = ligada({ origem: Array.from({ length: 400 }, (_, i) => ({ nota_id: `n${i}`, post_id: "p", frase: "x".repeat(150), amostra: "a" })) });
    guardar([grande]);
    const plano = await planejarSubida(local(), null);
    expect(plano.acoes[0].acao).toBe("barrar");
    expect(textoDoPlano(plano, false)).toMatch(/origem.*60000/);
  });

  it("o texto do plano diz o que faria, regra por regra, e o comando exato para gravar", async () => {
    const a = ligada();
    guardar([a]);
    const { banco } = bancoDeMentira();
    const texto = textoDoPlano(await planejarSubida(local(), banco), false);
    expect(texto).toContain(a.id);
    expect(texto).toMatch(/criaria[\s\S]*proposta[\s\S]*ligaria/i);
    expect(texto).toContain("npx tsx --env-file=.env.local scripts/r17-subir-regras.ts --aplicar");
    expect(texto).toMatch(/seco|nada foi gravado/i);
    expect(texto).not.toMatch(/—|–/);
  });
});

describe("aplicarSubida: grava no banco pelas duas funções e confere o que ficou", () => {
  it("cria na proposta e liga: o banco fica com todos os campos da regra do arquivo", async () => {
    const a = ligada();
    guardar([a]);
    const { banco, linhas, chamadas } = bancoDeMentira();
    const resultados = await aplicarSubida(banco, await planejarSubida(local(), banco));
    expect(resultados).toEqual([expect.objectContaining({ id: a.id, ok: true, acao: "criar" })]);
    expect(chamadas.map((c) => c.rpc)).toEqual(["criar_regra_motor", "mudar_regra_motor"]);
    expect(chamadas[1].args).toMatchObject({ p_id: a.id, p_de: ["proposta"] });
    const guardada = await banco.obter(a.id);
    for (const campo of CAMPOS) expect(guardada?.[campo], campo).toEqual(a[campo]);
    expect(linhas.get(a.id)?.estado).toBe("ligada");
  });

  it("é idempotente: rodar de novo pula e não chama nenhuma função de escrita", async () => {
    const a = ligada();
    guardar([a]);
    const { banco, chamadas } = bancoDeMentira();
    await aplicarSubida(banco, await planejarSubida(local(), banco));
    chamadas.length = 0;
    const segunda = await planejarSubida(local(), banco);
    expect(segunda.acoes.map((x) => x.acao)).toEqual(["pular"]);
    const r = await aplicarSubida(banco, segunda);
    expect(r).toEqual([expect.objectContaining({ id: a.id, ok: true, acao: "pular" })]);
    expect(chamadas).toEqual([]);
  });

  it("nunca sobrescreve uma regra que o banco já tem: a desligada pelo Bruno em produção continua desligada", async () => {
    const a = ligada();
    guardar([a]);
    const { banco, linhas, chamadas } = bancoDeMentira([{ ...a, estado: "desligada", comentario_bruno: "Desligada em produção" }]);
    await aplicarSubida(banco, await planejarSubida(local(), banco));
    expect(chamadas).toEqual([]);
    expect(linhas.get(a.id)).toMatchObject({ estado: "desligada", comentario_bruno: "Desligada em produção" });
  });

  it("se a ligação falha depois da criação, avisa que ficou em proposta e a próxima rodada só completa", async () => {
    const a = ligada();
    guardar([a]);
    const b = bancoDeMentira();
    b.estado.falharAoMudar = true;
    const r1 = await aplicarSubida(b.banco, await planejarSubida(local(), b.banco));
    expect(r1[0]).toMatchObject({ id: a.id, ok: false });
    expect(r1[0].mensagem).toMatch(/proposta.*rode de novo/i);
    expect(b.linhas.get(a.id)?.estado).toBe("proposta");

    b.estado.falharAoMudar = false;
    b.chamadas.length = 0;
    const plano = await planejarSubida(local(), b.banco);
    expect(plano.acoes.map((x) => x.acao)).toEqual(["completar"]);
    const r2 = await aplicarSubida(b.banco, plano);
    expect(r2[0]).toMatchObject({ id: a.id, ok: true, acao: "completar" });
    expect(b.chamadas.map((c) => c.rpc)).toEqual(["mudar_regra_motor"]); // não cria de novo
    expect(b.linhas.get(a.id)?.estado).toBe("ligada");
    const guardada = await b.banco.obter(a.id);
    for (const campo of CAMPOS) expect(guardada?.[campo], campo).toEqual(a[campo]);
  });

  it("confere o que ficou: se o banco devolve um campo diferente do arquivo, aponta qual", async () => {
    const a = ligada();
    guardar([a]);
    const b = bancoDeMentira();
    b.estado.mexerNoCampo = (l) => ({ ...l, comentario_bruno: "outro texto" });
    const r = await aplicarSubida(b.banco, await planejarSubida(local(), b.banco));
    expect(r[0].ok).toBe(false);
    expect(r[0].divergencias).toEqual(["comentario_bruno"]);
  });

  it("migração não aplicada: erro claro, sem gravar nada", async () => {
    guardar([ligada()]);
    const b = bancoDeMentira();
    b.estado.semTabela = true;
    await expect(planejarSubida(local(), b.banco)).rejects.toThrow(/migração 202610070220/);
  });

  it("a barrada por tamanho não vai ao banco", async () => {
    const grande = ligada({ origem: Array.from({ length: 400 }, (_, i) => ({ nota_id: `n${i}`, post_id: "p", frase: "x".repeat(150), amostra: "a" })) });
    guardar([grande]);
    const { banco, chamadas } = bancoDeMentira();
    const r = await aplicarSubida(banco, await planejarSubida(local(), banco));
    expect(r[0]).toMatchObject({ ok: false, acao: "barrar" });
    expect(chamadas).toEqual([]);
  });

  it("o arquivo local não muda (a subida só lê)", async () => {
    guardar([ligada()]);
    const antes = readFileSync(arquivo, "utf8");
    const { banco } = bancoDeMentira();
    await aplicarSubida(banco, await planejarSubida(local(), banco));
    expect(readFileSync(arquivo, "utf8")).toBe(antes);
  });

  it("sem nenhuma ligada no arquivo: nada a subir", async () => {
    guardar([novaRegra({ estado: "proposta", proposta: propostaExemplo() })]);
    const { banco, chamadas } = bancoDeMentira();
    const plano = await planejarSubida(local(), banco);
    expect(plano.acoes).toEqual([]);
    expect(textoDoPlano(plano, false)).toMatch(/nenhuma regra ligada/i);
    expect(await aplicarSubida(banco, plano)).toEqual([]);
    expect(chamadas).toEqual([]);
  });
});
