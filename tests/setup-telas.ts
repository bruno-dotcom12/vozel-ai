import { vi } from "vitest";

// Testes de tela (jsdom) na suíte completa: 8 processos disputam a CPU e um render pesado (PostCard, onboarding) leva
// bem mais que sozinho. O findBy/waitFor do Testing Library desiste em 1 s por padrão e falhava "às vezes" sem nada
// errado na tela. Esperar mais não afrouxa o teste: ele passa assim que a tela chega ao estado certo, e nenhum teste
// daqui depende de a espera estourar. Testes em node (sem document) não carregam nada disto.
if (typeof document !== "undefined") {
  const { configure } = await import("@testing-library/dom");
  configure({ asyncUtilTimeout: 4000 });
}

// next/font só existe no build do Next (vira CSS e arquivo de fonte): nos testes, cada fonte é um objeto com classe,
// variável e família vazias, como a tela usa (ex.: Montserrat da capa P2 em src/components/estudio/video/fonte-capa.ts).
vi.mock("next/font/google", () => {
  const fonte = () => ({ className: "", variable: "", style: { fontFamily: "" } });
  // As letras do gancho na prévia do vídeo (fontes-gancho.ts, Rodada 15) também.
  const gancho = ["Barlow_Condensed", "Schibsted_Grotesk", "Newsreader", "DM_Serif_Display", "Instrument_Serif", "Inter"];
  return { Montserrat: fonte, Plus_Jakarta_Sans: fonte, Geist: fonte, Bricolage_Grotesque: fonte, Instrument_Serif: fonte, JetBrains_Mono: fonte, ...Object.fromEntries(gancho.map((n) => [n, fonte])) };
});

export {};
