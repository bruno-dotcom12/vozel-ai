// Resposta de erro das rotas de publicar: o erro da conta (status, codigo, erro) mais os campos extras para a tela
// (a lista de problemas da checagem, o motivo da rede).
import { privateError, privateJson } from "@/lib/auth/http";
import { ErroPublicacao } from "./index";

export function erroDePublicacao(error: unknown): Response {
  if (error instanceof ErroPublicacao) return privateJson({ codigo: error.code, erro: error.message, ...error.extra }, error.status);
  return privateError(error);
}
