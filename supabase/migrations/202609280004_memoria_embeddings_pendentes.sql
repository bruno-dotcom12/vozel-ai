-- Reparo dos embeddings da memória: item gravado sem vetor (limite de taxa do provedor, rede fora) ganha o
-- embedding depois, em lote. Só aditiva. Mesmo padrão da 202609280002: RPC security definer executada pela
-- service role no servidor, que revalida o dono. Só preenche embedding que ainda está nulo: nunca troca um vetor
-- que já existe (o de uma edição, por exemplo) e duas chamadas ao mesmo tempo não brigam.

-- p_itens: [{id, embedding: [1024 números]}]. Devolve quantos itens ganharam embedding.
create function public.gravar_embeddings_memoria(p_actor_user_id uuid, p_workspace_id uuid, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_n integer; v_total integer := 0;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array'
    or pg_catalog.jsonb_array_length(p_itens) > 60
    or pg_catalog.octet_length(p_itens::text) > 1600000
  then raise exception 'invalid embeddings body' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item->>'id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or coalesce(pg_catalog.jsonb_typeof(v_item->'embedding'), 'null') <> 'array'
    then raise exception 'invalid embeddings item' using errcode = '22023'; end if;
    -- O cast para vector(1024) recusa dimensão errada.
    update public.memoria_itens set embedding = (v_item->>'embedding')::extensions.vector(1024)
      where id = (v_item->>'id')::uuid and workspace_id = p_workspace_id and embedding is null;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'atualizados', v_total);
end $$;
revoke all on function public.gravar_embeddings_memoria(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_embeddings_memoria(uuid, uuid, jsonb) to service_role;
