-- Rodada 7: vídeos que o founder envia da galeria. Só aditiva. Mesmo padrão da 202609280003 e 202609300010: o dono
-- lê pelo RLS (auth.uid()); escrita só por RPC security definer executada pela service role no servidor, que
-- revalida o dono. Service role sem insert/update/delete direto.
-- O arquivo NÃO fica no Supabase (plano Free, 50 MB por arquivo): o original e o MP4 final moram no Cloudflare R2,
-- em videos/{workspace_id}/{id}/original.{ext} e videos/{workspace_id}/{id}/final.mp4. Aqui ficam só os metadados, a
-- transcrição com tempo por palavra e o contrato da edição (src/lib/video/contrato.ts).

create table public.conta_videos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  r2_key text not null unique check (pg_catalog.char_length(r2_key) between 1 and 300),
  nome text not null check (pg_catalog.char_length(nome) between 1 and 200),
  tipo text not null check (tipo in ('video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm', 'video/3gpp')),
  -- Até 500 MB.
  bytes bigint not null check (bytes between 1 and 524288000),
  duracao_s numeric(7, 2) check (duracao_s is null or duracao_s between 0 and 900),
  largura integer check (largura is null or largura between 1 and 8192),
  altura integer check (altura is null or altura between 1 and 8192),
  estado text not null default 'enviando'
    check (estado in ('enviando', 'transcrevendo', 'editando', 'pronto', 'renderizando', 'renderizado', 'erro')),
  erro text check (pg_catalog.char_length(erro) <= 300),
  -- Id do envio em partes no R2, enquanto estado = 'enviando'.
  upload_id text check (pg_catalog.char_length(upload_id) <= 1024),
  roteiro_id text check (pg_catalog.char_length(roteiro_id) <= 80),
  post_id text check (pg_catalog.char_length(post_id) <= 80),
  -- Transcricao do contrato: {provedor, idioma, palavras: [{texto, ini_ms, fim_ms, confianca?}], texto}.
  transcricao jsonb,
  -- EdicaoVideo do contrato. edicao_versao acompanha edicao.versao (0 = ainda sem edição).
  edicao jsonb,
  edicao_versao integer not null default 0 check (edicao_versao >= 0),
  mp4_key text check (pg_catalog.char_length(mp4_key) <= 300),
  -- Custo e tempo de cada etapa: {transcricao: {provedor, usd, ms}, render: {ms}...}.
  custos jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint conta_videos_chave_do_workspace check (
    pg_catalog.starts_with(r2_key, 'videos/' || workspace_id::text || '/' || id::text || '/')),
  constraint conta_videos_mp4_do_workspace check (
    mp4_key is null or pg_catalog.starts_with(mp4_key, 'videos/' || workspace_id::text || '/' || id::text || '/')),
  constraint conta_videos_transcricao_objeto check (
    transcricao is null or (pg_catalog.jsonb_typeof(transcricao) = 'object' and pg_catalog.octet_length(transcricao::text) <= 600000)),
  constraint conta_videos_edicao_objeto check (
    edicao is null or (pg_catalog.jsonb_typeof(edicao) = 'object' and pg_catalog.octet_length(edicao::text) <= 200000)),
  constraint conta_videos_custos_objeto check (
    pg_catalog.jsonb_typeof(custos) = 'object' and pg_catalog.octet_length(custos::text) <= 4000)
);

create index conta_videos_workspace on public.conta_videos (workspace_id, criado_em desc);

alter table public.conta_videos enable row level security;
revoke all on public.conta_videos from public, anon, authenticated;
grant select on public.conta_videos to authenticated;
grant select on public.conta_videos to service_role;
revoke insert, update, delete on public.conta_videos from service_role;

