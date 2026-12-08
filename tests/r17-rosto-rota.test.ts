// Rodada 17, Frente C (Lente): a rota de imagem só confere e aplica o rosto que o engine gravou no post
// (conferirRostoDoPost, src/lib/rosto/no-post.ts). A foto tem de ser da conta e as travas têm de passar.
import { describe, expect, it } from "vitest";
import type { MidiaGuardada } from "@/lib/midias/contrato";
import { conferirRostoDoPost, type PostParaRosto } from "@/lib/rosto/no-post";

let n = 0;
function foto(extra: Partial<MidiaGuardada> = {}): MidiaGuardada {
  const id = `00000000-0000-4000-8000-${String(900 + ++n).padStart(12, "0")}`;
  return {
    id, origem: "upload", caminho: `midias/w/${id}.jpg`, url_origem: null, largura: 1200, altura: 1600, status: "analisada", erro: null,
    analise: { pessoas: "founder", quantas_pessoas: 1, ambiente: "", marca_visivel: false, clima: "", descricao: "d", rosto: { x: 0.3, y: 0.1, w: 0.3, h: 0.25 }, foco: { x: 0.5, y: 0.3 }, serve_para: ["capa"], qualidade: 4, texto_na_imagem: null, ideia_de_post: "" } as never,
    marcacao: "founder", usada_em: 0, ultimo_uso: null, criado_em: "2026-10-06T00:00:00Z", ...extra,
  } as MidiaGuardada;
}
const ia = () => foto({ origem: "gerada_ia", marcacao: null, largura: 1024, altura: 1536 });
type PostComRosto = PostParaRosto & { rosto_midia_id?: string | null; rosto_fecho_midia_id?: string; pedido_rosto?: "sem_foto" | "foto_pequena" };
const post = (p: Partial<PostComRosto> = {}): PostComRosto => ({ template: "capa-gancho", trilho: "founder", gancho: "Todo dono de empresa adia esta conversa", ...p });
const conferir = (p: PostComRosto, midias: MidiaGuardada[], op: Partial<Parameters<typeof conferirRostoDoPost>[1]> = {}) =>
  conferirRostoDoPost(p, { pref: "automatico", midias, consentimentoIA: true, ligado: true, ...op });

describe("conferirRostoDoPost: o que o engine gravou, conferido contra a conta e as travas", () => {
  it("foto real da conta na capa e outra na chamada final: viram midia:<id>", () => {
    const [a, b] = [foto(), foto()];
    expect(conferir(post({ rosto_midia_id: a.id, rosto_fecho_midia_id: b.id }), [a, b])).toEqual({ capa: { src: `midia:${a.id}` }, fecho: { src: `midia:${b.id}` } });
  });

  it("foto de IA aprovada leva o aviso de IA; sem consentimento ativo ou em gancho de prova, é ignorada", () => {
    const x = ia();
    expect(conferir(post({ rosto_midia_id: x.id }), [x]).capa).toEqual({ src: `midia:${x.id}`, gerada_ia: true });
    expect(conferir(post({ rosto_midia_id: x.id }), [x], { consentimentoIA: false }).capa).toBeUndefined();
    expect(conferir(post({ rosto_midia_id: x.id, gancho: "O resultado do cliente depois de 30 dias" }), [x]).capa).toBeUndefined();
    const r = foto();
    expect(conferir(post({ rosto_midia_id: r.id, gancho: "O resultado do cliente depois de 30 dias" }), [r]).capa).toEqual({ src: `midia:${r.id}` });
  });

  it("id forjado, de outra conta, marcado Não usar ou pequeno demais: ignorado", () => {
    const a = foto();
    expect(conferir(post({ rosto_midia_id: "00000000-0000-4000-8000-0000000000ff" }), [a])).toEqual({});
    const naoUsar = foto({ marcacao: "nao_usar" });
    expect(conferir(post({ rosto_midia_id: naoUsar.id }), [naoUsar])).toEqual({});
    const pequena = foto({ largura: 492, altura: 960 });
    expect(conferir(post({ rosto_midia_id: pequena.id }), [pequena])).toEqual({});
  });

  it("a chamada final nunca é a mesma foto da capa", () => {
    const a = foto();
    expect(conferir(post({ rosto_midia_id: a.id, rosto_fecho_midia_id: a.id }), [a])).toEqual({ capa: { src: `midia:${a.id}` } });
  });

  it("a chamada final vale sem capa (o freio tirou o rosto da capa)", () => {
    const a = foto();
    expect(conferir(post({ rosto_fecho_midia_id: a.id }), [a])).toEqual({ fecho: { src: `midia:${a.id}` } });
  });

  it("null é a pessoa que tirou o rosto do post, e o pedido de foto também deixa a capa sem rosto: nunca pessoa inventada", () => {
    const a = foto();
    expect(conferir(post({ rosto_midia_id: null, rosto_fecho_midia_id: a.id }), [a])).toEqual({ semRosto: true });
    expect(conferir(post({ pedido_rosto: "sem_foto" }), [])).toEqual({ semRosto: true });
    expect(conferir(post({ pedido_rosto: "foto_pequena" }), [])).toEqual({ semRosto: true });
  });

  it("Pessoas, Só objetos, caso, prova, citação, post da empresa e a chave desligada: nada", () => {
    const a = foto();
    const comRosto = { rosto_midia_id: a.id, rosto_fecho_midia_id: undefined };
    expect(conferir(post(comRosto), [a], { pref: "pessoas" })).toEqual({});
    expect(conferir(post(comRosto), [a], { pref: "objetos" })).toEqual({});
    expect(conferir(post({ ...comRosto, tipo_pauta: "caso" }), [a])).toEqual({});
    expect(conferir(post({ ...comRosto, template_salvo: "bastidor" }), [a])).toEqual({});
    expect(conferir(post({ ...comRosto, template: "citacao" }), [a])).toEqual({});
    expect(conferir(post({ ...comRosto, trilho: "empresa" }), [a])).toEqual({});
    expect(conferir(post({ ...comRosto, trilho: "empresa" }), [a], { pref: "eu" }).capa).toBeDefined();
    expect(conferir(post(comRosto), [a], { ligado: false })).toEqual({});
  });

  it("post sem nada gravado (antigo, ou a regra não ligou): nada muda", () => {
    expect(conferir(post(), [foto()])).toEqual({});
  });
});
