// @vitest-environment jsdom
// Rodada 17 (Vitral), pedido do Bruno: a página de privacidade diz o que o sistema faz de verdade com rosto e fotos.
// Cada trecho abaixo vem do código: a pergunta "é você?" (midias/analise.ts, rota PATCH sou_eu), a foto criada com IA
// (rosto/provedor.ts, consentimento revogável em rosto_consentimentos), quem recebe a foto (Anthropic lê, OpenAI cria,
// Voyage só recebe texto) e o que o botão Desligar faz (202609300022_rodada5_rosto_revogar.sql). Os trechos ficam nas
// seções que já existiam (2, 3, 4, 6 e 7).
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import Privacidade from "@/app/privacidade/page";
import Termos from "@/app/termos/page";
import { VIGENCIA, VIGENCIA_PRIVACIDADE } from "@/lib/legal";

afterEach(cleanup);

const limpo = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
/** O texto da seção "<n>. ..." da página. */
function secao(container: HTMLElement, n: number): string {
  const h2 = [...container.querySelectorAll("h2")].find((h) => h.textContent?.startsWith(`${n}. `));
  if (!h2) throw new Error(`seção ${n} não existe`);
  return limpo(h2.closest("section")?.textContent);
}
const pagina = () => render(<Privacidade />).container;

describe("privacidade: que dados usamos (seção 2)", () => {
  it("diz que importa fotos do Instagram e do site e onde elas ficam", () => {
    const s = secao(pagina(), 2);
    expect(s).toContain("Fotos do seu Instagram e do seu site: importamos as fotos já publicadas no seu Instagram e no site da sua empresa");
    expect(s).toContain("Elas ficam guardadas num espaço privado da sua conta.");
  });

  it("trata o rosto como dado sensível e diz o que guardamos (e o que nunca guardamos)", () => {
    const s = secao(pagina(), 2);
    expect(s).toContain("uma foto que você marca como “Sou eu” passa a ser a nossa referência do seu rosto");
    expect(s).toContain("O rosto é dado pessoal sensível (a LGPD fala em dado biométrico quando ele serve para reconhecer alguém).");
    expect(s).toContain("guardamos uma descrição em texto, a posição do rosto, para enquadrar a capa, e a sua resposta (sim ou não) quando perguntamos “é você?”");
    expect(s).toContain("Não guardamos nenhum registro matemático do rosto, como uma impressão facial.");
  });
});

describe("privacidade: para que usamos (seção 3)", () => {
  it("ler as fotos, perguntar “é você?” (só pergunta, nada vira foto dele sem o sim) e criar fotos só com autorização", () => {
    const s = secao(pagina(), 3);
    expect(s).toContain("Ler as suas fotos, para saber o que aparece em cada uma e escolher a melhor para cada post.");
    expect(s).toContain("Perguntar “é você?” quando uma foto do seu Instagram parece ter o seu rosto.");
    expect(s).toContain("Comparamos com as fotos que você marcou como “Sou eu” e só perguntamos: nada vira foto sua sem o seu “sim”.");
    expect(s).toContain("Se você responde que não, não perguntamos de novo.");
    expect(s).toContain("Criar fotos novas suas com inteligência artificial, só se você autorizar. Cada foto criada só entra num post depois que você aprova.");
  });

  it("dá a base legal do rosto (consentimento específico, LGPD art. 11, I) e diz que as outras pessoas da foto não são identificadas", () => {
    const s = secao(pagina(), 3);
    expect(s).toContain("a base é o seu consentimento específico (LGPD, art. 11, I)");
    expect(s).toContain("ao marcar uma foto como “Sou eu”, ao responder “é você?” e ao autorizar as fotos criadas com IA");
    expect(s).toContain("Outras pessoas que aparecem nas suas fotos não são identificadas nem marcadas por nós, e nunca criamos o rosto de outra pessoa.");
    expect(s).toContain("Você pode retirar o consentimento quando quiser (seção 7).");
  });

  it("não perde a base legal que já estava lá", () => {
    const s = secao(pagina(), 3);
    expect(s).toContain("LGPD, art. 7º, V");
    expect(s).toContain("art. 7º, IX");
  });
});

