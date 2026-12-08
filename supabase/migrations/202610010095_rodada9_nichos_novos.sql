-- Rodada 9 (decisão do Bruno): os 10 nichos que faltavam entram no motor, com a lista do radar ainda curta (menos de
-- 30 perfis por nicho; completa quando houver cota de busca).
-- - Saúde e bem-estar: farmacia.
-- - Profissionais liberais: financas-pessoais, rh-carreira.
-- - Serviços e experiências: eventos, autoescola, musica.
-- - Indústria e negócios B2B: construcao, energia-solar, industria, logistica.
-- Só aditiva: mesmo formato da 202610010081 (a versão mais recente dos checks), com os 10 somados aos 35 de lá. Nenhum
-- dado muda. A semeadura dos perfis (data/radar/<id>.json) é no deploy, pelo Maestro.

alter table public.virais drop constraint if exists virais_nicho_check;
alter table public.virais add constraint virais_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias',
  'farmacia', 'financas-pessoais', 'rh-carreira', 'eventos', 'autoescola', 'musica',
  'construcao', 'energia-solar', 'industria', 'logistica'));

alter table public.nicho_perfis drop constraint if exists nicho_perfis_nicho_check;
alter table public.nicho_perfis add constraint nicho_perfis_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias',
  'farmacia', 'financas-pessoais', 'rh-carreira', 'eventos', 'autoescola', 'musica',
  'construcao', 'energia-solar', 'industria', 'logistica'));

alter table public.nicho_posts drop constraint if exists nicho_posts_nicho_check;
alter table public.nicho_posts add constraint nicho_posts_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias',
  'farmacia', 'financas-pessoais', 'rh-carreira', 'eventos', 'autoescola', 'musica',
  'construcao', 'energia-solar', 'industria', 'logistica'));

alter table public.nicho_analises drop constraint if exists nicho_analises_nicho_check;
alter table public.nicho_analises add constraint nicho_analises_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias',
  'farmacia', 'financas-pessoais', 'rh-carreira', 'eventos', 'autoescola', 'musica',
  'construcao', 'energia-solar', 'industria', 'logistica'));

-- publicacao_metricas.nicho pode ser nulo (métrica de post sem nicho conhecido): o check continua deixando.
alter table public.publicacao_metricas drop constraint if exists publicacao_metricas_nicho_check;
alter table public.publicacao_metricas add constraint publicacao_metricas_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias',
  'farmacia', 'financas-pessoais', 'rh-carreira', 'eventos', 'autoescola', 'musica',
  'construcao', 'energia-solar', 'industria', 'logistica'));
