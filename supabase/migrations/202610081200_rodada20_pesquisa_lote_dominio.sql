-- Rodada 20: cache de pesquisa separado por domínio, para a troca de marca não reutilizar fatos antigos.
-- A migração é aditiva e deve ser aplicada pelo fluxo normal de migrações; não a aplicar durante a auditoria.

alter table public.pesquisa_lote add column dominio text;

-- Versão nova para manter a assinatura da RPC já publicada até todos os ambientes receberem a coluna.
create function public.guardar_pesquisa_lote_v2(p_actor_user_id uuid, p_workspace_id uuid, p_dominio text, p_feita_em timestamptz, p_status text, p_fatos jsonb, p_buscas integer, p_custo_usd numeric) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 'missing'; end if;
  if p_dominio is null or length(trim(p_dominio)) = 0 or length(p_dominio) > 253
    or p_status is null or p_status not in ('ok', 'vazia', 'falhou') or p_fatos is null or jsonb_typeof(p_fatos) <> 'array'
  then raise exception 'invalid research' using errcode = '22023'; end if;
  insert into public.pesquisa_lote(workspace_id, dominio, feita_em, status, fatos, buscas, custo_usd, atualizado_em)
    values (p_workspace_id, lower(trim(p_dominio)), p_feita_em, p_status, p_fatos, greatest(0, least(20, coalesce(p_buscas, 0))), greatest(0, coalesce(p_custo_usd, 0)), now())
    on conflict (workspace_id) do update set
      dominio = excluded.dominio, feita_em = excluded.feita_em, status = excluded.status, fatos = excluded.fatos,
      buscas = excluded.buscas, custo_usd = excluded.custo_usd, atualizado_em = now();
  return 'ok';
end $$;
revoke all on function public.guardar_pesquisa_lote_v2(uuid, uuid, text, timestamptz, text, jsonb, integer, numeric) from public, anon, authenticated;
grant execute on function public.guardar_pesquisa_lote_v2(uuid, uuid, text, timestamptz, text, jsonb, integer, numeric) to service_role;
