// Hash determinístico sem Node (FNV-1a em 4 passadas, 32 hex): o motor de legenda roda também no navegador (a prévia), onde node:crypto não existe.
export function createHash(texto: string): string {
  let out = "";
  for (let seed = 0; seed < 4; seed++) {
    let h = 0x811c9dc5 ^ (seed * 0x9e3779b1);
    for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}
