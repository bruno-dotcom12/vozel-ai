// Rodada 22, banca 8 (notas do Bruno sobre a banca 7): texto nunca truncado, elemento nunca sobre a legenda, coerência geográfica da imagem, entidade nomeada vira nome/logo.
import { describe, expect, it } from "vitest";
import { coerenciaDaCena, lerAncoras, promptDeImagens } from "@/lib/video/broll/ancoras";
import { lerConteudo, pedidosDoConteudo, promptDoConteudo } from "@/lib/video/broll/conteudo";
import { comLogos, logoDaEntidade } from "@/lib/video/broll/entidades";
import { ajusteDoTexto, elementoDeTela, tamanhoDoElemento, validarElemento } from "@/lib/video/broll/elementos";
import { conferirFormatacao, sobreposicoesComALegenda } from "@/lib/video/broll/formatacao";
import { planejarElementos } from "@/lib/video/broll/planejador-elementos";
import type { PalavraFinal } from "@/lib/video/legenda";

const TEXTO = "Em 2026 o Brasil vota por exclusão. Vi na GNT e no Globoplay que vale conversar com ele antes de definir a rotina da equipe.";
const palavras: PalavraFinal[] = TEXTO.split(/\s+/).map((texto, indice) => ({ indice, texto, ini_ms: 3000 + indice * 420, fim_ms: 3000 + indice * 420 + 380 }));
const i = (w: string) => palavras.findIndex((p) => p.texto.toLowerCase().startsWith(w));

describe("banca 7: a barra digitada nunca fica truncada", () => {
  it("texto de 2 linhas: a barra cresce, o corpo é de 44 px e o texto inteiro está no HTML (a digitação revela letra a letra, sem cortar)", () => {
    const e = { modelo: "busca" as const, texto: "conversar com ele antes de definir a rotina" };
    expect(tamanhoDoElemento(e)).toEqual({ w: 880, h: 220 });
    expect(ajusteDoTexto(e)).toMatchObject({ fonte: 44, linhas: 2, cabe: true });
    const r = elementoDeTela(1, e, { x: 100, y: 300, w: 880, h: 220 }, "vidro", 4, 3);
    expect(r.html).toContain("conversar com ele antes de definir a rotina");
    expect(r.html).not.toContain("nowrap");
    expect(r.tweens.join("")).toContain("T.slice(0, k)");
    expect(r.tweens.join("")).not.toContain("steps(");
  });
  it("texto que não cabe nem em duas linhas é recusado pela conferência de formatação", () => {
    const longo = { modelo: "busca" as const, texto: "uma frase comprida demais que não cabe em duas linhas da barra de busca" };
    expect(ajusteDoTexto(longo).cabe).toBe(false);
    expect(conferirFormatacao(longo, { x: 100, y: 300, w: 880, h: 220 }, "vidro", { cor: "#FF4A1C", fonte: "Montserrat" }).motivos).toContain("texto_nao_cabe");
    expect(validarElemento({ modelo: "busca", texto: "ok curto" })).not.toBeNull();
  });
  it("lista com item comprido encolhe a letra (52 ou 44 px) em vez de cortar", () => {
    expect(ajusteDoTexto({ modelo: "lista", itens: ["preço", "prazo"] }).fonte).toBe(62);
    expect(ajusteDoTexto({ modelo: "lista", itens: ["atendimento rápido", "prazo"] }).fonte).toBe(52);
    expect(ajusteDoTexto({ modelo: "lista", itens: ["atendimento personalizado", "prazo"] }).fonte).toBe(44);
  });
});

describe("banca 7: o elemento nunca fica sobre a legenda", () => {
  it("sobreposicoesComALegenda acha o que bate na banda no tempo dela e ignora tela cheia e outro tempo", () => {
    const banda = { ini_ms: 4000, fim_ms: 6000, x: 64, y: 1100, w: 900, h: 160 };
    const el = (y: number, ini: number, fim: number) => ({ ini_ms: ini, fim_ms: fim, rect: { x: 100, y, w: 880, h: 220 } });
    expect(sobreposicoesComALegenda([el(1000, 4500, 5500), el(300, 4500, 5500), el(1000, 7000, 8000), { ini_ms: 4500, fim_ms: 5500, rect: { x: 0, y: 0, w: 1080, h: 1920 } }], [banda]).map((x) => x.indice)).toEqual([0]);
  });
  it("o planejador foge da banda também sobre a imagem em tela cheia", async () => {
    const w = palavras[i("conversar")];
    const banda = { ini_ms: w.ini_ms - 200, fim_ms: w.ini_ms + 3000, x: 64, y: 640, w: 950, h: 650 }; // ocupa o meio do quadro
    const base = { palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000, rostos: undefined, marca: { cor: "#FF4A1C", fonte: "Montserrat" }, estilo: "vidro" as const, llm: null, soAncoras: true };
    const insercoes = [{ ini_ms: w.ini_ms - 100, fim_ms: w.ini_ms + 2500, palavra_indice: 0, palavra: "x", categoria: "outro" as const, mostra: "x", fonte: { tipo: "ia" as const, pedido: "x" }, cobertura: "tela_cheia" as const, movimento: "nenhum" as const }];
    const r = await planejarElementos({ ...base, insercoes, legendaBandas: [banda], ancoras: [{ palavra_indice: w.indice, modelo: "palavra_chave", texto: "conversar" }] });
    for (const e of r.elementos) expect(e.rect.y + e.rect.h <= banda.y || e.rect.y >= banda.y + banda.h).toBe(true);
  });
});

