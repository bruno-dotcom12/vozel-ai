-- Rodada 8 (frente de qualidade): notas do time em posts já gerados (/admin/notas). Os rótulos calibram o juiz
-- automático (meta: "aprovaria sem editar" >= 80%). Só aditiva.
-- Uma linha por (versão da amostra, item, quem): dar nota de novo no mesmo item atualiza a linha. O item guarda uma
-- cópia do post (o juiz lê mesmo se o arquivo da amostra mudar). "Aprovaria sem editar" = sim vira exemplo de ouro
-- para o motor depois (só a marca; nada no motor lê isto ainda).
-- Ninguém do lado do cliente lê nem grava: só a service role, pela RPC de gravação e pela leitura do /admin.

create table public.notas_posts (
  id bigint generated always as identity primary key,
  amostra_versao text not null check (pg_catalog.char_length(amostra_versao) between 1 and 60),
  item_id text not null check (item_id ~ '^[a-z0-9-]{3,40}$'),
  quem text not null check (pg_catalog.char_length(quem) between 1 and 60),
  aprovaria text not null check (aprovaria in ('sim', 'pouco', 'refaria')),
  nota smallint not null check (nota between 0 and 10),
  gancho smallint not null check (gancho between 1 and 5),
  salvaria smallint not null check (salvaria between 1 and 5),
  mandaria smallint not null check (mandaria between 1 and 5),
  voz smallint not null check (voz between 1 and 5),
  mudaria text not null default '' check (pg_catalog.char_length(mudaria) <= 600),
  exemplo_ouro boolean generated always as (aprovaria = 'sim') stored,
  item jsonb not null check (pg_catalog.jsonb_typeof(item) = 'object' and pg_catalog.octet_length(item::text) <= 40000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint notas_posts_unica unique (amostra_versao, item_id, quem)
);

create index notas_posts_versao on public.notas_posts (amostra_versao, quem);
create index notas_posts_ouro on public.notas_posts (amostra_versao) where exemplo_ouro;

alter table public.notas_posts enable row level security;
revoke all on public.notas_posts from public, anon, authenticated, service_role;
grant select on public.notas_posts to service_role;

-- Grava (ou atualiza) a nota de quem deu. Os dados já chegam validados pelo zod no servidor; aqui só a forma.
create function public.salvar_nota_post(p_versao text, p_item_id text, p_quem text, p_aprovaria text, p_nota integer,
  p_gancho integer, p_salvaria integer, p_mandaria integer, p_voz integer, p_mudaria text, p_item jsonb) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.char_length(coalesce(p_versao, '')) not between 1 and 60
    or coalesce(p_item_id, '') !~ '^[a-z0-9-]{3,40}$'
    or pg_catalog.char_length(pg_catalog.btrim(coalesce(p_quem, ''))) not between 1 and 60
    or p_aprovaria is null or p_aprovaria not in ('sim', 'pouco', 'refaria')
    or p_nota is null or p_nota not between 0 and 10
    or p_gancho is null or p_gancho not between 1 and 5
    or p_salvaria is null or p_salvaria not between 1 and 5
    or p_mandaria is null or p_mandaria not between 1 and 5
    or p_voz is null or p_voz not between 1 and 5
    or pg_catalog.char_length(coalesce(p_mudaria, '')) > 600
    or p_item is null or pg_catalog.jsonb_typeof(p_item) <> 'object' or pg_catalog.octet_length(p_item::text) > 40000
  then raise exception 'invalid post rating' using errcode = '22023'; end if;
  insert into public.notas_posts(amostra_versao, item_id, quem, aprovaria, nota, gancho, salvaria, mandaria, voz, mudaria, item)
    values (p_versao, p_item_id, pg_catalog.btrim(p_quem), p_aprovaria, p_nota, p_gancho, p_salvaria, p_mandaria, p_voz,
      coalesce(p_mudaria, ''), p_item)
    on conflict (amostra_versao, item_id, quem) do update set
      aprovaria = excluded.aprovaria, nota = excluded.nota, gancho = excluded.gancho, salvaria = excluded.salvaria,
      mandaria = excluded.mandaria, voz = excluded.voz, mudaria = excluded.mudaria, item = excluded.item,
      atualizado_em = pg_catalog.now();
  return 'ok';
end $$;
revoke all on function public.salvar_nota_post(text, text, text, text, integer, integer, integer, integer, integer, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.salvar_nota_post(text, text, text, text, integer, integer, integer, integer, integer, text, jsonb)
  to service_role;
