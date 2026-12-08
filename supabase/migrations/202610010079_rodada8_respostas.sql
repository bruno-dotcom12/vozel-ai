-- Rodada 8 (onda B4 e B5): as respostas que saem da caixa, com as guardas de envio. Só aditiva; aplicada pelo Maestro.
-- Mesmo padrão: o dono lê pelo RLS; escrita só por RPC que revalida o dono (no cron, como o servidor em nome do dono).
-- Guardas que ficam no banco, na mesma transação da reserva (dois pedidos juntos não passam do limite):
--   - limite por hora e por dia de cada conta conectada (contando agendadas, enviando e enviadas);
--   - o mesmo texto (hash do texto normalizado) não sai de novo na mesma conta em 30 dias;
--   - uma resposta ativa por mensagem.
-- A espera variável é o enviar_em (o servidor sorteia). Desfazer: antes de sair, cancela; depois de sair, o servidor
-- apaga o comentário na rede e marca "desfeita" (DM do Instagram não se apaga pela API).

create table public.caixa_respostas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  mensagem_id uuid not null references public.caixa_mensagens(id) on delete cascade,
  conta_id text not null check (pg_catalog.char_length(conta_id) between 1 and 100),
  texto text not null check (pg_catalog.char_length(texto) between 1 and 2200),
  texto_hash text not null check (pg_catalog.char_length(texto_hash) between 8 and 128),
  -- aprovada: o founder aprovou (um toque); automatica: saiu sozinha (só depois da banca cega).
  origem text not null check (origem in ('aprovada', 'automatica')),
  estado text not null default 'agendada' check (estado in ('agendada', 'enviando', 'enviada', 'falhou', 'cancelada', 'desfeita')),
  enviar_em timestamptz not null,
  enviada_em timestamptz,
  desfeita_em timestamptz,
  -- Id da nossa resposta na rede (o comentário publicado ou a DM), para desfazer.
  id_externo text check (pg_catalog.char_length(id_externo) <= 200),
  motivo text check (pg_catalog.char_length(motivo) <= 500),
  tentativas integer not null default 0 check (tentativas >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index caixa_respostas_conta on public.caixa_respostas (workspace_id, conta_id, enviar_em desc);
create index caixa_respostas_hash on public.caixa_respostas (workspace_id, conta_id, texto_hash);
create index caixa_respostas_mensagem on public.caixa_respostas (mensagem_id);
-- Fila do envio (cron e o after da rota).
create index caixa_respostas_fila on public.caixa_respostas (enviar_em) where estado = 'agendada';
create unique index caixa_respostas_uma_ativa on public.caixa_respostas (mensagem_id) where estado in ('agendada', 'enviando', 'enviada');

alter table public.caixa_respostas enable row level security;
revoke all on public.caixa_respostas from public, anon, authenticated;
grant select on public.caixa_respostas to authenticated;
grant select on public.caixa_respostas to service_role;
revoke insert, update, delete on public.caixa_respostas from service_role;

create policy caixa_respostas_owner on public.caixa_respostas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = caixa_respostas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Reserva a resposta de uma mensagem com as guardas. Devolve { status } com status 'ok' (e a resposta), 'limite_hora',
-- 'limite_dia', 'repetido', 'ja_respondida', 'nao_encontrada' ou 'ignorada'; null sem dono. A trava por conta
-- (advisory lock da transação) faz a contagem e a gravação valerem juntas.
create function public.reservar_resposta_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_mensagem_id uuid, p_texto text,
  p_texto_hash text, p_origem text, p_enviar_em timestamptz, p_limite_hora integer, p_limite_dia integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_msg public.caixa_mensagens%rowtype; v_hora integer; v_dia integer; linha public.caixa_respostas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if pg_catalog.char_length(coalesce(p_texto, '')) not between 1 and 2200 or pg_catalog.char_length(coalesce(p_texto_hash, '')) not between 8 and 128
    or coalesce(p_origem, '') not in ('aprovada', 'automatica') or p_enviar_em is null
    or coalesce(p_limite_hora, 0) not between 1 and 1000 or coalesce(p_limite_dia, 0) not between 1 and 10000
  then raise exception 'invalid reply' using errcode = '22023'; end if;
  select * into v_msg from public.caixa_mensagens where id = p_mensagem_id and workspace_id = p_workspace_id;
  if v_msg.id is null then return pg_catalog.jsonb_build_object('status', 'nao_encontrada'); end if;
  if v_msg.estado = 'ignorada' then return pg_catalog.jsonb_build_object('status', 'ignorada'); end if;
  -- Crítica e spam nunca saem sozinhos, mesmo que o modo venha errado.
  if p_origem = 'automatica' and (v_msg.classe is null or v_msg.classe in ('critica', 'spam') or v_msg.modo <> 'automatico')
  then raise exception 'automatic reply not allowed' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('caixa_respostas:' || v_msg.conta_id, 0));
  if exists (select 1 from public.caixa_respostas where mensagem_id = p_mensagem_id and estado in ('agendada', 'enviando', 'enviada'))
  then return pg_catalog.jsonb_build_object('status', 'ja_respondida'); end if;
  if exists (select 1 from public.caixa_respostas where workspace_id = p_workspace_id and conta_id = v_msg.conta_id
    and texto_hash = p_texto_hash and estado in ('agendada', 'enviando', 'enviada') and criado_em > pg_catalog.now() - interval '30 days')
  then return pg_catalog.jsonb_build_object('status', 'repetido'); end if;
  select pg_catalog.count(*) filter (where enviar_em > pg_catalog.now() - interval '1 hour'), pg_catalog.count(*)
    into v_hora, v_dia
    from public.caixa_respostas
    where conta_id = v_msg.conta_id and estado in ('agendada', 'enviando', 'enviada') and enviar_em > pg_catalog.now() - interval '1 day';
  if v_hora >= p_limite_hora then return pg_catalog.jsonb_build_object('status', 'limite_hora'); end if;
  if v_dia >= p_limite_dia then return pg_catalog.jsonb_build_object('status', 'limite_dia'); end if;
  insert into public.caixa_respostas(workspace_id, mensagem_id, conta_id, texto, texto_hash, origem, enviar_em)
    values (p_workspace_id, p_mensagem_id, v_msg.conta_id, p_texto, p_texto_hash, p_origem, p_enviar_em)
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'resposta', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.reservar_resposta_caixa(uuid, uuid, uuid, text, text, text, timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function public.reservar_resposta_caixa(uuid, uuid, uuid, text, text, text, timestamptz, integer, integer) to service_role;

-- Toma a resposta agendada que venceu para enviar (agendada -> enviando), uma vez só (o after da rota e o cron podem
-- tentar juntos). Devolve a linha, ou null.
create function public.tomar_resposta_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.caixa_respostas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  update public.caixa_respostas set estado = 'enviando', tentativas = tentativas + 1, atualizado_em = pg_catalog.now()
    where id = p_id and workspace_id = p_workspace_id and estado = 'agendada' and enviar_em <= pg_catalog.now()
    returning * into linha;
  return case when linha.id is null then null else pg_catalog.to_jsonb(linha) end;
end $$;
revoke all on function public.tomar_resposta_caixa(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.tomar_resposta_caixa(uuid, uuid, uuid) to service_role;

-- Muda o estado de uma resposta: enviada (com o id na rede; a mensagem vira "respondida"), falhou (com o motivo),
-- cancelada (só agendada) ou desfeita (só enviada; a mensagem volta a "classificada"). Devolve a linha, ou null.
create function public.marcar_resposta_caixa(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid, p_estado text, p_id_externo text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.caixa_respostas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if coalesce(p_estado, '') not in ('enviada', 'falhou', 'cancelada', 'desfeita')
    or pg_catalog.char_length(coalesce(p_id_externo, '')) > 200 or pg_catalog.char_length(coalesce(p_motivo, '')) > 500
  then raise exception 'invalid state' using errcode = '22023'; end if;
  update public.caixa_respostas set
    estado = p_estado,
    id_externo = coalesce(nullif(p_id_externo, ''), id_externo),
    motivo = case when p_estado = 'falhou' then nullif(p_motivo, '') else motivo end,
    enviada_em = case when p_estado = 'enviada' then pg_catalog.now() else enviada_em end,
    desfeita_em = case when p_estado = 'desfeita' then pg_catalog.now() else desfeita_em end,
    atualizado_em = pg_catalog.now()
  where id = p_id and workspace_id = p_workspace_id
    and ((p_estado in ('enviada', 'falhou') and estado = 'enviando')
      or (p_estado = 'cancelada' and estado = 'agendada')
      or (p_estado = 'desfeita' and estado = 'enviada'))
  returning * into linha;
  if linha.id is null then return null; end if;
  if p_estado = 'enviada' then
    update public.caixa_mensagens set estado = 'respondida', atualizado_em = pg_catalog.now() where id = linha.mensagem_id;
  elsif p_estado = 'desfeita' then
    update public.caixa_mensagens set estado = 'classificada', atualizado_em = pg_catalog.now() where id = linha.mensagem_id and estado = 'respondida';
  end if;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.marcar_resposta_caixa(uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.marcar_resposta_caixa(uuid, uuid, uuid, text, text, text) to service_role;
