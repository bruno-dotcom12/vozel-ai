// Perfis de referência do radar: a lista curada (data/radar/<nicho>.json, feita pela Lente) entra como ativa; os
// perfis que o founder admira entram como sugeridos até o time conferir no admin. Nunca guardamos quem sugeriu: só
// quantas sugestões o perfil teve.
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { IDS_NICHO, type Nicho } from "@/lib/types";
import { repositorioRadar, type PerfilRadar, type RepositorioRadar } from "./banco";
import { conferirPerfil, USUARIO_INSTAGRAM } from "./conferir";
import { capacidadeRadar, NICHOS_RADAR_NOVOS, ORIGENS_PERFIL, TIPOS_PERFIL, type FonteRadar } from "./contrato";
import { fonteDeColeta } from "./fontes";

/** Um perfil da lista curada em data/radar/<nicho>.json. */
export const perfilCuradoSchema = z.object({
  usuario: z.string().trim().toLowerCase().regex(USUARIO_INSTAGRAM),
  nome: z.string().trim().max(200).nullish(),
  link: z.string().url().nullish(),
  nicho: z.enum(IDS_NICHO),
  origem: z.enum(ORIGENS_PERFIL).default("curadoria"),
  pais: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullish(),
  tipo: z.enum(TIPOS_PERFIL).nullish(),
  seguidores_aprox: z.number().nullish(),
  por_que: z.string().trim().max(400).nullish(),
  conferido_em: z.string().nullish(),
  /** "a_conferir" e "conferido" entram ativos (a primeira coleta confere); "nao_encontrado" não entra. */
  status: z.string().nullish(),
  fonte: z.string().nullish(),
});
export type PerfilCurado = z.infer<typeof perfilCuradoSchema>;

export const PASTA_RADAR = path.join(process.cwd(), "data", "radar");

/** Lê as listas curadas. Arquivo ausente ou item inválido fica de fora (o resumo conta). */
export async function lerListasCuradas(pasta = PASTA_RADAR): Promise<{ perfis: PerfilCurado[]; invalidos: number }> {
  let arquivos: string[] = [];
  try {
    arquivos = (await fs.readdir(pasta)).filter((a) => a.endsWith(".json"));
  } catch {
    return { perfis: [], invalidos: 0 };
  }
  const perfis: PerfilCurado[] = [];
  let invalidos = 0;
  for (const a of arquivos) {
    let bruto: unknown;
    try {
      bruto = JSON.parse(await fs.readFile(path.join(pasta, a), "utf8"));
    } catch {
      invalidos++;
      continue;
    }
    const lista = Array.isArray(bruto) ? bruto : Array.isArray((bruto as { perfis?: unknown })?.perfis) ? (bruto as { perfis: unknown[] }).perfis : [];
    for (const item of lista) {
      const r = perfilCuradoSchema.safeParse(item);
      if (r.success) perfis.push(r.data);
      else invalidos++;
    }
  }
  return { perfis, invalidos };
}

/** Semeia (ou atualiza) os perfis curados no banco como ativos. Não rebaixa nem reativa quem o admin pausou. */
export async function semearPerfisCurados(
  op: { repositorio?: RepositorioRadar; pasta?: string; capacidade?: ReturnType<typeof capacidadeRadar> } = {},
): Promise<{ salvos: number; invalidos: number; falhas: number; fora_da_capacidade: number }> {
  const repo = op.repositorio ?? repositorioRadar();
  const { perfis, invalidos } = await lerListasCuradas(op.pasta);
  const lista = await repo.listarPerfis();
  const existentes = new Map(lista.map((p) => [`${p.nicho}|${p.usuario}`, p]));
  // Nichos da Rodada 7: no máximo N perfis ativos por nicho (a ordem da lista da Lente decide), para caber na cota.
  const cap = op.capacidade ?? capacidadeRadar();
  const ativos = new Map<string, number>();
  for (const p of lista) if (p.status === "ativo") ativos.set(p.nicho, (ativos.get(p.nicho) ?? 0) + 1);
  let salvos = 0;
  let falhas = 0;
  let fora = 0;
  for (const p of perfis) {
    // A Meta já disse que não existe ou não é profissional: não entra. "a_conferir" entra ativo e a primeira coleta
    // pela Business Discovery é a conferência (conta que não serve é pausada com o motivo).
    if (p.status === "nao_encontrado") continue;
    const atual = existentes.get(`${p.nicho}|${p.usuario}`);
    if (!atual && NICHOS_RADAR_NOVOS.includes(p.nicho) && (ativos.get(p.nicho) ?? 0) >= cap.perfisPorNichoNovo) {
      fora++;
      continue;
    }
    try {
      await repo.salvarPerfil({
        nicho: p.nicho,
        usuario: p.usuario,
        origem: atual?.origem ?? p.origem,
        // Quem o time pausou ou recusou continua assim; sugerido pelo founder e agora curado vira ativo.
        status: atual && (atual.status === "pausado" || atual.status === "recusado") ? atual.status : "ativo",
        nome: p.nome ?? null,
        pais: p.pais ?? null,
        tipo: p.tipo ?? null,
        por_que: p.por_que ?? null,
      });
      salvos++;
      if (!atual) ativos.set(p.nicho, (ativos.get(p.nicho) ?? 0) + 1);
    } catch {
      falhas++;
    }
  }
  return { salvos, invalidos, falhas, fora_da_capacidade: fora };
}

