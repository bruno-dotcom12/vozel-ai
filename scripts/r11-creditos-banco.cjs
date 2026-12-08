// Rodada 11 (Forja): teste de ponta a ponta dos créditos no banco real, com uma conta de teste criada e apagada aqui.
// Nunca toca em conta de cliente: tudo filtra pelo e-mail e pelo workspace da conta de teste. Passos: convite com
// créditos, primeira leitura, RLS do dono, débito, repetido, sem crédito, estorno, dois pedidos ao mesmo tempo,
// renovação (renova_em no passado, só nesta conta) e limpeza (usuário, workspace em cascata e convite).
// Uso: NODE_PATH=<node_modules com pg> node scripts/r11-creditos-banco.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- script CommonJS para rodar com node puro, fora do app */
const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const { Client } = require("pg");
const { createClient } = require("@supabase/supabase-js");

const root = path.join(__dirname, "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n")
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2].trim().replace(/^"|"$/g, "")]),
);
const URL_SB = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
const sb = createClient(URL_SB, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const EMAIL = `forja-creditos-${Date.now()}@teste.vozel.ai`;
const SENHA = randomUUID();

let falhas = 0;
const ok = (cond, nome, extra) => {
  console.log(`${cond ? "ok   " : "FALHA"} ${nome}${extra !== undefined ? `: ${JSON.stringify(extra)}` : ""}`);
  if (!cond) falhas++;
};
const rpc = async (fn, args) => {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};

(async () => {
  const pg = new Client({ connectionString: env.POSTGRES_URL_NON_POOLING.replace(/[?&]sslmode=[^&]*/, ""), ssl: { rejectUnauthorized: false } });
  await pg.connect();
  let userId = null;
  try {
    // Conta de teste: convite com 15 créditos por mês, usuário confirmado, workspace pela sessão dele.
    await rpc("convidar_emails", { p_emails: [EMAIL], p_quem: "Forja teste" });
    ok((await rpc("creditos_definir_convites", { p_emails: [EMAIL], p_mensal: 15 })) === 1, "convite com 15 créditos por mês");
    const criado = await sb.auth.admin.createUser({ email: EMAIL, password: SENHA, email_confirm: true });
    if (criado.error) throw new Error(`createUser: ${criado.error.message}`);
    userId = criado.data.user.id;
    const sessao = createClient(URL_SB, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const entrou = await sessao.auth.signInWithPassword({ email: EMAIL, password: SENHA });
    if (entrou.error) throw new Error(`login: ${entrou.error.message}`);
    const ws = (await sessao.rpc("ensure_workspace")).data;
    ok(typeof ws === "string", "workspace criado pela sessão", ws);

    // Primeira leitura: ganha o mensal do convite.
    let l = await rpc("creditos_ler", { p_actor_user_id: userId, p_workspace_id: ws });
    ok(l.status === "ok" && l.saldo === 15 && l.mensal === 15 && l.consumo === 0, "primeira leitura com o mensal do convite", l);
    const hojeSp = Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(8, 10));
    const linha = (await pg.query("select dia_renovacao, renova_em from public.creditos_contas where workspace_id = $1", [ws])).rows[0];
    ok(linha.dia_renovacao === hojeSp && new Date(linha.renova_em) > new Date(), "renova no dia do convite, no mês que vem", linha);

    // RLS: o dono lê a própria linha; não grava nem chama a RPC.
    const minha = await sessao.from("creditos_contas").select("saldo").eq("workspace_id", ws);
    ok(!minha.error && minha.data.length === 1 && minha.data[0].saldo === 15, "o dono lê o saldo pelo RLS", minha.data);
    const todas = await sessao.from("creditos_contas").select("workspace_id");
    ok(!todas.error && todas.data.every((r) => r.workspace_id === ws), "o dono não vê conta de outro", todas.data?.length);
    const grava = await sessao.from("creditos_contas").update({ saldo: 9999 }).eq("workspace_id", ws).select();
    ok(!!grava.error || !grava.data?.length, "o dono não grava o saldo", grava.error?.message);
    const debitaDireto = await sessao.rpc("creditos_debitar", { p_actor_user_id: userId, p_workspace_id: ws, p_acao: "pauta_nova", p_referencia: "x" });
    ok(!!debitaDireto.error, "o dono não chama a RPC de débito", debitaDireto.error?.message);

    // Débito, repetido, sem crédito, estorno.
    let d = await rpc("creditos_debitar", { p_actor_user_id: userId, p_workspace_id: ws, p_acao: "pauta_nova", p_referencia: "teste:1" });
    ok(d.status === "ok" && d.custo === 10 && d.saldo === 5, "débito da pauta", d);
    d = await rpc("creditos_debitar", { p_actor_user_id: userId, p_workspace_id: ws, p_acao: "pauta_nova", p_referencia: "teste:1" });
    ok(d.status === "ok" && d.repetido === true && d.saldo === 5, "a mesma referência não cobra de novo", d);
    d = await rpc("creditos_debitar", { p_actor_user_id: userId, p_workspace_id: ws, p_acao: "pauta_nova", p_referencia: "teste:2" });
    ok(d.status === "sem_credito" && d.saldo === 5, "sem crédito: não debita", d);
    ok((await rpc("creditos_estornar", { p_actor_user_id: userId, p_workspace_id: ws, p_referencia: "teste:1", p_motivo: "teste" })) === true, "estorno devolve");
    ok((await rpc("creditos_estornar", { p_actor_user_id: userId, p_workspace_id: ws, p_referencia: "teste:1", p_motivo: "teste" })) === false, "estorno só uma vez");
    l = await rpc("creditos_ler", { p_actor_user_id: userId, p_workspace_id: ws });
    ok(l.saldo === 15 && l.consumo === 0, "saldo e uso depois do estorno", l);

    // Dois (três) pedidos ao mesmo tempo com saldo para um só.
    await rpc("creditos_admin_ajustar", { p_workspace_id: ws, p_saldo: 10, p_mensal: null, p_motivo: "teste de concorrência", p_quem: "Forja teste" });
    const juntos = await Promise.all([1, 2, 3].map((i) => rpc("creditos_debitar", { p_actor_user_id: userId, p_workspace_id: ws, p_acao: "pauta_nova", p_referencia: `junto:${i}` })));
    ok(juntos.filter((x) => x.status === "ok").length === 1 && juntos.filter((x) => x.status === "sem_credito").length === 2, "3 pedidos ao mesmo tempo, saldo para 1: só 1 passa", juntos.map((x) => x.status));
    l = await rpc("creditos_ler", { p_actor_user_id: userId, p_workspace_id: ws });
    ok(l.saldo === 0, "saldo nunca negativo", l.saldo);
    const passou = `junto:${juntos.findIndex((x) => x.status === "ok") + 1}`;

    // Extra e lista do admin.
    ok((await rpc("creditos_admin_extra", { p_workspace_id: ws, p_creditos: 3, p_motivo: "teste", p_quem: "Forja teste" })) === 3, "extra soma");
    const contas = await rpc("creditos_admin_contas", {});
    ok(contas.some((c) => c.workspace_id === ws && c.email === EMAIL && c.saldo === 3), "a conta aparece no /admin/creditos");

    // Renovação: só nesta conta, renova_em vai para o passado; a próxima leitura volta o saldo ao mensal.
    await pg.query("update public.creditos_contas set renova_em = now() - interval '1 minute' where workspace_id = $1", [ws]);
    l = await rpc("creditos_ler", { p_actor_user_id: userId, p_workspace_id: ws });
    ok(l.saldo === 15 && l.consumo === 0 && new Date(l.renova_em) > new Date(), "renovação volta ao mensal", l);
    const tipos = (await pg.query("select tipo from public.creditos_lancamentos where workspace_id = $1 order by id", [ws])).rows.map((r) => r.tipo);
    ok(tipos[0] === "inicial" && tipos.at(-1) === "mensal" && tipos.includes("estorno") && tipos.includes("extra"), "livro de lançamentos completo", tipos);
    ok((await rpc("creditos_estornar", { p_actor_user_id: userId, p_workspace_id: ws, p_referencia: passou, p_motivo: "velho" })) === false, "débito do mês anterior não estorna");
    l = await rpc("creditos_ler", { p_actor_user_id: userId, p_workspace_id: ws });
    ok(l.saldo === 15, "saldo segue no mensal", l.saldo);
  } catch (e) {
    console.error("ERRO", e.message);
    falhas++;
  } finally {
    // Limpeza: o usuário (o workspace e os créditos vão em cascata) e o convite de teste.
    if (userId) {
      const r = await sb.auth.admin.deleteUser(userId);
      ok(!r.error, "usuário de teste apagado", r.error?.message);
    }
    await pg.query("delete from public.convites where email = $1", [EMAIL]);
    const sobrou = (await pg.query(
      "select (select count(*) from public.convites where email = $1)::int c, (select count(*) from auth.users where email = $1)::int u, (select count(*) from public.creditos_contas c join public.workspaces w on w.id = c.workspace_id join auth.users u on u.id = w.owner_user_id where u.email = $1)::int k",
      [EMAIL],
    )).rows[0];
    ok(sobrou.c === 0 && sobrou.u === 0 && sobrou.k === 0, "nada da conta de teste ficou no banco", sobrou);
    await pg.end();
    console.log(falhas ? `${falhas} FALHAS` : "TUDO OK");
    process.exitCode = falhas ? 1 : 0;
  }
})();
