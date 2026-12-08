-- Rodada 13 (defeito 3 de docs/pesquisa/r13-auditoria-cadeia.md): carrosséis coletados antes da 202610010100 guardaram
-- só 3 lâminas (o teto antigo de nicho_posts.filhos_urls); a análise viu 3 e a receita ficou cortada (um carrossel de 10
-- virou esqueleto de 3), e o motor pede 2 a 4 lâminas onde o viral tinha 8 ou 10.
-- 1. A coleta do cron (só ela chama a Graph API) pede o detalhe desses modelos de novo, uma vez:
--    radar_carrosseis_cortados lista os que faltam (maior múltiplo primeiro) e radar_gravar_laminas_relidas grava as
--    lâminas novas e marca o post em laminas_relidas_em, venham mais lâminas ou não (o carrossel que tem mesmo 3 não volta).
-- 2. A fila de análise do cron reanalisa uma vez os que voltaram com mais de 3 lâminas e cuja análise viu até 3
--    (carrosseis_relidos_para_analisar); a reanálise grava a cobertura com o total novo e o post sai da fila.
-- As regras são as de src/lib/radar/analise-lote.ts (laminasCortadas e precisaReanaliseLaminas).
-- Só aditiva: uma coluna anulável e três funções novas para a service role. Nenhuma função existente é redefinida
-- (radar_gravar_leitura, gravar_analise_viral e virais_para_analisar ficam como estão).
-- NÃO APLICADA: o Maestro aplica.

alter table public.nicho_posts add column if not exists laminas_relidas_em timestamptz;

-- Os carrosséis modelo com as lâminas cortadas, de perfis ativos, ainda não relidos (a coleta relê).
create function public.radar_carrosseis_cortados(p_limite integer, p_nicho text default null)
returns table (post_id text, perfil_id uuid, nicho text, usuario text, multiplo numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, p.perfil_id, p.nicho::text, pf.usuario::text, p.multiplo
    from public.nicho_posts p
    join public.nicho_analises a on a.post_id = p.id
    join public.nicho_perfis pf on pf.id = p.perfil_id
    where p.viral
      and p.media_type = 'CAROUSEL_ALBUM'
      and p.fonte = 'meta-business-discovery'
      and p.laminas_relidas_em is null
      and pg_catalog.jsonb_array_length(p.filhos_urls) = 3
      and a.status = 'ok'
      and a.serve_de_modelo
      and (coalesce(a.gatilho_salvar, 'nenhum') <> 'nenhum' or coalesce(a.gatilho_compartilhar, 'nenhum') <> 'nenhum')
      and pg_catalog.jsonb_typeof(a.receita->'laminas') = 'array'
      and pg_catalog.jsonb_array_length(a.receita->'laminas') <= 3
      and pf.status = 'ativo'
      and (p_nicho is null or p.nicho::text = p_nicho)
    order by p.multiplo desc nulls last, p.id
    limit least(greatest(coalesce(p_limite, 50), 1), 200);
$$;
revoke all on function public.radar_carrosseis_cortados(integer, text) from public, anon, authenticated;
grant execute on function public.radar_carrosseis_cortados(integer, text) to service_role;

-- Grava as mídias que o detalhe trouxe de novo e marca cada post como relido. Item: {id} (fora do alcance do detalhe:
-- só marca) ou {id, legenda, media_url, thumbnail_url, filhos_urls}. Lâminas vazias não apagam as guardadas.
create function public.radar_gravar_laminas_relidas(p_posts jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if p_posts is null or pg_catalog.jsonb_typeof(p_posts) <> 'array' or pg_catalog.jsonb_array_length(p_posts) > 60
    or exists (select 1 from pg_catalog.jsonb_array_elements(p_posts) i
      where pg_catalog.jsonb_typeof(i) <> 'object' or coalesce(i->>'id', '') = ''
        or (i ? 'filhos_urls' and (pg_catalog.jsonb_typeof(i->'filhos_urls') <> 'array' or pg_catalog.jsonb_array_length(i->'filhos_urls') > 20)))
  then raise exception 'invalid reread' using errcode = '22023'; end if;
  update public.nicho_posts n set
    legenda = case when coalesce(i->>'legenda', '') <> '' then pg_catalog.left(i->>'legenda', 2400) else n.legenda end,
    media_url = coalesce(nullif(i->>'media_url', ''), n.media_url),
    thumbnail_url = coalesce(nullif(i->>'thumbnail_url', ''), n.thumbnail_url),
    filhos_urls = case when pg_catalog.jsonb_array_length(coalesce(i->'filhos_urls', '[]'::jsonb)) > 0 then i->'filhos_urls' else n.filhos_urls end,
    laminas_relidas_em = pg_catalog.now()
    from pg_catalog.jsonb_array_elements(p_posts) i
    where n.id = i->>'id';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.radar_gravar_laminas_relidas(jsonb) from public, anon, authenticated;
grant execute on function public.radar_gravar_laminas_relidas(jsonb) to service_role;

-- A fila da reanálise das lâminas relidas: carrossel modelo com mais de 3 lâminas guardadas cuja análise viu até 3 (o
-- total da cobertura; sem cobertura, as lâminas da receita), lido ou relido desde o instante (links frescos). Uma vez
-- só: a reanálise grava a cobertura com o total novo; falhas seguidas sobre a análise ok param em 3 tentativas.
create function public.carrosseis_relidos_para_analisar(p_lidos_desde timestamptz, p_limite integer, p_nicho text default null)
returns setof public.nicho_posts
language sql stable security definer set search_path = '' as $$
  select p.* from public.nicho_posts p
    join public.nicho_analises a on a.post_id = p.id
    where p.viral
      and p.media_type = 'CAROUSEL_ALBUM'
      and greatest(p.lido_em, p.laminas_relidas_em) >= p_lidos_desde
      and pg_catalog.jsonb_array_length(p.filhos_urls) > 3
      and a.status = 'ok'
      and a.tentativas < 3
      and a.serve_de_modelo
      and (coalesce(a.gatilho_salvar, 'nenhum') <> 'nenhum' or coalesce(a.gatilho_compartilhar, 'nenhum') <> 'nenhum')
      and coalesce(
        case when pg_catalog.jsonb_typeof(a.evidencia->'imagens'->'total') = 'number' then (a.evidencia->'imagens'->>'total')::numeric end,
        case when pg_catalog.jsonb_typeof(a.receita->'laminas') = 'array' then pg_catalog.jsonb_array_length(a.receita->'laminas') end
      ) <= 3
      and (p_nicho is null or p.nicho::text = p_nicho)
    order by p.multiplo desc nulls last, p.lido_em desc
    limit least(greatest(coalesce(p_limite, 20), 1), 200);
$$;
revoke all on function public.carrosseis_relidos_para_analisar(timestamptz, integer, text) from public, anon, authenticated;
grant execute on function public.carrosseis_relidos_para_analisar(timestamptz, integer, text) to service_role;