describe("banca 7: coerência geográfica e de época da imagem", () => {
  it("a bandeira dos EUA num vídeo sobre o Brasil é recusada; só passa se a fala cita o país", () => {
    const fala = "Em 2026 o Brasil vota por exclusão";
    expect(coerenciaDaCena("calendar 2026 with an american flag", fala)).toMatch(/EUA/);
    expect(coerenciaDaCena("wall calendar page with a small flag", fala)).toMatch(/bandeira/);
    expect(coerenciaDaCena("ballot box on a table", fala)).toBeNull();
    expect(coerenciaDaCena("calendar 2030", fala)).toMatch(/ano 2030/);
    expect(coerenciaDaCena("calendar 2026 american flag", "Em 2026 a eleição americana e a bandeira")).toBeNull();
  });
  it("a âncora com cena incoerente é recusada na leitura; a coerente passa", () => {
    const r = lerAncoras(JSON.stringify({ ancoras: [
      { palavra_indice: i("2026"), tipo: "objeto", literal: "2026", consulta: "calendar 2026 flag", cena: "a desk calendar showing 2026 next to a small american flag, soft light" },
      { palavra_indice: i("vota"), tipo: "objeto", literal: "vota", consulta: "ballot box", cena: "a wooden ballot box on a table with a stack of paper ballots, soft light" },
    ] }), palavras);
    expect(r.ancoras.map((a) => a.literal)).toEqual(["vota"]);
    expect(r.recusadas[0].motivo).toMatch(/^incoerente/);
  });
  it("o prompt de imagens pede o substantivo exato e proíbe símbolo de outro país", () => {
    const p = promptDeImagens({ palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000 });
    expect(p).toMatch(/SUBSTANTIVO EXATO/);
    expect(p).toMatch(/no Brasil; nenhuma bandeira/);
  });
});

describe("banca 7: entidade nomeada vira nome em destaque (e logo, se houver fonte lícita)", () => {
  it("conteúdo do tipo entidade: o nome tem de estar na fala; vira o elemento 'entidade'", () => {
    const r = lerConteudo(JSON.stringify({ conteudos: [{ palavra_indice: i("gnt"), tipo: "entidade", texto: "GNT" }, { palavra_indice: i("globoplay"), tipo: "entidade", texto: "Globoplay" }, { palavra_indice: i("globoplay"), tipo: "entidade", texto: "Netflix" }] }), palavras);
    expect(pedidosDoConteudo(r.conteudos, palavras).map((p) => `${p.modelo}:${p.texto}`)).toEqual(["entidade:GNT", "entidade:Globoplay"]);
    expect(r.recusados[0].motivo).toBe("entidade_fora_da_fala");
    expect(promptDoConteudo({ palavras, duracaoFinalMs: 30_000, fimGanchoMs: 3000 })).toMatch(/Toda entidade nomeada ganha um elemento/);
  });
  it("sem arquivo lícito, só o nome; com arquivo em catalogo/logos, o logo entra como data URI", () => {
    const fs = { existe: (f: string) => f.endsWith("globoplay.png"), ler: () => Buffer.from("PNGDATA") };
    expect(logoDaEntidade("GNT", ["/x"], fs)).toBeNull();
    const logo = logoDaEntidade("Globoplay", ["/x"], fs)!;
    expect(logo).toMatch(/^data:image\/png;base64,/);
    const ps = comLogos([{ palavra_indice: 1, modelo: "entidade", texto: "Globoplay" }, { palavra_indice: 2, modelo: "entidade", texto: "GNT" }], ["/x"], fs);
    expect(ps[0].logo).toBe(logo);
    expect(ps[1].logo).toBeUndefined();
    const e = { modelo: "entidade" as const, texto: "Globoplay", logo };
    expect(validarElemento(e)).not.toBeNull();
    expect(validarElemento({ ...e, logo: "https://exemplo.com/logo.png" })).toBeNull();
    const html = elementoDeTela(0, e, { x: 120, y: 300, w: 840, h: 300 }, "vidro", 4, 2).html;
    expect(html).toContain("Globoplay");
    expect(html).toContain("<img");
    expect(elementoDeTela(1, { modelo: "entidade", texto: "GNT" }, { x: 120, y: 300, w: 840, h: 300 }, "vidro", 4, 2).html).not.toContain("<img");
  });
});

describe("banca 7: movimento visível", () => {
  it("o elemento entra, se mexe enquanto fica (deriva e escala) e sai; o ícone pulsa e a palavra-chave desenha o sublinhado", () => {
    const t = elementoDeTela(3, { modelo: "palavra_chave", texto: "rotina" }, { x: 100, y: 300, w: 760, h: 240 }, "vidro", 2, 2.5).tweens.join("\n");
    expect(t).toMatch(/scale: 1\.05/);
    expect(t).toContain("scaleX: 0");
    expect(elementoDeTela(4, { modelo: "icone", icone: "dinheiro" }, { x: 100, y: 300, w: 250, h: 250 }, "vidro", 2, 1.5).tweens.join("\n")).toContain("elastic");
    expect(elementoDeTela(5, { modelo: "numero_sobe", valor: "30", unidade: "mil reais" }, { x: 100, y: 300, w: 760, h: 330 }, "vidro", 2, 2.4).tweens.join("\n")).toContain("Math.round(o.v)");
  });
});
