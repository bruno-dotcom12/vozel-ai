-- Achado 14: reabrir a pauta ao recarregar ou em outro dia. A ligação análise ↔ workspace já existe (lotes_gerados,
-- gravada pelo motor em todo lote com conta); falta guardar na conta o que hoje fica só no navegador: cor, modelo,
-- foto escolhida e texto editado de cada post (a Personalizacao de src/lib/client/artes.ts).
-- Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer executada
-- pela service role no servidor, que revalida o dono e que a pauta é do workspace.

create table public.post_personalizacoes (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 80),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 80),
  dados jsonb not null check (pg_catalog.jsonb_typeof(dados) = 'object' and pg_catalog.octet_length(dados::text) <= 40000),
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, analise_id, post_id)
);

alter table public.post_personalizacoes enable row level security;
revoke all on public.post_personalizacoes from public, anon, authenticated;
grant select on public.post_personalizacoes to authenticated;
grant select on public.post_personalizacoes to service_role;
revoke insert, update, delete on public.post_personalizacoes from service_role;

create policy post_personalizacoes_owner on public.post_personalizacoes for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = post_personalizacoes.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava (ou, com p_dados nulo, apaga) a personalização do post. Só em pauta gerada por este workspace (lotes_gerados).
-- Os dados já chegam validados pelo zod no servidor. Devolve 'ok' ou 'missing' (workspace ou pauta de outra conta).
create function public.salvar_post_personalizacao(p_actor_user_id uuid, p_workspace_id uuid, p_analise_id text,
  p_post_id text, p_dados jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 'missing'; end if;
  if pg_catalog.char_length(coalesce(p_analise_id, '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_post_id, '')) not between 1 and 80
    or (p_dados is not null and (pg_catalog.jsonb_typeof(p_dados) <> 'object' or pg_catalog.octet_length(p_dados::text) > 40000))
  then raise exception 'invalid personalization' using errcode = '22023'; end if;
  if not exists (select 1 from public.lotes_gerados where workspace_id = p_workspace_id and analise_id = p_analise_id)
  then return 'missing'; end if;
  if p_dados is null then
    delete from public.post_personalizacoes where workspace_id = p_workspace_id and analise_id = p_analise_id and post_id = p_post_id;
  else
    insert into public.post_personalizacoes(workspace_id, analise_id, post_id, dados)
      values (p_workspace_id, p_analise_id, p_post_id, p_dados)
      on conflict (workspace_id, analise_id, post_id) do update set dados = excluded.dados, atualizado_em = pg_catalog.now();
  end if;
  return 'ok';
end $$;
revoke all on function public.salvar_post_personalizacao(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_post_personalizacao(uuid, uuid, text, text, jsonb) to service_role;
