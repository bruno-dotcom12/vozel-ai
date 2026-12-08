// A última página do PDF do material (Rodada 11): "Quer ajuda com isso? Fale comigo", na cor da marca, com o contato
// escolhido pelo founder num botão. O botão fica numa posição fixa (botaoDoFechamento) para o link clicável do PDF
// cair em cima dele. Satori (só flexbox), como os moldes da arte.
/* eslint-disable @next/next/no-img-element */
import { limpar } from "@/lib/render/templates";
import type { Tema } from "@/lib/render/tema";
import type { BrandProfile } from "@/lib/types";
import type { ContatoMaterial } from "./dm";

/** Retângulo do botão em px da página (x, y a partir do canto de cima). */
export function botaoDoFechamento(w: number, h: number) {
  const u = Math.min(w, h) / 1080;
  const pad = 84 * u;
  return { x: pad, y: h * 0.6, w: w - 2 * pad, h: 132 * u };
}

const ROTULO: Record<ContatoMaterial["tipo"], string> = { whatsapp: "Chamar no WhatsApp", agenda: "Marcar uma conversa", site: "Ir para o site" };

/** Como o contato aparece escrito abaixo do botão. */
export function contatoEscrito(c: ContatoMaterial): string {
  if (c.tipo === "whatsapp") {
    const d = c.valor.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : c.valor;
  }
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(c.valor.trim()) ? c.valor.trim() : `https://${c.valor.trim()}`);
    return (u.host + u.pathname).replace(/^www\./, "").replace(/\/$/, "");
  } catch {
    return c.valor;
  }
}

export function Fechamento({ brand, tema, titulo, contato, w, h, logo }: { brand: BrandProfile; tema: Tema; titulo: string; contato: ContatoMaterial; w: number; h: number; logo: string | null }) {
  const u = Math.min(w, h) / 1080;
  const pad = 84 * u;
  const b = botaoDoFechamento(w, h);
  return (
    <div style={{ display: "flex", flexDirection: "column", width: w, height: h, background: tema.primaria, padding: pad, position: "relative", color: tema.naPrimaria }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        {logo ? (
          <div style={{ display: "flex", width: 96 * u, height: 96 * u, borderRadius: 9999, background: "#ffffff", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
            <img src={logo} alt="" style={{ width: 66 * u, height: 66 * u, objectFit: "contain" }} />
          </div>
        ) : null}
        <div style={{ display: "flex", marginLeft: logo ? 24 * u : 0, fontFamily: "Titulo", fontSize: 40 * u, letterSpacing: -0.5 }}>{limpar(brand.nome)}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", position: "absolute", left: pad, right: pad, top: h * 0.24 }}>
        <div style={{ display: "flex", fontFamily: "Titulo", fontSize: 128 * u, lineHeight: 0.98, letterSpacing: -128 * u * 0.035 }}>Quer ajuda com isso?</div>
        <div style={{ display: "flex", marginTop: 32 * u, fontFamily: "Corpo", fontSize: 46 * u, lineHeight: 1.3, color: tema.mutedNaPrimaria }}>Fale comigo.</div>
      </div>
      <div
        style={{
          display: "flex",
          position: "absolute",
          left: b.x,
          top: b.y,
          width: b.w,
          height: b.h,
          borderRadius: 9999,
          background: tema.naPrimaria,
          color: tema.primaria,
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "Corpo",
          fontWeight: 700,
          fontSize: 46 * u,
        }}
      >
        {ROTULO[contato.tipo]}
      </div>
      <div style={{ display: "flex", position: "absolute", left: pad, right: pad, top: b.y + b.h + 28 * u, justifyContent: "center", fontFamily: "Corpo", fontSize: 34 * u, color: tema.mutedNaPrimaria }}>
        {contatoEscrito(contato)}
      </div>
      <div style={{ display: "flex", position: "absolute", left: pad, right: pad, bottom: pad, fontFamily: "Corpo", fontSize: 28 * u, lineHeight: 1.35, color: tema.mutedNaPrimaria }}>
        {`Material do post: ${limpar(titulo)}`}
      </div>
    </div>
  );
}
