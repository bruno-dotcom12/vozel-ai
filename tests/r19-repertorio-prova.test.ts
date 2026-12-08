// Rodada 19 (Forja, Onda 2): a prova de regra mede o lote. Com o repertório, a regra não vale para todo post: a cadeia da prova roda
// o estrategista, que escolhe se a regra entra na vaga; só o par em que ela foi escolhida conta (com ela contra sem ela), e a pauta em
// que não foi escolhida não vira vitória nem derrota. Sem `repertorio`, a cadeia e a prova são as de antes.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { PostGerado } from "@/lib/types";

const criado = vi.hoisted(() => ({ llms: {} as Record<string, unknown> }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: (tarefa?: string) => (criado.llms[String(tarefa)] ?? null) as import("@/lib/llm").LLM | null,
}));
afterEach(() => {
  criado.llms = {};
});
import type { Etapa, RegraMotor } from "@/lib/regras-motor/contrato";
import { CABECALHO_DO_REPERTORIO } from "@/lib/regras-motor/repertorio";
import { rodarCadeiaComRegras, type FounderDaProva, type PautaDaProva as PautaDaCadeia } from "@/lib/regras-motor/prova-motor";
import { provarRegra, type DepsDaProva, type PautaDaProva } from "@/lib/regras-motor/prova";
import type { ChamarPar } from "@/lib/qualidade/avaliador/pares";
import { novaRegra, propostaExemplo } from "./r17-regras-fabrica";

const founder = JSON.parse(readFileSync(path.join(__dirname, "__fixtures__/r17-prova/founder-pets.json"), "utf8")) as FounderDaProva;
const comFounder = { founder: (n: string) => (n === "pets" ? founder : null), kit: () => null };

const P_ESCRITOR = "Quem lê precisa saber, já na primeira lâmina, quem agiu e o que está em jogo, sem esperar a legenda.";
const ligada = (principio: string, etapas: Etapa[]): RegraMotor =>
  novaRegra({ estado: "ligada", principio, alcance: { etapas, formatos: [] }, proposta: propostaExemplo({ principio, alcance: { etapas, formatos: [] } }), decidida_em: "2026-10-07T10:00:00.000Z", ligada_em: "2026-10-07T11:00:00.000Z" });
const regra = ligada(P_ESCRITOR, ["escritor"]);

const pautaCadeia: PautaDaCadeia = { id: "r16-pets", nicho: "pets", formato: "carrossel", fio: false, amostra: "r16", post_id: "abc-p1", post_original: { id: "abc-p1", formato_motor: "carrossel", gancho: "Gancho original da amostra" } };

const GANCHO = "O Thor foi mordido no terceiro dia de creche";
const estrategiaJson = (vaga: string, regras?: unknown) =>
  JSON.stringify({
    o_que_funciona: ["cena concreta"],
    vagas: [{
      vaga, objetivo_do_post: "gerar_clientes", leitor: "Tutor de cachorro que trabalha fora", o_que_o_leitor_sente: "medo de o cachorro se machucar",
      assunto: "Dia de avaliação antes de entrar no grupo evita briga entre os cachorros.", fatos_que_sustentam: ["O Thor mordeu de leve outro cachorro."], memoria_usada: [],
      forma: { id: "", por_que: "", o_que_seguir: "", forma_copiavel: 0 }, formato: "carrossel",
      ganchos: [{ texto: GANCHO, tipo: "cena", arquetipo: "cena_do_grupo", entende: 5, sente_na_pele: 5, misterio: 4, alguem_liga: 4, mandaria: 4 }],
      gancho_escolhido: GANCHO, por_que_este: "cena que o tutor reconhece", chamada: "direct",
      ...(regras ? { regras_da_vaga: regras } : {}),
    }],
  });
const postDoModelo = () => ({
  post_id: "x", trilho: "founder", rede: "instagram", formato: "carrossel", template: "capa-gancho", objetivo: "gerar_clientes",
  gancho: "Seu cachorro volta da creche com a pata marcada?", slides_ou_arte: [{ titulo: "Abertura da prova", texto: "Texto um." }, { titulo: "O meio", texto: "Texto dois." }],
  legenda: "Legenda da prova.", hashtags: [], origem_tema: "founder",
});

