import { describe, expect, it, vi } from "vitest";
import type { LLM } from "@/lib/llm";
import type { MemoriaMotor } from "@/lib/memoria/contrato";
import { classePorSinais, classeDeReserva, classificar } from "@/lib/respostas/classificar";
import { AUTOMATICO_LIBERADO, type MensagemCaixa } from "@/lib/respostas/contrato";
import { guardarRascunho, modoDaMensagem, promessaDaFrase, respostaRepetida } from "@/lib/respostas/guardas";
import { AVISO_CRITICA, AVISO_FALHA, AVISO_INSINUACAO, AVISO_INVENTADO, AVISO_LIMITE, AVISO_SEM_REVISOR, responderComFounder, responderMensagem, type DependenciasRespostas } from "@/lib/respostas";
import { aberturaDaResposta, aberturaRepetida } from "@/lib/respostas/guardas";
import { AVISO_PRECISA_DE_VOCE, escreverRascunho, pedidoDoRascunho, revisarResposta, usaEmoji } from "@/lib/respostas/rascunho";

const scope = { userId: "u1", workspaceId: "w1" } as never;

function msg(texto: string, extra: Partial<MensagemCaixa> = {}): MensagemCaixa {
  return { id: "c1", rede: "instagram", tipo: "comentario", texto, autor: { nome: "Ana" }, recebida_em: "2026-10-01T12:00:00Z", ...extra };
}

const memoria: MemoriaMotor = {
  itens: [
    { id: "i-1", perfil: "founder", tipo: "opiniao", texto: "Menopausa não é doença, é uma fase que pede rotina de sono e força.", fonte: "fala", usado_em_posts: 0, similaridade: 0.8 },
    { id: "i-2", perfil: "founder", tipo: "historia", texto: "Comecei o Método Claro depois de ver minha mãe sem informação na menopausa.", fonte: "fala", usado_em_posts: 1, similaridade: 0.7 },
  ],
  estilo: { founder: { tom: "acolhedor e direto", palavras_que_usa: ["olha"], palavras_proibidas: ["guerreira"], ganchos_preferidos: [], tamanho_frase: "curta", emojis: false } },
};

function llm(...respostas: string[]): LLM & { gerar: ReturnType<typeof vi.fn> } {
  const gerar = vi.fn();
  for (const r of respostas) gerar.mockResolvedValueOnce(r);
  return { nome: "fake", gerar } as never;
}

