// O texto escrito no vídeo e a instrução de gravação de uma cena de roteiro, separados (Rodada 8). Sem dependência do
// resto do motor: a tela do roteiro usa o mesmo corte para as pautas de antes, que misturavam os dois em "tela".

/** Começo de instrução de gravação (não de texto escrito no vídeo): quem aparece, o que mostrar, como enquadrar. */
const DIRECAO =
  /^(o |a )?(founders?|voce (olhando|segurando|mostrando|apontando|falando|sentad[oa]|em pe|de frente|caminhando)|close|plano (aberto|fechado|detalhe|medio)|corte (para|seco)|corta para|camera|mostr(a|ar|e|ando)|aparece|b-?roll|imagem d|cena d|grav(e|ar|ando)|olhando|segurando|apontando|de frente|sentad[oa]|em pe|maos? (segurando|mostrando|apontando)|print d|zoom|enquadr\w*|transicao|tela do celular|tela dividida|selfie)\b/;

/**
 * Separa o texto escrito no vídeo da instrução para o founder (Rodada 8). O texto perde o prefixo "Texto na tela:" e
 * as aspas; texto que é direção de gravação ("Founder olhando para a câmera", "Mostrar o pote") vai para o como
 * gravar, que trata o founder por "você". Vazio sai como campo ausente.
 */
export function separarTelaDeComoGravar(tela: string, comoGravar: string): { tela?: string; como_gravar?: string } {
  let t = tela.replace(/\s+/g, " ").trim().replace(/^(texto\s+(escrito\s+)?(na\s+tela|no\s+v[ií]deo)|escrito\s+no\s+v[ií]deo|na\s+tela)\s*:\s*/i, "").replace(/^["“”']+|["“”']+$/g, "").trim();
  let como = comoGravar.replace(/\s+/g, " ").trim().replace(/^(como\s+gravar|dire[cç][aã]o)\s*:\s*/i, "").trim();
  if (t && DIRECAO.test(t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase())) {
    como = como ? `${como.replace(/[.;,]+$/, "")}. ${t}` : t;
    t = "";
  }
  como = como.replace(/\bFounders?\b/g, "Você").replace(/\bfounders?\b/g, "você");
  return { ...(t ? { tela: t } : {}), ...(como ? { como_gravar: como } : {}) };
}

