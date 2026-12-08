import { AVISO_APRENDIZADO_INDISPONIVEL, AVISO_FORA_DA_CONTA, AVISO_MEMORIA_INDISPONIVEL } from "@/lib/engine/erros";
import type { Analise } from "@/lib/types";

const DEMO_PUBLICA = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

/**
 * Rodada 20 (auditoria 08/10): o que a pessoa precisa saber da pauta antes de usar, no topo do painel, em todas as abas.
 * A pauta feita sem IA (a IA falhou e saiu a versão só com o texto do site) e a pauta que não entrou na conta (as
 * mudanças não ficam salvas), além de consultas indisponíveis às histórias e avaliações do founder.
 * Antes, parte desses avisos ficava miúda na aba Calendário ou somente no console.
 */
export function FaixaDaPauta({ analise, foraDaConta = false, comConta = false }: { analise: Analise; foraDaConta?: boolean; comConta?: boolean }) {
  const semIa = analise.origem === "local";
  const naoGuardada = foraDaConta || analise.avisos.includes(AVISO_FORA_DA_CONTA);
  const semMemoria = analise.avisos.includes(AVISO_MEMORIA_INDISPONIVEL);
  const semAprendizado = analise.avisos.includes(AVISO_APRENDIZADO_INDISPONIVEL);
  if (!semIa && !naoGuardada && !semMemoria && !semAprendizado) return null;
  // Demo pública (NEXT_PUBLIC_DEMO_MODE=1, sem chave de IA): a pauta sem IA é o esperado, não uma falha.
  if (DEMO_PUBLICA && semIa && !naoGuardada && !semMemoria && !semAprendizado) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pt-5">
        <div role="status" className="rounded-2xl border border-black/10 bg-white px-5 py-4 text-sm leading-relaxed shadow-sm">
          <p className="font-display text-base font-semibold">Demo pública, sem IA</p>
          <p className="mt-1 opacity-80">
            Esta pauta saiu do leitor de marca e do motor local de regras, sem chamar nenhum modelo. Com uma chave da
            Anthropic ou do Gemini, a estratégia e os textos passam a ser escritos pela IA.
          </p>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-5">
      <div role="alert" className="space-y-3 rounded-2xl bg-pauta-escura px-5 py-4 text-white shadow-sm">
        {semIa && (
          <div>
            <p className="font-display text-lg font-semibold">Esta pauta foi feita sem IA</p>
            <p className="mt-1 text-sm leading-relaxed text-white/90">
              A IA não respondeu desta vez e esta versão saiu só do texto do seu site. Ela é bem mais simples que uma pauta
              normal. Gere de novo em alguns minutos para ter a pauta completa.
              {comConta ? " Os créditos dela voltaram para a sua conta." : ""}
            </p>
          </div>
        )}
        {naoGuardada && (
          <div>
            <p className="font-display text-lg font-semibold">Esta pauta não ficou guardada na sua conta</p>
            <p className="mt-1 text-sm leading-relaxed text-white/90">Baixe agora o que quiser usar: as mudanças nos posts não vão ficar salvas.</p>
          </div>
        )}
        {(semMemoria || semAprendizado) && (
          <div>
            <p className="font-display text-lg font-semibold">Parte da sua personalização ficou indisponível</p>
            {semMemoria && <p className="mt-1 text-sm leading-relaxed text-white/90">{AVISO_MEMORIA_INDISPONIVEL}</p>}
            {semAprendizado && <p className="mt-1 text-sm leading-relaxed text-white/90">{AVISO_APRENDIZADO_INDISPONIVEL}</p>}
            <p className="mt-1 text-sm leading-relaxed text-white/90">Confira os posts antes de usar. Tente gerar uma nova pauta mais tarde para considerar essas informações.</p>
          </div>
        )}
      </div>
    </div>
  );
}
