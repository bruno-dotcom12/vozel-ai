/* eslint-disable @next/next/no-img-element */
// Desenha uma lâmina da cena (src/lib/editor/cena.ts) em qualquer largura. Componente puro, só com estilos inline que
// o Satori aceita (flex, position absolute, sem classes nem hooks): o servidor usa para o PNG e o editor usa no DOM,
// então o que a pessoa vê é o que ela baixa. Tamanho de fonte da cena é px na largura de 1080 (escala = largura/1080).
// Texto: largura fixa e altura automática; cada palavra é um item de flex-wrap, e a quebra de linha sai igual nos
// dois lados. O destaque é um marca-texto atrás do trecho, como nos modelos.
import type { CSSProperties, ReactNode } from "react";
import { HOST_SEM_SITE } from "@/lib/brand/sem-site";
import { contrastRatio, luminance, mix, withAlpha } from "@/lib/color";
import { fontesDoCabecalho } from "@/lib/render/caixas";
import { cssDoVeu, estiloDaPalavra, vaoDeLinha } from "@/lib/render/plano-capa";
import { TAMANHOS } from "@/lib/render/tema";
import { BLOCO_AUTOR, BLOCO_PRINT, BLOCO_PROGRESSO, textoSobre } from "./do-modelo";
import { LARGURA_REFERENCIA, type Camada, type CamadaBloco, type CamadaForma, type CamadaImagem, type CamadaTexto, type Cena } from "./cena";

/** O que os blocos desenham e não mora na cena: nome, @, logo e site da marca. */
export interface MarcaCena {
  nome: string;
  handle: string;
  /** URL ou data URI da logo (o servidor passa data URI), ou null para usar a inicial. */
  logo: string | null;
  dominio?: string;
}

export interface LaminaCenaProps {
  cena: Cena;
  /** Índice da lâmina. */
  lamina: number;
  /** Largura em px; a altura sai do tamanho da cena. */
  largura: number;
  marca: MarcaCena;
  /**
   * Resolve o src de imagem antes de desenhar: `midia:<id>` vira URL assinada (navegador) ou data URI (servidor).
   * Recebe todo src; devolver null não desenha a imagem. Sem a função, `midia:` não desenha e o resto vai como veio.
   */
  resolverMidia?: (src: string) => string | null;
  /** Família de cada fonte: "titulo" e "corpo" viram as da marca (cena.fontes); outro nome vai como está. */
  familia?: (fonte: string) => string;
  /** Ids de camadas que não aparecem (o editor esconde o texto enquanto ele é editado no lugar). */
  ocultar?: string[];
}

