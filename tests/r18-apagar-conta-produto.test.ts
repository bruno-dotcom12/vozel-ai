// Rodada 18 (Vitral): apagar a própria conta pelo produto. O núcleo de scripts/r17-apagar-conta.ts ganha uma função única
// (apagarConta) que o script e a rota DELETE /api/conta/apagar chamam, e uma conferência de quem pede (acharContaDoDono):
// o workspace é do usuário logado e o e-mail digitado é o da conta. Aqui roda contra um Supabase de mentira, sem banco de
// verdade e sem chamada paga. A lógica de apagar em si (cascata, Storage, R2, pautas) é testada em r17-apagar-conta.test.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { acharContaDoDono, apagarConta, ErroDeApagar, type ClienteR2Apagar } from "@/lib/workspace/apagar-conta";
import { apagarMinhaConta } from "@/lib/workspace/apagar-minha-conta";

type Linha = Record<string, unknown>;
const WS = "11111111-1111-4111-8111-111111111111";
const OUTRO_WS = "22222222-2222-4222-8222-222222222222";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OUTRO_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EMAIL = "Fundadora@Exemplo.com.br";

/** Um Supabase mínimo: tabelas em memória, Auth com apagar usuário e Storage com os arquivos da conta. */
function mundo(opcoes: { falharAoApagarUsuario?: boolean; semEmail?: boolean; comVideo?: boolean } = {}) {
  const tabelas = new Map<string, Linha[]>([
    ["workspaces", [{ id: WS, owner_user_id: USER }, { id: OUTRO_WS, owner_user_id: OUTRO_USER }]],
    ["drafts", [{ workspace_id: WS }, { workspace_id: WS }, { workspace_id: OUTRO_WS }]],
    ["leads", [{ email: EMAIL.toLowerCase() }, { email: "outra@exemplo.com.br" }]],
    ["conta_videos", opcoes.comVideo ? [{ id: "v1", workspace_id: WS, r2_key: `videos/${WS}/v1/original.mp4`, mp4_key: null, upload_id: null, estado: "renderizado", bytes: 10 }] : []],
  ]);
  const arquivos = new Map<string, string>([
    [`founders/midias/${WS}/foto.jpg`, "x"],
    [`founders/midias/${OUTRO_WS}/foto.jpg`, "x"],
  ]);
  const log: string[] = [];
  const usuarios = [{ id: USER, email: opcoes.semEmail ? undefined : EMAIL.toLowerCase() }, { id: OUTRO_USER, email: "outra@exemplo.com.br" }];
  const linhas = (t: string) => tabelas.get(t) ?? [];

  function consulta(tabela: string) {
    let modo: "select" | "delete" = "select";
    let head = false;
    let contar = false;
    const filtros: ((l: Linha) => boolean)[] = [];
    const executar = () => {
      const todas = linhas(tabela).filter((l) => filtros.every((f) => f(l)));
      if (modo === "delete") {
        log.push(`delete ${tabela} (${todas.length})`);
        tabelas.set(tabela, linhas(tabela).filter((l) => !todas.includes(l)));
        return { data: null, count: contar ? todas.length : null, error: null };
      }
      return { data: head ? null : todas, count: contar ? todas.length : null, error: null };
    };
    const q = {
      select: (_c?: string, o?: { count?: string; head?: boolean }) => ((head = !!o?.head), (contar = !!o?.count), q),
      delete: (o?: { count?: string }) => ((modo = "delete"), (contar = !!o?.count), q),
      eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
      neq: (c: string, v: unknown) => (filtros.push((l) => l[c] !== v), q),
      in: (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(l[c])), q),
      range: () => q,
      maybeSingle: async () => ({ data: (executar().data as Linha[] | null)?.[0] ?? null, error: null }),
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(executar()).then(res, rej),
    };
    return q;
  }

  const db = {
    from: consulta,
    auth: {
      admin: {
        getUserById: async (id: string) => {
          const u = usuarios.find((x) => x.id === id);
          return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: "User not found" } };
        },
        listUsers: async () => ({ data: { users: [] }, error: null }),
        deleteUser: async (id: string) => {
          if (opcoes.falharAoApagarUsuario) return { data: null, error: { message: "Database error deleting user" } };
          log.push(`auth.deleteUser ${id}`);
          const ws = linhas("workspaces").find((w) => w.owner_user_id === id)?.id;
          tabelas.set("drafts", linhas("drafts").filter((l) => l.workspace_id !== ws));
          tabelas.set("workspaces", linhas("workspaces").filter((w) => w.id !== ws));
          usuarios.splice(usuarios.findIndex((u) => u.id === id), 1);
          return { data: { user: null }, error: null };
        },
      },
    },
    storage: {
      from: (bucket: string) => ({
        list: async (pasta: string) => {
          const prefixo = `${bucket}/${pasta}/`;
          const nomes = new Map<string, { id: string | null }>();
          for (const caminho of arquivos.keys()) {
            if (!caminho.startsWith(prefixo)) continue;
            const [primeiro, ...mais] = caminho.slice(prefixo.length).split("/");
            nomes.set(primeiro, { id: mais.length ? null : caminho });
          }
          return { data: [...nomes].map(([name, v]) => ({ name, id: v.id, metadata: v.id ? { size: 1 } : null })), error: null };
        },
        remove: async (caminhos: string[]) => {
          log.push(`storage remove ${bucket} (${caminhos.length})`);
          for (const c of caminhos) arquivos.delete(`${bucket}/${c}`);
          return { data: caminhos.map((name) => ({ name })), error: null };
        },
      }),
    },
  };
  return { db: db as unknown as SupabaseClient, linhas, arquivos, log, usuarios };
}

