// Rodada 10 (A3): nomes de pessoa e de bicho, para o portão achar personagem inventado (nome que não está na memória
// nem nos materiais da marca) sem confundir com lugar ou marca, e a lista fixa de nomes batidos que o motor nunca usa
// para personagem inventado. Nada aqui vem de outra conta (decisão do Maestro: privacidade).

/**
 * Nomes batidos no estoque antigo (Marlene em 6 marcas, Camila, Renata em 3...): vão ao prompt como "nunca invente
 * estes". Com material real da marca (a cliente se chama Marlene), o nome vale.
 */
export const NOMES_BATIDOS = [
  "Marlene", "Camila", "Rogério", "Antônio", "Renata", "Patrícia", "Fernanda", "Juliana", "Marcelo", "Zélia", "Davi",
  "Ana", "Maria", "João", "José", "Carlos", "Lúcia", "Sandra", "Paulo", "Ricardo", "Beatriz", "Rosane", "Marina",
  "Argemiro", "Almir", "Rosa", "Cláudia", "Márcia", "Helena", "Joana", "Bidu", "Thor", "Luna", "Mel",
];

// Rodada 13: o cenário inventado (tipo de cliente, negócio, empresa) não tem lista: a regra geral mora em cenarios.ts.

/** Nomes próprios comuns no Brasil (sem acento, minúsculos). Não é lista completa: pega o personagem típico. */
const PESSOAS = `
ana maria joao jose antonio francisco carlos paulo pedro lucas luiz marcos luis gabriel rafael daniel marcelo bruno
eduardo felipe raimundo rodrigo manoel mateus andre fernando fabio leonardo gustavo guilherme leandro tiago anderson
ricardo marcio jorge alexandre roberto edson diego vitor sergio claudio matheus thiago joaquim geraldo adriano luciano
julio renato alex vinicius rogerio samuel ronaldo mario flavio douglas igor davi manuel jefferson cicero victor miguel
robson mauricio danilo henrique caio reginaldo arthur heitor bernardo enzo lorenzo theo nicolas murilo otavio benicio
argemiro almir valdir valter wagner wellington wilson nelson ivan hugo saulo silvio sebastiao severino osvaldo orlando
nilton milton juliano juscelino hamilton ernesto edmilson domingos dirceu benedito ademir acacio alberto alfredo
marlene camila renata patricia fernanda juliana zelia lucia sandra beatriz rosane marina claudia marcia helena joana
francisca antonia adriana juliana marcia aline sandra camila amanda bruna jessica leticia julia luciana vanessa mariana
gabriela vera rita sonia simone tatiana larissa cristiane daniela debora eliane fatima raquel rosangela regina carla
priscila natalia tereza alessandra andreia cristina michele luana jaqueline rosana ester paula sueli vitoria isabela
manuela alice laura valentina heloisa sophia sofia livia cecilia lara giovana eduarda yasmin isadora rafaela emanuelly
clara rosa graca gloria aurora dora nina lais lia elaine eliana denise silvia solange tania vania ivone irene iracema
ines ingrid joice josiane kelly lorena luiza marta neide nair olga rose rute selma shirley tais telma valeria viviane
zilda dalva darci dulce edna elza geni ilda jandira lourdes madalena mafalda neusa noemia odete rosalia rosemeire
`;
/** Nomes comuns de bicho de estimação. */
const BICHOS = "bidu thor luna mel bob rex max nina pipoca paçoca pacoca toddy fred meg lola belinha frida simba nico bolinha amora pandora tobias tom zeca chico pretinha";

const lista = (t: string) => new Set(t.split(/\s+/).map((w) => w.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()).filter(Boolean));
export const NOMES_COMUNS = new Set([...lista(PESSOAS), ...lista(BICHOS)]);

/** Nomes que também são palavra comum ("Mel puro", "Rosa é a cor"): só contam depois de artigo ou tratamento. */
export const NOMES_AMBIGUOS = new Set(["mel", "rosa", "clara", "graca", "gloria", "aurora", "vitoria", "luz", "flor", "amora", "pipoca", "pacoca", "bolinha", "pretinha", "max", "tom", "nina", "dora", "regina", "rose", "paula", "lia", "rex", "ester", "alice", "laura"]);
