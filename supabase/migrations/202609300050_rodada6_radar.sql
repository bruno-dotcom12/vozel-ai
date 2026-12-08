-- Rodada 6, parte 1: radar do nicho. Perfis de referência por nicho, os posts deles lidos por uma fonte trocável
-- (a Business Discovery da Meta, em nome de uma conta profissional nossa, ou a fonte simulada dos testes) e o registro
-- de cada coleta. Só aditiva (o check de virais.nicho só ganha os 3 nichos que faltavam).
-- Nada de cliente aqui: são contas públicas de referência. Nunca guardamos a mídia: números, legenda, link e os
-- endereços da Meta (que expiram em dias) só para a análise logo depois da leitura.
-- Leitura só pelo servidor (service role); escrita só por RPC security definer executada pela service role (cron,
-- admin e a sugestão do founder, que passa só o @ e o nicho).

-- A base curada no banco aceitava só 5 dos 8 nichos.
alter table public.virais drop constraint if exists virais_nicho_check;
alter table public.virais add constraint virais_nicho_check
  check (nicho in ('saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev'));

create table public.nicho_perfis (
  id uuid primary key default gen_random_uuid(),
  nicho text not null check (nicho in ('saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev')),
  rede text not null default 'instagram' check (rede in ('instagram', 'linkedin', 'x', 'facebook')),
  usuario text not null check (usuario ~ '^[a-z0-9._]{1,30}$'),
  nome text check (pg_catalog.char_length(nome) <= 200),
  origem text not null check (origem in ('curadoria', 'concorrente', 'admirado', 'autor_base', 'descoberto')),
  status text not null default 'ativo' check (status in ('ativo', 'sugerido', 'recusado', 'pausado')),
  pais text check (pais ~ '^[A-Z]{2}$'),
  tipo text check (tipo in ('criador', 'empresa', 'midia')),
  -- Por que o perfil está no radar (curadoria) ou quantos founders sugeriram (admirado); sem identificar ninguém.
  por_que text check (pg_catalog.char_length(por_que) <= 400),
  sugestoes integer not null default 0 check (sugestoes >= 0),
  ig_id text check (pg_catalog.char_length(ig_id) <= 60),
  seguidores integer check (seguidores >= 0),
  -- Normal do perfil: medianas dos últimos posts lidos (curtidas + comentários; visualizações dos vídeos).
  mediana_engajamento numeric check (mediana_engajamento >= 0),
  mediana_visualizacoes numeric check (mediana_visualizacoes >= 0),
  posts_lidos integer not null default 0 check (posts_lidos >= 0),
  ultima_coleta timestamptz,
  ultimo_erro text check (pg_catalog.char_length(ultimo_erro) <= 300),
  falhas_seguidas integer not null default 0 check (falhas_seguidas >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint nicho_perfis_unico unique (nicho, rede, usuario)
);
create index nicho_perfis_fila on public.nicho_perfis (status, ultima_coleta nulls first);
create index nicho_perfis_nicho on public.nicho_perfis (nicho, status);

create table public.nicho_posts (
  -- Id na rede (Instagram media id); a fonte simulada usa "sim-...".
  id text primary key check (pg_catalog.char_length(id) between 1 and 120),
  fonte text not null check (fonte in ('meta-business-discovery', 'simulada')),
  perfil_id uuid not null references public.nicho_perfis(id) on delete cascade,
  nicho text not null check (nicho in ('saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev')),
  rede text not null default 'instagram' check (rede in ('instagram', 'linkedin', 'x', 'facebook')),
  usuario text not null check (pg_catalog.char_length(usuario) between 1 and 30),
  media_type text check (media_type in ('IMAGE', 'VIDEO', 'CAROUSEL_ALBUM')),
  media_product_type text check (pg_catalog.char_length(media_product_type) <= 30),
  legenda text not null default '' check (pg_catalog.char_length(legenda) <= 2400),
  permalink text check (pg_catalog.char_length(permalink) <= 500),
  media_url text check (pg_catalog.char_length(media_url) <= 2000),
  thumbnail_url text check (pg_catalog.char_length(thumbnail_url) <= 2000),
  filhos_urls jsonb not null default '[]' check (pg_catalog.jsonb_typeof(filhos_urls) = 'array' and pg_catalog.jsonb_array_length(filhos_urls) <= 3),
  publicado_em timestamptz,
  curtidas integer check (curtidas >= 0),
  comentarios integer check (comentarios >= 0),
  visualizacoes integer check (visualizacoes >= 0),
  engajamento integer check (engajamento >= 0),
  seguidores_na_leitura integer check (seguidores_na_leitura >= 0),
  multiplo numeric check (multiplo >= 0),
  viral boolean not null default false,
  -- Primeira leitura em que o post passou a contar como viral ("virais da semana" no admin).
  viral_desde timestamptz,
  idioma text check (idioma in ('pt', 'en', 'es', 'outro')),
  lido_em timestamptz not null default now(),
  primeiro_visto_em timestamptz not null default now()
);
create index nicho_posts_virais on public.nicho_posts (nicho, viral, publicado_em desc);
create index nicho_posts_multiplo on public.nicho_posts (nicho, multiplo desc nulls last);
create index nicho_posts_perfil on public.nicho_posts (perfil_id, publicado_em desc);
create index nicho_posts_idioma on public.nicho_posts (nicho, idioma);
create index nicho_posts_viral_desde on public.nicho_posts (viral_desde desc) where viral;

create table public.radar_coletas (
  id uuid primary key default gen_random_uuid(),
  fonte text not null check (fonte in ('meta-business-discovery', 'simulada')),
  iniciado_em timestamptz not null default now(),
  terminado_em timestamptz,
  -- Nichos tocados nesta execução (uma execução lê perfis de vários nichos, os mais atrasados primeiro).
  nichos text[] not null default '{}',
  perfis_lidos integer not null default 0 check (perfis_lidos >= 0),
  chamadas integer not null default 0 check (chamadas >= 0),
  posts_novos integer not null default 0 check (posts_novos >= 0),
  virais_novos integer not null default 0 check (virais_novos >= 0),
  falhas integer not null default 0 check (falhas >= 0),
  analisados integer not null default 0 check (analisados >= 0),
  custo_usd numeric not null default 0 check (custo_usd >= 0),
  erro text check (pg_catalog.char_length(erro) <= 500)
);
create index radar_coletas_recentes on public.radar_coletas (iniciado_em desc);

alter table public.nicho_perfis enable row level security;
alter table public.nicho_posts enable row level security;
alter table public.radar_coletas enable row level security;
revoke all on public.nicho_perfis, public.nicho_posts, public.radar_coletas from public, anon, authenticated;
grant select on public.nicho_perfis, public.nicho_posts, public.radar_coletas to service_role;
revoke insert, update, delete on public.nicho_perfis, public.nicho_posts, public.radar_coletas from service_role;

-- Cria ou atualiza um perfil de referência (curadoria, admin). Não rebaixa um perfil já ativo para sugerido.
-- p_dados: { nicho, rede?, usuario, nome?, origem, status?, pais?, tipo?, por_que? }. Devolve a linha.
create function public.radar_salvar_perfil(p_dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_perfis%rowtype;
begin
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object' then raise exception 'invalid profile' using errcode = '22023'; end if;
  insert into public.nicho_perfis as p(nicho, rede, usuario, nome, origem, status, pais, tipo, por_que)
    values (p_dados->>'nicho', coalesce(p_dados->>'rede', 'instagram'), pg_catalog.lower(p_dados->>'usuario'),
      nullif(p_dados->>'nome', ''), p_dados->>'origem', coalesce(p_dados->>'status', 'ativo'),
      nullif(pg_catalog.upper(p_dados->>'pais'), ''), nullif(p_dados->>'tipo', ''), nullif(p_dados->>'por_que', ''))
    on conflict (nicho, rede, usuario) do update set
      nome = coalesce(excluded.nome, p.nome),
      pais = coalesce(excluded.pais, p.pais),
      tipo = coalesce(excluded.tipo, p.tipo),
      por_que = coalesce(excluded.por_que, p.por_que),
      status = case when p.status = 'ativo' and excluded.status = 'sugerido' then p.status else excluded.status end,
      atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.radar_salvar_perfil(jsonb) from public, anon, authenticated;
grant execute on function public.radar_salvar_perfil(jsonb) to service_role;

-- Um founder disse que admira este perfil: entra como sugerido (origem admirado) até o time conferir. Já existente:
-- só conta mais uma sugestão (recusado continua recusado). Não guarda quem sugeriu.
create function public.radar_sugerir_perfil(p_nicho text, p_usuario text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_perfis%rowtype;
begin
  insert into public.nicho_perfis as p(nicho, rede, usuario, origem, status, sugestoes)
    values (p_nicho, 'instagram', pg_catalog.lower(p_usuario), 'admirado', 'sugerido', 1)
    on conflict (nicho, rede, usuario) do update set sugestoes = p.sugestoes + 1, atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.radar_sugerir_perfil(text, text) from public, anon, authenticated;
grant execute on function public.radar_sugerir_perfil(text, text) to service_role;

-- Aprovar, recusar, pausar ou reativar um perfil (admin).
create function public.radar_status_perfil(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if coalesce(p_status, '') not in ('ativo', 'sugerido', 'recusado', 'pausado') then raise exception 'invalid status' using errcode = '22023'; end if;
  update public.nicho_perfis set status = p_status, falhas_seguidas = case when p_status = 'ativo' then 0 else falhas_seguidas end,
    atualizado_em = pg_catalog.now() where id = p_id returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.radar_status_perfil(uuid, text) from public, anon, authenticated;
grant execute on function public.radar_status_perfil(uuid, text) to service_role;

-- Grava a leitura de um perfil: números do perfil e os posts (upsert pelo id). Múltiplo, viral e idioma chegam
-- calculados pelo servidor. p_perfil: { ig_id?, nome?, seguidores?, mediana_engajamento?, mediana_visualizacoes?,
-- posts_lidos }. p_posts: [{ id, fonte, media_type, media_product_type, legenda, permalink, media_url, thumbnail_url,
-- filhos_urls, publicado_em, curtidas, comentarios, visualizacoes, engajamento, seguidores_na_leitura, multiplo, viral,
-- idioma }]. Devolve { novos, virais_novos }.
create function public.radar_gravar_leitura(p_perfil_id uuid, p_perfil jsonb, p_posts jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_perfil public.nicho_perfis%rowtype;
  v_novos integer := 0;
  v_virais integer := 0;
  item jsonb;
  v_existia boolean;
  v_era_viral boolean;
begin
  select * into v_perfil from public.nicho_perfis where id = p_perfil_id;
  if v_perfil.id is null then return null; end if;
  if p_perfil is null or pg_catalog.jsonb_typeof(p_perfil) <> 'object' or p_posts is null or pg_catalog.jsonb_typeof(p_posts) <> 'array'
    or pg_catalog.jsonb_array_length(p_posts) > 60
  then raise exception 'invalid reading' using errcode = '22023'; end if;
  update public.nicho_perfis set
    ig_id = coalesce(nullif(p_perfil->>'ig_id', ''), ig_id),
    nome = coalesce(nullif(p_perfil->>'nome', ''), nome),
    seguidores = coalesce((p_perfil->>'seguidores')::integer, seguidores),
    mediana_engajamento = (p_perfil->>'mediana_engajamento')::numeric,
    mediana_visualizacoes = (p_perfil->>'mediana_visualizacoes')::numeric,
    posts_lidos = coalesce((p_perfil->>'posts_lidos')::integer, 0),
    ultima_coleta = pg_catalog.now(), ultimo_erro = null, falhas_seguidas = 0, atualizado_em = pg_catalog.now()
    where id = p_perfil_id;
  for item in select * from pg_catalog.jsonb_array_elements(p_posts) loop
    select true, viral into v_existia, v_era_viral from public.nicho_posts where id = item->>'id';
    insert into public.nicho_posts as n(id, fonte, perfil_id, nicho, rede, usuario, media_type, media_product_type, legenda,
      permalink, media_url, thumbnail_url, filhos_urls, publicado_em, curtidas, comentarios, visualizacoes, engajamento,
      seguidores_na_leitura, multiplo, viral, viral_desde, idioma, lido_em)
    values (item->>'id', item->>'fonte', p_perfil_id, v_perfil.nicho, v_perfil.rede, v_perfil.usuario,
      nullif(item->>'media_type', ''), nullif(item->>'media_product_type', ''), pg_catalog.left(coalesce(item->>'legenda', ''), 2400),
      nullif(item->>'permalink', ''), nullif(item->>'media_url', ''), nullif(item->>'thumbnail_url', ''),
      coalesce(item->'filhos_urls', '[]'::jsonb), (item->>'publicado_em')::timestamptz,
      (item->>'curtidas')::integer, (item->>'comentarios')::integer, (item->>'visualizacoes')::integer,
      (item->>'engajamento')::integer, (item->>'seguidores_na_leitura')::integer, (item->>'multiplo')::numeric,
      coalesce((item->>'viral')::boolean, false),
      case when coalesce((item->>'viral')::boolean, false) then pg_catalog.now() end,
      nullif(item->>'idioma', ''), pg_catalog.now())
    on conflict (id) do update set
      legenda = excluded.legenda, permalink = coalesce(excluded.permalink, n.permalink),
      media_url = coalesce(excluded.media_url, n.media_url), thumbnail_url = coalesce(excluded.thumbnail_url, n.thumbnail_url),
      filhos_urls = case when pg_catalog.jsonb_array_length(excluded.filhos_urls) > 0 then excluded.filhos_urls else n.filhos_urls end,
      curtidas = excluded.curtidas, comentarios = excluded.comentarios, visualizacoes = excluded.visualizacoes,
      engajamento = excluded.engajamento, seguidores_na_leitura = excluded.seguidores_na_leitura,
      multiplo = excluded.multiplo, viral = excluded.viral,
      viral_desde = case when excluded.viral then coalesce(n.viral_desde, pg_catalog.now()) else n.viral_desde end,
      idioma = coalesce(excluded.idioma, n.idioma), lido_em = pg_catalog.now();
    if v_existia is null then v_novos := v_novos + 1; end if;
    if coalesce((item->>'viral')::boolean, false) and not coalesce(v_era_viral, false) then v_virais := v_virais + 1; end if;
    v_existia := null; v_era_viral := null;
  end loop;
  return pg_catalog.jsonb_build_object('novos', v_novos, 'virais_novos', v_virais);
end $$;
revoke all on function public.radar_gravar_leitura(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.radar_gravar_leitura(uuid, jsonb, jsonb) to service_role;

-- A leitura de um perfil falhou: guarda o motivo (para o admin) e conta a falha. Três seguidas pausam o perfil; uma
-- definitiva (a API oficial diz que a conta não existe ou não é profissional) pausa na hora.
create function public.radar_falha_perfil(p_perfil_id uuid, p_erro text, p_definitiva boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.nicho_perfis set ultimo_erro = pg_catalog.left(coalesce(p_erro, 'erro'), 300), ultima_coleta = pg_catalog.now(),
    falhas_seguidas = falhas_seguidas + 1,
    status = case when (coalesce(p_definitiva, false) or falhas_seguidas + 1 >= 3) and status = 'ativo' then 'pausado' else status end,
    atualizado_em = pg_catalog.now()
    where id = p_perfil_id;
end $$;
revoke all on function public.radar_falha_perfil(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.radar_falha_perfil(uuid, text, boolean) to service_role;

-- Abre (sem p_id) ou fecha (com p_id) o registro de uma coleta. Devolve o id.
create function public.radar_registrar_coleta(p_id uuid, p_dados jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_dados is null or pg_catalog.jsonb_typeof(p_dados) <> 'object' then raise exception 'invalid run' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.radar_coletas(fonte) values (p_dados->>'fonte') returning id into v_id;
    return v_id;
  end if;
  update public.radar_coletas set
    terminado_em = pg_catalog.now(),
    nichos = coalesce(array(select pg_catalog.jsonb_array_elements_text(p_dados->'nichos')), nichos),
    perfis_lidos = coalesce((p_dados->>'perfis_lidos')::integer, perfis_lidos),
    chamadas = coalesce((p_dados->>'chamadas')::integer, chamadas),
    posts_novos = coalesce((p_dados->>'posts_novos')::integer, posts_novos),
    virais_novos = coalesce((p_dados->>'virais_novos')::integer, virais_novos),
    falhas = coalesce((p_dados->>'falhas')::integer, falhas),
    analisados = coalesce((p_dados->>'analisados')::integer, analisados),
    custo_usd = coalesce((p_dados->>'custo_usd')::numeric, custo_usd),
    erro = nullif(pg_catalog.left(coalesce(p_dados->>'erro', ''), 500), '')
    where id = p_id returning id into v_id;
  return v_id;
end $$;
revoke all on function public.radar_registrar_coleta(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.radar_registrar_coleta(uuid, jsonb) to service_role;
