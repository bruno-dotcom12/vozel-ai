-- Rodada 17, "Próximas histórias": a segunda causa que ficou fora de um post (outra_historia, guardada no post da pauta)
-- vira sugestão de pauta. O founder descarta o que não quer e a história que virou pauta sai da lista. Esta tabela guarda
-- só QUAIS histórias já foram resolvidas, pela chave (sha1 curto, 12 hex, do texto) e pelo estado; o texto da história
-- continua só no post da pauta e nunca é copiado para cá.
-- Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer executada pela
-- service role no servidor, que revalida o dono.

create table public.historias_resolvidas (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  chave text not null check (chave ~ '^[0-9a-f]{12}$'),
  estado text not null check (estado in ('descartada', 'usada')),
  criado_em timestamptz not null default now(),
  primary key (workspace_id, chave)
);

alter table public.historias_resolvidas enable row level security;
revoke all on public.historias_resolvidas from public, anon, authenticated;
grant select on public.historias_resolvidas to authenticated;
grant select on public.historias_resolvidas to service_role;
revoke insert, update, delete on public.historias_resolvidas from service_role;

create policy historias_resolvidas_owner on public.historias_resolvidas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = historias_resolvidas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Marca a história como descartada ou usada. Idempotente: a primeira marca fica (descartada não vira usada nem o contrário).
-- Devolve 'ok' ou 'missing' (workspace de outra conta). Chave e estado já chegam validados pelo servidor; a função repete a conferência.
create function public.resolver_historia(p_actor_user_id uuid, p_workspace_id uuid, p_chave text, p_estado text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 'missing'; end if;
  if p_chave is null or p_chave !~ '^[0-9a-f]{12}$' or p_estado is null or p_estado not in ('descartada', 'usada')
  then raise exception 'invalid story' using errcode = '22023'; end if;
  insert into public.historias_resolvidas(workspace_id, chave, estado)
    values (p_workspace_id, p_chave, p_estado)
    on conflict (workspace_id, chave) do nothing;
  return 'ok';
end $$;
revoke all on function public.resolver_historia(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.resolver_historia(uuid, uuid, text, text) to service_role;
