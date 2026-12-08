// Rodada 14: o diagrama de uma lâmina inteira. Fundo no tom da lâmina, cartão (só quando o viral tem), a peça da
// composição e, por cima, a moldura que o viral tem (aba de título, perfil, logo, @, numeração, seta, borda). A moldura
// da casa (selo + "1 / 8" + DESLIZE + barra) não existe aqui: sem moldura no viral, sem moldura na peça.
// Puro (sem Node, sem React).
import { bestTextOn, contrastRatio, luminance, mix } from "@/lib/color";
import type { Planta, PlantaLamina } from "../planta";
import { cabecalhoDoPrint, CORPO, coresNoCartao, FIO_CORPO_MIN, MOLDURA_MIN, PECAS, PRINT_TEXTO, type Ctx } from "./composicoes";
import { pedeMensagem } from "../chamada";
import { corrigirLegibilidade } from "./legibilidade";

export { coresNoCartao };
import { texto, TRACO_SETA, TRACO_SILHUETA, type Diagrama, type Elemento, type ImagensDisponiveis, type Ret } from "./diagrama";

interface Moldura {
  /** Faixa reservada em cima e embaixo (px). */
  topo: number;
  base: number;
  /** Desenhados por cima da composição. */
  els: Elemento[];
}

function moldura(pl: Planta, l: PlantaLamina, w: number, h: number, u: number, pad: number, img: ImagensDisponiveis, naFoto: boolean, margemCartao: number): Moldura {
  const m = l.moldura;
  const els: Elemento[] = [];
  const cor = naFoto ? "#ffffff" : l.cores.tinta;
  const apoio = naFoto ? "#ffffff" : l.cores.apoio;
  const fundoClaro = !naFoto && luminance(l.cores.fundo) > 0.5;
  let topo = 0;
  let base = 0;
  const xm = margemCartao || pad;
  // A numeração fica no canto de cima: o nome do perfil e o título da série param antes dela (nunca uma caixa de texto
  // sobre a outra).
  const reservaNumero = m.numeracao && m.rodape !== "numero-pagina" ? 160 * u : 0;

  const cabecalho = l.papel === "capa" && (m.cabecalho === "aba-titulo" || m.cabecalho === "titulo-serie") ? "nenhum" : m.cabecalho;
  switch (cabecalho) {
    case "aba-titulo": {
      // Aba com o título da série, sobre a borda de cima do cartão (ou do conteúdo).
      // A aba na cor da marca que salta do fundo (a aba azul-escura sobre o azul do viral); sem ela, o fundo escurecido.
      const aba = contrastRatio(l.cores.destaque, l.cores.fundo) >= 3 && !naFoto ? l.cores.destaque : mix(l.cores.fundo, "#000000", 0.55);
      const naAba = bestTextOn(aba, ["#ffffff", "#121212"]);
      const t = texto({ texto: pl.serie, w: w * 0.68, h: 90 * u, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.peso, max: 40 * u, min: MOLDURA_MIN * u, caixaAlta: true, cor: naAba, campo: "titulo", lh: 1.08 });
      const ah = t.h + 30 * u;
      const y = 36 * u;
      els.push({ tipo: "caixa", x: xm - 10 * u, y, w: t.w + 44 * u, h: ah, cor: aba });
      els.push({ ...t, x: xm + 12 * u, y: y + 15 * u });
      // Sobre a borda do cartão, a aba invade a margem dele; sem cartão, o conteúdo começa depois dela.
      topo = margemCartao ? y + ah * 0.55 : y + ah + 6 * u;
      break;
    }
    case "perfil": {
      const lado = 76 * u;
      const y = 40 * u;
      if (img.tem("autor")) els.push({ tipo: "imagem", chave: "autor", ajuste: "cover", x: pad, y, w: lado, h: lado, raio: lado / 2, foco: "50% 28%" });
      else if (img.tem("logo")) {
        els.push({ tipo: "caixa", x: pad, y, w: lado, h: lado, cor: "#ffffff", raio: lado / 2 });
        els.push({ tipo: "imagem", chave: "logo", ajuste: "contain", x: pad + lado * 0.16, y: y + lado * 0.16, w: lado * 0.68, h: lado * 0.68 });
      } else els.push({ tipo: "svg", x: pad, y, w: lado, h: lado, viewBox: "0 0 24 24", tracos: TRACO_SILHUETA(), nome: "silhueta", cor: "#cfd9de" });
      const nome = texto({ texto: pl.autor.nome, w: w - 2 * pad - lado - 20 * u - reservaNumero, h: 36 * u, fonte: pl.fontes.corpo, peso: 700, max: 32 * u, min: MOLDURA_MIN * u, cor, campo: "marca", sombra: naFoto, lh: 1.15 });
      // Sem o @ de quem fala, só o nome, no meio da altura do avatar.
      const arroba = pl.autor.arroba ? texto({ texto: pl.autor.arroba, w: w - 2 * pad - lado - 20 * u - reservaNumero, h: 36 * u, fonte: pl.fontes.corpo, max: 28 * u, min: MOLDURA_MIN * u, cor: apoio, campo: "arroba", sombra: naFoto, lh: 1.15 }) : null;
      if (arroba) els.push({ ...nome, x: pad + lado + 18 * u, y: y + 2 * u }, { ...arroba, x: pad + lado + 18 * u, y: y + 4 * u + nome.h });
      else els.push({ ...nome, x: pad + lado + 18 * u, y: y + (lado - nome.h) / 2 });
      topo = y + lado + 12 * u;
      break;
    }
    case "logo": {
      const y = 40 * u;
      if (img.tem("logo") && fundoClaro) els.push({ tipo: "imagem", chave: "logo", ajuste: "contain", x: pad, y, w: 260 * u, h: 52 * u, foco: "0% 50%" });
      else els.push({ ...texto({ texto: pl.marca.nome, w: w * 0.6, h: 52 * u, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: 34 * u, min: MOLDURA_MIN * u, cor, campo: "marca", sombra: naFoto }), x: pad, y: y + 8 * u });
      topo = y + 52 * u + 12 * u;
      break;
    }
    case "titulo-serie": {
      const t = texto({ texto: pl.serie, w: w - 2 * pad - reservaNumero, h: 44 * u, fonte: pl.fontes.corpo, peso: 700, max: 30 * u, min: MOLDURA_MIN * u, caixaAlta: true, cor: apoio, campo: "marca", sombra: naFoto, espacamento: 3 * u });
      els.push({ ...t, x: pad, y: 44 * u });
      topo = 44 * u + t.h + 12 * u;
      break;
    }
  }

  const naBase = (alto: number) => h - alto;
  // R18 (nota do Bruno no pets: "talvez eu colocasse o @ da nossa página, para me chamar no direct"): a chamada final que
  // convida a mandar mensagem mostra onde mandar, mesmo que a moldura do viral não tenha rodapé de @. O convite é do texto.
  const convite = l.papel === "fecho" && pedeMensagem(`${l.conteudo.titulo} ${l.conteudo.corpo}`);
  const rodape = convite ? "arroba" : m.rodape;
  switch (rodape) {
    case "logo": {
      const alto = 50 * u;
      const y = h - 34 * u - alto;
      if (img.tem("logo") && fundoClaro) els.push({ tipo: "imagem", chave: "logo", ajuste: "contain", x: w / 2 - 130 * u, y, w: 260 * u, h: alto });
      else els.push({ ...texto({ texto: pl.marca.nome, w: w * 0.7, h: alto, fonte: pl.fontes.titulo, peso: pl.fontes.titulo.pesoForte, max: 34 * u, min: MOLDURA_MIN * u, cor: naFoto ? "#ffffff" : bestTextOn(l.cores.fundo, ["#ffffff", l.cores.tinta]), alinhamento: "centro", campo: "marca", sombra: naFoto, caixaAlta: l.texto.caixaAlta }), x: w * 0.15, y: y + 10 * u });
      base = 34 * u + alto + 10 * u;
      break;
    }
    case "arroba":
    case "chamada": {
      const frase = m.rodape === "arroba" || l.papel === "fecho" ? pl.marca.arroba || pl.autor.arroba : "Arraste para o lado";
      if (!frase) break;
      // R18: o @ do convite ao direct é a ação da lâmina: letra maior (até 48 px) que a do rodapé de sempre (32 px).
      const t = texto({ texto: frase, w: w * 0.8, h: (convite ? 64 : 48) * u, fonte: pl.fontes.corpo, peso: 700, max: (convite ? 48 : 32) * u, min: MOLDURA_MIN * u, cor, alinhamento: "centro", campo: "arroba", sombra: naFoto });
      els.push({ ...t, x: w * 0.1, y: naBase((convite ? 64 : 48) * u + t.h) });
      base = (convite ? 64 : 48) * u + t.h + 10 * u;
      break;
    }
    case "numero-pagina": {
      const t = texto({ texto: `${l.i + 1}/${pl.total}`, w: 160 * u, h: 44 * u, fonte: pl.fontes.corpo, peso: 700, max: 30 * u, min: MOLDURA_MIN * u, cor: apoio, alinhamento: "direita", campo: "marca", sombra: naFoto });
      els.push({ ...t, x: w - pad - 160 * u, y: naBase(44 * u + t.h) });
      base = 44 * u + t.h + 10 * u;
      break;
    }
    case "seta":
      if (l.papel !== "fecho") els.push({ tipo: "svg", x: w - pad - 56 * u, y: naBase(44 * u + 56 * u), w: 56 * u, h: 56 * u, viewBox: "0 0 24 24", tracos: TRACO_SETA(naFoto ? "#ffffff" : l.cores.destaque), nome: "seta", cor: naFoto ? "#ffffff" : l.cores.destaque });
      base = 44 * u + 66 * u;
      break;
  }
  if (m.numeracao && m.rodape !== "numero-pagina") {
    const t = texto({ texto: `${l.i + 1}/${pl.total}`, w: 140 * u, h: 40 * u, fonte: pl.fontes.corpo, peso: 700, max: 30 * u, min: MOLDURA_MIN * u, cor: apoio, alinhamento: "direita", campo: "marca", sombra: naFoto });
    els.push({ ...t, x: w - pad - 140 * u, y: 46 * u });
    topo = Math.max(topo, 46 * u + t.h + 10 * u);
  }
  if (m.seta && m.rodape !== "seta") {
    els.push({ tipo: "svg", x: w - pad - 52 * u, y: h - 40 * u - 52 * u, w: 52 * u, h: 52 * u, viewBox: "0 0 24 24", tracos: TRACO_SETA(naFoto ? "#ffffff" : l.cores.destaque), nome: "seta", cor: naFoto ? "#ffffff" : l.cores.destaque });
    base = Math.max(base, 40 * u + 62 * u);
  }
  if (m.borda === "moldura-cor") {
    const b = 22 * u;
    const corB = l.cores.destaque;
    els.push({ tipo: "caixa", x: 0, y: 0, w, h: b, cor: corB }, { tipo: "caixa", x: 0, y: h - b, w, h: b, cor: corB }, { tipo: "caixa", x: 0, y: 0, w: b, h, cor: corB }, { tipo: "caixa", x: w - b, y: 0, w: b, h, cor: corB });
    topo = Math.max(topo, b);
    base = Math.max(base, b);
  }
  return { topo, base, els };
}

