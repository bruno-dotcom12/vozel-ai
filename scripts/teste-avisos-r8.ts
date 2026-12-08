// Teste real dos avisos da Rodada 8 na conta de teste (Método Claro), pedido do Maestro em 01/10. Liga AVISOS_ENABLED só
// neste processo (nunca na Vercel) e aponta os links para produção:
//   AVISOS_ENABLED=1 APP_ORIGIN=https://social-ai-beige.vercel.app npx tsx --tsconfig tsconfig.json scripts/teste-avisos-r8.ts
// Faz, pelos caminhos de produção: 1 reunião de sexta (e-mail e o que a tela lê), 1 alerta de primeira hora simulado
// (a mensagem de teste fica em memória: nada é gravado na caixa nem enviado às redes), 1 lembrete de perfis-alvo (com 2
// perfis de teste, apagados no fim) e 1 rascunho de comentário no Sonnet 5.5. O custo vai para o livro como prova. Não
// imprime e-mail nem chave.
import { readFileSync, writeFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const BASE = "CYwp0aCg";
const PERFIS_TESTE = [
  { nome: "Perfil de teste 1 (vozel)", url: "https://www.linkedin.com/in/williamhgates" },
  { nome: "Perfil de teste 2 (vozel)", url: "https://www.linkedin.com/in/satyanadella" },
];
const POST_TESTE = {
  link: "https://www.linkedin.com/posts/teste-vozel-r8-activity-0000000000000000000",
  autor: "Uma médica ginecologista",
  texto: "Toda semana atendo mulheres na menopausa que chegam com vergonha de perguntar. Elas já leram de tudo na internet, compraram suplemento por indicação de amiga e só depois vêm ao consultório. O que mais falta não é informação: é alguém que explique sem pressa o que é esperado, o que precisa de investigação e o que cada opção de cuidado faz e não faz. Se você trabalha com saúde da mulher, como você abre espaço para essas perguntas?",
};

async function main() {
  if (process.env.AVISOS_ENABLED !== "1" || !/^https:\/\//.test(process.env.APP_ORIGIN ?? "")) throw new Error("Rode com AVISOS_ENABLED=1 e APP_ORIGIN de produção.");
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: lote } = await db.from("lotes_gerados").select("workspace_id").eq("analise_id", BASE).single();
  const ws = (lote as { workspace_id: string }).workspace_id;
  const { data: w } = await db.from("workspaces").select("owner_user_id").eq("id", ws).single();
  const userId = (w as { owner_user_id: string }).owner_user_id;
  const scope = { userId, workspaceId: ws } as import("@/lib/assinatura/contrato").Scope;
  const c = await import("@/lib/alertas/comum");
  const { comoServidor } = await import("@/lib/workspace/servidor");
  const { medirCusto } = await import("@/lib/llm/medidor");
  console.log("disponível:", JSON.stringify(c.avisosDisponiveis()), "| origem dos links:", process.env.APP_ORIGIN);
  const saida: Record<string, unknown> = {};
  let gasto = 0;

  // 1. Reunião de sexta, pelo caminho do cron (trava da semana, Haiku com checagem, e-mail, conteúdo guardado).
  const { processarReuniaoDaConta } = await import("@/lib/reuniao");
  const r1 = await medirCusto(() => processarReuniaoDaConta(ws));
  gasto += r1.dolares;
  const { data: guardada } = await db.from("reunioes_sexta").select("semana, status, conteudo, email_id").eq("workspace_id", ws).order("semana", { ascending: false }).limit(1).maybeSingle();
  saida.reuniao = { resultado: r1.valor, usd: r1.dolares, guardada };
  console.log("1. reunião:", JSON.stringify(r1.valor), `US$ ${r1.dolares.toFixed(4)}`);

  // 2. Primeira hora simulada: as dependências de produção, menos a publicação e a contagem (a mensagem de teste).
  const { createPrimeiraHora } = await import("@/lib/alertas/primeira-hora");
  const { store } = await import("@/lib/store");
  const ultima = await store.buscarAnalise(BASE);
  const pubTeste = `teste-r8-${Date.now()}`;
  const ph = createPrimeiraHora({
    publicacao: async () => ({ id: pubTeste, workspace_id: ws, rede: "instagram", publicado_em: new Date(Date.now() - 12 * 60_000).toISOString(), link: null, gancho: ultima?.posts[0]?.gancho ?? "Post de teste" }),
    contagem: async () => ({ comentarios: 1, aguardando: 1 }),
    avisos: c.avisosDaConta,
    dono: c.donoDaConta,
    reservar: (wsId, chave, dados) => c.reservarAviso(wsId, "primeira_hora", chave, { ...dados, teste: true }),
    concluir: (wsId, chave, r) => c.concluirAviso(wsId, "primeira_hora", chave, r),
    links: (wsId) => ({ ...c.linksDoAviso(wsId, "primeira_hora"), linkCaixa: `${process.env.APP_ORIGIN}/app?aba=conversas` }),
    enviar: c.enviarPadrao,
    paraSegundoAviso: async () => [],
    disponivel: () => c.avisosDisponiveis().disponivel,
  });
  const r2 = await ph.avaliar(ws, pubTeste);
  const { data: aviso2 } = await db.from("avisos_enviados").select("tipo, chave, email_id, erro").eq("workspace_id", ws).eq("chave", `${pubTeste}:1`).maybeSingle();
  saida.primeira_hora = { resultado: r2, aviso: aviso2 };
  console.log("2. primeira hora:", r2, JSON.stringify(aviso2));

  // 3. Lembrete de perfis-alvo, com 2 perfis de teste na conta (só ela tem perfis), pelo caminho do cron.
  const ids: string[] = [];
  for (const p of PERFIS_TESTE) {
    const { data, error } = await db.rpc("salvar_perfil_alvo", { p_actor_user_id: userId, p_workspace_id: ws, p_nome: p.nome, p_url: p.url, p_motivo: "teste da Rodada 8", p_ativo: true });
    if (error) throw new Error(`perfil: ${error.message}`);
    ids.push((data as { id: string }).id);
  }
  const { rodarLembretePerfisAlvo, rascunharComentario } = await import("@/lib/alertas/perfis-alvo");
  const r3 = await rodarLembretePerfisAlvo();
  const { data: aviso3 } = await db.from("avisos_enviados").select("tipo, chave, email_id, erro").eq("workspace_id", ws).eq("tipo", "perfis_alvo").order("criado_em", { ascending: false }).limit(1).maybeSingle();
  saida.perfis_alvo = { resultado: r3, aviso: aviso3 };
  console.log("3. perfis-alvo:", JSON.stringify(r3), JSON.stringify(aviso3));

  // 4. Rascunho de comentário (Sonnet 5.5), como a tela pede, com o limite do dia.
  const r4 = await medirCusto(() => comoServidor(scope, () => rascunharComentario(scope, { perfil_id: ids[0], link: POST_TESTE.link, texto: POST_TESTE.texto, autor: POST_TESTE.autor })));
  gasto += r4.dolares;
  saida.rascunho = { ...r4.valor, caracteres: r4.valor.comentario.length, usd: r4.dolares };
  console.log(`4. rascunho (${r4.valor.comentario.length} caracteres, US$ ${r4.dolares.toFixed(4)}):\n${r4.valor.comentario}`);

  // Limpeza: os perfis de teste saem (para a conta não receber o lembrete todo dia).
  for (const id of ids) await db.rpc("apagar_perfil_alvo", { p_actor_user_id: userId, p_workspace_id: ws, p_id: id });

  // Tokens de descadastro (do jeito que foram no e-mail), para conferir em produção.
  saida.tokens = Object.fromEntries((["reuniao", "primeira_hora", "perfis_alvo"] as const).map((t) => [t, c.tokenAviso(ws, t)]));
  saida.gasto = gasto;
  writeFileSync(process.argv[2] ?? "/dev/null", JSON.stringify(saida, null, 2));
  console.log(`gasto: US$ ${gasto.toFixed(4)}`);
}

main().catch((e) => { console.error(e instanceof Error ? `${e.name}: ${e.message}` : e); process.exit(1); });
