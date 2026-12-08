-- Rodada 7: limites próprios da entrevista em conversa (cada turno paga uma chamada curta ao Haiku) e do render do
-- vídeo (cada um ocupa a função com ffmpeg por até alguns minutos), sem gastar o "provider" da pauta.
-- Só aditiva: mesmo corpo da 202609300011, com "conversa" e "video_render" somadas à lista. Nenhuma ação existente muda.
create or replace function public.reserve_workspace_frequency(p_action text, p_identity_hash text,
  p_window_seconds integer, p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_count integer;
begin
  if p_action not in ('otp_send','otp_verify','checkout','provider','gravacao','entrevista','midia_envio','conversa','video_render')
    or p_identity_hash !~ '^[0-9a-f]{64}$'
    or p_window_seconds < 60 or p_window_seconds > 86400 or p_limit < 1 or p_limit > 100
  then raise exception 'invalid frequency input' using errcode = '22023'; end if;
  v_start := pg_catalog.to_timestamp(pg_catalog.floor(pg_catalog.date_part('epoch', pg_catalog.now()) / p_window_seconds) * p_window_seconds);
  insert into public.workspace_frequency(action,identity_hash,window_start,count)
    values(p_action,p_identity_hash,v_start,1)
    on conflict(action,identity_hash,window_start) do update set count = public.workspace_frequency.count + 1
    where public.workspace_frequency.count < p_limit
    returning count into v_count;
  return v_count is not null;
end $$;
revoke all on function public.reserve_workspace_frequency(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.reserve_workspace_frequency(text,text,integer,integer) to service_role;
