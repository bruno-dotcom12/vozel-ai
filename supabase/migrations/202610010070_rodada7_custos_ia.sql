-- Rodada 7: livro de custos da IA. Uma linha por chamada de IA (texto, visão, busca, imagem, rosto, transcrição,
-- embeddings, vídeo do radar), gravada pelo medidor do servidor (src/lib/llm/livro.ts). Só aditiva.
-- Sem conta (análise avulsa do site), vai com o e-mail e o site. Ninguém do lado do cliente lê nem grava: só a
-- service role, pela RPC de gravação e pelo resumo do /admin.

create table public.custos_ia (
  id bigint generated always as identity primary key,
  workspace_id uuid references public.workspaces(id) on delete set null,
  email text check (pg_catalog.char_length(email) <= 320),
  url text check (pg_catalog.char_length(url) <= 300),
  -- Categoria da ação: pauta, ajuste, pesquisa, memoria, entrevista, fotos, imagem, transcricao, video, radar...
  tarefa text not null check (pg_catalog.char_length(tarefa) between 1 and 60),
  modelo text not null check (pg_catalog.char_length(modelo) between 1 and 100),
  entrada bigint not null default 0 check (entrada >= 0),
  saida bigint not null default 0 check (saida >= 0),
  -- tipo da chamada, rota, cache, buscas, tempo (ms), desconhecido (modelo sem preço na tabela)...
  extras jsonb not null default '{}'::jsonb,
  usd numeric(12, 6) not null default 0 check (usd >= 0),
  criado_em timestamptz not null default now(),
  constraint custos_ia_extras_objeto check (
    pg_catalog.jsonb_typeof(extras) = 'object' and pg_catalog.octet_length(extras::text) <= 2000)
);

create index custos_ia_recentes on public.custos_ia (criado_em desc);
create index custos_ia_workspace on public.custos_ia (workspace_id, criado_em desc) where workspace_id is not null;
create index custos_ia_tarefa on public.custos_ia (tarefa, criado_em desc);

alter table public.custos_ia enable row level security;
revoke all on public.custos_ia from public, anon, authenticated, service_role;
grant select on public.custos_ia to service_role;

-- Grava um lote de linhas (até 200). Linha com workspace que não existe entra sem o workspace.
create function public.registrar_custos_ia(p_itens jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_n integer := 0; v_ws uuid;
begin
  if p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array' or pg_catalog.jsonb_array_length(p_itens) > 200
    or pg_catalog.octet_length(p_itens::text) > 600000
  then raise exception 'invalid cost items' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or pg_catalog.char_length(coalesce(v_item->>'tarefa', '')) not between 1 and 60
      or pg_catalog.char_length(coalesce(v_item->>'modelo', '')) not between 1 and 100
      or pg_catalog.jsonb_typeof(v_item->'usd') <> 'number'
    then raise exception 'invalid cost item' using errcode = '22023'; end if;
    v_ws := null;
    if coalesce(v_item->>'workspace_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into v_ws from public.workspaces where id = (v_item->>'workspace_id')::uuid;
    end if;
    insert into public.custos_ia(workspace_id, email, url, tarefa, modelo, entrada, saida, extras, usd)
      values (v_ws,
        nullif(pg_catalog.left(pg_catalog.lower(coalesce(v_item->>'email', '')), 320), ''),
        nullif(pg_catalog.left(coalesce(v_item->>'url', ''), 300), ''),
        v_item->>'tarefa', v_item->>'modelo',
        greatest(0, coalesce((v_item->>'entrada')::bigint, 0)), greatest(0, coalesce((v_item->>'saida')::bigint, 0)),
        case when pg_catalog.jsonb_typeof(v_item->'extras') = 'object' and pg_catalog.octet_length((v_item->'extras')::text) <= 2000
          then v_item->'extras' else '{}'::jsonb end,
        greatest(0, (v_item->>'usd')::numeric));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.registrar_custos_ia(jsonb) from public, anon, authenticated;
grant execute on function public.registrar_custos_ia(jsonb) to service_role;

-- Resumo para o /admin, com o dia de Brasília: total e pauta por dia; por conta (workspace, ou o e-mail/site da
-- análise avulsa) no período e por dia; por tarefa; modelos sem preço na tabela. p_dias entre 1 e 90.
create function public.resumo_custos_ia(p_dias integer) returns jsonb
language sql security definer set search_path = '' stable as $$
  with base as (
    select c.*, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia,
      coalesce(c.workspace_id::text, c.email, c.url, 'sem conta') as chave
    from public.custos_ia c
    where c.criado_em >= pg_catalog.now() - pg_catalog.make_interval(days => least(90, greatest(1, coalesce(p_dias, 14))))
  ),
  conta_dia as (
    select chave, dia, max(workspace_id::text) as workspace_id, max(email) as email, max(url) as url,
      sum(usd) as total, coalesce(sum(usd) filter (where tarefa = 'pauta'), 0) as pauta, count(*) as chamadas
    from base group by chave, dia
  )
  select pg_catalog.jsonb_build_object(
    'por_dia', coalesce((select pg_catalog.jsonb_agg(d order by d.dia desc) from (
      select dia, round(sum(usd), 4) as total, round(coalesce(sum(usd) filter (where tarefa = 'pauta'), 0), 4) as pauta,
        count(*) as chamadas, count(distinct chave) as contas
      from base group by dia) d), '[]'::jsonb),
    'por_conta', coalesce((select pg_catalog.jsonb_agg(x order by x.total desc) from (
      select chave, max(workspace_id) as workspace_id, max(email) as email, max(url) as url,
        round(sum(total), 4) as total, round(sum(pauta), 4) as pauta, sum(chamadas) as chamadas,
        round(max(total), 4) as maior_dia, count(*) as dias
      from conta_dia group by chave order by sum(total) desc limit 100) x), '[]'::jsonb),
    'por_conta_dia', coalesce((select pg_catalog.jsonb_agg(y order by y.dia desc, y.total desc) from (
      select chave, dia, workspace_id, email, url, round(total, 4) as total, round(pauta, 4) as pauta, chamadas
      from conta_dia order by dia desc, total desc limit 300) y), '[]'::jsonb),
    'por_tarefa', coalesce((select pg_catalog.jsonb_agg(t order by t.total desc) from (
      select tarefa, round(sum(usd), 4) as total, count(*) as chamadas, round(avg(usd), 5) as media
      from base group by tarefa) t), '[]'::jsonb),
    'desconhecidos', coalesce((select pg_catalog.jsonb_agg(m) from (
      select modelo, count(*) as chamadas, max(criado_em) as ultima
      from base where extras->>'desconhecido' = 'true' group by modelo) m), '[]'::jsonb)
  );
$$;
revoke all on function public.resumo_custos_ia(integer) from public, anon, authenticated;
grant execute on function public.resumo_custos_ia(integer) to service_role;