describe("guardas do rascunho", () => {
  it("acha promessa de preço, prazo, resultado e viral", () => {
    expect(promessaDaFrase("O programa custa R$ 497.")).toBe("preço");
    expect(promessaDaFrase("Hoje tem desconto para você.")).toBe("preço");
    expect(promessaDaFrase("Respondo amanhã sem falta.")).toBe("prazo");
    expect(promessaDaFrase("Em 7 dias você sente.")).toBe("prazo");
    expect(promessaDaFrase("Garanto que funciona.")).toBe("resultado");
    expect(promessaDaFrase("Funciona 100% das vezes.")).toBe("resultado");
    expect(promessaDaFrase("Com certeza vai dar certo.")).toBe("resultado");
    expect(promessaDaFrase("Esse post vai viralizar.")).toBe("resultado");
    expect(promessaDaFrase("Que bom que você gostou!")).toBeNull();
  });

  it("usa as regras de saúde e da OAB só quando o nicho pede", () => {
    expect(promessaDaFrase("O protocolo cura o fogacho.")).toBeNull();
    expect(promessaDaFrase("O protocolo cura o fogacho.", { saude: true })).toMatch(/^saúde/);
    expect(promessaDaFrase("Aqui é causa ganha.", { juridico: true })).toMatch(/^OAB/);
  });

  it("tira a frase que promete e mantém o resto", () => {
    const r = guardarRascunho("Que bom te ver por aqui! O programa custa R$ 497. Me chama no privado que eu te conto como funciona.", { tipo: "comentario", rede: "instagram" });
    expect(r.texto).toBe("Que bom te ver por aqui! Me chama no privado que eu te conto como funciona.");
    expect(r.mexeu).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/preço/);
  });

  it("sem frase segura, não há rascunho", () => {
    const r = guardarRascunho("Garanto resultado em 7 dias.", { tipo: "comentario", rede: "instagram" });
    expect(r.texto).toBeNull();
    expect(r.avisos.join(" ")).toMatch(/Escreva a sua/);
  });

  it("troca travessão, tira link, hashtag e emoji demais", () => {
    const r = guardarRascunho("Isso mesmo — rotina primeiro 😊😊 #menopausa veja https://x.com/a", { tipo: "comentario", rede: "instagram" });
    expect(r.texto).not.toMatch(/—|#|https|😊😊/);
    expect(r.texto).toContain("Isso mesmo, rotina primeiro");
  });

  it("tira a frase com palavra que o founder não usa e marca frase de atendimento", () => {
    const r = guardarRascunho("Você é uma guerreira. Fico à disposição para qualquer coisa.", { tipo: "comentario", rede: "instagram", proibidas: ["guerreira"] });
    expect(r.texto).toBe("Fico à disposição para qualquer coisa.");
    expect(r.tiques).toContain("fecho de atendimento");
  });

  it("banca de 01/10: tira o \"Enfim,\", e marca fala de sistema e gênero sem saber o do founder", () => {
    const r = guardarRascunho("Que bom ler isso, Lu. Enfim, vale conversar no privado.", { tipo: "comentario", rede: "instagram" });
    expect(r.texto).toBe("Que bom ler isso, Lu. Vale conversar no privado.");
    expect(guardarRascunho("Valeu por vir contar, enfim, é isso que dá gosto.", { tipo: "comentario", rede: "instagram" }).texto).toBe("Valeu por vir contar, é isso que dá gosto.");
    expect(r.mexeu).toBe(false);
    expect(guardarRascunho("Nada na minha memória fala de palestra.", { tipo: "comentario", rede: "instagram" }).tiques).toContain("fala de sistema");
    expect(guardarRascunho("Obrigado, Beth! Fiquei curioso.", { tipo: "comentario", rede: "instagram" }).tiques).toContain("palavra com gênero sobre você");
    expect(guardarRascunho("Obrigada, Beth!", { tipo: "comentario", rede: "instagram", genero: "feminino" }).tiques).toEqual([]);
  });

  it("banca de 01/10: em saúde, melhora de cliente e tempo do corpo saem", () => {
    const op = { tipo: "dm" as const, rede: "instagram" as const, saude: true };
    expect(guardarRascunho("Já tive clientes que usaram o protocolo e melhoraram da menopausa. Me conta do seu caso.", op).texto).toBe("Me conta do seu caso.");
    expect(guardarRascunho("Três semanas é um tempo bom para o corpo começar a responder. Que bom!", op).texto).toBe("Que bom!");
    expect(promessaDaFrase("Uma cliente me contou que dormiu melhor.", { saude: false })).toBeNull();
  });

  it("corta comentário longo no fim de uma frase", () => {
    const longo = Array.from({ length: 12 }, (_, i) => `Frase número ${i} com algumas palavras a mais.`).join(" ");
    const r = guardarRascunho(longo, { tipo: "comentario", rede: "instagram" });
    expect(r.texto!.length).toBeLessThanOrEqual(280);
    expect(r.texto!.endsWith(".")).toBe(true);
  });

  it("acha resposta repetida", () => {
    expect(respostaRepetida("Que bom que ajudou, Ana!", ["que bom que ajudou ana"])).toBeTruthy();
    expect(respostaRepetida("Obrigada por contar da sua mãe, isso me tocou muito", ["obrigada por contar da sua mae isso me tocou demais"])).toBeTruthy();
    expect(respostaRepetida("Sono vem antes de tudo", ["Treino de força ajuda muito"])).toBeNull();
  });
});

