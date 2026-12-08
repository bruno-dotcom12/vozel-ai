import { afterEach, describe, expect, it, vi } from "vitest";
import { fotoDoFecho } from "@/lib/render/foto-cena";
afterEach(() => vi.unstubAllEnvs());
const cena={cena:"Friends walking toward the restaurant entrance in natural daylight, wide shot from the sidewalk"};
describe("C5 foto do fecho conforme a escolha",()=>{
 it("OFF preserva repetição da capa mesmo havendo outra foto",()=>{
 for(const v of ["","0"]){vi.stubEnv("DECISOES_BRUNO_R20",v); expect(fotoDoFecho(cena,{capa:"capa",propria:"cena"})).toEqual({src:"capa",iFoto:"capa"});}
 });
 it("ON usa a foto própria da cena",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(fotoDoFecho(cena,{capa:"capa",propria:"cena"})).toEqual({src:"cena",iFoto:"propria"});});
 it("ON não troca cena ainda sem foto pela da capa",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(fotoDoFecho(cena,{capa:"capa",propria:null})).toBeNull();});
 it("ON permite a composição escolhida foto_atras sem outra cena",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(fotoDoFecho({texto:"Venha conhecer"},{capa:"capa",propria:null})).toEqual({src:"capa",iFoto:"capa"});});
 it("sem nenhuma foto não inventa imagem",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(fotoDoFecho(cena,{capa:null,propria:null})).toBeNull();});
});
