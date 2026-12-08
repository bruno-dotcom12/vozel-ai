-- Rodada 14 (docs/rodada-14-motor-viral.md, R1b): o DNA visual de cada viral do radar (composição de cada lâmina,
-- posição e tamanho do texto, grifo, tipo de foto, quem aparece, moldura, cores e letra), a leitura do vídeo dos Reels
-- (fala inteira, 3 primeiros segundos, cena, cortes, viradas) e onde a mídia ficou guardada no bucket `radar`
-- (os links da Meta vencem em dias). Contrato: src/lib/radar/dna-contrato.ts (dnaVisualSchema, videoLidoSchema,
-- midiaGuardadaSchema); quem lê (src/lib/radar/dna-banco.ts) valida de novo e trata inválido como null.
-- Só aditiva:
-- 1. três colunas anuláveis em nicho_analises, sem default (o DNA chega pelo lote scripts/r14-dna.ts, carregado por
--    scripts/r14-dna-carregar.ts, e daqui para frente pela análise do cron com RADAR_DNA=1);
-- 2. a RPC gravar_analise_viral partindo da definição MAIS RECENTE, a da 202610020180 (conferido em todas as
--    migrações: nenhuma depois da 0180 a redefine; a 0190 diz que fica como está). A única mudança são as chaves
--    "dna_visual", "video_lido" e "midia"; numa reanálise sem elas, o que já estava guardado FICA (coalesce): o DNA
--    custa uma chamada a mais e não muda com a versão do pedido da análise;
-- 3. a RPC gravar_dna_viral, que grava só o DNA de uma análise que já existe (o carregador e o lote);
-- 4. o bucket `radar` NÃO muda: continua só com image/webp até 512 KB (migração 0051). O mp4 dos Reels vai para o
--    Cloudflare R2 (src/lib/video/r2.ts, pasta radar/; "r2:..." em midia.video), nunca para o Supabase: o piloto está no
--    plano Free, com 1 GB no projeto todo (auditoria independente da R14, achado 2: os 63 vídeos dariam ~787 MB).
-- NÃO APLICADA: o Maestro aplica.

alter table public.nicho_analises
  add column if not exists dna_visual jsonb
    check (dna_visual is null or (pg_catalog.jsonb_typeof(dna_visual) = 'object'
      and pg_catalog.octet_length(dna_visual::text) <= 40000)),
  add column if not exists video_lido jsonb
    check (video_lido is null or (pg_catalog.jsonb_typeof(video_lido) = 'object'
      and pg_catalog.octet_length(video_lido::text) <= 16000)),
  add column if not exists midia jsonb
    check (midia is null or (pg_catalog.jsonb_typeof(midia) = 'object'
      and pg_catalog.octet_length(midia::text) <= 6000));

