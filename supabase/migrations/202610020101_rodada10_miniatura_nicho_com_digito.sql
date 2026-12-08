-- Rodada 10 (Lente): a miniatura da análise do radar fica em "<nicho>/<post>.webp", e a regra da 0051 só aceitava
-- letras e hífen na pasta (^[a-z-]+/). O nicho saas-b2b tem dígito: toda análise dele dava 23514 e se perdia (0 análises
-- ok em saas-b2b até 01/10). Enquanto esta migração não for aplicada, o código grava a análise sem a miniatura.
-- Só aditiva: a regra nova aceita tudo o que a antiga aceitava, mais dígitos na pasta.
alter table public.nicho_analises drop constraint if exists nicho_analises_miniatura_check;
alter table public.nicho_analises add constraint nicho_analises_miniatura_check
  check (miniatura ~ '^[a-z0-9-]+/[A-Za-z0-9_-]{1,120}\.webp$');
