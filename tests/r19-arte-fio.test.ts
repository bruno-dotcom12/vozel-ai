// Rodada 19, Onda 5 (Vitral, A1): o fio de prints (fintech no B1). O Bruno: "aumentaria um pouco a letra" e "tiraria um pouco de texto" na
// lâmina 7. A letra do fio é uma só para os tweets e era 44 px (42 na lâmina de 36 palavras); o portão não via isso porque a medição perdia o
// `fio` do post e media só o primeiro tweet como um print solto. Agora: a medição mede cada tweet com a letra única, e o piso do fio sobe a 52 px.
import { describe, expect, it } from "vitest";
import { MAX_PALAVRAS_TWEET_DO_FIO } from "@/lib/motor/regua";
import { mede } from "@/lib/render/mede";
import { FIO_CORPO_MIN } from "@/lib/render/pecas/composicoes";
import { comCorpoUnico } from "@/lib/render/pecas/lamina";
import { DNA_FIO, plantaDoPost, type PostDaPlanta } from "@/lib/render/planta";
import { TAMANHOS, tamanhoPadrao } from "@/lib/render/tema";

const palavras = (n: number) => Array.from({ length: n }, (_, i) => ["clientes", "pagaram", "depois", "extrato", "conferindo", "banco", "planilha", "marcados"][i % 8]).join(" ");
const fio = (tamanhos: number[]) =>
  ({
    template: "print-x",
    fio: true,
    gancho: "Sexta à noite, conferindo o extrato",
    rede_principal: "instagram",
    slides: tamanhos.map((n, i) => ({ titulo: "", texto: `${i === 0 ? "Sexta à noite " : ""}${palavras(n)}.` })),
  }) as unknown as PostDaPlanta;
const marca = { nome: "Cobra Fácil", paleta: { primaria: "#0B3C49", secundaria: "#F2A541", destaque: "#F7F3EA", fundo: "#f7f6f2", texto: "#16130f" }, fontes: { titulo: "Bebas Neue", corpo: "Inter" }, arroba: "@cobrafacil" };
const { w, h } = TAMANHOS[tamanhoPadrao("instagram", false, DNA_FIO.quadro)];
const unica = (p: PostDaPlanta) => comCorpoUnico(plantaDoPost(p, DNA_FIO, marca, { temFoto: () => true }), w, h, { tem: () => true }).corpoUnico;

describe("fio: a letra única e o piso", () => {
  it("o piso do fio é 52 px (era o piso do corpo, 44)", () => {
    expect(FIO_CORPO_MIN).toBe(52);
  });

  it("tweets curtos (12 palavras) ganham letra de 60 px ou mais", () => {
    expect(unica(fio([10, 12, 11, 9, 12, 10, 12, 11]))).toBeGreaterThanOrEqual(60);
  });

  it("um tweet comprido não derruba a letra dos outros abaixo do piso: fica no piso e o tweet comprido estoura", () => {
    expect(unica(fio([10, 12, 11, 9, 12, 10, 28, 11]))).toBe(FIO_CORPO_MIN);
  });
});

describe("fio: o portão mede cada tweet, não só o primeiro", () => {
  it("o tweet de 28 palavras estoura (letra pequena), e o fio curto não acusa nada", () => {
    const longo = mede(fio([10, 12, 11, 9, 12, 10, 28, 11]) as never, "print-x", { nome: "Cobra Fácil", fontes: { titulo: "Bebas Neue", corpo: "Inter" }, paleta: marca.paleta });
    expect(longo.some((e) => e.slide === 6 && e.campo === "texto"), JSON.stringify(longo)).toBe(true);
    const curto = mede(fio([10, 12, 11, 9, 12, 10, 12, 11]) as never, "print-x", { nome: "Cobra Fácil", fontes: { titulo: "Bebas Neue", corpo: "Inter" }, paleta: marca.paleta });
    expect(curto.filter((e) => e.slide >= 0), JSON.stringify(curto)).toEqual([]);
  });

  it("o print de um tweet só (sem fio) segue medido como antes", () => {
    const solto = { template: "print-x", gancho: "Um tweet", rede_principal: "instagram", slides: [{ titulo: "", texto: palavras(18) }] };
    expect(mede(solto as never, "print-x", { nome: "Cobra Fácil" })).toEqual([]);
  });
});

// Forja (Onda 5): o motor pede "no máximo 24 palavras por tweet" no fio (MAX_PALAVRAS_TWEET_DO_FIO). O teto só vale se a arte comporta o tweet no teto
// na letra do piso do fio (52 px); acima dele a arte acusa, com o índice do tweet, para a cirurgia consertar. Palavras de tamanho comum do português
// (média de uns 4,5 letras): a C1, gerada antes do teto, tinha na fintech tweets de 33 palavras (acusado) e de 28 (cabia), e o de 24 cabe nas duas provas.
describe("fio: o teto de palavras do motor cabe na arte", () => {
  const FRASE = "o cunhado foi olhar a planilha e achou três clientes marcados como pagos que nunca tinham pago uns seis mil reais no bolso dele e a vergonha de não saber quem devia".split(" ");
  const tweet = (n: number) => FRASE.slice(0, n).join(" ") + ".";
  const comuns = (tamanhos: number[]) => ({ ...fio([]), slides: tamanhos.map((n) => ({ titulo: "", texto: tweet(n) })) }) as unknown as PostDaPlanta;
  const marcaMedida = { nome: "Cobra Fácil", fontes: { titulo: "Bebas Neue", corpo: "Inter" }, paleta: marca.paleta };
  const medeFio = (tamanhos: number[]) => mede(comuns(tamanhos) as never, "print-x", marcaMedida).filter((e) => e.slide >= 0);

  it("o teto é 24 palavras", () => {
    expect(MAX_PALAVRAS_TWEET_DO_FIO).toBe(24);
  });

  it("um fio com tweets no teto (24 palavras) cabe: letra no piso ou acima e nada acusado", () => {
    const tamanhos = [16, 24, 23, 12, 24, 16, 23, 24];
    expect(unica(comuns(tamanhos))).toBeGreaterThanOrEqual(FIO_CORPO_MIN);
    expect(medeFio(tamanhos), JSON.stringify(medeFio(tamanhos))).toEqual([]);
  });

  it("o tweet acima do teto que não cabe (33 palavras, o da fintech na C1) é acusado pelo índice dele", () => {
    // O tweet como a Forja escreveu: título e texto em duas linhas (cada frase, um parágrafo).
    const longo = { titulo: "O dono da oficina ligou numa sexta à noite", texto: "O extrato é a lista do que entrou e saiu da conta no banco\nO cunhado dele, que trabalhava em banco, ouviu o desabafo." };
    expect(`${longo.titulo} ${longo.texto}`.split(/\s+/).length).toBeGreaterThan(MAX_PALAVRAS_TWEET_DO_FIO);
    const post = comuns([16, 24, 23, 12, 24, 16, 23, 24]) as unknown as { slides: { titulo: string; texto: string }[] };
    post.slides[1] = longo;
    const achados = mede(post as never, "print-x", marcaMedida).filter((e) => e.slide >= 0 && e.campo === "texto");
    expect(achados.map((e) => e.slide)).toEqual([1]);
  });
});