create or replace function public.gravar_analise_viral(p_post_id text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_analises%rowtype; v_nicho text; v_custo numeric; v_depende text[];
begin
  if p_post_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('status', 'formato', 'tipo_gancho', 'texto_gancho', 'estrutura', 'padrao_visual', 'gatilho_salvar',
        'gatilho_compartilhar', 'emocao', 'tipo_conteudo', 'serve_de_modelo', 'idioma', 'por_que', 'miniatura', 'modelo',
        'custo_usd', 'erro', 'definitiva', 'depende_de', 'motivo_nao_modelo', 'versao', 'tema_do_nicho', 'desinformacao',
        'video', 'capa_sem_texto', 'evidencia', 'receita', 'dna_visual', 'video_lido', 'midia'))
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
    or (p_campos ? 'evidencia' and pg_catalog.jsonb_typeof(p_campos->'evidencia') not in ('object', 'null'))
    or (p_campos ? 'receita' and pg_catalog.jsonb_typeof(p_campos->'receita') not in ('object', 'null'))
    or (p_campos ? 'dna_visual' and pg_catalog.jsonb_typeof(p_campos->'dna_visual') not in ('object', 'null'))
    or (p_campos ? 'video_lido' and pg_catalog.jsonb_typeof(p_campos->'video_lido') not in ('object', 'null'))
    or (p_campos ? 'midia' and pg_catalog.jsonb_typeof(p_campos->'midia') not in ('object', 'null'))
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
        miniatura, modelo, custo_usd, erro, depende_de, motivo_nao_modelo, versao, tema_do_nicho, desinformacao, video, capa_sem_texto, evidencia,
        receita, dna_visual, video_lido, midia)
      values (p_post_id, v_nicho, 'ok', p_campos->>'formato', p_campos->>'tipo_gancho', p_campos->>'texto_gancho',
        coalesce(p_campos->'estrutura', '[]'::jsonb), p_campos->'padrao_visual', p_campos->>'gatilho_salvar',
        p_campos->>'gatilho_compartilhar', p_campos->>'emocao', p_campos->>'tipo_conteudo',
        (p_campos->>'serve_de_modelo')::boolean, p_campos->>'idioma', p_campos->>'por_que',
        nullif(p_campos->>'miniatura', ''), nullif(p_campos->>'modelo', ''), v_custo, null, v_depende,
        nullif(p_campos->>'motivo_nao_modelo', ''), coalesce((p_campos->>'versao')::smallint, 1),
        (p_campos->>'tema_do_nicho')::boolean, (p_campos->>'desinformacao')::boolean,
        case when pg_catalog.jsonb_typeof(p_campos->'video') = 'object' then p_campos->'video' end,
        coalesce((p_campos->>'capa_sem_texto')::boolean, false),
        case when pg_catalog.jsonb_typeof(p_campos->'evidencia') = 'object' then p_campos->'evidencia' end,
        case when pg_catalog.jsonb_typeof(p_campos->'receita') = 'object' then p_campos->'receita' end,
        case when pg_catalog.jsonb_typeof(p_campos->'dna_visual') = 'object' then p_campos->'dna_visual' end,
        case when pg_catalog.jsonb_typeof(p_campos->'video_lido') = 'object' then p_campos->'video_lido' end,
        case when pg_catalog.jsonb_typeof(p_campos->'midia') = 'object' then p_campos->'midia' end)
      on conflict (post_id) do update set
        status = 'ok', tentativas = 1, formato = excluded.formato, tipo_gancho = excluded.tipo_gancho,
        texto_gancho = excluded.texto_gancho, estrutura = excluded.estrutura, padrao_visual = excluded.padrao_visual,
        gatilho_salvar = excluded.gatilho_salvar, gatilho_compartilhar = excluded.gatilho_compartilhar,
        emocao = excluded.emocao, tipo_conteudo = excluded.tipo_conteudo, serve_de_modelo = excluded.serve_de_modelo,
        idioma = excluded.idioma, por_que = excluded.por_que, miniatura = coalesce(excluded.miniatura, a.miniatura),
        modelo = excluded.modelo, custo_usd = a.custo_usd + excluded.custo_usd, erro = null,
        depende_de = excluded.depende_de, motivo_nao_modelo = excluded.motivo_nao_modelo, versao = excluded.versao,
        tema_do_nicho = excluded.tema_do_nicho, desinformacao = excluded.desinformacao, video = excluded.video,
        capa_sem_texto = excluded.capa_sem_texto, evidencia = excluded.evidencia, receita = excluded.receita,
        -- Rodada 14: reanálise sem DNA não apaga o DNA guardado.
        dna_visual = coalesce(excluded.dna_visual, a.dna_visual), video_lido = coalesce(excluded.video_lido, a.video_lido),
        midia = coalesce(excluded.midia, a.midia),
        atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'analise', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.gravar_analise_viral(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_analise_viral(text, jsonb) to service_role;

-- Só o DNA de uma análise que já existe (scripts/r14-dna-carregar.ts e o lote). Chave ausente: a coluna fica como
-- está; chave com null: apaga. custo_usd (opcional) soma no custo da análise (o teto do dia do cron conta o DNA).
create or replace function public.gravar_dna_viral(p_post_id text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_linhas integer;
begin
  if p_post_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k where k not in ('dna_visual', 'video_lido', 'midia', 'custo_usd'))
    or (p_campos ? 'dna_visual' and pg_catalog.jsonb_typeof(p_campos->'dna_visual') not in ('object', 'null'))
    or (p_campos ? 'video_lido' and pg_catalog.jsonb_typeof(p_campos->'video_lido') not in ('object', 'null'))
    or (p_campos ? 'midia' and pg_catalog.jsonb_typeof(p_campos->'midia') not in ('object', 'null'))
    or (p_campos ? 'custo_usd' and pg_catalog.jsonb_typeof(p_campos->'custo_usd') <> 'number')
  then raise exception 'invalid viral dna' using errcode = '22023'; end if;
  update public.nicho_analises set
    dna_visual = case when p_campos ? 'dna_visual' then nullif(p_campos->'dna_visual', 'null'::jsonb) else dna_visual end,
    video_lido = case when p_campos ? 'video_lido' then nullif(p_campos->'video_lido', 'null'::jsonb) else video_lido end,
    midia = case when p_campos ? 'midia' then nullif(p_campos->'midia', 'null'::jsonb) else midia end,
    custo_usd = custo_usd + greatest(0, coalesce((p_campos->>'custo_usd')::numeric, 0))
  where post_id = p_post_id;
  get diagnostics v_linhas = row_count;
  return pg_catalog.jsonb_build_object('status', case when v_linhas = 1 then 'ok' else 'missing' end);
end $$;
revoke all on function public.gravar_dna_viral(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_dna_viral(text, jsonb) to service_role;
