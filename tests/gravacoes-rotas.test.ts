import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = await vi.hoisted(async () => {
  const { criarContaFalsa } = await import("./helpers/conta-falsa");
  const conta = criarContaFalsa();
  // LLM "rapido" de mentira para o extrator: cada frase da resposta vira um item literal.
  const llm = {
    nome: "falso",
    gerar: vi.fn(async (_s: string, prompt: string) => {
      const texto = (prompt.split('"""')[1] ?? "").split("Resposta do founder:").at(-1) ?? "";
      const frases = texto.split(/[.\n]/).map((f) => f.trim()).filter((f) => f.length > 5);
      return JSON.stringify({ itens: frases.map((f) => ({ tipo: "historia", perfil: "founder", texto: f, texto_original: f })), estilo: null });
    }),
  };
  return { ...conta, llm, llmLigado: { valor: true } };
});
vi.mock("@/lib/auth/server", () => ({ createSessionClient: vi.fn(async () => db.sessao) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => ({ rpc: db.rpcService, storage: db.storage })) }));
vi.mock("@/lib/llm", async (original) => ({
  ...(await original<typeof import("@/lib/llm")>()),
  provedorConfigurado: () => (db.llmLigado.valor ? db.llm : null),
}));

import { GET, POST } from "@/app/api/conta/gravacoes/route";
import { GET as GET_ID } from "@/app/api/conta/gravacoes/[id]/route";
import { audioWebm, ENV_CONTA } from "./helpers/conta-falsa";

const ORIGEM = "https://example.test";
/** Multipart já serializado em bytes, como chega do navegador (o stream do FormData do undici não aceita cancelar no meio). */
async function postAudio(campos: Record<string, string>, audio: Blob | null = new File([audioWebm() as BlobPart], "g.webm", { type: "audio/webm;codecs=opus" }), origem = ORIGEM) {
  const form = new FormData();
  if (audio) form.append("audio", audio);
  for (const [k, v] of Object.entries(campos)) form.append(k, v);
  const corpo = new Response(form);
  return new Request(`${ORIGEM}/api/conta/gravacoes`, {
    method: "POST", headers: { origin: origem, "content-type": corpo.headers.get("content-type")! }, body: await corpo.arrayBuffer(),
  });
}
const get = (q = "") => new Request(`${ORIGEM}/api/conta/gravacoes${q}`, { headers: { origin: ORIGEM } });
async function situacao(id: string) {
  return GET_ID(new Request(`${ORIGEM}/api/conta/gravacoes/${id}`, { headers: { origin: ORIGEM } }), { params: Promise.resolve({ id }) });
}
/** Espera o segundo plano da gravação terminar (fora do Next, o after() roda na hora, sem esperar a resposta). */
async function terminada(id: string) {
  await vi.waitFor(() => expect(db.estado.tabelas.gravacoes.get(id)?.status).not.toBe("pendente"));
  return db.estado.tabelas.gravacoes.get(id)!;
}
const linhaEtapas = () => vi.mocked(console.info).mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith("[gravacao] etapas"));

let openai: ReturnType<typeof vi.fn>;
beforeEach(() => {
  for (const [k, v] of Object.entries(ENV_CONTA)) vi.stubEnv(k, v);
  vi.stubEnv("OPENAI_API_KEY", "sk-teste");
  vi.stubEnv("TRANSCRICAO_PROVIDER", "");
  vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", "");
  db.limpar();
  db.llmLigado.valor = true;
  db.llm.gerar.mockClear();
  openai = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
    new Response(JSON.stringify({ text: "Quase fechei a empresa no segundo ano. Um cliente de padaria salvou a gente.", usage: { type: "duration", seconds: 12.4 } }), { status: 200 }));
  vi.stubGlobal("fetch", openai);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/api/conta/gravacoes com a flag desligada", () => {
  it("responde 503 e não toca no banco, no storage nem na transcrição", async () => {
    vi.stubEnv("CONTA_ENABLED", "");
    for (const res of [await POST(await postAudio({ fonte: "fala" })), await GET(get())]) {
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({ codigo: "conta_disabled" });
    }
    expect(db.rpcService).not.toHaveBeenCalled();
    expect(db.upload).not.toHaveBeenCalled();
    expect(openai).not.toHaveBeenCalled();
  });
});

