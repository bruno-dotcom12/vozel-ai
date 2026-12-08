-- Memória do founder: itens atômicos (história, opinião, prova...) com as palavras dele, ligados ao workspace,
-- e os sinais de estilo por perfil. Só aditiva. A memória só cresce: nada aqui apaga item sozinho.
-- Mesmo padrão da 202609280001: o dono lê pelo RLS (auth.uid()); escrita e busca só por RPC security definer
-- executada pela service role no servidor, que revalida o dono. Service role sem insert/update/delete direto.

create extension if not exists vector with schema extensions;

create table public.memoria_itens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  perfil text not null check (perfil in ('founder', 'empresa')),
  tipo text not null check (tipo in ('historia', 'opiniao', 'prova', 'cliente', 'objecao', 'frase', 'bastidor', 'dado')),
  texto text not null check (pg_catalog.char_length(pg_catalog.btrim(texto)) between 1 and 400),
  texto_original text check (pg_catalog.char_length(texto_original) <= 1000),
  -- Dedupe: o mesmo texto (sem diferença de caixa e espaços) entra uma vez por workspace.
  texto_hash text generated always as (
    pg_catalog.md5(pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.btrim(texto), '\s+', ' ', 'g')))) stored,
  fonte text not null check (fonte in ('onboarding', 'fala', 'material', 'whatsapp_audio', 'whatsapp_texto', 'entrevista', 'site', 'manual')),
  fonte_id text check (pg_catalog.char_length(fonte_id) between 1 and 200),
  embedding extensions.vector(1024),
  usado_em_posts integer not null default 0 check (usado_em_posts >= 0),
  ultimo_uso timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint memoria_itens_texto_unico unique (workspace_id, texto_hash)
);

create index memoria_itens_workspace on public.memoria_itens (workspace_id, perfil, ativo);
-- A busca do motor combina similaridade com uso e varre só os itens de um workspace (centenas); o índice
-- serve às buscas por vizinho mais próximo quando a memória crescer.
create index memoria_itens_embedding on public.memoria_itens using hnsw (embedding extensions.vector_cosine_ops);

-- Textos já processados pelo extrator (hash estável do texto): salvar o mesmo contexto de novo não paga outra extração.
create table public.memoria_fontes (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fonte_id text not null check (pg_catalog.char_length(fonte_id) between 1 and 200),
  fonte text not null check (fonte in ('onboarding', 'fala', 'material', 'whatsapp_audio', 'whatsapp_texto', 'entrevista', 'site', 'manual')),
  itens integer not null default 0 check (itens >= 0),
  processado_em timestamptz not null default now(),
  primary key (workspace_id, fonte_id)
);

create table public.memoria_estilo (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  perfil text not null check (perfil in ('founder', 'empresa')),
  dados jsonb not null,
  versao integer not null default 1 check (versao > 0),
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, perfil),
  constraint memoria_estilo_dados_objeto check (
    pg_catalog.jsonb_typeof(dados) = 'object' and pg_catalog.octet_length(dados::text) <= 20000)
);

alter table public.memoria_itens enable row level security;
alter table public.memoria_fontes enable row level security;
alter table public.memoria_estilo enable row level security;

revoke all on public.memoria_itens, public.memoria_fontes, public.memoria_estilo from public, anon, authenticated;
grant select on public.memoria_itens, public.memoria_fontes, public.memoria_estilo to authenticated;
grant select on public.memoria_itens, public.memoria_fontes, public.memoria_estilo to service_role;
revoke insert, update, delete on public.memoria_itens, public.memoria_fontes, public.memoria_estilo from service_role;

