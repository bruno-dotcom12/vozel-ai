// Rodada 17 (Forja, antes do deploy): leva ao banco de PRODUÇÃO as regras do armazém local (data/regras-motor/regras.json) que estão
// 'ligada' (hoje só a 038ed41e). Mantém id, princípio, pergunta, alcance, origem, proposta, sob_medida, validação, prova, comentário do
// Bruno, criada_em, decidida_em e ligada_em, pelas funções criar_regra_motor (cria em 'proposta') e mudar_regra_motor (liga). Depois de
// gravar, lê a regra do banco e confere cada campo com o do arquivo.
//
//   npx tsx --env-file=.env.local scripts/r17-subir-regras.ts             seco por padrão: mostra o que faria e não grava nada
//   npx tsx --env-file=.env.local scripts/r17-subir-regras.ts --aplicar   grava
//   --arquivo <caminho>   outro arquivo de regras (padrão data/regras-motor/regras.json)
//
// Idempotente: o id que já está no banco é pulado (a desligada ou recusada em produção não é tocada); o que uma rodada interrompida
// deixou em 'proposta' só é ligado, sem criar de novo. Precisa de NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (do .env.local)
// e das migrações 0220 e 0230 aplicadas. Sem as chaves o seco ainda mostra o plano, sem consultar o banco. Nunca imprime chave.
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { armazemDoArquivo, armazemDoBanco } from "@/lib/regras-motor/repositorio";
import { aplicarSubida, planejarSubida, textoDoPlano } from "@/lib/regras-motor/subir";

const argv = process.argv.slice(2);
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);

async function main() {
  const aplicar = tem("--aplicar");
  const arquivo = path.resolve(process.cwd(), opc("--arquivo") ?? "data/regras-motor/regras.json");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (aplicar && (!url || !chave)) {
    throw new Error("Para gravar faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente. Rode com --env-file=.env.local (o .env.local do projeto, o de produção).");
  }
  const local = armazemDoArquivo(arquivo);
  const banco = url && chave ? armazemDoBanco(createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })) : null;
  console.log(`Arquivo local: ${path.relative(process.cwd(), arquivo) || arquivo}`);
  console.log(banco ? `Banco: ${new URL(url!).host}` : "Banco: sem chaves no ambiente");

  const plano = await planejarSubida(local, banco);
  console.log(textoDoPlano(plano, aplicar));
  if (!aplicar) return;

  const resultados = await aplicarSubida(banco!, plano);
  console.log("\nResultado:");
  for (const r of resultados) console.log(`- ${r.id}: ${r.ok ? "ok" : "PROBLEMA"} (${r.acao}) ${r.mensagem}`);
  const gravadas = resultados.filter((r) => r.ok && r.acao !== "pular").length;
  const puladas = resultados.filter((r) => r.acao === "pular").length;
  console.log(`\n${gravadas} gravada(s), ${puladas} pulada(s), ${resultados.filter((r) => !r.ok).length} com problema.`);
  if (resultados.some((r) => !r.ok)) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
