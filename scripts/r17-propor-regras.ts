// Rodada 17, Fase 1 (docs/rodada-17/pedido-fase1-forja.md, item 7; Forja): das notas do Bruno (arquivo "notas-pagina-v1" que
// a página da amostra baixa) às regras propostas: valida o arquivo, lê o post de cada nota na pasta da amostra, roda o
// proponente (Sonnet 5.5, catálogo do que o motor já tem em cache), a trava sob medida, a validação da Prisma
// (src/lib/regras-motor/validar.ts: ~US$ 0,03 por proposta, no livro como "prisma:validar:...") e grava em "proposta".
//
//   npx tsx scripts/r17-propor-regras.ts --notas <arquivo> --liberado [--sem-banco] [--so-mostrar] [--teto 0.4]
//        [--limite N] [--vagas 1,7] [--sem-validar] [--saida relatorio.json] [--catalogo catalogo.json]
//   npx tsx scripts/r17-propor-regras.ts --notas <arquivo> --estimar        (sem IA: mostra o tamanho e o custo estimado)
//
//   --liberado   chama a IA (custa dinheiro: sem ele o script só confere o arquivo e as travas locais).
//   --sem-banco  guarda em data/regras-motor/regras.json e nem lê as chaves do banco do .env.local.
//   --so-mostrar roda tudo, mas não grava nada.
//   --teto       teto do gasto "forja" no livro da R17 (US$ 0,40 na Fase 1); o script para antes de passar dele.
//   --livro r18  anota no livro da R18 (data/qualidade/r18/gasto.json), tudo sob o prefixo "forja:ciclo-notas" (proponente e
//                validação da Prisma somam num teto só: o --teto); sem ele segue o livro da R17, como antes.
//   --vagas      só as notas dessas vagas (ex.: 1,7); --limite: só as N primeiras.
//   --sem-validar não chama a validação da Prisma (grava a proposta sem as medidas dela).
//   --saida      grava o relatório (cada nota: propostas, barradas, descartadas, sem regra, custo) neste arquivo.
//   --catalogo   usa o catálogo deste arquivo (`{ itens }`) em vez do de hoje: o teste do replay com o motor de antes da R16.
//                Com ele, rode com --so-mostrar e --sem-validar (a validação compara com o motor de hoje).
// Rodada 18: a nota que é falha de cumprimento sai com o item, se ele tem caminho de conserto e o pedido (gatilho ou portão que falta).
// O gasto de cada chamada vai para o livro (scripts/r17-gasto.ts), tarefa "forja:proponente:<nota>".
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { anotarR17, conferirTetoR17, gastoR17 } from "./r17-gasto";
import { anotarR18, conferirTetoR18, gastoR18 } from "./r18-gasto";

const argv = process.argv.slice(2);
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);

const SEM_BANCO = tem("--sem-banco");
if (SEM_BANCO) process.env.REGRAS_MOTOR_SEM_BANCO = "1";

const RAIZ = process.cwd();
const TETO = Number(opc("--teto") ?? 0.4);
// O livro de gasto: R17 (padrão) ou R18. Na R18 o prefixo "forja" já tem o gasto de outros pedidos, então o ciclo tem o seu.
const LIVRO_R18 = opc("--livro") === "r18";
if (opc("--livro") && !["r17", "r18"].includes(opc("--livro")!)) throw new Error('--livro aceita "r17" ou "r18".');
const PREFIXO_DO_CICLO = LIVRO_R18 ? "forja:ciclo-notas" : "forja";
const anotarGasto = (tarefa: string, modelo: string, usd: number) =>
  LIVRO_R18 ? anotarR18(tarefa.replace(/^(forja|prisma):/, "forja:ciclo-notas:$1:"), "anthropic", modelo, usd) : anotarR17(tarefa, "anthropic", modelo, usd);
