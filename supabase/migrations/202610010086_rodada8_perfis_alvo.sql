-- Rodada 8 (Ocre): perfis-alvo do LinkedIn. O founder escolhe até 15 perfis (do nicho, de clientes); todo dia útil um
-- e-mail lembra 2 deles; ele cola o link e o texto de um post e recebe um rascunho de comentário na voz dele, para
-- publicar à mão (comentar por automação é proibido no LinkedIn; nada é lido do LinkedIn por nós). Só aditiva. O dono
-- lê pelo RLS; escrita por RPC security definer, que confere o dono (ou, no cron, só com CRON_SECRET na rota).

create table public.perfis_alvo (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  nome text not null check (pg_catalog.char_length(nome) between 1 and 120),
  url text not null check (pg_catalog.char_length(url) <= 300 and url ~ '^https://([a-z]+\.)?linkedin\.com/(in|company)/[^[:space:]]+$'),
  motivo text check (pg_catalog.char_length(motivo) <= 200),
  ativo boolean not null default true,
  -- Último dia (Brasília) em que entrou no lembrete: o rodízio pega os mais antigos.
  ultimo_lembrete date,
  criado_em timestamptz not null default now(),
  unique (workspace_id, url)
);
create index perfis_alvo_workspace on public.perfis_alvo (workspace_id, ativo, ultimo_lembrete);

create table public.rascunhos_comentario (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  perfil_id uuid references public.perfis_alvo(id) on delete set null,
  link_post text not null check (pg_catalog.char_length(link_post) <= 500 and link_post ~ '^https://([a-z]+\.)?linkedin\.com/'),
  texto_post text not null check (pg_catalog.char_length(texto_post) between 1 and 3000),
  -- null enquanto o modelo escreve (a linha reserva a vez no limite do dia).
  rascunho text check (pg_catalog.char_length(rascunho) <= 1500),
  criado_em timestamptz not null default now()
);
create index rascunhos_comentario_dia on public.rascunhos_comentario (workspace_id, criado_em desc);

alter table public.perfis_alvo enable row level security;
alter table public.rascunhos_comentario enable row level security;
revoke all on public.perfis_alvo, public.rascunhos_comentario from public, anon, authenticated;
grant select on public.perfis_alvo, public.rascunhos_comentario to authenticated;
grant select on public.perfis_alvo, public.rascunhos_comentario to service_role;
revoke insert, update, delete on public.perfis_alvo, public.rascunhos_comentario from service_role;

create policy perfis_alvo_owner on public.perfis_alvo for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = perfis_alvo.workspace_id and w.owner_user_id = (select auth.uid())));
create policy rascunhos_comentario_owner on public.rascunhos_comentario for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = rascunhos_comentario.workspace_id and w.owner_user_id = (select auth.uid())));

-- Acrescenta ou atualiza (mesmo link) um perfil. Até 15 por conta. Devolve a linha; null sem dono; erro 23514 no limite.
create function public.salvar_perfil_alvo(p_actor_user_id uuid, p_workspace_id uuid, p_nome text, p_url text, p_motivo text, p_ativo boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare linha public.perfis_alvo%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if not exists (select 1 from public.perfis_alvo where workspace_id = p_workspace_id and url = p_url)
    and (select pg_catalog.count(*) from public.perfis_alvo where workspace_id = p_workspace_id) >= 15
  then raise exception 'too many profiles' using errcode = '23514'; end if;
  insert into public.perfis_alvo as a(workspace_id, nome, url, motivo, ativo)
    values (p_workspace_id, p_nome, p_url, nullif(p_motivo, ''), coalesce(p_ativo, true))
    on conflict (workspace_id, url) do update set nome = excluded.nome, motivo = excluded.motivo, ativo = coalesce(p_ativo, a.ativo)
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.salvar_perfil_alvo(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.salvar_perfil_alvo(uuid, uuid, text, text, text, boolean) to service_role;

create function public.apagar_perfil_alvo(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.perfis_alvo where workspace_id = p_workspace_id and id = p_id;
  return found;
end $$;
revoke all on function public.apagar_perfil_alvo(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_perfil_alvo(uuid, uuid, uuid) to service_role;

-- Cron do lembrete: marca os perfis que entraram no e-mail do dia.
create function public.marcar_lembrete_perfis(p_workspace_id uuid, p_ids uuid[], p_dia date) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.perfis_alvo set ultimo_lembrete = p_dia where workspace_id = p_workspace_id and id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.marcar_lembrete_perfis(uuid, uuid[], date) from public, anon, authenticated;
grant execute on function public.marcar_lembrete_perfis(uuid, uuid[], date) to service_role;

-- Reserva a vez de um rascunho: o id da linha, ou null sem dono ou com o limite do dia (Brasília) já usado.
create function public.reservar_rascunho_comentario(p_actor_user_id uuid, p_workspace_id uuid, p_perfil_id uuid,
  p_link text, p_texto text, p_limite integer) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_hoje date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_limite is null or p_limite < 1 or p_limite > 50 then raise exception 'invalid limit' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('rascunho_comentario:' || p_workspace_id::text, 0));
  if (select pg_catalog.count(*) from public.rascunhos_comentario
      where workspace_id = p_workspace_id and (criado_em at time zone 'America/Sao_Paulo')::date = v_hoje) >= p_limite
  then return null; end if;
  insert into public.rascunhos_comentario(workspace_id, perfil_id, link_post, texto_post)
    values (p_workspace_id,
      (select id from public.perfis_alvo where id = p_perfil_id and workspace_id = p_workspace_id),
      p_link, p_texto)
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reservar_rascunho_comentario(uuid, uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.reservar_rascunho_comentario(uuid, uuid, uuid, text, text, integer) to service_role;

create function public.concluir_rascunho_comentario(p_actor_user_id uuid, p_workspace_id uuid, p_id bigint, p_rascunho text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  update public.rascunhos_comentario set rascunho = pg_catalog.left(p_rascunho, 1500) where workspace_id = p_workspace_id and id = p_id;
  return found;
end $$;
revoke all on function public.concluir_rascunho_comentario(uuid, uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.concluir_rascunho_comentario(uuid, uuid, bigint, text) to service_role;
