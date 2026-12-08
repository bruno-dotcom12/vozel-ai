-- Desfazer uma decisão (Aprovar ou Recusar e depois desfazer, ou tirar o Aprovado no Calendário): a decisão do post
-- some da conta, em vez de ficar só apagada no navegador e voltar ao recarregar. Só aditiva. Mesmo padrão das tabelas
-- da conta: escrita só por RPC security definer executada pela service role no servidor, que revalida o dono.
-- A evidência que a decisão tinha dado às regras aprendidas sai junto (como quando uma recusa vira aprovação), para
-- uma decisão desfeita não ensinar nada.

create or replace function public.apagar_decisao_post(p_actor_user_id uuid, p_workspace_id uuid, p_tipo text, p_analise_id text,
  p_post_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_zeradas uuid[];
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  if coalesce(p_tipo, '') not in ('post', 'roteiro')
    or pg_catalog.char_length(coalesce(p_analise_id, '')) not between 1 and 80
    or pg_catalog.char_length(coalesce(p_post_id, '')) not between 1 and 80
  then raise exception 'invalid decision' using errcode = '22023'; end if;
  delete from public.decisoes_posts
    where workspace_id = p_workspace_id and tipo = p_tipo and analise_id = p_analise_id and post_id = p_post_id
    returning id into v_id;
  if v_id is null then return false; end if;
  -- Só as regras que esta decisão alimentou perdem a evidência; das que ficarem sem nenhuma, só essas somem.
  -- Dois comandos: num só, o delete não veria a linha atualizada pelo update do mesmo comando.
  with afetadas as (
    update public.regras_aprendidas set
      evidencias = pg_catalog.greatest(evidencias - 1, 0),
      peso = pg_catalog.greatest(peso - 1, 0),
      origem_ids = pg_catalog.array_remove(origem_ids, v_id),
      atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and v_id = any(origem_ids)
      returning id, evidencias
  ) select coalesce(pg_catalog.array_agg(id) filter (where evidencias = 0), '{}') into v_zeradas from afetadas;
  delete from public.regras_aprendidas where workspace_id = p_workspace_id and id = any(v_zeradas);
  return true;
end $$;
revoke all on function public.apagar_decisao_post(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.apagar_decisao_post(uuid, uuid, text, text, text) to service_role;
