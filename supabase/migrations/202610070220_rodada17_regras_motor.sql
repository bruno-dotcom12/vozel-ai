-- Rodada 17 (Forja, item 1 do pedido da Fase 1): as regras do motor que nascem das notas do Bruno. ESCRITA, NÃO
-- APLICADA: o Maestro aplica. Só aditiva. Os campos e os limites são os de regraMotorSchema (src/lib/regras-motor/
-- contrato.ts); mudou lá, mude aqui (tests/r17-regras-migracao.test.ts confere).
--
-- A regra é do motor inteiro (todas as contas), nunca de uma marca: não há workspace_id. Ninguém lê ou escreve pela API
-- pública: RLS ligado e sem política para anon e authenticated, como o radar e o acervo do Instagram. O servidor lê pela
-- service role (src/lib/regras-motor/repositorio.ts) e escreve só pelas duas funções abaixo, security definer.
-- Caminho de uma regra: proposta (validada, esperando o Bruno) → aprovada (ou recusada) → ligada (passou na prova curta)
-- ou reprovada_na_prova → desligada (o Bruno desligou). O motor lê só as ligadas.
--
-- Colunas jsonb: alcance (etapas e formatos), pergunta (a pergunta nova do avaliador, ou null), origem (as citações das
-- notas), proposta (como saiu do proponente, antes da edição), sob_medida (a trava), validacao (a Prisma) e prova (os
-- pares com e sem a regra). principio e pergunta valem o que o Bruno editou.

create table public.regras_motor (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  estado text not null default 'proposta' check (estado in ('proposta', 'recusada', 'aprovada', 'ligada', 'reprovada_na_prova', 'desligada')),
  principio text not null check (pg_catalog.char_length(principio) between 20 and 400),
  pergunta jsonb check (
    pergunta is null or (pg_catalog.jsonb_typeof(pergunta) = 'object'
      and pg_catalog.char_length(pergunta->>'texto') between 10 and 600
      and pg_catalog.octet_length(pergunta::text) <= 4000)),
  alcance jsonb not null check (
    pg_catalog.jsonb_typeof(alcance) = 'object' and pg_catalog.jsonb_typeof(alcance->'etapas') = 'array'
      and pg_catalog.octet_length(alcance::text) <= 4000),
  origem jsonb not null check (pg_catalog.jsonb_typeof(origem) = 'array' and pg_catalog.octet_length(origem::text) <= 60000),
  proposta jsonb not null check (pg_catalog.jsonb_typeof(proposta) = 'object' and pg_catalog.octet_length(proposta::text) <= 20000),
  sob_medida jsonb not null check (pg_catalog.jsonb_typeof(sob_medida) = 'object' and pg_catalog.octet_length(sob_medida::text) <= 8000),
  validacao jsonb check (
    validacao is null or (pg_catalog.jsonb_typeof(validacao) = 'object' and pg_catalog.octet_length(validacao::text) <= 20000)),
  prova jsonb check (prova is null or (pg_catalog.jsonb_typeof(prova) = 'object' and pg_catalog.octet_length(prova::text) <= 30000)),
  comentario_bruno text check (comentario_bruno is null or pg_catalog.char_length(comentario_bruno) <= 2000),
  criada_em timestamptz not null default pg_catalog.now(),
  decidida_em timestamptz,
  ligada_em timestamptz,
  -- Só a proposta ainda não foi decidida; só a ligada (e a desligada depois dela) tem data de ligação.
  check (estado = 'proposta' or decidida_em is not null),
  check (ligada_em is null or estado in ('ligada', 'desligada'))
);

create index regras_motor_estado on public.regras_motor (estado, criada_em desc);

alter table public.regras_motor enable row level security;
revoke all on public.regras_motor from public, anon, authenticated;
grant select on public.regras_motor to service_role;
revoke insert, update, delete on public.regras_motor from service_role;