const semR2: { r2: ClienteR2Apagar | null } = { r2: null };

describe("acharContaDoDono: quem pede é o dono e confirma o e-mail", () => {
  it("devolve a conta quando o workspace é do usuário e o e-mail confere (sem diferenciar maiúsculas, com espaços nas pontas)", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, `  ${EMAIL.toUpperCase()} `);
    expect(conta).toMatchObject({ workspaceId: WS, userId: USER, email: EMAIL.toLowerCase(), existe: true });
  });

  it("e-mail diferente do da conta: 400 confirmacao_invalida, e nada é apagado", async () => {
    const m = mundo();
    const erro = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, "outra@exemplo.com.br").catch((e) => e);
    expect(erro).toBeInstanceOf(ErroDeApagar);
    expect(erro).toMatchObject({ status: 400, codigo: "confirmacao_invalida" });
    expect(m.log).toEqual([]);
  });

  it("e-mail em branco: 400 confirmacao_invalida", async () => {
    const m = mundo();
    await expect(acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, "   ")).rejects.toMatchObject({ status: 400, codigo: "confirmacao_invalida" });
  });

  it("workspace que é de outro usuário: 404 conta_nao_encontrada, mesmo com o e-mail do outro", async () => {
    const m = mundo();
    const erro = await acharContaDoDono(m.db, { userId: USER, workspaceId: OUTRO_WS }, "outra@exemplo.com.br").catch((e) => e);
    expect(erro).toMatchObject({ status: 404, codigo: "conta_nao_encontrada" });
    expect(m.log).toEqual([]);
  });

  it("workspace que não existe: 404 conta_nao_encontrada", async () => {
    const m = mundo();
    await expect(acharContaDoDono(m.db, { userId: USER, workspaceId: "99999999-9999-4999-8999-999999999999" }, EMAIL)).rejects.toMatchObject({ status: 404, codigo: "conta_nao_encontrada" });
  });

  it("login sem e-mail no Auth: não dá para conferir, 503 (nunca apaga sem confirmar)", async () => {
    const m = mundo({ semEmail: true });
    await expect(acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL)).rejects.toMatchObject({ status: 503, codigo: "dependency_unavailable" });
  });
});

