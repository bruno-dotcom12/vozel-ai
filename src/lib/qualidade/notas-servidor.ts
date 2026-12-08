import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import amostraJson from "../../../data/qualidade/amostra-notas.json";
import type { AmostraNotas, ItemNota, NotaEntrada, NotaGravada } from "./notas";

// Onde as notas de /admin/notas ficam: tabela notas_posts (migração 202610010075) pela service role; sem Supabase,
// em .data/notas-posts.json (só fora da Vercel, para testar local). Só o servidor importa este arquivo.

export const AMOSTRA = amostraJson as unknown as AmostraNotas;

export class SemTabela extends Error {}

export interface ArmazemNotas {
  tipo: "supabase" | "local";
  listar(versao: string, quem?: string): Promise<NotaGravada[]>;
  salvar(n: NotaEntrada, item: ItemNota): Promise<void>;
}

const COLUNAS = "amostra_versao, item_id, quem, aprovaria, nota, gancho, salvaria, mandaria, voz, mudaria, exemplo_ouro, criado_em, atualizado_em";

type Linha = Omit<NotaGravada, "versao"> & { amostra_versao: string };
const daLinha = ({ amostra_versao, ...r }: Linha): NotaGravada => ({ ...r, versao: amostra_versao, mudaria: r.mudaria ?? "" });

function doSupabase(c: SupabaseClient): ArmazemNotas {
  return {
    tipo: "supabase",
    async listar(versao, quem) {
      const out: NotaGravada[] = [];
      for (let pagina = 0; pagina < 20; pagina++) {
        let q = c.from("notas_posts").select(COLUNAS).eq("amostra_versao", versao);
        if (quem) q = q.eq("quem", quem);
        const r = await q.order("id", { ascending: true }).range(pagina * 1000, pagina * 1000 + 999);
        if (r.error) throw r.error.code === "42P01" || r.error.code === "PGRST205" ? new SemTabela() : new Error(r.error.message);
        out.push(...(r.data as unknown as Linha[]).map(daLinha));
        if (r.data.length < 1000) break;
      }
      return out;
    },
    async salvar(n, item) {
      const { error } = await c.rpc("salvar_nota_post", {
        p_versao: n.versao,
        p_item_id: n.item_id,
        p_quem: n.quem,
        p_aprovaria: n.aprovaria,
        p_nota: n.nota,
        p_gancho: n.gancho,
        p_salvaria: n.salvaria,
        p_mandaria: n.mandaria,
        p_voz: n.voz,
        p_mudaria: n.mudaria ?? "",
        p_item: item,
      });
      if (error) throw error.code === "PGRST202" ? new SemTabela() : new Error(error.message);
    },
  };
}

function doArquivo(): ArmazemNotas {
  const arquivo = path.join(process.cwd(), ".data", "notas-posts.json");
  const ler = async (): Promise<NotaGravada[]> => {
    try {
      return JSON.parse(await fs.readFile(arquivo, "utf8")) as NotaGravada[];
    } catch {
      return [];
    }
  };
  return {
    tipo: "local",
    async listar(versao, quem) {
      return (await ler()).filter((n) => n.versao === versao && (!quem || n.quem === quem));
    },
    async salvar(n) {
      const todas = await ler();
      const agora = new Date().toISOString();
      const i = todas.findIndex((x) => x.versao === n.versao && x.item_id === n.item_id && x.quem === n.quem);
      const nova: NotaGravada = { ...n, mudaria: n.mudaria ?? "", exemplo_ouro: n.aprovaria === "sim", criado_em: i >= 0 ? todas[i].criado_em : agora, atualizado_em: agora };
      if (i >= 0) todas[i] = nova;
      else todas.push(nova);
      await fs.mkdir(path.dirname(arquivo), { recursive: true });
      await fs.writeFile(arquivo, JSON.stringify(todas, null, 2));
    },
  };
}

/** null: produção sem banco (nada a fazer além de avisar). */
export function armazemNotas(): ArmazemNotas | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return doSupabase(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
  return process.env.VERCEL ? null : doArquivo();
}
