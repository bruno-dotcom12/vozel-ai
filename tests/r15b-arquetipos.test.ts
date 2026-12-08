import { describe, expect, it } from "vitest";
import { ARQUETIPOS, type Arquetipo } from "@/lib/qualidade/avaliador/tipos";
import { arquetiposDoLote, arquetiposPermitidos, arquetiposRecentes, dadosDaVaga, DESCRICAO_ARQUETIPO } from "@/lib/motor/arquetipos";

const comTudo = { caso: true, numero: true };
const semDado = { caso: false, numero: false };

/** Gerador determinístico (para não depender de Math.random no teste). */
function sorteio(semente: number) {
  let s = semente;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

describe("arquétipos em rotação por marca", () => {
  it("começa depois do último arquétipo da marca e segue a ordem", () => {
    // Rodada 15C: cinco arquétipos, a cena do grupo abre a rotação.
    expect(arquetiposDoLote([comTudo, comTudo, comTudo, comTudo], ["numero", "historia"])).toEqual(["erro_comum", "confronto", "cena_do_grupo", "historia"]);
    expect(arquetiposDoLote([comTudo, comTudo], [])).toEqual(["cena_do_grupo", "historia"]);
  });

  it("sem caso nem número real, só cena do grupo, erro comum ou confronto", () => {
    expect(arquetiposPermitidos(semDado)).toEqual(["cena_do_grupo", "erro_comum", "confronto"]);
    const lote = arquetiposDoLote([semDado, semDado, semDado, semDado, semDado], ["confronto"]);
    expect(lote).toEqual(["cena_do_grupo", "erro_comum", "confronto", "cena_do_grupo", "erro_comum"]);
  });

  it("história só com caso, número só com número", () => {
    expect(arquetiposPermitidos({ caso: true, numero: false })).toEqual(["cena_do_grupo", "historia", "erro_comum", "confronto"]);
    expect(arquetiposPermitidos({ caso: false, numero: true })).toEqual(["cena_do_grupo", "numero", "erro_comum", "confronto"]);
    expect(arquetiposDoLote([{ caso: false, numero: true }], ["erro_comum"])).toEqual(["confronto"]);
  });

  it("o preferido (do estrategista ou do ciclo) fica quando pode; senão a rotação decide", () => {
    expect(arquetiposDoLote([comTudo, comTudo, comTudo], ["historia"], ["confronto", "confronto", "numero"])).toEqual(["confronto", "cena_do_grupo", "numero"]);
    // História sem caso na vaga não vale.
    expect(arquetiposDoLote([semDado], ["numero"], ["historia"])).toEqual(["erro_comum"]);
  });

  it("nunca repete dois seguidos, nem com o último da marca, em 2.000 lotes ao acaso", () => {
    const r = sorteio(42);
    for (let k = 0; k < 2000; k++) {
      const n = 1 + Math.floor(r() * 10);
      const dados = Array.from({ length: n }, () => ({ caso: r() < 0.5, numero: r() < 0.5 }));
      const recentes = Array.from({ length: Math.floor(r() * 5) }, () => ARQUETIPOS[Math.floor(r() * 4)]);
      const preferidos = Array.from({ length: n }, () => (r() < 0.5 ? ARQUETIPOS[Math.floor(r() * 4)] : undefined));
      const lote = arquetiposDoLote(dados, recentes, preferidos);
      const seq: Arquetipo[] = [...(recentes.length ? [recentes[0]] : []), ...lote];
      for (let i = 1; i < seq.length; i++) expect(seq[i]).not.toBe(seq[i - 1]);
      lote.forEach((a, i) => expect(arquetiposPermitidos(dados[i])).toContain(a));
    }
  });

  it("pautas seguidas da mesma marca continuam sem repetir (o lote vira o histórico da próxima)", () => {
    let historico: Arquetipo[] = [];
    const todas: Arquetipo[] = [];
    const r = sorteio(7);
    for (let pauta = 0; pauta < 30; pauta++) {
      const dados = Array.from({ length: 4 }, () => ({ caso: r() < 0.4, numero: r() < 0.4 }));
      const lote = arquetiposDoLote(dados, historico);
      todas.push(...lote);
      historico = [...lote].reverse().concat(historico).slice(0, 15);
    }
    for (let i = 1; i < todas.length; i++) expect(todas[i]).not.toBe(todas[i - 1]);
    // Os cinco aparecem (a rotação não fica presa em dois quando há dado).
    expect(new Set(todas).size).toBe(5);
  });

  it("histórico da conta: só arquétipos válidos, o mais novo primeiro", () => {
    expect(arquetiposRecentes(["confronto", "x", undefined, "historia"])).toEqual(["confronto", "historia"]);
  });

  it("os dados da vaga: caso pela memória com história, número pela memória ou pelas fontes da marca", () => {
    expect(dadosDaVaga([{ tipo: "historia", texto: "A Dona Lourdes chorou na cadeira" }], false)).toEqual({ caso: true, numero: false });
    expect(dadosDaVaga([{ tipo: "dado", texto: "14% dos alunos não pagavam" }], false)).toEqual({ caso: false, numero: true });
    expect(dadosDaVaga([], true)).toEqual({ caso: false, numero: true });
    expect(dadosDaVaga([{ tipo: "opiniao", texto: "Planilha não escala" }], false)).toEqual(semDado);
  });

  it("cada arquétipo tem a descrição que vai no pedido, sem travessão", () => {
    for (const a of ARQUETIPOS) {
      expect(DESCRICAO_ARQUETIPO[a].length).toBeGreaterThan(20);
      expect(DESCRICAO_ARQUETIPO[a]).not.toMatch(/[—–]/);
    }
  });
});

// ---------- Ligado na pauta, no pedido, no post e no histórico ----------
import { DEMOS } from "@/lib/engine/demo";
import { preferenciasSchema } from "@/lib/motor/contrato";
import { montarContexto } from "@/lib/motor/contexto";
import { pautaDoLote, pedidoDoPost } from "@/lib/motor/paralelo";
import { contextoDosPosts, postDoMotor, postMotorSchema } from "@/lib/motor/saida";
import { postRecenteDoSalvo } from "@/lib/aprendizado";
import type { MemoriaMotor } from "@/lib/memoria/contrato";

const cora = DEMOS.find((d) => d.brand.dominio === "cora.com.br")!.brand;
const pref = preferenciasSchema.parse({ perfil_alvo: "founder", objetivos: ["gerar_clientes"], publico_alvo: "Donas de loja de bairro" });
const idm = (k: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(k).padStart(12, "0")}`;
const memoria = (itens: [string, string][]): MemoriaMotor => ({
  itens: itens.map(([tipo, texto], k) => ({ id: idm(k + 1), perfil: "founder", tipo, texto, fonte: "manual", usado_em_posts: 0, similaridade: null })) as MemoriaMotor["itens"],
  estilo: {},
});

describe("arquétipo na pauta e no post", () => {
  it("a pauta dá um arquétipo a cada post, sem repetir o último da marca, e o pedido explica", () => {
    const ctx = montarContexto(cora, pref, { memoria: memoria([["historia", "A Dona Lourdes chorou na cadeira."], ["cliente", "Um cliente atrasava tudo."]]) });
    const pauta = pautaDoLote(ctx, 4, null, { arquetipos_recentes: ["historia"] });
    const lote = pauta.map((p) => p.arquetipo);
    expect(lote.every(Boolean)).toBe(true);
    expect(lote[0]).not.toBe("historia");
    for (let i = 1; i < lote.length; i++) expect(lote[i]).not.toBe(lote[i - 1]);
    expect(pedidoDoPost(pauta, 0)).toContain(`- arquétipo: ${DESCRICAO_ARQUETIPO[lote[0]!]}`);
  });

  it("marca sem caso nem número nas fontes só recebe cena do grupo, erro comum e confronto", () => {
    const semNada = { ...cora, provas: [], paragrafos: [] };
    const ctx = montarContexto(semNada, pref, {});
    const ctxSemNumero = { ...ctx, empresa: ctx.empresa ? { ...ctx.empresa, site_extraido: ctx.empresa.site_extraido ? { ...ctx.empresa.site_extraido, provas: [] } : ctx.empresa.site_extraido } : ctx.empresa };
    const lote = pautaDoLote(ctxSemNumero, 4).map((p) => p.arquetipo);
    expect(new Set(lote)).toEqual(new Set(["cena_do_grupo", "erro_comum", "confronto"]));
  });

  it("o post grava o arquétipo da pauta e o histórico da conta lê de volta", () => {
    const c = contextoDosPosts({ brand: cora, palpite: "fintech", quantidade: 1, redes: ["instagram"], pautaPorPostId: new Map([["p1", { rede: "instagram", arquetipo: "confronto" as const }]]) });
    const p = postMotorSchema.parse({ post_id: "p1", rede: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Você confia no número do sistema?", slides_ou_arte: [{ titulo: "Você confia no número do sistema?", texto: "" }], legenda: "Legenda." });
    const r = postDoMotor(p, 0, [], c);
    expect(r.extras.arquetipo).toBe("confronto");
    expect(postRecenteDoSalvo({ gancho: "Você confia?", arquetipo: "confronto" })?.arquetipo).toBe("confronto");
    expect(postRecenteDoSalvo({ gancho: "Você confia?", arquetipo: "outro" })?.arquetipo).toBeUndefined();
  });
});

describe("Auditoria da Fase 2: o arquétipo de troca respeita os vizinhos do lote e os dados da vaga", () => {
  it("o próximo da rotação depois do atual, que a vaga sustenta e não repete os vizinhos", async () => {
    const { arquetipoDeTroca } = await import("@/lib/motor/arquetipos");
    // Vaga com caso real: a história continua possível.
    expect(arquetipoDeTroca("cena_do_grupo", { caso: true, numero: false }, ["erro_comum"])).toBe("historia");
    // Sem dado: pula história e número; evita o vizinho.
    expect(arquetipoDeTroca("cena_do_grupo", semDado, ["erro_comum"])).toBe("confronto");
    // Nada que sirva: undefined (a variação fica no aviso).
    expect(arquetipoDeTroca("erro_comum", semDado, ["confronto", "cena_do_grupo"])).toBeUndefined();
  });
});
