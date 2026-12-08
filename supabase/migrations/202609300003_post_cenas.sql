-- Rodada 4: a arte de cada post como cena em camadas (src/lib/editor/cena.ts), editada no editor estilo Canva.
-- Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer executada
-- pela service role no servidor, que revalida o dono. Uma cena por post (workspace, análise, post); cada gravação
-- sobe a versão, que também serve de chave de cache do PNG.

create table public.post_cenas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 80),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 80),
  cena jsonb not null check (pg_catalog.jsonb_typeof(cena) = 'object' and pg_catalog.octet_length(cena::text) <= 400000),
  versao integer not null default 1 check (versao > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint post_cenas_um_por_post unique (workspace_id, analise_id, post_id)
);
create index post_cenas_analise on public.post_cenas (workspace_id, analise_id);

alter table public.post_cenas enable row level security;
revoke all on public.post_cenas from public, anon, authenticated;
grant select on public.post_cenas to authenticated;
grant select on public.post_cenas to service_role;
revoke insert, update, delete on public.post_cenas from service_role;

create policy post_cenas_owner on public.post_cenas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = post_cenas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava a cena do post e sobe a versão. Com p_versao_esperada (a que o editor leu), outra aba que gravou antes dá
-- "conflict"; sem ela, a última gravação vale. A cena já chega validada pelo zod no servidor.
create function public.salvar_post_cena(p_actor_user_id uuid, p_workspace_id uuid, p_analise_id text, p_post_id text,
  p_cena jsonb, p_versao_esperada integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.post_cenas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if pg_catalog.char_length(coalesce(p_analise_id, '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_post_id, '')) not between 1 and 80
    or p_cena is null or pg_catalog.jsonb_typeof(p_cena) <> 'object' or pg_catalog.octet_length(p_cena::text) > 400000
    or (p_versao_esperada is not null and p_versao_esperada < 0)
  then raise exception 'invalid scene' using errcode = '22023'; end if;
  select * into linha from public.post_cenas
    where workspace_id = p_workspace_id and analise_id = p_analise_id and post_id = p_post_id for update;
  if linha.id is null then
    if p_versao_esperada is not null and p_versao_esperada <> 0 then return pg_catalog.jsonb_build_object('status', 'conflict', 'versao', 0); end if;
    insert into public.post_cenas(workspace_id, analise_id, post_id, cena) values (p_workspace_id, p_analise_id, p_post_id, p_cena)
      returning * into linha;
  else
    if p_versao_esperada is not null and p_versao_esperada <> linha.versao then
      return pg_catalog.jsonb_build_object('status', 'conflict', 'versao', linha.versao);
    end if;
    update public.post_cenas set cena = p_cena, versao = linha.versao + 1, atualizado_em = pg_catalog.now()
      where id = linha.id returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'versao', linha.versao, 'atualizado_em', linha.atualizado_em);
end $$;
revoke all on function public.salvar_post_cena(uuid, uuid, text, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.salvar_post_cena(uuid, uuid, text, text, jsonb, integer) to service_role;

-- Apaga a cena do post (voltar à arte do modelo). Devolve se apagou.
create function public.apagar_post_cena(p_actor_user_id uuid, p_workspace_id uuid, p_analise_id text, p_post_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.post_cenas where workspace_id = p_workspace_id and analise_id = p_analise_id and post_id = p_post_id
    returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.apagar_post_cena(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.apagar_post_cena(uuid, uuid, text, text) to service_role;
