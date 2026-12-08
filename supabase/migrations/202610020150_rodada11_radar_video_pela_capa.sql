-- Rodada 11 (Forja): os modelos de vídeo do radar analisados só pela capa (os links da Meta tinham vencido no lote de
-- 01/10; docs/pesquisa/radar-o-que-viraliza.md, seção de cobertura) voltam pela fila para a análise pelo VÍDEO. A
-- coleta do cron pede a mídia de novo (precisaVideoDeNovo, em src/lib/radar/analise-lote.ts; só o cron chama a Graph
-- API) e, com o post relido, esta função devolve o vídeo à fila (analisarViraisPendentes, com o Gemini de vídeo ligado).
-- Uma volta só: entram só as análises de antes do registro da cobertura (evidencia nula); a reanálise grava a
-- evidência ("video_enviado_com_audio", ou "capa_de_video" se o vídeo falhar de novo) e o post não volta mais.
-- Só aditiva: uma função nova, só leitura, para a service role. O teto do dia da análise do radar segue valendo.

create function public.videos_pela_capa_para_analisar(p_lidos_desde timestamptz, p_limite integer)
returns setof public.nicho_posts
language sql stable security definer set search_path = '' as $$
  select p.* from public.nicho_posts p
    join public.nicho_analises a on a.post_id = p.id
    where p.viral
      and p.lido_em >= p_lidos_desde
      and (p.media_type = 'VIDEO' or p.media_product_type = 'REELS')
      and p.media_url is not null
      and a.status = 'ok'
      and a.video is null
      and a.evidencia is null
      and a.serve_de_modelo
      and (a.gatilho_salvar is not null or a.gatilho_compartilhar is not null)
    order by p.multiplo desc nulls last, p.lido_em desc
    limit least(greatest(coalesce(p_limite, 20), 1), 200);
$$;
revoke all on function public.videos_pela_capa_para_analisar(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.videos_pela_capa_para_analisar(timestamptz, integer) to service_role;
