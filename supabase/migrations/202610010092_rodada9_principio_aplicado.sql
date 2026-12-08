-- Rodada 9 (item 6, aprendizado): o princípio do cânone que o motor aplicou em cada post e roteiro
-- (principio_aplicado, o id de data/conhecimento/canone.json) fica junto da decisão do founder e das métricas da Zernio,
-- para medir aprovação e desempenho por princípio. Só aditiva; aplicada pelo Maestro.
-- 1) decisoes_posts.principio_aplicado: coluna gerada a partir do post da decisão (o que o founder viu), só com id em
--    formato de id do cânone. Decisão antiga fica com null e fora da conta, sem erro. Nenhuma RPC muda.
-- 2) publicacao_metricas.principio_aplicado: gravado pelo cron com os números, como o padrao_id (o post vem da pauta,
--    no servidor). gravar_metricas_publicacao reescrita a partir da definição da 202610010077 (a última).

alter table public.decisoes_posts add column principio_aplicado text generated always as (
  case when pg_catalog.char_length(post->>'principio_aplicado') between 1 and 80
    and (post->>'principio_aplicado') ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  then post->>'principio_aplicado' end
) stored;
create index decisoes_posts_principio on public.decisoes_posts (workspace_id, principio_aplicado) where principio_aplicado is not null;

alter table public.publicacao_metricas add column principio_aplicado text
  check (pg_catalog.char_length(principio_aplicado) between 1 and 80 and principio_aplicado ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
create index publicacao_metricas_principio on public.publicacao_metricas (principio_aplicado, coletado_em desc) where principio_aplicado is not null;

create or replace function public.gravar_metricas_publicacao(p_publicacao_id uuid, p_janela text, p_dados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid; v_principio text;
begin
  if coalesce(p_janela, '') not in ('24h', '72h', '7d') or p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
  then raise exception 'invalid metrics' using errcode = '22023'; end if;
  select workspace_id into v_ws from public.publicacoes where id = p_publicacao_id and estado = 'publicado';
  if v_ws is null then return false; end if;
  -- Id fora do formato vira null (não derruba a gravação dos números).
  v_principio := case when pg_catalog.char_length(p_dados->>'principio_aplicado') between 1 and 80
    and (p_dados->>'principio_aplicado') ~ '^[a-z0-9]+(-[a-z0-9]+)*$' then p_dados->>'principio_aplicado' end;
  insert into public.publicacao_metricas as m(workspace_id, publicacao_id, janela, alcance, impressoes, visualizacoes, curtidas,
    comentarios, salvamentos, compartilhamentos, cliques_site, seguidores_ganhos, visitas_perfil, tempo_assistido_ms, miniatura,
    nicho, formato, padrao_id, skip_rate, tempo_total_assistido_ms, reposts, duracao_video_s, principio_aplicado)
  values (v_ws, p_publicacao_id, p_janela, (p_dados->>'alcance')::integer, (p_dados->>'impressoes')::integer,
    (p_dados->>'visualizacoes')::integer, (p_dados->>'curtidas')::integer, (p_dados->>'comentarios')::integer,
    (p_dados->>'salvamentos')::integer, (p_dados->>'compartilhamentos')::integer, (p_dados->>'cliques_site')::integer,
    (p_dados->>'seguidores_ganhos')::integer, (p_dados->>'visitas_perfil')::integer, (p_dados->>'tempo_assistido_ms')::integer,
    nullif(p_dados->>'miniatura', ''), nullif(p_dados->>'nicho', ''), nullif(p_dados->>'formato', ''), nullif(p_dados->>'padrao_id', ''),
    (p_dados->>'skip_rate')::numeric, (p_dados->>'tempo_total_assistido_ms')::bigint, (p_dados->>'reposts')::integer,
    (p_dados->>'duracao_video_s')::integer, v_principio)
  on conflict (publicacao_id, janela) do update set
    coletado_em = pg_catalog.now(), alcance = excluded.alcance, impressoes = excluded.impressoes,
    visualizacoes = excluded.visualizacoes, curtidas = excluded.curtidas, comentarios = excluded.comentarios,
    salvamentos = excluded.salvamentos, compartilhamentos = excluded.compartilhamentos, cliques_site = excluded.cliques_site,
    seguidores_ganhos = excluded.seguidores_ganhos, visitas_perfil = excluded.visitas_perfil,
    tempo_assistido_ms = excluded.tempo_assistido_ms, miniatura = coalesce(excluded.miniatura, m.miniatura),
    nicho = coalesce(excluded.nicho, m.nicho), formato = coalesce(excluded.formato, m.formato),
    padrao_id = coalesce(excluded.padrao_id, m.padrao_id), skip_rate = coalesce(excluded.skip_rate, m.skip_rate),
    tempo_total_assistido_ms = coalesce(excluded.tempo_total_assistido_ms, m.tempo_total_assistido_ms),
    reposts = coalesce(excluded.reposts, m.reposts),
    duracao_video_s = coalesce(excluded.duracao_video_s, m.duracao_video_s),
    principio_aplicado = coalesce(excluded.principio_aplicado, m.principio_aplicado);
  return true;
end $$;
revoke all on function public.gravar_metricas_publicacao(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_metricas_publicacao(uuid, text, jsonb) to service_role;
