// Confere os perfis de referência do radar (data/radar/<nicho>.json) pela API oficial da Meta (Business Discovery, em
// nome da conta profissional do vozel.ai): quem existe e é conta profissional vira "conferido" com seguidores, nome e
// id; quem a Meta não acha (ou não é profissional) vira "nao_encontrado"; o resto segue "a_conferir". Nunca lê a
// página pública do Instagram. Sem META_GRAPH_TOKEN e META_IG_USER_ID, não faz nada.
// Respeita um teto de chamadas por hora (padrão 100, abaixo do limite da Meta, para sobrar para a coleta).
// A cota da Meta é uma só para o app e é da coleta: o script só chama a API com --api-real, e só com o aval do Maestro.
// Sem a flag, não faz nada (a primeira coleta do radar já confere cada perfil).
//
//   npx tsx --env-file=.env.local scripts/radar/conferir-perfis.ts --api-real [nicho ...] [--por-hora 100] [--refazer]
import { readFileSync, writeFileSync } from "node:fs";
import { conferirPerfil } from "../../src/lib/radar/conferir";
import { fonteMeta } from "../../src/lib/radar/fontes/meta";
import { IDS_NICHO, type Nicho } from "../../src/lib/types";

interface Perfil {
  usuario: string;
  status: "a_conferir" | "conferido" | "nao_encontrado";
  [k: string]: unknown;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--por-hora");
  const porHora = i >= 0 ? Math.max(1, Math.min(180, Number(args[i + 1]) || 100)) : 100;
  const refazer = args.includes("--refazer");
  const nichos = args.filter((a) => (IDS_NICHO as readonly string[]).includes(a)) as Nicho[];
  if (!args.includes("--api-real")) {
    console.log("Nada feito: a cota da Meta é da coleta. Com o aval do Maestro, rode com --api-real.");
    return;
  }
  const fonte = fonteMeta();
  const d = fonte.disponivel();
  if (!d.ok) {
    console.log(`Fonte oficial indisponível: ${d.motivo} Nada foi conferido.`);
    return;
  }
  const intervalo = Math.ceil(3_600_000 / porHora);
  let seguidas = 0;
  for (const nicho of nichos.length ? nichos : IDS_NICHO) {
    const arquivo = `data/radar/${nicho}.json`;
    const lista = JSON.parse(readFileSync(arquivo, "utf8")) as Perfil[];
    const contagem = { conferido: 0, nao_encontrado: 0, a_conferir: 0 };
    for (const p of lista) {
      if (p.status !== "a_conferir" && !refazer) continue;
      const r = await conferirPerfil(p.usuario, { fonte });
      contagem[r.status]++;
      if (r.status === "conferido") {
        Object.assign(p, { status: "conferido", ig_id: r.ig_id, nome: r.nome, seguidores: r.seguidores, total_posts: r.total_posts, bio: r.bio, conferido_em: r.conferido_em });
        delete p.motivo;
        seguidas = 0;
      } else if (r.status === "nao_encontrado") {
        Object.assign(p, { status: "nao_encontrado", motivo: r.motivo });
        seguidas = 0;
      } else {
        seguidas++;
      }
      process.stdout.write(`${r.status === "conferido" ? "✓" : r.status === "nao_encontrado" ? "✗" : "…"} ${nicho} @${p.usuario}${"motivo" in r ? ` (${r.motivo})` : ""}\n`);
      writeFileSync(arquivo, JSON.stringify(lista, null, 2) + "\n");
      // Três "a conferir" seguidos: limite da Meta ou token com problema. Para e deixa o resto para depois.
      if (seguidas >= 3) {
        console.log("\nTrês perfis seguidos sem conferir: parei. Rode de novo mais tarde.");
        return;
      }
      await esperar(intervalo);
    }
    console.log(`${nicho}: ${contagem.conferido} conferidos, ${contagem.nao_encontrado} não encontrados, ${contagem.a_conferir} a conferir`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
