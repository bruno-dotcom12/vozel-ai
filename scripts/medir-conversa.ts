// Mede a próxima pergunta da entrevista em conversa com o LLM "rapido" de verdade: tempo e o que ele decide.
// Uso: npx tsx scripts/medir-conversa.ts (lê .env.local, sem imprimir chaves). Custo: ~US$ 0,01.
import { readFileSync } from "node:fs";

for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
  const m = linha.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const CASOS: { pergunta: string; resposta: string }[] = [
  { pergunta: "Qual conversa com um cliente mais te marcou até hoje? Conte como foi, do começo ao fim.", resposta: "Teve uma clínica de fisioterapia que quase cancelou no segundo mês porque os pacientes faltavam muito. A gente mudou o lembrete para o WhatsApp com confirmação e as faltas caíram bastante. Hoje ela indica a gente para outras clínicas." },
  { pergunta: "O que quase todo mundo do seu mercado faz e você acha errado?", resposta: "Todo mundo vende sistema com contrato de um ano. Eu acho isso errado." },
  { pergunta: "Tem algum número que mostra que o que vocês fazem funciona?", resposta: "Ah, sei lá, os clientes gostam." },
];

async function main() {
  const { provedorConfigurado } = await import("@/lib/llm");
  const { SISTEMA_CONVERSA, promptConversa, estadoInicial, lerDecisao } = await import("@/lib/entrevista/conversa");
  const { extrairJson } = await import("@/lib/engine/schema");
  const llm = provedorConfigurado("rapido");
  if (!llm) throw new Error("Sem LLM configurado.");
  console.log(`modelo: ${llm.nome}`);
  for (const c of CASOS) {
    const e = estadoInicial({ texto: c.pergunta });
    e.turnos.push({ pergunta: c.pergunta, tipo: "entrevista", tema: "", resposta: c.resposta, em: new Date().toISOString() });
    const t0 = Date.now();
    const bruto = await llm.gerar(SISTEMA_CONVERSA, promptConversa(e, []));
    const ms = Date.now() - t0;
    console.log(`\n${ms} ms | ${JSON.stringify(lerDecisao(extrairJson(bruto)))}`);
  }
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