describe("modo da mensagem", () => {
  const base = { rede: "instagram" as const, confianca: 0.9, memoria_responde: true, rascunho_mexido: false, tem_rascunho: true };

  it("nesta rodada tudo começa em aprovar e spam em nunca", () => {
    expect(AUTOMATICO_LIBERADO).toBe(false);
    for (const classe of ["elogio", "pergunta", "possivel_cliente", "critica", "outro"] as const) {
      expect(modoDaMensagem({ ...base, classe, modos: { instagram: { [classe]: "automatico" } } })).toBe("aprovar");
    }
    expect(modoDaMensagem({ ...base, classe: "spam" })).toBe("nunca");
  });

  it("depois da banca: elogio e pergunta respondida vão sozinhos; crítica, lead e LinkedIn nunca", () => {
    const l = { liberado: true };
    expect(modoDaMensagem({ ...base, ...l, classe: "elogio" })).toBe("automatico");
    expect(modoDaMensagem({ ...base, ...l, classe: "pergunta" })).toBe("automatico");
    expect(modoDaMensagem({ ...base, ...l, classe: "pergunta", memoria_responde: false })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "critica", modos: { instagram: { critica: "automatico" } } })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "possivel_cliente", modos: { instagram: { possivel_cliente: "automatico" } } })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "elogio", rede: "linkedin" })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "elogio", confianca: 0.5 })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "elogio", rascunho_mexido: true })).toBe("aprovar");
    expect(modoDaMensagem({ ...base, ...l, classe: "elogio", modos: { instagram: { elogio: "nunca" } } })).toBe("nunca");
  });
});

describe("classificação", () => {
  it("resolve sem IA: só emoji, marcação e spam", () => {
    expect(classePorSinais(msg("😍😍🔥"))?.classe).toBe("elogio");
    expect(classePorSinais(msg("@maria_123"))?.classe).toBe("outro");
    expect(classePorSinais(msg("Ganhe seguidores reais! Clique no link https://seg.xyz"))?.classe).toBe("spam");
    expect(classePorSinais(msg("Quanto custa a consulta?"))).toBeNull();
  });

  it("reserva pelas palavras quando o modelo falha", () => {
    expect(classeDeReserva(msg("Isso é mentira, não funciona")).classe).toBe("critica");
    expect(classeDeReserva(msg("Quanto custa?")).classe).toBe("possivel_cliente");
    expect(classeDeReserva(msg("Vale para quem tem 60?")).classe).toBe("pergunta");
  });

  it("palavra dura derruba a confiança de classe branda", async () => {
    const c = await classificar(msg("Absurdo, mas gostei do vídeo"), llm('{"classe":"elogio","confianca":0.95}'));
    expect(c).toMatchObject({ classe: "elogio", fonte: "modelo" });
    expect(c.confianca).toBeLessThanOrEqual(0.6);
  });

  it("modelo com erro vai para a reserva", async () => {
    const falho = { nome: "x", gerar: vi.fn().mockRejectedValue(new Error("x")) } as never;
    expect((await classificar(msg("Quanto custa?"), falho)).fonte).toBe("reserva");
  });
});

