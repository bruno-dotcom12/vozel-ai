// Rodada 14, conserto da auditoria da imagem: a rota /api/imagem com DNA. De quem é o post vem do post salvo na conta
// (não do navegador); capa + internas de um post são UMA ação (uma reserva, um débito, inclusive quando só as internas
// são novas); o modo ao vivo manda a prévia e uma linha por lâmina pronta.
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  salvo: null as null | Record<string, unknown>,
  chamadas: [] as { post: Record<string, unknown> }[],
  vezes: [] as number[],
  novas: 1,
  reservas: 0,
  debitos: [] as string[],
  usoIp: 0,
}));

vi.mock("@/lib/auth/acesso-sessao", () => ({ criacaoLiberada: async () => true }));
vi.mock("@/lib/auth/conta", () => ({ contaLigada: () => true }));
vi.mock("@/lib/auth/scope", () => ({ requireConta: async () => ({ userId: "u1", workspaceId: "w1" }) }));
vi.mock("@/lib/workspace/frequency", async (orig) => ({ ...(await orig<typeof import("@/lib/workspace/frequency")>()), cabeNoLimite: async () => true }));
vi.mock("@/lib/creditos", async (orig) => ({
  ...(await orig<typeof import("@/lib/creditos")>()),
  capaIncluidaNaPrimeiraPauta: async () => false,
  conferirSaldo: async (_s: unknown, _a: string, op?: { vezes?: number }) => void estado.vezes.push(op?.vezes ?? 1),
  debitarCreditos: async (_s: unknown, _a: string, op: { referencia: string }) => void estado.debitos.push(op.referencia),
}));
vi.mock("@/lib/imagem/gente", () => ({ genteDaConta: async () => ({ preferencia: "automatico", fotosFounder: [] }) }));
vi.mock("@/lib/imagem/viral", () => ({ postSalvoDaConta: async () => estado.salvo }));
vi.mock("@/lib/imagem", async (orig) => ({
  ...(await orig<typeof import("@/lib/imagem")>()),
  reservarUsoImagem: (_ip: string, _agora?: Date, imagens = 1) => {
    estado.usoIp += imagens;
    return true;
  },
  criarImagensDoPost: async (e: { post: Record<string, unknown> }, deps: { reservar?: (imagens?: number) => Promise<boolean>; aoLamina?: (i: number) => void }, aoParcial?: (d: string) => void) => {
    estado.chamadas.push({ post: e.post });
    if (estado.novas > 0 && deps.reservar) {
      estado.reservas++;
      await deps.reservar(estado.novas);
    }
    aoParcial?.("data:image/jpeg;base64,AAAA");
    deps.aoLamina?.(0);
    deps.aoLamina?.(1);
    return { capa: { url: "midia:00000000-0000-4000-8000-000000000001", direcao: { cena: "", estilo: "fotografia", origem: "regra" }, modelo: "biblioteca", cache: true }, fotos_laminas: { "0": "midia:00000000-0000-4000-8000-000000000001", "1": "https://cdn/x.jpg" }, plano: { dna: {}, itens: [], pedirFoto: true }, pedirFoto: true, novas: estado.novas };
  },
}));

const lamina = {
  n: 1,
  papel: "capa",
  composicao: "texto-sobre-foto",
  texto: { posicao: "base", alinhamento: "centro", tamanho_titulo: "grande", palavras_titulo: 8, palavras_corpo: 0, caixa_alta: false, grifo: "nenhum", onde_grifo: "" },
  imagem: { tipo: "pessoa", quem: "criador", enquadramento: "meio-corpo", ocupa: "cheia", descricao: "" },
  proporcao: "mais-imagem",
  funcao: "abre",
  texto_visivel: "",
};
const dna = {
  versao: 1,
  quadro: "4:5",
  identidade: { cores: { fundo: "#ffffff", texto: "#111111", destaque: "#ff6600", apoio: null }, tom_fundo: "foto", cores_fortes: 2, fonte_titulo: { estilo: "sans-grotesca", peso: "negrito" }, fonte_corpo: { estilo: "sans-grotesca", peso: "regular" }, textura: "foto" },
  moldura: { cabecalho: "nenhum", rodape: "nenhum", seta_deslize: false, numeracao: false, borda: "nenhuma" },
  motivo_recorrente: null,
  laminas: [lamina, { ...lamina, n: 2, papel: "miolo" }],
  ritmo: "fotos",
  exige: [],
};
const capa = { layout: "foto-cheia", posicao_texto: "base", tamanho_texto: "grande", caixa_alta: false, destaque: "nenhum", fundo: "foto", elementos: [], palavras: 8 };

