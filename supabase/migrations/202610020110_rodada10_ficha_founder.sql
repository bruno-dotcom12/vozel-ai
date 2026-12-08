-- Rodada 10 (Ocre, A4): ficha fixa do founder por workspace: nome, ano de início e história de origem. Hoje as origens
-- se contradizem entre posts ("quem decide é o Argemiro", noutro "eu e a Daiane"). Só aditiva. Mesmo padrão da
-- 202609280001: o dono lê pelo RLS (auth.uid()); escrita só pela RPC security definer, executada pela service role
-- no servidor, que revalida o dono.
-- O motor preenche só campo vazio (fonte 'memoria', de item do tipo historia); o que o founder editar (fonte
-- 'founder') o motor nunca sobrescreve.

create table public.ficha_founder (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  nome text check (pg_catalog.char_length(nome) <= 120),
  ano_inicio smallint check (ano_inicio between 1900 and 2100),
  origem text check (pg_catalog.char_length(origem) <= 600),
  fonte text not null default 'memoria' check (fonte in ('memoria', 'founder')),
  item_memoria_id uuid,
  atualizado_em timestamptz not null default now()
);

alter table public.ficha_founder enable row level security;

revoke all on public.ficha_founder from public, anon, authenticated;
grant select on public.ficha_founder to authenticated;
grant select on public.ficha_founder to service_role;
revoke insert, update, delete on public.ficha_founder from service_role;

create policy ficha_founder_owner on public.ficha_founder for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = ficha_founder.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava a ficha. p_so_vazios = true (o motor): só preenche campo nulo e nunca mexe em ficha de fonte 'founder'.
-- p_so_vazios = false (o founder na tela): grava os campos que vierem e marca a fonte 'founder'.
create function public.salvar_ficha_founder(p_actor_user_id uuid, p_workspace_id uuid, p_ficha jsonb,
  p_so_vazios boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.ficha_founder%rowtype; v_ano smallint;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_ficha is null or pg_catalog.jsonb_typeof(p_ficha) <> 'object'
    or pg_catalog.octet_length(p_ficha::text) > 4000 or p_so_vazios is null
    or (p_ficha ? 'ano_inicio' and pg_catalog.jsonb_typeof(p_ficha->'ano_inicio') not in ('number', 'null'))
  then raise exception 'invalid ficha body' using errcode = '22023'; end if;
  v_ano := (p_ficha->>'ano_inicio')::smallint;
  if p_so_vazios then
    insert into public.ficha_founder(workspace_id, nome, ano_inicio, origem, fonte, item_memoria_id)
      values (p_workspace_id, p_ficha->>'nome', v_ano, p_ficha->>'origem', 'memoria', (p_ficha->>'item_memoria_id')::uuid)
      on conflict (workspace_id) do update set
        nome = coalesce(public.ficha_founder.nome, excluded.nome),
        ano_inicio = coalesce(public.ficha_founder.ano_inicio, excluded.ano_inicio),
        origem = coalesce(public.ficha_founder.origem, excluded.origem),
        item_memoria_id = coalesce(public.ficha_founder.item_memoria_id, excluded.item_memoria_id),
        atualizado_em = pg_catalog.now()
        where public.ficha_founder.fonte = 'memoria'
      returning * into linha;
    if linha.workspace_id is null then
      select * into linha from public.ficha_founder where workspace_id = p_workspace_id;
    end if;
  else
    insert into public.ficha_founder(workspace_id, nome, ano_inicio, origem, fonte, item_memoria_id)
      values (p_workspace_id, p_ficha->>'nome', v_ano, p_ficha->>'origem', 'founder', null)
      on conflict (workspace_id) do update set
        nome = excluded.nome, ano_inicio = excluded.ano_inicio, origem = excluded.origem, fonte = 'founder',
        item_memoria_id = null, atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'ficha', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.salvar_ficha_founder(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.salvar_ficha_founder(uuid, uuid, jsonb, boolean) to service_role;
