// Rodada 22, kit de marca do vídeo (estudo-identidade-de-marca-no-video.md): montarKitMarcaVideo é pura. Três marcas bem diferentes (escritório sóbrio, pet/lifestyle,
// @ pessoal pobre) e a marca vazia: cada uma tem de sair com um kit próprio, e a vazia com o padrão neutro bom (sem amarelo fixo, sem tabela de nicho).
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import type { BrandProfile } from "@/lib/types";
import type { Palavra } from "@/lib/video/contrato";
import { energiaDaReceita, montarKitMarcaVideo, rankearLegendas } from "@/lib/video/kit-marca";
import { RECEITAS_DE_LEGENDA } from "@/lib/video/legenda-catalogo";
import { FONTES_DO_SERVIDOR, classeDaLetra, escolherLetra } from "@/lib/video/kit-marca-fontes";
import { medirFala, registrosDoTexto, sinaisDoFeed, tomEEnergia } from "@/lib/video/kit-marca-tom";

/** n palavras no ritmo de `ppm` palavras por minuto, com uma pausa de `pausaMs` a cada 12 palavras. */
function fala(n: number, ppm: number, pausaMs = 0): Palavra[] {
  const passo = 60_000 / ppm;
  let t = 500;
  return Array.from({ length: n }, (_, i) => {
    if (i && i % 12 === 0) t += pausaMs;
    const ini = Math.round(t);
    t += passo;
    return { texto: `palavra${i}`, ini_ms: ini, fim_ms: Math.round(t - passo * 0.2) };
  });
}

const base = (o: Partial<BrandProfile>): BrandProfile => ({
  url: "", dominio: "", nome: "", title: null, description: null, og: { title: null, description: null, image: null }, favicon: null, appleTouchIcon: null, logo: null, themeColor: null,
  headings: { h1: [], h2: [] }, paragrafos: [], redesEncontradas: {}, handles: {},
  paleta: { primaria: "#111111", secundaria: "#222222", destaque: "#333333", fundo: "#FFFFFF", texto: "#111111", todas: [] },
  fontes: { titulo: "", corpo: "", encontradas: [], sugeridas: true }, avisos: [], lidoEm: "2026-10-13", ...o,
}) as BrandProfile;

// A: escritório sóbrio (azul-marinho, dourado, serifa no CSS, logo marcado).
const ESCRITORIO = base({
  url: "https://exemplo-escritorio.com.br", dominio: "exemplo-escritorio.com.br", nome: "Escritório Exemplo", logo: "https://exemplo-escritorio.com.br/logo.svg",
  paleta: { primaria: "#1B2A4A", secundaria: "#B08D57", destaque: "#B08D57", fundo: "#FFFFFF", texto: "#1B2A4A", todas: [{ hex: "#1B2A4A", fonte: "css", peso: 0.6 }, { hex: "#B08D57", fonte: "css", peso: 0.3 }] },
  fontes: { titulo: "Playfair Display", corpo: "Georgia", encontradas: ["Playfair Display", "Georgia"], sugeridas: false },
  confianca: { cor: "alta", fonte: "alta", logo: "alta" },
  identidade: { versao: 2, origem: "marca", paleta: { primaria: "#1B2A4A", secundaria: "#B08D57", destaque: "#B08D57" }, fonte_titulo: "Fraunces", assinatura: "fio", chamada: "CONTINUA →", base: "claro", capa: "papel", acento: "primaria", grifo: "sublinhado", composicao: "foto_faixa", alinhamento: "esquerda", arquetipo: "editorial sóbrio", referencias: [] },
});
const FICHA_ESCRITORIO = { tom: "Sóbrio, técnico e confiável, sem exagero.", idioma: "pt-BR" };