/** Altura da lâmina em px para uma largura. */
export function alturaDaLamina(cena: Pick<Cena, "tamanho">, largura: number): number {
  const { w, h } = TAMANHOS[cena.tamanho];
  return Math.round((largura * h) / w);
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Palavras do parágrafo com as que formam o trecho de destaque marcadas (sem diferença de acento e caixa). */
export function palavrasComDestaque(paragrafo: string, trecho: string | null | undefined): { palavra: string; marcada: boolean }[] {
  const palavras = paragrafo.split(/ +/).filter(Boolean);
  const out = palavras.map((palavra) => ({ palavra, marcada: false }));
  const alvo = (trecho ?? "").split(/[ \t\r\n]+/).map(normal).filter(Boolean);
  if (!alvo.length) return out;
  const norm = palavras.map(normal);
  for (let i = 0; i + alvo.length <= norm.length; i++) {
    if (alvo.every((a, k) => norm[i + k] === a)) {
      for (let k = 0; k < alvo.length; k++) out[i + k].marcada = true;
      break;
    }
  }
  return out;
}

/** O Satori não aplica kerning: a pontuação de fechamento encosta de volta na palavra com margem negativa. */
function palavraComKern(palavra: string, fs: number): ReactNode {
  const m = palavra.match(/^(.*?)([.,!?:;]+)$/);
  if (!m || !m[1]) return palavra;
  return (
    <div style={{ display: "flex" }}>
      <div>{m[1]}</div>
      <div style={{ marginLeft: -fs * 0.05 }}>{m[2]}</div>
    </div>
  );
}

const JUSTIFICAR = { esquerda: "flex-start", centro: "center", direita: "flex-end" } as const;

function Texto({ c, escala, familia }: { c: CamadaTexto; escala: number; familia: (f: string) => string }) {
  const fs = c.tamanho * escala;
  const texto = c.maiusculas ? c.texto.toUpperCase() : c.texto;
  const gap = fs * 0.26;
  const pad = fs * 0.05;
  const estilo: CSSProperties = {
    fontFamily: familia(c.fonte),
    fontSize: fs,
    fontWeight: c.peso,
    fontStyle: c.italico ? "italic" : "normal",
    color: c.cor,
    lineHeight: c.entrelinha,
    letterSpacing: c.espacamento * fs,
    ...(c.riscado ? { textDecoration: "line-through" } : {}),
  };
  // Rodada 13: destaque no estilo do viral (cor, sublinhado, caixa) e legenda por linha, pela mesma função da arte.
  const doViral = !!(c.legenda || c.destaque?.estilo);
  const paragrafos = texto.split("\n").map((linha, n) => {
    const palavras = palavrasComDestaque(linha, c.destaque?.trecho);
    if (doViral && palavras.length) {
      const gapV = fs * (c.fonte === "titulo" ? 0.24 : 0.26);
      const legenda = c.legenda ?? null;
      const d = c.destaque ? { estilo: c.destaque.estilo ?? "marca-texto", cor: c.destaque.cor, naCor: c.destaque.naCor ?? c.cor } : null;
      return (
        <div key={n} style={{ display: "flex", flexWrap: "wrap", justifyContent: JUSTIFICAR[c.alinhamento], columnGap: legenda ? 0 : gapV, rowGap: fs * vaoDeLinha({ legenda }) }}>
          {palavras.map((p, i) => (
            <div key={i} style={estiloDaPalavra({ marcada: p.marcada, proxMarcada: !!palavras[i + 1]?.marcada, destaque: d, legenda, fs, gap: gapV, tinta: c.cor })}>
              {palavraComKern(p.palavra, fs)}
            </div>
          ))}
        </div>
      );
    }
    if (!palavras.length) return <div key={n} style={{ display: "flex", height: fs * c.entrelinha }} />;
    return (
      <div key={n} style={{ display: "flex", flexWrap: "wrap", justifyContent: JUSTIFICAR[c.alinhamento], columnGap: gap }}>
        {palavras.map((p, i) => {
          if (!p.marcada || !c.destaque) return <div key={i} style={{ display: "flex" }}>{palavraComKern(p.palavra, fs)}</div>;
          // Palavra marcada seguida de outra marcada: o marca-texto cobre também o espaço entre elas.
          const direita = pad + (palavras[i + 1]?.marcada ? gap : 0);
          const cor = c.destaque.cor;
          return (
            <div
              key={i}
              style={{
                display: "flex",
                backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0) 50%, ${cor} 50%, ${cor} 94%, rgba(0,0,0,0) 94%)`,
                padding: `0 ${direita}px 0 ${pad}px`,
                margin: `0 ${-direita}px 0 ${-pad}px`,
              }}
            >
              {palavraComKern(p.palavra, fs)}
            </div>
          );
        })}
      </div>
    );
  });
  if (c.fundo) {
    // Etiqueta: o fundo abraça o texto (não a caixa inteira), como o botão da chamada final.
    return (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", alignItems: JUSTIFICAR[c.alinhamento] }}>
        <div style={{ ...estilo, display: "flex", flexDirection: "column", background: c.fundo, padding: `${fs * 0.5}px ${fs * 1.1}px`, borderRadius: fs * 2 }}>{paragrafos}</div>
      </div>
    );
  }
  return <div style={{ ...estilo, display: "flex", flexDirection: "column", width: "100%" }}>{paragrafos}</div>;
}

/**
 * O CSS base da página (preflight do Tailwind: img { max-width: 100%; height: auto }) encolhe a foto ampliada pelo
 * zoom, que é maior que a caixa. Toda imagem da lâmina tem o tamanho exato no estilo, e o limite passa a ser esse
 * mesmo tamanho (o Satori não aceita "none", só número).
 */
const semLimite = (w: number, h: number): CSSProperties => ({ maxWidth: w, maxHeight: h });

/**
 * Foto em "cover" aproximada `zoom` vezes a partir do foco: a imagem é desenhada numa caixa `zoom` vezes maior (o
 * mesmo "cover", com o mesmo object-position) e deslocada para o ponto do foco ficar onde estava. A caixa maior sempre
 * cobre a janela, então nunca aparece borda vazia. Só flex e position absolute: igual no DOM e no Satori.
 */
function FotoAproximada({ src, w, h, foco, zoom, raio = 0, absoluta = false }: { src: string; w: number; h: number; foco: { x: number; y: number }; zoom: number; raio?: number; absoluta?: boolean }) {
  const W = w * zoom;
  const H = h * zoom;
  return (
    <div style={{ display: "flex", position: absoluta ? "absolute" : "relative", left: 0, top: 0, width: w, height: h, overflow: "hidden", borderRadius: raio }}>
      <img
        src={src}
        alt=""
        width={W}
        height={H}
        style={{ position: "absolute", left: -(W - w) * foco.x, top: -(H - h) * foco.y, width: W, height: H, ...semLimite(W, H), objectFit: "cover", objectPosition: `${foco.x * 100}% ${foco.y * 100}%` }}
      />
    </div>
  );
}

function Imagem({ c, w, h, src }: { c: CamadaImagem; w: number; h: number; src: string | null }) {
  if (!src) return <div style={{ display: "flex", width: w, height: h, background: "#d9d6cf", borderRadius: c.raio * Math.min(w, h) }} />;
  if (c.recorte === "cobrir" && (c.zoom ?? 1) > 1) return <FotoAproximada src={src} w={w} h={h} foco={c.foco} zoom={c.zoom!} raio={c.raio * Math.min(w, h)} />;
  return (
    <img
      src={src}
      alt=""
      width={w}
      height={h}
      style={{ width: w, height: h, ...semLimite(w, h), objectFit: c.recorte === "cobrir" ? "cover" : "contain", objectPosition: `${c.foco.x * 100}% ${c.foco.y * 100}%`, borderRadius: c.raio * Math.min(w, h) }}
    />
  );
}

function Forma({ c, w, h, escala }: { c: CamadaForma; w: number; h: number; escala: number }) {
  const borda = c.borda ? `${c.borda.largura * escala}px solid ${c.borda.cor}` : undefined;
  const sombra = c.sombra ? `${c.sombra.x * escala}px ${c.sombra.y * escala}px ${c.sombra.desfoque * escala}px ${withAlpha(c.sombra.cor, c.sombra.opacidade)}` : undefined;
  if (c.forma === "linha") return <div style={{ display: "flex", width: w, height: Math.max(1, h), background: c.cor, borderRadius: Math.max(1, h) / 2 }} />;
  // O Satori quebra com propriedade de estilo undefined: a borda só entra quando existe.
  return <div style={{ display: "flex", width: w, height: h, background: c.cor, borderRadius: c.forma === "circulo" ? 9999 : c.raio * Math.min(w, h), ...(borda ? { border: borda } : {}), ...(sombra ? { boxShadow: sombra } : {}) }} />;
}

function Avatar({ lado, logo, cor, inicial, familiaTitulo, borda, fundoLamina }: { lado: number; logo: string | null; cor: string; inicial: string; familiaTitulo: string; borda: string; fundoLamina?: string }) {
  if (logo) {
    return (
      <div style={{ display: "flex", width: lado, height: lado, flexShrink: 0, borderRadius: 9999, background: "#ffffff", alignItems: "center", justifyContent: "center", overflow: "hidden", border: `${lado * 0.028}px solid ${borda}` }}>
        <img src={logo} alt="" width={lado * 0.68} height={lado * 0.68} style={{ width: lado * 0.68, height: lado * 0.68, ...semLimite(lado * 0.68, lado * 0.68), objectFit: "contain" }} />
      </div>
    );
  }
  return (
    // A inicial na cor do fundo da lâmina quando ela lê bem sobre o avatar (avatar claro em fundo colorido), senão
    // claro ou escuro.
    <div style={{ display: "flex", width: lado, height: lado, flexShrink: 0, borderRadius: 9999, background: cor, color: fundoLamina && contrastRatio(fundoLamina, cor) >= 3 ? fundoLamina : textoSobre(cor), alignItems: "center", justifyContent: "center", fontFamily: familiaTitulo, fontWeight: 800, fontSize: lado * 0.47 }}>
      {inicial}
    </div>
  );
}

function Bloco({ c, w, h, escala, marca, logo, indice, total, familia, fundoLamina }: { c: CamadaBloco; w: number; h: number; escala: number; marca: MarcaCena; logo: string | null; indice: number; total: number; familia: (f: string) => string; fundoLamina: string }) {
  const titulo = familia("titulo");
  const corpo = familia("corpo");
  const inicial = marca.nome.trim().charAt(0).toUpperCase();
  const linha: CSSProperties = { display: "flex", whiteSpace: "nowrap", overflow: "hidden" };
  if (c.bloco === "autor") {
    const lado = h;
    return (
      <div style={{ display: "flex", flexDirection: "row", alignItems: "center", width: w, height: h, gap: lado * BLOCO_AUTOR.gap, overflow: "hidden" }}>
        <Avatar lado={lado} logo={logo} cor={c.corSecundaria ?? c.cor} inicial={inicial} familiaTitulo={titulo} borda={withAlpha(c.cor, 0.15)} fundoLamina={fundoLamina} />
        <div style={{ display: "flex", flexDirection: "column", gap: lado * 0.03, overflow: "hidden" }}>
          <div style={{ ...linha, fontFamily: corpo, fontWeight: 700, fontSize: lado * BLOCO_AUTOR.nome, color: c.cor }}>{marca.nome}</div>
          <div style={{ ...linha, fontFamily: corpo, fontWeight: 400, fontSize: lado * BLOCO_AUTOR.handle, color: mix(c.cor, fundoLamina, BLOCO_AUTOR.apagarHandle) }}>{marca.handle}</div>
        </div>
      </div>
    );
  }
  if (c.bloco === "cabecalho-print") {
    const lado = h;
    // Mesma regra da arte: o nome encolhe numa linha e, se nem a fonte mínima couber, quebra em até 2.
    const f = fontesDoCabecalho(marca.nome, marca.handle, w - lado - lado * BLOCO_PRINT.gap, lado);
    const nomeEstilo: CSSProperties = f.nomeEmDuasLinhas
      ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.15 }
      : linha;
    return (
      <div style={{ display: "flex", flexDirection: "row", alignItems: "center", width: w, height: h, gap: lado * BLOCO_PRINT.gap, overflow: "hidden" }}>
        <Avatar lado={lado} logo={logo} cor={c.corSecundaria ?? c.cor} inicial={inicial} familiaTitulo={titulo} borda="#e7e7e7" />
        <div style={{ display: "flex", flexDirection: "column", gap: lado * 0.04, overflow: "hidden" }}>
          <div style={{ ...nomeEstilo, fontFamily: corpo, fontWeight: 700, fontSize: f.nome, color: c.cor }}>{marca.nome}</div>
          <div style={{ ...linha, textOverflow: "ellipsis", display: "block", fontFamily: corpo, fontWeight: 400, fontSize: f.arroba, color: "#536471" }}>{marca.handle}</div>
        </div>
      </div>
    );
  }
  if (c.bloco === "progresso") {
    const k = h / BLOCO_PROGRESSO.altura;
    return (
      <div style={{ display: "flex", flexDirection: "column", width: w, height: h, gap: BLOCO_PROGRESSO.gap * k }}>
        <div style={{ display: "flex", flexDirection: "row", justifyContent: "space-between", fontFamily: corpo, fontWeight: 700, fontSize: BLOCO_PROGRESSO.texto * k, lineHeight: 1.2, letterSpacing: 2 * k, color: c.cor }}>
          <div style={{ display: "flex" }}>{`${indice + 1} / ${total}`}</div>
          <div style={{ display: "flex" }}>{indice + 1 < total ? "DESLIZE →" : ""}</div>
        </div>
        <div style={{ display: "flex", width: "100%", height: BLOCO_PROGRESSO.barra * k, borderRadius: 99, background: withAlpha(c.cor, 0.2) }}>
          <div style={{ display: "flex", width: `${((indice + 1) / total) * 100}%`, height: "100%", borderRadius: 99, background: c.corSecundaria ?? c.cor }} />
        </div>
      </div>
    );
  }
  // Marca: a logo em imagem só quando a cor do bloco é escura (fundo claro); em fundo colorido vai o nome escrito.
  if (logo && luminance(c.cor) < 0.5) {
    return (
      <div style={{ display: "flex", width: w, height: h, alignItems: "center" }}>
        <img src={logo} alt="" width={w} height={h} style={{ width: w, height: h, ...semLimite(w, h), objectFit: "contain", objectPosition: "0% 50%" }} />
      </div>
    );
  }
  return (
    <div style={{ display: "flex", width: w, height: h, alignItems: "center", fontFamily: titulo, fontWeight: 800, fontSize: h / 1.2, color: c.cor, letterSpacing: -0.5 * escala, whiteSpace: "nowrap", overflow: "hidden" }}>
      {marca.nome}
    </div>
  );
}

/**
 * A marca como aparece na arte: o endereço interno de quem não tem site (sem-site.social.ai/...) nunca vai para a tela;
 * fica só o nome (auditoria da noite, A8: os exemplos do onboarding mostravam o endereço no cabeçalho).
 */
export function marcaVisivel(m: MarcaCena): MarcaCena {
  const interno = (t?: string) => !!t && t.includes(HOST_SEM_SITE);
  if (!interno(m.handle) && !interno(m.dominio)) return m;
  return { ...m, handle: interno(m.handle) ? "" : m.handle, dominio: interno(m.dominio) ? "" : m.dominio };
}

export function LaminaCena(props: LaminaCenaProps) {
  const p = { ...props, marca: marcaVisivel(props.marca) };
  const { cena } = p;
  const indice = Math.max(0, Math.min(cena.laminas.length - 1, Math.floor(p.lamina) || 0));
  const lam = cena.laminas[indice];
  const largura = p.largura;
  const altura = alturaDaLamina(cena, largura);
  const escala = largura / LARGURA_REFERENCIA;
  const familia = p.familia ?? ((f: string) => (f === "titulo" ? cena.fontes.titulo : f === "corpo" ? cena.fontes.corpo : f));
  const resolver = (src: string | null | undefined): string | null => {
    if (!src) return null;
    if (p.resolverMidia) return p.resolverMidia(src);
    return src.startsWith("midia:") ? null : src;
  };
  const logo = resolver(p.marca.logo);
  const ocultas = new Set(p.ocultar ?? []);

  const fundo = lam.fundo;
  // Cor de base do fundo: a do fundo liso, ou o véu da foto (o que o texto de apoio mistura para ficar apagado).
  const fundoCor = fundo.tipo === "cor" ? fundo.cor : fundo.corVeu;
  const srcFundo = fundo.tipo === "imagem" ? resolver(fundo.src) : null;

  const desenhar = (c: Camada) => {
    const w = c.w * largura;
    const h = c.h * altura;
    const caixa: CSSProperties = {
      display: "flex",
      position: "absolute",
      left: c.x * largura,
      top: c.y * altura,
      width: w,
      ...(c.tipo === "texto" ? {} : { height: h }),
      opacity: c.opacidade,
      ...(c.rotacao ? { transform: `rotate(${c.rotacao}deg)` } : {}),
    };
    const conteudo =
      c.tipo === "texto" ? <Texto c={c} escala={escala} familia={familia} />
      : c.tipo === "imagem" ? <Imagem c={c} w={w} h={h} src={resolver(c.src)} />
      : c.tipo === "forma" ? <Forma c={c} w={w} h={h} escala={escala} />
      : <Bloco c={c} w={w} h={h} escala={escala} marca={p.marca} logo={logo} indice={indice} total={cena.laminas.length} familia={familia} fundoLamina={fundoCor} />;
    return (
      <div key={c.id} data-camada={c.id} style={caixa}>
        {conteudo}
      </div>
    );
  };

  return (
    <div
      data-lamina={lam.id}
      style={{ display: "flex", position: "relative", width: largura, height: altura, overflow: "hidden", background: fundo.tipo === "cor" ? fundo.cor : "#000000" }}
    >
      {fundo.tipo === "imagem" && srcFundo && (fundo.zoom ?? 1) > 1 ? (
        <FotoAproximada src={srcFundo} w={largura} h={altura} foco={fundo.foco} zoom={fundo.zoom!} absoluta />
      ) : fundo.tipo === "imagem" && srcFundo ? (
        <img src={srcFundo} alt="" width={largura} height={altura} style={{ position: "absolute", left: 0, top: 0, width: largura, height: altura, ...semLimite(largura, altura), objectFit: "cover", objectPosition: `${fundo.foco.x * 100}% ${fundo.foco.y * 100}%` }} />
      ) : null}
      {fundo.tipo === "imagem" && fundo.veu > 0 && fundo.degrade ? (
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: largura, height: altura, ...cssDoVeu({ cor: fundo.corVeu, alfa: fundo.veu, lado: fundo.degrade.lado, parada: fundo.degrade.parada }) }} />
      ) : fundo.tipo === "imagem" && fundo.veu > 0 ? (
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: largura, height: altura, background: fundo.corVeu, opacity: fundo.veu }} />
      ) : null}
      {lam.camadas.filter((c) => !ocultas.has(c.id)).map(desenhar)}
    </div>
  );
}
