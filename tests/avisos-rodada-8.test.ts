// Avisos por e-mail da Rodada 8: primeira hora, comentário no LinkedIn, perfis-alvo, e-mails e o token do descadastro.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPrimeiraHora, type DependenciasPrimeiraHora } from "@/lib/alertas/primeira-hora";
import { createAvisoLinkedin, type DependenciasLinkedin } from "@/lib/alertas/linkedin";
import { createLembretePerfis, perfisDoDia, problemaDoComentario, urlDoPerfil, urlDoPost, escreverRascunho, pedidoDoRascunho, type PerfilAlvo } from "@/lib/alertas/perfis-alvo";
import { AVISOS_PADRAO, avisoDoToken, tokenAviso } from "@/lib/alertas/comum";
import { tipoDoToken } from "@/lib/alertas/tipos";
import { atividadeRecente, montarEmailComentariosLinkedin, montarEmailPerfisAlvo, montarEmailPrimeiraHora, montarEmailReuniao } from "@/lib/email/avisos";

const WS = "11111111-2222-3333-4444-555555555555";
const AGORA = new Date("2026-10-02T15:00:00Z"); // sexta, 12h em Brasília
const links = { linkDescadastro: "https://vozel.ai/descadastro?t=x", linkPreferencias: "https://vozel.ai/app?aba=memoria#avisos", cabecalhos: {} };

afterEach(() => vi.unstubAllEnvs());

function depsPrimeiraHora(o: Partial<DependenciasPrimeiraHora> & { minutos?: number; comentarios?: number; aguardando?: number } = {}) {
  const reservas = new Set<string>();
  const enviados: string[] = [];
  const d: DependenciasPrimeiraHora = {
    publicacao: async (_ws, id) => ({ id, workspace_id: WS, rede: "instagram", publicado_em: new Date(AGORA.getTime() - (o.minutos ?? 12) * 60_000).toISOString(), link: "https://instagram.com/p/x", gancho: "Funciona mesmo?" }),
    contagem: async () => ({ comentarios: o.comentarios ?? 1, aguardando: o.aguardando ?? 0 }),
    avisos: async () => AVISOS_PADRAO,
    dono: async () => ({ email: "f@x.com" }),
    reservar: async (_ws, chave) => (reservas.has(chave) ? false : (reservas.add(chave), true)),
    concluir: async () => undefined,
    links: () => ({ ...links, linkCaixa: "https://vozel.ai/app?aba=conversas" }),
    enviar: async (e) => (enviados.push(e.assunto), `id-${enviados.length}`),
    paraSegundoAviso: async () => [{ workspace_id: WS, publicacao_id: "pub1" }],
    disponivel: () => true,
    agora: () => AGORA,
    ...o,
  };
  return { d, enviados };
}

