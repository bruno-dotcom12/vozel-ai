import {afterEach,expect,it,vi} from "vitest";
import {citacaoComFonte,apoioDaCapa} from "@/lib/render/gancho-capa";
afterEach(()=>vi.unstubAllEnvs());
const p={gancho:"A prática continua",slides:[{titulo:"Ana",texto:"A prática continua"}]};
it("OFF mantém aspas sem fonte",()=>{vi.stubEnv("DECISOES_BRUNO_R20","0");expect(citacaoComFonte(p)).toBe(true);});
it("ON exige fala literal atribuída, não basta ter nome",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(citacaoComFonte(p,["Ana pratica todos os dias"])).toBe(false);expect(citacaoComFonte(p,['Ana disse: “A prática continua”'])).toBe(true);});
it("exemplo ilustrativo não vira fala real",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(citacaoComFonte(p,['Exemplo ilustrativo: Ana disse “A prática continua”'])).toBe(false);});
it("manchete do escritor não ganha aspas da fala distinta",()=>{vi.stubEnv("DECISOES_BRUNO_R20","1");expect(citacaoComFonte({...p,gancho:"Continue praticando"},['Ana disse “A prática continua”'])).toBe(false);});
it("apoio OFF preserva texto, ON capa mostra só gancho",()=>{vi.stubEnv("DECISOES_BRUNO_R20","0");expect(apoioDaCapa(p,p.gancho+".")).toBe(p.gancho+".");vi.stubEnv("DECISOES_BRUNO_R20","1");expect(apoioDaCapa(p,p.gancho+".")).toBe("");expect(apoioDaCapa(p,"Pratique entre aulas")).toBe("");});
