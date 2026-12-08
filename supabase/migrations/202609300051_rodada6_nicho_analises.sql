-- Rodada 6, parte 2 (Lente): por que cada viral do radar viralizou. Uma linha por post de nicho_posts (Forja, 0050),
-- escrita pela análise com visão (Haiku) logo depois da coleta: formato, tipo de gancho, estrutura por lâmina, padrão
-- visual, gatilhos de salvar e de compartilhar, emoção e o porquê em uma frase (src/lib/radar/analise-contrato.ts).
-- Só aditiva. Dado do nicho, nunca de cliente: RLS ligado e sem política; o servidor lê pela service role e escreve
-- só pela RPC security definer abaixo. A miniatura (webp de 320 px, para "Ver virais parecidos") fica no bucket
-- privado "radar", em <nicho>/<post_id>.webp; a tela recebe link assinado.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('radar', 'radar', false, 524288, array['image/webp'])
on conflict (id) do nothing;

create table public.nicho_analises (
  post_id text primary key references public.nicho_posts(id) on delete cascade,
  nicho text not null check (nicho in ('saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc',
    'marketing-agencias', 'servicos-locais', 'ia-dev')),
  status text not null check (status in ('ok', 'falhou')),
  tentativas integer not null default 1 check (tentativas between 0 and 100),
  formato text check (formato in ('carrossel', 'imagem-unica', 'print-tweet', 'citacao', 'lista', 'antes-depois',
    'dado-impacto', 'bastidor-founder', 'video')),
  tipo_gancho text check (tipo_gancho in ('numero', 'contraintuitivo', 'pergunta', 'historia-pessoal', 'erro-comum',
    'promessa', 'polemica', 'prova-social', 'curiosidade')),
  padrao_id text generated always as (
    case when formato is not null and tipo_gancho is not null then formato || '--' || tipo_gancho end) stored,
  texto_gancho text check (pg_catalog.char_length(texto_gancho) <= 200),
  estrutura jsonb not null default '[]' check (
    pg_catalog.jsonb_typeof(estrutura) = 'array' and pg_catalog.octet_length(estrutura::text) <= 4000),
  padrao_visual jsonb check (
    padrao_visual is null or (pg_catalog.jsonb_typeof(padrao_visual) = 'object' and pg_catalog.octet_length(padrao_visual::text) <= 1000)),
  gatilho_salvar text check (gatilho_salvar in ('checklist', 'passo_a_passo', 'dado_surpreendente', 'modelo_para_copiar',
    'referencia', 'nenhum')),
  gatilho_compartilhar text check (gatilho_compartilhar in ('identidade', 'mande_para_quem', 'humor_do_nicho',
    'opiniao_forte', 'nenhum')),
  emocao text check (emocao in ('curiosidade', 'identificacao', 'surpresa', 'humor', 'inspiracao', 'indignacao', 'alivio',
    'orgulho', 'urgencia')),
  tipo_conteudo text check (tipo_conteudo in ('educativo', 'opiniao', 'historia', 'humor', 'bastidor', 'prova', 'noticia',
    'sorteio', 'promocao', 'outro')),
  -- false: viralizou por motivo que não se copia (sorteio, promoção, notícia, celebridade); fora do catálogo vivo.
  serve_de_modelo boolean,
  idioma text check (idioma in ('pt', 'en', 'es', 'outro')),
  por_que text check (pg_catalog.char_length(por_que) <= 220),
  miniatura text check (miniatura ~ '^[a-z-]+/[A-Za-z0-9_-]{1,120}\.webp$'),
  modelo text check (pg_catalog.char_length(modelo) <= 100),
  custo_usd numeric(10, 5) not null default 0 check (custo_usd >= 0),
  erro text check (pg_catalog.char_length(erro) <= 200),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- Análise ok sempre traz os campos que o catálogo e os filtros usam.
  constraint nicho_analises_ok_completa check (status <> 'ok' or (formato is not null and tipo_gancho is not null
    and gatilho_salvar is not null and gatilho_compartilhar is not null and emocao is not null and por_que is not null
    and serve_de_modelo is not null))
);

-- Filtros do FiltroRadar e o catálogo vivo (padrão por nicho), o teto de custo do dia e a fila de pendentes.
create index nicho_analises_padrao on public.nicho_analises (nicho, padrao_id) where status = 'ok';
create index nicho_analises_gatilho_salvar on public.nicho_analises (nicho, gatilho_salvar) where status = 'ok';
create index nicho_analises_gatilho_compartilhar on public.nicho_analises (nicho, gatilho_compartilhar) where status = 'ok';
create index nicho_analises_emocao on public.nicho_analises (nicho, emocao) where status = 'ok';
create index nicho_analises_atualizado on public.nicho_analises (atualizado_em);