describe("alerta de primeira hora", () => {
  it("1 e-mail no primeiro comentário; o evento repetido da Zernio não manda de novo", async () => {
    const { d, enviados } = depsPrimeiraHora();
    const s = createPrimeiraHora(d);
    expect(await s.avaliar(WS, "pub1")).toBe("enviado");
    expect(await s.avaliar(WS, "pub1")).toBe("pulado");
    expect(enviados).toEqual(["Seu post já tem 1 comentário: responda na primeira hora"]);
  });

  it("depois dos 60 minutos, ou com o aviso desligado, nada sai", async () => {
    expect(await createPrimeiraHora(depsPrimeiraHora({ minutos: 61 }).d).avaliar(WS, "pub1")).toBe("pulado");
    expect(await createPrimeiraHora(depsPrimeiraHora({ avisos: async () => ({ ...AVISOS_PADRAO, primeira_hora: false }) }).d).avaliar(WS, "pub1")).toBe("pulado");
    expect(await createPrimeiraHora(depsPrimeiraHora({ disponivel: () => false }).d).avaliar(WS, "pub1")).toBe("pulado");
  });

  it("segundo aviso só aos 45 minutos e só com resposta esperando aprovação; uma vez", async () => {
    const cedo = depsPrimeiraHora({ minutos: 30, aguardando: 2 });
    expect((await createPrimeiraHora(cedo.d).rodarSegundoAviso()).enviados).toBe(0);
    const semPendente = depsPrimeiraHora({ minutos: 50, aguardando: 0 });
    expect((await createPrimeiraHora(semPendente.d).rodarSegundoAviso()).enviados).toBe(0);
    const ok = depsPrimeiraHora({ minutos: 50, aguardando: 2 });
    const s = createPrimeiraHora(ok.d);
    expect((await s.rodarSegundoAviso()).enviados).toBe(1);
    expect((await s.rodarSegundoAviso()).enviados).toBe(0);
  });

  it("falha no envio não lança e fica registrada", async () => {
    const concluir = vi.fn(async () => undefined);
    const { d } = depsPrimeiraHora({ enviar: async () => { throw new Error("Resend fora"); }, concluir });
    expect(await createPrimeiraHora(d).avaliar(WS, "pub1")).toBe("falhou");
    expect(concluir).toHaveBeenCalledWith(WS, "pub1:1", { erro: "Resend fora" });
  });
});

describe("aviso de comentário no LinkedIn", () => {
  const base = (o: Partial<DependenciasLinkedin> = {}) => {
    const reservas = new Set<string>();
    const enviados: { assunto: string; html: string }[] = [];
    const d: DependenciasLinkedin = {
      avisos: async () => AVISOS_PADRAO, dono: async () => ({ email: "f@x.com" }), gancho: async () => "Vendi para todo mundo",
      reservar: async (_ws, chave) => (reservas.has(chave) ? false : (reservas.add(chave), true)), concluir: async () => undefined,
      links: () => ({ ...links, linkRascunho: "https://vozel.ai/app?aba=conversas" }), enviar: async (e) => (enviados.push(e), "id"),
      disponivel: () => true, agora: () => AGORA, ...o,
    };
    return { d, enviados };
  };

  it("no máximo 1 e-mail por post por hora, com o link do post", async () => {
    const { d, enviados } = base();
    const avisar = createAvisoLinkedin(d);
    const lista = [{ workspace_id: WS, publicacao_id: "p1", link: "https://www.linkedin.com/feed/update/urn:li:activity:1", novos: 2, total: 2 }];
    expect((await avisar(lista)).enviados).toBe(1);
    expect((await avisar([{ ...lista[0], novos: 1, total: 3 }])).enviados).toBe(0);
    expect(enviados[0].assunto).toBe("2 comentários novos no seu post do LinkedIn");
    expect(enviados[0].html).toContain("https://www.linkedin.com/feed/update/urn:li:activity:1");
  });

  it("link que não é do LinkedIn não vira botão; sem comentário novo, nada sai", async () => {
    const { d, enviados } = base();
    await createAvisoLinkedin(d)([{ workspace_id: WS, publicacao_id: "p2", link: "https://golpe.com/x", novos: 1, total: 1 }, { workspace_id: WS, publicacao_id: "p3", link: null, novos: 0, total: 4 }]);
    expect(enviados).toHaveLength(1);
    expect(enviados[0].html).not.toContain("golpe.com");
  });
});

