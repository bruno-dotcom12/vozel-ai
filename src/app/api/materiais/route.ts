import { z } from "zod";
import { provedorConfigurado } from "@/lib/llm";
import { MSG_CRIACAO_FECHADA } from "@/lib/criacao";
import { criacaoLiberada } from "@/lib/auth/acesso-sessao";
import { erro } from "@/lib/http";
import { validarArquivo } from "@/lib/contexto/arquivos";
import { extrairMaterial } from "@/lib/contexto/extrair";
import { ErroContexto, respostaErro } from "@/lib/contexto/erros";
import { lerCorpoLimitado, protegerOrigem, reservarContexto } from "@/lib/contexto/requisicao";
import { marcarCusto } from "@/lib/llm/medidor";

export const runtime = "nodejs";
export const maxDuration = 60;
const textoSchema = z.object({ nome: z.string().trim().min(1).max(160), origem: z.enum(["notion", "granola", "outro"]), texto: z.string().trim().min(1).max(20_000) }).strict();

export async function POST(req: Request) {
  marcarCusto({ rota: "materiais" });
  // Criação fechada: só quem tem acesso liberado (convite) passa.
  if (!(await criacaoLiberada())) return erro(MSG_CRIACAO_FECHADA, 503);
  let liberar: (() => void) | undefined;
  try {
    protegerOrigem(req);
    // Localhost: shared quota. Only trust platform-provided IP when deployed on Vercel.
    liberar = reservarContexto(process.env.VERCEL ? req.headers.get("x-real-ip") ?? "local" : "local");
    const type = req.headers.get("content-type") ?? "";
    const multipart = type.startsWith("multipart/form-data;");
    if (!multipart && !type.startsWith("application/json")) throw new ErroContexto("Envie arquivo ou texto.", 415);
    const bytes = await lerCorpoLimitado(req, multipart ? 3_200_000 : 100_000);
    let input;
    if (multipart) {
      let form: FormData;
      try { form = await new Response(bytes as BodyInit, { headers: { "content-type": type } }).formData(); } catch { throw new ErroContexto("Envio de arquivo inválido."); }
      const file = form.get("arquivo");
      const tipo = form.get("tipo");
      const campos = [...form.keys()];
      const soComTipo = campos.length === 1 || (campos.length === 2 && campos.includes("tipo"));
      if (!(file instanceof File) || !soComTipo || !file.name.trim() || file.name.length > 160) throw new ErroContexto("Envie um arquivo por vez, com nome de até 160 caracteres.");
      if (tipo !== null && tipo !== "logo") throw new ErroContexto("Tipo de envio inválido.");
      // Upload marcado como logo da empresa: mesma leitura por IA de imagem, só muda o rótulo de origem.
      const origem: "logo" | "arquivo" = tipo === "logo" ? "logo" : "arquivo";
      input = { nome: file.name, origem, arquivo: await validarArquivo(file) };
    } else {
      let json: unknown;
      try { json = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new ErroContexto("Texto inválido."); }
      const p = textoSchema.safeParse(json);
      if (!p.success) throw new ErroContexto("Preencha o nome e um texto de até 20 mil caracteres.");
      input = p.data;
    }
    const material = await extrairMaterial(input, provedorConfigurado("contexto"));
    return Response.json({ material }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return respostaErro(e); } finally { liberar?.(); }
}