describe("/api/conta/gravacoes", () => {
  it("sem sessão: 401", async () => {
    db.estado.user = null;
    expect((await POST(await postAudio({ fonte: "fala" }))).status).toBe(401);
    expect((await GET(get())).status).toBe(401);
    expect(db.upload).not.toHaveBeenCalled();
  });

  it("recusa origem de fora, formato que não é áudio, campo estranho e duração acima de 5 min, antes de gastar", async () => {
    expect((await POST(await postAudio({ fonte: "fala" }, undefined, "https://evil.test"))).status).toBe(403);
    const texto = await POST(await postAudio({ fonte: "fala" }, new File(["oi"], "a.txt", { type: "text/plain" })));
    expect(texto.status).toBe(415);
    expect(await texto.json()).toMatchObject({ codigo: "audio_invalido" });
    // Diz que é webm, mas os bytes não são de áudio.
    const falso = await POST(await postAudio({ fonte: "fala" }, new File([new Uint8Array(64) as BlobPart], "a.webm", { type: "audio/webm" })));
    expect(falso.status).toBe(415);
    expect((await POST(await postAudio({ fonte: "fala", outro: "1" }))).status).toBe(400);
    expect((await POST(await postAudio({ fonte: "podcast" }))).status).toBe(400);
    expect((await POST(await postAudio({ fonte: "fala", duracao_s: "301" }))).status).toBe(400);
    expect((await POST(await postAudio({ fonte: "entrevista" }))).status).toBe(400);
    expect((await POST(await postAudio({ fonte: "fala" }, null))).status).toBe(400);
    expect(db.upload).not.toHaveBeenCalled();
    expect(openai).not.toHaveBeenCalled();
  });

  it("recusa áudio acima de 4 MB (limite de corpo da Vercel)", async () => {
    const grande = new File([audioWebm(4 * 1024 * 1024 + 1) as BlobPart], "g.webm", { type: "audio/webm" });
    const res = await POST(await postAudio({ fonte: "fala" }, grande));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ codigo: "audio_grande" });
    const enorme = new File([audioWebm(5 * 1024 * 1024) as BlobPart], "g.webm", { type: "audio/webm" });
    expect((await POST(await postAudio({ fonte: "fala" }, enorme))).status).toBe(413);
    expect(db.upload).not.toHaveBeenCalled();
  });

  it("sem chave de transcrição: 503 claro, sem subir o áudio", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const res = await POST(await postAudio({ fonte: "fala" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ codigo: "transcricao_indisponivel", erro: expect.stringContaining("Escreva") });
    expect(db.upload).not.toHaveBeenCalled();
  });

  it("responde assim que o áudio está guardado e registrado; a transcrição termina em segundo plano", async () => {
    let liberar!: () => void;
    const segura = new Promise<void>((r) => { liberar = r; });
    vi.stubGlobal("fetch", vi.fn(async () => {
      await segura;
      return new Response(JSON.stringify({ text: "Quase fechei a empresa no segundo ano. Um cliente de padaria salvou a gente.", usage: { type: "duration", seconds: 12.4 } }), { status: 200 });
    }));
    const res = await POST(await postAudio({ fonte: "fala", duracao_s: "12", alimentar_memoria: "false" }));
    expect(res.status).toBe(202);
    const corpo = await res.json();
    expect(corpo).toEqual({ id: expect.any(String), status: "pendente", duracao_s: 12 });
    // Guardado e registrado antes de responder, com a transcrição ainda correndo.
    expect(db.estado.uploads).toHaveLength(1);
    expect(db.estado.tabelas.gravacoes.get(corpo.id)).toMatchObject({ status: "pendente" });
    const antes = await situacao(corpo.id);
    expect(antes.status).toBe(200);
    expect(await antes.json()).toEqual({ gravacao: { id: corpo.id, status: "pendente", erro: null, duracao_s: 12, transcricao: null } });

    liberar();
    expect(await terminada(corpo.id)).toMatchObject({ status: "transcrita", duracao_s: 12.4 });
    const depois = await (await situacao(corpo.id)).json();
    expect(depois.gravacao).toMatchObject({ status: "transcrita", erro: null, duracao_s: 12.4 });
  });

  it("sucesso: sobe no bucket privado, transcreve com o vocabulário da memória, grava e alimenta a memória com a pergunta", async () => {
    db.estado.tabelas.perfis_publicacao.set("empresa", {
      workspace_id: db.WORKSPACE, tipo: "empresa", nome: "Recallo", instagram: null, linkedin_url: null, x: null, tom: null,
      pilares: ["lembretes"], marca: null, foto_padrao_path: null, atualizado_em: "2026-09-28T12:00:00.000Z",
    });
    const res = await POST(await postAudio({ fonte: "fala", pergunta: "Qual foi o pior momento da empresa?", duracao_s: "12", perfil: "founder" }));
    expect(res.status).toBe(202);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const corpo = await res.json();

    expect(db.storage.from).toHaveBeenCalledWith("founders");
    expect(db.estado.uploads).toEqual([{ caminho: `${db.WORKSPACE}/raw/${corpo.id}.webm`, bytes: 2048, contentType: "audio/webm" }]);
    const gravacao = await terminada(corpo.id);
    expect(gravacao).toMatchObject({ status: "transcrita", modelo: "gpt-transcribe", fonte: "fala", perfil: "founder", pergunta: "Qual foi o pior momento da empresa?", duracao_s: 12.4, mime: "audio/webm" });

    const form = openai.mock.calls[0][1].body as FormData;
    expect(form.getAll("keywords[]")).toEqual(expect.arrayContaining(["Recallo", "lembretes"]));
    expect(form.getAll("languages[]")).toEqual(["pt"]);
    expect(String(form.get("prompt"))).toContain("Recallo");
    expect(String(form.get("prompt"))).toContain("Qual foi o pior momento da empresa?");

    await vi.waitFor(() => expect(db.rpcService).toHaveBeenCalledWith("inserir_memoria_itens", expect.objectContaining({ p_fonte: "fala" })));
    const prompt = db.llm.gerar.mock.calls[0][1];
    expect(prompt).toContain("Pergunta: Qual foi o pior momento da empresa?");
    expect(prompt).toContain("Resposta do founder: Quase fechei a empresa");
    expect([...db.estado.tabelas.memoria_itens.values()].map((i) => i.texto)).toEqual(["Quase fechei a empresa no segundo ano", "Um cliente de padaria salvou a gente"]);
    expect(console.info).toHaveBeenCalledWith(expect.stringMatching(/^\[ia\] transcricao gpt-transcribe segundos=12\.4/));
  });

  it("log de etapas: uma linha por gravação, com os tempos e sem nada do conteúdo", async () => {
    const res = await POST(await postAudio({ fonte: "fala", pergunta: "Qual foi o pior momento?", duracao_s: "12" }));
    const { id } = await res.json();
    await terminada(id);
    await vi.waitFor(() => expect(linhaEtapas()).toHaveLength(1));
    const [linha] = linhaEtapas();
    expect(linha).toMatch(
      /^\[gravacao\] etapas corpo=\d+ms sessao=\d+ms limite=\d+ms upload=\d+ms criar=\d+ms resposta=\d+ms vocab=\d+ms transcricao=\d+ms atualizar=\d+ms memoria=\d+ms total=\d+ms kb=2 segundos=12\.4 status=transcrita$/,
    );
    expect(linha).not.toMatch(/padaria|pior momento|Recallo|3333|2222/);
  });

  it("alimentar_memoria=false não chama o extrator", async () => {
    const res = await POST(await postAudio({ fonte: "onboarding", alimentar_memoria: "false" }));
    expect(res.status).toBe(202);
    await terminada((await res.json()).id);
    await new Promise((r) => setTimeout(r, 20));
    expect(db.llm.gerar).not.toHaveBeenCalled();
    expect(db.rpcService.mock.calls.map((c) => c[0])).not.toContain("inserir_memoria_itens");
  });

  it("transcrição que falha: o áudio fica guardado, a gravação vai para erro e o status diz o código", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const res = await POST(await postAudio({ fonte: "fala" }));
    expect(res.status).toBe(202);
    const { id } = await res.json();
    expect(await terminada(id)).toMatchObject({ status: "erro", erro: "falhou" });
    expect(db.estado.uploads).toHaveLength(1);
    expect((await (await situacao(id)).json()).gravacao).toMatchObject({ status: "erro", erro: "falhou", transcricao: null });
    expect(linhaEtapas().at(-1)).toMatch(/status=erro:falhou$/);
  });

  it("checagem de qualidade: texto inventado ou curto demais para a duração vira erro, sem ir para a memória nem para a tela", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ text: "Obrigado por assistir.", usage: { type: "duration", seconds: 40 } }), { status: 200 })));
    const a = await (await POST(await postAudio({ fonte: "fala", duracao_s: "40" }))).json();
    expect(await terminada(a.id)).toMatchObject({ status: "erro", erro: "qualidade:alucinacao" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ text: "Então a gente começou.", usage: { type: "duration", seconds: 69 } }), { status: 200 })));
    const b = await (await POST(await postAudio({ fonte: "fala", duracao_s: "69" }))).json();
    expect(await terminada(b.id)).toMatchObject({ status: "erro", erro: "qualidade:pouca_fala" });

    expect((await (await situacao(b.id)).json()).gravacao).toEqual({ id: b.id, status: "erro", erro: "qualidade:pouca_fala", duracao_s: 69, transcricao: null });
    const { gravacoes } = await (await GET(get())).json();
    expect(gravacoes.map((g: { transcricao: unknown }) => g.transcricao)).toEqual([null, null]);
    expect(db.llm.gerar).not.toHaveBeenCalled();
  });

  it("entrevista: a resposta à pergunta é registrada no servidor quando a transcrição termina, sem o navegador", async () => {
    const entrevista = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", workspace_id: db.WORKSPACE, semana: "2026-09-28", status: "aberta", respostas: {}, criado_em: "2026-09-28T10:00:00.000Z",
      perguntas: [{ id: "p1", texto: "Qual cliente chegou?", motivo: "" }, { id: "p2", texto: "Que preço mudou?", motivo: "" }] };
    db.estado.tabelas.conta_entrevistas.set(entrevista.id, entrevista);
    expect((await POST(await postAudio({ fonte: "fala", pergunta_id: "p1" }))).status).toBe(400);
    const res = await POST(await postAudio({ fonte: "entrevista", entrevista_id: entrevista.id, pergunta_id: "p1", pergunta: "Qual cliente chegou?" }));
    expect(res.status).toBe(202);
    const { id } = await res.json();
    await terminada(id);
    await vi.waitFor(() => expect(db.estado.tabelas.conta_entrevistas.get(entrevista.id)!.respostas).toEqual({ p1: { tipo: "gravacao", gravacao_id: id, em: expect.any(String) } }));
    expect(db.rpcService).toHaveBeenCalledWith("responder_conta_entrevista", expect.objectContaining({ p_pergunta_id: "p1", p_resposta: { tipo: "gravacao", gravacao_id: id } }));
  });

  it("limite de frequência por workspace: a 31ª gravação da hora recebe 429", async () => {
    for (let i = 0; i < 30; i++) expect((await POST(await postAudio({ fonte: "fala", alimentar_memoria: "0" }))).status).toBe(202);
    const res = await POST(await postAudio({ fonte: "fala", alimentar_memoria: "0" }));
    expect(res.status).toBe(429);
    expect(db.upload).toHaveBeenCalledTimes(30);
  });

  it("GET lista só as do dono, sem caminho do áudio, e ?ouvir= gera link assinado curto", async () => {
    const { id } = await (await POST(await postAudio({ fonte: "fala", alimentar_memoria: "false" }))).json();
    await terminada(id);
    const lista = await GET(get("?fonte=fala"));
    expect(lista.status).toBe(200);
    const { gravacoes } = await lista.json();
    expect(gravacoes).toHaveLength(1);
    expect(gravacoes[0]).toMatchObject({ id, status: "transcrita", fonte: "fala" });
    expect(gravacoes[0]).not.toHaveProperty("audio_path");
    expect(gravacoes[0]).not.toHaveProperty("workspace_id");

    const ouvir = await GET(get(`?ouvir=${id}`));
    expect(ouvir.status).toBe(200);
    expect(await ouvir.json()).toMatchObject({ url: expect.stringContaining(`/founders/${db.WORKSPACE}/raw/${id}.webm`), expira_em: expect.any(String) });
    expect(db.createSignedUrl).toHaveBeenCalledWith(`${db.WORKSPACE}/raw/${id}.webm`, 120);
    expect((await GET(get("?ouvir=aaaaaaaa-aaaa-4aaa-8aaa-999999999999"))).status).toBe(404);
    expect((await GET(get("?fonte=podcast"))).status).toBe(400);
  });

  it("GET /gravacoes/<id>: 404 para id de fora ou inválido, 401 sem sessão", async () => {
    expect((await situacao("aaaaaaaa-aaaa-4aaa-8aaa-999999999999")).status).toBe(404);
    expect((await situacao("nao-e-uuid")).status).toBe(404);
    db.estado.user = null;
    expect((await situacao("aaaaaaaa-aaaa-4aaa-8aaa-999999999999")).status).toBe(401);
  });
});