describe("perfis-alvo do LinkedIn", () => {
  it("lê o link do perfil de vários jeitos e recusa o que não é perfil", () => {
    expect(urlDoPerfil("linkedin.com/in/Fulana-Silva/?trk=x")).toBe("https://www.linkedin.com/in/fulana-silva");
    expect(urlDoPerfil("https://pt.linkedin.com/company/metodo-claro/")).toBe("https://www.linkedin.com/company/metodo-claro");
    expect(urlDoPerfil("https://www.linkedin.com/feed/")).toBeNull();
    expect(urlDoPerfil("https://linkedin.com.golpe.com/in/x")).toBeNull();
    expect(urlDoPost("https://www.linkedin.com/posts/fulana_tema-activity-123?utm=x")).toBe("https://www.linkedin.com/posts/fulana_tema-activity-123");
    expect(urlDoPost("https://x.com/a")).toBeNull();
  });

  it("rodízio: os nunca lembrados primeiro, depois os mais antigos; inativo fica fora", () => {
    const p = (id: string, ultimo: string | null, ativo = true): PerfilAlvo => ({ id, nome: id, url: "", motivo: null, ativo, ultimo_lembrete: ultimo, criado_em: `2026-09-0${id.length}T00:00:00Z` });
    expect(perfisDoDia([p("a", "2026-09-30"), p("bb", null), p("ccc", "2026-09-29"), p("dddd", null, false)]).map((x) => x.id)).toEqual(["bb", "ccc"]);
  });

  it("o rascunho tem de ter 150+ caracteres, sem link, hashtag, travessão, isca nem elogio vazio", () => {
    const bom = "Passei por isso quando abri o Método Claro: a dúvida da cliente sobre tempo era a mesma que você descreve. O que mudou foi explicar o processo antes de falar de resultado. Você mede isso de algum jeito?";
    expect(problemaDoComentario(bom)).toBeNull();
    expect(problemaDoComentario("Concordo muito.")).toBe("curto");
    expect(problemaDoComentario(`Parabéns pelo post! ${bom}`)).toBe("elogio vazio");
    expect(problemaDoComentario(`${bom} #menopausa`)).toBe("hashtag");
    expect(problemaDoComentario(`${bom} Veja em https://x.com`)).toBe("link");
    expect(problemaDoComentario(bom.replace(":", " —"))).toBe("travessão");
    expect(problemaDoComentario(`${bom} Comente aqui embaixo.`)).toBe("isca");
    // Teste real de 01/10: jargão de venda e muleta.
    expect(problemaDoComentario(`${bom} A maior objeção é o tempo.`)).toMatch(/jargão/);
    expect(problemaDoComentario(`${bom} É uma dor muito latente.`)).toMatch(/jargão/);
    expect(problemaDoComentario(`${bom} Enfim, é isso.`)).toMatch(/muleta/);
  });

  it("escreve de novo uma vez quando o primeiro sai curto; o pedido leva o post e a memória", async () => {
    const respostas = [JSON.stringify({ comentario: "Curto." }), JSON.stringify({ comentario: "a".repeat(80) + " " + "b".repeat(80) })];
    const pedidos: string[] = [];
    const llm = { nome: "falso", gerar: async (_s: string, p: string) => (pedidos.push(p), respostas.shift()!) };
    const pedido = pedidoDoRascunho({ texto_post: "Post sobre confiança", founder: { nome: "Ana", negocio: "protocolo", tom: null, expressoes: [] }, memoria: ["Uma cliente pediu desculpas."] });
    expect(pedido).toContain("Post sobre confiança");
    expect(pedido).toContain("Uma cliente pediu desculpas.");
    expect(await escreverRascunho(llm, pedido)).toHaveLength(161);
    expect(pedidos[1]).toMatch(/menos de 150 caracteres/);
  });

  it("lembrete: só em dia útil a partir das 8h, uma vez por dia, e marca os perfis do e-mail", async () => {
    const perfil = (id: string): PerfilAlvo => ({ id, nome: `Pessoa ${id}`, url: `https://www.linkedin.com/in/${id}`, motivo: null, ativo: true, ultimo_lembrete: null, criado_em: "2026-09-01T00:00:00Z" });
    const reservas = new Set<string>();
    const marcados: string[][] = [];
    const enviados: string[] = [];
    const deps = (agora: Date) => ({
      disponivel: () => true, contas: async () => [{ workspace_id: WS, perfis: [perfil("a"), perfil("b"), perfil("c")] }], ligado: async () => true,
      dono: async () => ({ email: "f@x.com" }), reservar: async (_: string, dia: string) => (reservas.has(dia) ? false : (reservas.add(dia), true)),
      concluir: async () => undefined, marcar: async (_: string, ids: string[]) => void marcados.push(ids),
      links: () => ({ ...links, linkRascunho: "https://vozel.ai/app" }), enviar: async (e: { assunto: string }) => (enviados.push(e.assunto), "id"), agora: () => agora,
    });
    expect((await createLembretePerfis(deps(new Date("2026-10-03T15:00:00Z")))()).motivo).toBe("fora da hora do lembrete"); // sábado
    expect((await createLembretePerfis(deps(new Date("2026-10-02T10:00:00Z")))()).motivo).toBe("fora da hora do lembrete"); // 7h
    const rodar = createLembretePerfis(deps(AGORA));
    expect((await rodar()).enviados).toBe(1);
    expect((await rodar()).enviados).toBe(0);
    expect(marcados).toEqual([["a", "b"]]);
    expect(enviados[0]).toBe("Hoje: comente em Pessoa a e Pessoa b");
  });
});

