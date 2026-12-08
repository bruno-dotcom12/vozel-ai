-- Rodada 4, Frente B: a mesma foto em outro tamanho ou formato (reduzida no navegador, PNG que virou JPEG) não vira
-- mídia nova. Só aditiva: coluna dhash (hash perceptual de 64 bits, 16 hex), criar_midia passa a aceitar o campo e uma
-- RPC nova preenche o dhash das mídias antigas (só onde está nulo). A comparação por distância é feita no servidor.

alter table public.midias add column dhash text check (dhash ~ '^[0-9a-f]{16}$');

-- Mesmo corpo da 202609300010, com "dhash" entre as chaves aceitas.
create or replace function public.criar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.midias%rowtype; v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_midia is null or pg_catalog.jsonb_typeof(p_midia) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_midia) k
      where k not in ('id', 'origem', 'caminho', 'url_origem', 'largura', 'altura', 'bytes', 'sha256', 'dhash'))
    or coalesce(p_midia->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(p_midia->>'caminho', '') <> 'midias/' || p_workspace_id::text || '/' || (p_midia->>'id') || '.jpg'
    or coalesce(p_midia->>'origem', '') not in ('upload', 'site', 'instagram')
    or coalesce(p_midia->>'sha256', '') !~ '^[0-9a-f]{64}$'
    or (p_midia ? 'dhash' and pg_catalog.jsonb_typeof(p_midia->'dhash') <> 'null'
      and coalesce(p_midia->>'dhash', '') !~ '^[0-9a-f]{16}$')
    or pg_catalog.jsonb_typeof(p_midia->'largura') <> 'number'
    or pg_catalog.jsonb_typeof(p_midia->'altura') <> 'number'
    or pg_catalog.jsonb_typeof(p_midia->'bytes') <> 'number'
    or pg_catalog.char_length(coalesce(p_midia->>'url_origem', '')) > 2048
  then raise exception 'invalid media body' using errcode = '22023'; end if;
  select * into linha from public.midias where workspace_id = p_workspace_id and sha256 = p_midia->>'sha256';
  if linha.id is not null then
    return pg_catalog.jsonb_build_object('status', 'ok', 'repetida', true, 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
  end if;
  if (select pg_catalog.count(*) from public.midias where workspace_id = p_workspace_id) >= 500
    or (select pg_catalog.count(*) from public.midias where workspace_id = p_workspace_id
          and criado_em > pg_catalog.now() - interval '1 hour') >= 60
  then return pg_catalog.jsonb_build_object('status', 'limite'); end if;
  insert into public.midias(id, workspace_id, origem, caminho, url_origem, largura, altura, bytes, sha256, dhash)
    values ((p_midia->>'id')::uuid, p_workspace_id, p_midia->>'origem', p_midia->>'caminho',
      nullif(p_midia->>'url_origem', ''), (p_midia->>'largura')::integer, (p_midia->>'altura')::integer,
      (p_midia->>'bytes')::integer, p_midia->>'sha256', nullif(p_midia->>'dhash', ''))
    on conflict (workspace_id, sha256) do nothing
    returning id into v_id;
  select * into linha from public.midias where workspace_id = p_workspace_id and sha256 = p_midia->>'sha256';
  return pg_catalog.jsonb_build_object('status', 'ok', 'repetida', v_id is null, 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
end $$;
revoke all on function public.criar_midia(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_midia(uuid, uuid, jsonb) to service_role;

-- Preenche o dhash de mídias antigas do dono: p_itens [{id, dhash}]. Só onde ainda está nulo. Devolve quantas gravou.
create function public.gravar_dhash_midias(p_actor_user_id uuid, p_workspace_id uuid, p_itens jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_n integer; v_total integer := 0;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 0; end if;
  if p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array' or pg_catalog.jsonb_array_length(p_itens) > 100
  then raise exception 'invalid dhash body' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(v_item->>'dhash', '') !~ '^[0-9a-f]{16}$'
    then raise exception 'invalid dhash item' using errcode = '22023'; end if;
    update public.midias set dhash = v_item->>'dhash'
      where id = (v_item->>'id')::uuid and workspace_id = p_workspace_id and dhash is null;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end $$;
revoke all on function public.gravar_dhash_midias(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_dhash_midias(uuid, uuid, jsonb) to service_role;
