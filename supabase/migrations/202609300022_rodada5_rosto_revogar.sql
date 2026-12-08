-- Rodada 5, Frente B5: ao revogar o consentimento, as fotos criadas com IA já aprovadas (mídias "gerada_ia") deixam de
-- entrar em posts: ficam marcadas "nao_usar" (sem apagar; a tela oferece apagar), e o motor não as usa nem sugere.
-- Mesmo corpo da 202609300021, com a marcação na mesma transação. Devolve também quantas foram marcadas.
create or replace function public.revogar_consentimento_rosto(p_actor_user_id uuid, p_workspace_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caminhos text[]; v_n integer; v_marcadas integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  update public.rosto_consentimentos set revogado_em = pg_catalog.now()
    where workspace_id = p_workspace_id and revogado_em is null;
  with apagadas as (
    delete from public.rosto_geradas where workspace_id = p_workspace_id and estado <> 'aprovada' returning caminho
  ) select coalesce(pg_catalog.array_agg(caminho) filter (where caminho is not null), '{}'), pg_catalog.count(*)::integer
    into v_caminhos, v_n from apagadas;
  update public.rosto_geradas set referencias = '{}', atualizado_em = pg_catalog.now() where workspace_id = p_workspace_id;
  update public.midias set marcacao = 'nao_usar', atualizado_em = pg_catalog.now()
    where workspace_id = p_workspace_id and origem = 'gerada_ia' and marcacao is distinct from 'nao_usar';
  get diagnostics v_marcadas = row_count;
  return pg_catalog.jsonb_build_object('status', 'ok', 'caminhos', pg_catalog.to_jsonb(v_caminhos),
    'apagadas', v_n, 'marcadas_nao_usar', v_marcadas);
end $$;
revoke all on function public.revogar_consentimento_rosto(uuid, uuid) from public, anon, authenticated;
grant execute on function public.revogar_consentimento_rosto(uuid, uuid) to service_role;