-- Cria uma regra no estado 'proposta' (o proponente, depois da trava e da validação).
create function public.criar_regra_motor(p_regra jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.regras_motor%rowtype;
begin
  if p_regra is null or pg_catalog.jsonb_typeof(p_regra) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_regra) k
      where k not in ('id', 'principio', 'pergunta', 'alcance', 'origem', 'proposta', 'sob_medida', 'validacao', 'criada_em'))
    or coalesce(p_regra->>'principio', '') = ''
  then raise exception 'invalid motor rule' using errcode = '22023'; end if;
  insert into public.regras_motor (id, principio, pergunta, alcance, origem, proposta, sob_medida, validacao, criada_em)
    values (
      coalesce((p_regra->>'id')::uuid, pg_catalog.gen_random_uuid()),
      p_regra->>'principio',
      nullif(p_regra->'pergunta', 'null'::jsonb),
      p_regra->'alcance',
      p_regra->'origem',
      p_regra->'proposta',
      p_regra->'sob_medida',
      nullif(p_regra->'validacao', 'null'::jsonb),
      coalesce((p_regra->>'criada_em')::timestamptz, pg_catalog.now()))
    returning * into linha;
  return pg_catalog.to_jsonb(linha);
end $$;
revoke all on function public.criar_regra_motor(jsonb) from public, anon, authenticated;
grant execute on function public.criar_regra_motor(jsonb) to service_role;

-- Muda uma regra só se ela ainda está num dos estados de p_de (compare-and-set: duas abas ou a prova e o Bruno ao mesmo
-- tempo não se atropelam). Só os campos que a decisão e a prova mexem; chave ausente deixa a coluna como está. Devolve
-- { status: 'ok' | 'nao_achou' | 'estado_mudou', regra }.
create function public.mudar_regra_motor(p_id uuid, p_de text[], p_campos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare linha public.regras_motor%rowtype;
begin
  if p_id is null or p_de is null or p_campos is null or pg_catalog.jsonb_typeof(p_campos) <> 'object'
    or exists (select 1 from pg_catalog.jsonb_object_keys(p_campos) k
      where k not in ('estado', 'principio', 'pergunta', 'sob_medida', 'validacao', 'prova', 'comentario_bruno', 'decidida_em', 'ligada_em'))
  then raise exception 'invalid motor rule change' using errcode = '22023'; end if;
  select * into linha from public.regras_motor where id = p_id for update;
  if not found then return pg_catalog.jsonb_build_object('status', 'nao_achou'); end if;
  if not (linha.estado = any (p_de)) then
    return pg_catalog.jsonb_build_object('status', 'estado_mudou', 'regra', pg_catalog.to_jsonb(linha));
  end if;
  update public.regras_motor set
    estado = coalesce(p_campos->>'estado', estado),
    principio = coalesce(p_campos->>'principio', principio),
    pergunta = case when p_campos ? 'pergunta' then nullif(p_campos->'pergunta', 'null'::jsonb) else pergunta end,
    sob_medida = case when p_campos ? 'sob_medida' then p_campos->'sob_medida' else sob_medida end,
    validacao = case when p_campos ? 'validacao' then nullif(p_campos->'validacao', 'null'::jsonb) else validacao end,
    prova = case when p_campos ? 'prova' then nullif(p_campos->'prova', 'null'::jsonb) else prova end,
    comentario_bruno = case when p_campos ? 'comentario_bruno' then p_campos->>'comentario_bruno' else comentario_bruno end,
    decidida_em = case when p_campos ? 'decidida_em' then (p_campos->>'decidida_em')::timestamptz else decidida_em end,
    ligada_em = case when p_campos ? 'ligada_em' then (p_campos->>'ligada_em')::timestamptz else ligada_em end
    where id = p_id
    returning * into linha;
  return pg_catalog.jsonb_build_object('status', 'ok', 'regra', pg_catalog.to_jsonb(linha));
end $$;
revoke all on function public.mudar_regra_motor(uuid, text[], jsonb) from public, anon, authenticated;
grant execute on function public.mudar_regra_motor(uuid, text[], jsonb) to service_role;