const corpo = (extra: object = {}) => ({
  post: {
    id: "pauta-1-p2",
    formato: "carrossel",
    rede_principal: "instagram",
    template: "capa-gancho",
    gancho: "O que ninguém conta sobre abrir a loja",
    slides: [{ titulo: "Abrir a loja", texto: "texto 1" }, { titulo: "Depois", texto: "texto 2" }],
    viral_origem: { id: "17872703532638138", nicho: "fisioterapia", capa, dna },
  },
  brand: { nome: "Loja", dominio: "loja.com.br", paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#ff6600", fundo: "#ffffff", texto: "#111111" } },
  // O navegador diz "empresa" e pauta de opinião: com conta, o servidor não usa isto.
  perfil: { trilho: "empresa", tipo_pauta: "opiniao" },
  ...extra,
});
const pedir = async (body: object) => (await import("@/app/api/imagem/route")).POST(new Request("http://x/api/imagem", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7" }, body: JSON.stringify(body) }));

beforeEach(() => {
  Object.assign(estado, { salvo: null, chamadas: [], novas: 1, reservas: 0, debitos: [], usoIp: 0, vezes: [] });
});

describe("/api/imagem com DNA (conserto R14)", () => {
  it("trilho, tipo de pauta, template e viral vêm do post salvo, não do navegador", async () => {
    estado.salvo = { trilho: "founder", tipo_pauta: "caso", template: "bastidor", viral: { id: "999", nicho: "fintech" } };
    expect((await pedir(corpo())).status).toBe(200);
    const p = estado.chamadas[0].post;
    expect(p).toMatchObject({ trilho: "founder", tipo_pauta: "caso", template_salvo: "bastidor" });
    expect(p.viral_origem).toMatchObject({ id: "999", nicho: "fintech" });
  });

  it("com conta e sem o post salvo: o caminho conservador (trilho do founder), nunca o 'empresa' do navegador", async () => {
    await pedir(corpo());
    expect(estado.chamadas[0].post.trilho).toBe("founder");
  });

  it("uma ação por post: uma reserva (uma vaga do IP) e um débito, mesmo com a capa da biblioteca e só internas novas", async () => {
    const r = await pedir(corpo());
    const j = (await r.json()) as { pedir_foto?: boolean; fotos_laminas?: Record<string, string> };
    expect(estado.reservas).toBe(1);
    expect(estado.usoIp).toBe(1);
    expect(estado.debitos).toEqual(["capa:pauta-1-p2:0"]);
    expect(j.pedir_foto).toBe(true);
    expect(Object.keys(j.fotos_laminas ?? {})).toEqual(["0", "1"]);
  });

  it("preço por faixa (decisão do Bruno): a capa e até 3 imagens = uma ação; 5 imagens ou mais = duas; o limite conta imagens", async () => {
    estado.novas = 4;
    await pedir(corpo());
    expect(estado.debitos).toEqual(["capa:pauta-1-p2:0"]);
    expect(estado.vezes).toEqual([1]);
    expect(estado.usoIp).toBe(4);
    Object.assign(estado, { debitos: [], vezes: [], usoIp: 0, novas: 5 });
    await pedir(corpo());
    expect(estado.debitos).toEqual(["capa:pauta-1-p2:0", "capa:pauta-1-p2:0:faixa-2"]);
    expect(estado.vezes).toEqual([2]);
    expect(estado.usoIp).toBe(5);
  });

  it("nada novo (cache e biblioteca): sem reserva e sem débito", async () => {
    estado.novas = 0;
    await pedir(corpo());
    expect(estado.reservas).toBe(0);
    expect(estado.debitos).toEqual([]);
  });

  it("ao vivo com DNA: a prévia da capa e uma linha de progresso por lâmina, antes da pronta", async () => {
    const r = await pedir(corpo({ aoVivo: true }));
    const linhas = (await r.text()).trim().split("\n").map((l) => JSON.parse(l) as { tipo: string; lamina?: number });
    expect(linhas.map((l) => l.tipo)).toEqual(["parcial", "progresso", "progresso", "pronta"]);
    expect(linhas.filter((l) => l.tipo === "progresso").map((l) => l.lamina)).toEqual([0, 1]);
    expect(estado.debitos).toEqual(["capa:pauta-1-p2:0"]);
  });
});
