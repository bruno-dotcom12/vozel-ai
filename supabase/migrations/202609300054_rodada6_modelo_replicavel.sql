-- Rodada 6, três níveis (Lente): "modelo" é o viral que um founder com celular e editor de arte consegue replicar.
-- Só aditiva. nicho_analises ganha depende_de (produção cara, celebridade, parceria paga, estilo de vida da marca, ou
-- nenhum), motivo_nao_modelo e a versão da análise. serve_de_modelo continua sendo a coluna que o catálogo lê: a regra
-- final é calculada no código (src/lib/radar/analise-contrato.ts, avaliarModelo), não só pela palavra da IA.
-- As análises da versão 1 voltam para a fila (virais_para_analisar) e são refeitas dentro do teto diário.

alter table public.nicho_analises
  add column depende_de text[] not null default '{}'
    check (depende_de <@ array['producao_cara', 'celebridade', 'parceria_paga', 'estilo_de_vida_marca', 'nenhum']::text[]
      and pg_catalog.cardinality(depende_de) <= 5),
  add column motivo_nao_modelo text check (pg_catalog.char_length(motivo_nao_modelo) <= 160),
  add column versao smallint not null default 1 check (versao between 1 and 100);

-- Os modelos de cada padrão no nicho (exemplos das telas e contagem do padrão comprovado).
create index nicho_analises_modelos on public.nicho_analises (nicho, padrao_id) where status = 'ok' and serve_de_modelo;

