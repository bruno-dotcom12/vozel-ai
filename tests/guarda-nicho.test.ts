// Rodada 9, item 5: as regras do conselho do nicho (proibido de data/conhecimento/nichos.json) mandam a peça para
// revisão com nível "bloqueia", sem mudar o texto e sem bloquear por palavra solta.
import { describe, expect, it } from "vitest";
import { mapaDoNicho } from "@/lib/conhecimento";
import { aplicarGuardaDoNicho, motivosDoNicho, REGRAS_DO_NICHO } from "@/lib/motor/guarda-nicho";
import { nivelDoItem } from "@/lib/motor/revisao";
import type { RoteiroVideo } from "@/lib/motor/contrato";
import type { PostGerado } from "@/lib/types";

const post = (texto: string) =>
  ({ id: "p1", rede_principal: "instagram", formato: "carrossel", template: "capa-gancho", gancho: "Um gancho", slides: [{ titulo: "Lâmina", texto }], legendas: { instagram: "Legenda.", linkedin: "", x: "", facebook: "" }, hashtags: [], padrao_inspirador: "x", por_que: "" }) as unknown as PostGerado;

describe("as 4 correções verificadas", () => {
  it.each([
    ["odontologia", "Clareamento a partir de R$ 490.", /CFO.*preço/],
    ["odontologia", "Parcelamos o seu tratamento em até 10x sem juros.", /CFO.*parcelamento/],
    ["odontologia", "Primeira consulta gratuita para quem chegar este mês.", /CFO.*sem custo/],
    ["nutricao", "Veja o antes e depois da Carla depois de três meses.", /CFN.*856\/2026/],
    ["nutricao", "Minha paciente perdeu 12 kg em quatro meses.", /CFN.*856\/2026/],
    ["psicologia", "Uma paciente me contou que voltou a dormir.", /CFP.*depoimento/],
    ["psicologia", "Leia os depoimentos de pacientes que já passaram por aqui.", /CFP.*depoimento/],
    ["medicina", "Eu uso o suplemento da marca parceira todo dia.", /CFM.*garoto-propaganda/],
    ["medicina", "Tome o polivitamínico que eu indico, com cupom na bio.", /CFM.*garoto-propaganda/],
  ])("%s: \"%s\"", (nicho, texto, motivo) => {
    const m = motivosDoNicho(nicho, [texto]);
    expect(m.join(" ")).toMatch(motivo);
  });

  it.each([
    ["odontologia", "Falar de preço antes de entender o caso não ajuda ninguém."],
    ["odontologia", "O valor de uma boa avaliação está no que ela evita depois."],
    ["nutricao", "Antes de cortar o pão, vale entender o seu café da manhã."],
    ["nutricao", "O preço da consulta você confere no site."],
    ["psicologia", "Muita gente me pergunta se terapia online funciona."],
    ["psicologia", "O depoimento de uma especialista em sono ajuda a entender o tema."],
    ["medicina", "Use protetor solar todos os dias, inclusive nublado."],
    ["medicina", "Remédio só com orientação do seu médico."],
  ])("não marca por palavra solta (%s): \"%s\"", (nicho, texto) => {
    expect(motivosDoNicho(nicho, [texto])).toEqual([]);
  });
});

describe("regras ligadas ao mapa do nicho", () => {
  it("cada regra aponta um item que existe em `proibido` do nicho, e o motivo começa com a regra do conselho", () => {
    for (const [nicho, regras] of Object.entries(REGRAS_DO_NICHO)) {
      const proibido = mapaDoNicho(nicho)?.regras_e_riscos.proibido ?? [];
      expect(proibido.length, nicho).toBeGreaterThan(0);
      for (const r of regras) {
        expect(proibido.some((p) => p.includes(r.proibido)), `${nicho}: ${r.proibido}`).toBe(true);
        expect(r.motivo).toMatch(/^Regra do (CFO|CFN|CFP|CFM)\b/);
        expect(r.motivo).not.toMatch(/—|–/);
        expect(nivelDoItem(r.motivo, false)).toBe("bloqueia");
      }
    }
  });
});

describe("aplicarGuardaDoNicho", () => {
  it("marca para revisão sem mudar o texto, no post e no roteiro; nicho sem regra não muda nada", () => {
    const p = post("Parcelamos em até 12x.");
    const roteiro = { id: "r1", titulo: "t", gancho: "Oi", cenas: [{ fala: "Clareamento a partir de R$ 400.", tela: "" }], chamada_final: "", legenda: "", duracao_seg: 30 } as unknown as RoteiroVideo;
    const r = aplicarGuardaDoNicho([p], [roteiro], "odontologia");
    expect(r.marcados).toBe(2);
    expect(r.posts[0].slides[0].texto).toBe("Parcelamos em até 12x.");
    expect((r.posts[0] as PostGerado & { precisa_revisao?: string[] }).precisa_revisao?.[0]).toMatch(/^Regra do CFO/);
    expect(r.roteiros?.[0].precisa_revisao?.[0]).toMatch(/^Regra do CFO/);
    // Duas vezes não duplica o motivo.
    const de_novo = aplicarGuardaDoNicho(r.posts, r.roteiros, "odontologia");
    expect((de_novo.posts[0] as PostGerado & { precisa_revisao?: string[] }).precisa_revisao).toHaveLength(1);
    const outro = aplicarGuardaDoNicho([p], undefined, "moda");
    expect(outro).toMatchObject({ marcados: 0 });
    expect(outro.posts[0]).toBe(p);
  });
});