create policy conta_videos_owner on public.conta_videos for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = conta_videos.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra um vídeo que começou a subir para o R2 (estado "enviando"). Teto de 20 envios por 24 h e 300 vídeos
-- guardados por workspace (cada um paga transcrição e render).
create function public.criar_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_videos%rowtype; v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_video is null or pg_catalog.jsonb_typeof(p_video) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_video) k
      where k not in ('id', 'r2_key', 'nome', 'tipo', 'bytes', 'duracao_s', 'largura', 'altura', 'upload_id', 'roteiro_id', 'post_id'))
    or coalesce(p_video->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(p_video->>'r2_key', '') !~ ('^videos/' || p_workspace_id::text || '/' || (p_video->>'id') || '/original\.(mp4|mov|m4v|webm|3gp)$')
    or pg_catalog.jsonb_typeof(p_video->'bytes') <> 'number'
    or coalesce(p_video->>'upload_id', '') = ''
    or (p_video ? 'duracao_s' and pg_catalog.jsonb_typeof(p_video->'duracao_s') not in ('number', 'null'))
    or (p_video ? 'largura' and pg_catalog.jsonb_typeof(p_video->'largura') not in ('number', 'null'))
    or (p_video ? 'altura' and pg_catalog.jsonb_typeof(p_video->'altura') not in ('number', 'null'))
  then raise exception 'invalid video body' using errcode = '22023'; end if;
  if (select pg_catalog.count(*) from public.conta_videos where workspace_id = p_workspace_id) >= 300
    or (select pg_catalog.count(*) from public.conta_videos where workspace_id = p_workspace_id
          and criado_em > pg_catalog.now() - interval '24 hours') >= 20
  then return pg_catalog.jsonb_build_object('status', 'limite'); end if;
  v_id := (p_video->>'id')::uuid;
  insert into public.conta_videos(id, workspace_id, r2_key, nome, tipo, bytes, duracao_s, largura, altura, upload_id, roteiro_id, post_id)
    values (v_id, p_workspace_id, p_video->>'r2_key', pg_catalog.btrim(p_video->>'nome'), p_video->>'tipo',
      (p_video->>'bytes')::bigint, nullif(p_video->>'duracao_s', '')::numeric, nullif(p_video->>'largura', '')::integer,
      nullif(p_video->>'altura', '')::integer, p_video->>'upload_id', nullif(p_video->>'roteiro_id', ''), nullif(p_video->>'post_id', ''))
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'video', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.criar_conta_video(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_conta_video(uuid, uuid, jsonb) to service_role;

-- Muda o estado e grava o resultado de uma etapa. p_de: só muda se o estado atual for um desses (evita que dois
-- "pronto" disparem duas transcrições); null aceita qualquer um. Chaves de p_campos: estado (obrigatória), erro,
-- transcricao, duracao_s, largura, altura, mp4_key, upload_id (null limpa) e custos (soma às que já existem).
create function public.atualizar_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video_id uuid,
  p_campos jsonb, p_de text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_videos%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_video_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('estado', 'erro', 'transcricao', 'duracao_s', 'largura', 'altura', 'mp4_key', 'upload_id', 'custos'))
    or coalesce(p_campos->>'estado', '') not in ('enviando', 'transcrevendo', 'editando', 'pronto', 'renderizando', 'renderizado', 'erro')
    or (p_campos ? 'transcricao' and pg_catalog.jsonb_typeof(p_campos->'transcricao') not in ('object', 'null'))
    or (p_campos ? 'custos' and pg_catalog.jsonb_typeof(p_campos->'custos') <> 'object')
    or (p_campos ? 'duracao_s' and pg_catalog.jsonb_typeof(p_campos->'duracao_s') not in ('number', 'null'))
    or (p_campos ? 'largura' and pg_catalog.jsonb_typeof(p_campos->'largura') not in ('number', 'null'))
    or (p_campos ? 'altura' and pg_catalog.jsonb_typeof(p_campos->'altura') not in ('number', 'null'))
  then raise exception 'invalid video update' using errcode = '22023'; end if;
  update public.conta_videos set
    estado = p_campos->>'estado',
    erro = case when p_campos->>'estado' = 'erro' then nullif(pg_catalog.left(coalesce(p_campos->>'erro', ''), 300), '') else null end,
    transcricao = case when p_campos ? 'transcricao' then nullif(p_campos->'transcricao', 'null'::jsonb) else transcricao end,
    duracao_s = case when p_campos ? 'duracao_s' then nullif(p_campos->>'duracao_s', '')::numeric else duracao_s end,
    largura = case when p_campos ? 'largura' then nullif(p_campos->>'largura', '')::integer else largura end,
    altura = case when p_campos ? 'altura' then nullif(p_campos->>'altura', '')::integer else altura end,
    mp4_key = case when p_campos ? 'mp4_key' then nullif(p_campos->>'mp4_key', '') else mp4_key end,
    upload_id = case when p_campos ? 'upload_id' then nullif(p_campos->>'upload_id', '') else upload_id end,
    custos = case when p_campos ? 'custos' then custos || (p_campos->'custos') else custos end,
    atualizado_em = pg_catalog.now()
    where id = p_video_id and workspace_id = p_workspace_id and (p_de is null or estado = any(p_de))
    returning * into linha;
  if linha.id is null then
    if exists (select 1 from public.conta_videos where id = p_video_id and workspace_id = p_workspace_id)
    then return pg_catalog.jsonb_build_object('status', 'conflito'); end if;
    return pg_catalog.jsonb_build_object('status', 'missing');
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'video', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.atualizar_conta_video(uuid, uuid, uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.atualizar_conta_video(uuid, uuid, uuid, jsonb, text[]) to service_role;

-- Grava a edição se a versão esperada for a atual (senão "conflito": outra aba ou a edição automática mexeu).
-- A versão nova é a esperada + 1 e fica também dentro do JSON. A primeira edição (esperada 0), feita pela edição
-- automática, leva o vídeo de "editando" para "pronto"; uma edição depois do render também volta para "pronto" (o MP4
-- não vale mais). Não grava com o vídeo enviando, transcrevendo ou renderizando.
create function public.salvar_edicao_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video_id uuid,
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
    -- Edição nova depois do render: o MP4 ficou velho, o vídeo volta a "pronto" (precisa gerar de novo).
    estado = case when estado in ('editando', 'renderizado') then 'pronto' else estado end,
    atualizado_em = pg_catalog.now()
    where id = p_video_id and workspace_id = p_workspace_id and edicao_versao = p_versao_esperada
      and estado in ('editando', 'pronto', 'renderizado', 'erro')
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

-- Apaga a linha e devolve as chaves e o envio em aberto, para o servidor limpar o R2.
create function public.apagar_conta_video(p_actor_user_id uuid, p_workspace_id uuid, p_video_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_videos%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  delete from public.conta_videos where id = p_video_id and workspace_id = p_workspace_id returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'r2_key', linha.r2_key, 'upload_id', linha.upload_id, 'mp4_key', linha.mp4_key);
end $$;
revoke all on function public.apagar_conta_video(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_conta_video(uuid, uuid, uuid) to service_role;

-- Entrevista em conversa: o estado da conversa (turnos, tema atual, aprofundamentos, material e medidor) mora junto
-- da entrevista da semana. Uma conversa por entrevista. `versao` sobe a cada turno: dois envios da mesma resposta
-- (duas abas, clique duplo) não viram dois turnos.
create table public.conta_conversas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  entrevista_id uuid not null unique references public.conta_entrevistas(id) on delete cascade,
  estado jsonb not null,
  versao integer not null default 1 check (versao >= 1),
  encerrada boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint conta_conversas_estado_objeto check (
    pg_catalog.jsonb_typeof(estado) = 'object' and pg_catalog.octet_length(estado::text) <= 120000)
);

create index conta_conversas_workspace on public.conta_conversas (workspace_id, atualizado_em desc);

alter table public.conta_conversas enable row level security;
revoke all on public.conta_conversas from public, anon, authenticated;
grant select on public.conta_conversas to authenticated;
grant select on public.conta_conversas to service_role;
revoke insert, update, delete on public.conta_conversas from service_role;

create policy conta_conversas_owner on public.conta_conversas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = conta_conversas.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava o turno. p_versao_esperada 0 cria a conversa (a entrevista tem de ser do workspace); maior que 0 atualiza
-- só se a versão atual for essa. Senão "conflito" (quem chamou relê e devolve o estado atual).
create function public.salvar_conta_conversa(p_actor_user_id uuid, p_workspace_id uuid, p_entrevista_id uuid,
  p_estado jsonb, p_encerrada boolean, p_versao_esperada integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_conversas%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_entrevista_id is null or p_versao_esperada is null or p_versao_esperada < 0
    or p_estado is null or pg_catalog.jsonb_typeof(p_estado) <> 'object' or pg_catalog.octet_length(p_estado::text) > 120000
  then raise exception 'invalid conversation' using errcode = '22023'; end if;
  if not exists (select 1 from public.conta_entrevistas where id = p_entrevista_id and workspace_id = p_workspace_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_versao_esperada = 0 then
    insert into public.conta_conversas(workspace_id, entrevista_id, estado, encerrada)
      values (p_workspace_id, p_entrevista_id, p_estado, coalesce(p_encerrada, false))
      on conflict (entrevista_id) do nothing
      returning * into linha;
  else
    update public.conta_conversas set estado = p_estado, encerrada = coalesce(p_encerrada, encerrada),
      versao = versao + 1, atualizado_em = pg_catalog.now()
      where entrevista_id = p_entrevista_id and workspace_id = p_workspace_id and versao = p_versao_esperada
      returning * into linha;
  end if;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'conflito'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'conversa', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.salvar_conta_conversa(uuid, uuid, uuid, jsonb, boolean, integer) from public, anon, authenticated;
grant execute on function public.salvar_conta_conversa(uuid, uuid, uuid, jsonb, boolean, integer) to service_role;
