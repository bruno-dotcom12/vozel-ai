-- Rodada 12 (Lente): a revisão do vídeo gravado (src/lib/video/revisao.ts e revisao-servico.ts): as checagens em código
-- e o "o que regravar" da IA, guardados por vídeo para a tela "O que melhorar" (Vitral). Só aditiva: coluna anulável e
-- uma RPC de service role que revalida o dono, como as outras de conta_videos (202610010060).
alter table public.conta_videos add column if not exists revisao jsonb
  check (revisao is null or (pg_catalog.jsonb_typeof(revisao) = 'object' and pg_catalog.octet_length(revisao::text) <= 60000));

-- Grava a revisão. p_iniciar: só grava se ainda não há revisão, ou se a anterior está "analisando" há mais de 5 minutos
-- (o segundo plano morreu); assim duas consultas da tela ao mesmo tempo não disparam duas revisões. Sem p_iniciar,
-- grava por cima (o resultado do segundo plano).
create or replace function public.gravar_revisao_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video_id uuid,
  p_revisao jsonb, p_iniciar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_videos%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_video_id is null or p_revisao is null or pg_catalog.jsonb_typeof(p_revisao) <> 'object'
    or coalesce(p_revisao->>'estado', '') not in ('analisando', 'pronta', 'erro')
  then raise exception 'invalid video review' using errcode = '22023'; end if;
  update public.conta_videos set revisao = p_revisao
    where id = p_video_id and workspace_id = p_workspace_id
      and (not coalesce(p_iniciar, false) or revisao is null
        or (revisao->>'estado' = 'analisando'
          and coalesce((revisao->>'iniciada_em')::timestamptz, '-infinity'::timestamptz) < pg_catalog.now() - interval '5 minutes'))
    returning * into linha;
  if linha.id is null then
    if exists (select 1 from public.conta_videos where id = p_video_id and workspace_id = p_workspace_id)
    then return pg_catalog.jsonb_build_object('status', 'conflito'); end if;
    return pg_catalog.jsonb_build_object('status', 'missing');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok');
end $$;
revoke all on function public.gravar_revisao_conta_video(uuid, uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.gravar_revisao_conta_video(uuid, uuid, uuid, jsonb, boolean) to service_role;