alter table public.nicho_analises enable row level security;
revoke all on public.nicho_analises from public, anon, authenticated;
grant select on public.nicho_analises to service_role;
revoke insert, update, delete on public.nicho_analises from service_role;

-- Grava o resultado de uma tentativa (ok ou falhou) e soma o custo e a tentativa. Uma análise ok não é trocada por
-- uma falha posterior. Devolve a linha.
create function public.gravar_analise_viral(p_post_id text, p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.nicho_analises%rowtype; v_nicho text; v_custo numeric;
begin
  if p_post_id is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('status', 'formato', 'tipo_gancho', 'texto_gancho', 'estrutura', 'padrao_visual', 'gatilho_salvar',
        'gatilho_compartilhar', 'emocao', 'tipo_conteudo', 'serve_de_modelo', 'idioma', 'por_que', 'miniatura', 'modelo',
        'custo_usd', 'erro', 'definitiva'))
    or coalesce(p_campos->>'status', '') not in ('ok', 'falhou')
    or (p_campos ? 'custo_usd' and pg_catalog.jsonb_typeof(p_campos->'custo_usd') <> 'number')
    or (p_campos ? 'estrutura' and pg_catalog.jsonb_typeof(p_campos->'estrutura') <> 'array')
    or (p_campos ? 'serve_de_modelo' and pg_catalog.jsonb_typeof(p_campos->'serve_de_modelo') <> 'boolean')
    or (p_campos ? 'definitiva' and pg_catalog.jsonb_typeof(p_campos->'definitiva') <> 'boolean')
  then raise exception 'invalid viral analysis' using errcode = '22023'; end if;
  select nicho into v_nicho from public.nicho_posts where id = p_post_id;
  if v_nicho is null then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  v_custo := greatest(0, coalesce((p_campos->>'custo_usd')::numeric, 0));

  if p_campos->>'status' = 'falhou' then
    -- Falha definitiva (post sem ideia legível, sem imagem): tentativas vai ao máximo e o post sai da fila.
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
        miniatura, modelo, custo_usd, erro)
      values (p_post_id, v_nicho, 'ok', p_campos->>'formato', p_campos->>'tipo_gancho', p_campos->>'texto_gancho',
        coalesce(p_campos->'estrutura', '[]'::jsonb), p_campos->'padrao_visual', p_campos->>'gatilho_salvar',
        p_campos->>'gatilho_compartilhar', p_campos->>'emocao', p_campos->>'tipo_conteudo',
        (p_campos->>'serve_de_modelo')::boolean, p_campos->>'idioma', p_campos->>'por_que',
        nullif(p_campos->>'miniatura', ''), nullif(p_campos->>'modelo', ''), v_custo, null)
      on conflict (post_id) do update set
        status = 'ok', tentativas = least(a.tentativas + 1, 100), formato = excluded.formato, tipo_gancho = excluded.tipo_gancho,
        texto_gancho = excluded.texto_gancho, estrutura = excluded.estrutura, padrao_visual = excluded.padrao_visual,
        gatilho_salvar = excluded.gatilho_salvar, gatilho_compartilhar = excluded.gatilho_compartilhar,
        emocao = excluded.emocao, tipo_conteudo = excluded.tipo_conteudo, serve_de_modelo = excluded.serve_de_modelo,
        idioma = excluded.idioma, por_que = excluded.por_que, miniatura = coalesce(excluded.miniatura, a.miniatura),
        modelo = excluded.modelo, custo_usd = a.custo_usd + excluded.custo_usd, erro = null,
        atualizado_em = pg_catalog.now()
      returning * into linha;
  end if;
  return pg_catalog.jsonb_build_object('status', 'ok', 'analise', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.gravar_analise_viral(text, jsonb) from public, anon, authenticated;
grant execute on function public.gravar_analise_viral(text, jsonb) to service_role;

-- Fila da análise: virais do nicho (ou de todos) sem análise ok, com menos de p_max_tentativas, lidos há pouco
-- (os links de imagem da Meta expiram em dias). Maior múltiplo primeiro.
create function public.virais_sem_analise(p_nicho text, p_limite integer, p_max_tentativas integer, p_lidos_desde timestamptz)
returns setof public.nicho_posts
language sql stable security definer set search_path = '' as $$
  select p.* from public.nicho_posts p
    left join public.nicho_analises a on a.post_id = p.id
    where p.viral
      and (p_nicho is null or p.nicho = p_nicho)
      and p.lido_em >= p_lidos_desde
      and (a.post_id is null or (a.status = 'falhou' and a.tentativas < p_max_tentativas))
    order by p.multiplo desc nulls last, p.lido_em desc
    limit least(greatest(coalesce(p_limite, 20), 1), 200);
$$;
revoke all on function public.virais_sem_analise(text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.virais_sem_analise(text, integer, integer, timestamptz) to service_role;
