// Rodada 22, banca 12: simulação SEM CUSTO do quadro cheio (planejador sem modelo, pedidos da banca 11, rostos medidos): compara a regra antiga com a nova e lista os elementos colocados.
import { readFileSync, readdirSync } from "node:fs";
import { planejarElementos } from "../src/lib/video/broll/planejador-elementos";
import { palavrasFinais } from "../src/lib/video/legenda";
import { duracaoFinalMs } from "../src/lib/video/contrato";
import { itensPorRepeticao } from "../src/lib/video/broll/enumeracao";
import { caixaJusta, caixaDoRosto } from "../src/lib/video/layout-rosto";
import { cotaDeImagens } from "../src/lib/video/broll/delta-imagens";
import { existsSync } from "node:fs";
import { escolherReceita, NOME_DA_RECEITA, type ItemDaLista, type NumeroDaReceita } from "../src/lib/video/broll/receitas-lista";
const D = "/Users/brunoarantes/Hackton-Ai/social.Ai-1/data/qualidade/r22";
(async () => {
  const usadas = new Set<NumeroDaReceita>();
  const ORDEM = ["estetica-draerickamarinho-18112319633013873", "pets-dantedogworks-18117429812013598", "bruno-img2613", "bruno-img2614", "bruno-8b50"];
  for (const s of readdirSync(`${D}/banca-imagens-11/V`).sort((a, b) => ORDEM.indexOf(a) - ORDEM.indexOf(b))) {
    const t = JSON.parse(readFileSync(`${D}/banca-cortes/${s}/transcricao.json`, "utf8"));
    const e = JSON.parse(readFileSync(`${D}/banca-imagens-11/V/${s}/edicao-C.json`, "utf8"));
    const palavras = palavrasFinais(e, t);
    const rostos = JSON.parse(readFileSync(`${D}/banca-imagens-10/V/${s}/rostos-final.json`, "utf8"));
    const marca = JSON.parse(readFileSync(`${D}/banca-imagens-11/V/${s}/marca.json`, "utf8"));
    let pedidos: any[] = JSON.parse(readFileSync(`${D}/banca-imagens-11/V/${s}/montagem.json`, "utf8")).pedidos.map((p: any) => ({ ...p, logo: p.logo ? "data:image/png;base64,AA" : undefined }));
    const it = itensPorRepeticao(palavras);
    if (it.length) pedidos = [...pedidos.filter((p) => !/^\d+ /.test(p.texto ?? "")), ...it.map((x) => ({ palavra_indice: x.palavra_indice, modelo: "item", texto: x.texto, valor: String(x.numero) }))];
    const base = { palavras, duracaoFinalMs: duracaoFinalMs(e), fimGanchoMs: 3000, insercoes: [], rostos, marca: { cor: marca.cor, fonte: marca.fonte }, estilo: "vidro" as const, llm: null, soAncoras: true, semNumerosAutomaticos: true, ancoras: pedidos };
    const velho = await planejarElementos({ ...base });
    // receita de lista (itens ditos = itens na tela): a que CABE e que outro vídeo ainda não usou
    const itensV: ItemDaLista[] = pedidos.filter((p) => p.modelo === "item").map((p) => ({ palavra_indice: p.palavra_indice, texto: p.texto, numero: Number(p.valor) || 1, encurtavel: it.some((i) => i.palavra_indice === p.palavra_indice) }));
    let receitaTxt = "";
    if (itensV.length >= 2) {
      const semItens = pedidos.filter((p) => p.modelo !== "item");
      const esc = await escolherReceita({ itens: itensV, palavras, indiceDoVideo: ORDEM.indexOf(s), usadas, tentar: async (ped) => { const rr = await planejarElementos({ ...base, quadroCheio: true, ancoras: [...semItens, ...ped] }); const ms = new Set(ped.map((x) => x.modelo)); return { entraram: rr.elementos.filter((x) => ms.has(x.elemento.modelo)).length, esperados: ped.length }; } });
      if (esc.receita) { usadas.add(esc.receita); base.ancoras = [...semItens, ...esc.pedidos]; }
      receitaTxt = `   LISTA de ${itensV.length}: receita ${esc.receita ?? "nenhuma"} ${esc.receita ? NOME_DA_RECEITA[esc.receita] : ""} | tentativas: ${esc.tentativas.map((t) => `${t.receita}${t.ok ? "✓" : "✗"}`).join(" ")}`;
    }
    const novo = await planejarElementos({ ...base, quadroCheio: true });
    const cx = rostos.flatMap((a: any) => a.rostos);
    const topo = (f: (c: any) => number, p: number) => { const v = cx.map(f).sort((a: number, b: number) => a - b); return Math.round(v[Math.round(p * (v.length - 1))]); };
    console.log(`\n== ${s.slice(0, 24)} | pedidos ${pedidos.length} | regra antiga (ampliada, escala 1): ${velho.elementos.length} colocados | NOVA (quadro cheio): ${novo.elementos.length} colocados`);
    console.log(`   faixas (rosto justo): acima do cabelo ${Math.max(0, topo((c) => caixaJusta(c).y, 0.03) - 270)} px | abaixo do queixo até 1440: ${Math.max(0, 1440 - topo((c) => caixaJusta(c).y + caixaJusta(c).h, 0.97))} px  (faixa útil dos elementos: y 270 a 1440)`);
    if (receitaTxt) console.log(receitaTxt);
    for (const x of novo.elementos) console.log(`   + ${(x.ini_ms / 1000).toFixed(1)}s ${x.elemento.modelo} "${x.elemento.texto ?? x.elemento.icone ?? ""}" ${x.rect.w}x${x.rect.h} @${x.rect.x},${x.rect.y}`);
    const m: Record<string, number> = {}; for (const d of novo.descartados) m[d.motivo.split(":")[0]] = (m[d.motivo.split(":")[0]] ?? 0) + 1;
    const min = duracaoFinalMs(e) / 60_000;
    const r11 = JSON.parse(readFileSync(`${D}/roteiro-11/${s}.json`, "utf8"));
    const zooms = (r11.momentos as any[]).filter((m) => m.tipo === "nada" && m.movimento && m.movimento !== "nenhum").length;
    const r12 = existsSync(`${D}/roteiro-12/${s}.json`) ? JSON.parse(readFileSync(`${D}/roteiro-12/${s}.json`, "utf8")) : null;
    const imagens = r12 ? (r12.momentos as any[]).filter((m) => m.tipo === "imagem").length : cotaDeImagens(duracaoFinalMs(e)).min;
    const f = (x: number) => (x / min).toFixed(1);
    console.log(`   TAXAS (${(min * 60).toFixed(0)} s): elementos ${novo.elementos.length} = ${f(novo.elementos.length)}/min (viral 10) | imagens ${imagens} = ${f(imagens)}/min (viral 3,5; ${r12 ? "do roteiro 12" : "piso da cota, ainda sem roteiro 12"}) | zooms dos "nada" ${zooms} + imagens = cortes ${f(zooms + imagens)}/min (viral 4,6)`);
    console.log("   descartados:", JSON.stringify(m), novo.descartados.filter((d) => /formatacao/.test(d.motivo)).map((d) => d.motivo).join(" | "));
  }
})();