create policy memoria_itens_owner on public.memoria_itens for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = memoria_itens.workspace_id and w.owner_user_id = (select auth.uid())));
create policy memoria_fontes_owner on public.memoria_fontes for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = memoria_fontes.workspace_id and w.owner_user_id = (select auth.uid())));
create policy memoria_estilo_owner on public.memoria_estilo for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = memoria_estilo.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava um lote de itens de uma fonte. Texto repetido no workspace é ignorado (dedupe pelo hash).
-- Com p_fonte_id, registra a fonte como processada mesmo quando nenhum item novo entrou.
create function public.inserir_memoria_itens(p_actor_user_id uuid, p_workspace_id uuid,
  p_fonte text, p_fonte_id text, p_itens jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_item jsonb; v_id uuid; v_ids uuid[] := '{}'; v_emb extensions.vector(1024); v_total integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_fonte is null or p_fonte not in ('onboarding', 'fala', 'material', 'whatsapp_audio', 'whatsapp_texto', 'entrevista', 'site', 'manual')
    or (p_fonte_id is not null and pg_catalog.char_length(p_fonte_id) not between 1 and 200)
    or p_itens is null or pg_catalog.jsonb_typeof(p_itens) <> 'array'
    or pg_catalog.jsonb_array_length(p_itens) > 30
    or pg_catalog.octet_length(p_itens::text) > 800000
  then raise exception 'invalid memory body' using errcode = '22023'; end if;
  for v_item in select value from pg_catalog.jsonb_array_elements(p_itens) loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or coalesce(v_item->>'perfil', '') not in ('founder', 'empresa')
      or coalesce(v_item->>'tipo', '') not in ('historia', 'opiniao', 'prova', 'cliente', 'objecao', 'frase', 'bastidor', 'dado')
      or pg_catalog.char_length(pg_catalog.btrim(coalesce(v_item->>'texto', ''))) not between 1 and 400
      or pg_catalog.char_length(coalesce(v_item->>'texto_original', '')) > 1000
      or coalesce(pg_catalog.jsonb_typeof(v_item->'embedding'), 'null') not in ('array', 'null')
    then raise exception 'invalid memory item' using errcode = '22023'; end if;
    v_emb := case when pg_catalog.jsonb_typeof(v_item->'embedding') = 'array'
      then (v_item->>'embedding')::extensions.vector(1024) else null end;
    v_id := null;
    insert into public.memoria_itens(workspace_id, perfil, tipo, texto, texto_original, fonte, fonte_id, embedding)
      values (p_workspace_id, v_item->>'perfil', v_item->>'tipo', pg_catalog.btrim(v_item->>'texto'),
        nullif(v_item->>'texto_original', ''), p_fonte, p_fonte_id, v_emb)
      on conflict (workspace_id, texto_hash) do nothing
      returning id into v_id;
    if v_id is not null then v_ids := v_ids || v_id; end if;
  end loop;
  v_total := coalesce(pg_catalog.array_length(v_ids, 1), 0);
  if p_fonte_id is not null then
    insert into public.memoria_fontes(workspace_id, fonte_id, fonte, itens) values (p_workspace_id, p_fonte_id, p_fonte, v_total)
      on conflict (workspace_id, fonte_id) do update
        set itens = public.memoria_fontes.itens + excluded.itens, processado_em = pg_catalog.now();
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'inseridos', v_total, 'ids', pg_catalog.to_jsonb(v_ids));
end $$;
revoke all on function public.inserir_memoria_itens(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.inserir_memoria_itens(uuid, uuid, text, text, jsonb) to service_role;

-- Edita texto, tipo ou ativo de um item do dono. Texto novo troca o embedding (p_embedding em texto '[...]', ou nulo).
create function public.editar_memoria_item(p_actor_user_id uuid, p_workspace_id uuid, p_item_id uuid,
  p_campos jsonb, p_embedding text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.memoria_itens%rowtype; v_texto boolean;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_item_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k where k not in ('texto', 'tipo', 'ativo'))
    or (p_campos ? 'texto' and pg_catalog.char_length(pg_catalog.btrim(coalesce(p_campos->>'texto', ''))) not between 1 and 400)
    or (p_campos ? 'tipo' and coalesce(p_campos->>'tipo', '') not in ('historia', 'opiniao', 'prova', 'cliente', 'objecao', 'frase', 'bastidor', 'dado'))
    or (p_campos ? 'ativo' and pg_catalog.jsonb_typeof(p_campos->'ativo') <> 'boolean')
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid memory edit' using errcode = '22023'; end if;
  v_texto := p_campos ? 'texto';
  begin
    update public.memoria_itens set
      texto = case when v_texto then pg_catalog.btrim(p_campos->>'texto') else texto end,
      embedding = case when v_texto then p_embedding::extensions.vector(1024) else embedding end,
      tipo = coalesce(p_campos->>'tipo', tipo),
      ativo = case when p_campos ? 'ativo' then (p_campos->>'ativo')::boolean else ativo end,
      atualizado_em = pg_catalog.now()
      where id = p_item_id and workspace_id = p_workspace_id
      returning * into linha;
  exception when unique_violation then
    return pg_catalog.jsonb_build_object('status', 'duplicado');
  end;
  if linha.id is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'item', pg_catalog.to_jsonb(linha) - 'embedding' - 'texto_hash');
