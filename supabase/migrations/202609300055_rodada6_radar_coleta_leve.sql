-- Rodada 6: coleta leve do radar. A cota que trava a coleta é a do app na Meta (x-app-usage), e o peso é o
-- total_time das consultas com legenda e mídias. Agora a coleta varre só os números (12 posts nas releituras) e pede
-- legenda e mídias só dos candidatos a viral. Só aditiva: colunas novas em radar_coletas (o pico de cada medida da
-- cota na execução e quantos detalhes foram pedidos) e as duas RPCs refeitas com a mesma assinatura: a gravação da
-- leitura não apaga a legenda guardada quando a varredura vem sem ela, e o registro da coleta grava a cota.

alter table public.radar_coletas
  add column if not exists detalhes integer not null default 0 check (detalhes >= 0),
  add column if not exists cota_call_count numeric check (cota_call_count >= 0),
  add column if not exists cota_total_cputime numeric check (cota_total_cputime >= 0),
  add column if not exists cota_total_time numeric check (cota_total_time >= 0);

create or replace function public.radar_gravar_leitura(p_perfil_id uuid, p_perfil jsonb, p_posts jsonb) returns jsonb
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
      -- A varredura leve vem sem legenda: guarda a que já existe.
      legenda = case when excluded.legenda <> '' then excluded.legenda else n.legenda end,
      permalink = coalesce(excluded.permalink, n.permalink),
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

create or replace function public.radar_registrar_coleta(p_id uuid, p_dados jsonb) returns uuid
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
    erro = nullif(pg_catalog.left(coalesce(p_dados->>'erro', ''), 500), ''),
    detalhes = coalesce((p_dados->>'detalhes')::integer, detalhes),
    cota_call_count = coalesce((p_dados->'cota'->>'call_count')::numeric, cota_call_count),
    cota_total_cputime = coalesce((p_dados->'cota'->>'total_cputime')::numeric, cota_total_cputime),
    cota_total_time = coalesce((p_dados->'cota'->>'total_time')::numeric, cota_total_time)
    where id = p_id returning id into v_id;
  return v_id;
end $$;
revoke all on function public.radar_registrar_coleta(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.radar_registrar_coleta(uuid, jsonb) to service_role;
