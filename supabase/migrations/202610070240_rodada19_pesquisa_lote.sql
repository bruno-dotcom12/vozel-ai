-- Rodada 19, pesquisa a cada lote: os fatos reais e públicos (notícia, prêmio, número divulgado, assunto do nicho), cada um com o
-- link e a data, que a busca na web achou para a conta. Uma linha por conta, trocada a cada pesquisa: vale 7 dias quando achou
-- fato (status ok), 2 dias quando a busca não achou nada que sirva (vazia) e 1 hora quando falhou, para a falha não pagar uma
-- busca por lote. Só aditiva. Mesmo padrão das tabelas da conta: o dono lê pelo RLS; escrita só por RPC security definer
-- executada pela service role no servidor, que revalida o dono. Atrás de PESQUISA_LOTE=1: sem a chave, a tabela nem é lida.

create table public.pesquisa_lote (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  feita_em timestamptz not null,
  status text not null check (status in ('ok', 'vazia', 'falhou')),
  fatos jsonb not null default '[]'::jsonb check (jsonb_typeof(fatos) = 'array' and jsonb_array_length(fatos) <= 14),
  buscas integer not null default 0 check (buscas between 0 and 20),
  custo_usd numeric(8, 5) not null default 0 check (custo_usd >= 0),
  atualizado_em timestamptz not null default now()
);

alter table public.pesquisa_lote enable row level security;
revoke all on public.pesquisa_lote from public, anon, authenticated;
grant select on public.pesquisa_lote to authenticated;
grant select on public.pesquisa_lote to service_role;
revoke insert, update, delete on public.pesquisa_lote from service_role;

create policy pesquisa_lote_owner on public.pesquisa_lote for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = pesquisa_lote.workspace_id and w.owner_user_id = (select auth.uid())));

-- Guarda a pesquisa da conta (substitui a anterior). Devolve 'ok' ou 'missing' (workspace de outra conta). O servidor já
-- validou o formato; a função repete só a conferência do que o banco precisa.
create function public.guardar_pesquisa_lote(p_actor_user_id uuid, p_workspace_id uuid, p_feita_em timestamptz, p_status text, p_fatos jsonb, p_buscas integer, p_custo_usd numeric) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 'missing'; end if;
  if p_status is null or p_status not in ('ok', 'vazia', 'falhou') or p_fatos is null or jsonb_typeof(p_fatos) <> 'array'
  then raise exception 'invalid research' using errcode = '22023'; end if;
  insert into public.pesquisa_lote(workspace_id, feita_em, status, fatos, buscas, custo_usd, atualizado_em)
    values (p_workspace_id, p_feita_em, p_status, p_fatos, greatest(0, least(20, coalesce(p_buscas, 0))), greatest(0, coalesce(p_custo_usd, 0)), now())
    on conflict (workspace_id) do update set
      feita_em = excluded.feita_em, status = excluded.status, fatos = excluded.fatos,
      buscas = excluded.buscas, custo_usd = excluded.custo_usd, atualizado_em = now();
  return 'ok';
end $$;
revoke all on function public.guardar_pesquisa_lote(uuid, uuid, timestamptz, text, jsonb, integer, numeric) from public, anon, authenticated;
grant execute on function public.guardar_pesquisa_lote(uuid, uuid, timestamptz, text, jsonb, integer, numeric) to service_role;
