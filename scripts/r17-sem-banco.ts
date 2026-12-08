// Rodada 17 (Prisma): o que --sem-banco faz de verdade nos scripts que mexem em regras do motor. Sem a flag, o script usa o
// banco real (as migrações 0220 e 0230 estão em produção) e o livro de custos de IA (custos_ia) grava cada chamada paga. Com
// ela, nada toca o banco:
//   - REGRAS_MOTOR_SEM_BANCO=1: o repositório de regras lê e grava em data/regras-motor/regras.json (ou REGRAS_MOTOR_ARQUIVO);
//   - CUSTOS_IA_DESLIGADO=1: o livro de custos de IA não grava (o gasto segue no livro da rodada, scripts/r17-gasto.ts);
//   - as chaves do Supabase saem do ambiente do processo (como no scripts/r17-propor-regras.ts: "nem lê as chaves do banco").
// Chame antes de importar o repositório. Não mexe nas chaves da IA.
export function ligarSemBanco(env: Record<string, string | undefined> = process.env): void {
  env.REGRAS_MOTOR_SEM_BANCO = "1";
  env.CUSTOS_IA_DESLIGADO = "1";
  delete env.NEXT_PUBLIC_SUPABASE_URL;
  delete env.SUPABASE_SERVICE_ROLE_KEY;
}