// B: @ de pet/lifestyle, sem site: cores dos posts (a pelagem bege não é cor de marca), foto de perfil de animal, fonte sugerida.
const PET = base({
  nome: "Pet Exemplo", sem_site: true, logo: "https://instagram.exemplo/foto-perfil.jpg",
  paleta: { primaria: "#F28C28", secundaria: "#C8A27A", destaque: "#F28C28", fundo: "#FFF7EE", texto: "#2B1B0E", todas: [{ hex: "#F28C28", fonte: "instagram-print", peso: 0.4 }, { hex: "#C8A27A", fonte: "instagram-print", peso: 0.3 }] },
  fontes: { titulo: "Sora", corpo: "Inter", encontradas: [], sugeridas: true },
  confianca: { cor: "media", fonte: "baixa", logo: "baixa" },
  instagram: { usuario: "petexemplo", nome: "Pet Exemplo", bio: "Dois cachorros, muita bagunça 🐶", seguidores: 1200, total_posts: 80, foto: null, posts: [
    { url: "a", legenda: "Hoje teve passeio de manhã 🐶🐾 e bagunça na sala!!", curtidas: 90, comentarios: 4, data: null, formato: "imagem", imagem: null },
    { url: "b", legenda: "Quem aí também tem um assim? 😂 Conta pra gente!", curtidas: 70, comentarios: 8, data: null, formato: "imagem", imagem: null },
    { url: "c", legenda: "Domingo é dia de preguiça 😴 Vem ver!", curtidas: 60, comentarios: 2, data: null, formato: "imagem", imagem: null },
  ] },
});
const FICHA_PET = { tom: "Caloroso, divertido e próximo de quem tem bicho em casa." };

// C: @ pessoal pobre (bio curta, 2 posts, nada de cor ou logo).
const POBRE = base({
  nome: "Ana Exemplo", sem_site: true,
  paleta: { primaria: "#6B7280", secundaria: "#9CA3AF", destaque: "#4B5563", fundo: "#FFFFFF", texto: "#111111", todas: [{ hex: "#6B7280", fonte: "fallback", peso: 0.1 }] },
  confianca: { cor: "baixa", fonte: "baixa", logo: "baixa" },
  instagram: { usuario: "anaexemplo", nome: "Ana Exemplo", bio: "Eu.", seguidores: 120, total_posts: 3, foto: null, posts: [
    { url: "a", legenda: "Primeiro post.", curtidas: 4, comentarios: 0, data: null, formato: "imagem", imagem: null },
    { url: "b", legenda: "Segundo.", curtidas: 3, comentarios: 0, data: null, formato: "imagem", imagem: null },
  ] },
});

describe("montarKitMarcaVideo: escritório sóbrio", () => {
  const kit = montarKitMarcaVideo({ brand: ESCRITORIO, ficha: FICHA_ESCRITORIO, fala: { palavras: fala(60, 118, 700) } });
  it("lê tom sóbrio, energia baixa, e o movimento calmo com entrada em fade", () => {
    expect(kit.tom.registro).toBe("sobrio");
    expect(kit.tom.energia).toBe("baixa");
    expect(kit.movimento).toMatchObject({ ritmo: "calmo", entrada: "fade", intensidade: "discreta" });
    expect(kit.som.clima).toBe("calmo");
    expect(kit.tom.de).toEqual(expect.arrayContaining(["ficha.tom", "identidade.arquetipo", "fala"]));
  });
  it("mantém a cor da marca (dourado lê sobre o vídeo) e a serifa só no gancho; a legenda sai em sans com o aviso", () => {
    expect(kit.cores.destaque).toMatchObject({ hex: "#B08D57", de: "brand.paleta.destaque", confianca: "alta" });
    expect(kit.cores.destaque.ajustada).toBeUndefined();
    expect(kit.cores.contraste_ok).toBe(true);
    expect(kit.fontes.gancho.familia).toBe("Fraunces");
    expect(FONTES_DO_SERVIDOR[kit.fontes.legenda.familia].classe).toBe("sans");
    expect(kit.fontes.legenda.original).toBe("Georgia");
    expect(kit.fontes.legenda.peso).toBeLessThanOrEqual(700);
    expect(kit.fontes.caixa_alta.valor).toBe(false);
    expect(kit.avisos.join(" ")).toMatch(/Georgia/);
  });
  it("põe o logo só porque a confiança é alta, e usa o grifo e o alinhamento da identidade", () => {
    expect(kit.logo).toMatchObject({ url: "https://exemplo-escritorio.com.br/logo.svg", uso: "selo_no_fim", confianca: "alta" });
    expect(kit.forma.grifo.valor).toBe("sublinhado");
    expect(kit.forma.alinhamento.valor).toBe("esquerda");
    expect(kit.forma.cantos).toBe("vivos");
  });
  it("recomenda uma receita calma, de grifo discreto, nunca a tela cheia nem a de ritmo alto", () => {
    const r = RECEITAS_DE_LEGENDA.find((x) => x.id === kit.legenda.recomendada)!;
    expect(r.papel).toBe("base");
    expect(r.automatica).toBe(true);
    expect(energiaDaReceita(r)).not.toBe("alta");
    expect(kit.legenda.receita).toBe(kit.legenda.recomendada);
    expect(kit.legenda.motivo).toMatch(/^Combina com a marca/);
  });
});

