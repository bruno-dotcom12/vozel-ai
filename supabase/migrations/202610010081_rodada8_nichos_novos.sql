-- Rodada 8: os 14 nichos novos com lista do radar completa (docs/pesquisa/nichos-novos-rodada-8.md).
-- - Saúde e bem-estar: medicina, fisioterapia.
-- - Profissionais liberais: seguros, imobiliario, fotografia.
-- - Serviços e experiências: turismo, hotelaria, escolas.
-- - Varejo e consumo: automotivo, artesanato, maternidade-infantil.
-- - Indústria e negócios B2B: agro, ti-servicos, franquias.
-- Os 10 com lista incompleta ficam de fora (data/radar/novos/). Só aditiva: mesmo formato da 202610010059, com os 14
-- somados aos 21 de lá. Nenhum dado muda. A semeadura dos perfis (data/radar/<id>.json) é no deploy, pelo Maestro.

alter table public.virais drop constraint if exists virais_nicho_check;
alter table public.virais add constraint virais_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias'));

alter table public.nicho_perfis drop constraint if exists nicho_perfis_nicho_check;
alter table public.nicho_perfis add constraint nicho_perfis_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias'));

alter table public.nicho_posts drop constraint if exists nicho_posts_nicho_check;
alter table public.nicho_posts add constraint nicho_posts_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias'));

alter table public.nicho_analises drop constraint if exists nicho_analises_nicho_check;
alter table public.nicho_analises add constraint nicho_analises_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias'));

-- publicacao_metricas.nicho pode ser nulo (métrica de post sem nicho conhecido): o check continua deixando.
alter table public.publicacao_metricas drop constraint if exists publicacao_metricas_nicho_check;
alter table public.publicacao_metricas add constraint publicacao_metricas_nicho_check check (nicho in (
  'saas-b2b', 'fintech', 'healthtech', 'edtech', 'ecommerce-dtc', 'marketing-agencias', 'servicos-locais', 'ia-dev',
  'advocacia', 'contabilidade', 'arquitetura', 'consultoria',
  'odontologia', 'estetica', 'nutricao', 'psicologia', 'fitness',
  'moda', 'beleza', 'alimentacao', 'pets',
  'medicina', 'fisioterapia', 'seguros', 'imobiliario', 'fotografia',
  'turismo', 'hotelaria', 'escolas', 'automotivo', 'artesanato', 'maternidade-infantil',
  'agro', 'ti-servicos', 'franquias'));
