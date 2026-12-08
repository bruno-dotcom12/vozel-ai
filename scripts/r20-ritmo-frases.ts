/** Diagnóstico offline; nenhuma consulta/modelo. Não usar esta base como exemplos do escritor. */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fragmentosDeRitmo } from "../src/lib/qualidade/marcas-ia-frases";
import { ritmoDeIa } from "../src/lib/qualidade/marcas-ia";

type Nota = { id: string; parte: string; balde: string; rotulo_origem?: string; rotulo_certeza?: string; frase?: string; erro?: { categorias?: string[] }; post?: { gancho?: string; laminas?: { texto?: string; titulo?: string }[]; legenda?: string; texto?: string; falas?: { fala?: string }[] } };
const fontes = ["data/referencias-bruno/gabarito-notas.json", "data/referencias-bruno/gabarito-fresco-r19.json"];
const registros = fontes.flatMap((arquivo) => {
  const texto = readFileSync(arquivo, "utf8");
  const sha256 = createHash("sha256").update(texto).digest("hex");
  return (JSON.parse(texto).notas as Nota[]).map((nota) => {
    // O gabarito fresco guarda texto com cabeçalhos, não slides estruturados.
    const camposCongelados = nota.post?.texto?.split(/(?:^|\n\s*\n)(?:Lâmina \d+|Legenda|Cena \d+)\n/u).filter(Boolean) ?? [];
    const campos = nota.post ? [nota.post.gancho ?? "", ...(nota.post.laminas ?? []).map((l) => l.texto ?? ""), ...(nota.post.falas ?? []).map((f) => f.fala ?? ""), nota.post.legenda ?? ""] : [];
    const usaTextoCongelado = !campos.some(Boolean);
    if (usaTextoCongelado) campos.push(...camposCongelados);
    const novo = campos.flatMap((campo, i) => fragmentosDeRitmo(campo).map((f) => ({ campo: i, ...f })));
    const antigo = (usaTextoCongelado && camposCongelados.length > 0 && !!ritmoDeIa(camposCongelados.join("\n"))) || !!ritmoDeIa((nota.post?.laminas ?? []).slice(1).map((l) => l.texto ?? "").join("\n")) || !!ritmoDeIa((nota.post?.falas ?? []).map((f) => f.fala ?? "").join("\n")) || !!ritmoDeIa(nota.post?.legenda ?? "");
    const criticaVoz = nota.erro?.categorias?.includes("voz_de_ia") || /(?:voz|texto|historia|frases?).{0,50}(?:de ia|intelig[eê]ncia artificial|n[aã]o humaniz|picotad)|muito ia|cara de ia|frases pequenas/i.test(nota.frase ?? "");
    return { arquivo, sha256, id: nota.id, parte: nota.parte, balde: nota.balde, rotulo_origem: nota.rotulo_origem ?? "gabarito-fresco", rotulo_certeza: nota.rotulo_certeza ?? "ver-fonte", tem_texto: campos.some(Boolean), critica_voz_explicita: !!criticaVoz, frase_bruno: nota.frase ?? "", antigo, novo: novo.length > 0, achados: novo };
  });
});
const grupos = ["treino", "teste", "aceite"].map((parte) => {
  const notas = registros.filter((n) => n.parte === parte && n.tem_texto);
  const aprovados = notas.filter((n) => n.balde === "postaria");
  const reprovados = notas.filter((n) => n.balde === "jogaria");
  const voz = notas.filter((n) => n.critica_voz_explicita);
  return { parte, com_texto: notas.length, aprovados: aprovados.length, reprovados: reprovados.length, critica_voz: voz.length,
    antigo: { marca_aprovados: aprovados.filter((n) => n.antigo).length, marca_reprovados: reprovados.filter((n) => n.antigo).length, marca_critica_voz: voz.filter((n) => n.antigo).length },
    por_frase: { marca_aprovados: aprovados.filter((n) => n.novo).length, marca_reprovados: reprovados.filter((n) => n.novo).length, marca_critica_voz: voz.filter((n) => n.novo).length } };
});
const saida = "data/qualidade/r20/ritmo-frases";
mkdirSync(saida, { recursive: true });
writeFileSync(`${saida}/diagnostico.json`, JSON.stringify({ ia_usd: 0, chave: "RITMO_POR_FRASE", ligada: false,
  metodo: "Limiar pré-definido: 3 fragmentos contíguos sem verbo, de até 5 palavras, no mesmo campo. Sem ajuste posterior pelo teste.",
  limites: ["Postaria/jogaria são notas do post inteiro, não rótulos de ritmo por frase.", "Crítica voz_de_ia inclui problemas sem relação com fragmentos; não é sensibilidade de ritmo.", "Aceite R18/R19 já consultado nesta rodada: diagnóstico, não novo holdout.", "Não permite ligar a chave: falta anotação humana por frase, incluindo verbos não cobertos e listas."], grupos, registros }, null, 2) + "\n");
console.log(JSON.stringify(grupos, null, 2));
