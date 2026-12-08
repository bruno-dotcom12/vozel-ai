-- Rodada 7: 13 nichos novos, aprovados pelo Bruno.
-- - Profissionais liberais: advocacia, contabilidade, arquitetura, consultoria.
-- - Saúde e bem-estar: odontologia, estetica, nutricao, psicologia, fitness.
-- - Varejo e consumo: moda, beleza, alimentacao, pets.
-- Só aditiva: alarga os checks de nicho das tabelas que guardam o nicho (base curada, radar e métricas). Nenhum dado
-- muda, e os 8 nichos de antes continuam valendo. Os nomes são os que o Postgres deu aos checks inline das migrações
-- 0050, 0051 e 0052 (<tabela>_nicho_check).

alter table public.virais drop constraint if exists virais_nicho_check;
alter table public.virais add constraint virais_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets'));

alter table public.nicho_perfis drop constraint if exists nicho_perfis_nicho_check;
alter table public.nicho_perfis add constraint nicho_perfis_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets'));

alter table public.nicho_posts drop constraint if exists nicho_posts_nicho_check;
alter table public.nicho_posts add constraint nicho_posts_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets'));

alter table public.nicho_analises drop constraint if exists nicho_analises_nicho_check;
alter table public.nicho_analises add constraint nicho_analises_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets'));

-- publicacao_metricas.nicho pode ser nulo (métrica de post sem nicho conhecido): o check continua deixando.
alter table public.publicacao_metricas drop constraint if exists publicacao_metricas_nicho_check;
alter table public.publicacao_metricas add constraint publicacao_metricas_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets'));