describe("rascunho", () => {
  it("leva memória, estilo, post e a mensagem como dado; mapeia os ids", () => {
    const { pedido, ids } = pedidoDoRascunho({ mensagem: msg("Vale para quem já passou dos 60?", { post: { gancho: "Sono primeiro" } }), classe: "pergunta", memoria, recentes: ["Que bom!"] });
    expect(pedido).toContain("m1 (opiniao): Menopausa");
    expect(pedido).toContain("Tom: acolhedor e direto");
    expect(pedido).toContain("POST:\nSono primeiro");
    expect(pedido).toContain("RESPOSTAS RECENTES");
    expect(ids.get("m2")).toBe("i-2");
  });

  it("devolve o texto guardado e os itens usados", async () => {
    const r = await escreverRascunho(llm('{"rascunho":"Vale sim, Ana. Sono e força valem em qualquer idade.","responde_com_memoria":true,"memoria_usada":["m1","m9"]}'), { mensagem: msg("Vale para 60?"), classe: "pergunta", memoria });
    expect(r).toMatchObject({ texto: "Vale sim, Ana. Sono e força valem em qualquer idade.", memoria_usada: ["i-1"], memoria_responde: true, mexeu: false });
  });

  it("tique faz uma volta de correção", async () => {
    const m = llm(
      '{"rascunho":"Ótima pergunta! Vale sim.","responde_com_memoria":true,"memoria_usada":[]}',
      '{"rascunho":"Vale sim, a rotina de sono serve para qualquer idade.","responde_com_memoria":true,"memoria_usada":["m1"]}',
    );
    const r = await escreverRascunho(m, { mensagem: msg("Vale para 60?"), classe: "pergunta", memoria });
    expect(m.gerar).toHaveBeenCalledTimes(2);
    expect(String(m.gerar.mock.calls[1][1])).toMatch(/Corrija: tire a frase pronta/);
    expect(r.texto).toBe("Vale sim, a rotina de sono serve para qualquer idade.");
    expect(r.tiques).toEqual([]);
  });
});