export const MAX_SUGESTOES_POR_VEZ = 5;

/** Como ficou cada @ sugerido: entrou (conferido pela API oficial ou "a conferir") ou a Meta disse que não é profissional. */
export type EstadoSugestao = "sugerido" | "a_conferir" | "nao_profissional";

/**
 * Os perfis que o founder admira entram no radar do nicho como sugeridos (origem admirado) até o time aprovar no
 * admin. Com a API oficial ligada, confere antes: conta que não é profissional fica de fora (a Meta não lê); sem ela,
 * entra "a conferir". Chame só com os @ novos (os que o founder acabou de acrescentar): cada chamada conta mais uma
 * sugestão. workspaceId não é guardado. Nunca lança.
 */
export async function sugerirPerfisDoFounder(
  op: { workspaceId: string; nicho: Nicho; usuarios: string[] },
  deps: { repositorio?: RepositorioRadar; fonte?: FonteRadar | null } = {},
): Promise<{ sugeridos: PerfilRadar[]; ignorados: string[]; estados: { usuario: string; estado: EstadoSugestao }[] }> {
  const repo = deps.repositorio ?? repositorioRadar();
  const fonte = deps.fonte === undefined ? fonteDeColeta() : deps.fonte;
  const usuarios = [...new Set(op.usuarios.map((u) => u.trim().replace(/^@/, "").toLowerCase()))]
    .filter((u) => USUARIO_INSTAGRAM.test(u))
    .slice(0, MAX_SUGESTOES_POR_VEZ);
  const sugeridos: PerfilRadar[] = [];
  const ignorados: string[] = [];
  const estados: { usuario: string; estado: EstadoSugestao }[] = [];
  for (const u of usuarios) {
    const c = fonte ? await conferirPerfil(u, { fonte }) : ({ status: "a_conferir" } as const);
    const estado: EstadoSugestao = c.status === "conferido" ? "sugerido" : c.status === "nao_encontrado" ? "nao_profissional" : "a_conferir";
    estados.push({ usuario: u, estado });
    if (estado === "nao_profissional") {
      ignorados.push(u);
      continue;
    }
    try {
      sugeridos.push(await repo.sugerirPerfil(op.nicho, u));
    } catch (e) {
      console.error(`[radar] sugestão não gravada: ${e instanceof Error ? e.message.slice(0, 60) : "erro"}`);
      ignorados.push(u);
    }
  }
  return { sugeridos, ignorados, estados };
}

export type EstadoAdmirado = "acompanhando" | "a_conferir" | "nao_encontrado";

/**
 * Como estão no radar os perfis que o founder admira (só leitura): ativo é "acompanhando"; recusado pelo time, ou
 * pausado porque a API oficial disse que a conta não existe ou não é profissional, é "nao_encontrado"; sugerido, pausado
 * por outro motivo ou ainda sem linha é "a_conferir". Falha do banco: tudo "a_conferir".
 */
export async function estadoDosAdmirados(
  op: { nicho: Nicho; usuarios: string[] },
  deps: { repositorio?: RepositorioRadar } = {},
): Promise<{ usuario: string; estado: EstadoAdmirado }[]> {
  const usuarios = [...new Set(op.usuarios.map((u) => u.trim().replace(/^@/, "").toLowerCase()))].filter((u) => USUARIO_INSTAGRAM.test(u));
  let perfis: PerfilRadar[] = [];
  try {
    perfis = await (deps.repositorio ?? repositorioRadar()).listarPerfis({ nicho: op.nicho });
  } catch {
    /* sem banco: todos a conferir */
  }
  return usuarios.map((usuario) => {
    const p = perfis.find((x) => x.usuario === usuario);
    const naoProfissional = !!p?.ultimo_erro && /n[aã]o (existe|é profissional|encontrada)|n[aã]o é comercial|profissional \(a Meta/i.test(p.ultimo_erro);
    const estado: EstadoAdmirado =
      p?.status === "ativo" ? "acompanhando" : p?.status === "recusado" || (p?.status === "pausado" && naoProfissional) ? "nao_encontrado" : "a_conferir";
    return { usuario, estado };
  });
}
