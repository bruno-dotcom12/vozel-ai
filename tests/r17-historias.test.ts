// Rodada 17 (pedido do Maestro e da Vitral): "Próximas histórias". A segunda causa que ficou fora de um post
// (outra_historia) vira sugestão de pauta: o founder vê a lista, descarta o que não quer e a que ele escolhe para
// virar pauta sai da lista quando o lote é registrado. A lista que a tela mostra é a MESMA que o motor lê
// (historias_guardadas): descartou, o motor também esquece.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Scope } from "@/lib/assinatura/contrato";
import { createAprendizadoService, MAX_HISTORIAS_GUARDADAS, type AprendizadoRepository, type PostRecente } from "@/lib/aprendizado";
import { chaveDaHistoria, historiasCandidatas, historiasPendentes, type EstadoHistoria } from "@/lib/aprendizado/historias";

const scope: Scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: "33333333-3333-4333-8333-333333333333" };
const MIGRACAO = readFileSync("supabase/migrations/202610070230_rodada17_historias_resolvidas.sql", "utf8");

const H1 = "A moagem da erva também amarga o mate";
const H2 = "O extrato conferido à mão tomava as noites dela";
const H3 = "O cliente que voltou depois de dois anos";
const post = (outra_historia?: string, gancho = "Gancho"): PostRecente => ({ gancho, texto: gancho, ...(outra_historia ? { outra_historia } : {}) }) as PostRecente;

describe("chaveDaHistoria", () => {
  it("é o sha1 curto (12 hex) do texto, igual para o mesmo texto com espaços diferentes", () => {
    expect(chaveDaHistoria(H1)).toMatch(/^[0-9a-f]{12}$/);
    expect(chaveDaHistoria(`  ${H1.replace(/ /g, "  ")} \n`)).toBe(chaveDaHistoria(H1));
    expect(chaveDaHistoria(H1)).not.toBe(chaveDaHistoria(H2));
  });
});

describe("historiasCandidatas e historiasPendentes", () => {
  it("só os posts com outra história, sem repetir, na ordem dos posts (a mais nova primeiro)", () => {
    const l = historiasCandidatas([post(H1), post(), post(H2), post(`${H1} `), post(H3)]);
    expect(l.map((h) => h.texto)).toEqual([H1, H2, H3]);
    expect(l[0]).toEqual({ id: chaveDaHistoria(H1), texto: H1 });
  });

  it("descartada ou usada sai da lista, e a vaga é ocupada pela próxima mais velha (o corte vem depois do filtro)", () => {
    const posts = Array.from({ length: 8 }, (_, i) => post(`História número ${i}`));
    const resolvidas = new Map<string, EstadoHistoria>([[chaveDaHistoria("História número 0"), "descartada"], [chaveDaHistoria("História número 1"), "usada"]]);
    const l = historiasPendentes(posts, resolvidas, 6);
    expect(l.map((h) => h.texto)).toEqual(["História número 2", "História número 3", "História número 4", "História número 5", "História número 6", "História número 7"]);
  });

  it("respeita o máximo", () => {
    expect(historiasPendentes(Array.from({ length: 9 }, (_, i) => post(`H${i}`)), new Map(), 3)).toHaveLength(3);
  });
});

/** Repositório mínimo: só o que as histórias leem e escrevem. As marcas ficam em memória, como na tabela (a primeira fica). */
function repo(posts: PostRecente[], marcas = new Map<string, EstadoHistoria>()) {
  const resolverHistoria = vi.fn(async (_s: Scope, chave: string, estado: EstadoHistoria) => {
    if (!marcas.has(chave)) marcas.set(chave, estado);
    return true;
  });
  const r = {
    listarRegras: async () => [],
    resumoDecisoes: async () => ({ total: 0, aprovados: 0, ultima: null }),
    temasRecusados: async () => [],
    pautasRecentes: async () => ({ ganchos: [], memoria: [], posts }),
    historiasResolvidas: async () => [...marcas].map(([chave, estado]) => ({ chave, estado })),
    resolverHistoria,
  } as unknown as AprendizadoRepository;
  return { r, marcas, resolverHistoria };
}
const servico = (r: AprendizadoRepository) => createAprendizadoService(r, { embeddar: async () => null, extrairRegra: async () => ({ acao: "nenhuma" }) as never, segundoPlano: () => {} });

describe("listarHistorias", () => {
  it("devolve { id, texto } da mesma lista que o motor lê, até 6, a mais nova primeiro", async () => {
    const { r } = repo(Array.from({ length: 9 }, (_, i) => post(`História número ${i}`)));
    const s = servico(r);
    const lista = await s.listarHistorias(scope);
    expect(lista).toHaveLength(MAX_HISTORIAS_GUARDADAS);
    expect(lista[0].texto).toBe("História número 0");
    const motor = await s.paraMotor(scope, "consulta");
    expect(lista.map((h) => h.texto)).toEqual(motor.historias_guardadas);
  });

  it("sem pautasRecentes no repositório ou sem histórias: lista vazia, sem erro", async () => {
    expect(await servico(repo([post(), post()]).r).listarHistorias(scope)).toEqual([]);
    const semMetodo = { ...repo([]).r, pautasRecentes: undefined } as unknown as AprendizadoRepository;
    expect(await servico(semMetodo).listarHistorias(scope)).toEqual([]);
  });

  it("sem a tabela de marcas (antes da migração) a lista sai inteira: a falha da leitura não derruba", async () => {
    const { r } = repo([post(H1), post(H2)]);
    Object.assign(r, { historiasResolvidas: async () => { throw new Error("tabela ausente"); } });
    expect((await servico(r).listarHistorias(scope)).map((h) => h.texto)).toEqual([H1, H2]);
  });
});

