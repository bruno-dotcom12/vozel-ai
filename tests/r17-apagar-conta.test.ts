// Rodada 17: scripts/r17-apagar-conta.ts apaga uma conta inteira (o login, o workspace e tudo que cai em cascata) e o que a cascata
// não alcança: os arquivos do Storage (bucket founders: midias/<workspace>/ e <workspace>/; bucket posts: semanal/<pauta>/), os
// vídeos do R2, as pautas guardadas em "analises" (sem ligação por cascata) e, com --incluir-legado, as linhas por e-mail das
// tabelas da demonstração. O núcleo (src/lib/workspace/apagar-conta.ts) roda aqui contra um Supabase e um R2 de mentira;
// nenhuma chamada paga e nenhum banco de verdade.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { aplicarApagar, acharConta, planejarApagar, TABELAS_COM_CASCATA, TABELAS_QUE_FICAM, textoDoPlano, type ClienteR2Apagar } from "@/lib/workspace/apagar-conta";

type Linha = Record<string, unknown>;
const WS = "11111111-1111-4111-8111-111111111111";
const OUTRO_WS = "22222222-2222-4222-8222-222222222222";
const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OUTRO_USER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EMAIL = "Fundadora@Exemplo.com.br";

// ---------- O Supabase de mentira: tabelas, auth e storage, com a cascata do banco ----------

interface Opcoes {
  semLeitura?: string[];
  falharAoRemoverArquivos?: boolean;
  falharAoApagarUsuario?: boolean;
  /** O banco sem a cascata de uma tabela (uma migração futura que esqueça o on delete cascade). */
  semCascataEm?: string[];
}

function mundo(dados: Record<string, Linha[]>, arquivosIniciais: Record<string, Record<string, number>>, opcoes: Opcoes = {}) {
  const tabelas = new Map(Object.entries(dados).map(([k, v]) => [k, v.map((l) => ({ ...l }))]));
  const arquivos = new Map(Object.entries(arquivosIniciais).map(([b, m]) => [b, new Map(Object.entries(m))]));
  const usuarios: { id: string; email: string }[] = [{ id: USER, email: EMAIL.toLowerCase() }, { id: OUTRO_USER, email: "outra@exemplo.com.br" }];
  const log: string[] = [];
  const usuariosPorPagina = 1;

  const linhasDe = (t: string) => tabelas.get(t) ?? [];
  function consulta(tabela: string) {
    let modo: "select" | "delete" = "select";
    let head = false;
    let contar = false;
    const filtros: ((l: Linha) => boolean)[] = [];
    let faixa: [number, number] | null = null;
    const executar = () => {
      if (opcoes.semLeitura?.includes(tabela)) return { data: null, count: null, error: { message: "permission denied for table " + tabela, code: "42501" } };
      const todas = linhasDe(tabela).filter((l) => filtros.every((f) => f(l)));
      if (modo === "delete") {
        log.push(`delete ${tabela} (${todas.length})`);
        tabelas.set(tabela, linhasDe(tabela).filter((l) => !todas.includes(l)));
        return { data: null, count: contar ? todas.length : null, error: null };
      }
      const pagina = faixa ? todas.slice(faixa[0], faixa[1] + 1) : todas;
      return { data: head ? null : pagina, count: contar ? todas.length : null, error: null };
    };
    const q = {
      select: (_c?: string, o?: { count?: string; head?: boolean }) => ((head = !!o?.head), (contar = !!o?.count), q),
      delete: (o?: { count?: string }) => ((modo = "delete"), (contar = !!o?.count), q),
      eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v), q),
      neq: (c: string, v: unknown) => (filtros.push((l) => l[c] !== v), q),
      in: (c: string, vs: unknown[]) => (filtros.push((l) => vs.includes(l[c])), q),
      range: (a: number, b: number) => ((faixa = [a, b]), q),
      limit: () => q,
      maybeSingle: async () => {
        const r = executar();
        return { data: (r.data as Linha[] | null)?.[0] ?? null, error: r.error };
      },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(executar()).then(res, rej),
    };
    return q;
  }

  /** O que o banco faz ao apagar o usuário: o workspace dele e tudo que cai em cascata (e set null nas três que ficam). */
  function cascata(userId: string) {
    const ws = linhasDe("workspaces").find((w) => w.owner_user_id === userId)?.id;
    for (const t of TABELAS_COM_CASCATA) if (!opcoes.semCascataEm?.includes(t)) tabelas.set(t, linhasDe(t).filter((l) => l.workspace_id !== ws));
    for (const t of TABELAS_QUE_FICAM) tabelas.set(t, linhasDe(t).map((l) => (l.workspace_id === ws ? { ...l, workspace_id: null } : l)));
    tabelas.set("workspaces", linhasDe("workspaces").filter((w) => w.id !== ws));
  }

  const client = {
    from: consulta,
    auth: {
      admin: {
        listUsers: async ({ page = 1 }: { page?: number; perPage?: number } = {}) => ({ data: { users: usuarios.slice((page - 1) * usuariosPorPagina, page * usuariosPorPagina) }, error: null }),
        getUserById: async (id: string) => {
          const u = usuarios.find((x) => x.id === id);
          return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: "User not found" } };
        },
        deleteUser: async (id: string) => {
          if (opcoes.falharAoApagarUsuario) return { data: null, error: { message: "Database error deleting user" } };
          log.push(`auth.deleteUser ${id}`);
          cascata(id);
          usuarios.splice(usuarios.findIndex((u) => u.id === id), 1);
          return { data: { user: null }, error: null };
        },
      },
    },
    storage: {
      from: (bucket: string) => ({
        list: async (pasta: string, o: { limit?: number; offset?: number } = {}) => {
          const todos = [...(arquivos.get(bucket) ?? new Map())];
          const prefixo = pasta ? `${pasta}/` : "";
          const nomes = new Map<string, { id: string | null; bytes: number }>();
          for (const [caminho, bytes] of todos) {
            if (!caminho.startsWith(prefixo)) continue;
            const resto = caminho.slice(prefixo.length);
            const [primeiro, ...mais] = resto.split("/");
            if (mais.length) nomes.set(primeiro, { id: null, bytes: 0 });
            else nomes.set(primeiro, { id: caminho, bytes });
          }
          const itens = [...nomes].map(([name, v]) => ({ name, id: v.id, metadata: v.id ? { size: v.bytes } : null }));
          return { data: itens.slice(o.offset ?? 0, (o.offset ?? 0) + (o.limit ?? 100)), error: null };
        },
        remove: async (caminhos: string[]) => {
          if (opcoes.falharAoRemoverArquivos) return { data: null, error: { message: "storage indisponível" } };
          log.push(`storage remove ${bucket} (${caminhos.length})`);
          for (const c of caminhos) arquivos.get(bucket)?.delete(c);
          return { data: caminhos.map((name) => ({ name })), error: null };
        },
      }),
    },
  };
  return { db: client as unknown as SupabaseClient, tabelas, arquivos, log, usuarios, linhasDe };
}

