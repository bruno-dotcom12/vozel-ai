import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ESTADOS_REGRA, regraMotorSchema, type Origem } from "@/lib/regras-motor/contrato";
import {
  contagemPorEstado,
  criarProposta,
  decidirRegra,
  EntradaInvalida,
  gravarProva,
  limparCacheDasRegras,
  listarRegras,
  RegraNaoEncontrada,
  regrasLigadas,
  SemBanco,
  SobMedidaReprovou,
  TransicaoInvalida,
} from "@/lib/regras-motor/repositorio";
import { novaRegra, propostaExemplo, provaQueLiga, provaQueReprova } from "./r17-regras-fabrica";

let pasta: string;
let arquivo: string;

beforeEach(() => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "regras-motor-"));
  arquivo = path.join(pasta, "regras.json");
  vi.stubEnv("REGRAS_MOTOR_ARQUIVO", arquivo);
  for (const v of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL", "DEMO_MODE", "REGRAS_MOTOR_SEM_BANCO"]) vi.stubEnv(v, "");
  limparCacheDasRegras();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  rmSync(pasta, { recursive: true, force: true });
});

const origem = (parcial: Partial<Origem> = {}): Origem => ({
  nota_id: "amostra-teste-1",
  post_id: "r17-aaaaaaaaaa",
  frase: "a história ficou confusa e ninguém sabe quem pediu",
  amostra: "data/qualidade/r17/amostra",
  nicho: "pets",
  termos: ["Thor", "Pata Mansa Creche e Banho"],
  ...parcial,
});

async function nova(parcial: Parameters<typeof criarProposta>[0] extends infer T ? Partial<T> : never = {}) {
  return criarProposta({ proposta: propostaExemplo(), origem: [origem()], sob_medida: { passou: true, achados: [] }, ...parcial });
}

async function aprovada() {
  const r = await nova();
  return decidirRegra(r.id, { acao: "aprovar" });
}

async function ligada() {
  const r = await aprovada();
  return gravarProva(r.id, provaQueLiga);
}

describe("criar e listar", () => {
  it("cria a proposta no estado certo, com o princípio, a pergunta e o alcance da proposta", async () => {
    const proposta = propostaExemplo({ pergunta: { texto: "A primeira lâmina diz quem fez o quê?", criterio: "historia", ruim_se_sim: false }, alcance: { etapas: ["escritor", "legenda"], formatos: ["carrossel"] } });
    const r = await nova({ proposta });
    expect(regraMotorSchema.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ estado: "proposta", principio: proposta.principio, pergunta: proposta.pergunta, alcance: proposta.alcance, decidida_em: null, ligada_em: null, prova: null, comentario_bruno: null });
    expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect((await listarRegras())[0].id).toBe(r.id);
  });

  it("lista da mais nova para a mais velha, com filtro por estado", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-07T10:00:00Z"));
    const a = await nova();
    vi.setSystemTime(new Date("2026-10-07T11:00:00Z"));
    const b = await nova();
    await decidirRegra(a.id, { acao: "recusar" });
    expect((await listarRegras()).map((r) => r.id)).toEqual([b.id, a.id]);
    expect((await listarRegras("proposta")).map((r) => r.id)).toEqual([b.id]);
    expect((await listarRegras("recusada")).map((r) => r.id)).toEqual([a.id]);
  });

  it("conta por estado, com os seis estados sempre presentes", async () => {
    await nova();
    const c = await contagemPorEstado();
    expect(Object.keys(c).sort()).toEqual([...ESTADOS_REGRA].sort());
    expect(c.proposta).toBe(1);
    expect(c.ligada).toBe(0);
  });
});