describe("descartarHistoria", () => {
  it("grava o descarte, a história sai da lista e o motor também deixa de lê-la", async () => {
    const { r, marcas } = repo([post(H1), post(H2)]);
    const s = servico(r);
    expect(await s.descartarHistoria(scope, chaveDaHistoria(H1))).toBe("ok");
    expect(marcas.get(chaveDaHistoria(H1))).toBe("descartada");
    expect((await s.listarHistorias(scope)).map((h) => h.texto)).toEqual([H2]);
    expect((await s.paraMotor(scope, "c")).historias_guardadas).toEqual([H2]);
  });

  it("descartar de novo a mesma história é ok e não grava de novo (idempotente)", async () => {
    const { r, resolverHistoria } = repo([post(H1)]);
    const s = servico(r);
    expect(await s.descartarHistoria(scope, chaveDaHistoria(H1))).toBe("ok");
    expect(await s.descartarHistoria(scope, chaveDaHistoria(H1))).toBe("ok");
    expect(resolverHistoria).toHaveBeenCalledTimes(1);
  });

  it("id que não está na lista (inexistente, mal formado ou já usada): nao_encontrada, nada é gravado", async () => {
    const { r, resolverHistoria, marcas } = repo([post(H1)]);
    marcas.set(chaveDaHistoria(H2), "usada");
    const s = servico(r);
    for (const id of [chaveDaHistoria(H3), "zzz", "", "A".repeat(12), chaveDaHistoria(H2)]) expect(await s.descartarHistoria(scope, id), id).toBe("nao_encontrada");
    expect(resolverHistoria).not.toHaveBeenCalled();
  });

  it("o repositório que não achou o workspace (false) vira nao_encontrada", async () => {
    const { r } = repo([post(H1)]);
    Object.assign(r, { resolverHistoria: async () => false });
    expect(await servico(r).descartarHistoria(scope, chaveDaHistoria(H1))).toBe("nao_encontrada");
  });
});

describe("usarHistoria", () => {
  it("a história que virou pauta fica marcada como usada: sai da lista e do motor", async () => {
    const { r, marcas } = repo([post(H1), post(H2)]);
    const s = servico(r);
    await s.usarHistoria(scope, `  ${H1} `);
    expect(marcas.get(chaveDaHistoria(H1))).toBe("usada");
    expect((await s.listarHistorias(scope)).map((h) => h.texto)).toEqual([H2]);
    expect((await s.paraMotor(scope, "c")).historias_guardadas).toEqual([H2]);
  });

  it("texto vazio não grava; falha do repositório não derruba quem chamou", async () => {
    const { r, resolverHistoria } = repo([post(H1)]);
    const s = servico(r);
    await s.usarHistoria(scope, "   ");
    expect(resolverHistoria).not.toHaveBeenCalled();
    Object.assign(r, { resolverHistoria: async () => { throw new Error("fora do ar"); } });
    await expect(s.usarHistoria(scope, H1)).resolves.toBeUndefined();
  });

  it("o descarte vale para a mesma história, escrita de novo em outro post depois: continua fora", async () => {
    const { r } = repo([post(H1), post(H2)]);
    const s = servico(r);
    await s.descartarHistoria(scope, chaveDaHistoria(H1));
    Object.assign(r, { pautasRecentes: async () => ({ ganchos: [], memoria: [], posts: [post(H3), post(H1)] }) });
    expect((await s.listarHistorias(scope)).map((h) => h.texto)).toEqual([H3]);
  });
});

describe("migração 202610070230", () => {
  it("só aditiva: tabela com RLS, leitura do dono, escrita só pela função da service role que revalida o dono", () => {
    expect(MIGRACAO).toMatch(/create table public\.historias_resolvidas/);
    expect(MIGRACAO).toMatch(/enable row level security/);
    expect(MIGRACAO).toMatch(/create policy historias_resolvidas_owner on public\.historias_resolvidas for select to authenticated/);
    expect(MIGRACAO).toMatch(/revoke insert, update, delete on public\.historias_resolvidas from service_role/);
    expect(MIGRACAO).toMatch(/create function public\.resolver_historia\(/);
    expect(MIGRACAO).toMatch(/security definer set search_path = ''/);
    expect(MIGRACAO).toMatch(/owner_user_id = p_actor_user_id/);
    expect(MIGRACAO).toMatch(/grant execute on function public\.resolver_historia\([^)]*\) to service_role/);
    expect(MIGRACAO).toMatch(/revoke all on function public\.resolver_historia\([^)]*\) from public, anon, authenticated/);
    expect(MIGRACAO).toMatch(/on conflict \(workspace_id, chave\) do nothing/);
    expect(MIGRACAO).toMatch(/'descartada'.*'usada'|'usada'.*'descartada'/);
    expect(MIGRACAO).not.toMatch(/\bdrop\s+(table|column|function)\b|\balter\s+table\s+public\.(?!historias_resolvidas)/i);
  });

  it("guarda só a chave (hash) e o estado, nunca o texto da história", () => {
    expect(MIGRACAO).toMatch(/chave text not null check \(chave ~ '\^\[0-9a-f\]\{12\}\$'\)/);
    expect(MIGRACAO).not.toMatch(/\btexto\b\s+text/);
  });
});
