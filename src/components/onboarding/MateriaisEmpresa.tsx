"use client";
import React, { useEffect, useId, useReducer, useRef, useState } from "react";
import { materialSchema, MAX_MATERIAIS, type Material, type OrigemMaterial } from "@/lib/contexto/contrato";
import { reduzirMateriais } from "@/lib/client/materiais";
import { IconDocumento, IconExcel, IconGoogleDocs, IconGoogleSheets, IconImagem, IconLink, IconNotion, IconTexto } from "./logos";

// Materiais que ainda não têm leitura automática (planilha, link do Notion/Google): entram na lista
// como estão, sem chamar o servidor nem a IA. O texto avisa isso e sugere o caminho que já funciona.
const AVISO_PENDENTE = "Guardamos. A leitura automática chega em breve; para a IA ler agora, envie em PDF.";

type EntradaArquivo = { tipo: "arquivo" | "logo"; file: File };
type EntradaTexto = { nome: string; origem: "outro"; texto: string };
type Entrada = EntradaArquivo | EntradaTexto;

/** Monta, no cliente, um material "pendente de leitura": sem fatos nem cores, só o aviso e — para
 * links — o próprio endereço guardado em texto_manual, para revisar ou copiar depois. */
function materialLocal(nome: string, origem: "planilha" | "notion" | "google", link?: string): Material {
  return materialSchema.parse({
    id: crypto.randomUUID(),
    nome: nome.slice(0, 160),
    origem,
    fatos: [],
    cores: [],
    avisos: [AVISO_PENDENTE],
    ...(link ? { texto_manual: link } : {}),
  });
}

/** Só http(s) válido — o resto (mailto:, texto solto, endereço interno) não é um link para guardar. */
function normalizarLink(v: string): string | null {
  try {
    const u = new URL(v.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function useMateriaisEmpresa(empresaId: string) {
  const [estado, dispatch] = useReducer(reduzirMateriais, { empresaId, revisao: 0, itens: [] });
  const sources = useRef(new Map<string, Entrada>());
  const active = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const controllers = active.current, inputs = sources.current;
    dispatch({ tipo: "empresa", empresaId });
    return () => { controllers.forEach(c => c.abort()); controllers.clear(); inputs.clear(); };
  }, [empresaId]);

  async function enviar(id: string, input: Entrada, retry = false) {
    const token = crypto.randomUUID();
    active.current.get(id)?.abort();
    const controller = new AbortController(); active.current.set(id, controller);
    const nome = "file" in input ? input.file.name : input.nome;
    if (retry) dispatch({ tipo: "retry", id, token });
    else dispatch({ tipo: "adicionar", item: { id, nome, token, estado: "processando" } });
    const timer = setTimeout(() => controller.abort(), 55_000);
    try {
      let body: BodyInit; const headers: Record<string, string> = {};
      if ("file" in input) {
        const form = new FormData();
        form.set("arquivo", input.file);
        if (input.tipo === "logo") form.set("tipo", "logo");
        body = form;
      } else { body = JSON.stringify(input); headers["content-type"] = "application/json"; }
      const res = await fetch("/api/materiais", { method: "POST", body, headers, signal: controller.signal });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.erro === "string" ? data.erro : "Não consegui ler. Tente novamente.");
      const material = materialSchema.parse(data.material);
      if (controller.signal.aborted) return;
      dispatch({ tipo: "concluir", empresaId, id, token, material });
      sources.current.delete(id); // originals no longer needed for successful reads
    } catch (e) {
      if (active.current.get(id) !== controller) return;
      dispatch({ tipo: "falhar", empresaId, id, token, erro: controller.signal.aborted ? "A leitura demorou demais. Tente novamente." : e instanceof Error ? e.message : "Não consegui ler. Tente novamente." });
    } finally { clearTimeout(timer); if (active.current.get(id) === controller) active.current.delete(id); }
  }
  function adicionar(input: Entrada) {
    // Synchronous reservation also covers multiple selections before React renders.
    if (sources.current.size + estado.itens.filter(i => i.estado === "pronto").length >= MAX_MATERIAIS || estado.itens.length >= MAX_MATERIAIS) return;
    const id = crypto.randomUUID(); sources.current.set(id, input); void enviar(id, input);
  }
  /** Material já pronto, montado no cliente (planilha, link) — entra direto na lista, sem rede. */
  function adicionarLocal(material: Material) {
    if (estado.itens.length >= MAX_MATERIAIS) return;
    dispatch({ tipo: "adicionar", item: { id: material.id, nome: material.nome, token: "local", estado: "pronto", material } });
  }
  function remover(id: string) { active.current.get(id)?.abort(); active.current.delete(id); sources.current.delete(id); dispatch({ tipo: "remover", id }); }
  return {
    estado, adicionar, adicionarLocal, remover,
    retry: (id: string) => { const input = sources.current.get(id); if (input) void enviar(id, input, true); },
    editar: (id: string, material: Material) => dispatch({ tipo: "editar", id, material }),
    pendente: estado.itens.some(i => i.estado === "processando"),
    materiais: estado.itens.flatMap(i => i.estado === "pronto" && i.material ? [i.material] : []),
  };
}
export type ControleMateriais = ReturnType<typeof useMateriaisEmpresa>;
export const CAMPO_CONTEXTO = "w-full min-w-0 rounded-2xl border border-tinta/20 bg-white px-4 py-3 text-base outline-none focus:border-tinta";
export const BOTAO_CONTEXTO = "inline-flex min-h-11 items-center justify-center rounded-full border border-tinta/20 bg-white px-4 py-2 text-sm font-medium hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";
/** Botão grande da grade de materiais: ícone acima, rótulo abaixo, alvo confortável no celular. */
const BOTAO_GRADE = "flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border border-tinta/15 bg-white p-3 text-center transition-colors hover:border-tinta focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pauta disabled:cursor-not-allowed disabled:opacity-40";