describe("transições de estado", () => {
  it("aprovar leva a 'aprovada' e marca a decisão, mas ainda não liga", async () => {
    const r = await aprovada();
    expect(r.estado).toBe("aprovada");
    expect(r.decidida_em).not.toBeNull();
    expect(r.ligada_em).toBeNull();
    expect(await regrasLigadas()).toEqual([]);
  });

  it("recusar vale na proposta e na aprovada (ainda sem prova), guarda o comentário e é final", async () => {
    const a = await decidirRegra((await nova()).id, { acao: "recusar", comentario: "não é regra, é gosto deste post" });
    expect(a).toMatchObject({ estado: "recusada", comentario_bruno: "não é regra, é gosto deste post" });
    const b = await decidirRegra((await aprovada()).id, { acao: "recusar" });
    expect(b.estado).toBe("recusada");
    for (const acao of ["aprovar", "editar_e_aprovar", "recusar", "desligar"] as const) {
      await expect(decidirRegra(a.id, { acao })).rejects.toBeInstanceOf(TransicaoInvalida);
    }
    await expect(gravarProva(a.id, provaQueLiga)).rejects.toBeInstanceOf(TransicaoInvalida);
    expect((await listarRegras("recusada")).length).toBe(2);
  });

  it("não liga sem prova: a proposta e a aprovada só ligam por gravarProva", async () => {
    const p = await nova();
    await expect(gravarProva(p.id, provaQueLiga)).rejects.toBeInstanceOf(TransicaoInvalida);
    const a = await decidirRegra(p.id, { acao: "aprovar" });
    expect(a.estado).toBe("aprovada");
    await expect(decidirRegra(a.id, { acao: "aprovar" })).rejects.toBeInstanceOf(TransicaoInvalida);
  });

  it("a prova que liga leva a 'ligada'; a que reprova leva a 'reprovada_na_prova'", async () => {
    const l = await ligada();
    expect(l).toMatchObject({ estado: "ligada", prova: provaQueLiga });
    expect(l.ligada_em).not.toBeNull();
    const r = await gravarProva((await aprovada()).id, provaQueReprova);
    expect(r).toMatchObject({ estado: "reprovada_na_prova", prova: provaQueReprova, ligada_em: null });
    await expect(gravarProva(l.id, provaQueLiga)).rejects.toBeInstanceOf(TransicaoInvalida);
  });

  it("recusa prova incoerente: 'liga' com derrota, ou sem nenhum par", async () => {
    const a = await aprovada();
    await expect(gravarProva(a.id, { ...provaQueLiga, pares: [...provaQueLiga.pares, { pauta: "p3", formato: "carrossel", vencedor: "sem", porque: "perdeu" }] })).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(gravarProva(a.id, { ...provaQueLiga, pares: [] })).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(gravarProva(a.id, { resultado: "liga" } as never)).rejects.toBeInstanceOf(EntradaInvalida);
    expect((await listarRegras("aprovada")).length).toBe(1);
  });

  it("desligar só vale na ligada", async () => {
    const p = await nova();
    await expect(decidirRegra(p.id, { acao: "desligar" })).rejects.toBeInstanceOf(TransicaoInvalida);
    const a = await decidirRegra(p.id, { acao: "aprovar" });
    await expect(decidirRegra(a.id, { acao: "desligar" })).rejects.toBeInstanceOf(TransicaoInvalida);
    const l = await gravarProva(a.id, provaQueLiga);
    const d = await decidirRegra(l.id, { acao: "desligar", comentario: "começou a atrapalhar" });
    expect(d).toMatchObject({ estado: "desligada", comentario_bruno: "começou a atrapalhar" });
    expect(d.ligada_em).not.toBeNull();
    await expect(decidirRegra(d.id, { acao: "desligar" })).rejects.toBeInstanceOf(TransicaoInvalida);
  });

  it("a transição inválida devolve a regra como está, para a tela se atualizar", async () => {
    const r = await aprovada();
    const erro = await decidirRegra(r.id, { acao: "aprovar" }).catch((e) => e);
    expect(erro).toBeInstanceOf(TransicaoInvalida);
    expect((erro as TransicaoInvalida).regra.estado).toBe("aprovada");
  });

  it("id que não existe: RegraNaoEncontrada", async () => {
    await expect(decidirRegra("00000000-0000-4000-8000-00000000ffff", { acao: "aprovar" })).rejects.toBeInstanceOf(RegraNaoEncontrada);
    await expect(gravarProva("00000000-0000-4000-8000-00000000ffff", provaQueLiga)).rejects.toBeInstanceOf(RegraNaoEncontrada);
  });
});

