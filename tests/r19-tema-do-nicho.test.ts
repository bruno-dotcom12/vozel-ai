// Rodada 19 (Prisma, Onda 2): o voto "fora do tema do nicho" refeito em lote, sem imagem, com o assunto do nicho. Sem IA paga.
import { describe, expect, it } from "vitest";
import { SISTEMA_TEMA_DO_NICHO, lerVotosDoTema, montarPedidoDoTema, type ItemDoTema } from "@/lib/radar/tema-do-nicho";

const item = (id: string, extra: Partial<ItemDoTema> = {}): ItemDoTema => ({ id, nicho: "pets", formato: "carrossel", tipo_conteudo: "educativo", gancho: "10 frutas que os cães podem comer", por_que: "Resolve o medo de intoxicar o animal.", estrutura: ["capa", "lista"], ...extra });

describe("o pedido do voto", () => {
  it("leva o que o nicho cobre, e cada post com id, formato, tipo, gancho, o que faz e a estrutura", () => {
    const p = JSON.parse(montarPedidoDoTema([item("t01"), item("t02", { nicho: "advocacia", gancho: "Quando o excesso de trabalho gera dano existencial?" })]));
    expect(p.nichos.pets).toMatch(/animais de estimação/);
    expect(p.nichos.advocacia).toMatch(/direito/);
    expect(p.posts).toHaveLength(2);
    expect(p.posts[0]).toMatchObject({ id: "t01", nicho: "pets", formato: "carrossel", gancho: "10 frutas que os cães podem comer" });
  });

  it("não carrega o voto de hoje nem a palavra do motivo anterior (o voto novo é às cegas)", () => {
    const texto = montarPedidoDoTema([item("t01", { por_que: "Entrega um catálogo" })]);
    expect(texto).not.toMatch(/tema_do_nicho|serve_de_modelo|motivo_nao_modelo|fora do tema/i);
  });

  it("o prompt é por princípio: sem caso, sem marca, sem travessão nem a palavra grátis", () => {
    expect(SISTEMA_TEMA_DO_NICHO).not.toMatch(/[—–]|grátis|gratuito|\bfree\b/i);
    expect(SISTEMA_TEMA_DO_NICHO).toMatch(/DENTRO/);
    expect(SISTEMA_TEMA_DO_NICHO).toMatch(/FORA/);
    expect(SISTEMA_TEMA_DO_NICHO).toMatch(/nunca instru/i);
  });
});

describe("a leitura dos votos", () => {
  it("lê dentro true e false por id, com o motivo", () => {
    const v = lerVotosDoTema('{"votos": [{"id": "t01", "dentro": true, "motivo": "fala de cuidado com cães"}, {"id": "t02", "dentro": false, "motivo": "política"}]}');
    expect(v.get("t01")).toEqual({ dentro: true, motivo: "fala de cuidado com cães" });
    expect(v.get("t02")).toEqual({ dentro: false, motivo: "política" });
  });

  it("voto ausente ou malformado NÃO vira 'fora do tema' (o catch(false) do voto de hoje): fica sem voto", () => {
    const v = lerVotosDoTema('{"votos": [{"id": "t01"}, {"id": "t02", "dentro": "talvez"}, {"dentro": true}, {"id": "t04", "dentro": true}]}');
    expect(v.has("t01")).toBe(false);
    expect(v.has("t02")).toBe(false);
    expect(v.get("t04")?.dentro).toBe(true);
    expect(v.size).toBe(1);
  });

  it("aceita 'sim' e 'não' escritos, resposta com texto em volta e cerca de código; texto sem JSON dá mapa vazio", () => {
    expect(lerVotosDoTema('Aqui vai:\n```json\n{"votos": [{"id": "a", "dentro": "sim"}, {"id": "b", "dentro": "não"}]}\n```').get("b")?.dentro).toBe(false);
    expect(lerVotosDoTema("não consegui").size).toBe(0);
  });
});