function iconePara(origem: OrigemMaterial, textoManual?: string): React.ReactNode {
  const cls = "h-6 w-6";
  switch (origem) {
    case "logo": return <IconImagem className={cls} />;
    case "arquivo": return <IconDocumento className={cls} />;
    case "planilha": return <IconExcel className={cls} />;
    case "notion": return <IconNotion className={cls} />;
    case "google": return /\/spreadsheets\//.test(textoManual ?? "") ? <IconGoogleSheets className={cls} /> : <IconGoogleDocs className={cls} />;
    default: return <IconTexto className={cls} />;
  }
}

/** `titulo` false quando a tela em volta já tem o título (etapa dos materiais no passo a passo). */
export function MateriaisEmpresa({ controle, titulo = true }: { controle: ControleMateriais; titulo?: boolean }) {
  const id = useId();
  const arquivoLogo = useRef<HTMLInputElement>(null), arquivoPdf = useRef<HTMLInputElement>(null), arquivoPlanilha = useRef<HTMLInputElement>(null);
  const [importar, setImportar] = useState(false);
  const [nome, setNome] = useState(""), [texto, setTexto] = useState("");
  const [linkAberto, setLinkAberto] = useState<null | "notion" | "google">(null);
  const [link, setLink] = useState(""), [linkErro, setLinkErro] = useState("");
  const [arrastando, setArrastando] = useState(false), [erroSolto, setErroSolto] = useState("");
  const cheio = controle.estado.itens.length >= MAX_MATERIAIS;

  function arquivoSolto(file: File) {
    const nomeArq = file.name.toLowerCase();
    if (/\.(pdf|png|jpe?g)$/.test(nomeArq)) { controle.adicionar({ tipo: "arquivo", file }); return; }
    if (/\.(xlsx|csv)$/.test(nomeArq)) { controle.adicionarLocal(materialLocal(file.name, "planilha")); return; }
    setErroSolto("Não entendi esse arquivo. Use PDF, PNG, JPG, XLSX ou CSV.");
    setTimeout(() => setErroSolto(""), 4000);
  }
  function abrirLink(tipo: "notion" | "google") {
    setLinkAberto(v => v === tipo ? null : tipo); setImportar(false); setLink(""); setLinkErro("");
  }
  function adicionarLink() {
    const url = normalizarLink(link);
    if (!url) { setLinkErro("Cole um link começando com http:// ou https://."); return; }
    const nomeUrl = (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } })();
    controle.adicionarLocal(materialLocal(nomeUrl, linkAberto === "notion" ? "notion" : "google", url));
    setLink(""); setLinkErro(""); setLinkAberto(null);
  }

  return <section aria-labelledby={`${id}-titulo`} className="min-w-0">
    <h2 id={`${id}-titulo`} className={titulo ? "font-display text-lg font-semibold tracking-[-0.01em]" : "sr-only"}>Materiais da empresa <span className="font-sans text-sm font-normal text-tinta-3">(opcional)</span></h2>
    <p className={`${titulo ? "mt-1" : ""} text-sm text-tinta-2`}>A logo, o brandbook em PDF, uma planilha de produtos ou clientes, uma página do Notion com o posicionamento. Quanto mais a gente sabe, menos você corrige.</p>

    <div
      className={`mt-3 rounded-2xl border-2 border-dashed p-3 transition-colors ${arrastando ? "border-pauta bg-pauta/5" : "border-tinta/15"}`}
      onDragOver={e => { e.preventDefault(); if (!cheio) setArrastando(true); }}
      onDragLeave={() => setArrastando(false)}
      onDrop={e => { e.preventDefault(); setArrastando(false); const file = e.dataTransfer.files?.[0]; if (file && !cheio) arquivoSolto(file); }}
    >
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <input ref={arquivoLogo} type="file" aria-label="Anexar logo da empresa" accept=".png,.jpg,.jpeg" className="sr-only" tabIndex={-1} disabled={cheio} onChange={e => { const f = e.target.files?.[0]; if (f) controle.adicionar({ tipo: "logo", file: f }); e.target.value = ""; }} />
        <button type="button" className={BOTAO_GRADE} disabled={cheio} onClick={() => arquivoLogo.current?.click()}>
          <IconImagem className="h-7 w-7" /><span className="text-sm font-medium leading-tight">Logo da empresa<br /><span className="text-xs font-normal text-tinta-3">PNG ou JPG</span></span>
        </button>

        <input ref={arquivoPdf} type="file" aria-label="Anexar PDF ou apresentação" accept=".pdf" className="sr-only" tabIndex={-1} disabled={cheio} onChange={e => { const f = e.target.files?.[0]; if (f) controle.adicionar({ tipo: "arquivo", file: f }); e.target.value = ""; }} />
        <button type="button" className={BOTAO_GRADE} disabled={cheio} onClick={() => arquivoPdf.current?.click()}>
          <IconDocumento className="h-7 w-7" /><span className="text-sm font-medium leading-tight">PDF ou<br />apresentação</span>
        </button>

        <input ref={arquivoPlanilha} type="file" aria-label="Anexar Excel ou CSV" accept=".xlsx,.csv" className="sr-only" tabIndex={-1} disabled={cheio} onChange={e => { const f = e.target.files?.[0]; if (f) controle.adicionarLocal(materialLocal(f.name, "planilha")); e.target.value = ""; }} />
        <button type="button" className={BOTAO_GRADE} disabled={cheio} onClick={() => arquivoPlanilha.current?.click()}>
          <IconExcel className="h-7 w-7" /><span className="text-sm font-medium leading-tight">Excel ou CSV</span>
        </button>

        <button type="button" className={BOTAO_GRADE} aria-expanded={linkAberto === "notion"} disabled={cheio} onClick={() => abrirLink("notion")}>
          <IconNotion className="h-7 w-7" /><span className="text-sm font-medium leading-tight">Notion</span>
        </button>

        <button type="button" className={BOTAO_GRADE} aria-expanded={linkAberto === "google"} disabled={cheio} onClick={() => abrirLink("google")}>
          <span className="flex gap-0.5"><IconGoogleDocs className="h-7 w-7" /><IconGoogleSheets className="h-7 w-7" /></span>
          <span className="text-sm font-medium leading-tight">Google Docs<br />ou Planilhas</span>
        </button>

        <button type="button" className={BOTAO_GRADE} aria-expanded={importar} disabled={cheio} onClick={() => { setImportar(v => !v); setLinkAberto(null); }}>
          <IconTexto className="h-7 w-7" /><span className="text-sm font-medium leading-tight">Colar texto</span>
        </button>
      </div>
      <p className="mt-2.5 text-center text-xs text-tinta-3">{cheio ? "Até 5 materiais — remova um para adicionar outro." : "ou arraste um arquivo aqui (PDF, PNG, JPG, XLSX ou CSV)"}</p>
      {erroSolto && <p role="alert" className="mt-1 text-center text-xs text-pauta-escura">{erroSolto}</p>}
    </div>

    {linkAberto && !cheio && <div className="mt-4 space-y-2 border-l-2 border-tinta/10 pl-4">
      <label htmlFor={`${id}-link`} className="flex items-center gap-1.5 text-sm text-tinta-2"><IconLink className="h-4 w-4" />Cole o link público {linkAberto === "notion" ? "da página do Notion" : "do Google Docs ou Planilhas"}</label>
      <div className="flex gap-2">
        <input
          id={`${id}-link`} className={CAMPO_CONTEXTO} inputMode="url" placeholder={linkAberto === "notion" ? "https://www.notion.so/minha-pagina" : "https://docs.google.com/document/d/..."}
          value={link} onChange={e => { setLink(e.target.value); setLinkErro(""); }}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); adicionarLink(); } }}
        />
        <button type="button" className={BOTAO_CONTEXTO} disabled={!link.trim()} onClick={adicionarLink}>Adicionar</button>
      </div>
      {linkErro && <p role="alert" className="text-sm text-pauta-escura">{linkErro}</p>}
      <p className="text-xs text-tinta-3">No {linkAberto === "notion" ? "Notion" : "Google"}, em Compartilhar, deixe o link acessível para qualquer pessoa antes de colar aqui.</p>
    </div>}

    {importar && !cheio && <div className="mt-4 space-y-3 border-l-2 border-tinta/10 pl-4">
      <p className="text-sm text-tinta-2">Cole um trecho de texto — de onde vier: notas, e-mail, outra ferramenta.</p>
      <label className="block text-sm">Nome do material<input className={`mt-1 ${CAMPO_CONTEXTO}`} value={nome} maxLength={160} onChange={e => setNome(e.target.value)} placeholder="Ex.: entrevistas com clientes" /></label>
      <label className="block text-sm">Conteúdo escolhido<textarea className={`mt-1 ${CAMPO_CONTEXTO}`} rows={5} value={texto} maxLength={20_000} onChange={e => setTexto(e.target.value)} placeholder="Cole o trecho que vai ajudar a entender a empresa." /></label>
      <p className="text-xs text-tinta-3">{texto.length}/20.000 caracteres. Revise o trecho antes de enviar.</p>
      <button type="button" className={BOTAO_CONTEXTO} disabled={!nome.trim() || !texto.trim()} onClick={() => { controle.adicionar({ nome: nome.trim(), texto: texto.trim(), origem: "outro" }); setNome(""); setTexto(""); setImportar(false); }}>Adicionar conteúdo</button>
    </div>}

    <ul className="mt-4 space-y-3">
      {controle.estado.itens.map(item => <li key={item.id} className="min-w-0 rounded-2xl border border-tinta/10 p-3">
        <div className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2 break-words text-sm font-medium">
            <span className="shrink-0 text-tinta-3">{iconePara(item.material?.origem ?? "outro", item.material?.texto_manual)}</span>
            {item.nome}
          </span>
          <button type="button" className="min-h-10 shrink-0 text-sm underline underline-offset-4" aria-label={`Remover ${item.nome}`} onClick={() => controle.remover(item.id)}>Remover</button>
        </div>
        <p role="status" className="text-sm text-tinta-3">{item.estado === "processando" ? "Lendo…" : item.estado === "pronto" ? "Pronto" : "Não foi possível ler"}</p>
        {item.material?.origem === "logo" && item.material.cores.length > 0 && <div className="mt-2 flex items-center gap-1.5" aria-hidden>
          {item.material.cores.map((c, i) => <span key={i} title={`${c.hex} (${c.origem})`} className="h-5 w-5 rounded-full border border-tinta/15" style={{ background: c.hex }} />)}
        </div>}
        {item.erro && <><p role="alert" className="mt-2 text-sm text-pauta-escura">{item.erro}</p><button type="button" className={`mt-2 ${BOTAO_CONTEXTO}`} aria-label={`Tentar novamente ${item.nome}`} onClick={() => controle.retry(item.id)}>Tentar de novo</button></>}
        {item.material && <details className="mt-2 text-sm"><summary className="min-h-10 cursor-pointer py-2 underline underline-offset-4">Revisar conteúdo</summary>
          {item.material.avisos.map((a, i) => <p key={i} className="mb-2 text-tinta-3">{a}</p>)}
          {item.material.texto_manual !== undefined && <label className="block">{["notion", "google", "link"].includes(item.material.origem) ? "Link guardado" : "Texto importado"}<textarea rows={item.material.origem === "notion" || item.material.origem === "google" ? 1 : 5} maxLength={20_000} className={`mt-1 ${CAMPO_CONTEXTO}`} value={item.material.texto_manual} onChange={e => controle.editar(item.id, { ...item.material!, texto_manual: e.target.value })} /></label>}
          {item.material.fatos.map((f, i) => <div key={i} className="mt-3"><label className="block first-letter:uppercase">{f.campo.replaceAll("_", " ")}<textarea rows={2} className={`mt-1 ${CAMPO_CONTEXTO}`} maxLength={500} value={f.texto} onChange={e => controle.editar(item.id, { ...item.material!, fatos: item.material!.fatos.map((x, j) => j === i ? { ...x, texto: e.target.value } : x) })} /></label><p className="text-xs text-tinta-3">Fonte: {f.evidencia || item.nome}</p><button type="button" className="min-h-10 underline" onClick={() => controle.editar(item.id, { ...item.material!, fatos: item.material!.fatos.filter((_, j) => j !== i) })}>Remover informação</button></div>)}
          {item.material.cores.length > 0 && <p className="mt-3 text-tinta-2">Cores encontradas: {item.material.cores.map(c => `${c.hex} (${c.origem})`).join(", ")}. Você escolhe quais aplicar ao revisar a empresa.</p>}
        </details>}
      </li>)}
    </ul>
    {cheio && <p className="mt-2 text-sm text-tinta-3">Até 5 materiais. Remova um para adicionar outro.</p>}
    <p className="mt-3 text-xs leading-relaxed text-tinta-3">Compartilhe apenas materiais que você pode usar, sem dados sensíveis desnecessários. A IA lê o arquivo para tirar o que interessa. Os arquivos originais não ficam salvos na plataforma; os posts gerados podem ser salvos.</p>
  </section>;
}
