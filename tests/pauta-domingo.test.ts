import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Supabase de mentira da service role: as tabelas que o cron lê, as RPCs da migração 202609300041 e o admin de auth.
// generateLink, verifyOtp e signOut são espiões: o cron nunca pode abrir sessão em nome do cliente.
const sb = vi.hoisted(() => {
  const WS = "33333333-3333-4333-8333-333333333333";
  const DONO = "22222222-2222-4222-8222-222222222222";
  const estado = {
    envios: new Map<string, { status: string; tentativas: number; custo: number; analise?: string; email?: string; erro?: string | null }>(),
    config: new Map<string, { ligado: boolean; hora: number; descadastrado_em?: string | null }>(),
  };
  const auth = {
    admin: {
      getUserById: vi.fn(async (id: string) => ({ data: { user: id === DONO ? { id, email: "dono@exemplo.com" } : null }, error: null })),
      generateLink: vi.fn(async () => ({ data: null, error: new Error("proibido") })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    verifyOtp: vi.fn(async () => ({ data: null, error: new Error("proibido") })),
    getUser: vi.fn(async () => ({ data: { user: null }, error: new Error("sem sessão") })),
  };
  const tabela = (nome: string) => {
    const linhas = () => {
      if (nome === "lotes_gerados") return [{ workspace_id: WS, analise_id: "PautaAnterior", criado_em: "2026-09-27T12:00:00Z" }];
      if (nome === "email_semanal") return [...estado.config.entries()].map(([workspace_id, c]) => ({ workspace_id, ...c }));
      if (nome === "workspaces") return [{ id: WS, owner_user_id: DONO }];
      return [];
    };
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "in", "gte"]) q[m] = () => q;
    q.maybeSingle = async () => ({ data: linhas()[0] ?? null, error: null });
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: linhas(), error: null }).then(res);
    return q;
  };
  const rpc = vi.fn(async (nome: string, a: Record<string, unknown>) => {
    const chave = `${a.p_workspace_id}/${a.p_semana}`;
    if (nome === "reservar_envio_semanal") {
      const e = estado.envios.get(chave);
      if (!e) { estado.envios.set(chave, { status: "gerando", tentativas: 1, custo: 0 }); return { data: true, error: null }; }
      if (e.status === "falhou" && e.tentativas < 2) { Object.assign(e, { status: "gerando", tentativas: e.tentativas + 1 }); return { data: true, error: null }; }
      return { data: false, error: null };
    }
    if (nome === "concluir_envio_semanal") {
      const e = estado.envios.get(chave)!;
      Object.assign(e, { status: a.p_status, analise: a.p_analise_id, email: a.p_email_id, erro: a.p_erro, custo: e.custo + Number(a.p_custo_usd ?? 0) });
      return { data: true, error: null };
    }
    if (nome === "descadastrar_email_semanal") {
      estado.config.set(String(a.p_workspace_id), { ligado: false, hora: 9, descadastrado_em: "agora" });
      return { data: a.p_workspace_id === WS, error: null };
    }
    return { data: null, error: new Error(`rpc ${nome}`) };
  });
  const cliente = { from: vi.fn(tabela), rpc, auth };
  return { WS, DONO, estado, auth, rpc, cliente };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => sb.cliente) }));
// Nenhum cliente de sessão (cookie) pode ser criado pelo cron.
const sessao = vi.hoisted(() => ({ createSessionClient: vi.fn(async () => { throw new Error("o cron não pode abrir sessão"); }) }));
vi.mock("@/lib/auth/server", () => sessao);
vi.mock("@/lib/store", () => ({ store: { buscarAnalise: vi.fn(async () => ({ ...base(), id: "PautaAnterior" })) } }));
// A geração e o que ela lê da conta: com o contexto de servidor, sem sessão.
const motor = vi.hoisted(() => ({ analisar: vi.fn() }));
vi.mock("@/lib/engine", async (original) => ({ ...(await original<typeof import("@/lib/engine")>()), analisar: motor.analisar }));
vi.mock("@/lib/engine/conta", () => ({ ligacoesDaConta: vi.fn(() => ({})) }));
vi.mock("@/lib/workspace/contexto", () => ({ carregarContexto: vi.fn(async () => ({ dados: { perfil_alvo: "founder", founder: { nome: "Ana" } }, versao: 1 })) }));
vi.mock("@/lib/entrevista", async (original) => ({
  ...(await original<typeof import("@/lib/entrevista")>()),
  entrevistaDaSemana: vi.fn(async () => ({ id: "e1", semana: "2026-09-28", perguntas: [{ id: "q1", texto: "Já respondida?", motivo: "" }, { id: "q2", texto: "O que mudou na semana?", motivo: "" }], respostas: { q1: { tipo: "texto", texto: "sim", em: "" } }, status: "aberta", criado_em: "" })),
}));
vi.mock("@/lib/imagem/armazenamento", () => ({ armazenamentoSupabase: () => null, BUCKET: "posts" }));
const envio = vi.hoisted(() => ({ enviarEmail: vi.fn(async () => "email_1") }));
vi.mock("@/lib/semanal/resend", async (original) => ({ ...(await original<typeof import("@/lib/semanal/resend")>()), enviarEmail: envio.enviarEmail }));

