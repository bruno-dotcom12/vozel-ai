// Rodada 11 (Forja, Onda C): teste real do envio do material e dos leads, SÓ na conta de teste @poddclipsss, no banco
// real. A @poddclipsss não tem comentário de outra pessoa e comentário da própria conta nunca recebe DM, então o
// comentário e a DM chegam como eventos gravados do webhook, pelo mesmo caminho da rota (receberEventoDaCaixa, envio
// do material, classificação da Lente). A resposta privada vai de verdade à Zernio, com um comentário que não existe:
// nenhuma DM sai para ninguém, e o teste confere o caminho de falha ("precisa de você"). Tudo o que o teste cria
// (material, mensagens da caixa, envio e lead) é apagado no fim. Custo da Lente no custos_ia como prova:r11-onda-c-real.
//
//   NODE_PATH=<node_modules com pg> npx tsx --tsconfig tsconfig.json scripts/r11-onda-c-real.ts
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

for (const l of readFileSync(".env.local", "utf8").split("\n")) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const CONTA_USUARIO = "poddclipsss";
const PALAVRA = "TESTEFORJA";
const marca = Date.now();
const AUTOR = { id: `teste-forja-autor-${marca}`, username: `teste_forja_${marca}`, name: "Teste Forja" };

let falhas = 0;
const ok = (c: boolean, nome: string, x?: unknown) => {
  console.log(`${c ? "ok   " : "FALHA"} ${nome}${x !== undefined ? `: ${JSON.stringify(x)}` : ""}`);
  if (!c) falhas++;
};