describe("privacidade: com quem compartilhamos (seção 4)", () => {
  it("cada serviço diz o que recebe das fotos: a Anthropic lê, a OpenAI cria, a Voyage só recebe texto", () => {
    const s = secao(pagina(), 4);
    expect(s).toContain("Supabase: banco de dados, login e guarda das suas fotos.");
    expect(s).toContain("leitura das suas fotos (o que aparece nelas e se uma foto parece ter o seu rosto, para perguntar “é você?”)");
    expect(s).toContain("Para ler uma foto vai uma versão reduzida dela, junto de até duas das fotos que você marcou como “Sou eu”");
    expect(s).toContain("só se você autorizar, criação de fotos novas suas com IA: vão até três das fotos que você marcou como “Sou eu”");
    expect(s).toContain("comparação de textos, inclusive da descrição escrita de cada foto, para escolher o que combina com cada post. As fotos em si não vão para a Voyage.");
  });

  it("resume quem recebe as fotos e não diz mais que o código faz", () => {
    const s = secao(pagina(), 4);
    expect(s).toContain("além de ficarem guardadas no Supabase, as suas fotos só vão para a Anthropic (ler a foto e perguntar “é você?”) e, se você autorizar as fotos criadas com IA, para a OpenAI.");
    expect(s).toContain("Quando você publica um post, a foto dele segue para a sua rede pelo Zernio.");
    // a Voyage deixou de "comparar fotos": só texto
    expect(s).not.toContain("comparação de textos e fotos");
  });
});

describe("privacidade: Google (Gemini) e o vídeo que o founder grava (seção 4)", () => {
  it("além dos vídeos públicos do nicho, diz que o vídeo gravado vai para a revisão, com imagem e áudio, e que pedimos ao Google para apagar a cópia", () => {
    const s = secao(pagina(), 4);
    expect(s).toContain("Google (Gemini): análise de vídeos públicos do seu nicho e revisão dos vídeos que você grava (a tela “O que melhorar”).");
    expect(s).toContain("Para a revisão vai o vídeo, com imagem e áudio, junto do roteiro, e pedimos ao Google que apague a cópia logo depois.");
  });
});

describe("privacidade: por quanto tempo guardamos (seção 6)", () => {
  it("as fotos ficam enquanto a conta existir; o founder apaga uma foto (e o arquivo sai junto) ou a conta toda", () => {
    const s = secao(pagina(), 6);
    expect(s).toContain("As fotos, as respostas “é você?” e as fotos criadas com IA ficam guardadas enquanto a sua conta existir.");
    expect(s).toContain("Você pode apagar uma foto, ou uma foto criada, quando quiser, em Sobre você, na parte Suas fotos: o arquivo sai junto.");
    expect(s).toContain("Se você pedir para apagar a conta, as fotos vão com ela.");
    expect(s).toContain("apagamos os seus dados em até 30 dias");
  });
});

describe("privacidade: seus direitos (seção 7)", () => {
  it("desfazer um “sim”, apagar fotos e desligar as fotos criadas, o que o Desligar faz e o que ele não alcança", () => {
    const s = secao(pagina(), 7);
    expect(s).toContain("Algumas coisas você faz sozinho no app, sem precisar pedir:");
    expect(s).toContain("desfazer um “sim”, tirando o “Sou eu” da foto em Suas fotos");
    expect(s).toContain("apagar qualquer foto");
    expect(s).toContain("retirar a autorização das fotos criadas com IA, no botão Desligar da mesma tela.");
    expect(s).toContain("Ao desligar, paramos de criar fotos suas e de usar as suas fotos como referência, apagamos as que você ainda não aprovou, e as que você já tinha aprovado deixam de entrar nos posts e ficam guardadas até você apagar.");
    expect(s).toContain("Posts que já foram publicados nas suas redes continuam lá, e você os apaga direto na rede.");
  });

  it("mantém os direitos de antes e o caminho para o pedido", () => {
    const s = secao(pagina(), 7);
    expect(s).toContain("a retirada de um consentimento que você tenha dado.");
    expect(s).toContain("Respondemos em até 15 dias.");
  });
});

describe("privacidade: vigência e tom", () => {
  it("a Privacidade tem vigência própria (7 de outubro de 2026) e a mostra no topo", () => {
    expect(VIGENCIA_PRIVACIDADE).toBe("7 de outubro de 2026");
    expect(limpo(pagina().textContent)).toContain("Em vigor desde 7 de outubro de 2026.");
  });

  it("os Termos não mudaram: ficam com a data de antes e não mostram a da Privacidade", () => {
    expect(VIGENCIA).toBe("1º de outubro de 2026");
    const { container } = render(<Termos />);
    expect(limpo(container.textContent)).toContain("Em vigor desde 1º de outubro de 2026.");
    expect(limpo(container.textContent)).not.toContain("7 de outubro de 2026");
  });

  it("a página inteira segue sem travessão, sem 'grátis' e sem 'free'", () => {
    const { container } = render(<><Termos /><Privacidade /></>);
    expect(container.textContent ?? "").not.toMatch(/—|gr[aá]tis|gratuit|\bfree\b/i);
  });
});
