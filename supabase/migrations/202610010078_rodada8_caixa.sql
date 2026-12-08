-- Rodada 8 (onda B1 e B2): a caixa de entrada. Comentários e DMs do Instagram que chegam pela Zernio (webhook
-- comment.received e message.received, e a leitura da caixa para o histórico), com a classe e o rascunho da Lente.
-- Só aditiva; aplicada pelo Maestro. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security
-- definer executada pela service role, que revalida o dono. O webhook não tem sessão: a rota confere a assinatura HMAC,
-- acha o workspace pela conta conectada (redes_conectadas.conta_id) e grava como o servidor em nome do dono
-- (comoServidor), passando p_actor_user_id = o dono, que a RPC confere como sempre.
-- Texto de terceiro (o comentário, a DM) fica aqui só para o founder ler e para o rascunho; nada de token da rede.

create table public.caixa_mensagens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- A conta conectada que recebeu (o accountId da Zernio, o mesmo de publicacoes.conta_id).
  conta_id text not null check (pg_catalog.char_length(conta_id) between 1 and 100),
  rede text not null check (rede in ('instagram', 'linkedin')),
  tipo text not null check (tipo in ('comentario', 'dm')),
  -- Id da mensagem na rede (comentário ou DM): a chave para não gravar duas vezes (a Zernio repete eventos).
  id_externo text not null check (pg_catalog.char_length(id_externo) between 1 and 200),
  -- DM: a conversa na Zernio (para responder). Comentário: o comentário-pai, quando é resposta a outro.
  conversa_id text check (pg_catalog.char_length(conversa_id) <= 200),
  pai_id_externo text check (pg_catalog.char_length(pai_id_externo) <= 200),
  -- O post do comentário: o id na rede, o id na Zernio (null se saiu por fora) e a nossa publicação, quando é nossa.
  post_id_externo text check (pg_catalog.char_length(post_id_externo) <= 200),
  zernio_post_id text check (pg_catalog.char_length(zernio_post_id) <= 100),
  publicacao_id uuid references public.publicacoes(id) on delete set null,
  post_link text check (pg_catalog.char_length(post_link) <= 2000),
  post_legenda text check (pg_catalog.char_length(post_legenda) <= 4000),
  autor_nome text check (pg_catalog.char_length(autor_nome) <= 200),
  autor_usuario text check (pg_catalog.char_length(autor_usuario) <= 200),
  autor_id_externo text check (pg_catalog.char_length(autor_id_externo) <= 200),
  texto text not null check (pg_catalog.char_length(texto) <= 4000),
  recebida_em timestamptz not null,
  -- nova: chegou; classificada: a Lente leu (classe e rascunho); precisa_de_voce: a memória não responde e a Lente
  -- deixou uma pergunta para o founder (pergunta_founder), sem rascunho; respondida: a resposta saiu; ignorada: o
  -- founder dispensou (ou spam).
  estado text not null default 'nova' check (estado in ('nova', 'classificada', 'precisa_de_voce', 'respondida', 'ignorada')),
  classe text check (classe in ('elogio', 'pergunta', 'possivel_cliente', 'critica', 'spam', 'outro')),
  confianca numeric(3, 2) check (confianca between 0 and 1),
  rascunho text check (pg_catalog.char_length(rascunho) <= 2200),
  modo text check (modo in ('automatico', 'aprovar', 'nunca')),
  avisos jsonb not null default '[]'::jsonb check (pg_catalog.jsonb_typeof(avisos) = 'array'),
  memoria_usada jsonb not null default '[]'::jsonb check (pg_catalog.jsonb_typeof(memoria_usada) = 'array'),
  memoria_responde boolean,
  -- A pergunta curta para o founder quando a memória não responde ("Você atende online, fora do Brasil?").
  pergunta_founder text check (pg_catalog.char_length(pergunta_founder) <= 300),
  classificada_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint caixa_mensagens_uma_vez unique (workspace_id, conta_id, tipo, id_externo)
);
create index caixa_mensagens_lista on public.caixa_mensagens (workspace_id, recebida_em desc);
create index caixa_mensagens_publicacao on public.caixa_mensagens (publicacao_id, recebida_em) where publicacao_id is not null;
create index caixa_mensagens_conversa on public.caixa_mensagens (workspace_id, conversa_id, recebida_em) where conversa_id is not null;
-- O cron reclassifica o que ficou sem classe (a classificação roda depois de responder ao webhook).
create index caixa_mensagens_novas on public.caixa_mensagens (criado_em) where estado = 'nova';

