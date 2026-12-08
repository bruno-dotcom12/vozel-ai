// R22 telas: sugestões de música dos apps (TikTok e Instagram), tiradas de uma lista curada à mão (28 faixas, semana de
// 11/10/2026). O vozel.ai só cita título e artista: nada de áudio, link ou download. O casamento com o vídeo é por clima e
// energia, e o tipo da conta do founder (brand.tipo_conta) decide o que ele pode ver.
import { describe, expect, it } from "vitest";
import lista from "@/lib/video/musicas-apps.json";
import { CLIMAS_DE_MUSICA, entradaDoEstilo, sugerirMusicas, urlDoSomValida, type TipoContaRedes } from "@/lib/video/musicas-apps";

const HOJE = new Date("2026-10-12T12:00:00Z");
const ids = (s: ReturnType<typeof sugerirMusicas>) => s.sugestoes.map((x) => x.id);

describe("a lista", () => {
  it("tem as 28 faixas do documento, sem repetir id", () => {
    expect(lista.faixas).toHaveLength(28);
    expect(new Set(lista.faixas.map((f) => f.id)).size).toBe(28);
    expect(lista.lista_de).toBe("2026-10-11");
  });

  it("cada faixa tem título, artista, app, uso para empresa e a fonte", () => {
    for (const f of lista.faixas) {
      expect(f.titulo.length).toBeGreaterThan(1);
      expect(f.artista.length).toBeGreaterThan(1);
      expect(f.apps.length).toBeGreaterThan(0);
      for (const a of f.apps) expect(["instagram", "tiktok"]).toContain(a);
      expect(["comercial", "restrita", "nao_confirmada"]).toContain(f.uso_empresa);
      expect(f.fonte.length).toBeGreaterThan(5);
      expect(f.energia === null || (f.energia >= 1 && f.energia <= 5)).toBe(true);
      for (const c of f.clima) expect(CLIMAS_DE_MUSICA).toContain(c);
    }
  });

  it("as seções do documento: 10 comerciais, 3 restritas, o resto sem confirmação", () => {
    const por = (u: string) => lista.faixas.filter((f) => f.uso_empresa === u).length;
    expect(por("comercial")).toBe(10);
    expect(por("restrita")).toBe(3);
    expect(por("nao_confirmada")).toBe(15);
  });

  it("não leva link, arquivo de áudio nem endereço de download", () => {
    // Só url_som, e só a página oficial do som (validada abaixo).
    const semUrlSom = JSON.stringify(lista.faixas.map((f) => ({ ...f, url_som: undefined })));
    const texto = JSON.stringify(lista);
    expect(semUrlSom).not.toMatch(/https?:\/\//i);
    expect(texto).not.toMatch(/\.(mp3|wav|m4a|aac)\b/i);
    for (const f of lista.faixas) expect(Object.keys(f)).not.toEqual(expect.arrayContaining(["url"]));
  });

  it("o texto não tem travessão, 'grátis' nem 'free'", () => {
    expect(JSON.stringify(lista)).not.toMatch(/—|grátis|gratis|\bfree\b/i);
  });
});

describe("quem vê o quê, pelo tipo da conta", () => {
  const empresa: TipoContaRedes = { instagram: "empresa", tiktok: "empresa" };
  const criador: TipoContaRedes = { instagram: "criador", tiktok: "criador" };
  const comerciais = new Set(lista.faixas.filter((f) => f.uso_empresa === "comercial").map((f) => f.id));
  const porId = new Map(lista.faixas.map((f) => [f.id, f]));

  it("empresa vê só as comerciais", () => {
    const r = sugerirMusicas({ tipoConta: empresa, hoje: HOJE });
    expect(r.sugestoes.length).toBeGreaterThanOrEqual(5);
    for (const id of ids(r)) expect(comerciais.has(id)).toBe(true);
    expect(r.apenasComerciais).toBe(true);
  });

  it("sem resposta no onboarding, o mesmo cuidado da empresa", () => {
    const r = sugerirMusicas({ hoje: HOJE });
    for (const id of ids(r)) expect(comerciais.has(id)).toBe(true);
    expect(r.apenasComerciais).toBe(true);
  });

  it("criador e pessoal veem também as restritas e as sem confirmação", () => {
    const r = sugerirMusicas({ tipoConta: criador, hoje: HOJE, entrada: { energia: "alta" } });
    expect(ids(r).some((id) => !comerciais.has(id))).toBe(true);
    expect(r.apenasComerciais).toBe(false);
  });

  it("por rede: empresa no TikTok e criador no Instagram não mistura as regras", () => {
    const r = sugerirMusicas({ tipoConta: { instagram: "criador", tiktok: "empresa" }, hoje: HOJE, max: 28 });
    for (const s of r.sugestoes) {
      const f = porId.get(s.id)!;
      for (const app of s.apps) {
        if (app === "tiktok") expect(f.uso_empresa).toBe("comercial");
      }
    }
    // Uma faixa só do TikTok e não comercial nunca aparece.
    expect(ids(r)).not.toContain("m22");
  });
});

describe("casamento com o vídeo", () => {
  const criador: TipoContaRedes = { instagram: "criador", tiktok: "criador" };

  it("de 5 a 8 músicas", () => {
    for (const energia of ["baixa", "media", "alta"] as const) {
      const n = sugerirMusicas({ tipoConta: criador, entrada: { energia }, hoje: HOJE }).sugestoes.length;
      expect(n).toBeGreaterThanOrEqual(5);
      expect(n).toBeLessThanOrEqual(8);
    }
  });

  it("vídeo calmo pede faixa calma e vídeo animado pede faixa de batida", () => {
    const energia = (id: string) => lista.faixas.find((f) => f.id === id)!.energia ?? 3;
    const media = (e: "baixa" | "alta") => {
      const r = sugerirMusicas({ tipoConta: criador, entrada: { energia: e }, hoje: HOJE });
      return ids(r).slice(0, 4).reduce((s, id) => s + energia(id), 0) / 4;
    };
    expect(media("baixa")).toBeLessThan(2.2);
    expect(media("alta")).toBeGreaterThan(4);
  });

  it("o clima aproxima: calmo traz faixas calmas antes das que não dizem o clima", () => {
    const r = sugerirMusicas({ tipoConta: criador, entrada: { clima: "calmo", energia: "baixa" }, hoje: HOJE });
    const climaDe = (id: string) => lista.faixas.find((f) => f.id === id)!.clima;
    expect(climaDe(ids(r)[0])).toContain("calmo");
  });

  it("aceita os climas do vídeo (lo-fi, corporativo, energético) em tags de música", () => {
    const r = sugerirMusicas({ tipoConta: criador, entrada: { clima: "lo-fi" }, hoje: HOJE });
    expect(r.sugestoes.length).toBeGreaterThanOrEqual(5);
  });

  it("sem clima nem energia do vídeo, parte do estilo da edição", () => {
    expect(entradaDoEstilo("calmo-editorial").energia).toBe("baixa");
    expect(entradaDoEstilo("impacto").energia).toBe("alta");
    expect(entradaDoEstilo("conversa-rapida").energia).toBe("alta");
    expect(entradaDoEstilo("mentor-firme").energia).toBe("media");
    // O ritmo medido manda mais que o estilo.
    expect(entradaDoEstilo("impacto", "calmo").energia).toBe("baixa");
    expect(entradaDoEstilo(undefined, undefined)).toEqual({});
    const r = sugerirMusicas({ tipoConta: criador, entrada: entradaDoEstilo("calmo-editorial"), hoje: HOJE });
    expect(r.sugestoes.length).toBeGreaterThanOrEqual(5);
  });

  it("é determinístico", () => {
    const a = sugerirMusicas({ tipoConta: criador, entrada: { energia: "media" }, hoje: HOJE });
    const b = sugerirMusicas({ tipoConta: criador, entrada: { energia: "media" }, hoje: HOJE });
    expect(ids(a)).toEqual(ids(b));
  });

  it("não repete a mesma música", () => {
    const r = sugerirMusicas({ tipoConta: criador, hoje: HOJE, max: 28 });
    expect(new Set(ids(r)).size).toBe(r.sugestoes.length);
  });
});

describe("o que a tela mostra de cada música", () => {
  const r = sugerirMusicas({ tipoConta: { instagram: "empresa", tiktok: "criador" }, hoje: HOJE, max: 28 });

  it("título, artista, app, selo 'a confirmar' e uma linha de como achar", () => {
    for (const s of r.sugestoes) {
      expect(s.titulo && s.artista).toBeTruthy();
      expect(s.apps.length).toBeGreaterThan(0);
      expect(s.selo).toBe("a confirmar");
      expect(s.comoAchar.length).toBe(s.apps.length);
      for (const c of s.comoAchar) {
        expect(["instagram", "tiktok"]).toContain(c.app);
        expect(c.texto).toContain(s.titulo);
        expect(c.texto).not.toMatch(/—|grátis|gratis|\bfree\b|https?:/i);
      }
    }
  });

  it("conta de empresa é mandada para a biblioteca comercial de cada app", () => {
    const ig = r.sugestoes.find((s) => s.apps.includes("instagram"))!;
    expect(ig.comoAchar.find((c) => c.app === "instagram")!.texto).toMatch(/Sound Collection/);
    const emp = sugerirMusicas({ tipoConta: { tiktok: "empresa" }, hoje: HOJE });
    const tt = emp.sugestoes.find((s) => s.apps.includes("tiktok"))!;
    expect(tt.comoAchar.find((c) => c.app === "tiktok")!.texto).toMatch(/Commercial Music Library/);
  });

  it("conta de criador é mandada para a busca normal", () => {
    const tt = r.sugestoes.find((s) => s.apps.includes("tiktok"))!;
    expect(tt.comoAchar.find((c) => c.app === "tiktok")!.texto).toMatch(/Adicionar som/);
  });
});

describe("lista envelhece", () => {
  it("passou de duas semanas: some e avisa que está velha", () => {
    const r = sugerirMusicas({ tipoConta: { instagram: "criador" }, hoje: new Date("2026-10-26T12:00:00Z") });
    expect(r.vencida).toBe(true);
    expect(r.sugestoes).toEqual([]);
    expect(sugerirMusicas({ tipoConta: { instagram: "criador" }, hoje: new Date("2026-10-24T12:00:00Z") }).vencida).toBe(false);
  });

  it("diz de que dia é a lista", () => {
    expect(sugerirMusicas({ hoje: HOJE }).listaDe).toBe("2026-10-11");
  });
});

describe("url_som", () => {
  it("só entra no JSON link oficial do som, ou nada", () => {
    for (const f of lista.faixas as { url_som?: { instagram?: string; tiktok?: string } }[]) {
      for (const app of ["instagram", "tiktok"] as const) if (f.url_som?.[app] != null) expect(urlDoSomValida(app, f.url_som[app])).not.toBeNull();
    }
  });

  it("aceita só tiktok.com/music/ e instagram.com/reels/audio/ em https", () => {
    expect(urlDoSomValida("tiktok", "https://www.tiktok.com/music/Insomniac-7123456789")).toBe("https://www.tiktok.com/music/Insomniac-7123456789");
    expect(urlDoSomValida("tiktok", "https://tiktok.com/music/x-1")).toBeTruthy();
    expect(urlDoSomValida("instagram", "https://www.instagram.com/reels/audio/1234567890/")).toBeTruthy();
    for (const ruim of [
      "http://www.tiktok.com/music/x-1",
      "https://www.tiktok.com/@alguem/video/1",
      "https://www.tiktok.com/music/",
      "https://tiktok.com.evil.com/music/x-1",
      "https://evil.com/tiktok.com/music/x-1",
      "https://user:senha@www.tiktok.com/music/x-1",
      "javascript:alert(1)",
      "https://open.spotify.com/track/1",
      "",
      "tiktok.com/music/x-1",
    ]) expect(urlDoSomValida("tiktok", ruim)).toBeNull();
    expect(urlDoSomValida("instagram", "https://www.tiktok.com/music/x-1")).toBeNull();
    expect(urlDoSomValida("instagram", "https://www.instagram.com/reel/abc/")).toBeNull();
    expect(urlDoSomValida("tiktok", undefined)).toBeNull();
    expect(urlDoSomValida("tiktok", 42)).toBeNull();
  });
});

describe("links da Ocre (11/10)", () => {
  const links = (lista.faixas as unknown as { titulo: string; url_som?: Record<string, string> }[]).flatMap((f) => Object.entries(f.url_som ?? {}).map(([app, url]) => ({ titulo: f.titulo, app, url })));
  it("20 páginas de som conferidas: 13 do Instagram e 7 do TikTok, todas válidas", () => {
    expect(links).toHaveLength(20);
    expect(links.filter((l) => l.app === "instagram")).toHaveLength(13);
    expect(links.filter((l) => l.app === "tiktok")).toHaveLength(7);
    for (const l of links) expect(urlDoSomValida(l.app as "instagram" | "tiktok", l.url)).not.toBeNull();
  });
  it("sem ID seguro, sem link: as 8 faixas que a Ocre deixou vazias (inclui La La La e About You, de IDs errados)", () => {
    for (const t of ["Sweetly", "Love", "Love Story", "FREAKED OUT", "Two Fishes", "La La La (Gilmore Girls Theme)", "About You", "white rabbit's bells"]) expect(links.filter((l) => l.titulo === t)).toHaveLength(0);
  });
});