function r2DeMentira(objetos: Record<string, number>, falharAoApagar = false) {
  const guardados = new Map(Object.entries(objetos));
  const log: string[] = [];
  const cliente: ClienteR2Apagar = {
    listar: async (prefixo) => [...guardados].filter(([k]) => k.startsWith(prefixo)).map(([key, bytes]) => ({ key, bytes })),
    apagar: async (key) => {
      if (falharAoApagar) throw new Error("R2 respondeu 500");
      log.push(`r2 apagar ${key}`);
      guardados.delete(key);
    },
    abortarEnvio: async (key, uploadId) => void log.push(`r2 abortar ${key} ${uploadId}`),
  };
  return { cliente, guardados, log };
}

const video = (id: string, extra: Linha = {}) => ({ id, workspace_id: WS, r2_key: `videos/${WS}/${id}/original.mp4`, mp4_key: `videos/${WS}/${id}/final.mp4`, upload_id: null, estado: "renderizado", ...extra });

function dadosBase(): Record<string, Linha[]> {
  return {
    workspaces: [{ id: WS, owner_user_id: USER }, { id: OUTRO_WS, owner_user_id: OUTRO_USER }],
    lotes_gerados: [{ workspace_id: WS, analise_id: "pauta-minha-1" }, { workspace_id: WS, analise_id: "pauta-minha-2" }, { workspace_id: WS, analise_id: "pauta-dividida" }, { workspace_id: OUTRO_WS, analise_id: "pauta-dividida" }, { workspace_id: OUTRO_WS, analise_id: "pauta-do-outro" }],
    decisoes_posts: [{ workspace_id: WS, analise_id: "pauta-minha-1", post_id: "p1" }, { workspace_id: WS, analise_id: "pauta-minha-1", post_id: "p2" }, { workspace_id: OUTRO_WS, analise_id: "pauta-do-outro", post_id: "p1" }],
    midias: [{ workspace_id: WS, id: "m1" }, { workspace_id: OUTRO_WS, id: "m2" }],
    conta_videos: [video("v1"), video("v2", { estado: "enviando", mp4_key: null, upload_id: "upload-abc" })],
    conta_entrevistas: [{ workspace_id: OUTRO_WS }],
    zernio_perfis: [{ workspace_id: WS, perfil_id: "zernio-perfil-9" }],
    redes_conectadas: [{ workspace_id: WS, rede: "instagram", conta_id: "ig-1", usuario: "fundadora" }],
    billing_customers: [{ workspace_id: WS, customer_id: "cus_123" }],
    canva_conexoes: [{ workspace_id: WS }],
    custos_ia: [{ id: 1, workspace_id: WS, email: null }, { id: 2, workspace_id: WS, email: EMAIL.toLowerCase() }, { id: 3, workspace_id: OUTRO_WS, email: null }],
    billing_events: [{ workspace_id: WS, event_id: "evt_1" }],
    billing_risks: [],
    analises: [{ id: "pauta-minha-1", email: null }, { id: "pauta-minha-2", email: null }, { id: "pauta-dividida", email: null }, { id: "pauta-do-outro", email: null }, { id: "pauta-demo", email: EMAIL.toLowerCase() }],
    leads: [{ email: EMAIL.toLowerCase(), nome: "Fundadora" }, { email: "outra@exemplo.com.br" }],
    uso: [{ email: EMAIL.toLowerCase() }, { email: EMAIL.toLowerCase() }],
    validacao: [],
    convites: [{ email: EMAIL.toLowerCase() }],
  };
}
const arquivosBase = () => ({
  founders: {
    [`midias/${WS}/m1.jpg`]: 1000,
    [`midias/${WS}/m1.recorte.jpg`]: 400,
    [`midias/${WS}/envio/x1`]: 5000,
    [`${WS}/raw/g1.webm`]: 20_000,
    [`midias/${OUTRO_WS}/m2.jpg`]: 900,
    [`${OUTRO_WS}/raw/g2.webm`]: 800,
  },
  posts: {
    "semanal/pauta-minha-1/p1.png": 300,
    "semanal/pauta-dividida/p1.png": 310,
    "semanal/pauta-do-outro/p1.png": 320,
    "ia/aleatoria.jpg": 100,
  },
});
const r2Base = () => ({ [`videos/${WS}/v1/original.mp4`]: 1_000_000, [`videos/${WS}/v1/final.mp4`]: 500_000, [`videos/${WS}/v2/orfao.mp4`]: 10, [`videos/${OUTRO_WS}/v9/original.mp4`]: 777 });

