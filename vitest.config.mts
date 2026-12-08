import { defineConfig } from "vitest/config";
import os from "node:os";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"], environment: "node",
    // Os testes cobrem o fluxo com a criação aberta; tests/criacao-fechada.test.ts cobre a pausa.
    // Rodada 17: o armazém de regras do motor (sem banco, data/regras-motor/regras.json) aponta, nos testes, para um arquivo que não
    // existe: nenhum teste lê o que a equipe aprovou e ligou. Quem precisa de regras aponta o seu (REGRAS_MOTOR_ARQUIVO).
    env: { NEXT_PUBLIC_CRIACAO_ABERTA: "1", REGRAS_MOTOR_ARQUIVO: path.join(os.tmpdir(), `vitest-regras-motor-${process.pid}`, "regras.json") },
    // Folga para a suíte completa em máquina ocupada (o padrão é 5 s); o que cada teste prova não muda.
    testTimeout: 15_000,
    setupFiles: ["tests/setup-telas.ts"] },
});
