// Config exclusiva: o config principal só inclui tests/, fora do escopo de edição deste harness.
import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
  test: { include: ["scripts/r21-validacao-orcamento.test.ts"], environment: "node", maxWorkers: 2 },
});