describe("editar e aprovar", () => {
  const principioNovo = "O leitor precisa saber, na primeira lâmina, quem age e o que está em jogo, sem esperar a legenda.";

  it("troca o princípio e a pergunta; ausente mantém e null tira a pergunta", async () => {
    const p = await nova({ proposta: propostaExemplo({ pergunta: { texto: "A primeira lâmina diz quem fez o quê?", criterio: "historia", ruim_se_sim: false } }) });
    const so = await decidirRegra(p.id, { acao: "editar_e_aprovar", principio: principioNovo, comentario: "mais direto" });
    expect(so).toMatchObject({ estado: "aprovada", principio: principioNovo, comentario_bruno: "mais direto" });
    expect(so.pergunta?.texto).toBe("A primeira lâmina diz quem fez o quê?");
    expect(so.proposta.principio).not.toBe(principioNovo);

    const sem = await decidirRegra((await nova({ proposta: propostaExemplo({ pergunta: { texto: "A primeira lâmina diz quem fez o quê?", criterio: "historia", ruim_se_sim: false } }) })).id, { acao: "editar_e_aprovar", pergunta: null });
    expect(sem.pergunta).toBeNull();

    const nova2 = await decidirRegra((await nova()).id, { acao: "editar_e_aprovar", pergunta: { texto: "O leitor entende quem age na primeira lâmina?", criterio: "historia", ruim_se_sim: false } });
    expect(nova2.pergunta?.texto).toBe("O leitor entende quem age na primeira lâmina?");
  });

  it("respeita os limites do contrato", async () => {
    const p = await nova();
    await expect(decidirRegra(p.id, { acao: "editar_e_aprovar", principio: "curto demais" })).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(decidirRegra(p.id, { acao: "editar_e_aprovar", principio: "x".repeat(401) })).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(decidirRegra(p.id, { acao: "editar_e_aprovar", pergunta: { texto: "curta", criterio: "historia", ruim_se_sim: false } })).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(decidirRegra(p.id, { acao: "recusar", comentario: "x".repeat(2001) })).rejects.toBeInstanceOf(EntradaInvalida);
    expect((await listarRegras("proposta")).length).toBe(1);
  });

  it("a edição passa pela trava sob medida, só com o que a regra guarda", async () => {
    const p = await nova();
    const erro = await decidirRegra(p.id, { acao: "editar_e_aprovar", principio: "Como o Thor fez, mostre quem age e o que está em jogo logo na capa do post." }).catch((e) => e);
    expect(erro).toBeInstanceOf(SobMedidaReprovou);
    expect((erro as SobMedidaReprovou).achados.length).toBeGreaterThan(0);
    const porNicho = await decidirRegra(p.id, { acao: "editar_e_aprovar", principio: "Em pets, quem age e o que está em jogo aparecem na primeira lâmina." }).catch((e) => e);
    expect(porNicho).toBeInstanceOf(SobMedidaReprovou);
    expect((await listarRegras("proposta")).length).toBe(1);
    const ok = await decidirRegra(p.id, { acao: "editar_e_aprovar", principio: principioNovo });
    expect(ok.sob_medida).toEqual({ passou: true, achados: [] });
  });

  it("aprovar sem editar ignora o princípio e a pergunta que vierem no pedido", async () => {
    const p = await nova();
    const r = await decidirRegra(p.id, { acao: "aprovar", principio: principioNovo, pergunta: null });
    expect(r.principio).toBe(p.principio);
  });
});

describe("regrasLigadas: o que o motor lê", () => {
  it("devolve só as ligadas", async () => {
    await nova();
    await aprovada();
    const l = await ligada();
    await gravarProva((await aprovada()).id, provaQueReprova);
    expect((await regrasLigadas()).map((r) => r.id)).toEqual([l.id]);
  });

  it("guarda a lista por 60 segundos; ligar e desligar pela API valem na hora", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-07T10:00:00Z"));
    const l = await ligada();
    expect(await regrasLigadas()).toHaveLength(1);
    // mexida por fora (outro processo): só aparece quando o prazo passa
    const doArquivo = JSON.parse(readFileSync(arquivo, "utf8"));
    doArquivo.regras[0].estado = "desligada";
    writeFileSync(arquivo, JSON.stringify(doArquivo));
    vi.setSystemTime(new Date("2026-10-07T10:00:59Z"));
    expect(await regrasLigadas()).toHaveLength(1);
    vi.setSystemTime(new Date("2026-10-07T10:01:01Z"));
    expect(await regrasLigadas()).toHaveLength(0);
    // pela API: na hora
    const outra = await ligada();
    expect((await regrasLigadas()).map((r) => r.id)).toEqual([outra.id]);
    await decidirRegra(outra.id, { acao: "desligar" });
    expect(await regrasLigadas()).toEqual([]);
    expect(l.id).not.toBe(outra.id);
  });

  it("nunca lança: arquivo corrompido ou linha inválida viram lista vazia ou são ignorados", async () => {
    writeFileSync(arquivo, "{ isto não é json");
    expect(await regrasLigadas()).toEqual([]);
    limparCacheDasRegras();
    writeFileSync(arquivo, JSON.stringify({ versao: 1, regras: [{ id: "não é uuid", estado: "ligada" }, novaRegra({ estado: "ligada", ligada_em: "2026-10-07T10:00:00.000Z", decidida_em: "2026-10-07T10:00:00.000Z" })] }));
    expect(await regrasLigadas()).toHaveLength(1);
    expect(await listarRegras()).toHaveLength(1);
  });

  it("sem banco e sem arquivo (produção sem Supabase): sem regras e o motor segue como hoje", async () => {
    vi.stubEnv("VERCEL", "1");
    expect(await regrasLigadas()).toEqual([]);
    expect(await listarRegras()).toEqual([]);
    await expect(nova()).rejects.toBeInstanceOf(SemBanco);
  });
});

describe("sem banco: o arquivo local", () => {
  it("grava e relê no arquivo, com versão", async () => {
    const r = await nova();
    const lido = JSON.parse(readFileSync(arquivo, "utf8"));
    expect(lido.versao).toBe(1);
    expect(lido.regras.map((x: { id: string }) => x.id)).toEqual([r.id]);
  });

  it("DEMO_MODE e --sem-banco usam o arquivo mesmo com Supabase configurado", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
    vi.stubEnv("DEMO_MODE", "1");
    const a = await nova();
    vi.stubEnv("DEMO_MODE", "");
    vi.stubEnv("REGRAS_MOTOR_SEM_BANCO", "1");
    expect((await listarRegras()).map((r) => r.id)).toEqual([a.id]);
  });
});
