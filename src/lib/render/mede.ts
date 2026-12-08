// Medição da arte para o portão de qualidade (Rodada 10, contrato combinado com o Ocre): diz o que estoura o card
// e o que é parede de texto, sem desenhar, sem rede e sem IA. Lista vazia = cabe. Usa as mesmas caixas do desenho.
import type { TemplateId } from "@/lib/types";
import {
  arrobaDoNomeCurta,
  cabe,
  caixasDaCapa,
  caixasDeUmaImagem,
  caixasDoAntesDepois,
  caixasDoFim,
  caixasDoMeio,
  caixasDoPrint,
  contarPalavras,
  geometria,
  laminaParaDesenho,
  planoDoCarrossel,
  type CaixaTexto,
  type CampoMedido,
  type PostMedido,
} from "./caixas";
import { alturaDoGrupo, planoDaCapaViral, type ItemTexto } from "./plano-capa";
import { TAMANHOS, tamanhoPadrao, temaDaMarca, type Tema } from "./tema";
import type { BrandProfile } from "@/lib/types";
import type { DnaVisual } from "@/lib/radar/dna-contrato";
import { dnaDoPost, ehFio, plantaDoPost, type PostDaPlanta } from "./planta";
import { comCorpoUnico, diagramaDaLamina } from "./pecas/lamina";
import { auditarLegibilidade } from "./pecas/legibilidade";
import { corpoDaCausa } from "./causa";
import type { TextoDesenho } from "./pecas/diagrama";

export type { CampoMedido } from "./caixas";

export interface Estouro {
  /** Índice do slide (0 = capa); -1 = fora dos slides (nome e @ da marca). */
  slide: number;
  campo: CampoMedido;
  motivo: "estoura" | "parede-de-texto";
  /** Português simples, para o founder. */
  aviso: string;
}

export interface OpcoesMede {
  /**
   * A capa (e citação, dado e bastidor) vai ter imagem na faixa de cima? Com imagem, o título tem menos espaço.
   * Padrão: sim (mede o caso mais apertado).
   */
  comFoto?: boolean;
}

const NOME_CAMPO: Record<CampoMedido, string> = { marca: "o nome da marca", arroba: "o @ da marca", titulo: "o título", texto: "o texto", gancho: "o gancho", item: "um item da lista" };

function onde(slide: number, total: number) {
  if (slide < 0) return "";
  if (total <= 1) return "";
  return slide === 0 ? " da capa" : ` do slide ${slide + 1}`;
}

/**
 * Confere uma caixa: parede de texto primeiro (é o que o motor precisa reescrever); senão, se estoura. `soParede`: a
 * capa pelo viral mede o estouro pelo plano dela (conferirCapaViral), aqui só a parede.
 */
function conferir(out: Estouro[], c: CaixaTexto, slide: number, total: number, soParede = false) {
  if (!c.texto) return;
  const local = onde(slide, total);
  if (c.palavrasMax && contarPalavras(c.texto) > c.palavrasMax) {
    out.push({ slide, campo: c.campo, motivo: "parede-de-texto", aviso: `${NOME_CAMPO[c.campo]}${local} passa de ${c.palavrasMax} palavras, é texto demais para uma tela` });
  } else if (!soParede && !cabe(c)) {
    out.push({ slide, campo: c.campo, motivo: "estoura", aviso: `${NOME_CAMPO[c.campo]}${local} não cabe no card` });
  }
}

/** Itens demais numa lista (o molde mostra até 6). */
function itensDemais(out: Estouro[], n: number, slide: number, total: number) {
  if (n > 6) out.push({ slide, campo: "item", motivo: "parede-de-texto", aviso: `a lista${onde(slide, total)} tem ${n} itens; cabem até 6 numa tela` });
}

/** Tema só para medir: as medidas do plano não dependem das cores. */
let temaDeMedida: Tema | null = null;
const temaMedida = () =>
  (temaDeMedida ??= temaDaMarca({ paleta: { primaria: "#2448e8", secundaria: "#16e0bd", destaque: "#e3e8fd", fundo: "#f7f6f2", texto: "#16130f", todas: [] } } as unknown as BrandProfile));

/**
 * Rodada 13: com viral de origem, a capa que sai é a do plano do viral. Estoura quando algum grupo do plano, com o
 * texto grande já na letra mínima, passa da faixa dele (mesma folga de 10% do cabe). Devolve se havia plano.
 */
function conferirCapaViral(out: Estouro[], post: PostMedido, template: TemplateId, w: number, h: number, comFoto: boolean, nome: string, total: number): boolean {
  const plano = planoDaCapaViral({ post, template, tema: temaMedida(), w, h, foto: comFoto, rosto: false, nome, dominio: "" });
  if (!plano) return false;
  for (const g of plano.grupos) {
    if (alturaDoGrupo(g) <= (g.base - g.topo) * 1.1 + 0.01) continue;
    const textos = g.itens.filter((i): i is ItemTexto => i.tipo === "texto");
    const grande = textos.sort((a, b) => b.h - a.h)[0];
    const campo: CampoMedido = grande?.vinculo?.endsWith("titulo") ? "titulo" : "texto";
    if (!out.some((e) => e.slide === 0 && e.campo === campo)) out.push({ slide: 0, campo, motivo: "estoura", aviso: `${NOME_CAMPO[campo]}${onde(0, total)} não cabe no card` });
  }
  return true;
}