describe("montarKitMarcaVideo: pet e lifestyle (@ sem site)", () => {
  const kit = montarKitMarcaVideo({ brand: PET, ficha: FICHA_PET, fala: { palavras: fala(60, 190) } });
  it("lê tom caloroso e energia alta, entrada que sobe e cantos arredondados", () => {
    expect(["caloroso", "jovem"]).toContain(kit.tom.registro);
    expect(kit.tom.energia).toBe("alta");
    expect(kit.movimento).toMatchObject({ ritmo: "rapido", entrada: "sobe", intensidade: "forte" });
    expect(kit.som.clima).toBe("animado");
    expect(kit.forma.cantos).toBe("arredondados");
  });
  it("usa a cor viva dos posts e descarta a pelagem (tom de pele) como cor da marca", () => {
    expect(kit.cores.destaque.hex).toBe("#F28C28");
    expect(kit.cores.chave.hex).not.toBe("#C8A27A");
    expect(contrastRatio(kit.cores.destaque.hex, "#111111")).toBeGreaterThanOrEqual(4.5);
  });
  it("sem selo (foto de perfil de bicho não é logo) e com o par de letras sugerido, de confiança baixa", () => {
    expect(kit.logo).toBeNull();
    expect(kit.fontes.legenda).toMatchObject({ familia: "Inter", peso: 800, confianca: "baixa" });
    expect(kit.fontes.gancho.familia).toBe("Sora");
  });
  it("não repete a receita do escritório", () => {
    const escritorio = montarKitMarcaVideo({ brand: ESCRITORIO, ficha: FICHA_ESCRITORIO, fala: { palavras: fala(60, 118, 700) } });
    expect(kit.legenda.recomendada).not.toBe(escritorio.legenda.recomendada);
  });
});

describe("montarKitMarcaVideo: @ pessoal pobre", () => {
  it("tudo com confiança baixa, destaque neutro com grifo por peso, sem selo, e avisa em uma linha", () => {
    const kit = montarKitMarcaVideo({ brand: POBRE, fala: { palavras: fala(50, 150) } });
    expect(kit.cores.destaque).toMatchObject({ hex: "#FFFFFF", confianca: "baixa" });
    expect(kit.forma.grifo_por_peso).toBe(true);
    expect(kit.fontes.legenda).toMatchObject({ familia: "Inter", peso: 800, confianca: "baixa" });
    expect(kit.logo).toBeNull();
    expect(kit.confianca_geral).toBe("baixa");
    expect(kit.tom.confianca_registro).toBe("baixa");
    expect(kit.avisos.join(" ")).toMatch(/destaque neutro/);
  });
  it("quem decide energia e ritmo é a fala: a mesma marca pobre com fala rápida e com fala lenta", () => {
    const rapida = montarKitMarcaVideo({ brand: POBRE, fala: { palavras: fala(60, 200) } });
    const lenta = montarKitMarcaVideo({ brand: POBRE, fala: { palavras: fala(40, 100, 900) } });
    expect(rapida.tom.energia).toBe("alta");
    expect(lenta.tom.energia).toBe("baixa");
    expect(rapida.movimento.ritmo).toBe("rapido");
    expect(lenta.movimento.ritmo).toBe("calmo");
    expect(rapida.cores.destaque.hex).toBe("#FFD400");
    expect(lenta.cores.destaque.hex).toBe("#FFFFFF");
    expect(rapida.tom.de).toContain("fala");
  });
});

describe("montarKitMarcaVideo: marca vazia", () => {
  it("sai completo e neutro, sem lançar, sem amarelo fixo e sem selo", () => {
    for (const kit of [montarKitMarcaVideo(), montarKitMarcaVideo({}), montarKitMarcaVideo({ brand: null, contexto: null, fala: null })]) {
      expect(kit.versao).toBe(1);
      expect(kit.origem).toBe("gerado");
      expect(kit.tom).toMatchObject({ registro: "direto", energia: "media", confianca_registro: "baixa", confianca_energia: "baixa" });
      expect(kit.cores.destaque).toMatchObject({ hex: "#FFFFFF", confianca: "baixa" });
      expect(kit.fontes.legenda).toMatchObject({ familia: "Inter", peso: 800 });
      expect(kit.logo).toBeNull();
      expect(kit.confianca_geral).toBe("baixa");
      expect(kit.limites).toEqual({ cobrir_rosto: false, sem_midia_com_credito: true, sem_video_de_ia: true, cartao_sem_fundo: true });
      expect(kit.idioma.codigo).toBe("pt-BR");
      expect(kit.legenda.ranking.length).toBe(RECEITAS_DE_LEGENDA.filter((r) => r.papel === "base").length);
    }
  });
});

