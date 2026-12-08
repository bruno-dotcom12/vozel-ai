// Rodada 17, Fase 2 (Vitral), Frente C: o que o cartão do post lê para avisar da foto de IA e trocar a foto da capa: a
// biblioteca do founder (listarMidias), o consentimento das fotos por IA e a preferência "Quem aparece nas imagens".
// Cada leitura é uma só para a pauta inteira (vários cartões pedem juntos) e vale 30 s; falha não é guardada.
import type { QuemAparece } from "@/lib/motor/contrato";
import { carregarContextoConta } from "./conta";
import { listarMidias, type Midia } from "./midias";
import { clienteRosto } from "./rosto";

const VALIDADE_MS = 30_000;

function comCache<T>(buscar: () => Promise<T>) {
  let guardado: { em: number; promessa: Promise<T> } | null = null;
  return {
    ler(): Promise<T> {
      if (guardado && Date.now() - guardado.em < VALIDADE_MS) return guardado.promessa;
      const promessa = buscar();
      guardado = { em: Date.now(), promessa };
      promessa.catch(() => {
        if (guardado?.promessa === promessa) guardado = null;
      });
      return promessa;
    },
    esquecer() {
      guardado = null;
    },
  };
}

const biblioteca = comCache<Midia[]>(() => listarMidias({ limite: 60 }));
// Sem a rota (ou sem sessão), a foto de IA fica de fora da troca: o lado seguro.
const consentimento = comCache<boolean>(() =>
  clienteRosto()
    .estado()
    .then(
      (e) => e.consentimento.dado,
      () => false,
    ),
);
// Sem a preferência (ou sem a conta), vale o Automático.
const preferencia = comCache<QuemAparece | undefined>(() =>
  carregarContextoConta().then(
    (c) => c.dados?.quem_aparece,
    () => undefined,
  ),
);

export const midiasDoRosto = () => biblioteca.ler();
export const consentimentoDeIA = () => consentimento.ler();
export const quemApareceDaConta = () => preferencia.ler();

/** Esquece as três leituras (depois de uma foto nova, de uma troca de consentimento e entre testes). */
export function esquecerCacheDoRosto() {
  biblioteca.esquecer();
  consentimento.esquecer();
  preferencia.esquecer();
}
