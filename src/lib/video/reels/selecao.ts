// Escolha dos Reels virais do radar para o teste Gemini x Claude (Rodada 7, 5b): N por nicho, no máximo M do mesmo
// perfil (para não medir um só jeito de editar), português primeiro, depois o mais acima do normal do perfil. Nicho
// com menos Reels que N cede a vaga ao outro, até completar o total.

export interface ReelCandidato {
  id: string;
  nicho: string;
  usuario: string;
  multiplo: number | null;
  idioma: string | null;
  analise_ok?: boolean;
  tema_do_nicho?: boolean | null;
}

const ordem = (a: ReelCandidato, b: ReelCandidato) =>
  Number(b.idioma === "pt") - Number(a.idioma === "pt") || (b.multiplo ?? 0) - (a.multiplo ?? 0) || a.id.localeCompare(b.id);

export function escolherReels(
  candidatos: ReelCandidato[],
  op: { nichos: string[]; porNicho: number; maxPorPerfil: number },
): ReelCandidato[] {
  const total = op.nichos.length * op.porNicho;
  const porPerfil = new Map<string, number>();
  const escolhidos: ReelCandidato[] = [];
  const cabe = (c: ReelCandidato) => (porPerfil.get(`${c.nicho}/${c.usuario}`) ?? 0) < op.maxPorPerfil;
  const pegar = (c: ReelCandidato) => {
    escolhidos.push(c);
    porPerfil.set(`${c.nicho}/${c.usuario}`, (porPerfil.get(`${c.nicho}/${c.usuario}`) ?? 0) + 1);
  };
  const ordenados = [...candidatos].filter((c) => op.nichos.includes(c.nicho)).sort(ordem);
  for (const nicho of op.nichos) {
    for (const c of ordenados.filter((x) => x.nicho === nicho)) {
      if (escolhidos.filter((e) => e.nicho === nicho).length >= op.porNicho) break;
      if (cabe(c)) pegar(c);
    }
  }
  // Sobra de vaga: completa com o que restou (qualquer nicho), ainda respeitando o teto por perfil.
  for (const c of ordenados) {
    if (escolhidos.length >= total) break;
    if (!escolhidos.includes(c) && cabe(c)) pegar(c);
  }
  return escolhidos;
}