-- Mesma assinatura da 0051, agora com depende_de, motivo_nao_modelo e versao.
create or replace function public.gravar_analise_viral(p_post_id text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_analises%rowtype; v_nicho text; v_custo numeric; v_depende text[];
begin
  if p_post_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('status', 'formato', 'tipo_gancho', 'texto_gancho', 'estrutura', 'padrao_visual', 'gatilho_salvar',
        'gatilho_compartilhar', 'emocao', 'tipo_conteudo', 'serve_de_modelo', 'idioma', 'por_que', 'miniatura', 'modelo',
        'custo_usd', 'erro', 'definitiva', 'depende_de', 'motivo_nao_modelo', 'versao'))
    or coalesce(p_campos->>'status', '') not in ('ok', 'falhou')
    or (p_campos ? 'custo_usd' and pg_catalog.jsonb_typeof(p_campos->'custo_usd') <> 'number')
    or (p_campos ? 'estrutura' and pg_catalog.jsonb_typeof(p_campos->'estrutura') <> 'array')
    or (p_campos ? 'serve_de_modelo' and pg_catalog.jsonb_typeof(p_campos->'serve_de_modelo') <> 'boolean')
    or (p_campos ? 'definitiva' and pg_catalog.jsonb_typeof(p_campos->'definitiva') <> 'boolean')
    or (p_campos ? 'depende_de' and (pg_catalog.jsonb_typeof(p_campos->'depende_de') <> 'array'
      or exists (select 1 from pg_catalog.jsonb_array_elements(p_campos->'depende_de') e where pg_catalog.jsonb_typeof(e) <> 'string')))
    or (p_campos ? 'versao' and pg_catalog.jsonb_typeof(p_campos->'versao') <> 'number')
  then raise exception 'invalid viral analysis' using errcode = '22023'; end if;
  select nicho into v_nicho from public.nicho_posts where id = p_post_id;
  if v_nicho is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  v_custo := greatest(0, coalesce((p_campos->>'custo_usd')::numeric, 0));
  v_depende := coalesce(array(select pg_catalog.jsonb_array_elements_text(p_campos->'depende_de')), '{}'::text[]);

  if p_campos->>'status' = 'falhou' then
    -- Falha definitiva (post sem ideia legível, sem imagem): tentativas vai ao máximo e o post sai da fila.
    -- Uma análise ok não é trocada por uma falha (nem numa reanálise).
    insert into public.nicho_analises as a (post_id, nicho, status, tentativas, modelo, custo_usd, erro)
      values (p_post_id, v_nicho, 'falhou', case when (p_campos->>'definitiva')::boolean then 100 else 1 end,
        nullif(p_campos->>'modelo', ''), v_custo, pg_catalog.left(nullif(p_campos->>'erro', ''), 200))
      on conflict (post_id) do update set
        status = case when a.status = 'ok' then 'ok' else 'falhou' end,
        tentativas = case when excluded.tentativas = 100 then 100 else least(a.tentativas + 1, 100) end,
        custo_usd = a.custo_usd + excluded.custo_usd,
        erro = case when a.status = 'ok' then a.erro else excluded.erro end,
        atualizado_em = pg_catalog.now()
      returning * into linha;
  else
    insert into public.nicho_analises as a (post_id, nicho, status, formato, tipo_gancho, texto_gancho, estrutura,
        padrao_visual, gatilho_salvar, gatilho_compartilhar, emocao, tipo_conteudo, serve_de_modelo, idioma, por_que,
        miniatura, modelo, custo_usd, erro, depende_de, motivo_nao_modelo, versao)
      values (p_post_id, v_nicho, 'ok', p_campos->>'formato', p_campos->>'tipo_gancho', p_campos->>'texto_gancho',
        coalesce(p_campos->'estrutura', '[]'::jsonb), p_campos->'padrao_visual', p_campos->>'gatilho_salvar',
        p_campos->>'gatilho_compartilhar', p_campos->>'emocao', p_campos->>'tipo_conteudo',
        (p_campos->>'serve_de_modelo')::boolean, p_campos->>'idioma', p_campos->>'por_que',
        nullif(p_campos->>'miniatura', ''), nullif(p_campos->>'modelo', ''), v_custo, null, v_depende,
        nullif(p_campos->>'motivo_nao_modelo', ''), coalesce((p_campos->>'versao')::smallint, 1))
      on conflict (post_id) do update set
        status = 'ok', tentativas = least(a.tentativas + 1, 100), formato = excluded.formato, tipo_gancho = excluded.tipo_gancho,
        texto_gancho = excluded.texto_gancho, estrutura = excluded.estrutura, padrao_visual = excluded.padrao_visual,
        gatilho_salvar = excluded.gatilho_salvar, gatilho_compartilhar = excluded.gatilho_compartilhar,
        emocao = excluded.emocao, tipo_conteudo = excluded.tipo_conteudo, serve_de_modelo = excluded.serve_de_modelo,
        idioma = excluded.idioma, por_que = excluded.por_que, miniatura = coalesce(excluded.miniatura, a.miniatura),
        modelo = excluded.modelo, custo_usd = a.custo_usd + excluded.custo_usd, erro = null,
        depende_de = excluded.depende_de, motivo_nao_modelo = excluded.motivo_nao_modelo, versao = excluded.versao,
        atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'analise', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.gravar_analise_viral(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_analise_viral(text, jsonb) to service_role;

-- Fila da análise: virais sem análise ok (menos de p_max_tentativas) e, depois deles, os já analisados numa versão
-- anterior a p_versao (reanálise; até p_max_tentativas tentativas a mais). Só posts lidos há pouco (os links de
-- imagem da Meta expiram). Maior múltiplo primeiro dentro de cada grupo.
create function public.virais_para_analisar(p_nicho text, p_limite integer, p_max_tentativas integer,
  p_lidos_desde timestamptz, p_versao integer)
returns setof public.nicho_posts
language sql stable security definer set search_path = '' as $$
  select p.* from public.nicho_posts p
    left join public.nicho_analises a on a.post_id = p.id
    where p.viral
      and (p_nicho is null or p.nicho = p_nicho)
      and p.lido_em >= p_lidos_desde
      and (a.post_id is null
        or (a.status = 'falhou' and a.tentativas < p_max_tentativas)
        or (a.status = 'ok' and a.versao < p_versao and a.tentativas <= p_max_tentativas))
    order by (a.status = 'ok') nulls first, p.multiplo desc nulls last, p.lido_em desc
    limit least(greatest(coalesce(p_limite, 20), 1), 200);
$$;
revoke all on function public.virais_para_analisar(text, integer, integer, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.virais_para_analisar(text, integer, integer, timestamptz, integer) to service_role;
