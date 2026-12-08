-- Rodada 11 (Vitral, Onda C): material por DM de cada post. Quem comenta a palavra recebe, por DM, o texto aprovado
-- uma vez pelo founder e o PDF do carrossel (guardado no R2; aqui só a chave). Só aditiva. Mesmo padrão da
-- 202609280001: o dono lê pelo RLS (auth.uid()); escrita só pela RPC security definer, executada pela service role no
-- servidor, que revalida o dono. Editar o material aprovado volta para rascunho: nada sai sem nova aprovação.

create table public.material_dm (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  analise_id text not null check (pg_catalog.char_length(analise_id) between 1 and 100),
  post_id text not null check (pg_catalog.char_length(post_id) between 1 and 100),
  palavra text not null check (palavra ~ '^[A-Z0-9]{3,30}$'),
  texto_dm text not null check (pg_catalog.char_length(texto_dm) between 1 and 600),
  contato jsonb not null check (pg_catalog.jsonb_typeof(contato) = 'object' and pg_catalog.octet_length(contato::text) <= 1000),
  pdf_chave text check (pdf_chave is null or (pdf_chave like 'materiais/%' and pg_catalog.char_length(pdf_chave) <= 300)),
  aprovado_em timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (workspace_id, analise_id, post_id),
  constraint material_aprovado_tem_pdf check (aprovado_em is null or pdf_chave is not null)
);

alter table public.material_dm enable row level security;

revoke all on public.material_dm from public, anon, authenticated;
grant select on public.material_dm to authenticated;
grant select on public.material_dm to service_role;
revoke insert, update, delete on public.material_dm from service_role;

create policy material_dm_owner on public.material_dm for select to authenticated
  using (exists (select 1 from public.workspaces w where w.id = material_dm.workspace_id and w.owner_user_id = (select auth.uid())));

-- Grava o material. p_aprovar = false: rascunho (aprovado_em nulo). p_aprovar = true: aprova com a chave do PDF.
create function public.salvar_material_dm(p_actor_user_id uuid, p_workspace_id uuid, p_analise_id text, p_post_id text,
  p_material jsonb, p_aprovar boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.material_dm%rowtype;
begin
  if p_actor_user_id is null or not exists
    (select 1 from public.workspaces where id = p_workspace_id and owner_user_id = p_actor_user_id)
  then return pg_catalog.jsonb_build_object('status', 'missing'); end if;
  if p_material is null or pg_catalog.jsonb_typeof(p_material) <> 'object' or pg_catalog.octet_length(p_material::text) > 4000
    or p_aprovar is null or (p_aprovar and coalesce(p_material->>'pdf_chave', '') = '')
  then raise exception 'invalid material body' using errcode = '22023'; end if;
  insert into public.material_dm(workspace_id, analise_id, post_id, palavra, texto_dm, contato, pdf_chave, aprovado_em)
    values (p_workspace_id, p_analise_id, p_post_id, p_material->>'palavra', p_material->>'texto_dm', p_material->'contato',
      case when p_aprovar then p_material->>'pdf_chave' else null end, case when p_aprovar then pg_catalog.now() else null end)
    on conflict (workspace_id, analise_id, post_id) do update set
      palavra = excluded.palavra, texto_dm = excluded.texto_dm, contato = excluded.contato,
      pdf_chave = case when p_aprovar then excluded.pdf_chave else public.material_dm.pdf_chave end,
      aprovado_em = excluded.aprovado_em, atualizado_em = pg_catalog.now()
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'material', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.salvar_material_dm(uuid, uuid, text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.salvar_material_dm(uuid, uuid, text, text, jsonb, boolean) to service_role;
