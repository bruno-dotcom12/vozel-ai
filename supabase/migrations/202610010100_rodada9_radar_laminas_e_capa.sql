-- Rodada 9 (Ocre, decisão do Bruno depois de docs/pesquisa/teste-carrossel-radar.md):
-- 1. Todas as lâminas do carrossel: nicho_posts.filhos_urls passa de até 3 para até 20 (o teto do Instagram). A API da
--    Meta já manda todas na mesma resposta, sem gastar cota. Sem esta migração, a coleta grava as 3 primeiras (banco.ts
--    tenta de novo com 3 no erro 23514).
-- 2. Capa sem texto em campo próprio: nicho_analises.capa_sem_texto (texto_gancho então é a primeira linha da legenda,
--    não o texto da capa). Sem esta migração, a análise grava sem o campo (analise-banco.ts tenta de novo no 22023).
-- Só aditiva: o check de filhos_urls fica mais largo, a coluna nova tem padrão, e gravar_analise_viral aceita a chave nova.
-- NÃO APLICADA: o Bruno aplica.

do $$
declare c text;
begin
  for c in select conname from pg_catalog.pg_constraint
    where conrelid = 'public.nicho_posts'::regclass and contype = 'c' and pg_catalog.pg_get_constraintdef(oid) like '%filhos_urls%'
  loop
    execute pg_catalog.format('alter table public.nicho_posts drop constraint %I', c);
  end loop;
end $$;
alter table public.nicho_posts add constraint nicho_posts_filhos_urls_check
  check (pg_catalog.jsonb_typeof(filhos_urls) = 'array' and pg_catalog.jsonb_array_length(filhos_urls) <= 20);

alter table public.nicho_analises add column if not exists capa_sem_texto boolean not null default false;

-- Partindo da definição mais recente (0062, com video), agora com capa_sem_texto. Ausente no pedido: false.
create or replace function public.gravar_analise_viral(p_post_id text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_analises%rowtype; v_nicho text; v_custo numeric; v_depende text[];
begin
  if p_post_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('status', 'formato', 'tipo_gancho', 'texto_gancho', 'estrutura', 'padrao_visual', 'gatilho_salvar',
        'gatilho_compartilhar', 'emocao', 'tipo_conteudo', 'serve_de_modelo', 'idioma', 'por_que', 'miniatura', 'modelo',
        'custo_usd', 'erro', 'definitiva', 'depende_de', 'motivo_nao_modelo', 'versao', 'tema_do_nicho', 'desinformacao',
        'video', 'capa_sem_texto'))
    or coalesce(p_campos->>'status', '') not in ('ok', 'falhou')
    or (p_campos ? 'custo_usd' and pg_catalog.jsonb_typeof(p_campos->'custo_usd') <> 'number')
    or (p_campos ? 'estrutura' and pg_catalog.jsonb_typeof(p_campos->'estrutura') <> 'array')
    or (p_campos ? 'serve_de_modelo' and pg_catalog.jsonb_typeof(p_campos->'serve_de_modelo') <> 'boolean')
    or (p_campos ? 'definitiva' and pg_catalog.jsonb_typeof(p_campos->'definitiva') <> 'boolean')
    or (p_campos ? 'depende_de' and (pg_catalog.jsonb_typeof(p_campos->'depende_de') <> 'array'
      or exists (select 1 from pg_catalog.jsonb_array_elements(p_campos->'depende_de') e where pg_catalog.jsonb_typeof(e) <> 'string')))
    or (p_campos ? 'versao' and pg_catalog.jsonb_typeof(p_campos->'versao') <> 'number')
    or (p_campos ? 'tema_do_nicho' and pg_catalog.jsonb_typeof(p_campos->'tema_do_nicho') <> 'boolean')
    or (p_campos ? 'desinformacao' and pg_catalog.jsonb_typeof(p_campos->'desinformacao') <> 'boolean')
    or (p_campos ? 'video' and pg_catalog.jsonb_typeof(p_campos->'video') not in ('object', 'null'))
    or (p_campos ? 'capa_sem_texto' and pg_catalog.jsonb_typeof(p_campos->'capa_sem_texto') <> 'boolean')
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
        miniatura, modelo, custo_usd, erro, depende_de, motivo_nao_modelo, versao, tema_do_nicho, desinformacao, video, capa_sem_texto)
      values (p_post_id, v_nicho, 'ok', p_campos->>'formato', p_campos->>'tipo_gancho', p_campos->>'texto_gancho',
        coalesce(p_campos->'estrutura', '[]'::jsonb), p_campos->'padrao_visual', p_campos->>'gatilho_salvar',
        p_campos->>'gatilho_compartilhar', p_campos->>'emocao', p_campos->>'tipo_conteudo',
        (p_campos->>'serve_de_modelo')::boolean, p_campos->>'idioma', p_campos->>'por_que',
        nullif(p_campos->>'miniatura', ''), nullif(p_campos->>'modelo', ''), v_custo, null, v_depende,
        nullif(p_campos->>'motivo_nao_modelo', ''), coalesce((p_campos->>'versao')::smallint, 1),
        (p_campos->>'tema_do_nicho')::boolean, (p_campos->>'desinformacao')::boolean,
        case when pg_catalog.jsonb_typeof(p_campos->'video') = 'object' then p_campos->'video' end,
        coalesce((p_campos->>'capa_sem_texto')::boolean, false))
      on conflict (post_id) do update set
        status = 'ok', tentativas = 1, formato = excluded.formato, tipo_gancho = excluded.tipo_gancho,
        texto_gancho = excluded.texto_gancho, estrutura = excluded.estrutura, padrao_visual = excluded.padrao_visual,
        gatilho_salvar = excluded.gatilho_salvar, gatilho_compartilhar = excluded.gatilho_compartilhar,
        emocao = excluded.emocao, tipo_conteudo = excluded.tipo_conteudo, serve_de_modelo = excluded.serve_de_modelo,
        idioma = excluded.idioma, por_que = excluded.por_que, miniatura = coalesce(excluded.miniatura, a.miniatura),
        modelo = excluded.modelo, custo_usd = a.custo_usd + excluded.custo_usd, erro = null,
        depende_de = excluded.depende_de, motivo_nao_modelo = excluded.motivo_nao_modelo, versao = excluded.versao,
        tema_do_nicho = excluded.tema_do_nicho, desinformacao = excluded.desinformacao, video = excluded.video,
        capa_sem_texto = excluded.capa_sem_texto, atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'analise', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.gravar_analise_viral(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_analise_viral(text, jsonb) to service_role;
