// Rodada 17 (Forja, a pedido do Bruno): apaga uma conta INTEIRA do banco de produção: o login (Auth), o workspace e tudo que cai em
// cascata, mais o que a cascata não alcança: os arquivos do Storage (bucket founders: midias/<workspace>/ e <workspace>/; bucket
// posts: semanal/<pauta>/), os vídeos do R2 (videos/<workspace>/) e as pautas guardadas em "analises".
//
//   npx tsx --env-file=.env.local scripts/r17-apagar-conta.ts --workspace <uuid>             seco por padrão: lista o que apagaria
//   npx tsx --env-file=.env.local scripts/r17-apagar-conta.ts --email <e-mail>               o mesmo, achando a conta pelo e-mail
//   npx tsx --env-file=.env.local scripts/r17-apagar-conta.ts --workspace <uuid> --aplicar   APAGA, sem volta (espera 5 s; Ctrl+C cancela)
//   --incluir-legado   apaga também as linhas por e-mail da demonstração (leads, uso, validacao, analises com o e-mail da conta)
//
// Precisa de NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (do .env.local de produção) e, para apagar vídeos, das quatro do R2
// (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY e R2_BUCKET_VIDEOS). Sem as do R2, se a conta tiver vídeo, o script recusa
// apagar (os vídeos ficariam órfãos). Se um passo falha, o login NÃO é apagado: rodar de novo completa. O seco também lê o banco (só
// lê). Nunca imprime chave. Núcleo e lista do que cobre e não cobre: src/lib/workspace/apagar-conta.ts.
import { createClient } from "@supabase/supabase-js";
import { acharConta, apagarConta, textoDoPlano } from "@/lib/workspace/apagar-conta";
import { createR2, credenciaisR2 } from "@/lib/video/r2";

const argv = process.argv.slice(2);
const tem = (n: string) => argv.includes(n);
const opc = (n: string) => (tem(n) ? argv[argv.indexOf(n) + 1] : undefined);

async function main() {
  const aplicar = tem("--aplicar");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente. Rode com --env-file=.env.local (o .env.local de produção).");
  const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  const cred = credenciaisR2();
  const r2 = cred ? createR2(cred) : null;

  console.log(`Banco: ${new URL(url).host}`);
  console.log(cred ? `R2: bucket ${cred.bucket}` : "R2: sem chaves no ambiente");
  const conta = await acharConta(db, { workspace: opc("--workspace"), email: opc("--email") });
  const deps = {
    db,
    r2,
    pausa: async (ms: number) => {
      console.log(`\nApagando em ${ms / 1000} s. Ctrl+C cancela.`);
      await new Promise((r) => setTimeout(r, ms));
    },
  };
  // R18: a mesma função da rota do produto (apagarConta); o script só acrescenta a lista na tela e a pausa de 5 s.
  const { resultado: r, falhou } = await apagarConta(deps, conta, {
    aplicar,
    incluirLegado: tem("--incluir-legado"),
    aoPlanejar: (plano) => console.log(`\n${textoDoPlano(plano, aplicar)}`),
  });
  if (!r) return;
  console.log("\nResultado:");
  for (const p of r.passos) console.log(`- ${p.ok ? "ok" : "PROBLEMA"} ${p.nome}: ${p.mensagem}`);
  if (r.restos.length) console.log(`\nAinda existe depois de apagar:\n${r.restos.map((x) => `  - ${x}`).join("\n")}`);
  console.log(falhou ? "\nA conta NÃO foi apagada por inteiro: veja acima e rode de novo." : "\nConta apagada por inteiro.");
  if (falhou) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