// ---------- Achar a conta ----------

describe("acharConta", () => {
  it("pelo id do workspace: o dono e o e-mail dele", async () => {
    const m = mundo(dadosBase(), {});
    expect(await acharConta(m.db, { workspace: WS })).toEqual({ workspaceId: WS, userId: USER, email: EMAIL.toLowerCase(), existe: true });
  });

  it("pelo e-mail, sem diferenciar maiúscula, andando pelas páginas de usuários", async () => {
    const m = mundo(dadosBase(), {});
    expect(await acharConta(m.db, { email: EMAIL })).toMatchObject({ workspaceId: WS, userId: USER, existe: true });
    expect(await acharConta(m.db, { email: " outra@EXEMPLO.com.br " })).toMatchObject({ workspaceId: OUTRO_WS, userId: OUTRO_USER });
  });

  it("e-mail sem conta: erro claro; workspace que não existe mais: segue só para limpar arquivos", async () => {
    const m = mundo(dadosBase(), {});
    await expect(acharConta(m.db, { email: "ninguem@exemplo.com.br" })).rejects.toThrow(/nenhum usuário/i);
    const sumido = "99999999-9999-4999-8999-999999999999";
    expect(await acharConta(m.db, { workspace: sumido })).toEqual({ workspaceId: sumido, userId: null, email: null, existe: false });
  });

  it("exige --workspace (uuid) ou --email, e só um dos dois", async () => {
    const m = mundo(dadosBase(), {});
    await expect(acharConta(m.db, {})).rejects.toThrow(/--workspace.*--email/);
    await expect(acharConta(m.db, { workspace: "nao-e-uuid" })).rejects.toThrow(/uuid/i);
    await expect(acharConta(m.db, { workspace: WS, email: EMAIL })).rejects.toThrow(/só um/i);
  });
});

