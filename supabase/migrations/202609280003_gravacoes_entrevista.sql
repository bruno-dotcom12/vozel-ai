-- Gravações de áudio do founder feitas no site e a entrevista da semana. Só aditiva.
-- Mesmo padrão da 202609280001 e 0002: o dono lê pelo RLS (auth.uid()); escrita só por RPC security definer
-- executada pela service role no servidor, que revalida o dono. Service role sem insert/update/delete direto.
-- O áudio fica no bucket privado "founders", caminho {workspace_id}/raw/{id}.{ext}; só a service role sobe e
-- gera link assinado curto para ouvir. Nada de URL pública.

-- Bucket privado. Até 10 MB por arquivo (a rota aceita 4 MB por causa do corpo da Vercel) e só áudio.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('founders', 'founders', false, 10485760,
  array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/wave'])
on conflict (id) do nothing;

-- Entrevista da semana. A tabela "entrevistas" do schema legado é outra coisa (validação com founders),
-- por isso o nome conta_entrevistas. Uma por workspace e semana (segunda-feira, horário de Brasília).
create table public.conta_entrevistas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  semana date not null check (extract(isodow from semana) = 1),
  -- [{id, texto, motivo}], de 1 a 5 perguntas.
  perguntas jsonb not null,
  -- {pergunta_id: {tipo: "gravacao" | "texto", gravacao_id?, texto?, em}}
  respostas jsonb not null default '{}'::jsonb,
  status text not null default 'aberta' check (status in ('aberta', 'respondida')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (workspace_id, semana),
  constraint conta_entrevistas_perguntas_lista check (
    pg_catalog.jsonb_typeof(perguntas) = 'array'
    and pg_catalog.jsonb_array_length(perguntas) between 1 and 5
    and pg_catalog.octet_length(perguntas::text) <= 8000),
  constraint conta_entrevistas_respostas_objeto check (
    pg_catalog.jsonb_typeof(respostas) = 'object' and pg_catalog.octet_length(respostas::text) <= 64000)
);

create index conta_entrevistas_recentes on public.conta_entrevistas (workspace_id, semana desc);

create table public.gravacoes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  audio_path text not null unique check (pg_catalog.char_length(audio_path) between 1 and 300),
  mime text not null check (mime in ('audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav')),
  bytes integer not null check (bytes between 1 and 10485760),
  duracao_s numeric(6, 1) check (duracao_s is null or duracao_s between 0 and 900),
  fonte text not null check (fonte in ('onboarding', 'fala', 'entrevista', 'manual')),
  perfil text check (perfil in ('founder', 'empresa')),
  pergunta text check (pg_catalog.char_length(pergunta) <= 1000),
  transcricao text check (pg_catalog.char_length(transcricao) <= 20000),
  modelo text check (pg_catalog.char_length(modelo) <= 100),
  status text not null default 'pendente' check (status in ('pendente', 'transcrita', 'erro')),
  erro text check (pg_catalog.char_length(erro) <= 500),
  entrevista_id uuid references public.conta_entrevistas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- O arquivo mora na pasta do próprio workspace.
  constraint gravacoes_caminho_do_workspace check (
    pg_catalog.starts_with(audio_path, workspace_id::text || '/raw/'))
);

create index gravacoes_workspace on public.gravacoes (workspace_id, criado_em desc);
create index gravacoes_entrevista on public.gravacoes (entrevista_id) where entrevista_id is not null;

alter table public.conta_entrevistas enable row level security;
alter table public.gravacoes enable row level security;

revoke all on public.conta_entrevistas, public.gravacoes from public, anon, authenticated;
grant select on public.conta_entrevistas, public.gravacoes to authenticated;
grant select on public.conta_entrevistas, public.gravacoes to service_role;
revoke insert, update, delete on public.conta_entrevistas, public.gravacoes from service_role;

create policy conta_entrevistas_owner on public.conta_entrevistas for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = conta_entrevistas.workspace_id and w.owner_user_id = (select auth.uid())));
create policy gravacoes_owner on public.gravacoes for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = gravacoes.workspace_id and w.owner_user_id = (select auth.uid())));

