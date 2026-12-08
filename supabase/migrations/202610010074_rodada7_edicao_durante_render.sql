-- Rodada 7, velocidade do vídeo (01/10): o MP4 é gerado sozinho assim que a edição fica pronta e de novo a cada
-- edição. Para o founder não esperar o render para mudar a edição, salvar_edicao_conta_video passa a aceitar a edição
-- durante "renderizando" (o estado continua "renderizando"; quando o render termina, o servidor vê que a versão mudou
-- e gera de novo). Parte da definição da 202610010060; só muda a lista de estados aceitos.

create or replace function public.salvar_edicao_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video_id uuid,
  p_edicao jsonb, p_versao_esperada integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_videos%rowtype; v_nova integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_video_id is null or p_versao_esperada is null or p_versao_esperada < 0
    or p_edicao is null or pg_catalog.jsonb_typeof(p_edicao) <> 'object'
    or pg_catalog.jsonb_typeof(p_edicao->'trechos') <> 'array'
    or pg_catalog.octet_length(p_edicao::text) > 200000
  then raise exception 'invalid video edit' using errcode = '22023'; end if;
  v_nova := p_versao_esperada + 1;
  update public.conta_videos set
    edicao = pg_catalog.jsonb_set(p_edicao, '{versao}', pg_catalog.to_jsonb(v_nova)),
    edicao_versao = v_nova,
    -- Edição nova depois do render: o MP4 ficou velho, o vídeo volta a "pronto" (o servidor já gera de novo).
    -- Durante o render, fica "renderizando": o render em andamento termina e recomeça com a edição atual.
    estado = case when estado in ('editando', 'renderizado') then 'pronto' else estado end,
    atualizado_em = pg_catalog.now()
    where id = p_video_id and workspace_id = p_workspace_id and edicao_versao = p_versao_esperada
      and estado in ('editando', 'pronto', 'renderizando', 'renderizado', 'erro')
    returning * into linha;
  if linha.id is null then
    if exists (select 1 from public.conta_videos where id = p_video_id and workspace_id = p_workspace_id)
    then return pg_catalog.jsonb_build_object('status', 'conflito'); end if;
    return pg_catalog.jsonb_build_object('status', 'missing');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'video', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.salvar_edicao_conta_video(uuid, uuid, uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.salvar_edicao_conta_video(uuid, uuid, uuid, jsonb, integer) to service_role;
