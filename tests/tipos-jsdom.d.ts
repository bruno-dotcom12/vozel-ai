// O jsdom não traz tipos e o projeto não usa @types/jsdom: só o que tests/r17-pagina-amostra.test.ts precisa dele.
declare module "jsdom" {
  export class JSDOM {
    constructor(html?: string, opcoes?: { url?: string; runScripts?: "dangerously" | "outside-only"; pretendToBeVisual?: boolean; beforeParse?: (janela: Window & typeof globalThis) => void });
    readonly window: Window & typeof globalThis;
  }
}
