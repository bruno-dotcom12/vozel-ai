// Banca cega do gancho sem roteiro (Rodada 7): 6 falas de founders de nichos diferentes, no jeito falado (com éé,
// repetição e saudação). Para cada uma, o gancho de hoje (primeira ideia dita, depois da edição automática) e o novo
// (Haiku com os ganchos dos Reels do nicho no radar, pelo mesmo aplicarGanchoPelaIa do produto). Grava o resultado e
// a folha cega (A/B sorteados, sem dizer qual é qual) em .teste-video/banca-gancho/.
//
//   npx tsx --env-file=.env.local scripts/video-teste/banca-gancho.ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { clienteRadar } from "../../src/lib/radar/analise-banco";
import type { Palavra, Transcricao } from "../../src/lib/video/contrato";
import { edicaoAutomatica } from "../../src/lib/video/edicao-auto";
import { aplicarGanchoPelaIa, ganchosDoNicho } from "../../src/lib/video/gancho-ia";
import { palavrasFinais } from "../../src/lib/video/legenda";
import { PASTA_TESTE } from "./comum";

export const FALAS: { nicho: string; quem: string; fala: string }[] = [
  {
    nicho: "healthtech",
    quem: "nutricionista",
    fala: "Oi gente, tudo bem? Éé, hoje eu quero falar de uma coisa que eu vejo toda semana no consultório. A paciente chega e fala: eu cortei o pão, cortei o arroz e não emagreci. E aí eu pergunto o que ela come às dez da noite. Porque o problema quase nunca é o pão. É o que ela belisca depois do jantar, quando tá cansada. Então antes de cortar o carboidrato, anota por três dias tudo que você come depois das oito da noite. Só isso. Depois me conta.",
  },
  {
    nicho: "ecommerce-dtc",
    quem: "dona de loja online de roupa",
    fala: "Então, éé, eu tenho uma loja online de roupa feminina há quatro anos. E no ano passado eu quase quebrei por causa do frete grátis. Eu achava que frete grátis vendia mais. E vendia, vendia mesmo. Só que eu tava pagando o frete de peça de cinquenta reais. Aí eu fiz uma coisa simples: frete grátis só acima de duzentos reais. O ticket médio subiu e as vendas não caíram. Se você tem loja, faz essa conta hoje.",
  },
  {
    nicho: "ia-dev",
    quem: "desenvolvedor",
    fala: "Fala pessoal. Eu sou desenvolvedor há dez anos e, e vou ser sincero com vocês. Eu tinha medo de a IA tirar meu emprego. Aí eu passei um mês usando IA pra escrever código todo dia. E o que eu descobri é que ela escreve rápido, mas erra muito em coisa que o cliente pediu. Quem sabe explicar o problema direito ganha. Então o que eu tô estudando agora não é programação, é conversar com o cliente.",
  },
  {
    nicho: "edtech",
    quem: "professora de inglês",
    fala: "Olá, olá. Éé, eu dou aula de inglês há doze anos e a pergunta que eu mais ouço é: por que eu estudo e não consigo falar? E a resposta é chata. Você estuda lendo e ouvindo, mas nunca treina falando. Falar é outro músculo. Então faz o seguinte: grava um áudio de um minuto por dia em inglês, falando do seu dia. Ninguém precisa ouvir. Em trinta dias você vai perceber a diferença.",
  },
  {
    nicho: "marketing-agencias",
    quem: "dono de agência",
    fala: "Bom dia. Eu tenho uma agência pequena, somos em cinco. E eu perdi o maior cliente que a gente tinha. E não foi por resultado, o resultado tava bom. Foi porque eu mandava relatório bonito e nunca ligava pra ele. Um concorrente ligou toda sexta-feira por dez minutos e levou o cliente. Desde então toda sexta eu ligo pros meus clientes. Dez minutos. Relatório ninguém lê, ligação todo mundo atende.",
  },
  {
    nicho: "fintech",
    quem: "contador de MEI",
    fala: "Então, deixa eu falar uma coisa rápida pra quem é MEI. Éé, eu, eu atendo MEI faz seis anos e o erro que eu mais vejo é misturar a conta da empresa com a conta pessoal. Aí chega no fim do mês, a pessoa não sabe se teve lucro ou se só pagou as contas de casa. Abre uma conta só da empresa, é de graça na maioria dos bancos, e paga um salário fixo pra você. Pronto. Em três meses você sabe se o seu negócio dá lucro.",
  },
  // Banca 3: falas novas, nunca usadas para ajustar o pedido nem as travas (para ver se o ganho vale fora das 6).
  {
    nicho: "healthtech",
    quem: "psicóloga (nova)",
    fala: "Oi, gente. Eu sou psicóloga há oito anos e tem uma frase que eu escuto muito no consultório: eu não tenho tempo pra cuidar de mim. E aí eu pergunto quanto tempo a pessoa passa no celular antes de dormir. Geralmente é mais de uma hora. Não é falta de tempo, é falta de pausa. Então hoje, antes de dormir, deixa o celular fora do quarto por quinze minutos e só respira. Me conta como foi.",
  },
  {
    nicho: "ecommerce-dtc",
    quem: "dona de marca de cosmético (nova)",
    fala: "Éé, eu tenho uma marca de cosmético natural e por dois anos eu fiz promoção toda semana. Toda semana! E sabe o que aconteceu? As clientes pararam de comprar sem desconto. Elas esperavam a próxima promoção. Aí eu cortei as promoções por três meses, e no começo doeu, as vendas caíram. Mas no terceiro mês voltaram, e com margem. Desconto demais ensina a cliente a esperar.",
  },
  {
    nicho: "edtech",
    quem: "professor de matemática (nova)",
    fala: "Fala, pessoal. Eu dou aula de matemática pra vestibular há quinze anos. E o aluno que mais cresce não é o que faz mais exercício. É o que refaz o exercício que errou. Parece óbvio, mas quase ninguém faz. Então separa um caderno só pros erros, e toda sexta refaz três deles sem olhar a resolução. Em um mês você vai ver a diferença na prova.",
  },
];