describe("responderMensagem", () => {
  const deps = (classificador: LLM | null, escritor: LLM | null, cabe = true, revisor: LLM | null = llm('{"promessa":[],"inventado":[]}')): DependenciasRespostas => ({
    classificador: () => classificador, escritor: () => escritor, memoria: async () => memoria, cabeNoDia: async () => cabe, revisor: () => revisor,
  });

  it("crítica: rascunho com aviso e sempre em aprovar", async () => {
    const r = await responderMensagem(scope, msg("Discordo, isso não funciona"), {}, deps(
      llm('{"classe":"critica","confianca":0.9}'),
      llm('{"rascunho":"Entendo, Ana. Cada corpo responde de um jeito, e eu gosto de ouvir quem tentou.","responde_com_memoria":false,"memoria_usada":[]}'),
    ));
    expect(r).toMatchObject({ classe: "critica", modo: "aprovar" });
    expect(r.rascunho).toMatch(/^Entendo/);
    expect(r.avisos[0]).toBe(AVISO_CRITICA);
  });

  it("spam: nunca, sem rascunho e sem chamar o escritor", async () => {
    const escritor = llm();
    const r = await responderMensagem(scope, msg("Ganhe seguidores! link na bio"), {}, deps(llm(), escritor));
    expect(r).toMatchObject({ classe: "spam", modo: "nunca", rascunho: null });
    expect(escritor.gerar).not.toHaveBeenCalled();
  });

  it("saúde: frase de cura sai do rascunho", async () => {
    const r = await responderMensagem(scope, msg("Funciona para fogacho?"), { nicho: "healthtech" }, deps(
      llm('{"classe":"pergunta","confianca":0.9}'),
      llm('{"rascunho":"O protocolo cura o fogacho. Me chama no privado que eu te explico como funciona.","responde_com_memoria":false,"memoria_usada":[]}'),
    ));
    expect(r.rascunho).toBe("Me chama no privado que eu te explico como funciona.");
    expect(r.modo).toBe("aprovar");
  });

  it("saúde pelo texto da marca quando o nicho não está confirmado", async () => {
    const r = await responderMensagem(scope, msg("Funciona?"), { nicho: null, marca: "Protocolo para mulheres na menopausa" }, deps(
      llm('{"classe":"pergunta","confianca":0.9}'),
      llm('{"rascunho":"Funciona rápido para o calor. Conta pra mim o que você sente.","responde_com_memoria":false,"memoria_usada":[]}'),
    ));
    expect(r.rascunho).toBe("Conta pra mim o que você sente.");
  });

  it("limite do dia: classe sem rascunho, com aviso", async () => {
    const r = await responderMensagem(scope, msg("Quanto custa?"), {}, deps(llm('{"classe":"possivel_cliente","confianca":0.9}'), llm(), false));
    expect(r).toMatchObject({ classe: "possivel_cliente", rascunho: null, modo: "aprovar" });
    expect(r.avisos).toContain(AVISO_LIMITE);
  });

  it("falha do escritor não lança: aprovar com aviso", async () => {
    const falho = { nome: "x", gerar: vi.fn().mockRejectedValue(new Error("x")) } as never;
    const r = await responderMensagem(scope, msg("Vale para 60?"), {}, deps(llm('{"classe":"pergunta","confianca":0.9}'), falho));
    expect(r).toMatchObject({ classe: "pergunta", rascunho: null, modo: "aprovar" });
    expect(r.avisos).toContain(AVISO_FALHA);
  });

  it("mensagem fora do formato não lança", async () => {
    const r = await responderMensagem(scope, { id: "" } as never, {}, deps(null, null));
    expect(r).toMatchObject({ classe: "outro", modo: "aprovar", rascunho: null });
  });

  it("memória sem o fato: sem rascunho, com a pergunta para a founder", async () => {
    const r = await responderMensagem(scope, msg("Você atende online? Moro em Portugal."), {}, deps(
      llm('{"classe":"possivel_cliente","confianca":0.9}'),
      llm('{"rascunho":"","responde_com_memoria":false,"memoria_usada":[],"pergunta_founder":"Você atende online, para quem mora fora do Brasil?"}'),
    ));
    expect(r).toMatchObject({ rascunho: null, modo: "aprovar", pergunta_founder: "Você atende online, para quem mora fora do Brasil?" });
    expect(r.avisos).toContain(AVISO_PRECISA_DE_VOCE);
  });

  it("elogio não vira pergunta para a founder", async () => {
    const r = await responderMensagem(scope, msg("Amei o post!"), {}, deps(
      llm('{"classe":"elogio","confianca":0.95}'),
      llm('{"rascunho":"Que bom, Ana!","responde_com_memoria":true,"memoria_usada":[],"pergunta_founder":"Você quer agradecer?"}'),
    ));
    expect(r).toMatchObject({ rascunho: "Que bom, Ana!", pergunta_founder: null });
  });

  it("nicho regulado: o revisor tira a promessa por insinuação", async () => {
    const r = await responderMensagem(scope, msg("Qual chá para o calor?"), { nicho: "healthtech" }, deps(
      llm('{"classe":"pergunta","confianca":0.9}'),
      llm('{"rascunho":"Chá e quantidade quem orienta é o médico. O protocolo é justamente uma rotina de cuidado para isso.","responde_com_memoria":true,"memoria_usada":[]}'),
      true,
      llm('{"promessa":["O protocolo é justamente uma rotina de cuidado para isso."],"inventado":[]}'),
    ));
    expect(r.rascunho).toBe("Chá e quantidade quem orienta é o médico.");
    expect(r.avisos).toContain(AVISO_INSINUACAO);
    expect(r.modo).toBe("aprovar");
  });

  it("revisor fora do ar deixa o rascunho com aviso; nicho comum: a promessa não conta, o fato inventado sai", async () => {
    const falho = { nome: "x", gerar: vi.fn().mockRejectedValue(new Error("x")) } as never;
    const r = await responderMensagem(scope, msg("Gostei"), { nicho: "seguros" }, deps(llm('{"classe":"elogio","confianca":0.9}'), llm('{"rascunho":"Que bom, Ana.","responde_com_memoria":true,"memoria_usada":[]}'), true, falho));
    expect(r.rascunho).toBe("Que bom, Ana.");
    expect(r.avisos).toContain(AVISO_SEM_REVISOR);
    const comum = await responderMensagem(scope, msg("Gostei"), { nicho: "moda" }, deps(
      llm('{"classe":"elogio","confianca":0.9}'),
      llm('{"rascunho":"Valeu, Ana. Eu atendo há dez anos.","responde_com_memoria":true,"memoria_usada":[]}'),
      true,
      llm('{"promessa":["Valeu, Ana."],"inventado":["Eu atendo há dez anos."]}'),
    ));
    expect(comum.rascunho).toBe("Valeu, Ana.");
    expect(comum.avisos).toContain(AVISO_INVENTADO);
    expect(comum.avisos).not.toContain(AVISO_INSINUACAO);
    expect(comum.modo).toBe("aprovar");
  });
});