/** O diagrama da lâmina i da planta, no tamanho w x h. */
export function diagramaDaLamina(pl: Planta, i: number, w: number, h: number, img: ImagensDisponiveis): Diagrama {
  const l = pl.laminas[Math.max(0, Math.min(i, pl.laminas.length - 1))];
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  const pad = (paisagem ? 64 : 84) * u;
  const print = l.composicao === "print-post" || l.composicao === "print-conversa";
  const naFoto = l.tom === "foto";
  // A capa é o título: borda de cartão e aba de série valem para o miolo e o fecho (é o que os virais fazem).
  // R15 (revisão de diretor de arte): o cartão do viral existe para segurar a imagem; sem ela, o cartão dentro da moldura
  // vira "slide de apresentação". A lâmina que perdeu a imagem do cartão fica em tipografia limpa no fundo. O viral que
  // é cartão de texto (sem imagem nenhuma) continua cartão.
  const cartaoSemImagem = l.troca?.motivo === "cartão sem a imagem" || (l.composicao === "cartao" && !!l.imagem && !l.imagem.tem);
  const emCartao = !print && !naFoto && !cartaoSemImagem && (l.composicao === "cartao" || !!l.cartao || (l.moldura.borda === "cartao" && l.papel !== "capa"));
  const margemCartao = emCartao ? 54 * u : 0;
  const els: Elemento[] = [];
  const degrade = l.tom !== "foto" && !print && pl.textura === "gradiente" ? `linear-gradient(170deg, ${mix(l.cores.fundo, "#ffffff", 0.08)} 0%, ${mix(l.cores.fundo, "#000000", 0.12)} 100%)` : undefined;
  els.push({ tipo: "caixa", x: 0, y: 0, w, h, cor: l.cores.fundo, ...(degrade ? { degrade } : {}) });
  const mold: Moldura = print ? { topo: 0, base: 0, els: [] } : moldura(pl, l, w, h, u, pad, img, naFoto, margemCartao);

  let cores = l.cores;
  let quadro: Ret = { x: 0, y: mold.topo, w, h: h - mold.topo - mold.base };
  let area: Ret;
  if (emCartao) {
    const y = Math.max(mold.topo, margemCartao);
    const card: Ret = { x: margemCartao, y, w: w - 2 * margemCartao, h: h - y - Math.max(mold.base, margemCartao) };
    els.push({ tipo: "caixa", ...card, cor: l.cores.painel, raio: 8 * u, sombra: true });
    const dentro = 46 * u;
    quadro = { x: card.x + dentro, y: card.y + dentro + (mold.topo > y ? 0 : 0), w: card.w - 2 * dentro, h: card.h - 2 * dentro };
    if (l.moldura.cabecalho === "aba-titulo" && l.papel !== "capa") quadro = { ...quadro, y: quadro.y + 30 * u, h: quadro.h - 30 * u };
    area = quadro;
    cores = coresNoCartao(l.cores);
  } else {
    const topo = mold.topo ? mold.topo + 18 * u : pad;
    const fim = mold.base ? h - mold.base - 18 * u : h - pad;
    area = { x: pad, y: topo, w: w - 2 * pad, h: fim - topo };
    if (naFoto) quadro = { x: 0, y: 0, w, h };
  }
  const ctx: Ctx = { pl, lam: l, w, h, u, pad, paisagem, img, quadro, area, cores, emCartao };
  els.push(...PECAS[l.composicao](ctx));
  els.push(...mold.els);
  // Nenhum texto sai da tela: o que passar da borda (texto longo demais, que o portão acusa) volta para dentro.
  const dentro = els.map((e) => (e.tipo === "texto" && (e.y < 0 || e.y + e.h > h) ? { ...e, y: Math.max(0, Math.min(e.y, h - e.h)) } : e));
  // O print é o app sobre o fundo puro, como no viral: o vazio em volta é do desenho.
  // Volta final: a auditoria de legibilidade corrige o que dá antes de sair (contraste, bloco de texto no centro).
  return corrigirLegibilidade({ w, h, fundo: l.cores.fundo, elementos: dentro, util: area, vazioIntencional: print }, u);
}

