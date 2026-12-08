// Rodada 17: os testes não leem o arquivo de regras do repositório. Sem banco, o motor lê as regras ligadas de
// data/regras-motor/regras.json (o armazém de desenvolvimento, que a equipe atualiza ao aprovar e provar uma regra). Em
// 07/10 a regra 038ed41e foi ligada ali e dois testes de tests/motor-aprendizado.test.ts passaram a falhar: o motor
// punha o princípio no começo do pedido de reescrita, e o modelo falso desses testes reconhece o pedido por "POSTS:".
// Nenhum teste pode depender do que a equipe aprovou hoje: a configuração do vitest aponta o armazém para um arquivo que não
// existe, e quem precisa de regras (r17-regras-*) aponta o seu, como já fazia.
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { limparCacheDasRegras, listarRegras, regrasLigadas } from "@/lib/regras-motor/repositorio";

afterEach(() => {
  vi.unstubAllEnvs();
  limparCacheDasRegras();
});

describe("o armazém de regras dos testes", () => {
  it("o arquivo padrão dos testes não é o do repositório", () => {
    const doRepositorio = path.join(process.cwd(), "data", "regras-motor", "regras.json");
    expect(process.env.REGRAS_MOTOR_ARQUIVO).toBeTruthy();
    expect(path.resolve(process.env.REGRAS_MOTOR_ARQUIVO!)).not.toBe(doRepositorio);
  });

  it("sem banco e sem stub, o motor não vê nenhuma regra (mesmo havendo uma ligada no arquivo do repositório)", async () => {
    for (const v of ["DEMO_MODE", "NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VERCEL", "REGRAS_MOTOR_SEM_BANCO"]) vi.stubEnv(v, "");
    limparCacheDasRegras();
    expect(await listarRegras()).toEqual([]);
    expect(await regrasLigadas()).toEqual([]);
  });
});