describe("e-mails dos avisos", () => {
  it("nenhum e-mail com travessão, grátis ou viral, e todos com o descadastro", () => {
    const reuniao = { tipo: "reuniao" as const, semana: "2026-09-28", funcionou: "“A” foi o seu melhor post.", porque: "Ainda é cedo.", muda: "Na próxima pauta: mais carrossel.", aprovar: [{ aba: "pauta" as const, quantos: 2, texto: "2 posts da pauta esperam o seu sim ou não." }], numeros: { publicados: 1, medidos: 1, alcance: 10, comentarios: 1, negocio: 0 }, parcial: false };
    const emails = [
      montarEmailReuniao(reuniao, { ...links, nome: "Ana Souza", marca: "Método Claro", linkResultados: "https://vozel.ai/r", linkPauta: "https://vozel.ai/p", linkCaixa: "https://vozel.ai/c" }),
      montarEmailPrimeiraHora({ ...links, gancho: "Funciona?", rede: "linkedin", minutos: 7, comentarios: 3, aguardando: 2, linkCaixa: "https://vozel.ai/c", linkPost: null }),
      montarEmailComentariosLinkedin({ ...links, gancho: null, novos: 1, total: 5, linkPost: null, linkRascunho: "https://vozel.ai/c" }),
      montarEmailPerfisAlvo({ ...links, perfis: [{ nome: "Fulana", url: "https://www.linkedin.com/in/fulana" }], linkRascunho: "https://vozel.ai/r" }),
    ];
    for (const e of emails) {
      expect(`${e.assunto} ${e.texto}`).not.toMatch(/—|–|grát|gratuit|viral/i);
      expect(e.texto).toContain(links.linkDescadastro);
      expect(e.html).toContain("Parar de receber este");
    }
    expect(emails[0].assunto).toBe("Ana, a sua semana em 3 frases");
    expect(emails[0].texto).toContain("2 posts da pauta esperam o seu sim ou não: https://vozel.ai/p");
    expect(emails[3].html).toContain("https://www.linkedin.com/in/fulana/recent-activity/all/");
    expect(atividadeRecente("https://www.linkedin.com/in/x/")).toBe("https://www.linkedin.com/in/x/recent-activity/all/");
  });
});

describe("token do descadastro por aviso", () => {
  it("assina o workspace e o tipo; token mexido não vale", () => {
    vi.stubEnv("EMAIL_SEMANAL_SEGREDO", "s".repeat(40));
    const t = tokenAviso(WS, "reuniao");
    expect(tipoDoToken(t)).toBe("reuniao");
    expect(avisoDoToken(t)).toEqual({ workspaceId: WS, tipo: "reuniao" });
    const outroTipo = t.replace(/^a1\.([^.]+)\.0\./, "a1.$1.1.");
    expect(avisoDoToken(outroTipo)).toBeNull();
    expect(avisoDoToken("qualquer.coisa")).toBeNull();
  });
});
