-- Rodada 6, parte 4: números reais dos posts publicados pela Zernio (GET /v1/analytics), lidos em 24 h, 72 h e 7 dias
-- depois de publicar. Só aditiva. O dono lê pelo RLS; a gravação é do cron (sem sessão), pela RPC abaixo, que só
-- aceita publicação já publicada e tira o workspace da própria publicação (nunca do pedido).
-- O agregado por nicho ("o que salva no seu nicho") só sai com posts de 3 contas diferentes ou mais: nenhum número de
-- um cliente aparece para outro.

create table public.publicacao_metricas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  publicacao_id uuid not null references public.publicacoes(id) on delete cascade,
  janela text not null check (janela in ('24h', '72h', '7d')),
  coletado_em timestamptz not null default now(),
  alcance integer check (alcance >= 0),
  impressoes integer check (impressoes >= 0),
  visualizacoes integer check (visualizacoes >= 0),
  curtidas integer check (curtidas >= 0),
  comentarios integer check (comentarios >= 0),
  salvamentos integer check (salvamentos >= 0),
  compartilhamentos integer check (compartilhamentos >= 0),
  cliques_site integer check (cliques_site >= 0),
  seguidores_ganhos integer check (seguidores_ganhos >= 0),
  visitas_perfil integer check (visitas_perfil >= 0),
  -- Reels: tempo médio assistido por reprodução.
  tempo_assistido_ms integer check (tempo_assistido_ms >= 0),
  -- Capa do post servida pela Zernio (não expira), para a tela de Resultados.
  miniatura text check (miniatura ~ '^https://' and pg_catalog.char_length(miniatura) <= 2000),
  -- Recorte para o aprendizado e o agregado anônimo do nicho.
  nicho text check (nicho in ('saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev')),
  formato text check (pg_catalog.char_length(formato) <= 40),
  padrao_id text check (pg_catalog.char_length(padrao_id) <= 80),
  constraint publicacao_metricas_uma_por_janela unique (publicacao_id, janela)
);
create index publicacao_metricas_workspace on public.publicacao_metricas (workspace_id, coletado_em desc);
create index publicacao_metricas_nicho on public.publicacao_metricas (nicho, coletado_em desc);
-- Fila da sincronização: publicações publicadas, pela data.
create index publicacoes_publicadas on public.publicacoes (publicado_em) where estado = 'publicado';

alter table public.publicacao_metricas enable row level security;
revoke all on public.publicacao_metricas from public, anon, authenticated;
grant select on public.publicacao_metricas to authenticated;
grant select on public.publicacao_metricas to service_role;
revoke insert, update, delete on public.publicacao_metricas from service_role;

create policy publicacao_metricas_owner on public.publicacao_metricas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = publicacao_metricas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava (ou refaz) a leitura de uma janela. Só para publicação publicada; o workspace vem dela. Devolve se gravou.
create function public.gravar_metricas_publicacao(p_publicacao_id uuid, p_janela text, p_dados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if coalesce(p_janela, '') not in ('24h', '72h', '7d') or p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
  then raise exception 'invalid metrics' using errcode = '22023'; end if;
  select workspace_id into v_ws from public.publicacoes where id = p_publicacao_id and estado = 'publicado';
  if v_ws is null then return false; end if;
  insert into public.publicacao_metricas as m(workspace_id, publicacao_id, janela, alcance, impressoes, visualizacoes, curtidas,
    comentarios, salvamentos, compartilhamentos, cliques_site, seguidores_ganhos, visitas_perfil, tempo_assistido_ms, miniatura,
    nicho, formato, padrao_id)
  values (v_ws, p_publicacao_id, p_janela, (p_dados->>'alcance')::integer, (p_dados->>'impressoes')::integer,
    (p_dados->>'visualizacoes')::integer, (p_dados->>'curtidas')::integer, (p_dados->>'comentarios')::integer,
    (p_dados->>'salvamentos')::integer, (p_dados->>'compartilhamentos')::integer, (p_dados->>'cliques_site')::integer,
    (p_dados->>'seguidores_ganhos')::integer, (p_dados->>'visitas_perfil')::integer, (p_dados->>'tempo_assistido_ms')::integer,
    nullif(p_dados->>'miniatura', ''), nullif(p_dados->>'nicho', ''), nullif(p_dados->>'formato', ''), nullif(p_dados->>'padrao_id', ''))
  on conflict (publicacao_id, janela) do update set
    coletado_em = pg_catalog.now(), alcance = excluded.alcance, impressoes = excluded.impressoes,
    visualizacoes = excluded.visualizacoes, curtidas = excluded.curtidas, comentarios = excluded.comentarios,
    salvamentos = excluded.salvamentos, compartilhamentos = excluded.compartilhamentos, cliques_site = excluded.cliques_site,
    seguidores_ganhos = excluded.seguidores_ganhos, visitas_perfil = excluded.visitas_perfil,
    tempo_assistido_ms = excluded.tempo_assistido_ms, miniatura = coalesce(excluded.miniatura, m.miniatura),
    nicho = coalesce(excluded.nicho, m.nicho), formato = coalesce(excluded.formato, m.formato),
    padrao_id = coalesce(excluded.padrao_id, m.padrao_id);
  return true;
end $$;
revoke all on function public.gravar_metricas_publicacao(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_metricas_publicacao(uuid, text, jsonb) to service_role;

-- Agregado anônimo do nicho: por formato e padrão, a taxa de (salvamentos + compartilhamentos) sobre o alcance na
-- leitura mais madura de cada post, só nos grupos com posts de 3 contas diferentes ou mais. Nenhum id sai daqui.
create function public.metricas_do_nicho(p_nicho text, p_dias integer) returns table (
  formato text, padrao_id text, posts integer, contas integer, taxa_salvar_compartilhar numeric, alcance_mediano numeric)
language sql security definer set search_path = '' stable as $$
  with ultima as (
    select distinct on (m.publicacao_id) m.workspace_id, m.formato, m.padrao_id, m.alcance, m.salvamentos, m.compartilhamentos
    from public.publicacao_metricas m
    where m.nicho = p_nicho and m.coletado_em >= pg_catalog.now() - pg_catalog.make_interval(days => least(greatest(coalesce(p_dias, 90), 7), 365))
      and m.alcance > 0
    order by m.publicacao_id, case m.janela when '7d' then 3 when '72h' then 2 else 1 end desc
  )
  select u.formato, u.padrao_id, pg_catalog.count(*)::integer, pg_catalog.count(distinct u.workspace_id)::integer,
    pg_catalog.round(pg_catalog.avg((coalesce(u.salvamentos, 0) + coalesce(u.compartilhamentos, 0))::numeric / u.alcance), 5),
    pg_catalog.percentile_cont(0.5) within group (order by u.alcance)::numeric
  from ultima u
  group by u.formato, u.padrao_id
  having pg_catalog.count(distinct u.workspace_id) >= 3
$$;
revoke all on function public.metricas_do_nicho(text, integer) from public, anon, authenticated;
grant execute on function public.metricas_do_nicho(text, integer) to service_role;