const conferirGasto = (prefixo: "forja" | "prisma", teto: number, reserva: number) =>
  LIVRO_R18 ? conferirTetoR18(PREFIXO_DO_CICLO, TETO, reserva) : conferirTetoR17(prefixo, teto, reserva);
const gastoDoCiclo = () => (LIVRO_R18 ? gastoR18(PREFIXO_DO_CICLO) : gastoR17("forja"));
const CHAVES_DA_IA = ["ANTHROPIC_API_KEY", "ANTHROPIC_MODEL_POSTS", "ANTHROPIC_EFFORT_POSTS", "ANTHROPIC_PENSAR_ESCRITA"];
const CHAVES_DO_BANCO = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];

/** O .env.local do worktree ou, na falta, o da pasta principal (dona do .git). Só as chaves que o script precisa; nunca imprime valor. */
function carregarEnv() {
  const principal = (() => {
    try {
      return path.dirname(execSync("git rev-parse --path-format=absolute --git-common-dir", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim());
    } catch {
      return RAIZ;
    }
  })();
  const arquivo = [path.join(RAIZ, ".env.local"), path.join(principal, ".env.local")].find(existsSync);
  if (!arquivo) return;
  const quais = new Set([...CHAVES_DA_IA, ...(SEM_BANCO ? [] : CHAVES_DO_BANCO)]);
  for (const l of readFileSync(arquivo, "utf8").split("\n")) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && quais.has(m[1]) && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const reaisHoje = (n: number) => `US$ ${n.toFixed(3)}`;

async function main() {
  const notasArq = opc("--notas");
  if (!notasArq) throw new Error("Falta --notas <arquivo> (o arquivo 'notas-pagina-v1' que a página da amostra baixa).");
  carregarEnv();
  const { arquivoNotasSchema } = await import("@/lib/regras-motor/contrato");
  type Validacao = import("@/lib/regras-motor/contrato").Validacao;
  const lido = arquivoNotasSchema.safeParse(JSON.parse(readFileSync(path.resolve(RAIZ, notasArq), "utf8")));
  if (!lido.success) {
    console.error("O arquivo de notas não passa no formato notas-pagina-v1:");
    for (const i of lido.error.issues.slice(0, 8)) console.error(`  - ${i.path.join(".") || "(raiz)"}: ${i.message}`);
    process.exit(1);
  }
  const arquivo = lido.data;
  const vagas = opc("--vagas")?.split(",").map(Number);
  let notas = vagas ? arquivo.notas.filter((n) => n.vaga !== undefined && vagas.includes(n.vaga)) : arquivo.notas;
  if (opc("--limite")) notas = notas.slice(0, Number(opc("--limite")));
  console.log(`Arquivo ok: ${arquivo.notas.length} notas (amostra ${arquivo.amostra}); vão ${notas.length}.${SEM_BANCO ? " Sem banco: data/regras-motor/regras.json." : ""}`);

  const { listarRegras, criarProposta } = await import("@/lib/regras-motor/repositorio");
  const { catalogoDoMotor, catalogoDeArquivo } = await import("@/lib/regras-motor/catalogo");
  const { acharPostDaAmostra } = await import("@/lib/regras-motor/post-da-amostra");
  const { proporParaNota, SISTEMA_PROPONENTE, prefixoDoCatalogo, pedidoDaNota, RESERVA_USD } = await import("@/lib/regras-motor/proponente");
  const { provedorConfigurado, MODELO_SONNET } = await import("@/lib/llm");
  const { definirGravadorDoLivro } = await import("@/lib/llm/livro");
  definirGravadorDoLivro(null); // o gasto vai para o livro da R17, não para o livro de custos de produção

  const todas = await listarRegras().catch(() => []);
  const catalogo = opc("--catalogo") ? catalogoDeArquivo(JSON.parse(readFileSync(path.resolve(RAIZ, opc("--catalogo")!), "utf8"))) : catalogoDoMotor(todas);
  if (opc("--catalogo")) console.log(`Catálogo de ${opc("--catalogo")}: ${catalogo.length} itens (não o de hoje).`);
  const posts = notas.map((n) => acharPostDaAmostra(arquivo.amostra, n.post_id, RAIZ));

  if (tem("--estimar")) {
    const { PRECOS_TEXTO } = await import("@/lib/llm/custo");
    const preco = PRECOS_TEXTO[MODELO_SONNET];
    const tokens = (t: string) => Math.ceil(t.length / 3.4);
    const fixo = tokens(SISTEMA_PROPONENTE) + tokens(prefixoDoCatalogo(catalogo));
    const pedidos = notas.map((n, i) => tokens(pedidoDaNota(n, posts[i])));
    const saida = 1500;
    const primeira = (fixo * preco.entrada * 1.25 + (pedidos[0] ?? 600) * preco.entrada + saida * preco.saida) / 1e6;
    const seguinte = (fixo * preco.entrada * 0.1 + (pedidos[1] ?? pedidos[0] ?? 600) * preco.entrada + saida * preco.saida) / 1e6;
    console.log(`Catálogo: ${catalogo.length} itens, ~${fixo} tokens fixos (sistema + catálogo, em cache).`);
    console.log(`Posts achados na pasta da amostra: ${posts.filter(Boolean).length} de ${notas.length}.`);
    console.log(`Estimativa: a 1ª nota ~${reaisHoje(primeira)} (escreve o cache), cada seguinte ~${reaisHoje(seguinte)}; ${notas.length} notas ~${reaisHoje(primeira + seguinte * Math.max(0, notas.length - 1))} (mais uma volta da trava, se houver). Teto ${reaisHoje(TETO)}.`);
    console.log("A validação da Prisma soma cerca de US$ 0,03 por proposta (até 3 por nota), no teto dela (US$ 1,40); --sem-validar pula.");
    return;
  }
  if (!tem("--liberado")) {
    console.log("Sem --liberado: não chamo a IA. Posts achados:", posts.filter(Boolean).length, "de", notas.length, "(use --estimar para o custo).");
    return;
  }

  const llm = provedorConfigurado("posts");
  if (!llm) throw new Error("Sem ANTHROPIC_API_KEY (ou DEMO_MODE ligado): não há modelo para chamar.");
  const { validarProposta } = await import("@/lib/regras-motor/validar");
  const validar = !tem("--sem-validar");
  console.log(`Validação da Prisma: ${validar ? "ligada (cerca de US$ 0,03 por proposta; teto da Prisma US$ 1,40)" : "desligada (--sem-validar)"}. Teto ${LIVRO_R18 ? "do ciclo (proponente e Prisma juntos)" : "da Forja"} ${reaisHoje(TETO)}; gasto do ${LIVRO_R18 ? "ciclo" : "Forja"} até aqui ${reaisHoje(gastoDoCiclo())}.`);

  const relatorio: unknown[] = [];
  let gravadas = 0;
  let custo = 0;
  for (const [i, nota] of notas.entries()) {
    const post = posts[i];
    console.log(`\n[${i + 1}/${notas.length}] ${nota.id} (${nota.nicho}, ${nota.formato}, ${nota.balde}${nota.nota !== undefined ? `, nota ${nota.nota}` : ""})`);
    console.log(`  post: ${post ? `achado (${post.laminas.length} ${post.formato === "roteiro" ? "falas" : "lâminas"})` : "NÃO achado na pasta da amostra; segue só com a nota"}`);
    try {
      conferirGasto("forja", TETO, RESERVA_USD);
    } catch (e) {
      console.log(`  PAROU: ${e instanceof Error ? e.message : e}`);
      break;
    }
    const r = await proporParaNota(
      { nota, amostra: arquivo.amostra, post, catalogo },
      { llm, aoGastar: (rotulo, usd) => anotarGasto(`forja:${rotulo}`, MODELO_SONNET, usd), conferirTeto: (reserva) => conferirGasto("forja", TETO, reserva) },
    );
    custo += r.dolares;
    const guardadas: string[] = [];
    for (const [k, pronta] of r.propostas.entries()) {
      const p = pronta.proposta;
      const validacao: Validacao | null = validar
        ? await validarProposta(p, {
            catalogo,
            regras: todas,
            excluir_post_ids: [nota.post_id],
            aoGastar: (rotulo, usd) => anotarGasto(`prisma:validar:${rotulo}`, MODELO_SONNET, usd),
            conferirTeto: (reserva) => conferirGasto("prisma", 1.4, reserva),
          }).catch((e: unknown) => ({
            duplicata_de: null, conflitos: [], pergunta_no_gabarito: null, quebra_aprovados: [], falso_positivo_acervo: null,
            parecer: "segurar" as const, motivo: `Não deu para medir (${e instanceof Error ? e.message : "erro"}).`, custo_usd: 0, extra: {},
          }))
        : null;
      const v = validacao ?? { parecer: "sem validação", motivo: "" };
      console.log(`  proposta ${k + 1}: ${p.principio}`);
      console.log(`     alcance: ${p.alcance.etapas.join(", ")} em ${p.alcance.formatos.length ? p.alcance.formatos.join(", ") : "todos os formatos"}; pergunta: ${p.pergunta ? "sim" : "não"}; portão em código: ${p.portao_em_codigo ? "pedido" : "não"}`);
      console.log(`     por quê: ${p.por_que}`);
      if (p.ja_coberto_por.length) console.log(`     já coberto em parte por: ${p.ja_coberto_por.join(", ")}`);
      console.log(`     trava: passou; validação: ${v.parecer}${v.motivo ? ` (${v.motivo})` : ""}`);
      if (!tem("--so-mostrar")) {
        const criada = await criarProposta({ proposta: p, origem: pronta.origem, sob_medida: pronta.sob_medida, validacao });
        guardadas.push(criada.id);
        gravadas++;
      }
    }
    for (const b of r.barradas) console.log(`  BARRADA pela trava: "${b.principio}" (${b.achados.map((a) => `${a.de_onde}: "${a.trecho}"`).join("; ")})`);
    for (const d of r.descartadas) console.log(`  descartada: ${d}`);
    if (!r.propostas.length) console.log(`  sem regra: ${r.sem_regra_porque}`);
    // Rodada 18: falha de cumprimento junto de uma proposta (sem proposta, o motivo acima já traz o item, o caminho e o pedido).
    else if (r.falha_de_cumprimento) console.log(`  falha de cumprimento de ${r.falha_de_cumprimento.item}: ${r.falha_de_cumprimento.caminho === "tem" ? "o item tem caminho de conserto" : "o item não tem caminho de conserto"}${r.falha_de_cumprimento.pedido ? `; pedido: ${r.falha_de_cumprimento.pedido}` : ""}`);
    console.log(`  custo: ${reaisHoje(r.dolares)}${guardadas.length ? `; gravadas: ${guardadas.join(", ")}` : ""}`);
    relatorio.push({ nota: { id: nota.id, nicho: nota.nicho, formato: nota.formato, balde: nota.balde }, post_achado: !!post, ...r, gravadas: guardadas });
  }
  console.log(`\nResumo: ${gravadas} proposta(s) ${tem("--so-mostrar") ? "(não gravadas: --so-mostrar)" : "gravada(s)"}; custo deste script ${reaisHoje(custo)}; gasto ${LIVRO_R18 ? "do ciclo" : "da Forja"} no livro ${reaisHoje(gastoDoCiclo())}.`);
  if (opc("--saida")) {
    const destino = path.resolve(RAIZ, opc("--saida")!);
    mkdirSync(path.dirname(destino), { recursive: true });
    writeFileSync(destino, JSON.stringify({ arquivo: notasArq, em: new Date().toISOString(), custo_usd: custo, notas: relatorio }, null, 1) + "\n");
    console.log(`Relatório: ${path.relative(RAIZ, destino)}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
