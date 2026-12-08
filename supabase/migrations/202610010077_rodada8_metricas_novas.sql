-- Rodada 8 (onda D, mínimo): métricas novas do Instagram pela Zernio e a contagem de comentários do LinkedIn pessoal.
-- Só aditiva; aplicada pelo Maestro.
-- 1) publicacao_metricas ganha skip_rate (0 a 1: quem pulou nos 3 primeiros segundos), o tempo total assistido (com
--    replays), reposts e a duração do vídeo (para a retenção aproximada = tempo médio assistido / duração). A leitura de
--    24 h do Instagram é "parcial" (a Meta pode levar até 48 h): isso é calculado na leitura, sem coluna.
-- 2) gravar_metricas_publicacao reescrita a partir da definição da 202609300052 (a última; a 202610010059 só trocou o
--    check do nicho), com os campos novos.
-- 3) LinkedIn pessoal não dá o texto dos comentários por API: o cron lê a contagem e avisa quando sobe. A última
--    contagem vista fica na publicação (comentarios_vistos), gravada por marcar_comentarios_vistos (cron, sem dono, como
--    gravar_metricas_publicacao: o workspace vem da própria publicação).

alter table public.publicacao_metricas add column skip_rate numeric(5, 4) check (skip_rate between 0 and 1);
alter table public.publicacao_metricas add column tempo_total_assistido_ms bigint check (tempo_total_assistido_ms >= 0);
alter table public.publicacao_metricas add column reposts integer check (reposts >= 0);
alter table public.publicacao_metricas add column duracao_video_s integer check (duracao_video_s between 1 and 7200);

alter table public.publicacoes add column comentarios_vistos integer check (comentarios_vistos >= 0);
alter table public.publicacoes add column comentarios_vistos_em timestamptz;

create or replace function public.gravar_metricas_publicacao(p_publicacao_id uuid, p_janela text, p_dados jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if coalesce(p_janela, '') not in ('24h', '72h', '7d') or p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
  then raise exception 'invalid metrics' using errcode = '22023'; end if;
  select workspace_id into v_ws from public.publicacoes where id = p_publicacao_id and estado = 'publicado';
  if v_ws is null then return false; end if;
  insert into public.publicacao_metricas as m(workspace_id, publicacao_id, janela, alcance, impressoes, visualizacoes, curtidas,
    comentarios, salvamentos, compartilhamentos, cliques_site, seguidores_ganhos, visitas_perfil, tempo_assistido_ms, miniatura,
    nicho, formato, padrao_id, skip_rate, tempo_total_assistido_ms, reposts, duracao_video_s)
  values (v_ws, p_publicacao_id, p_janela, (p_dados->>'alcance')::integer, (p_dados->>'impressoes')::integer,
    (p_dados->>'visualizacoes')::integer, (p_dados->>'curtidas')::integer, (p_dados->>'comentarios')::integer,
    (p_dados->>'salvamentos')::integer, (p_dados->>'compartilhamentos')::integer, (p_dados->>'cliques_site')::integer,
    (p_dados->>'seguidores_ganhos')::integer, (p_dados->>'visitas_perfil')::integer, (p_dados->>'tempo_assistido_ms')::integer,
    nullif(p_dados->>'miniatura', ''), nullif(p_dados->>'nicho', ''), nullif(p_dados->>'formato', ''), nullif(p_dados->>'padrao_id', ''),
    (p_dados->>'skip_rate')::numeric, (p_dados->>'tempo_total_assistido_ms')::bigint, (p_dados->>'reposts')::integer,
    (p_dados->>'duracao_video_s')::integer)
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
    duracao_video_s = coalesce(excluded.duracao_video_s, m.duracao_video_s);
  return true;
end $$;
revoke all on function public.gravar_metricas_publicacao(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_metricas_publicacao(uuid, text, jsonb) to service_role;

-- Grava a contagem de comentários vista agora numa publicação publicada e devolve a anterior (null na primeira vez ou
-- quando a publicação não está publicada). Quem chama compara e avisa o founder se subiu.
create function public.marcar_comentarios_vistos(p_publicacao_id uuid, p_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_antes integer; v_ws uuid;
begin
  if p_total is null or p_total < 0 then raise exception 'invalid count' using errcode = '22023'; end if;
  select workspace_id, comentarios_vistos into v_ws, v_antes from public.publicacoes
    where id = p_publicacao_id and estado = 'publicado' for update;
  if v_ws is null then return null; end if;
  update public.publicacoes set comentarios_vistos = p_total, comentarios_vistos_em = pg_catalog.now() where id = p_publicacao_id;
  return pg_catalog.jsonb_build_object('workspace_id', v_ws, 'antes', v_antes);
end $$;
revoke all on function public.marcar_comentarios_vistos(uuid, integer) from public, anon, authenticated;
grant execute on function public.marcar_comentarios_vistos(uuid, integer) to service_role;