describe("apagarConta: a função que o script e a rota chamam", () => {
  it("sem aplicar: só planeja, nada é apagado", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const r = await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: false });
    expect(r.resultado).toBeNull();
    expect(r.falhou).toBe(false);
    expect(r.plano.cascata.find((x) => x.tabela === "drafts")?.linhas).toBe(2);
    expect(m.log).toEqual([]);
    expect(m.usuarios.some((u) => u.id === USER)).toBe(true);
  });

  it("aplicando: apaga os arquivos, o login e a cascata da conta e deixa a de outra", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const r = await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: true });
    expect(r.falhou).toBe(false);
    expect(r.resultado?.contaApagada).toBe(true);
    expect(r.resultado?.restos).toEqual([]);
    expect([...m.arquivos.keys()]).toEqual([`founders/midias/${OUTRO_WS}/foto.jpg`]);
    expect(m.linhas("drafts")).toEqual([{ workspace_id: OUTRO_WS }]);
    expect(m.usuarios.map((u) => u.id)).toEqual([OUTRO_USER]);
    // A ordem de sempre: os arquivos antes, o login por último.
    expect(m.log.at(-1)).toBe(`auth.deleteUser ${USER}`);
    expect(m.log.indexOf(`storage remove founders (1)`)).toBeLessThan(m.log.indexOf(`auth.deleteUser ${USER}`));
  });

  it("incluirLegado apaga também as linhas por e-mail da demonstração, só as desta conta", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: true, incluirLegado: true });
    expect(m.linhas("leads")).toEqual([{ email: "outra@exemplo.com.br" }]);
  });

  it("sem incluirLegado, as linhas por e-mail ficam (o padrão do script)", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: true });
    expect(m.linhas("leads")).toHaveLength(2);
  });

  it("o Auth recusa apagar o login: falhou true, a conta não foi apagada e o resultado diz por quê", async () => {
    const m = mundo({ falharAoApagarUsuario: true });
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const r = await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: true });
    expect(r.falhou).toBe(true);
    expect(r.resultado?.contaApagada).toBe(false);
    expect(r.resultado?.passos.find((p) => p.nome === "login")).toMatchObject({ ok: false });
  });

  it("espera a pausa pedida antes de apagar (o script dá 5 s; a rota não pede)", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const esperas: number[] = [];
    await apagarConta({ db: m.db, r2: semR2.r2, pausa: async (ms) => void esperas.push(ms) }, conta, { aplicar: true });
    expect(esperas).toEqual([5000]);
  });

  it("mostra o plano (aoPlanejar) antes da pausa e de apagar: o script imprime a lista e só então espera os 5 s", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const ordem: string[] = [];
    await apagarConta({ db: m.db, r2: semR2.r2, pausa: async () => void ordem.push("pausa") }, conta, {
      aplicar: true,
      aoPlanejar: (plano) => void ordem.push(`plano:${plano.cascata.find((x) => x.tabela === "drafts")?.linhas}:${m.usuarios.length}`),
    });
    expect(ordem).toEqual(["plano:2:2", "pausa"]);
  });

  it("sem pausa nas dependências (a rota), apaga direto", async () => {
    const m = mundo();
    const conta = await acharContaDoDono(m.db, { userId: USER, workspaceId: WS }, EMAIL);
    const r = await apagarConta({ db: m.db, r2: semR2.r2 }, conta, { aplicar: true });
    expect(r.falhou).toBe(false);
  });
});

describe("apagarMinhaConta: o serviço da rota (a própria conta, com e-mail digitado)", () => {
  const dono = { userId: USER, workspaceId: WS };

  it("e-mail certo: apaga tudo, inclusive as linhas por e-mail da demonstração (direito de apagar, LGPD)", async () => {
    const m = mundo();
    await expect(apagarMinhaConta(dono, EMAIL, { db: m.db, r2: null })).resolves.toEqual({ ok: true });
    expect(m.usuarios.map((u) => u.id)).toEqual([OUTRO_USER]);
    expect(m.linhas("leads")).toEqual([{ email: "outra@exemplo.com.br" }]);
    expect([...m.arquivos.keys()]).toEqual([`founders/midias/${OUTRO_WS}/foto.jpg`]);
  });

  it("e-mail errado: 400 e nada é apagado", async () => {
    const m = mundo();
    await expect(apagarMinhaConta(dono, "errado@exemplo.com.br", { db: m.db, r2: null })).rejects.toMatchObject({ status: 400, codigo: "confirmacao_invalida" });
    expect(m.log).toEqual([]);
  });

  it("há vídeo e o R2 não está configurado: a conferência recusa antes de apagar QUALQUER coisa, e a frase diz que nada foi apagado", async () => {
    const m = mundo({ comVideo: true });
    const erro = await apagarMinhaConta(dono, EMAIL, { db: m.db, r2: null }).catch((e) => e);
    expect(erro).toMatchObject({ status: 502, codigo: "apagar_nao_comecou" });
    expect(erro.message).toMatch(/nada foi apagado/i);
    expect(erro.message).not.toMatch(/R2_|ACCOUNT_ID|bucket/i);
    expect(m.log).toEqual([]);
    expect(m.usuarios.some((u) => u.id === USER)).toBe(true);
  });

  it("o Auth recusa apagar o login: 502 apagar_incompleto, com a frase que a tela mostra (sem texto técnico)", async () => {
    const m = mundo({ falharAoApagarUsuario: true });
    const erro = await apagarMinhaConta(dono, EMAIL, { db: m.db, r2: null }).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroDeApagar);
    expect(erro).toMatchObject({ status: 502, codigo: "apagar_incompleto" });
    expect(erro.message).toMatch(/tente de novo/i);
    expect(erro.message).not.toMatch(/Database error|undefined|\bnull\b/);
    expect(erro.message).not.toContain("—");
  });
});
