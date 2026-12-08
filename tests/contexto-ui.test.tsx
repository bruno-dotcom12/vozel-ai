// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { reduzirMateriais, type EstadoMateriais } from "@/lib/client/materiais";
import { MateriaisEmpresa, useMateriaisEmpresa } from "@/components/onboarding/MateriaisEmpresa";
import { useConcorrentes } from "@/components/onboarding/Concorrentes";
import recallo from "./fixtures/marcas/recallo.json";
import type { BrandProfile } from "@/lib/types";
import { contextoConfirmadoSchema, MAX_MATERIAIS } from "@/lib/contexto/contrato";
const material = { id: "m", nome: "Notas", origem: "notion" as const, fatos: [], cores: [], avisos: [], texto_manual: "Ensino de inglês" };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("ignora resultado removido, antigo e de outra empresa", () => {
  const state: EstadoMateriais = { empresaId: "a", revisao: 1, itens: [{ id: "m", nome: "Notas", estado: "processando", token: "novo" }] };
  const removed = reduzirMateriais(state, { tipo: "remover", id: "m" });
  expect(reduzirMateriais(removed, { tipo: "concluir", empresaId: "a", id: "m", token: "novo", material }).itens).toEqual([]);
  expect(reduzirMateriais(state, { tipo: "concluir", empresaId: "b", id: "m", token: "novo", material })).toBe(state);
  expect(reduzirMateriais(state, { tipo: "concluir", empresaId: "a", id: "m", token: "antigo", material })).toBe(state);
});
it("limita adições concorrentes e limpa materiais ao trocar empresa", () => {
  let state: EstadoMateriais = { empresaId: "a", revisao: 0, itens: [] };
  for (let i = 0; i < MAX_MATERIAIS + 1; i++) state = reduzirMateriais(state, { tipo: "adicionar", item: { id: String(i), nome: "Arquivo", token: String(i), estado: "processando" } });
  expect(state.itens).toHaveLength(MAX_MATERIAIS);
  expect(reduzirMateriais(state, { tipo: "empresa", empresaId: "b" }).itens).toEqual([]);
});
function Harness() { const controle = useMateriaisEmpresa("teste"); return <MateriaisEmpresa controle={controle} />; }
it("importa Notion manualmente de verdade e permite remover o resultado", async () => {
  vi.stubGlobal("fetch", async (_url: string, req: RequestInit) => {
    const body = JSON.parse(req.body as string);
    return { ok: true, json: async () => ({ material: { ...material, nome: body.nome, texto_manual: body.texto } }) };
  });
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Colar texto" }));
  expect(screen.getByText(/Cole um trecho de texto/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Nome do material"), { target: { value: "Notas de entrevistas" } });
  fireEvent.change(screen.getByLabelText("Conteúdo escolhido"), { target: { value: "Ensino de inglês" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar conteúdo" }));
  await waitFor(() => expect(screen.getByText("Pronto")).toBeTruthy());
  expect(screen.getByText("Notas de entrevistas")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Conectar/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Remover Notas de entrevistas" }));
  expect(screen.queryByText("Notas de entrevistas")).toBeNull();
});
it("mostra erro real de upload sem apagar os dados nem declarar leitura concluída", async () => {
  vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => ({ erro: "Configure a IA para ler arquivos." }) }));
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("Anexar PDF ou apresentação"), { target: { files: [new File(["pdf"], "manual.pdf", { type: "application/pdf" })] } });
  await waitFor(() => expect(screen.getByText("Configure a IA para ler arquivos.")).toBeTruthy());
  expect(screen.queryByText("Pronto para revisar")).toBeNull();
  expect(screen.getByRole("button", { name: "Tentar novamente manual.pdf" })).toBeTruthy();
});
it("upload de logo marca a origem e mostra as cores achadas pela IA", async () => {
  let corpoEnviado: FormData | undefined;
  vi.stubGlobal("fetch", async (_url: string, req: RequestInit) => {
    corpoEnviado = req.body as FormData;
    return { ok: true, json: async () => ({ material: { id: "logo1", nome: "marca.png", origem: "logo", fatos: [], cores: [{ hex: "#0055aa", origem: "estimada", evidencia: "" }], avisos: [] } }) };
  });
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("Anexar logo da empresa"), { target: { files: [new File(["png"], "marca.png", { type: "image/png" })] } });
  await waitFor(() => expect(screen.getByText("Pronto")).toBeTruthy());
  expect(corpoEnviado?.get("tipo")).toBe("logo");
  expect(screen.getByTitle("#0055aa (estimada)")).toBeTruthy();
});
it("Excel/CSV e link do Notion entram na lista sem chamar o servidor", async () => {
  const fetchEspiao = vi.fn();
  vi.stubGlobal("fetch", fetchEspiao);
  render(<Harness />);
  fireEvent.change(screen.getByLabelText("Anexar Excel ou CSV"), { target: { files: [new File(["a,b"], "clientes.csv", { type: "text/csv" })] } });
  expect(screen.getByText("clientes.csv")).toBeTruthy();
  expect(screen.getByText("Pronto")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Notion" }));
  const campo = screen.getByLabelText(/Cole o link público da página do Notion/);
  fireEvent.change(campo, { target: { value: "não é um link" } });
  fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
  expect(screen.getByText(/Cole um link começando com http/)).toBeTruthy();
  fireEvent.change(campo, { target: { value: "https://www.notion.so/minha-pagina-abc123" } });
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(screen.getByText("notion.so")).toBeTruthy();
  expect(fetchEspiao).not.toHaveBeenCalled();
});
it("busca recebe contexto, marca só os de confiança alta, e invalidação remove sugestões", async () => {
  const c = contextoConfirmadoSchema.parse({ versao: 1, empresa: "recallo.com.br", revisao: 1, entendimento: { negocio: "Inglês", segmento: "Idiomas", publico: "Adultos", nicho: "edtech", evidencias: [], duvidas: [], fonte: "manual" }, materiais: [] });
  let sent = "";
  vi.stubGlobal("fetch", async (_url: string, req: RequestInit) => { sent = String(req.body); return { ok: true, json: async () => ({ sugestoes: [{ nome: "Escola", url: "https://escola.com.br", motivo: "Idiomas", fonte: "ia", confianca: "alta", pre_marcar: true }, { nome: "Talvez", url: "https://talvez.com.br", motivo: "Cursos", fonte: "ia", confianca: "media", pre_marcar: false }] }) }; });
  const { result } = renderHook(() => useConcorrentes());
  act(() => result.current.buscar(recallo as BrandProfile, "Adultos", c));
  await waitFor(() => expect(result.current.status).toBe("pronto"));
  expect(JSON.parse(sent).contexto.entendimento.negocio).toBe("Inglês");
  // Só o de confiança alta vem marcado; o de confiança média fica para a pessoa conferir.
  expect(result.current.valor.marcados).toEqual(["https://escola.com.br/"]);
  act(() => result.current.invalidar()); expect(result.current.sugestoes).toEqual([]); expect(result.current.valor.marcados).toEqual([]);
});
