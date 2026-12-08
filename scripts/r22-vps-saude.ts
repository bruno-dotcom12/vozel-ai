// Rodada 22: confere o formato do /saude do servidor de render contra o código, sem rede. Três usos:
//   curl -s https://<dominio>/saude | npx tsx scripts/r22-vps-saude.ts -     (confere a resposta de verdade)
//   npx tsx scripts/r22-vps-saude.ts saude.json                              (idem, de um arquivo)
//   npx tsx scripts/r22-vps-saude.ts --auto-teste                            (sobe o servidor aqui, em 127.0.0.1, com tudo pronto e confere o que o CÓDIGO responde)
// Sai com código 1 se algo estiver errado. Nunca imprime segredo (o /saude não tem).
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { criarServidor } from "../infra/render-vps/app/servidor";
import { RECURSOS_MIDIA, VERSAO_CONTRATO_MIDIA } from "../src/lib/video/tarefa-midia";

export interface ResultadoSaude {
  ok: boolean;
  /** O que impede de ligar o vídeo. */
  problemas: string[];
  /** O que não impede, mas o site vai degradar (recurso ausente). */
  avisos: string[];
}

/** Recursos que dependem de conferência na subida: ausentes, o /saude diz o que falta no campo `<recurso>_faltam`. */
const COM_DIAGNOSTICO: Record<string, { campo: string; comando: string }> = {
  hyperframes: { campo: "hyperframes_faltam", comando: "cd /opt/vozel-render && docker compose logs render | head -60 && docker compose exec render hyperframes doctor" },
  rosto: { campo: "rosto_faltam", comando: "cd /opt/vozel-render && docker compose logs render | grep -i -E 'onnx|rosto' ; docker compose exec render ls -l /app/yunet.onnx /app/node_modules/onnxruntime-node/package.json" },
};

export function conferirSaude(bruto: unknown): ResultadoSaude {
  const problemas: string[] = [];
  const avisos: string[] = [];
  const d = bruto as Record<string, unknown> | null;
  if (!d || typeof d !== "object") return { ok: false, problemas: ["resposta não é um objeto JSON"], avisos };
  if (d.ok !== true) problemas.push(`"ok" deveria ser true (veio ${JSON.stringify(d.ok)}); faltam do ffmpeg: ${JSON.stringify(d.faltam)}`);
  if (d.contrato !== VERSAO_CONTRATO_MIDIA) problemas.push(`"contrato" deveria ser ${VERSAO_CONTRATO_MIDIA} (veio ${JSON.stringify(d.contrato)}): servidor com pacote antigo`);
  if (!Array.isArray(d.recursos)) {
    problemas.push('"recursos" ausente: servidor anterior à Rodada 14B');
    return { ok: false, problemas, avisos };
  }
  const recursos = d.recursos as string[];
  for (const r of recursos) if (!(RECURSOS_MIDIA as readonly string[]).includes(r)) avisos.push(`recurso desconhecido pelo site: "${r}" (o site o ignora)`);
  for (const r of RECURSOS_MIDIA) {
    if (recursos.includes(r)) continue;
    const dg = COM_DIAGNOSTICO[r];
    if (dg) {
      const faltam = d[dg.campo];
      problemas.push(`recurso "${r}" ausente. ${dg.campo}: ${JSON.stringify(faltam ?? null)}. Diagnóstico: ${dg.comando}`);
      if (!Array.isArray(faltam) || !faltam.length) problemas.push(`"${r}" ausente mas "${dg.campo}" não explica o motivo (ainda verificando? espere 10 s e rode de novo)`);
    } else problemas.push(`recurso "${r}" ausente: pacote antigo; refaça empacotar.sh + instalar.sh`);
  }
  for (const r of ["hyperframes", "rosto"]) if (recursos.includes(r) && d[COM_DIAGNOSTICO[r].campo] !== undefined) problemas.push(`"${r}" declarado mas "${COM_DIAGNOSTICO[r].campo}" presente: resposta incoerente`);
  if (recursos.includes("hyperframes") && typeof d.hyperframes !== "string") problemas.push('"hyperframes" declarado sem a versão em "hyperframes"');
  for (const k of ["fila", "rodando", "concorrencia"]) if (typeof d[k] !== "number") problemas.push(`campo numérico "${k}" ausente`);
  return { ok: problemas.length === 0, problemas, avisos };
}

async function respostaDoCodigo(): Promise<unknown> {
  const app = criarServidor(
    { segredo: "s".repeat(40), concorrencia: 1, filaMax: 3, origensRetorno: ["https://vozel.ai"], hostsArquivos: [".r2.cloudflarestorage.com"], fontes: "/fontes" },
    {
      executar: async () => { throw new Error("não usado"); },
      hyperframes: async () => ({ ok: true, versao: "0.8.140", faltam: [] }),
      rosto: async () => ({ ok: true, faltam: [] }),
      fetch: async () => new Response(null, { status: 200 }), agora: () => Date.now(), esperar: async () => {}, log: () => {},
    },
  );
  const s = app.servidor.listen(0, "127.0.0.1");
  await new Promise((ok) => s.once("listening", ok));
  try {
    return await (await fetch(`http://127.0.0.1:${(s.address() as AddressInfo).port}/saude`)).json();
  } finally {
    app.servidor.close();
  }
}

async function main() {
  const [alvo] = process.argv.slice(2);
  if (!alvo) {
    console.error("uso: r22-vps-saude.ts <arquivo.json | -> | --auto-teste");
    process.exit(2);
  }
  let bruto: unknown;
  try {
    bruto = alvo === "--auto-teste" ? await respostaDoCodigo() : JSON.parse(readFileSync(alvo === "-" ? 0 : alvo, "utf8"));
  } catch (e) {
    console.error(`não consegui ler o /saude: ${e instanceof Error ? e.message : e}`);
    process.exit(2);
  }
  const r = conferirSaude(bruto);
  console.log(JSON.stringify(bruto));
  for (const a of r.avisos) console.log(`AVISO: ${a}`);
  for (const p of r.problemas) console.log(`PROBLEMA: ${p}`);
  console.log(r.ok ? `OK: contrato ${VERSAO_CONTRATO_MIDIA} e os ${RECURSOS_MIDIA.length} recursos (${RECURSOS_MIDIA.join(", ")})` : "FALHOU");
  process.exit(r.ok ? 0 : 1);
}

if (typeof require !== "undefined" && require.main === module) void main();