/**
 * O que estoura o card ou é parede de texto, no tamanho em que a arte vai sair (o da rede do post).
 * Síncrona e pura: o portão chama antes de liberar o post.
 */
/** A marca vista pela medição. `fontes`: as da marca (a arte pelo DNA mede o título com a largura da fonte que desenha). */
export interface MarcaMedida {
  nome: string;
  arroba?: string;
  fontes?: { titulo?: string; corpo?: string };
  paleta?: { primaria: string; secundaria: string; destaque: string; fundo: string; texto: string };
  /** R19 (A1): a fonte do título da identidade (o desenho a usa no título) e a base (clara ou escura); sem elas a medição usava a fonte padrão. */
  identidade?: { fonte_titulo?: string } | null;
  base?: "claro" | "escuro";
}

/**
 * R19 (A1): a marca como o desenho a vê (marcaDoBrand, planta.ts): as fontes e a paleta da marca, a fonte do título da identidade e a base. É o que o
 * portão passa à medição, para o texto ser medido na fonte em que a arte vai desenhá-lo.
 */
export function marcaParaMedir(brand: { fontes?: MarcaMedida["fontes"]; paleta?: MarcaMedida["paleta"]; identidade?: { fonte_titulo?: unknown; base?: unknown } | null }): Pick<MarcaMedida, "fontes" | "paleta" | "identidade" | "base"> {
  const fonteTitulo = brand.identidade?.fonte_titulo;
  const base = brand.identidade?.base;
  return {
    ...(brand.fontes ? { fontes: brand.fontes } : {}),
    ...(brand.paleta ? { paleta: brand.paleta } : {}),
    ...(typeof fonteTitulo === "string" ? { identidade: { fonte_titulo: fonteTitulo } } : {}),
    ...(base === "claro" || base === "escuro" ? { base } : {}),
  };
}

export function mede(post: PostMedido, template: TemplateId, marca?: MarcaMedida, opcoes: OpcoesMede = {}): Estouro[] {
  const comFoto = opcoes.comFoto ?? true;
  // Rodada 14: com o DNA do viral, a arte é a da planta; mede os textos que ela vai desenhar.
  // R19 (A1): o fio vai inteiro (antes o `fio` se perdia aqui e o fio era medido como um print solto, só o primeiro tweet).
  const dna = dnaDoPost({ template, viral_origem: post.viral_origem, ...(post.fio === true ? { fio: true } : {}) } as never);
  if (dna) return medeDna(post, template, dna, marca, comFoto);
  const carrossel = template === "capa-gancho";
  const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal ?? "instagram", carrossel)];
  const g = geometria(w, h);
  const out: Estouro[] = [];
  const total = carrossel ? post.slides.length : 1;

  switch (template) {
    case "capa-gancho": {
      const plano = planoDoCarrossel(post);
      plano.forEach((molde, i) => {
        const s = post.slides[i];
        if (molde.tipo === "capa") {
          const c = caixasDaCapa(g, post, comFoto);
          const viral = conferirCapaViral(out, post, template, w, h, comFoto, marca?.nome ?? "", total);
          conferir(out, c.titulo, i, total, viral);
          conferir(out, c.sub, i, total, viral);
        } else if (molde.tipo === "fim") {
          const c = caixasDoFim(g, s);
          conferir(out, c.titulo, i, total);
          conferir(out, c.texto, i, total);
        } else {
          if (molde.tipo === "checklist") itensDemais(out, molde.itens.length, i, total);
          // R16 (auditoria curta): a causa e a continuação dela medem pela caixa da causa, como a arte desenha.
          // R16 (opção A): a continuação mede sem o título, como a arte desenha.
          const caixas = Object.values(caixasDoMeio(g, molde, laminaParaDesenho(s), corpoDaCausa(post.slides, i)));
          for (const c of caixas) if (!(molde.tipo === "checklist" && c.campo === "item" && out.some((e) => e.slide === i && e.campo === "item"))) conferir(out, c, i, total);
        }
      });
      break;
    }
    case "print-x": {
      const nome = marca?.nome ?? "";
      const arroba = marca?.arroba || (nome ? arrobaDoNomeCurta(nome) : "");
      const c = caixasDoPrint(g, post.slides[0]?.texto || post.gancho, nome, arroba);
      conferir(out, c.texto, 0, 1, conferirCapaViral(out, post, template, w, h, comFoto, nome, 1));
      if (nome && !cabe(c.nome, 1)) out.push({ slide: -1, campo: "marca", motivo: "estoura", aviso: "o nome da marca não cabe no cabeçalho do print" });
      if (arroba && !cabe(c.arroba, 1)) out.push({ slide: -1, campo: "arroba", motivo: "estoura", aviso: "o @ da marca não cabe no cabeçalho do print" });
      break;
    }
    case "antes-depois": {
      const lados: ["antes" | "depois", { titulo: string; texto: string }][] = [
        ["antes", post.slides[0] ?? { titulo: "", texto: "" }],
        ["depois", post.slides[1] ?? { titulo: "", texto: post.gancho }],
      ];
      lados.forEach(([rotulo, lado], i) => {
        const c = caixasDoAntesDepois(g, lado, rotulo, false);
        conferir(out, c.manchete, i, 2);
        conferir(out, c.texto, i, 2);
      });
      break;
    }
    default: {
      const caixas = caixasDeUmaImagem(g, post, template, comFoto, marca?.nome ?? "");
      if (template === "lista" || template === "checklist") itensDemais(out, post.slides.length - 1, 0, 1);
      const viral = conferirCapaViral(out, post, template, w, h, comFoto, marca?.nome ?? "", 1);
      for (const c of caixas) conferir(out, c, 0, 1, viral);
    }
  }
  return out;
}

