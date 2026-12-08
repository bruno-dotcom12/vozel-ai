-- Rodada 11, auditoria da noite (A1): créditos honestos no onboarding. O onboarding inteiro (ler o negócio, pesquisar o
-- mercado e escrever a primeira semana) vira um custo só, anunciado no começo e cobrado no "Gerar": a primeira pauta.
-- Ler o negócio (analise_site) e a pesquisa de concorrentes deixam de ser cobrados à parte (o código não debita mais;
-- as linhas ficam na tabela). "Gerar pauta nova" segue com pauta_nova. Só aditiva: uma linha nova na tabela de preços,
-- que o Bruno ajusta no /admin/creditos.

insert into public.creditos_precos(acao, nome, creditos) values
  ('primeira_pauta', 'Primeira pauta', 15)
  on conflict (acao) do nothing;
