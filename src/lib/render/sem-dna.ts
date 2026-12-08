// Puro (sem Node, sem zod): o cliente usa ao montar a URL da arte.

/**
 * O post como vai no ?d= da arte: o viral de origem só com o que a rota precisa para achar o DNA (o `id`) e a `capa`
 * (reserva da R13), sem o DNA visual nem a leitura do vídeo. O DNA real chega a 16 mil caracteres em base64 e, somado
 * ao post, passava do teto da rota (auditoria A6).
 */
export function semDnaNoPayload<P extends { viral_origem?: unknown }>(post: P): P {
  const vo = post.viral_origem as Record<string, unknown> | undefined;
  if (!vo || typeof vo !== "object") return post;
  const { dna: _d, video: _v, apoio: _a, motivo: _m, ...resto } = vo;
  void _d;
  void _v;
  void _a;
  void _m;
  return { ...post, viral_origem: resto };
}
