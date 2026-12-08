// Rodada 18 (Forja, versão segura): quais itens do catálogo do motor têm caminho de conserto na cirurgia que está no ar (motor/cirurgia.ts).
// O proponente usa isto para dizer, numa nota que é falha de cumprimento, se o item já tem caminho (o defeito é do conserto) ou não tem
// (falta o gatilho ou o portão, e ele pede). A lista não é um palpite: tests/r18-caminho-de-conserto-hoje.test.ts confere cada pergunta e cada
// portão contra o comportamento da própria cirurgia; se ela ganhar ou perder um gatilho, o teste quebra e a lista acompanha.
//
// Hoje a cirurgia age sobre:
//  - as perguntas U7, H11 (só quando o motivo é a lâmina da causa), K4 e K5 (com a lâmina citada);
//  - os portões do avaliador voz_ia, texto_confuso, humor_contra_cliente e (Rodada 18, FIDELIDADE=1) fidelidade, com a frase citada. Eles nascem de perguntas: voz_ia de V1 e V5,
//    humor_contra_cliente de H12, texto_confuso de K1 e K2 (perguntas.ts, notasDasRespostas);
//  - os 12 códigos de CODIGOS_DA_CIRURGIA.
// Não age sobre o gancho (G2, G6, V3 e os códigos gancho-abre-pelo-nome, gancho-abstrato e aponta-pro-nada), nem sobre a régua nem sobre a
// pergunta que só mede.
import { CODIGOS_DA_CIRURGIA } from "@/lib/motor/cirurgia";

const PERGUNTAS_COM_GATILHO: ReadonlySet<string> = new Set(["U7", "H11", "K4", "K5"]);
const PERGUNTAS_DOS_PORTOES: ReadonlySet<string> = new Set(["K1", "K2", "V1", "V5", "H12"]);
const PORTOES_DO_AVALIADOR: ReadonlySet<string> = new Set(["voz_ia", "texto_confuso", "humor_contra_cliente", "fidelidade"]);

/** O item do catálogo (id da pergunta, do portão do avaliador ou código do portão em código) tem caminho de conserto na cirurgia de hoje? */
export const temCaminhoDeConserto = (id: string): boolean =>
  PERGUNTAS_COM_GATILHO.has(id) || PERGUNTAS_DOS_PORTOES.has(id) || PORTOES_DO_AVALIADOR.has(id) || (CODIGOS_DA_CIRURGIA as readonly string[]).includes(id);
