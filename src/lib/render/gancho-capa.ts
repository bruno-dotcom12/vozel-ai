/** O gancho escolhido é a manchete da capa. Fora do experimento, contrato anterior. */
export function ganchoDaCapa(post: { gancho?: string }): string | null {
  return process.env.DECISOES_BRUNO_R20 === "1" && post.gancho?.trim() ? post.gancho : null;
}
export const tituloDaCapa = (post: { gancho?: string }, titulo?: string) => ganchoDaCapa(post) ?? (titulo || post.gancho || "");

/** Decisão de 10/10: capa tem uma mensagem, o gancho; apoio segue salvo no post. */
export function apoioDaCapa(post: {gancho?: string}, texto: string): string {
 void post;
 return process.env.DECISOES_BRUNO_R20 === "1" ? "" : texto;
}

/** Aspas só para fala literal atribuída no mesmo trecho real; referência de layout não é fonte. */
export function citacaoComFonte(post: {gancho?: string; slides: readonly {titulo?:string;texto?:string}[]}, fontes: readonly string[] = []): boolean {
 if(process.env.DECISOES_BRUNO_R20!=="1")return true;
 const s=post.slides[0];if(!s?.titulo?.trim()||!s.texto?.trim())return false;
 const normal=(t:string)=>t.trim().replace(/\s+/g," ").toLocaleLowerCase("pt-BR");
 const frase=normal(s.texto),quem=normal(s.titulo),gancho=ganchoDaCapa(post);
 if(gancho&&normal(gancho)!==frase)return false;
 return fontes.some(f=>{const t=normal(f);return !/ilustrativ|fict[ií]ci|simula[cç][aã]o|hipot[eé]tic/.test(t)&&t.includes(quem)&&(t.includes('“'+frase+'”')||t.includes('"'+frase+'"'));});
}
