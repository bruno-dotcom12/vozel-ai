// Pasta local do teste Gemini x Claude (fora do git; apagar no fim do teste).
import path from "node:path";

export const PASTA_TESTE = path.resolve(process.env.PASTA_TESTE_VIDEO || ".teste-video");