// Os módulos que o serviço importa sob demanda carregam aqui, na coleta: import dentro do teste conta no tempo dele.
import "@/lib/engine";
import "@/lib/engine/conta";
import "@/lib/entrevista";
import "@/lib/imagem/armazenamento";
import "@/lib/llm/medidor";
import "@/lib/motor/contrato";
import "@/lib/publicacao/imagens";
import "@/lib/workspace/contexto";
import "@/lib/workspace/servidor";
import { DEMOS } from "@/lib/engine/demo";
import { GET as cron } from "@/app/api/cron/pauta-domingo/route";
import { POST as descadastro } from "@/app/api/email/descadastro/route";
import { execucaoDoServidor } from "@/lib/workspace/servidor";
import { mascararEmail, nomeConfiavel, semanaDaPauta, tokenDescadastro, workspaceDoToken } from "@/lib/semanal";
import type { Analise } from "@/lib/types";

function base(): Analise {
  return structuredClone(DEMOS[0]) as unknown as Analise;
}

const ENV: Record<string, string> = {
  CONTA_ENABLED: "1", EMAIL_SEMANAL_ENABLED: "1", RESEND_API_KEY: "re_teste", EMAIL_SEMANAL_REMETENTE: "vozel.ai <ola@exemplo.com>",
  CRON_SECRET: "segredo-do-cron", APP_ORIGIN: "https://app.teste", NEXT_PUBLIC_SUPABASE_URL: "https://sb.teste",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", FREQUENCY_HMAC_KEY: "chave-de-teste-com-mais-de-32-caracteres!!",
};
// Domingo, 29 de setembro não é: 4 de outubro de 2026, 10h em Brasília.
const DOMINGO_10H = new Date("2026-10-04T13:00:00Z");