describe("revisarResposta", () => {
  it("só tira frase que está no rascunho; sem sobra, null; manda a memória e o post ao revisor", async () => {
    const r1 = llm('{"promessa":[],"inventado":["frase que não existe aqui"]}');
    expect(await revisarResposta(r1, { mensagem: "m", rascunho: "Que bom te ver.", memoria: ["Sono vem antes."], post: "Sono primeiro" })).toEqual({ texto: "Que bom te ver.", tiradas: [], motivos: [], conferido: true });
    expect(String(r1.gerar.mock.calls[0][1])).toContain("- Sono vem antes.");
    expect(String(r1.gerar.mock.calls[0][1])).toContain("POST:\nSono primeiro");
    expect((await revisarResposta(llm('{"promessa":["Vai resolver o seu calor."],"inventado":[]}'), { mensagem: "m", rascunho: "Vai resolver o seu calor.", regulado: true })).texto).toBeNull();
  });

  it("trecho no meio de uma frase: sai a frase inteira, sem deixar texto quebrado", async () => {
    const r = await revisarResposta(llm('{"promessa":[],"inventado":["e não pra todo mundo ao mesmo tempo"]}'), {
      mensagem: "m", rascunho: "Cláudia, que bom que o post fez sentido. A ideia era falar com você, e não pra todo mundo ao mesmo tempo.",
    });
    expect(r.texto).toBe("Cláudia, que bom que o post fez sentido.");
  });

  it("história de cliente enfeitada sai, e a parte fiel fica", async () => {
    const r = await revisarResposta(llm('{"promessa":[],"inventado":["Ela teve a coragem de voltar para contar."]}'), {
      mensagem: "Que linda a história", rascunho: "A história dela me marcou. Ela teve a coragem de voltar para contar.", memoria: ["Uma cliente pediu desculpas por ter duvidado."],
    });
    expect(r).toMatchObject({ texto: "A história dela me marcou.", motivos: ["inventado"] });
  });
});