/** Composições cujo corpo é texto corrido (a lista, a comparação, o gráfico e o print têm letra própria). */
const COM_CORPO_CORRIDO = ["so-texto", "cartao", "texto-sobre-foto", "foto-topo-texto-base", "texto-topo-foto-base", "foto-lado-texto", "colagem", "numero-gigante", "ilustracao-com-texto", "citacao"];

/**
 * R15 (revisão de diretor de arte: o corpo mudava de tamanho de uma lâmina para a outra): a letra do corpo do carrossel
 * inteiro. É a MAIOR letra (de CORPO_UNICO_MAX até a mínima) em que o corpo de toda lâmina do miolo e do fecho cabe; a
 * capa fica de fora (o texto pequeno dela é o subtítulo do gancho). Carrossel curto ou sem corpo corrido: a planta
 * como está.
 */
export const CORPO_UNICO_MAX = 80;
export function comCorpoUnico(pl: Planta, w: number, h: number, img: ImagensDisponiveis): Planta {
  if (pl.corpoUnico) return pl;
  // O fio (volta final): a mesma letra em todos os tweets, a maior entre a do print (PRINT_TEXTO.max) e o corpo mínimo
  // que cabe em todos.
  if (pl.fio && pl.laminas.length > 1) {
    for (let s = PRINT_TEXTO.max; s >= FIO_CORPO_MIN; s -= 2) {
      const p = { ...pl, corpoUnico: s };
      const cabe = pl.laminas.every((l) => {
        const c = diagramaDaLamina(p, l.i, w, h, img).elementos.find((e) => e.tipo === "texto" && e.campo === "texto");
        // A letra é fixa no fio (mínimo = máximo): basta caber.
        return !c || (c.tipo === "texto" && c.cabe);
      });
      if (cabe) return comTopoDoFio(p, w, h, img);
    }
    // Nenhuma letra cabe em todos: fica o piso do fio e o tweet comprido estoura na medição (mede.ts), nunca a letra dos outros descendo.
    return comTopoDoFio({ ...pl, corpoUnico: FIO_CORPO_MIN }, w, h, img);
  }
  if (pl.laminas.length < 3) return pl;
  const alvo = pl.laminas.filter((l) => l.papel !== "capa" && COM_CORPO_CORRIDO.includes(l.composicao) && !l.visualNoTexto);
  const corpoDe = (p: Planta, i: number) => diagramaDaLamina(p, i, w, h, img).elementos.find((e) => e.tipo === "texto" && e.campo === "texto");
  const comCorpo = alvo.filter((l) => !!corpoDe(pl, l.i));
  if (comCorpo.length < 2) return pl;
  for (let s = CORPO_UNICO_MAX; s >= CORPO.min; s -= 2) {
    const p = { ...pl, corpoUnico: s };
    if (comCorpo.every((l) => {
      const c = corpoDe(p, l.i);
      return !c || (c.tipo === "texto" && c.cabe && Math.round(c.fs) >= Math.round(s * Math.min(w, h) / 1080) - 1);
    })) return p;
  }
  return { ...pl, corpoUnico: CORPO.min };
}

/**
 * R15C (Bruno, 06/10): onde começa o tweet só de texto no fio, para o bloco ficar no centro da lâmina e o cabeçalho na
 * mesma altura em todos eles: o centro do bloco mais alto (cabeçalho e o texto mais longo).
 */
function comTopoDoFio(pl: Planta, w: number, h: number, img: ImagensDisponiveis): Planta {
  const u = Math.min(w, h) / 1080;
  const alturas = pl.laminas
    .filter((l) => !l.imagem?.tem)
    .map((l) => diagramaDaLamina(pl, l.i, w, h, img).elementos.find((e) => e.tipo === "texto" && e.campo === "texto")?.h ?? 0);
  if (!alturas.length) return pl;
  return { ...pl, fioTopo: Math.max(130 * u, (h - cabecalhoDoPrint(u) - Math.max(...alturas)) / 2) };
}