async function main() {
  // O pg não é dependência do app: vem do NODE_PATH (como em scripts/aplicar-migracao.cjs).
  type Pg = { connect(): Promise<void>; end(): Promise<void>; query(sql: string, p?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
  const { Client } = createRequire(import.meta.url)("pg") as { Client: new (op: { connectionString: string; ssl: { rejectUnauthorized: boolean } }) => Pg };
  const pg = new Client({ connectionString: process.env.POSTGRES_URL_NON_POOLING!.replace(/[?&]sslmode=[^&]*/, ""), ssl: { rejectUnauthorized: false } });
  await pg.connect();
  const criados = { mensagens: [] as string[], material: null as null | { ws: string; analise: string; post: string } };
  try {
    // A conta de teste e um post dela publicado pela Zernio.
    const conta = (await pg.query(
      `select r.workspace_id, r.conta_id, w.owner_user_id from public.redes_conectadas r join public.workspaces w on w.id = r.workspace_id
       where r.rede = 'instagram' and r.usuario = $1`, [CONTA_USUARIO])).rows[0];
    if (!conta) throw new Error("conta de teste não conectada");
    const scope = { userId: conta.owner_user_id as string, workspaceId: conta.workspace_id as string };
    const pub = (await pg.query(
      `select id, analise_id, post_id, zernio_post_id from public.publicacoes where workspace_id = $1 and conta_id = $2 and estado = 'publicado'
         and zernio_post_id is not null and not exists (select 1 from public.material_dm m where m.workspace_id = $1 and m.post_id = publicacoes.post_id)
       order by publicado_em desc limit 1`, [scope.workspaceId, conta.conta_id])).rows[0];
    if (!pub) throw new Error("sem post publicado livre na conta de teste");
    // Material aprovado de teste (a chave do PDF não precisa existir: o link /m/ só é aberto por quem recebe a DM).
    await pg.query(
      `insert into public.material_dm(workspace_id, analise_id, post_id, palavra, texto_dm, contato, pdf_chave, aprovado_em)
       values ($1, $2, $3, $4, 'Teste da Forja: este material não é de verdade.', '{"tipo":"site","valor":"https://vozel.ai"}', 'materiais/teste-forja.pdf', now())`,
      [scope.workspaceId, pub.analise_id, pub.post_id, PALAVRA]);
    criados.material = { ws: scope.workspaceId, analise: String(pub.analise_id), post: String(pub.post_id) };
    ok(true, "material de teste aprovado no post publicado", pub.post_id);

    const caixa = await import("@/lib/caixa");
    const envio = await import("@/lib/caixa/material-banco");
    const { comoServidor } = await import("@/lib/workspace/servidor");

    // 1) O comentário com a palavra, como o webhook entrega.
    const comentario = {
      event: "comment.received",
      comment: { id: `teste-forja-comentario-${marca}`, postId: pub.zernio_post_id, platform: "instagram", text: `Quero o ${PALAVRA.toLowerCase()}!`, author: { ...AUTOR, isOwnAccount: false }, createdAt: new Date().toISOString() },
      post: { id: pub.zernio_post_id }, account: { accountId: conta.conta_id },
    };
    const r1 = await caixa.receberEventoDaCaixa(comentario);
    ok(r1.novas.length === 1, "comentário entrou na caixa");
    criados.mensagens.push(...r1.novas.map((n) => n.id));
    const n1 = r1.novas[0];
    const e1 = await comoServidor(n1, () => envio.enviarMaterialDaCaixa(n1, n1.id));
    // Comentário que não existe: a Zernio recusa e nada sai para ninguém.
    ok(e1?.status === "falhou", "a resposta privada foi à Zernio e voltou recusada (comentário inexistente)", e1?.status);
    const env1 = (await pg.query(`select estado, tentativas, motivo, palavra, post_id from public.material_envios where mensagem_id = $1`, [n1.id])).rows[0];
    ok(env1?.estado === "falhou" && env1.palavra === PALAVRA && env1.post_id === pub.post_id, "envio gravado com a palavra e o post", env1);
    await comoServidor(n1, () => caixa.classificarDaCaixa(n1, n1.id));
    const m1 = (await pg.query(`select estado, avisos from public.caixa_mensagens where id = $1`, [n1.id])).rows[0];
    ok(m1?.estado === "precisa_de_voce" && JSON.stringify(m1.avisos).includes("O material não saiu por DM"), "a caixa mostra 'precisa de você' com o motivo, mesmo depois da classificação", m1);
    const leadDoPedido = (await pg.query(`select count(*)::int n from public.leads_cliente where mensagem_id = $1`, [n1.id])).rows[0].n;
    ok(leadDoPedido === 0, "o comentário que só pede o material não virou lead", leadDoPedido);

    // 2) O mesmo pedido de novo (outro comentário da mesma pessoa): não reserva outro envio.
    const r2 = await caixa.receberEventoDaCaixa({ ...comentario, comment: { ...comentario.comment, id: `teste-forja-comentario-${marca}-b` } });
    criados.mensagens.push(...r2.novas.map((n) => n.id));
    const e2 = r2.novas[0] ? await comoServidor(r2.novas[0], () => envio.enviarMaterialDaCaixa(r2.novas[0], r2.novas[0].id)) : null;
    ok(e2?.status === "repetido", "a mesma pessoa no mesmo post: uma DM só", e2?.status);

    // 3) A DM com intenção de compra, da mesma pessoa: vira lead com o post do material.
    const dm = {
      event: "message.received",
      message: { id: `teste-forja-dm-${marca}`, conversationId: `teste-forja-conversa-${marca}`, platform: "instagram", direction: "incoming", text: "Oi! Quanto custa a consultoria de vocês? Quero contratar.", sender: AUTOR, sentAt: new Date().toISOString() },
      conversation: { id: `teste-forja-conversa-${marca}`, participantName: AUTOR.name, participantUsername: AUTOR.username }, account: { accountId: conta.conta_id },
    };
    const r3 = await caixa.receberEventoDaCaixa(dm);
    criados.mensagens.push(...r3.novas.map((n) => n.id));
    const n3 = r3.novas[0];
    await comoServidor(n3, () => envio.enviarMaterialDaCaixa(n3, n3.id));
    const cl = await comoServidor(n3, () => caixa.classificarDaCaixa(n3, n3.id));
    ok(cl?.classe === "possivel_cliente", "a Lente classificou a DM como possível cliente", cl?.classe);
    const lead = (await pg.query(`select origem, post_id, palavra, perfil, pedido from public.leads_cliente where workspace_id = $1 and chave = $2`, [scope.workspaceId, `conversa:${dm.conversation.id}`])).rows[0];
    ok(lead?.origem === "dm" && lead.post_id === pub.post_id && lead.palavra === PALAVRA, "lead com o post e a palavra do material que a pessoa pediu", lead);
    const c = await comoServidor(scope, () => envio.clientesDaConta(scope));
    ok(c.posts_com_cliente >= 1 && c.leads.some((l) => l.post_id === pub.post_id && !!l.post_titulo), "a aba Clientes lê o lead com o título do post", { posts: c.posts_com_cliente, titulo: c.leads.find((l) => l.post_id === pub.post_id)?.post_titulo });
  } catch (e) {
    console.error("ERRO", (e as Error).message);
    falhas++;
  } finally {
    // Limpeza: só o que este teste criou.
    if (criados.mensagens.length) {
      await pg.query(`delete from public.leads_cliente where mensagem_id = any($1::uuid[]) or chave like 'conversa:teste-forja-conversa-%'`, [criados.mensagens]);
      await pg.query(`delete from public.material_envios where mensagem_id = any($1::uuid[])`, [criados.mensagens]);
      await pg.query(`delete from public.caixa_respostas where mensagem_id = any($1::uuid[])`, [criados.mensagens]).catch(() => undefined);
      await pg.query(`delete from public.caixa_mensagens where id = any($1::uuid[])`, [criados.mensagens]);
    }
    if (criados.material) await pg.query(`delete from public.material_dm where workspace_id = $1 and analise_id = $2 and post_id = $3 and palavra = $4`, [criados.material.ws, criados.material.analise, criados.material.post, PALAVRA]);
    const sobrou = (await pg.query(
      `select (select count(*) from public.caixa_mensagens where id_externo like 'teste-forja-%')::int c, (select count(*) from public.material_dm where palavra = $1)::int m,
        (select count(*) from public.leads_cliente where chave like 'conversa:teste-forja-%')::int l, (select count(*) from public.material_envios where palavra = $1)::int e`, [PALAVRA])).rows[0];
    ok(sobrou.c === 0 && sobrou.m === 0 && sobrou.l === 0 && sobrou.e === 0, "nada do teste ficou no banco", sobrou);
    await pg.end();
    console.log(falhas ? `${falhas} FALHAS` : "TUDO OK");
    process.exit(falhas ? 1 : 0);
  }
}

main();