function modelos(regrasDaVaga?: unknown) {
  const estrategista = { pedidos: [] as { sistema: string; prompt: string }[] };
  const escritor = { pedidos: [] as string[] };
  const llmEstrategista = { nome: "falso-estrategista", gerar: async (sistema: string, prompt: string) => (estrategista.pedidos.push({ sistema, prompt }), estrategiaJson(/^(p\d+):/m.exec(prompt)?.[1] ?? "p1", regrasDaVaga)) } as unknown as LLM;
  const llmEscritor = { nome: "falso-escritor", gerar: async () => "", gerarComPrefixo: async (_s: string, _p: string, pedido: string) => (escritor.pedidos.push(pedido), JSON.stringify({ posts: [postDoModelo()], avisos: [] })) } as unknown as LLM;
  let k = 0;
  const medir = async <T,>(fn: () => Promise<T>) => ({ valor: await fn(), dolares: [0.25, 0.05][k++] ?? 1 });
  return { estrategista, escritor, deps: { ...comFounder, llm: llmEscritor, estrategista: llmEstrategista, medir } };
}

describe("rodarCadeiaComRegras com o repertório", () => {
  it("o estrategista vê o repertório; se escolhe a regra, o escritor a recebe e a cadeia devolve a escolha", async () => {
    const { estrategista, escritor, deps } = modelos([{ regra: "R1", por_que: "o post precisa dizer quem agiu" }]);
    const r = await rodarCadeiaComRegras(pautaCadeia, [regra], { ...deps, repertorio: true });
    expect(estrategista.pedidos[0].prompt).toContain(CABECALHO_DO_REPERTORIO);
    expect(escritor.pedidos[0]).toContain(P_ESCRITOR);
    expect(r.escolhidas).toEqual([regra.id]);
  });

  it("se o estrategista não escolhe a regra, a escrita nem roda (não há o que medir), a escolha volta vazia e a prova não é recusada", async () => {
    const { escritor, deps } = modelos([]);
    const r = await rodarCadeiaComRegras(pautaCadeia, [regra], { ...deps, repertorio: true });
    expect(escritor.pedidos).toHaveLength(0);
    expect(r).toEqual({ post: null, dolares: 0.25, escolhidas: [] });
  });

  it("sem o repertório, a regra vai a toda vaga e a cadeia não devolve escolha (a cadeia de antes)", async () => {
    const { estrategista, escritor, deps } = modelos();
    const r = await rodarCadeiaComRegras(pautaCadeia, [regra], deps);
    expect(estrategista.pedidos[0].prompt).not.toContain(CABECALHO_DO_REPERTORIO);
    expect(escritor.pedidos[0]).toContain(P_ESCRITOR);
    expect(r).not.toHaveProperty("escolhidas");
  });

  it("o lado sem a regra (lista vazia) segue igual, com o repertório ligado", async () => {
    const { estrategista, deps } = modelos();
    const r = await rodarCadeiaComRegras(pautaCadeia, [], { ...deps, repertorio: true });
    expect(estrategista.pedidos[0].prompt).not.toContain(CABECALHO_DO_REPERTORIO);
    expect(r.escolhidas).toEqual([]);
    expect(r.post).not.toBeNull();
  });
});

// ---------- provarRegra: só conta o par em que a regra foi escolhida ----------

const pauta = (id: string, nicho: string): PautaDaProva => ({ id, nicho, formato: "carrossel", fio: false, amostra: "r16", post_id: `${id}-p1`, post_original: { id: `${id}-p1` } });
const BANCO = [pauta("c-pets", "pets"), pauta("c-fitness", "fitness"), pauta("c-imob", "imobiliario"), pauta("c-alim", "alimentacao"), pauta("c-fin", "fintech")];
const postDe = (id: string, versao: "COM" | "SEM"): PostGerado =>
  ({ id: `${id}-${versao}`, rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: `Gancho ${versao}`, slides: [{ titulo: `Capa [[${versao}]]`, texto: "" }, { titulo: "", texto: "Segunda lâmina." }], legendas: { instagram: `Legenda [[${versao}]]` }, hashtags: [], padrao_inspirador: "x", por_que: "" }) as unknown as PostGerado;
const regraAprovada = { ...regra, estado: "aprovada" as const };

