-- Rodada 7: Reels agendado sem o limite de 6 dias (decisão do Bruno, 01/10). O Reels agendado para mais de ~24 h fica
-- guardado aqui, sem ir à Zernio; o cron de hora em hora (/api/cron/reels-agendados, Worker da Cloudflare) manda
-- na véspera, com link novo do R2 (o link vale 7 dias). Só aditiva.
-- 1) publicacoes.legenda: o texto do Reels guardado, para mandar depois (post de imagem não usa; fica null). O dono lê
--    pelo RLS de sempre (publicacoes_owner).
-- 2) criar_publicacao grava a legenda; atualizar_publicacao aceita trocar a legenda e voltar o zernio_post_id a null
--    (Reels que sai da Zernio para voltar a ficar guardado). Partem das definições da 202609300040.
-- 3) Índice do cron: os guardados, pelo horário.

alter table public.publicacoes add column legenda text check (pg_catalog.char_length(legenda) <= 2200);

create index publicacoes_guardadas on public.publicacoes (agendado_para)
  where estado = 'agendado' and zernio_post_id is null;

create or replace function public.criar_publicacao(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.publicacoes%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', '')) not between 1 and 80
    or coalesce(p_dados->>'rede', '') not in ('linkedin', 'instagram')
    or pg_catalog.char_length(coalesce(p_dados->>'conta_id', '')) not between 1 and 100
    or coalesce(p_dados->>'estado', '') not in ('agendado', 'publicando')
    or pg_catalog.char_length(coalesce(p_dados->>'texto_hash', '')) not between 8 and 128
    or pg_catalog.char_length(coalesce(p_dados->>'legenda', '')) > 2200
  then raise exception 'invalid publication' using errcode = '22023'; end if;
  begin
    insert into public.publicacoes(workspace_id, analise_id, post_id, rede, conta_id, estado, agendado_para, texto_hash, legenda)
      values (p_workspace_id, p_dados->>'analise_id', p_dados->>'post_id', p_dados->>'rede', p_dados->>'conta_id',
        p_dados->>'estado', (p_dados->>'agendado_para')::timestamptz, p_dados->>'texto_hash', p_dados->>'legenda')
      returning * into linha;
  exception when unique_violation then
    return pg_catalog.jsonb_build_object('status', 'conflito');
  end;
  return pg_catalog.jsonb_build_object('status', 'ok', 'publicacao', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.criar_publicacao(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_publicacao(uuid, uuid, jsonb) to service_role;

create or replace function public.atualizar_publicacao(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.publicacoes%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or (p_campos ? 'estado' and coalesce(p_campos->>'estado', '') not in ('agendado', 'publicando', 'publicado', 'falhou', 'cancelado'))
    or pg_catalog.char_length(coalesce(p_campos->>'link', '')) > 2000 or pg_catalog.char_length(coalesce(p_campos->>'motivo', '')) > 500
    or pg_catalog.char_length(coalesce(p_campos->>'zernio_post_id', '')) > 100
    or pg_catalog.char_length(coalesce(p_campos->>'legenda', '')) > 2200
  then raise exception 'invalid publication' using errcode = '22023'; end if;
  update public.publicacoes set
    estado = coalesce(p_campos->>'estado', estado),
    -- Com a chave e valor null, volta a null (Reels que sai da Zernio e fica guardado de novo).
    zernio_post_id = case when p_campos ? 'zernio_post_id' then p_campos->>'zernio_post_id' else zernio_post_id end,
    link = case when p_campos ? 'link' then p_campos->>'link' else link end,
    motivo = case when p_campos ? 'motivo' then p_campos->>'motivo' else motivo end,
    agendado_para = case when p_campos ? 'agendado_para' then (p_campos->>'agendado_para')::timestamptz else agendado_para end,
    publicado_em = case when p_campos ? 'publicado_em' then (p_campos->>'publicado_em')::timestamptz else publicado_em end,
    legenda = case when p_campos ? 'legenda' then p_campos->>'legenda' else legenda end,
    tentativas = tentativas + case when (p_campos->>'tentativa')::boolean then 1 else 0 end,
    atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.atualizar_publicacao(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_publicacao(uuid, uuid, uuid, jsonb) to service_role;
