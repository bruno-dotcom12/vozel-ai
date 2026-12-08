"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  carregarContextoConta,
  carregarPerfisConta,
  criarSincronia,
  gravarPerfisConta,
  lerSessao,
  sairDaConta,
  type ContextoDaConta,
  type PerfisDaConta,
  type Sincronia,
} from "@/lib/client/conta";
import type { Preferencias } from "@/lib/motor/contrato";

/**
 * desligada: sem conta (flag, servidor sem conta ou login fora do ar); a tela segue só com o localStorage.
 * verificando: conferindo a sessão. fora: precisa entrar. dentro: logado, com contexto e perfis carregados (ou tentados).
 */
export type FaseConta = "desligada" | "verificando" | "fora" | "dentro";

/** O que a conta trouxe. `contexto` null quando a leitura falhou: vale o localStorage. */
export type DaConta = { contexto: ContextoDaConta | null; perfis: PerfisDaConta };

export interface ControleConta {
  fase: FaseConta;
  email: string | null;
  /** Login concluído pela tela (código certo ou sessão achada depois do link). */
  entrou: (email: string | null) => void;
  sair: () => Promise<void>;
  /** Resolve quando o que está na conta foi lido. Sem conta, resolve null na hora; fora, espera o login. */
  esperarConta: () => Promise<DaConta | null>;
  /** Guarda o contexto na conta com debounce (nada acontece sem conta). */
  salvar: (p: Preferencias) => void;
  /** Guarda já, sem esperar o debounce (migração do localStorage). */
  salvarAgora: (p: Preferencias) => Promise<void>;
  salvarPerfis: (p: PerfisDaConta) => void;
}

type Adiado = { promessa: Promise<DaConta | null>; resolver: (v: DaConta | null) => void };
function adiado(): Adiado {
  let resolver: (v: DaConta | null) => void = () => {};
  const promessa = new Promise<DaConta | null>((r) => {
    resolver = r;
  });
  return { promessa, resolver };
}

export function useConta(ligada: boolean): ControleConta {
  const [fase, setFase] = useState<FaseConta>(ligada ? "verificando" : "desligada");
  const [email, setEmail] = useState<string | null>(null);
  const espera = useRef<Adiado | null>(null);
  const sincronia = useRef<Sincronia | null>(null);
  const logado = useRef(false);

  const pedirEspera = useCallback(() => {
    if (!espera.current) espera.current = adiado();
    return espera.current;
  }, []);

  const carregar = useCallback(async () => {
    const [contexto, perfis] = await Promise.all([
      carregarContextoConta().catch(() => null),
      carregarPerfisConta().catch(() => ({}) as PerfisDaConta),
    ]);
    // Sem saber a versão, não grava: o localStorage continua como reserva.
    sincronia.current = contexto ? criarSincronia(contexto.versao) : null;
    pedirEspera().resolver({ contexto, perfis });
  }, [pedirEspera]);

  useEffect(() => {
    if (!ligada) {
      pedirEspera().resolver(null);
      return;
    }
    let vivo = true;
    lerSessao()
      .then((s) => {
        if (!vivo) return;
        if (!s.ligada) {
          setFase("desligada");
          pedirEspera().resolver(null);
        } else if (s.dentro) {
          logado.current = true;
          setEmail(s.email);
          setFase("dentro");
          void carregar();
        } else {
          setFase("fora");
        }
      })
      .catch(() => {
        if (!vivo) return;
        // Login fora do ar não trava ninguém: segue como sem conta.
        setFase("desligada");
        pedirEspera().resolver(null);
      });
    return () => {
      vivo = false;
    };
  }, [ligada, carregar, pedirEspera]);

  // Fechar ou trocar de página grava o que estiver pendente.
  useEffect(() => {
    const descarregar = () => void sincronia.current?.descarregar();
    window.addEventListener("pagehide", descarregar);
    return () => {
      window.removeEventListener("pagehide", descarregar);
      descarregar();
    };
  }, []);

  const entrou = useCallback(
    (e: string | null) => {
      logado.current = true;
      setEmail(e);
      setFase("dentro");
      void carregar();
    },
    [carregar],
  );

  const sair = useCallback(async () => {
    await sincronia.current?.descarregar();
    try {
      await sairDaConta();
    } catch {
      /* a sessão vence sozinha; a tela volta para o login do mesmo jeito */
    }
    logado.current = false;
    sincronia.current = null;
    espera.current = null;
    setEmail(null);
    setFase("fora");
  }, []);

  const esperarConta = useCallback(() => pedirEspera().promessa, [pedirEspera]);
  const salvar = useCallback((p: Preferencias) => sincronia.current?.agendar(p), []);
  const salvarAgora = useCallback(async (p: Preferencias) => {
    const s = sincronia.current;
    if (!s) return;
    s.agendar(p);
    await s.descarregar();
  }, []);
  const salvarPerfis = useCallback((p: PerfisDaConta) => {
    if (logado.current) void gravarPerfisConta(p);
  }, []);

  return { fase, email, entrou, sair, esperarConta, salvar, salvarAgora, salvarPerfis };
}
