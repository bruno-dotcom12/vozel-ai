-- Rodada 6: "Chegou algo por causa de um post?". Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS;
-- escrita só por RPC security definer executada pela service role no servidor, que revalida o dono.
-- Um sinal de negócio é o que o post trouxe fora da rede: mensagem, lead, convite (evento, podcast), cliente, imprensa.
-- É o sinal mais forte do aprendizado (um lead vale mais que mil curtidas). O post é opcional: às vezes a pessoa não sabe.

create table public.sinais_negocio (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('mensagem', 'lead', 'convite', 'cliente', 'imprensa', 'outro')),
  texto text check (pg_catalog.char_length(texto) between 1 and 280),
  analise_id text check (pg_catalog.char_length(analise_id) between 1 and 80),
  post_id text check (pg_catalog.char_length(post_id) between 1 and 80),
  -- Sem FK: apagar ou cancelar a publicação não apaga o que ela trouxe.
  publicacao_id uuid,
  criado_em timestamptz not null default now(),
  -- Post é analise_id e post_id juntos, ou nenhum dos dois.
  constraint sinais_negocio_post_inteiro check ((analise_id is null) = (post_id is null))
);
create index sinais_negocio_workspace on public.sinais_negocio (workspace_id, criado_em desc);
create index sinais_negocio_post on public.sinais_negocio (workspace_id, analise_id, post_id) where post_id is not null;

alter table public.sinais_negocio enable row level security;
revoke all on public.sinais_negocio from public, anon, authenticated;
grant select on public.sinais_negocio to authenticated;
grant select on public.sinais_negocio to service_role;
revoke insert, update, delete on public.sinais_negocio from service_role;

create policy sinais_negocio_owner on public.sinais_negocio for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = sinais_negocio.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra um sinal. Devolve a linha, ou null sem dono. Teto de 50 por dia por conta, contra clique repetido.
create function public.criar_sinal_negocio(p_actor_user_id uuid, p_workspace_id uuid, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.sinais_negocio%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return null; end if;
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or coalesce(p_dados->>'tipo', '') not in ('mensagem', 'lead', 'convite', 'cliente', 'imprensa', 'outro')
    or pg_catalog.char_length(coalesce(p_dados->>'texto', 'x')) not between 1 and 280
    or pg_catalog.char_length(coalesce(p_dados->>'analise_id', 'x')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_dados->>'post_id', 'x')) not between 1 and 80
    or ((p_dados->>'analise_id') is null) <> ((p_dados->>'post_id') is null)
  then raise exception 'invalid signal' using errcode = '22023'; end if;
  if (select pg_catalog.count(*) from public.sinais_negocio
      where workspace_id = p_workspace_id and criado_em > pg_catalog.now() - interval '1 day') >= 50
  then raise exception 'too many signals' using errcode = '54000'; end if;
  insert into public.sinais_negocio(workspace_id, tipo, texto, analise_id, post_id, publicacao_id)
    values (p_workspace_id, p_dados->>'tipo', p_dados->>'texto', p_dados->>'analise_id', p_dados->>'post_id',
      (p_dados->>'publicacao_id')::uuid)
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.criar_sinal_negocio(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_sinal_negocio(uuid, uuid, jsonb) to service_role;

-- Apaga um sinal do dono (registrou errado). Devolve se apagou.
create function public.apagar_sinal_negocio(p_actor_user_id uuid, p_workspace_id uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.sinais_negocio where id = p_id and workspace_id = p_workspace_id returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.apagar_sinal_negocio(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_sinal_negocio(uuid, uuid, uuid) to service_role;