describe("abertura e emoji", () => {
  it("a abertura ignora o nome e o oi; repetir a das últimas respostas é tique", () => {
    expect(aberturaDaResposta("Cláudia, que bom ler isso.", "Cláudia")).toBe("que bom");
    expect(aberturaDaResposta("Oi, Patrícia! Que bom ouvir isso.", "Patrícia")).toBe("que bom");
    expect(aberturaRepetida("Neide, que bom que a frase te tocou.", ["Márcia, que bom ler isso."], "Neide")).toBe("que bom");
    expect(aberturaRepetida("Neide, essa frase é o centro do post.", ["Márcia, que bom ler isso."], "Neide")).toBeNull();
    const r = guardarRascunho("Neide, que bom que a frase te tocou.", { tipo: "comentario", rede: "instagram", recentes: ["Oi, Márcia! Que bom ler isso."], autor: "Neide" });
    expect(r.tiques).toContain('abertura repetida ("que bom")');
  });

  it("emoji só quando a conta usa (memória, ou o post sem essa informação)", () => {
    expect(guardarRascunho("Valeu, Beth 😊", { tipo: "comentario", rede: "instagram", emoji: false }).texto).toBe("Valeu, Beth");
    expect(guardarRascunho("Valeu, Beth 😊", { tipo: "comentario", rede: "instagram", emoji: true }).texto).toBe("Valeu, Beth 😊");
    const semEstilo = { ...memoria, estilo: {} };
    expect(usaEmoji({ memoria, mensagem: msg("x", { post: { legenda: "Bom dia 🌞" } }) })).toBe(false);
    expect(usaEmoji({ memoria: semEstilo, mensagem: msg("x", { post: { legenda: "Bom dia 🌞" } }) })).toBe(true);
    expect(usaEmoji({ memoria: semEstilo, mensagem: msg("x") })).toBe(false);
  });

  it("elogio: até 2 frases e sem pergunta pronta no fim", () => {
    const r = guardarRascunho("Renata, que bom que chegou nelas. Falar sem drama ajuda. É a ideia do post. O que elas acharam?", { tipo: "comentario", rede: "instagram", elogio: true });
    expect(r.texto).toBe("Renata, que bom que chegou nelas. Falar sem drama ajuda.");
    expect(guardarRascunho("Valeu, Ana! O que mais te tocou?", { tipo: "comentario", rede: "instagram", elogio: true }).texto).toBe("Valeu, Ana!");
    expect(guardarRascunho("O que mais te tocou?", { tipo: "comentario", rede: "instagram", elogio: true }).texto).toBe("O que mais te tocou?");
  });

  it("trecho de 5 palavras repetido de uma resposta recente é tique", () => {
    const recentes = ["Beth, falar do assunto sem drama já ajuda a abrir a conversa."];
    const r = guardarRascunho("Fernanda, falar do assunto sem drama já ajuda muito.", { tipo: "comentario", rede: "instagram", recentes, autor: "Fernanda" });
    expect(r.tiques.some((t) => t.startsWith("trecho repetido"))).toBe(true);
    expect(guardarRascunho("Fernanda, o seu olhar de RH pesa.", { tipo: "comentario", rede: "instagram", recentes, autor: "Fernanda" }).tiques).toEqual([]);
  });

  it("abertura repetida faz uma volta de correção com o pedido de abrir diferente", async () => {
    const m = llm(
      '{"rascunho":"Ana, que bom ler isso.","responde_com_memoria":true,"memoria_usada":[]}',
      '{"rascunho":"Ana, a parte da rotina é a que mais me pedem.","responde_com_memoria":true,"memoria_usada":[]}',
    );
    const r = await escreverRascunho(m, { mensagem: msg("Amei!"), classe: "elogio", memoria, recentes: ["Beth, que bom ler isso."] });
    expect(String(m.gerar.mock.calls[1][1])).toMatch(/abra a resposta de outro jeito/);
    expect(r.texto).toBe("Ana, a parte da rotina é a que mais me pedem.");
  });
});

describe("responderComFounder", () => {
  it("o texto vai palavra por palavra, a promessa só vira aviso, e a pergunta com a resposta vão para a memória", async () => {
    const aprender = vi.fn(async () => undefined);
    const r = await responderComFounder(scope, { mensagem: msg("Atende online?"), pergunta: "Você atende online?", resposta: "  Atendo sim, por vídeo. Obrigada por perguntar! Garanto resultado.  " }, { nicho: "healthtech" }, { aprender });
    expect(r.texto).toBe("Atendo sim, por vídeo. Obrigada por perguntar! Garanto resultado.");
    expect(r.avisos.join(" ")).toMatch(/Atenção: a guarda tiraria/);
    expect(r.avisos.join(" ")).not.toMatch(/gênero/);
    expect(aprender).toHaveBeenCalledWith(scope, "Você atende online?\nAtendo sim, por vídeo. Obrigada por perguntar! Garanto resultado.");
  });

  it("falha ao guardar na memória não derruba", async () => {
    const r = await responderComFounder(scope, { mensagem: msg("x"), pergunta: "p", resposta: "Sim." }, {}, { aprender: async () => { throw new Error("x"); } });
    expect(r).toEqual({ texto: "Sim.", avisos: [] });
  });
});

