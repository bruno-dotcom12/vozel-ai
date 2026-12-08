-- Rodada 4, Frente B: biblioteca de mídias da conta (fotos do founder, da equipe, do site e do Instagram).
-- Só aditiva. Mesmo padrão da 202609280002 e 0003: o dono lê pelo RLS (auth.uid()); escrita só por RPC security
-- definer executada pela service role no servidor, que revalida o dono. Service role sem insert/update/delete direto.
-- O arquivo fica no bucket privado "founders", em midias/{workspace_id}/{id}.jpg (sempre JPEG, lado maior até 2048);
-- o envio direto do navegador (arquivo cru até 15 MB) passa por midias/{workspace_id}/envio/{id} e é apagado depois
-- da conversão. Nada de URL pública: a tela recebe link assinado curto.

-- O bucket "founders" nasceu só para áudio (202609280003): passa a aceitar imagem e arquivo cru de até 16 MB.
-- Soma à lista que já existe, sem tirar nada.
update storage.buckets
  set allowed_mime_types = (
        select pg_catalog.array_agg(distinct t)
        from pg_catalog.unnest(coalesce(allowed_mime_types, '{}'::text[])
          || array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']) as t),
      file_size_limit = greatest(coalesce(file_size_limit, 0), 16777216)
  where id = 'founders';

create table public.midias (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  origem text not null check (origem in ('upload', 'site', 'instagram')),
  caminho text not null unique check (pg_catalog.char_length(caminho) between 1 and 300),
  url_origem text check (pg_catalog.char_length(url_origem) <= 2048),
  largura integer not null check (largura between 1 and 10000),
  altura integer not null check (altura between 1 and 10000),
  bytes integer not null check (bytes between 1 and 16777216),
  -- Mesmo arquivo (depois de convertido) entra uma vez por workspace.
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'pendente' check (status in ('pendente', 'analisada', 'erro')),
  erro text check (pg_catalog.char_length(erro) <= 200),
  -- Leitura da IA (src/lib/midias/contrato.ts, analiseMidiaSchema): pessoas, rosto, foco, serve_para, qualidade...
  analise jsonb,
  modelo text check (pg_catalog.char_length(modelo) <= 100),
  -- Embedding da descrição (mesmo provedor e dimensão da memória).
  embedding extensions.vector(1024),
  -- Correção da pessoa: "sou eu", "é da equipe", "não usar". Vale mais que a leitura da IA.
  marcacao text check (marcacao in ('founder', 'equipe', 'nao_usar')),
  usada_em integer not null default 0 check (usada_em >= 0),
  ultimo_uso timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint midias_sha_unico unique (workspace_id, sha256),
  constraint midias_caminho_do_workspace check (
    pg_catalog.starts_with(caminho, 'midias/' || workspace_id::text || '/')),
  constraint midias_analise_objeto check (
    analise is null or (pg_catalog.jsonb_typeof(analise) = 'object' and pg_catalog.octet_length(analise::text) <= 8000))
);

create index midias_workspace on public.midias (workspace_id, criado_em desc);
create index midias_url_origem on public.midias (workspace_id, url_origem) where url_origem is not null;

alter table public.midias enable row level security;
revoke all on public.midias from public, anon, authenticated;
grant select on public.midias to authenticated;
grant select on public.midias to service_role;
revoke insert, update, delete on public.midias from service_role;

create policy midias_owner on public.midias for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = midias.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra uma mídia já guardada no bucket. Mesmo sha256 no workspace: devolve a que existe com repetida = true
-- (quem chamou apaga o arquivo novo). Teto de 60 por hora e 500 no total por workspace (cada uma paga a análise).
create function public.criar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.midias%rowtype; v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_midia is null or pg_catalog.jsonb_typeof(p_midia) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_midia) k
      where k not in ('id', 'origem', 'caminho', 'url_origem', 'largura', 'altura', 'bytes', 'sha256'))
    or coalesce(p_midia->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(p_midia->>'caminho', '') <> 'midias/' || p_workspace_id::text || '/' || (p_midia->>'id') || '.jpg'
    or coalesce(p_midia->>'origem', '') not in ('upload', 'site', 'instagram')
    or coalesce(p_midia->>'sha256', '') !~ '^[0-9a-f]{64}$'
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
  insert into public.midias(id, workspace_id, origem, caminho, url_origem, largura, altura, bytes, sha256)
    values ((p_midia->>'id')::uuid, p_workspace_id, p_midia->>'origem', p_midia->>'caminho',
      nullif(p_midia->>'url_origem', ''), (p_midia->>'largura')::integer, (p_midia->>'altura')::integer,
      (p_midia->>'bytes')::integer, p_midia->>'sha256')
    on conflict (workspace_id, sha256) do nothing
    returning id into v_id;
  -- Outra requisição gravou o mesmo arquivo entre a leitura e o insert.
  select * into linha from public.midias where workspace_id = p_workspace_id and sha256 = p_midia->>'sha256';
  return pg_catalog.jsonb_build_object('status', 'ok', 'repetida', v_id is null, 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
end $$;
revoke all on function public.criar_midia(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_midia(uuid, uuid, jsonb) to service_role;

-- Resultado da análise: status (analisada ou erro), leitura, modelo, erro, embedding (texto '[...]') e, quando a
-- análise recortou a interface do celular de uma captura de tela, a largura e a altura novas.
create function public.atualizar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia_id uuid,
  p_campos jsonb, p_embedding text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.midias%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_midia_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('status', 'analise', 'modelo', 'erro', 'largura', 'altura', 'bytes'))
    or coalesce(p_campos->>'status', '') not in ('analisada', 'erro')
    or (p_campos->>'status' = 'analisada' and coalesce(pg_catalog.jsonb_typeof(p_campos->'analise'), '') <> 'object')
    or (p_campos ? 'largura' and pg_catalog.jsonb_typeof(p_campos->'largura') <> 'number')
    or (p_campos ? 'altura' and pg_catalog.jsonb_typeof(p_campos->'altura') <> 'number')
    or (p_campos ? 'bytes' and pg_catalog.jsonb_typeof(p_campos->'bytes') <> 'number')
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid media update' using errcode = '22023'; end if;
  update public.midias set
    status = p_campos->>'status',
    analise = case when p_campos ? 'analise' then p_campos->'analise' else analise end,
    modelo = case when p_campos ? 'modelo' then nullif(p_campos->>'modelo', '') else modelo end,
    erro = case when p_campos->>'status' = 'analisada' then null else nullif(p_campos->>'erro', '') end,
    embedding = case when p_embedding is not null then p_embedding::extensions.vector(1024) else embedding end,
    largura = coalesce((p_campos->>'largura')::integer, largura),
    altura = coalesce((p_campos->>'altura')::integer, altura),
    bytes = coalesce((p_campos->>'bytes')::integer, bytes),
    atualizado_em = pg_catalog.now()
    where id = p_midia_id and workspace_id = p_workspace_id
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
end $$;
revoke all on function public.atualizar_midia(uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.atualizar_midia(uuid, uuid, uuid, jsonb, text) to service_role;

-- A pessoa corrige a mídia: "founder" (sou eu), "equipe", "nao_usar" ou null (tira a marcação).
create function public.marcar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia_id uuid, p_marcacao text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.midias%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_midia_id is null or (p_marcacao is not null and p_marcacao not in ('founder', 'equipe', 'nao_usar'))
  then raise exception 'invalid media mark' using errcode = '22023'; end if;
  update public.midias set marcacao = p_marcacao, atualizado_em = pg_catalog.now()
    where id = p_midia_id and workspace_id = p_workspace_id
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'midia', pg_catalog.to_jsonb(linha) - 'embedding');
end $$;
revoke all on function public.marcar_midia(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.marcar_midia(uuid, uuid, uuid, text) to service_role;

-- Apaga a linha de uma mídia do dono e devolve o caminho do arquivo, para o servidor apagar do bucket.
create function public.apagar_midia(p_actor_user_id uuid, p_workspace_id uuid, p_midia_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_caminho text;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  delete from public.midias where id = p_midia_id and workspace_id = p_workspace_id returning caminho into v_caminho;
  if v_caminho is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'caminho', v_caminho);
end $$;
revoke all on function public.apagar_midia(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_midia(uuid, uuid, uuid) to service_role;

-- Similaridade de cosseno entre cada consulta (um vetor por post do lote, ou um só para a tela ordenar) e cada
-- mídia analisada do workspace com embedding. p_embeddings é um array JSON de vetores; devolve
-- {itens: [[{id, similaridade}...] por consulta]}. Até 12 consultas; quem chama aplica as regras de escolha.
create function public.similaridade_midias_lote(p_actor_user_id uuid, p_workspace_id uuid, p_embeddings jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q extensions.vector(1024); v_item jsonb; v_lista jsonb := '[]'::jsonb; v_uma jsonb;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_embeddings is null or pg_catalog.jsonb_typeof(p_embeddings) <> 'array'
    or pg_catalog.jsonb_array_length(p_embeddings) > 12
    or pg_catalog.octet_length(p_embeddings::text) > 400000
  then raise exception 'invalid media batch search' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_embeddings) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'array' then raise exception 'invalid media batch item' using errcode = '22023'; end if;
    v_q := (v_item::text)::extensions.vector(1024);
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', m.id,
        'similaridade', 1 - (m.embedding operator(extensions.<=>) v_q))), '[]'::jsonb)
      into v_uma
      from public.midias m
      where m.workspace_id = p_workspace_id and m.status = 'analisada' and m.embedding is not null;
    v_lista := v_lista || pg_catalog.jsonb_build_array(v_uma);
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'itens', v_lista);
end $$;
revoke all on function public.similaridade_midias_lote(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.similaridade_midias_lote(uuid, uuid, jsonb) to service_role;

-- Marca como usadas as mídias que entraram em posts gerados. Devolve quantas marcou.
create function public.marcar_midias_usadas(p_actor_user_id uuid, p_workspace_id uuid, p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 0; end if;
  if p_ids is null or coalesce(pg_catalog.array_length(p_ids, 1), 0) > 30
  then raise exception 'invalid media ids' using errcode = '22023'; end if;
  update public.midias set usada_em = usada_em + 1, ultimo_uso = pg_catalog.now()
    where workspace_id = p_workspace_id and id = any(p_ids);
  get diagnostics v_total = row_count;
  return v_total;
end $$;
revoke all on function public.marcar_midias_usadas(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.marcar_midias_usadas(uuid, uuid, uuid[]) to service_role;
