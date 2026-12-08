-- Rodada 7: o custo das provas (bancas, testes de vídeo e outros scripts locais) fica no livro, à parte das contas
-- (decisão do Bruno, 01/10). Só aditiva: nada é apagado.
-- 1) Dados: as linhas de 30/09 sem conta e sem rota vieram de scripts locais rodando com o banco real; viram prova.
--    Daqui em diante, o script já grava com extras.origem = 'prova' e a tarefa 'prova:<script>' (src/lib/llm/livro.ts).
-- 2) resumo_custos_ia: as contas, os dias e as tarefas sem as provas; bloco novo provas_mes (mês corrente em Brasília,
--    total e por tarefa) para o /admin comparar com o orçamento das provas. Parte da definição da 202610010070.

update public.custos_ia
set extras = extras || '{"origem":"prova"}'::jsonb
where workspace_id is null and extras->>'rota' is null and criado_em < '2026-10-01'
  and coalesce(extras->>'origem', '') <> 'prova';

create or replace function public.resumo_custos_ia(p_dias integer) returns jsonb
language sql security definer set search_path = '' stable as $$
  with base as (
    select c.*, (c.criado_em at time zone 'America/Sao_Paulo')::date as dia,
      coalesce(c.workspace_id::text, c.email, c.url, 'sem conta') as chave
    from public.custos_ia c
    where c.criado_em >= pg_catalog.now() - pg_catalog.make_interval(days => least(90, greatest(1, coalesce(p_dias, 14))))
      and coalesce(c.extras->>'origem', '') <> 'prova'
  ),
  provas as (
    select c.tarefa, c.usd
    from public.custos_ia c
    where c.extras->>'origem' = 'prova'
      and c.criado_em >= (pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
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
      from base where extras->>'desconhecido' = 'true' group by modelo) m), '[]'::jsonb),
    'provas_mes', pg_catalog.jsonb_build_object(
      'total', (select round(coalesce(sum(usd), 0), 4) from provas),
      'chamadas', (select count(*) from provas),
      'por_tarefa', coalesce((select pg_catalog.jsonb_agg(p order by p.total desc) from (
        select tarefa, round(sum(usd), 4) as total, count(*) as chamadas
        from provas group by tarefa) p), '[]'::jsonb))
  );
$$;
revoke all on function public.resumo_custos_ia(integer) from public, anon, authenticated;
grant execute on function public.resumo_custos_ia(integer) to service_role;