// ---------- O plano (seco) ----------

describe("planejarApagar: o que seria apagado", () => {
  const preparar = async (opcoes: Opcoes = {}, incluirLegado = false, comR2 = true) => {
    const m = mundo(dadosBase(), arquivosBase(), opcoes);
    const r2 = r2DeMentira(r2Base());
    const deps = { db: m.db, r2: comR2 ? r2.cliente : null };
    const conta = await acharConta(m.db, { workspace: WS });
    const plano = await planejarApagar(deps, conta, { incluirLegado });
    return { m, r2, deps, conta, plano };
  };

  it("conta as linhas de cada tabela da conta, só as do workspace dela", async () => {
    const { plano } = await preparar();
    const por = Object.fromEntries(plano.cascata.map((t) => [t.tabela, t.linhas]));
    expect(por.lotes_gerados).toBe(3);
    expect(por.decisoes_posts).toBe(2);
    expect(por.midias).toBe(1);
    expect(por.conta_videos).toBe(2);
    expect(por.conta_entrevistas).toBe(0);
    expect(plano.cascata.map((t) => t.tabela)).toEqual([...TABELAS_COM_CASCATA]);
  });

  it("tabela que a service role não lê aparece como não lida, sem derrubar o plano", async () => {
    const { plano } = await preparar({ semLeitura: ["midias"] });
    expect(plano.cascata.find((t) => t.tabela === "midias")).toMatchObject({ linhas: null, erro: expect.stringMatching(/permission denied/) });
    expect(plano.cascata.find((t) => t.tabela === "lotes_gerados")?.linhas).toBe(3);
  });

  it("as três tabelas que ficam (billing_events, billing_risks, custos_ia) vêm separadas, com o motivo, e as de custos com o e-mail", async () => {
    const { plano } = await preparar();
    expect(plano.ficam.map((t) => [t.tabela, t.linhas])).toEqual([["billing_events", 1], ["billing_risks", 0], ["custos_ia", 2]]);
    expect(plano.ficam.find((t) => t.tabela === "custos_ia")?.motivo).toMatch(/só lê/i);
  });

  it("as pautas da conta (analises) saem pelos ids guardados nas tabelas da conta; a que outra conta também usa não entra", async () => {
    const { plano } = await preparar();
    expect([...plano.analises.apagar].sort()).toEqual(["pauta-minha-1", "pauta-minha-2"]);
    expect(plano.analises.compartilhadas).toEqual(["pauta-dividida"]);
  });

  it("lista os arquivos só desta conta: founders (midias/<ws> e <ws>) e as imagens semanais das pautas dela; nada de outro workspace", async () => {
    const { plano } = await preparar();
    const caminhos = plano.arquivos.flatMap((g) => g.arquivos.map((a) => `${g.bucket}:${a.caminho}`)).sort();
    expect(caminhos).toEqual([
      `founders:${WS}/raw/g1.webm`,
      `founders:midias/${WS}/envio/x1`,
      `founders:midias/${WS}/m1.jpg`,
      `founders:midias/${WS}/m1.recorte.jpg`,
      "posts:semanal/pauta-minha-1/p1.png",
    ].sort());
    expect(caminhos.some((c) => c.includes(OUTRO_WS) || c.includes("pauta-dividida") || c.includes("pauta-do-outro") || c.includes("ia/aleatoria"))).toBe(false);
  });

  it("vídeos: as chaves das linhas e o que o R2 tem sob videos/<ws>/ (inclusive o órfão sem linha), e os envios em partes", async () => {
    const { plano } = await preparar();
    expect(plano.videos.configurado).toBe(true);
    expect(plano.videos.chaves.map((c) => c.key).sort()).toEqual([`videos/${WS}/v1/final.mp4`, `videos/${WS}/v1/original.mp4`, `videos/${WS}/v2/orfao.mp4`].sort());
    expect(plano.videos.envios).toEqual([{ key: `videos/${WS}/v2/original.mp4`, uploadId: "upload-abc" }]);
  });

  it("sem as chaves do R2: lista as chaves das linhas, avisa que não olhou o bucket e nunca finge ter apagado", async () => {
    const { plano } = await preparar({}, false, false);
    expect(plano.videos.configurado).toBe(false);
    expect(plano.videos.chaves.map((c) => c.key).sort()).toEqual([`videos/${WS}/v1/final.mp4`, `videos/${WS}/v1/original.mp4`].sort());
    expect(plano.videos.aviso).toMatch(/R2.*não está configurado/i);
  });

  it("as tabelas legadas por e-mail (leads, uso, validacao, analises da demo) só entram no que apaga com --incluir-legado", async () => {
    const sem = await preparar();
    expect(sem.plano.legado.map((l) => [l.tabela, l.linhas, l.apagar])).toEqual([["leads", 1, false], ["uso", 2, false], ["validacao", 0, false], ["analises", 1, false]]);
    const com = await preparar({}, true);
    expect(com.plano.legado.every((l) => l.apagar)).toBe(true);
  });

  it("não apaga nada: só lê", async () => {
    const { m, r2 } = await preparar();
    expect(m.log).toEqual([]);
    expect(r2.log).toEqual([]);
  });

  it("o texto do plano diz o que apaga, o que fica, o que não cobre (com os ids externos), o SQL do que a service role não apaga e o comando", async () => {
    const { plano } = await preparar();
    const t = textoDoPlano(plano, false);
    expect(t).toContain(WS);
    expect(t).toContain(EMAIL.toLowerCase());
    expect(t).toMatch(/lotes_gerados\s+3/);
    expect(t).toMatch(/pauta-dividida/); // a que outra conta usa, avisada
    expect(t).toMatch(/Seco: nada foi apagado/);
    expect(t).toContain(`npx tsx --env-file=.env.local scripts/r17-apagar-conta.ts --workspace ${WS} --aplicar`);
    // O que a cascata e o script não alcançam, dito com o dado para a pessoa agir à mão:
    expect(t).toContain("zernio-perfil-9");
    expect(t).toContain("cus_123");
    expect(t).toMatch(/Canva/);
    expect(t).toContain(`delete from public.custos_ia where workspace_id = '${WS}' or email = '${EMAIL.toLowerCase()}';`);
    expect(t).toMatch(/convite/i);
    expect(t).not.toMatch(/—|–/);
  });
});