/** A fala como o whisper devolveria: uma palavra a cada ~0,35 s, pausa maior depois de ponto. */
export function transcricaoDaFala(fala: string): Transcricao {
  let t = 0;
  const palavras: Palavra[] = fala.split(/\s+/).filter(Boolean).map((texto) => {
    const p = { texto, ini_ms: t, fim_ms: t + 280 };
    t += /[.!?]$/.test(texto) ? 800 : /,$/.test(texto) ? 500 : 350;
    return p;
  });
  return { provedor: "whisper-1", idioma: "pt", palavras, texto: fala };
}

async function main() {
  const pasta = path.join(PASTA_TESTE, "banca-gancho");
  await mkdir(pasta, { recursive: true });
  const resultado = [];
  let custo = 0;
  for (const [i, f] of FALAS.entries()) {
    const t = transcricaoDaFala(f.fala);
    const duracao = t.palavras[t.palavras.length - 1].fim_ms / 1000 + 1;
    const edicao = edicaoAutomatica(t, { duracao_s: duracao, marca: { cor: "#7C3AED", fonte: "Inter" } });
    const ganchos = await ganchosDoNicho(f.nicho, clienteRadar);
    const t0 = Date.now();
    const r = await aplicarGanchoPelaIa(edicao, t, { nicho: f.nicho, temRoteiro: false, cliente: clienteRadar, ganchos });
    custo += r.gancho?.dolares ?? 0;
    const falaLimpa = palavrasFinais(edicao, t).map((p) => p.texto).join(" ");
    resultado.push({
      n: i + 1, nicho: f.nicho, quem: f.quem, fala_limpa: falaLimpa,
      hoje: edicao.gancho_tela.texto, novo: r.edicao.gancho_tela.texto, fonte: r.gancho?.fonte, motivo: r.gancho?.motivo ?? null,
      padrao: r.edicao.gancho_tela.padrao ?? null, ganchos_do_nicho: ganchos?.length ?? 0, dolares: r.gancho?.dolares ?? 0, ms: Date.now() - t0,
    });
    console.log(`${i + 1}. ${f.nicho}: hoje "${edicao.gancho_tela.texto}" | novo "${r.edicao.gancho_tela.texto}" (${r.gancho?.fonte}${r.gancho?.motivo ? `: ${r.gancho.motivo}` : ""}, ${ganchos?.length ?? 0} ganchos, US$ ${(r.gancho?.dolares ?? 0).toFixed(4)})`);
  }
  // Folha cega: A/B sorteados por item (a chave fica em outro arquivo).
  const chave: Record<number, { A: "hoje" | "novo"; B: "hoje" | "novo" }> = {};
  const folha = resultado.map((r) => {
    const novoPrimeiro = Math.random() < 0.5;
    chave[r.n] = novoPrimeiro ? { A: "novo", B: "hoje" } : { A: "hoje", B: "novo" };
    return { n: r.n, quem: r.quem, fala: r.fala_limpa, A: novoPrimeiro ? r.novo : r.hoje, B: novoPrimeiro ? r.hoje : r.novo };
  });
  await writeFile(path.join(pasta, "resultado.json"), JSON.stringify(resultado, null, 1));
  await writeFile(path.join(pasta, "folha-cega.json"), JSON.stringify(folha, null, 1));
  await writeFile(path.join(pasta, "chave.json"), JSON.stringify(chave, null, 1));
  console.log(`Custo do gancho novo: US$ ${custo.toFixed(4)} nas ${FALAS.length} falas.`);
}

// Só roda chamado direto (os testes e scripts importam FALAS e transcricaoDaFala).
if (process.argv[1]?.endsWith("banca-gancho.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