beforeEach(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(DOMINGO_10H);
  sb.estado.envios.clear();
  sb.estado.config.clear();
  vi.clearAllMocks();
  motor.analisar.mockImplementation(async () => {
    // A geração roda no contexto de servidor da conta, sem sessão.
    expect(execucaoDoServidor({ userId: sb.DONO, workspaceId: sb.WS })).toBe(true);
    return { ...base(), id: "PautaNova" };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const chamarCron = (auth?: string) => cron(new Request("https://app.teste/api/cron/pauta-domingo", { headers: auth ? { authorization: auth } : {} }));

describe("cron da pauta de domingo", () => {
  it("sem o CRON_SECRET certo, 401 e nada roda", async () => {
    expect((await chamarCron()).status).toBe(401);
    expect((await chamarCron("Bearer errado")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await chamarCron("Bearer ")).status).toBe(401);
    expect(sb.rpc).not.toHaveBeenCalled();
    expect(motor.analisar).not.toHaveBeenCalled();
  });

  it("gera e manda sem abrir sessão do dono: nada de generateLink, verifyOtp, signOut ou cookie", async () => {
    const r = await (await chamarCron("Bearer segredo-do-cron")).json();
    expect(r).toEqual({ enviadas: 1, falhas: 0, puladas: 0 });
    expect(sb.auth.admin.generateLink).not.toHaveBeenCalled();
    expect(sb.auth.verifyOtp).not.toHaveBeenCalled();
    expect(sb.auth.admin.signOut).not.toHaveBeenCalled();
    expect(sessao.createSessionClient).not.toHaveBeenCalled();
    // O e-mail vai para o dono, com o descadastro em um clique e a pergunta ainda sem resposta.
    const [e] = envio.enviarEmail.mock.calls[0] as unknown as [{ para: string; texto: string; cabecalhos: Record<string, string> }];
    expect(e.para).toBe("dono@exemplo.com");
    expect(e.cabecalhos["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(e.cabecalhos["List-Unsubscribe"]).toMatch(/^<https:\/\/app\.teste\/api\/email\/descadastro\?t=/);
    expect(e.texto).toContain("O que mudou na semana?");
    expect(sb.estado.envios.get(`${sb.WS}/${semanaDaPauta(DOMINGO_10H)}`)).toMatchObject({ status: "enviado", analise: "PautaNova", email: "email_1" });
  });

  it("uma pauta por semana; falha repete uma vez só; hora ainda não chegou e fora do domingo, nada", async () => {
    await chamarCron("Bearer segredo-do-cron");
    expect(await (await chamarCron("Bearer segredo-do-cron")).json()).toEqual({ enviadas: 0, falhas: 0, puladas: 1 });
    expect(motor.analisar).toHaveBeenCalledTimes(1);

    sb.estado.envios.clear();
    motor.analisar.mockRejectedValue(new Error("fora do ar"));
    expect((await (await chamarCron("Bearer segredo-do-cron")).json()).falhas).toBe(1);
    expect((await (await chamarCron("Bearer segredo-do-cron")).json()).falhas).toBe(1);
    expect(await (await chamarCron("Bearer segredo-do-cron")).json()).toEqual({ enviadas: 0, falhas: 0, puladas: 1 });
    expect(motor.analisar).toHaveBeenCalledTimes(3);

    sb.estado.envios.clear();
    sb.estado.config.set(sb.WS, { ligado: true, hora: 18 });
    expect((await (await chamarCron("Bearer segredo-do-cron")).json()).puladas).toBe(0);
    vi.setSystemTime(new Date("2026-10-05T13:00:00Z"));
    expect((await (await chamarCron("Bearer segredo-do-cron")).json()).motivo).toBe("hoje não é domingo");
  });

  it("R7/R8: nome só da pessoa (dado do site não vira nome) e todos os posts da pauta na conta do e-mail", async () => {
    const marca = { nome: "Método Claro", dominio: "metodo-claro.com", title: "Método Claro: protocolos práticos", description: "", headings: { h1: [], h2: [] } };
    expect(nomeConfiavel({ founder: { nome: "Protocolo Menopausa" } } as never, marca as never)).toBeNull();
    expect(nomeConfiavel({ perfis: { founder: { nome: "Ana Souza" } }, founder: { nome: "Protocolo Menopausa" } } as never, marca as never)).toBe("Ana");
    expect(nomeConfiavel({ founder: { nome: "Método Claro" } } as never, marca as never)).toBeNull();
    expect(nomeConfiavel({} as never, marca as never)).toBeNull();
    motor.analisar.mockImplementation(async () => {
      const b = base();
      return { ...b, id: "PautaNova", posts: [...b.posts, ...b.posts].slice(0, 8).map((p, i) => ({ ...p, id: `PautaNova-p${i + 1}` })) };
    });
    await chamarCron("Bearer segredo-do-cron");
    const [e] = envio.enviarEmail.mock.calls[0] as unknown as [{ texto: string; assunto: string }];
    expect(e.texto).toContain("8 posts");
    expect(e.texto).toContain("E mais 2 posts");
  });

  it("descadastro em um clique pelo token assinado; token alterado não vale", async () => {
    const t = tokenDescadastro(sb.WS);
    expect(workspaceDoToken(t)).toBe(sb.WS);
    expect(workspaceDoToken(t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"))).toBeNull();
    const umClique = await descadastro(new Request(`https://app.teste/api/email/descadastro?t=${t}`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click",
    }));
    expect(await umClique.json()).toEqual({ ok: true, email: "d***@exemplo.com" });
    expect(sb.estado.config.get(sb.WS)?.ligado).toBe(false);
    const ruim = await descadastro(new Request("https://app.teste/api/email/descadastro", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: "x.y" }) }));
    expect(ruim.status).toBe(404);
    expect(mascararEmail("bruno@gmail.com")).toBe("b***@gmail.com");
  });
});
