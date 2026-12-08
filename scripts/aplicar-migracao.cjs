// Aplica uma migração no banco do .env.local (POSTGRES_URL_NON_POOLING) numa transação, sem imprimir segredos.
// Uso: node scripts/aplicar-migracao.cjs supabase/migrations/<arquivo>.sql
// O pg não é dependência do app: instale fora do projeto e aponte NODE_PATH para o node_modules dele.
/* eslint-disable @typescript-eslint/no-require-imports -- script CommonJS para rodar com node puro, fora do app */
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const root = path.join(__dirname, "..");
const env = fs.readFileSync(path.join(root, ".env.local"), "utf8");
const linha = env.split("\n").find((l) => l.startsWith("POSTGRES_URL_NON_POOLING="));
if (!linha) throw new Error("POSTGRES_URL_NON_POOLING ausente no .env.local");
const url = linha.slice(linha.indexOf("=") + 1).trim().replace(/^"|"$/g, "");
const arquivo = process.argv[2];
if (!arquivo) throw new Error("informe o arquivo da migração");
const sql = fs.readFileSync(path.join(root, arquivo), "utf8");

(async () => {
  const c = new Client({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ""), ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query("begin");
    await c.query(sql);
    await c.query("commit");
    console.log("aplicada:", arquivo);
  } catch (e) {
    await c.query("rollback");
    console.error("falhou (nada mudou):", e.message);
    process.exitCode = 1;
  } finally {
    await c.end();
  }
})();