alter table public.caixa_mensagens enable row level security;
revoke all on public.caixa_mensagens from public, anon, authenticated;
grant select on public.caixa_mensagens to authenticated;
grant select on public.caixa_mensagens to service_role;
revoke insert, update, delete on public.caixa_mensagens from service_role;

create policy caixa_mensagens_owner on public.caixa_mensagens for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = caixa_mensagens.workspace_id and w.owner_user_id = (select auth.uid())));

-- Guarda mensagens recebidas (webhook ou leitura da caixa). Só aceita conta conectada no workspace; a mesma mensagem
-- de novo não muda nada. Liga à publicação pelo id do post na Zernio ou pelo link. Devolve [{ id, id_externo, nova }],
-- ou null sem dono.
create function public.guardar_mensagens_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_mensagens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m jsonb; v_id uuid; v_nova boolean; v_pub uuid; v_saida jsonb := '[]'::jsonb;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_mensagens is null or pg_catalog.jsonb_typeof(p_mensagens) <> 'array' or pg_catalog.jsonb_array_length(p_mensagens) > 100
  then raise exception 'invalid messages' using errcode = '22023'; end if;
  for m in select * from pg_catalog.jsonb_array_elements(p_mensagens) loop
    if not exists (select 1 from public.redes_conectadas r where r.workspace_id = p_workspace_id
      and r.conta_id = m->>'conta_id' and r.rede = m->>'rede') then continue; end if;
    select p.id into v_pub from public.publicacoes p
      where p.workspace_id = p_workspace_id and p.conta_id = m->>'conta_id'
        and ((nullif(m->>'zernio_post_id', '') is not null and p.zernio_post_id = m->>'zernio_post_id')
          or (nullif(m->>'post_link', '') is not null and p.link = m->>'post_link'))
      order by p.publicado_em desc nulls last limit 1;
    insert into public.caixa_mensagens(workspace_id, conta_id, rede, tipo, id_externo, conversa_id, pai_id_externo,
      post_id_externo, zernio_post_id, publicacao_id, post_link, post_legenda, autor_nome, autor_usuario, autor_id_externo,
      texto, recebida_em)
    values (p_workspace_id, m->>'conta_id', m->>'rede', m->>'tipo', m->>'id_externo', nullif(m->>'conversa_id', ''),
      nullif(m->>'pai_id_externo', ''), nullif(m->>'post_id_externo', ''), nullif(m->>'zernio_post_id', ''), v_pub,
      nullif(m->>'post_link', ''), nullif(pg_catalog.left(m->>'post_legenda', 4000), ''),
      nullif(pg_catalog.left(m->>'autor_nome', 200), ''), nullif(pg_catalog.left(m->>'autor_usuario', 200), ''),
      nullif(m->>'autor_id_externo', ''), pg_catalog.left(coalesce(m->>'texto', ''), 4000),
      coalesce((m->>'recebida_em')::timestamptz, pg_catalog.now()))
    on conflict on constraint caixa_mensagens_uma_vez do nothing
    returning id into v_id;
    v_nova := v_id is not null;
    if not v_nova then
      select id into v_id from public.caixa_mensagens where workspace_id = p_workspace_id and conta_id = m->>'conta_id'
        and tipo = m->>'tipo' and id_externo = m->>'id_externo';
    end if;
    v_saida := v_saida || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id', v_id, 'id_externo', m->>'id_externo', 'nova', v_nova));
  end loop;
  return v_saida;
