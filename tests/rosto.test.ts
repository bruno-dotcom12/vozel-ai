import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { escolherMidias } from "@/lib/midias/escolha";
import { pessoasDaMidia } from "@/lib/midias/contrato";
import { createRostoService, inicioDoMes, referenciasElegiveis, type CamposConclusao, type GeradaGuardada, type NovaGerada, type RostoRepository } from "@/lib/rosto";
import { ROUPAS_ROSTO, VARIACOES_POR_BASE, VERSAO_CONSENTIMENTO } from "@/lib/rosto/estilos";
import { configRosto, custoDoUso, ErroRosto, gerarComReferencias, jpegComMetadadoIA, pngComMetadadoIA, ROTULAR_ARQUIVO_COMO_IA } from "@/lib/rosto/provedor";
import { ESTILO_VARIACAO, GUARDAS_ROSTO, promptDoRosto } from "@/lib/rosto/prompt";

const WS = "33333333-3333-4333-8333-333333333333";
const scope = { userId: "22222222-2222-4222-8222-222222222222", workspaceId: WS };
let seq = 0;
const uuid = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++seq).padStart(12, "0")}`;
const midia = (x: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
  id: uuid(), origem: "upload", caminho: `midias/${WS}/x.jpg`, url_origem: null, largura: 800, altura: 1000, status: "analisada", erro: null,
  analise: { pessoas: "desconhecido", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: null, foco: { x: 0.5, y: 0.5 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" },
  marcacao: null, usada_em: 0, ultimo_uso: null, criado_em: new Date().toISOString(), ...x,
});
const jpeg = () => sharp({ create: { width: 64, height: 96, channels: 3, background: "#a0522d" } }).jpeg().toBuffer();

describe("configuração e custo", () => {
  it("qualidade e modelo vêm do ambiente, com média e gpt-image-2 como padrão", () => {
    expect(configRosto({})).toMatchObject({ provedor: "openai", modelo: "gpt-image-2.5-flare", qualidade: "medium", tamanho: "1024x1536", vagasPorMinuto: 5, limiteHora: 8, limiteMes: 40 });
    expect(configRosto({ ROSTO_QUALIDADE: "HIGH", ROSTO_LIMITE_MES: "10", ROSTO_TAMANHO: "lixo" })).toMatchObject({ qualidade: "high", limiteMes: 10, tamanho: "1024x1536" });
    expect(configRosto({ ROSTO_QUALIDADE: "ultra" }).qualidade).toBe("medium");
  });

  it("custo pelo usage com o preço oficial: a média medida na comparação dá US$ 0,057", () => {
    // Números da comparação real (média, 3 referências, 1024x1536).
    expect(custoDoUso("gpt-image-2", { input_tokens_details: { text_tokens: 121, image_tokens: 1920 }, output_tokens: 1372 })).toBeCloseTo(0.057, 3);
    expect(custoDoUso("gpt-image-2", undefined)).toBe(0);
  });
});

describe("prompt com as guardas", () => {
  it("estilo pronto e variação levam as guardas; estilo desconhecido não gera prompt", () => {
    expect(promptDoRosto("retrato-sorrindo")).toMatch(/same person shown in the reference images\. Framing: head-and-shoulders portrait/);
    expect(promptDoRosto(ESTILO_VARIACAO)).toMatch(/FIRST reference image/);
    for (const p of [promptDoRosto("perfil-janela")!, promptDoRosto(ESTILO_VARIACAO)!]) expect(p).toContain(GUARDAS_ROSTO);
    expect(GUARDAS_ROSTO).toMatch(/no other people/i);
    expect(GUARDAS_ROSTO).toMatch(/No stage, no event/);
    expect(GUARDAS_ROSTO).toMatch(/No medical coat/);
    expect(GUARDAS_ROSTO).toMatch(/no logos/);
    expect(promptDoRosto("inventado")).toBeNull();
  });
});

describe("provedor", () => {
  const cfg = configRosto({});
  const resposta = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status });

  it("manda as referências como image[] com a qualidade configurada e devolve imagem, custo e tempo", async () => {
    const b64 = (await jpeg()).toString("base64");
    const f = vi.fn(async (_url: string, init: RequestInit) => {
      const form = init.body as FormData;
      expect(form.getAll("image[]")).toHaveLength(2);
      expect(form.get("quality")).toBe("medium");
      expect(form.get("model")).toBe("gpt-image-2.5-flare");
      return resposta(200, { data: [{ b64_json: b64 }], usage: { input_tokens_details: { text_tokens: 100, image_tokens: 1000 }, output_tokens: 1000 } });
    });
    const r = await gerarComReferencias({ prompt: "p", referencias: [await jpeg(), await jpeg()] }, cfg, { chave: "k", fetch: f as unknown as typeof fetch });
    expect(r.bytes.length).toBeGreaterThan(100);
    expect(r.custo_usd).toBeCloseTo((100 * 5 + 1000 * 8 + 1000 * 30) / 1e6, 4);
  });

  it("429 espera e tenta de novo; moderação não repete; sem chave nem chama", async () => {
    const b64 = (await jpeg()).toString("base64");
    const esperas: number[] = [];
    const f = vi.fn()
      .mockResolvedValueOnce(resposta(429, { error: { message: "Rate limit" } }))
      .mockResolvedValueOnce(resposta(200, { data: [{ b64_json: b64 }] }));
    await gerarComReferencias({ prompt: "p", referencias: [await jpeg()] }, cfg, { chave: "k", fetch: f as unknown as typeof fetch, esperar: async (ms) => { esperas.push(ms); } });
    expect(esperas).toEqual([20_000]);
    const mod = vi.fn(async () => resposta(400, { error: { code: "moderation_blocked", message: "safety system" } }));
    await expect(gerarComReferencias({ prompt: "p", referencias: [await jpeg()] }, cfg, { chave: "k", fetch: mod as unknown as typeof fetch }))
      .rejects.toMatchObject({ codigo: "recusada_provedor" });
    expect(mod).toHaveBeenCalledTimes(1);
    await expect(gerarComReferencias({ prompt: "p", referencias: [] }, cfg, { chave: null })).rejects.toBeInstanceOf(ErroRosto);
  });

  // Rodada 17 (decisão do Bruno, 06/10): nenhum metadado de IA no arquivo. A chave ROTULAR_ARQUIVO_COMO_IA fica desligada e o
  // mecanismo continua testado (ligando-a, o arquivo leva o XMP IPTC de imagem criada por IA).
  it("por decisão do Bruno, a arte baixada (PNG) com foto criada por IA sai sem metadado de IA; ligando a chave, leva o XMP; entrada ruim sai como veio", async () => {
    expect(ROTULAR_ARQUIVO_COMO_IA).toBe(false);
    const png = await sharp({ create: { width: 40, height: 50, channels: 3, background: "#123456" } }).png().toBuffer();
    const ab = png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength);
    expect((await sharp(await pngComMetadadoIA(ab)).metadata()).xmp).toBeUndefined();
    const r = await pngComMetadadoIA(ab, true);
    expect((await sharp(r).metadata()).xmp?.toString("utf8")).toContain("trainedAlgorithmicMedia");
    const lixo = Buffer.from("não é png");
    expect(await pngComMetadadoIA(lixo, true)).toBe(lixo);
  });

  it("o JPEG final da foto criada sai sem metadado de IA (decisão do Bruno); ligando a chave, leva o XMP e a descrição", async () => {
    const sem = await jpegComMetadadoIA(await jpeg());
    expect((await sharp(sem.bytes).metadata()).xmp).toBeUndefined();
    expect((await sharp(sem.bytes).metadata()).exif?.toString("latin1") ?? "").not.toContain("Criada com IA");
    const r = await jpegComMetadadoIA(await jpeg(), true);
    const meta = await sharp(r.bytes).metadata();
    expect(meta.xmp?.toString("utf8")).toContain("trainedAlgorithmicMedia");
    expect(meta.exif?.toString("latin1")).toContain("Criada com IA");
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.dhash).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("referências e foto criada na biblioteca", () => {
  it("só foto enviada, 'Sou eu' ou founder com confiança alta, sem 'não usar'; 'Sou eu' primeiro", () => {
    const sou = midia({ marcacao: "founder" });
    const alta = midia({ analise: { ...midia().analise!, pessoas: "founder", qualidade: 5 } });
    const site = midia({ origem: "site", marcacao: "founder" });
    const ia = midia({ origem: "gerada_ia" });
    const naoUsar = midia({ marcacao: "nao_usar", analise: { ...midia().analise!, pessoas: "founder" } });
    expect(referenciasElegiveis([alta, site, ia, naoUsar, sou, midia()]).map((m) => m.id)).toEqual([sou.id, alta.id]);
  });

  it("foto criada com IA é do founder, mas nunca vai para bastidor e perde para a foto real", () => {
    const ia = midia({ origem: "gerada_ia" });
    const real = midia({ marcacao: "founder" });
    expect(pessoasDaMidia(ia)).toBe("founder");
    expect(escolherMidias([{ id: "b", template: "bastidor", trilho: "founder", midia_id: ia.id }], [ia], null, new Set([ia.id])).size).toBe(0);
    const sim = new Map([["p", new Map([[ia.id, 0.45], [real.id, 0.42]])]]);
    expect(escolherMidias([{ id: "p", template: "capa-gancho", trilho: "founder" }], [ia, real], sim).get("p")?.id).toBe(real.id);
    expect(escolherMidias([{ id: "p", template: "capa-gancho", trilho: "founder" }], [ia, real], null).get("p")?.id).toBe(real.id);
  });
});

// ---------- Serviço com repositório em memória ----------

function montar(op: { consentimento?: boolean; midias?: MidiaGuardada[]; vagas?: boolean[]; gerar?: () => Promise<{ bytes: Buffer; custo_usd: number; segundos: number }>; limiteHora?: number; relogio?: boolean } = {}) {
  let t = Date.now();
  const estado = {
    consentimento: op.consentimento === false ? null : { versao: VERSAO_CONSENTIMENTO, dado_em: new Date().toISOString(), revogado_em: null as string | null },
    geradas: new Map<string, GeradaGuardada & { custo_usd: number | null }>(),
    arquivos: new Map<string, Buffer>(),
    midiasCriadas: [] as string[],
    vagas: [...(op.vagas ?? [])],
    esperas: [] as number[],
  };
  // Rodada 10: uma referência sorrindo de frente e uma neutra de perfil (lidas pela análise nova): todos os estilos liberados.
  const lida = (expressao: "sorriso" | "neutra", angulo: "frente" | "perfil") => ({ ...midia().analise!, rosto: { x: 0.3, y: 0.2, w: 0.3, h: 0.3 }, expressao, angulo, leitura_rosto: 1 as const });
  const midias = op.midias ?? [
    midia({ marcacao: "founder", caminho: `midias/${WS}/ref1.jpg`, analise: lida("sorriso", "frente") }),
    midia({ marcacao: "founder", caminho: `midias/${WS}/ref2.jpg`, analise: lida("neutra", "perfil") }),
  ];
  const repo: RostoRepository = {
    consentimento: async () => estado.consentimento,
    darConsentimento: async (_s, versao) => (estado.consentimento = { versao, dado_em: new Date().toISOString(), revogado_em: null }),
    revogar: async () => {
      if (estado.consentimento) estado.consentimento.revogado_em = new Date().toISOString();
      const fora = [...estado.geradas.values()].filter((g) => g.estado !== "aprovada");
      for (const g of fora) estado.geradas.delete(g.id);
      for (const g of estado.geradas.values()) g.referencias = [];
      // Como a RPC da 202609300022: as aprovadas (mídias gerada_ia) ficam "nao_usar".
      for (const m of midias) if (m.origem === "gerada_ia") m.marcacao = "nao_usar";
      return { caminhos: fora.flatMap((g) => (g.caminho ? [g.caminho] : [])), apagadas: fora.length };
    },
    listar: async () => [...estado.geradas.values()].reverse(),
    criar: async (_s, itens: NovaGerada[], limiteHora) => {
      if (!estado.consentimento || estado.consentimento.revogado_em) return { status: "sem_consentimento" };
      if ([...estado.geradas.values()].filter((g) => g.estado !== "erro").length + itens.length > limiteHora) return { status: "limite_hora" };
      const novas = itens.map((i) => ({ ...i, estado: "gerando" as const, erro: null, custo_usd: null, caminho: null, largura: null, altura: null, criado_em: new Date().toISOString() }));
      for (const g of novas) estado.geradas.set(g.id, g);
      return { status: "ok", geradas: novas };
    },
    concluir: async (_s, id, c: CamposConclusao) => {
      const g = estado.geradas.get(id);
      if (!g || g.estado !== "gerando") return null;
      Object.assign(g, { estado: c.estado, erro: c.estado === "erro" ? c.erro ?? "falhou" : null, custo_usd: c.custo_usd ?? null, caminho: c.caminho ?? null, largura: c.largura ?? null, altura: c.altura ?? null });
      return g;
    },
    decidir: async (_s, id, decisao) => {
      const g = estado.geradas.get(id);
      if (!g) return null;
      if (g.estado === "gerando" || g.estado === "erro" || (decisao === "aprovada" && g.estado === "recusada")) return "estado_invalido";
      const criada = decisao === "aprovada" && g.estado !== "aprovada";
      if (criada) estado.midiasCriadas.push(id);
      g.estado = decisao;
      return { gerada: g, midiaCriada: criada };
    },
    apagar: async (_s, id) => {
      const g = estado.geradas.get(id);
      if (!g) return null;
      estado.geradas.delete(id);
      return g.caminho ?? "";
    },
    reservarVaga: async () => estado.vagas.length ? estado.vagas.shift()! : true,
  };
  const analisar = vi.fn(async () => 1);
  const tarefas: Promise<unknown>[] = [];
  const service = createRostoService(repo, {
    midias: {
      listar: async () => midias,
      baixar: async () => jpeg(),
      subir: async (_s, caminho, bytes) => { estado.arquivos.set(caminho, bytes); },
      remover: async (_s, caminhos) => { for (const c of caminhos) estado.arquivos.delete(c); },
      linksAssinados: async (_s, caminhos) => new Map(caminhos.map((c) => [c, `https://assinado/${c}`])),
    },
    gerar: op.gerar ?? (async () => ({ bytes: await jpeg(), custo_usd: 0.057, segundos: 30 })),
    provedorLigado: () => true,
    analisar,
    segundoPlano: (_n, t) => { tarefas.push(t()); },
    config: () => ({ ...configRosto({}), limiteHora: op.limiteHora ?? 8 }),
    esperar: async (ms) => { estado.esperas.push(ms); if (op.relogio) t += ms; },
    agora: () => (op.relogio ? t : Date.now()),
  });
  const terminar = () => Promise.all(tarefas);
  return { service, estado, analisar, terminar, midias };
}