-- Registra uma gravação recém-subida, com status "pendente". O caminho tem de estar na pasta do workspace e a
-- entrevista, quando vem, tem de ser do mesmo workspace.
create function public.criar_gravacao(p_actor_user_id uuid, p_workspace_id uuid, p_gravacao jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.gravacoes%rowtype; v_entrevista uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_gravacao is null or pg_catalog.jsonb_typeof(p_gravacao) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_gravacao) k
      where k not in ('id', 'audio_path', 'mime', 'bytes', 'duracao_s', 'fonte', 'perfil', 'pergunta', 'entrevista_id'))
    or coalesce(p_gravacao->>'id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or not pg_catalog.starts_with(coalesce(p_gravacao->>'audio_path', ''), p_workspace_id::text || '/raw/' || (p_gravacao->>'id') || '.')
    or coalesce(p_gravacao->>'fonte', '') not in ('onboarding', 'fala', 'entrevista', 'manual')
    or (p_gravacao ? 'perfil' and pg_catalog.jsonb_typeof(p_gravacao->'perfil') <> 'null'
      and coalesce(p_gravacao->>'perfil', '') not in ('founder', 'empresa'))
    or pg_catalog.jsonb_typeof(p_gravacao->'bytes') <> 'number'
    or (p_gravacao ? 'entrevista_id' and pg_catalog.jsonb_typeof(p_gravacao->'entrevista_id') <> 'null'
      and coalesce(p_gravacao->>'entrevista_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  then raise exception 'invalid recording body' using errcode = '22023'; end if;
  v_entrevista := nullif(p_gravacao->>'entrevista_id', '')::uuid;
  if v_entrevista is not null and not exists
    (select 1 from public.conta_entrevistas where id = v_entrevista and workspace_id = p_workspace_id)
  then return pg_catalog.jsonb_build_object('status', 'entrevista_missing'); end if;
  insert into public.gravacoes(id, workspace_id, audio_path, mime, bytes, duracao_s, fonte, perfil, pergunta, entrevista_id)
    values ((p_gravacao->>'id')::uuid, p_workspace_id, p_gravacao->>'audio_path', p_gravacao->>'mime',
      (p_gravacao->>'bytes')::integer, nullif(p_gravacao->>'duracao_s', '')::numeric, p_gravacao->>'fonte',
      nullif(p_gravacao->>'perfil', ''), nullif(pg_catalog.btrim(coalesce(p_gravacao->>'pergunta', '')), ''), v_entrevista)
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'gravacao', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.criar_gravacao(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.criar_gravacao(uuid, uuid, jsonb) to service_role;

-- Resultado da transcrição: status (transcrita ou erro), texto, modelo, erro e duração medida pelo provedor.
-- Gravação já transcrita não volta para erro nem para pendente.
create function public.atualizar_gravacao(p_actor_user_id uuid, p_workspace_id uuid, p_gravacao_id uuid,
  p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.gravacoes%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_gravacao_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k where k not in ('status', 'transcricao', 'modelo', 'erro', 'duracao_s'))
    or coalesce(p_campos->>'status', '') not in ('transcrita', 'erro')
    or (p_campos->>'status' = 'transcrita' and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_campos->>'transcricao', ''))) = 0)
  then raise exception 'invalid recording update' using errcode = '22023'; end if;
  update public.gravacoes set
    status = p_campos->>'status',
    transcricao = case when p_campos ? 'transcricao' then nullif(p_campos->>'transcricao', '') else transcricao end,
    modelo = case when p_campos ? 'modelo' then nullif(p_campos->>'modelo', '') else modelo end,
    erro = case when p_campos->>'status' = 'transcrita' then null else nullif(p_campos->>'erro', '') end,
    duracao_s = case when p_campos ? 'duracao_s' and pg_catalog.jsonb_typeof(p_campos->'duracao_s') = 'number'
      then (p_campos->>'duracao_s')::numeric else duracao_s end,
    atualizado_em = pg_catalog.now()
    where id = p_gravacao_id and workspace_id = p_workspace_id
      and (status <> 'transcrita' or p_campos->>'status' = 'transcrita')
    returning * into linha;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'gravacao', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.atualizar_gravacao(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_gravacao(uuid, uuid, uuid, jsonb) to service_role;

-- Cria a entrevista da semana. Se outra requisição criou antes (duas abas), devolve a que já existe.
create function public.criar_conta_entrevista(p_actor_user_id uuid, p_workspace_id uuid, p_semana date,
  p_perguntas jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_entrevistas%rowtype; v_item jsonb; v_ids text[] := '{}'; v_criada boolean := false;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_semana is null or extract(isodow from p_semana) <> 1
    or p_perguntas is null or pg_catalog.jsonb_typeof(p_perguntas) <> 'array'
    or pg_catalog.jsonb_array_length(p_perguntas) not between 1 and 5
    or pg_catalog.octet_length(p_perguntas::text) > 8000
  then raise exception 'invalid interview body' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_perguntas) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or exists (select 1 from pg_catalog.jsonb_object_keys(v_item) k where k not in ('id', 'texto', 'motivo'))
      or coalesce(v_item->>'id', '') !~ '^[a-z0-9-]{1,40}$'
      or (v_item->>'id') = any(v_ids)
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_item->>'texto', ''))) not between 1 and 500
      or pg_catalog.char_length(coalesce(v_item->>'motivo', '')) > 300
    then raise exception 'invalid interview question' using errcode = '22023'; end if;
    v_ids := v_ids || (v_item->>'id');
  end loop;
  insert into public.conta_entrevistas(workspace_id, semana, perguntas) values (p_workspace_id, p_semana, p_perguntas)
    on conflict (workspace_id, semana) do nothing
    returning * into linha;
  if linha.id is null then
    select * into linha from public.conta_entrevistas where workspace_id = p_workspace_id and semana = p_semana;
  else
    v_criada := true;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'criada', v_criada, 'entrevista', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.criar_conta_entrevista(uuid, uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.criar_conta_entrevista(uuid, uuid, date, jsonb) to service_role;

-- Guarda a resposta de uma pergunta: uma gravação transcrita do workspace ou um texto. Quando todas as
-- perguntas têm resposta, a entrevista passa a "respondida". Responder de novo substitui a resposta.
create function public.responder_conta_entrevista(p_actor_user_id uuid, p_workspace_id uuid, p_entrevista_id uuid,
  p_pergunta_id text, p_resposta jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.conta_entrevistas%rowtype; v_resposta jsonb; v_gravacao uuid; v_respostas jsonb; v_todas boolean;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_entrevista_id is null or coalesce(p_pergunta_id, '') !~ '^[a-z0-9-]{1,40}$'
    or p_resposta is null or pg_catalog.jsonb_typeof(p_resposta) <> 'object'
    or coalesce(p_resposta->>'tipo', '') not in ('gravacao', 'texto')
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_resposta) k where k not in ('tipo', 'gravacao_id', 'texto'))
    or (p_resposta->>'tipo' = 'texto' and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_resposta->>'texto', ''))) not between 1 and 6000)
    or (p_resposta->>'tipo' = 'gravacao'
      and coalesce(p_resposta->>'gravacao_id', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
  then raise exception 'invalid interview answer' using errcode = '22023'; end if;
  select * into linha from public.conta_entrevistas where id = p_entrevista_id and workspace_id = p_workspace_id for update;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if not exists (select 1 from pg_catalog.jsonb_array_elements(linha.perguntas) q where q->>'id' = p_pergunta_id)
  then return pg_catalog.jsonb_build_object('status', 'pergunta_missing'); end if;
  if p_resposta->>'tipo' = 'gravacao' then
    v_gravacao := (p_resposta->>'gravacao_id')::uuid;
    if not exists (select 1 from public.gravacoes where id = v_gravacao and workspace_id = p_workspace_id and status = 'transcrita')
    then return pg_catalog.jsonb_build_object('status', 'gravacao_missing'); end if;
    v_resposta := pg_catalog.jsonb_build_object('tipo', 'gravacao', 'gravacao_id', v_gravacao, 'em', pg_catalog.now());
    update public.gravacoes set entrevista_id = linha.id, atualizado_em = pg_catalog.now()
      where id = v_gravacao and workspace_id = p_workspace_id and entrevista_id is null;
  else
    v_resposta := pg_catalog.jsonb_build_object('tipo', 'texto', 'texto', pg_catalog.btrim(p_resposta->>'texto'), 'em', pg_catalog.now());
  end if;
  v_respostas := linha.respostas || pg_catalog.jsonb_build_object(p_pergunta_id, v_resposta);
  v_todas := not exists (select 1 from pg_catalog.jsonb_array_elements(linha.perguntas) q where not (v_respostas ? (q->>'id')));
  update public.conta_entrevistas set respostas = v_respostas,
    status = case when v_todas then 'respondida' else 'aberta' end, atualizado_em = pg_catalog.now()
    where id = linha.id
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'entrevista', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.responder_conta_entrevista(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.responder_conta_entrevista(uuid, uuid, uuid, text, jsonb) to service_role;

-- Limite de frequência (202609260002) com duas ações novas: "gravacao" (cada áudio paga transcrição) e
-- "entrevista" (cada geração de perguntas paga o LLM). Mesmo corpo, só a lista de ações cresce.
create or replace function public.reserve_workspace_frequency(p_action text, p_identity_hash text,
  p_window_seconds integer, p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_start timestamptz; v_count integer;
begin
  if p_action not in ('otp_send','otp_verify','checkout','provider','gravacao','entrevista') or p_identity_hash !~ '^[0-9a-f]{64}$'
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