const PALETA_MEDIDA = { primaria: "#2448e8", secundaria: "#16e0bd", destaque: "#e3e8fd", fundo: "#f7f6f2", texto: "#16130f" };

/**
 * Rodada 14: a medição da arte pelo DNA. Cada lâmina vira o diagrama que o desenho pinta; texto que não cabe na caixa
 * dele com a letra mínima estoura, e texto bem mais longo que o do viral (ou que uma tela aguenta) é parede.
 */
function medeDna(post: PostMedido, template: TemplateId, dna: DnaVisual, marca: MarcaMedida | undefined, comFoto: boolean): Estouro[] {
  const carrossel = template === "capa-gancho";
  // O fio é um carrossel de prints: uma imagem por tweet, cada um medido com a letra única do fio.
  const fio = ehFio({ template, ...(post.fio === true ? { fio: true } : {}) } as never);
  const { w, h } = TAMANHOS[tamanhoPadrao(post.rede_principal ?? "instagram", carrossel, dna.quadro)];
  const img = { tem: () => comFoto };
  // A mesma planta que a arte pinta (com o corpo único do carrossel), para medir o que sai de verdade.
  const planta = comCorpoUnico(plantaDoPost({ ...post, template } as PostDaPlanta, dna, { nome: marca?.nome ?? "", paleta: marca?.paleta ?? PALETA_MEDIDA, arroba: marca?.arroba, fontes: marca?.fontes, ...(marca?.identidade ? { identidade: marca.identidade } : {}), ...(marca?.base ? { base: marca.base } : {}) }, { temFoto: () => comFoto }), w, h, img);
  const u = Math.min(w, h) / 1080;
  const total = carrossel || fio ? Math.max(1, post.slides.length) : 1;
  const out: Estouro[] = [];
  for (let i = 0; i < total; i++) {
    const lam = planta.laminas[i];
    const d = diagramaDaLamina(planta, i, w, h, img);
    // O cabeçalho do print (nome e @ de quem fala) também avisa quando não cabe nem na letra mínima (R15: o print novo é
    // maior, mas um nome ou @ absurdo ainda estoura).
    for (const t of d.elementos) {
      if (t.tipo !== "texto" || (t.campo !== "marca" && t.campo !== "arroba") || t.cabe) continue;
      const campo: CampoMedido = t.campo;
      if (!out.some((e) => e.slide === -1 && e.campo === campo)) out.push({ slide: -1, campo, motivo: "estoura", aviso: `${NOME_CAMPO[campo]} não cabe no cabeçalho do print` });
    }
    const textos = d.elementos.filter((e): e is TextoDesenho => e.tipo === "texto" && (e.campo === "titulo" || e.campo === "texto" || e.campo === "item"));
    for (const t of textos) {
      const campo: CampoMedido = t.campo === "item" ? "item" : t.campo === "titulo" ? "titulo" : "texto";
      if (out.some((e) => e.slide === i && e.campo === campo)) continue;
      const limite = campo === "item" ? 12 : campo === "titulo" ? Math.max(16, Math.round(lam.texto.palavrasTitulo * 1.5)) : Math.max(45, Math.round(lam.texto.palavrasCorpo * 1.5));
      if (t.palavras > limite) out.push({ slide: i, campo, motivo: "parede-de-texto", aviso: `${NOME_CAMPO[campo]}${onde(i, total)} passa de ${limite} palavras, é texto demais para uma tela` });
      else if (!t.cabe) out.push({ slide: i, campo, motivo: "estoura", aviso: `${NOME_CAMPO[campo]}${onde(i, total)} não cabe no card` });
    }
    // R15, volta final: a auditoria de legibilidade. Contraste, vazio e razão título/corpo a arte já corrige no desenho;
    // a letra do texto abaixo do mínimo só some com menos texto, então vira estouro (o motor encurta).
    if (!out.some((e) => e.slide === i && e.campo === "texto") && auditarLegibilidade(d, u).some((a) => a.tipo === "corpo-pequeno")) {
      out.push({ slide: i, campo: "texto", motivo: "estoura", aviso: `${NOME_CAMPO.texto}${onde(i, total)} fica com a letra pequena demais para ler no celular` });
    }
  }
  return out;
}