describe("serviço do rosto", () => {
  it("sem consentimento: 403 e nada é criado; consentir com a versão atual libera; versão velha é recusada", async () => {
    const { service, estado } = montar({ consentimento: false });
    await expect(service.gerar(scope, { estilos: ["retrato-sorrindo"] })).rejects.toMatchObject({ status: 403 });
    expect(estado.geradas.size).toBe(0);
    await expect(service.consentir(scope, "2020-01-01")).rejects.toMatchObject({ status: 409 });
    expect((await service.consentir(scope, VERSAO_CONSENTIMENTO)).dado).toBe(true);
    expect((await service.estado(scope)).consentimento).toMatchObject({ dado: true, versao: VERSAO_CONSENTIMENTO });
  });

  it("sem foto 'Sou eu': 409; estilo desconhecido ou demais: 400", async () => {
    const { service } = montar({ midias: [midia({ origem: "site", marcacao: "founder" }), midia({ origem: "gerada_ia" })] });
    await expect(service.gerar(scope, { estilos: ["retrato-sorrindo"] })).rejects.toMatchObject({ status: 409 });
    const ok = montar();
    await expect(ok.service.gerar(scope, { estilos: ["inventado"] })).rejects.toMatchObject({ status: 400 });
    await expect(ok.service.gerar(scope, { estilos: ["retrato-sorrindo", "perfil-janela", "caminhando-rua", "cafe-notebook", "mesa-trabalho"] })).rejects.toMatchObject({ status: 400 });
    await expect(ok.service.gerar(scope, { estilos: [] })).rejects.toMatchObject({ status: 400 });
  });

  it("Rodada 10: cada foto do pedido sai com roupa diferente, e o pedido seguinte continua a rotação", async () => {
    const { service, estado } = montar();
    const roupas = () => [...estado.geradas.values()].map((g) => ROUPAS_ROSTO.find((r) => g.prompt.includes(r)));
    await service.gerar(scope, { estilos: ["falando-camera", "pensando", "rindo"] });
    expect(new Set(roupas()).size).toBe(3);
    expect(roupas().every(Boolean)).toBe(true);
    await service.gerar(scope, { estilos: ["falando-camera", "pensando", "rindo"] });
    expect(new Set(roupas()).size).toBe(6);
    // Mais de 3 estilos de uma vez: recusa.
    await expect(service.gerar(scope, { estilos: ["falando-camera", "pensando", "rindo", "explicando"] })).rejects.toMatchObject({ status: 400 });
  });

  it("gera em segundo plano: 'gerando' na hora, depois 'pendente' com arquivo (sem metadado de IA, decisão do Bruno) e custo; referências só 'Sou eu'", async () => {
    const { service, estado, terminar, midias } = montar();
    const r = await service.gerar(scope, { estilos: ["retrato-sorrindo", "perfil-janela"] });
    expect(r.map((g) => g.estado)).toEqual(["gerando", "gerando"]);
    await terminar();
    const geradas = [...estado.geradas.values()];
    expect(geradas.every((g) => g.estado === "pendente" && g.custo_usd === 0.057 && g.caminho === `midias/${WS}/${g.id}.jpg`)).toBe(true);
    // Rodada 10: as mesmas duas "Sou eu", na ordem da mais parecida com o estilo (a de perfil primeiro no perfil).
    expect(new Set(geradas[0].referencias)).toEqual(new Set(midias.map((m) => m.id)));
    const arquivo = estado.arquivos.get(geradas[0].caminho!)!;
    expect((await sharp(arquivo).metadata()).xmp).toBeUndefined(); // R17: nenhum metadado de IA no arquivo
    const e = await service.estado(scope);
    expect(e.geradas[0].url).toMatch(/^https:\/\/assinado\//);
    // Rodada 10: a foto original (a primeira referência daquela foto) vai junto, para a tela mostrar lado a lado.
    const primeira = midias.find((m) => m.id === estado.geradas.get(e.geradas[0].id)!.referencias[0])!;
    expect(e.geradas[0].referencia_url).toBe(`https://assinado/${primeira.caminho}`);
    expect(e.limites).toMatchObject({ por_hora: 8, por_mes: 40, usados_mes: 2 });
    expect(e.referencias).toBe(2);
  });

  it("variação de uma foto: 2 variações com a base como primeira referência; base que não é 'Sou eu' é recusada", async () => {
    const { service, estado, terminar, midias } = montar();
    await service.gerar(scope, { estilos: [], base_midia_id: midias[1].id });
    await terminar();
    const geradas = [...estado.geradas.values()];
    expect(geradas).toHaveLength(VARIACOES_POR_BASE);
    expect(geradas.every((g) => g.estilo === ESTILO_VARIACAO && g.referencias[0] === midias[1].id && g.base_midia_id === midias[1].id)).toBe(true);
    await expect(service.gerar(scope, { estilos: [], base_midia_id: uuid() })).rejects.toMatchObject({ status: 409 });
  });

  it("fila: sem vaga no minuto, espera o próximo e gera; sem vaga por 4 min, erro 'fila_cheia'", async () => {
    const um = montar({ vagas: [false, false, true] });
    await um.service.gerar(scope, { estilos: ["retrato-sorrindo"] });
    await um.terminar();
    expect(um.estado.esperas.length).toBe(2);
    expect([...um.estado.geradas.values()][0].estado).toBe("pendente");
    // Relógio que avança a cada espera: passado o prazo de 4 min sem vaga, desiste.
    const cheio = montar({ vagas: Array.from({ length: 50 }, () => false), relogio: true });
    await cheio.service.gerar(scope, { estilos: ["retrato-sorrindo"] });
    await cheio.terminar();
    expect([...cheio.estado.geradas.values()][0]).toMatchObject({ estado: "erro", erro: "fila_cheia" });
    expect(cheio.estado.esperas.length).toBeGreaterThanOrEqual(4);
  });

  it("limite por hora: 429 e nada é criado", async () => {
    const { service, estado } = montar({ limiteHora: 1 });
    await expect(service.gerar(scope, { estilos: ["retrato-sorrindo", "perfil-janela"] })).rejects.toMatchObject({ status: 429, code: "limite_hora" });
    expect(estado.geradas.size).toBe(0);
  });

  it("falha do provedor vira 'erro' com código, sem arquivo", async () => {
    const { service, estado, terminar } = montar({ gerar: async () => { throw new ErroRosto("recusada_provedor", "x"); } });
    await service.gerar(scope, { estilos: ["retrato-sorrindo"] });
    await terminar();
    expect([...estado.geradas.values()][0]).toMatchObject({ estado: "erro", erro: "recusada_provedor", caminho: null });
    expect(estado.arquivos.size).toBe(0);
  });

  it("aprovar vira mídia e é analisada; recusar apaga o arquivo; apagar tira tudo", async () => {
    const { service, estado, analisar, terminar } = montar();
    const [a, b] = await service.gerar(scope, { estilos: ["retrato-sorrindo", "perfil-janela"] });
    await terminar();
    expect((await service.decidir(scope, a.id, "aprovada")).estado).toBe("aprovada");
    await terminar();
    expect(estado.midiasCriadas).toEqual([a.id]);
    expect(analisar).toHaveBeenCalledWith(scope, [a.id]);
    const caminhoB = estado.geradas.get(b.id)!.caminho!;
    expect((await service.decidir(scope, b.id, "recusada")).estado).toBe("recusada");
    expect(estado.arquivos.has(caminhoB)).toBe(false);
    await expect(service.decidir(scope, b.id, "aprovada")).rejects.toMatchObject({ status: 409 });
    await service.apagar(scope, a.id);
    expect(estado.geradas.has(a.id)).toBe(false);
    await expect(service.apagar(scope, a.id)).rejects.toMatchObject({ status: 404 });
  });

  it("revogar: para de gerar, apaga as não aprovadas e os arquivos, mantém as aprovadas sem referências", async () => {
    const { service, estado, terminar } = montar();
    const [a, b] = await service.gerar(scope, { estilos: ["retrato-sorrindo", "perfil-janela"] });
    await terminar();
    await service.decidir(scope, a.id, "aprovada");
    const caminhoB = estado.geradas.get(b.id)!.caminho!;
    expect(await service.revogar(scope)).toEqual({ ok: true, apagadas: 1 });
    expect(estado.arquivos.has(caminhoB)).toBe(false);
    expect([...estado.geradas.values()].map((g) => [g.id, g.referencias])).toEqual([[a.id, []]]);
    await expect(service.gerar(scope, { estilos: ["retrato-sorrindo"] })).rejects.toMatchObject({ status: 403 });
    expect((await service.estado(scope)).consentimento.dado).toBe(false);
    expect(await service.liberado(scope)).toBe(false);
  });

  it("depois de revogar, a criada aprovada fica 'não usar': sai da capa automática e da sugestão do motor", async () => {
    const { midiaParaCapaAutomatica } = await import("@/lib/midias/contrato");
    const criada = midia({ origem: "gerada_ia" });
    const { service } = montar({ midias: [midia({ marcacao: "founder" }), criada] });
    expect(midiaParaCapaAutomatica(criada)).toBe(true);
    await service.revogar(scope);
    expect(criada.marcacao).toBe("nao_usar");
    expect(midiaParaCapaAutomatica(criada)).toBe(false);
  });

  it("'gerando' parada há mais de 10 min vira erro 'interrompida'", async () => {
    const { service, estado } = montar();
    const [g] = await service.gerar(scope, { estilos: ["retrato-sorrindo"] });
    estado.geradas.get(g.id)!.criado_em = new Date(Date.now() - 11 * 60_000).toISOString();
    const e = await service.estado(scope);
    expect(e.geradas[0]).toMatchObject({ estado: "erro", erro: "interrompida" });
  });

  it("início do mês em Brasília", () => {
    expect(new Date(inicioDoMes(Date.parse("2026-10-01T02:00:00Z"))).toISOString()).toBe("2026-09-01T03:00:00.000Z");
    expect(new Date(inicioDoMes(Date.parse("2026-10-01T04:00:00Z"))).toISOString()).toBe("2026-10-01T03:00:00.000Z");
  });
});

// ---------- Rodada 10, banca 3 do Prisma (docs/pesquisa/r10-rosto-provedores.md) ----------
// O gpt-image-2 envelhecia 8 a 10 anos nas fotos sérias e de perfil porque as referências eram todas de sorriso aberto:
// ele nunca viu o rosto neutro nem de lado. Cada "Sou eu" ganha expressão e ângulo (lidos na análise de visão que já
// existe); estilo sério só com foto neutra, de perfil só com foto de lado; e as referências de cada foto são as mais
// parecidas com o estilo.

describe("expressão e ângulo das fotos 'Sou eu'", () => {
  const com = (expressao: "sorriso" | "neutra" | "outra", angulo: "frente" | "tres_quartos" | "perfil", qualidade = 4) =>
    midia({ marcacao: "founder", analise: { ...midia().analise!, rosto: { x: 0.3, y: 0.2, w: 0.3, h: 0.3 }, expressao, angulo, qualidade } });

  it("a análise lê expressão e ângulo da pessoa principal; sem rosto, não guarda", async () => {
    const { lerAnaliseMidia } = await import("@/lib/midias/analise");
    const base = { pessoas: "desconhecido", quantas_pessoas: 1, ambiente: "escritório", marca_visivel: false, clima: "sério", descricao: "Retrato", foco: { x: 0.5, y: 0.4 }, serve_para: ["capa"], qualidade: 4, ideia_de_post: "" };
    const comRosto = lerAnaliseMidia({ ...base, cabeca: { topo: 0.1, queixo: 0.4, esquerda: 0.3, direita: 0.6 }, expressao: "neutra", angulo: "perfil" }, { temReferencia: false, origem: "upload" })!;
    expect(comRosto.analise).toMatchObject({ expressao: "neutra", angulo: "perfil" });
    const lixo = lerAnaliseMidia({ ...base, cabeca: { topo: 0.1, queixo: 0.4, esquerda: 0.3, direita: 0.6 }, expressao: "brava", angulo: "de cima" }, { temReferencia: false, origem: "upload" })!;
    expect(lixo.analise.expressao).toBeUndefined();
    expect(lixo.analise.angulo).toBeUndefined();
    const semRosto = lerAnaliseMidia({ ...base, quantas_pessoas: 0, pessoas: "nenhuma", expressao: "sorriso", angulo: "frente" }, { temReferencia: false, origem: "upload" })!;
    expect(semRosto.analise.expressao).toBeUndefined();
  });

  // Rodada 18 (decisão do Bruno, 07/10): a trava virou aviso. Sem foto séria ou de perfil, a IA gera os estilos sérios e de perfil
  // mesmo assim, a tela avisa que a foto pode parecer mais velha e o founder aprova ou recusa cada uma.
  it("só fotos sorrindo: nenhum estilo é bloqueado, os que pedem foto séria ou de perfil levam aviso de idade, e a tela diz em uma linha o que mandar para melhorar", async () => {
    const { coberturaDasReferencias, estilosComAviso, faltaParaMelhorar } = await import("@/lib/rosto/expressao");
    const sorrisos = coberturaDasReferencias([com("sorriso", "frente"), com("sorriso", "tres_quartos")]);
    expect(sorrisos).toEqual({ sorriso: 2, neutra: 0, perfil: 0 });
    expect(estilosComAviso(sorrisos).map((e) => e.id).sort()).toEqual(
      ["bracos-cruzados-rua", "cafe-notebook", "explicando", "falando-camera", "fundo-liso-serio", "meio-corpo-escritorio", "mesa-trabalho", "pensando", "perfil-janela"],
    );
    expect(faltaParaMelhorar(sorrisos)).toBe("Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.");
    // Com foto neutra (sem perfil): só o de perfil segue com aviso.
    const neutra = coberturaDasReferencias([com("sorriso", "frente"), com("neutra", "frente")]);
    expect(estilosComAviso(neutra).map((e) => e.id)).toEqual(["perfil-janela"]);
    expect(faltaParaMelhorar(neutra)).toBe("Para fotos de perfil mais parecidas com você, mande 1 foto sua de lado.");
    // Neutra e de lado: nenhum aviso, nada a pedir.
    const tudo = coberturaDasReferencias([com("sorriso", "frente"), com("neutra", "perfil")]);
    expect(estilosComAviso(tudo)).toEqual([]);
    expect(faltaParaMelhorar(tudo)).toBeNull();
    // Só de lado, sem foto séria: os sérios ainda levam aviso e o de perfil só pede a séria.
    const soPerfil = coberturaDasReferencias([com("sorriso", "perfil")]);
    expect(faltaParaMelhorar(soPerfil)).toBe("Para fotos sérias mais parecidas com você, mande 1 foto sua sem sorrir.");
    // Foto sem expressão lida (análise antiga) não conta: na dúvida, avisa.
    expect(coberturaDasReferencias([midia({ marcacao: "founder" })])).toEqual({ sorriso: 0, neutra: 0, perfil: 0 });
  });

  it("o aviso de idade do estilo diz o que falta: foto séria, de perfil ou as duas; estilo de sorriso não leva aviso", async () => {
    const { coberturaDasReferencias, avisoDeIdadeDoEstilo } = await import("@/lib/rosto/expressao");
    const { estiloPorId } = await import("@/lib/rosto/estilos");
    const e = (id: string) => estiloPorId(id)!;
    const sorrisos = coberturaDasReferencias([com("sorriso", "frente")]);
    const comNeutra = coberturaDasReferencias([com("neutra", "frente")]);
    const comPerfil = coberturaDasReferencias([com("sorriso", "perfil")]);
    const casa = (t: string | null, parte: string) => expect(t).toBe(`Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua ${parte}. Você aprova ou recusa cada foto.`);
    casa(avisoDeIdadeDoEstilo(e("pensando"), sorrisos), "séria");
    casa(avisoDeIdadeDoEstilo(e("perfil-janela"), sorrisos), "séria ou de perfil");
    casa(avisoDeIdadeDoEstilo(e("perfil-janela"), comNeutra), "de perfil");
    casa(avisoDeIdadeDoEstilo(e("perfil-janela"), comPerfil), "séria");
    expect(avisoDeIdadeDoEstilo(e("pensando"), comNeutra)).toBeNull();
    for (const id of ["rindo", "retrato-sorrindo", "caminhando-rua"]) expect(avisoDeIdadeDoEstilo(e(id), sorrisos), id).toBeNull();
  });

  it("cada foto leva as referências mais parecidas com o estilo (expressão e ângulo), depois a qualidade", async () => {
    const { referenciasDoEstilo } = await import("@/lib/rosto/expressao");
    const sorrisoFrente = com("sorriso", "frente", 5);
    const neutraPerfil = com("neutra", "perfil", 3);
    const neutraFrente = com("neutra", "frente", 4);
    const sorrisoTres = com("sorriso", "tres_quartos", 4);
    const todas = [sorrisoFrente, neutraPerfil, neutraFrente, sorrisoTres];
    expect(referenciasDoEstilo(todas, "perfil-janela", 3)[0]).toBe(neutraPerfil.id);
    expect(referenciasDoEstilo(todas, "fundo-liso-serio", 3)[0]).toBe(neutraFrente.id);
    expect(referenciasDoEstilo(todas, "retrato-sorrindo", 3)[0]).toBe(sorrisoFrente.id);
    expect(referenciasDoEstilo(todas, "retrato-sorrindo", 3)).toHaveLength(3);
  });

  it("o serviço não bloqueia estilo sério: gera com aviso, manda à tela todos os estilos, os avisos e a linha do que falta, e escolhe as referências por estilo", async () => {
    const { AVISO_IDADE_FOTO } = await import("@/lib/rosto/expressao");
    const sorriso = com("sorriso", "frente", 5);
    const neutraPerfil = com("neutra", "perfil", 3);
    const so = montar({ midias: [sorriso, com("sorriso", "tres_quartos")] });
    const [fundo, retrato] = await so.service.gerar(scope, { estilos: ["fundo-liso-serio", "retrato-sorrindo"] });
    expect([fundo.estado, retrato.estado]).toEqual(["gerando", "gerando"]);
    await so.terminar();
    const e = await so.service.estado(scope);
    expect(e.estilos_liberados).toHaveLength(12);
    expect(Object.keys(e.avisos_de_estilo ?? {}).sort()).toEqual(
      ["bracos-cruzados-rua", "cafe-notebook", "explicando", "falando-camera", "fundo-liso-serio", "meio-corpo-escritorio", "mesa-trabalho", "pensando", "perfil-janela"],
    );
    expect(e.avisos_de_estilo?.["fundo-liso-serio"]).toBe("Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua séria. Você aprova ou recusa cada foto.");
    expect(e.avisos_de_estilo?.["perfil-janela"]).toBe("Pode parecer que você tem mais idade, porque você ainda não mandou uma foto sua séria ou de perfil. Você aprova ou recusa cada foto.");
    expect(e.falta_para_liberar).toBe("Para fotos sérias e de perfil mais parecidas com você, mande 1 foto sua sem sorrir e 1 de lado.");
    // A foto criada sem a referência séria leva o aviso para a hora de aprovar; a de sorriso não.
    expect(e.geradas.find((g) => g.id === fundo.id)?.aviso).toBe(AVISO_IDADE_FOTO);
    expect(e.geradas.find((g) => g.id === retrato.id)?.aviso).toBeUndefined();
    // Com uma séria e uma de lado nas referências, nenhum aviso e nenhuma linha a pedir.
    const ok = montar({ midias: [sorriso, neutraPerfil] });
    const [perfil, ret] = await ok.service.gerar(scope, { estilos: ["perfil-janela", "retrato-sorrindo"] });
    await ok.terminar();
    const guardadas = [...ok.estado.geradas.values()];
    expect(guardadas.find((g) => g.id === perfil.id)!.referencias[0]).toBe(neutraPerfil.id);
    expect(guardadas.find((g) => g.id === ret.id)!.referencias[0]).toBe(sorriso.id);
    const eok = await ok.service.estado(scope);
    expect(eok.avisos_de_estilo ?? {}).toEqual({});
    expect(eok.falta_para_liberar).toBeNull();
    expect(eok.geradas.every((g) => g.aviso === undefined)).toBe(true);
  });

  it("'Sou eu' antiga, sem expressão lida: o estado pede a reanálise uma vez (não a cada consulta da tela)", async () => {
    const antiga = midia({ marcacao: "founder" });
    const m = montar({ midias: [antiga] });
    await m.service.estado(scope);
    await m.service.estado(scope);
    await m.terminar();
    expect(m.analisar).toHaveBeenCalledTimes(1);
    expect(m.analisar).toHaveBeenCalledWith(scope, [antiga.id]);
  });
});

describe("consentimento ativo na hora do uso (Rodada 17)", () => {
  it("consentimentoAtivo: sim com o aceite valendo; não sem aceite e não depois de revogar", async () => {
    const com = montar();
    expect(await com.service.consentimentoAtivo(scope)).toBe(true);
    await com.service.revogar(scope);
    expect(await com.service.consentimentoAtivo(scope)).toBe(false);
    const sem = montar({ consentimento: false });
    expect(await sem.service.consentimentoAtivo(scope)).toBe(false);
  });
});