/** A cadeia falsa: escolhe a regra só nas pautas dadas. */
const cadeiaFalsa = (escolheEm: string[]) => {
  const chamadas: { pauta: string; regras: number }[] = [];
  const cadeia: NonNullable<DepsDaProva["cadeia"]> = async (p, regras) => {
    chamadas.push({ pauta: p.id, regras: regras.length });
    return { post: postDe(p.id, regras.length ? "COM" : "SEM"), dolares: 0.1, escolhidas: regras.length && escolheEm.includes(p.id) ? regras.map((r) => r.id) : [] };
  };
  return Object.assign(cadeia, { chamadas });
};
const juiz = (quem: "com" | "sem"): ChamarPar => async (primeiro) => {
  const nome = (t: string) => (t.includes("[[COM]]") ? "COM" : "SEM");
  const alvo = quem === "com" ? "COM" : "SEM";
  return { escolha: nome(primeiro.texto ?? "") === alvo ? "1" : "2", certeza: "alta", motivo: `O post ${alvo} é melhor.`, dolares: 0.02 };
};
const motorQueNaoDeveRodar: DepsDaProva["motor"] = async () => {
  throw new Error("a prova pelo lote vai pela cadeia");
};
const deps = (cadeia: NonNullable<DepsDaProva["cadeia"]>, chamarJuiz: ChamarPar): DepsDaProva => ({ motor: motorQueNaoDeveRodar, cadeia, chamarJuiz, agora: () => new Date("2026-10-07T02:00:00.000Z") });

describe("provarRegra pelo lote (repertório)", () => {
  it("a pauta em que a regra não foi escolhida não conta e o lado sem a regra nem roda; a seguinte, com a regra escolhida, decide", async () => {
    const cadeia = cadeiaFalsa(["c-fitness", "c-pets", "c-imob", "c-alim", "c-fin"]);
    const ordem = (await provarRegra(regraAprovada, BANCO, deps(cadeia, juiz("com")), { repertorio: true })) as { status: string; prova: { pares: { pauta: string }[]; resultado: string } };
    expect(ordem.status).toBe("provada");
    expect(ordem.prova.pares).toHaveLength(1);
    // Agora a regra só é escolhida na pauta que a prova examina em segundo lugar.
    const primeira = cadeia.chamadas[0].pauta;
    const segunda = cadeiaFalsa(BANCO.map((b) => b.id).filter((id) => id !== primeira));
    const r = (await provarRegra(regraAprovada, BANCO, deps(segunda, juiz("com")), { repertorio: true })) as { status: string; prova: { pares: { pauta: string; vencedor: string }[]; resultado: string } };
    expect(r.status).toBe("provada");
    expect(r.prova.pares).toHaveLength(1);
    expect(r.prova.pares[0].pauta).not.toBe(primeira);
    // A pauta sem escolha rodou só o lado com a regra (o sem não rodou); a escolhida rodou os dois.
    const porPauta = (id: string) => segunda.chamadas.filter((c) => c.pauta === id).map((c) => c.regras);
    expect(porPauta(primeira)).toEqual([1]);
    expect(porPauta(r.prova.pares[0].pauta)).toEqual([1, 0]);
    expect(r.prova.resultado).toBe("liga");
  });

  it("perder no lote em que foi escolhida reprova", async () => {
    const r = (await provarRegra(regraAprovada, BANCO, deps(cadeiaFalsa(BANCO.map((b) => b.id)), juiz("sem")), { repertorio: true })) as { status: string; prova: { resultado: string } };
    expect(r.status).toBe("provada");
    expect(r.prova.resultado).toBe("reprova");
  });

  it("regra que o estrategista nunca escolhe nas pautas provadas: não provada, sem liga nem reprova", async () => {
    const r = await provarRegra(regraAprovada, BANCO, deps(cadeiaFalsa([]), juiz("com")), { repertorio: true });
    expect(r.status).toBe("nao_provada");
    if (r.status === "nao_provada") expect(r.motivo).toMatch(/não escolheu|não foi escolhida/);
  });

  it("sem o repertório, a prova de escrita é a de antes (usa o motor, não a cadeia)", async () => {
    const motor = vi.fn<NonNullable<DepsDaProva["motor"]>>(async (p, regras) => ({ post: postDe(p.id, regras.length ? "COM" : "SEM"), dolares: 0.05 }));
    const r = await provarRegra(regraAprovada, BANCO, { motor, chamarJuiz: juiz("com"), agora: () => new Date("2026-10-07T02:00:00.000Z") });
    expect(r.status).toBe("provada");
    expect(motor).toHaveBeenCalled();
  });
});