describe("montarKitMarcaVideo: princípios", () => {
  it("é determinístico e serializa em JSON sem perder nada", () => {
    const a = montarKitMarcaVideo({ brand: ESCRITORIO, ficha: FICHA_ESCRITORIO });
    const b = montarKitMarcaVideo({ brand: ESCRITORIO, ficha: FICHA_ESCRITORIO });
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
  it("não consulta o nicho: o mesmo perfil com outro nicho informado dá o mesmo kit", () => {
    const um = montarKitMarcaVideo({ brand: { ...PET, nicho_informado: "pets" } as BrandProfile, ficha: FICHA_PET });
    const outro = montarKitMarcaVideo({ brand: { ...PET, nicho_informado: "advocacia" } as BrandProfile, ficha: FICHA_PET });
    expect(um).toEqual(outro);
  });
  it("cor escura da marca é clareada no mesmo matiz para ler sobre o vídeo, e conta como ajustada", () => {
    const escura = base({ ...ESCRITORIO, paleta: { ...ESCRITORIO.paleta, destaque: "#14213D", primaria: "#14213D", secundaria: "#14213D" }, identidade: undefined });
    const kit = montarKitMarcaVideo({ brand: escura, ficha: FICHA_ESCRITORIO });
    expect(kit.cores.destaque.ajustada).toBe(true);
    expect(contrastRatio(kit.cores.destaque.hex, "#111111")).toBeGreaterThanOrEqual(4.5);
    expect(kit.cores.destaque.confianca).not.toBe("alta");
  });
  it("kit confirmado pelo founder volta como está, mesmo com marca nova", () => {
    const antes = { ...montarKitMarcaVideo({ brand: ESCRITORIO }), origem: "confirmado_pelo_founder" as const };
    expect(montarKitMarcaVideo({ brand: PET, anterior: antes })).toBe(antes);
  });
  it("o contexto confirmado vence a leitura: cor confirmada pelo founder tem confiança alta", () => {
    const contexto = { versao: 1, empresa: "Exemplo", revisao: 1, entendimento: { negocio: "x", segmento: "", publico: "", nicho: "outro", evidencias: [], duvidas: [], fonte: "manual", ficha: { tom: "Direto e prático." } }, materiais: [], paleta: { primaria: "#0055AA", secundaria: "#FFB000", destaque: "#00C2A8" }, origem_cor: "confirmada" } as never;
    const kit = montarKitMarcaVideo({ brand: POBRE, contexto });
    expect(kit.cores.destaque).toMatchObject({ hex: "#00C2A8", de: "contexto.paleta.destaque", confianca: "alta" });
    expect(kit.tom.registro).toBe("direto");
    expect(kit.nome).toBe("Ana Exemplo");
  });
  it("textos do kit sem travessão e sem a palavra grátis", () => {
    const kits = [ESCRITORIO, PET, POBRE].map((brand) => montarKitMarcaVideo({ brand }));
    const texto = JSON.stringify(kits.map((k) => [k.avisos, k.legenda.motivo, k.legenda.ranking.map((o) => o.motivos)]));
    expect(texto).not.toMatch(/—|grátis|gratis|free/i);
  });
});

describe("ranking de legendas", () => {
  const kitBase = montarKitMarcaVideo({ brand: ESCRITORIO, ficha: FICHA_ESCRITORIO });
  it("só receitas de base entram (a tela cheia que cobre o rosto fica de fora) e as só-opção nunca são a recomendada", () => {
    const ids = kitBase.legenda.ranking.map((o) => o.id);
    expect(ids).not.toContain("gigante-cinetica-uma-palavra");
    expect(kitBase.legenda.ranking.filter((o) => o.somente_opcao).map((o) => o.id)).toContain("editorial-serifa-em-caixa");
    const ultra = montarKitMarcaVideo({ brand: base({ ...ESCRITORIO, paleta: { ...ESCRITORIO.paleta, destaque: "#1F3D2E" } }), ficha: { tom: "Elegante e sofisticado, premium." } });
    expect(ultra.legenda.ranking.find((o) => o.id === ultra.legenda.recomendada)!.somente_opcao).toBe(false);
  });
  it("a ordem muda com a energia: o mesmo kit pedindo ritmo alto e ritmo baixo", () => {
    const baixa = rankearLegendas({ cores: kitBase.cores, fontes: kitBase.fontes, forma: kitBase.forma, tom: { registro: "direto", energia: "baixa" } });
    const alta = rankearLegendas({ cores: kitBase.cores, fontes: kitBase.fontes, forma: kitBase.forma, tom: { registro: "direto", energia: "alta" } });
    expect(baixa.map((o) => o.id)).not.toEqual(alta.map((o) => o.id));
    expect(energiaDaReceita(RECEITAS_DE_LEGENDA.find((r) => r.id === baixa[0].id)!)).not.toBe("alta");
  });
  it("cor de destaque que não lê sobre o vídeo perde ponto nas receitas que usam a cor da marca, e diz por quê", () => {
    const cores = { ...kitBase.cores, destaque: { ...kitBase.cores.destaque, hex: "#1F3D2E" } };
    const rank = rankearLegendas({ cores, fontes: kitBase.fontes, forma: kitBase.forma, tom: { registro: "elegante", energia: "baixa" } });
    expect(rank.find((o) => o.id === "base-branca-sombra")!.motivos.join(" ")).toMatch(/não lê bem/);
    // as receitas de cor própria (acende, discreta) não sofrem com a cor da marca
    expect(rank.find((o) => o.id === "discreta-miuda")!.motivos.join(" ")).not.toMatch(/não lê bem/);
  });
});

describe("sinais de tom (sem nicho)", () => {
  it("vocabulário de tom: cada registro reconhece o jeito de a marca se descrever", () => {
    expect(registrosDoTexto("Sóbrio e confiável")).toHaveProperty("sobrio");
    expect(registrosDoTexto("Elegante, premium")).toHaveProperty("elegante");
    expect(registrosDoTexto("Acolhedora e próxima")).toHaveProperty("caloroso");
    expect(registrosDoTexto("Direta e prática")).toHaveProperty("direto");
    expect(registrosDoTexto("Descontraída e irreverente")).toHaveProperty("jovem");
    expect(registrosDoTexto(null)).toEqual({});
  });
  it("mede a fala: precisa de palavras e segundos suficientes", () => {
    expect(medirFala(fala(5, 150))).toBeNull();
    expect(medirFala(fala(10, 300))).toBeNull();
    expect(medirFala(fala(60, 190))!.pontos).toBeGreaterThan(0.4);
    expect(medirFala(fala(40, 100, 900))!.pontos).toBeLessThan(-0.5);
  });
  it("o feed só opina com 2 legendas ou mais", () => {
    expect(sinaisDoFeed(["uma só 😀"])).toBeNull();
    expect(sinaisDoFeed(["oi! 😀", "olá!! 🎉"])!.exclamacoes).toBeGreaterThanOrEqual(1);
  });
  it("sem sinal nenhum fica neutro-direto, energia média", () => {
    expect(tomEEnergia({})).toMatchObject({ registro: "direto", energia: "media", confianca_registro: "baixa" });
  });
});

describe("letras do servidor", () => {
  it("família embutida de classe aceita vale ela mesma, com o peso mais perto que existe", () => {
    expect(escolherLetra("Montserrat", ["sans"], 800)).toMatchObject({ familia: "Montserrat", peso: 800, aproximada: false });
    expect(escolherLetra("Poppins", ["sans"], 800)).toMatchObject({ familia: "Poppins", peso: 700 });
  });
  it("serifa na legenda cai em sans e avisa o original; serifa no gancho continua serifa", () => {
    expect(escolherLetra("Georgia", ["sans"], 700)).toMatchObject({ familia: "Inter", original: "Georgia", aproximada: true });
    expect(escolherLetra("Georgia", ["sans", "serifa", "display"], 800)).toMatchObject({ familia: "Fraunces", original: "Georgia" });
  });
  it("classifica pelo nome, sem lista de marcas", () => {
    expect(classeDaLetra("Courier New")).toBe("mono");
    expect(classeDaLetra("Great Script")).toBe("manuscrita");
    expect(classeDaLetra("Roboto")).toBe("sans");
    expect(classeDaLetra("Noto Serif")).toBe("serifa");
  });
});