end $$;
revoke all on function public.editar_memoria_item(uuid, uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.editar_memoria_item(uuid, uuid, uuid, jsonb, text) to service_role;

-- Apaga de vez um item do dono (o founder pediu). Devolve se apagou.
create function public.apagar_memoria_item(p_actor_user_id uuid, p_workspace_id uuid, p_item_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return false; end if;
  delete from public.memoria_itens where id = p_item_id and workspace_id = p_workspace_id returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.apagar_memoria_item(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.apagar_memoria_item(uuid, uuid, uuid) to service_role;

-- Estilo por perfil com controle otimista: versão esperada 0 cria; N atualiza só se a atual for N.
create function public.salvar_memoria_estilo(p_actor_user_id uuid, p_workspace_id uuid, p_perfil text,
  p_versao_esperada integer, p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nova_versao integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_perfil is null or p_perfil not in ('founder', 'empresa')
    or p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object'
    or pg_catalog.octet_length(p_dados::text) > 20000
    or p_versao_esperada is null or p_versao_esperada < 0
  then raise exception 'invalid style body' using errcode = '22023'; end if;
  if p_versao_esperada = 0 then
    insert into public.memoria_estilo(workspace_id, perfil, dados, versao) values (p_workspace_id, p_perfil, p_dados, 1)
      on conflict (workspace_id, perfil) do nothing
      returning versao into nova_versao;
  else
    update public.memoria_estilo set dados = p_dados, versao = versao + 1, atualizado_em = pg_catalog.now()
      where workspace_id = p_workspace_id and perfil = p_perfil and versao = p_versao_esperada
      returning versao into nova_versao;
  end if;
  if nova_versao is null then return pg_catalog.jsonb_build_object('status', 'conflict'); end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'versao', nova_versao);
end $$;
revoke all on function public.salvar_memoria_estilo(uuid, uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.salvar_memoria_estilo(uuid, uuid, text, integer, jsonb) to service_role;

-- Itens ativos para o motor. Com embedding de consulta (texto '[...]'), a nota junta similaridade (70%) com
-- "menos usado" (30%) e tira 0,15 de quem foi usado nos últimos 7 dias; item sem embedding vale similaridade 0,35.
-- Sem embedding: menos usado primeiro, depois o que nunca foi usado ou foi usado há mais tempo, depois o mais novo.
create function public.buscar_memoria(p_actor_user_id uuid, p_workspace_id uuid, p_embedding text,
  p_perfil text, p_limite integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_q extensions.vector(1024); v_limite integer; resultado jsonb;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if (p_perfil is not null and p_perfil not in ('founder', 'empresa'))
    or (p_embedding is not null and pg_catalog.char_length(p_embedding) > 40000)
  then raise exception 'invalid memory search' using errcode = '22023'; end if;
  v_q := case when p_embedding is null then null else p_embedding::extensions.vector(1024) end;
  v_limite := least(greatest(coalesce(p_limite, 20), 1), 60);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r) - 'ordem' order by r.ordem), '[]'::jsonb) into resultado
  from (
    select s.id, s.perfil, s.tipo, s.texto, s.fonte, s.usado_em_posts, s.ultimo_uso, s.similaridade,
      pg_catalog.row_number() over (order by s.pontuacao desc, s.ultimo_uso asc nulls first, s.criado_em desc) as ordem
    from (
      select i.id, i.perfil, i.tipo, i.texto, i.fonte, i.usado_em_posts, i.ultimo_uso, i.criado_em,
        case when v_q is null or i.embedding is null then null
          else 1 - (i.embedding operator(extensions.<=>) v_q) end as similaridade,
        (case when v_q is null then 0
          when i.embedding is null then 0.35
          else 1 - (i.embedding operator(extensions.<=>) v_q) end) * 0.7
          + 0.3 / (1 + i.usado_em_posts)
          - case when i.ultimo_uso > pg_catalog.now() - interval '7 days' then 0.15 else 0 end as pontuacao
      from public.memoria_itens i
      where i.workspace_id = p_workspace_id and i.ativo and (p_perfil is null or i.perfil = p_perfil)
    ) s
    order by ordem
    limit v_limite
  ) r;
  return pg_catalog.jsonb_build_object('status', 'ok', 'itens', resultado);
end $$;
revoke all on function public.buscar_memoria(uuid, uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.buscar_memoria(uuid, uuid, text, text, integer) to service_role;

-- Marca como usados os itens que entraram em posts gerados. Devolve quantos marcou.
create function public.marcar_memoria_usada(p_actor_user_id uuid, p_workspace_id uuid, p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return 0; end if;
  if p_ids is null or coalesce(pg_catalog.array_length(p_ids, 1), 0) > 60
  then raise exception 'invalid memory ids' using errcode = '22023'; end if;
  update public.memoria_itens set usado_em_posts = usado_em_posts + 1, ultimo_uso = pg_catalog.now()
    where workspace_id = p_workspace_id and id = any(p_ids);
  get diagnostics v_total = row_count;
  return v_total;
end $$;
revoke all on function public.marcar_memoria_usada(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.marcar_memoria_usada(uuid, uuid, uuid[]) to service_role;