// ---------- Apagar ----------

describe("aplicarApagar: apaga na ordem certa e confere", () => {
  const rodar = async (opcoes: Opcoes = {}, incluirLegado = false, r2Falha = false) => {
    const m = mundo(dadosBase(), arquivosBase(), opcoes);
    const r2 = r2DeMentira(r2Base(), r2Falha);
    const pausa = vi.fn(async () => undefined);
    const deps = { db: m.db, r2: r2.cliente, pausa };
    const conta = await acharConta(m.db, { workspace: WS });
    const plano = await planejarApagar(deps, conta, { incluirLegado });
    const resultado = await aplicarApagar(deps, plano);
    return { m, r2, pausa, plano, resultado, deps };
  };

  it("apaga os arquivos desta conta, os vídeos do R2, as pautas, e o login por último (que leva o workspace e a cascata)", async () => {
    const { m, r2, resultado } = await rodar();
    expect(resultado.contaApagada).toBe(true);
    expect(resultado.restos).toEqual([]);
    // Só o que é desta conta saiu; o resto continua.
    expect([...(m.arquivos.get("founders")?.keys() ?? [])].sort()).toEqual([`midias/${OUTRO_WS}/m2.jpg`, `${OUTRO_WS}/raw/g2.webm`].sort());
    expect([...(m.arquivos.get("posts")?.keys() ?? [])].sort()).toEqual(["ia/aleatoria.jpg", "semanal/pauta-dividida/p1.png", "semanal/pauta-do-outro/p1.png"].sort());
    expect([...r2.guardados.keys()]).toEqual([`videos/${OUTRO_WS}/v9/original.mp4`]);
    expect(r2.log).toContain(`r2 abortar videos/${WS}/v2/original.mp4 upload-abc`);
    expect(m.linhasDe("analises").map((a) => a.id).sort()).toEqual(["pauta-demo", "pauta-dividida", "pauta-do-outro"]);
    expect(m.linhasDe("workspaces").map((w) => w.id)).toEqual([OUTRO_WS]);
    expect(m.linhasDe("lotes_gerados").every((l) => l.workspace_id === OUTRO_WS)).toBe(true);
    expect(m.usuarios.map((u) => u.id)).toEqual([OUTRO_USER]);
    // As três que ficam perdem o vínculo com o workspace; a do outro workspace não muda.
    expect(m.linhasDe("custos_ia").map((l) => l.workspace_id)).toEqual([null, null, OUTRO_WS]);
  });

  it("o login é a última coisa apagada, depois de arquivos, R2 e pautas", async () => {
    const { m, r2 } = await rodar();
    const ordem = m.log.map((l) => l.split(" ")[0] + " " + (l.split(" ")[1] ?? ""));
    expect(ordem.at(-1)).toMatch(/^auth\.deleteUser/);
    expect(m.log.findIndex((l) => l.startsWith("storage remove"))).toBeLessThan(m.log.findIndex((l) => l.startsWith("auth.deleteUser")));
    expect(m.log.findIndex((l) => l === "delete analises (2)")).toBeLessThan(m.log.findIndex((l) => l.startsWith("auth.deleteUser")));
    expect(r2.log.length).toBeGreaterThan(0);
  });

  it("espera um instante antes de apagar (dá tempo de Ctrl+C) e só quando é para apagar", async () => {
    const { pausa } = await rodar();
    expect(pausa).toHaveBeenCalledTimes(1);
  });

  it("não toca no legado sem a flag (leads, uso, analises da demo, convite) e toca com ela, menos o convite", async () => {
    const sem = await rodar();
    expect(sem.m.linhasDe("leads")).toHaveLength(2);
    expect(sem.m.linhasDe("uso")).toHaveLength(2);
    expect(sem.m.linhasDe("convites")).toHaveLength(1);
    const com = await rodar({}, true);
    expect(com.m.linhasDe("leads").map((l) => l.email)).toEqual(["outra@exemplo.com.br"]);
    expect(com.m.linhasDe("uso")).toHaveLength(0);
    expect(com.m.linhasDe("analises").map((a) => a.id)).not.toContain("pauta-demo");
    expect(com.m.linhasDe("convites")).toHaveLength(1); // o convite fica: apague à mão se quiser revogar
  });

  it("falha ao remover arquivos: para antes de apagar o login (nada se perde, e rodar de novo completa)", async () => {
    const { m, resultado } = await rodar({ falharAoRemoverArquivos: true });
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.passos.find((p) => !p.ok)?.mensagem).toMatch(/storage indisponível/);
    expect(m.usuarios.map((u) => u.id)).toContain(USER);
    expect(m.linhasDe("workspaces").map((w) => w.id)).toContain(WS);
  });

  it("falha ao apagar vídeo do R2: para antes do login e diz qual chave", async () => {
    const { m, resultado } = await rodar({}, false, true);
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.passos.find((p) => !p.ok)?.mensagem).toMatch(/videos\/.*R2 respondeu 500/);
    expect(m.usuarios.map((u) => u.id)).toContain(USER);
  });

  it("sem as chaves do R2 e com vídeos nas linhas, recusa apagar (os vídeos ficariam órfãos para sempre) e diz o que configurar", async () => {
    const m = mundo(dadosBase(), arquivosBase());
    const deps = { db: m.db, r2: null, pausa: async () => undefined };
    const plano = await planejarApagar(deps, await acharConta(m.db, { workspace: WS }), { incluirLegado: false });
    const resultado = await aplicarApagar(deps, plano);
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.passos.find((p) => !p.ok)?.mensagem).toMatch(/R2_ACCOUNT_ID/);
    expect(m.log).toEqual([]); // não apagou nem os arquivos: ou apaga tudo ou nada começa
  });

  it("sem as chaves do R2 e sem nenhum vídeo, apaga normalmente", async () => {
    const dados = dadosBase();
    dados.conta_videos = [];
    const m = mundo(dados, arquivosBase());
    const deps = { db: m.db, r2: null, pausa: async () => undefined };
    const plano = await planejarApagar(deps, await acharConta(m.db, { workspace: WS }), { incluirLegado: false });
    expect((await aplicarApagar(deps, plano)).contaApagada).toBe(true);
  });

  it("depois de apagar, confere o que ainda existe e diz (aqui uma tabela que não caiu em cascata)", async () => {
    const { resultado } = await rodar({ semCascataEm: ["decisoes_posts"] });
    expect(resultado.contaApagada).toBe(true);
    expect(resultado.restos).toEqual(["decisoes_posts: 2 linha(s)"]);
  });

  it("falha ao apagar o login: diz que o resto já foi apagado e que dá para rodar de novo", async () => {
    const { resultado } = await rodar({ falharAoApagarUsuario: true });
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.passos.at(-1)).toMatchObject({ ok: false });
    expect(resultado.passos.at(-1)?.mensagem).toMatch(/Database error deleting user.*rode de novo/i);
  });

  it("rodar de novo depois de apagar: workspace sumido, sem arquivos, nada a fazer e sem erro", async () => {
    const { m, deps } = await rodar();
    const conta = await acharConta(m.db, { workspace: WS });
    expect(conta.existe).toBe(false);
    const plano = await planejarApagar(deps, conta, { incluirLegado: false });
    expect(plano.arquivos.flatMap((g) => g.arquivos)).toEqual([]);
    expect(plano.videos.chaves).toEqual([]);
    const resultado = await aplicarApagar(deps, plano);
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.restos).toEqual([]);
    expect(textoDoPlano(plano, true)).toMatch(/não existe mais/i);
  });

  it("recusa apagar se não conseguiu listar um dos lugares (não deixa arquivo para trás sem avisar)", async () => {
    const m = mundo(dadosBase(), arquivosBase());
    const dbQuebrado = { ...(m.db as object), storage: { from: () => ({ list: async () => ({ data: null, error: { message: "Bucket not found" } }), remove: async () => ({ data: [], error: null }) }) } } as unknown as SupabaseClient;
    const deps = { db: dbQuebrado, r2: null, pausa: async () => undefined };
    const conta = await acharConta(m.db, { workspace: WS });
    const plano = await planejarApagar(deps, conta, { incluirLegado: false });
    expect(plano.arquivos.some((g) => g.erro)).toBe(true);
    const resultado = await aplicarApagar(deps, plano);
    expect(resultado.contaApagada).toBe(false);
    expect(resultado.passos[0].mensagem).toMatch(/Bucket not found/);
    expect(m.usuarios.map((u) => u.id)).toContain(USER);
  });
});

