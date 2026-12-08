// Rodada 15C, Fase 3 (depois da prova de pets 3): forma em série não sai da série, frase única acima do teto é cortada
// entre orações completas, e as chamadas genéricas novas ("conta aqui", "conta pra gente", "marca quem").
import { describe, expect, it } from "vitest";
import type { PostGerado } from "@/lib/types";
import { dividirLaminas, partirOracoes } from "@/lib/motor/divisor";
import { portao } from "@/lib/qualidade/portao";
import { blocoDaForma, formaPorId } from "@/lib/motor/formas";
import { chamadaDeReservaDoPost, distribuirChamadas } from "@/lib/motor/chamadas";

const fim = { titulo: "Manda para quem divide o cachorro", texto: "Manda para quem divide o cachorro com você." };
const post = (slides: PostGerado["slides"], extra: Partial<PostGerado> = {}): PostGerado => ({
  id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Saio às 7h pedindo desculpa pro cachorro\nEle nem olha",
  slides: [{ titulo: "Saio às 7h pedindo desculpa pro cachorro", texto: "Ele nem olha" }, ...slides, fim],
  legendas: { instagram: "Saio às 7h.\n\nManda para quem divide o cachorro com você." } as PostGerado["legendas"], hashtags: [], padrao_inspirador: "", por_que: "", forma: "cena_do_grupo_meme", ...extra,
} as PostGerado);

describe("frase única acima do teto: corte entre duas orações completas", () => {
  it("corta em ', e' (tirando o 'e'), ', mas', ', porque'; nunca deixa parte com menos de 4 palavras", () => {
    expect(partirOracoes("O Bidu latia tanto que o condomínio reclamava, e o Wagner já vivia pedindo desculpa na portaria.", 14)).toEqual([
      "O Bidu latia tanto que o condomínio reclamava.", "O Wagner já vivia pedindo desculpa na portaria.",
    ]);
    expect(partirOracoes("Em dois meses as reclamações pararam, e ele reduziu para duas vezes porque o Bidu chegava em casa exausto.", 14)).toEqual([
      "Em dois meses as reclamações pararam.", "Ele reduziu para duas vezes porque o Bidu chegava em casa exausto.",
    ]);
    expect(partirOracoes("A gente achava que era bravo de verdade, mas ele só estava com calor no pátio cheio.", 12)).toEqual([
      "A gente achava que era bravo de verdade.", "Mas ele só estava com calor no pátio cheio.",
    ]);
    // Sem corte entre orações (só vírgula de enumeração), fica inteira.
    expect(partirOracoes("Coleira, guia, pote, brinquedo, cobertor e a ração do dia que ele mais gosta.", 12)).toEqual(["Coleira, guia, pote, brinquedo, cobertor e a ração do dia que ele mais gosta."]);
  });

  it("nunca corta dentro de aspas", () => {
    const f = 'Ela disse "olha, eu não tenho como pagar agora e pago semana que vem" e saiu da creche.';
    expect(partirOracoes(f, 12)).toEqual([f]);
  });

  // Rodada 16, texto claro (decisão do Bruno: "nada de frase cortada no meio"): o divisor não usa mais o corte entre
  // orações (a "frase órfã" do pets: "Com o calor de Cuiabá piorava."); a frase única longa fica inteira e o portão pede
  // a reescrita em duas frases inteiras.
  it("o divisor não corta a frase única: as lâminas 4 e 5 da prova 3 ficam inteiras e vão à reescrita; a chamada não se corta", () => {
    const p = post([
      { titulo: "O bilhete do síndico", texto: "O Bidu latia tanto que o condomínio reclamava, e o Wagner já vivia pedindo desculpa na portaria." },
      { titulo: "Três vezes por semana", texto: "Em dois meses as reclamações pararam, e ele reduziu para duas vezes porque o Bidu chegava em casa exausto." },
    ]);
    const d = dividirLaminas(p);
    expect(d).toEqual(p);
    expect(d.slides[d.slides.length - 1]).toEqual(fim);
    expect(portao(p).map((r) => r.codigo)).toContain("lamina-longa");
  });
});

describe("forma em série não sai da série", () => {
  it("o bloco da forma em série diz: lâminas do meio são cenas do leitor; a marca só na última, numa frase", () => {
    const b = blocoDaForma(formaPorId("cena_do_grupo_meme")!).join("\n");
    expect(b).toMatch(/forma em série: cada lâmina do meio é mais uma cena do leitor/);
    expect(b).toMatch(/a marca entra só na última lâmina, em uma frase/);
  });

  it("a marca numa lâmina do meio de forma em série reprova; na última, não", () => {
    const meio = post([{ titulo: "Quem trabalha fora conhece", texto: "Na Pata Mansa o dia dele tem brincadeira." }, { titulo: "A volta", texto: "O sofá virou outro sofá." }]);
    expect(portao(meio, { marca: { nome: "Pata Mansa" } }).map((r) => r.codigo)).toContain("marca-no-meio-da-serie");
    const base = post([{ titulo: "Quem trabalha fora conhece", texto: "Eu falo já volto como se ele soubesse." }]);
    const ok = { ...base, slides: [...base.slides.slice(0, -1), { titulo: "Na Pata Mansa ele brinca", texto: "Manda para quem divide o cachorro com você." }] } as PostGerado;
    expect(portao(ok, { marca: { nome: "Pata Mansa" } }).map((r) => r.codigo)).not.toContain("marca-no-meio-da-serie");
    // Fora das formas em série, a regra não roda.
    expect(portao({ ...meio, forma: "curiosidade_com_dado" }, { marca: { nome: "Pata Mansa" } }).map((r) => r.codigo)).not.toContain("marca-no-meio-da-serie");
  });
});

describe("chamada: 'conta aqui', 'conta pra gente', 'marca quem' são genéricas; o meme prefere compartilhar", () => {
  const comFim = (texto: string) => ({ ...post([{ titulo: "A volta", texto: "O sofá virou outro sofá." }]), legendas: { instagram: `Saio às 7h.\n\n${texto}` } }) as PostGerado;
  it("reprovam", () => {
    for (const t of ["Qual dessas cenas é a sua? Conta aqui.", "Conta pra gente como é aí.", "Marca quem divide o cachorro com você."]) expect(portao(comFim(t)).map((r) => r.codigo)).toContain("chamada-generica");
    expect(portao(comFim("Manda para quem divide o cachorro com você.")).map((r) => r.codigo)).not.toContain("chamada-generica");
  });

  it("a chamada de reserva de comentar não pede 'conta pra gente'", () => {
    expect(chamadaDeReservaDoPost({ chamada_tipo: "comentar", trilho: "empresa" })).not.toMatch(/conta pra gente|conta aqui/i);
  });

  it("no plano, compartilhar vai primeiro para as vagas de forma em série", () => {
    const plano = { chamadas: [{ tipo: "salvar" as const, quantidade: 1 }, { tipo: "compartilhar" as const, quantidade: 1 }], oferta: null } as never;
    const r = distribuirChamadas([{ id: "p1" }, { id: "p2", prefereCompartilhar: true }], plano);
    expect(r.get("p2")).toBe("compartilhar");
    expect(r.get("p1")).toBe("salvar");
  });
});