end $$;
revoke all on function public.guardar_mensagens_caixa(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.guardar_mensagens_caixa(uuid, uuid, jsonb) to service_role;

-- Grava o que a Lente devolveu (classe, rascunho, modo, avisos, memória e a pergunta para o founder). Spam já vai para
-- "ignorada"; com pergunta para o founder, "precisa_de_voce". Não mexe numa mensagem respondida ou ignorada pelo
-- founder. Devolve a linha, ou null.
create function public.classificar_mensagem_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_resultado jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.caixa_mensagens%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_resultado is null or pg_catalog.jsonb_typeof(p_resultado) <> 'object'
    or coalesce(p_resultado->>'classe', '') not in ('elogio', 'pergunta', 'possivel_cliente', 'critica', 'spam', 'outro')
    or coalesce(p_resultado->>'modo', '') not in ('automatico', 'aprovar', 'nunca')
  then raise exception 'invalid result' using errcode = '22023'; end if;
  update public.caixa_mensagens set
    classe = p_resultado->>'classe',
    confianca = least(1, greatest(0, coalesce((p_resultado->>'confianca')::numeric, 0))),
    rascunho = nullif(pg_catalog.left(p_resultado->>'rascunho', 2200), ''),
    modo = p_resultado->>'modo',
    avisos = coalesce(case when pg_catalog.jsonb_typeof(p_resultado->'avisos') = 'array' then p_resultado->'avisos' end, '[]'::jsonb),
    memoria_usada = coalesce(case when pg_catalog.jsonb_typeof(p_resultado->'memoria_usada') = 'array' then p_resultado->'memoria_usada' end, '[]'::jsonb),
    memoria_responde = (p_resultado->>'memoria_responde')::boolean,
    pergunta_founder = nullif(pg_catalog.left(p_resultado->>'pergunta_founder', 300), ''),
    estado = case when p_resultado->>'classe' = 'spam' then 'ignorada'
      when nullif(p_resultado->>'pergunta_founder', '') is not null then 'precisa_de_voce' else 'classificada' end,
    classificada_em = pg_catalog.now(), atualizado_em = pg_catalog.now()
  where id = p_id and workspace_id = p_workspace_id and estado in ('nova', 'classificada', 'precisa_de_voce')
  returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.classificar_mensagem_caixa(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.classificar_mensagem_caixa(uuid, uuid, uuid, jsonb) to service_role;

-- O founder dispensa a mensagem ('ignorar'), traz de volta ('reabrir') ou edita o rascunho ('rascunho'; numa
-- mensagem que precisava dele, o rascunho novo a leva para 'classificada', pronta para aprovar). Devolve a linha, ou
-- null (sem dono, não achou ou já respondida).
create function public.decidir_mensagem_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_acao text, p_rascunho text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.caixa_mensagens%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if coalesce(p_acao, '') not in ('ignorar', 'reabrir', 'rascunho') or pg_catalog.char_length(coalesce(p_rascunho, '')) > 2200
  then raise exception 'invalid action' using errcode = '22023'; end if;
  update public.caixa_mensagens set
    estado = case p_acao when 'ignorar' then 'ignorada'
      when 'reabrir' then case when classe is null then 'nova' when pergunta_founder is not null and rascunho is null then 'precisa_de_voce' else 'classificada' end
      else case when estado = 'precisa_de_voce' and nullif(p_rascunho, '') is not null then 'classificada' else estado end end,
    rascunho = case when p_acao = 'rascunho' then nullif(p_rascunho, '') else rascunho end,
    atualizado_em = pg_catalog.now()
  where id = p_id and workspace_id = p_workspace_id and estado <> 'respondida'
  returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.decidir_mensagem_caixa(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.decidir_mensagem_caixa(uuid, uuid, uuid, text, text) to service_role;