// ---------- A lista de tabelas acompanha o banco ----------

describe("as tabelas da conta acompanham as migrações", () => {
  const sql = readdirSync(path.join(process.cwd(), "supabase/migrations")).sort().map((f) => readFileSync(path.join(process.cwd(), "supabase/migrations", f), "utf8")).join("\n");
  const comWorkspace = [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)\s*\(([\s\S]*?)\n\);/gi)].filter((m) => /^\s*workspace_id\s/m.test(m[2])).map((m) => m[1]);

  it("toda tabela com workspace_id está na lista de cascata ou na das que ficam: tabela nova obriga a atualizar o script", () => {
    expect(comWorkspace.length).toBeGreaterThan(40);
    const conhecidas = new Set<string>([...TABELAS_COM_CASCATA, ...TABELAS_QUE_FICAM]);
    expect(comWorkspace.filter((t) => !conhecidas.has(t))).toEqual([]);
  });

  it("o login leva o workspace: workspaces.owner_user_id tem on delete cascade para auth.users, e nada barra a cascata (sem on delete restrict nem gatilho de apagar)", () => {
    expect(sql).toMatch(/create table public\.workspaces \([\s\S]*?owner_user_id uuid not null unique references auth\.users\(id\) on delete cascade/i);
    expect(sql).not.toMatch(/on delete restrict/i);
    expect(sql).not.toMatch(/(?:before|after) delete on/i);
  });

  it("e a lista não cita tabela que não existe", () => {
    const todas = new Set([...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/gi)].map((m) => m[1]));
    expect([...TABELAS_COM_CASCATA, ...TABELAS_QUE_FICAM].filter((t) => !todas.has(t))).toEqual([]);
  });

  it("as que ficam são as de set null, e as de cascata têm on delete cascade para o workspace", () => {
    for (const t of TABELAS_QUE_FICAM) expect(sql).toMatch(new RegExp(`create table (?:public\\.)?${t}[\\s\\S]*?workspace_id uuid references public\\.workspaces\\(id\\) on delete set null`, "i"));
    const semCascata = TABELAS_COM_CASCATA.filter((t) => !new RegExp(`create table (?:public\\.)?${t}\\s*\\([\\s\\S]*?(?:workspace_id\\s+uuid[^\\n]*references public\\.workspaces\\(id\\) on delete cascade|references public\\.drafts \\(?workspace_id)`, "i").test(sql) && t !== "draft_versions");
    expect(semCascata).toEqual([]);
  });
});
