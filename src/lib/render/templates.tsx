import { comEnfaseR21 } from "./enfase-r21";
import { grifoLegivel } from "./grifo-contraste-r21";
import { decisoesBrunoR21Ligada } from "@/lib/motor/decisoes-bruno-r21";
/* eslint-disable @next/next/no-img-element */
import { apoioDaCapa, citacaoComFonte, ganchoDaCapa, tituloDaCapa } from "./gancho-capa";
import { decisoesArteLigadas, gradienteFotoR20 } from "./decisoes-arte";
import { templateDaSequencia } from "./lista-carrossel";
import { marcaNoFecho } from "./fecho-marca";
import { fotoDoFecho } from "./foto-cena";
import { primariaNaArte, primariaLegivel } from "./primaria";
import { HOST_SEM_SITE } from "@/lib/brand/sem-site";
import { bestTextOn, contrastRatio, ensureContrast, luminance, mix, withAlpha } from "@/lib/color";
import type { CSSProperties, ReactNode } from "react";
import { focoDoRecorte, type Caixa, type Ponto } from "@/lib/midias/contrato";
import { fechoComRosto } from "@/lib/rosto/no-post";
import type { BrandProfile, IconeSlide, PostGerado, TemplateId } from "@/lib/types";
import { PISO_CORPO, arrobaDoNomeCurta, citacaoDaImagem, fraseInteira, caixasDoAntesDepois, caixasDoMeio, caixasDoPrint, fonteDaCaixa, fontesDoCabecalho, geometria, laminaParaDesenho, linhasComQuebras, type CaixaTexto } from "./caixas";
import { pedeMensagem } from "./chamada";
import { brandComEstilo, repertorioLigado } from "./repertorio-r21";
import { alfaDoVeuParaLer, cinzaDaLuminancia, CONTRASTE_SOBRE_FOTO, luzNaFaixa, type LuzDaFoto } from "./luz";
import { subDaCapa } from "./capa-viral";
import { semLinkRepetido } from "./link-da-acao";
import { resolucaoBasta } from "./medidas-imagem";
import { cssDoVeu, estiloDaPalavra, palavrasMarcadas, planoDaCapaViral, vaoDeLinha, type GrupoPlano, type ItemPlano, type ItemTexto, type PlanoCapa } from "./plano-capa";
import { ICONES } from "./icones";
import { identidadeSchema, quenteSaturado, type IdentidadeVisual } from "./identidade";
import { categoriaDaFonte, escalaDeLargura } from "./fichas-design";
import { desenhoDaForma } from "./formas";
import { familiaDoTitulo } from "./familia";
import { CORPO, alturaDoCorpo, corpoDaCausa } from "./causa";
import { temaDaMarca, type Tema } from "./tema";
import { grifoCobreTudo, itensDoTexto, listaAceitaFoto, MOLDES_QUE_MOSTRAM_FOTO, passoDoTitulo, planoDoCarrossel, type MoldeSlide } from "./visual";
import { comArroba, dnaDoPost, ehFio, trechoDoResultado } from "./planta";
import { ArteDna } from "./pecas/ArteDna";

// Templates de arte para o Satori (só flexbox e um subconjunto de CSS).
// Cada um espelha um formato viral da base e se adapta a vertical, quadrado e paisagem.

/** Medidas, rosto e foco de uma foto real da biblioteca. */
export interface FotoInfoArte {
  largura: number;
  altura: number;
  rosto: Caixa | null;
  foco: Ponto;
}

export interface ArteProps {
  post: PostGerado;
  template: TemplateId;
  slide: number;
  brand: BrandProfile;
  tema: Tema;
  w: number;
  h: number;
  logo: string | null; // data URI já baixado, ou null para usar o nome escrito
  foto: string | null;
  /**
   * Foto real da biblioteca de mídias: medidas e rosto lidos pela análise. Com ela, o recorte de cada caixa mantém o
   * rosto inteiro (focoDoRecorte); sem ela (imagem da IA), o recorte fica no centro.
   */
  fotoInfo?: FotoInfoArte | null;
  /** Rodada 14: medidas e rosto das fotos da biblioteca em `fotos`, pela mesma chave (o recorte segue o rosto). */
  fotosInfo?: Record<string, FotoInfoArte> | null;
  /**
   * Fotos reais além da principal, já em data URI: por midia_id (slide com visual "foto") e "antes"/"depois"
   * (antes e depois com as duas fotos). Sem a foto pedida, o molde cai no desenho sem foto. Rodada 14 (arte pelo DNA):
   * "lamina:<i>" é a imagem da lâmina i (`post.fotos_laminas`) e "autor" é a foto de quem fala (`post.autor.foto`).
   */
  fotos?: Record<string, string | null> | null;
  /**
   * R18: a luz de cada foto no recorte da lâmina (luz-servidor.ts, medida junto com o carregamento das fotos), pela mesma chave de
   * `fotos` ("lamina:<i>") e "foto" para a capa. Com ela, o texto branco sobre foto clara ganha véu até ler (4,5) e o contador
   * do rodapé troca de cor até ler. Sem ela, a arte sai como antes.
   */
  luz?: Record<string, LuzDaFoto> | null;
}

/** object-position de uma foto com as medidas e o rosto lidos pela análise numa caixa w x h; sem a leitura, no centro. */
function posicaoDaInfo(info: FotoInfoArte | null | undefined, w: number, h: number): string {
  if (!info) return "50% 50%";
  const f = focoDoRecorte({ w: info.largura, h: info.altura }, info, { w, h });
  return `${Math.round(f.x * 1000) / 10}% ${Math.round(f.y * 1000) / 10}%`;
}

/** object-position da foto da capa numa caixa w x h: pelo rosto quando a foto é real, no centro quando não é. */
function posicaoDaFoto(p: ArteProps, w: number, h: number): string {
  return posicaoDaInfo(p.fotoInfo, w, h);
}

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

/** Tira o [PREENCHER: ...] da arte: o cartão do post pede para completar, a imagem nunca mostra o marcador. */
export function semPlaceholder(s: string): string {
  // Nota (desvio do plano): "%" fica de fora da junção com o espaço anterior. O plano original juntava também o
  // "%" à palavra ("Ganhe%"), mas o próprio teste do plano espera o espaço antes do símbolo ("Ganhe % de tempo.").
  return s.replace(/\s*\[PREENCHER[^\]]*\]\s*/gi, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
}

/**
 * Sem emoji, sem marcador e sem espaço sobrando. R15B (pontuação da Forja): a quebra de linha que o motor escreveu (o
 * gancho em duas batidas, o título de duas frases) fica; cada linha é limpa sozinha.
 */
export const limpar = (s: string) =>
  s
    .split(/\r?\n/)
    .map((l) => semPlaceholder(l.replace(EMOJI, "")).replace(/\s{2,}/g, " ").trim())
    .filter(Boolean)
    .join("\n");

const palavraNormal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Divide o título em palavras e marca as que formam o destaque (sem diferença de acento, caixa e pontuação). `quebra`:
 * a palavra abre uma linha nova (o "\n" do gancho em duas batidas); o destaque casa por cima da quebra.
 */
export function marcarDestaque(texto: string, destaque?: string | null): { palavra: string; marcada: boolean; quebra?: boolean }[] {
  const out = limpar(texto)
    .split("\n")
    .flatMap((linha, k) => linha.split(" ").filter(Boolean).map((palavra, j) => ({ palavra, marcada: false, ...(k > 0 && j === 0 ? { quebra: true } : {}) })));
  const palavras = out.map((w) => w.palavra);
  const alvo = limpar(destaque ?? "").split(/\s+/).map(palavraNormal).filter(Boolean);
  if (!alvo.length) return out;
  const norm = palavras.map(palavraNormal);
  for (let i = 0; i + alvo.length <= norm.length; i++) {
    if (alvo.every((a, k) => norm[i + k] === a)) {
      for (let k = 0; k < alvo.length; k++) out[i + k].marcada = true;
      if (!decisoesBrunoR21Ligada()) break;
    }
  }
  return out;
}

/** Tamanho de fonte que cabe na caixa, estimando a largura média do caractere (a conta de linhas é a de caixas.ts). */
export function caber(texto: string, largura: number, altura: number, max: number, min: number, lh = 1.08, larguraChar = 0.54) {
  for (let s = max; s > min; s -= 2) {
    if (linhasComQuebras(texto, largura, s, larguraChar) * s * lh <= altura) return s;
  }
  return min;
}

/** Altura estimada de um texto já com a fonte escolhida, pela mesma conta do caber. */
export function alturaTexto(texto: string, largura: number, fs: number, lh = 1.08, larguraChar = 0.54) {
  return texto ? linhasComQuebras(texto, largura, fs, larguraChar) * fs * lh : 0;
}

/**
 * O Satori não aplica kerning GPOS, então em títulos pesados a pontuação fica afastada da letra.
 * Encosta ponto, vírgula e afins puxando um pouco para a esquerda.
 */
export function Kern({ t, fs }: { t: string; fs: number }) {
  const texto = limpar(t);
  if (!/[.,!?:;]/.test(texto)) return <>{texto}</>;
  // Cada palavra vira um item de flex-wrap; a pontuação encosta na palavra com margem negativa.
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: fs * 0.27 }}>
      {texto.split(" ").map((palavra, i) => {
        const m = palavra.match(/^(.*?)([.,!?:;]+)$/);
        if (!m || !m[1]) return <div key={i}>{palavra}</div>;
        return (
          <div key={i} style={{ display: "flex" }}>
            <div>{m[1]}</div>
            <div style={{ marginLeft: -fs * 0.13 }}>{m[2]}</div>
          </div>
        );
      })}
    </div>
  );
}

const col = (extra: CSSProperties = {}): CSSProperties => ({ display: "flex", flexDirection: "column", ...extra });
const row = (extra: CSSProperties = {}): CSSProperties => ({ display: "flex", flexDirection: "row", ...extra });

/** Domínio para mostrar na arte. Marca sem site tem só um endereço interno, que nunca aparece. */
export function dominioVisivel(brand: BrandProfile): string {
  return brand.dominio.includes(HOST_SEM_SITE) ? "" : brand.dominio;
}

/** @ da marca inventado a partir do nome, só quando não há @ nem domínio de verdade. */
export const arrobaDoNome = (brand: BrandProfile) => "@" + limpar(brand.nome).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

export function handleDe(brand: BrandProfile, post: PostGerado) {
  // Sem @ e sem site, um @ curto pelo nome: o nome inteiro repetido embaixo do nome parece erro.
  return brand.handles[post.rede_principal] ?? brand.handles.instagram ?? brand.handles.linkedin ?? (dominioVisivel(brand) || arrobaDoNomeCurta(brand.nome));
}

/**
 * R18: o @ onde a pessoa vai mandar mensagem (a chamada final convida ao direct): o da rede do post, o do Instagram ou o do
 * LinkedIn; sem nenhum, o @ curto do nome. Nunca o site: o convite é para o perfil.
 */
export function arrobaDaChamada(brand: BrandProfile, post: PostGerado): string {
  return comArroba(brand.handles[post.rede_principal] ?? brand.handles.instagram ?? brand.handles.linkedin) || arrobaDoNomeCurta(brand.nome);
}

function Marca({ p, cor, fundoClaro, tamanho = 1 }: { p: ArteProps; cor: string; fundoClaro: boolean; tamanho?: number }) {
  const u = Math.min(p.w, p.h) / 1080;
  // Logo em imagem só em fundo claro: em fundo colorido, logo escuro some. Lá vai o nome escrito.
  if (p.logo && fundoClaro) {
    return <img src={p.logo} alt="" style={{ height: 54 * u * tamanho, maxWidth: 300 * u * tamanho, objectFit: "contain" }} />;
  }
  return (
    <div style={{ fontFamily: "Titulo", fontSize: 38 * u * tamanho, color: cor, letterSpacing: -0.5 }}>{limpar(p.brand.nome)}</div>
  );
}

function Moldura({ p, bg, children, style }: { p: ArteProps; bg: string; children: ReactNode; style?: CSSProperties }) {
  const u = Math.min(p.w, p.h) / 1080;
  const paisagem = p.w / p.h > 1.3;
  return (
    <div
      style={col({
        width: p.w,
        height: p.h,
        background: bg,
        padding: (paisagem ? 60 : 84) * u,
        position: "relative",
        overflow: "hidden",
        justifyContent: "space-between",
        ...style,
      })}
    >
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- estilo creator: peças comuns

/**
 * O desenho de antes (faixa no topo, "1 / 7  DESLIZE →" e barra): vale para a marca sem identidade gravada (análises
 * antigas, demos, banca), para nada mudar sem querer.
 */
type VisualArte = Pick<IdentidadeVisual, "assinatura" | "chamada" | "base" | "capa" | "grifo" | "composicao" | "alinhamento">;
const CLASSICA: VisualArte = { assinatura: "barra", chamada: "DESLIZE →", base: "claro", capa: "cor", grifo: "marcador", composicao: "foto_faixa", alinhamento: "esquerda" };

/** R15B: a identidade visual gravada da marca, ou o desenho clássico sem ela. */
export function visualDaMarca(brand: Pick<BrandProfile, "identidade">): VisualArte {
  const r = identidadeSchema.safeParse(brand.identidade);
  return r.success ? r.data : CLASSICA;
}

/**
 * Elemento de assinatura no alto da arte (ou só da imagem, quando ela ocupa a faixa de cima): a faixa de cor no topo
 * ("barra"), o fio vertical na borda esquerda ("fio") ou o bloco de cor no canto ("canto"). "pontos" e "numero" assinam
 * no rodapé.
 */
function FaixaTopo({ p, largura }: { p: ArteProps; largura: number }) {
  const u = Math.min(p.w, p.h) / 1080;
  const { assinatura } = visualDaMarca(p.brand);
  const cor = p.tema.assinatura ?? p.tema.primaria;
  if (assinatura === "fio") return <div style={{ position: "absolute", left: 0, top: 0, width: 12 * u, height: p.h, background: cor }} />;
  if (assinatura === "canto") return <div style={{ position: "absolute", left: largura - 92 * u, top: 0, width: 92 * u, height: 92 * u, background: cor, borderBottomLeftRadius: 46 * u }} />;
  if (assinatura !== "barra") return null;
  return <div style={{ position: "absolute", left: 0, top: 0, width: largura, height: 14 * u, background: cor }} />;
}

/** Fundo de papel no tom da marca com a faixa no topo: a base de quase todos os templates. */
function Papel({ p, children, style }: { p: ArteProps; children: ReactNode; style?: CSSProperties }) {
  return (
    <Moldura p={p} bg={p.tema.papel} style={style}>
      <FaixaTopo p={p} largura={p.w} />
      {children}
    </Moldura>
  );
}

/** Autor no topo, como nos carrosséis de creator: avatar (logo ou inicial), nome e @. */
function Autor({ p, cor, corSec, tamanho = 1, naPrimaria = false }: { p: ArteProps; cor: string; corSec: string; tamanho?: number; naPrimaria?: boolean }) {
  const u = (Math.min(p.w, p.h) / 1080) * tamanho;
  // R21 (decisão do Bruno, 11/10): o perfil (nome e @) no topo é opcional e o padrão é sem. Reserva o mesmo espaço para a arte não pular.
  if (decisoesBrunoR21Ligada() && p.brand.mostrar_arroba !== true) return <div style={row({ height: 76 * u })} />;
  const q = quemAssina(p);
  const autor = q.pessoa;
  const nome = q.nome;
  const foto = q.foto;
  const arroba = autor ? q.arroba : handleDe(p.brand, p.post);
  const lado = 76 * u;
  return (
    <div style={row({ alignItems: "center", gap: 20 * u })}>
      {foto ? (
        <div style={row({ width: lado, height: lado, borderRadius: 9999, overflow: "hidden" })}>
          <img src={foto} alt="" style={{ width: lado, height: lado, objectFit: "cover" }} />
        </div>
      ) : !autor && p.logo ? (
        <div style={row({ width: lado, height: lado, borderRadius: 9999, background: "#ffffff", alignItems: "center", justifyContent: "center", overflow: "hidden", border: `${2 * u}px solid ${withAlpha(cor, 0.15)}` })}>
          <img src={p.logo} alt="" style={{ width: lado * 0.68, height: lado * 0.68, objectFit: "contain" }} />
        </div>
      ) : (
        <div style={row({ width: lado, height: lado, borderRadius: 9999, background: naPrimaria ? p.tema.naPrimaria : p.tema.primaria, color: naPrimaria ? p.tema.primaria : p.tema.naPrimaria, alignItems: "center", justifyContent: "center", fontFamily: "Titulo", fontSize: 36 * u })}>
          {nome.charAt(0).toUpperCase()}
        </div>
      )}
      <div style={col({ gap: 2 * u })}>
        <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 30 * u, color: cor }}>{nome}</div>
        {arroba ? <div style={{ fontFamily: "Corpo", fontSize: 27 * u, color: corSec }}>{arroba}</div> : null}
      </div>
    </div>
  );
}

/** Título display com o trecho de destaque sobre um marca-texto na cor da marca. */
// Satori não aplica kerning GPOS: numa fonte pesada, pontuação de fechamento (.,!?:;) fica afastada da
// última letra. Separa a pontuação num bloco à parte com margem negativa para encostar de volta na palavra.
function palavraComKern(palavra: string, fs: number) {
  const m = palavra.match(/^(.*?)([.,!?:;]+)$/);
  if (!m || !m[1]) return <>{palavra}</>;
  return (
    <div style={{ display: "flex" }}>
      <div>{m[1]}</div>
      <div style={{ marginLeft: -fs * 0.05 }}>{m[2]}</div>
    </div>
  );
}

/**
 * O grifo da identidade da marca (R15C, 04 e D3): o estilo dela (marcador, palavra na cor de acento, caixa invertida ou
 * sublinhado) e a cor de acento que se vê no fundo desta lâmina (contraste 3, texto grande). Sem identidade gravada: o
 * marca-texto de antes.
 */
type GrifoArte = { grifo?: IdentidadeVisual["grifo"]; corMarcada?: string; fundoGrifo?: string; fundoReal?: string | null };
/**
 * R21: o fundo que o grifo realmente tem. Em lâmina com foto atrás (o texto vai sobre a foto, sob o véu), é a luz medida da faixa
 * do texto sob o véu mínimo (conservador); sem medição, null. Sem foto, o fundo que a lâmina já informa.
 */
function fundoRealDoGrifo(p: Pick<ArteProps, "brand" | "tema"> & Partial<Pick<ArteProps, "foto" | "fotos" | "luz" | "slide">>, fundo: string): string | null {
  const i = p.slide ?? 0;
  if (!(p.fotos?.[`lamina:${i}`] || (i === 0 && p.foto))) return fundo;
  const luz = p.luz?.[`lamina:${i}`] ?? (i === 0 ? p.luz?.foto ?? null : null);
  if (!luz) return null;
  const a = 0.45;
  return cinzaDaLuminancia(luzNaFaixa(luz, 0.45, 0.97).p85 * (1 - a) + luminance(p.tema.escuro) * a);
}
/** R21: o trecho grifado da chamada final: o que a lâmina marcou (a ação, "chame no direct") ou a virada do título. */
function trechoDoFecho(slide: { visual?: { tipo?: string; trecho?: string } } | undefined, titulo: string): string {
  const t = slide?.visual?.tipo === "grifo" ? slide.visual.trecho : undefined;
  return t && titulo.toLocaleLowerCase("pt-BR").includes(t.toLocaleLowerCase("pt-BR")) ? t : trechoDoResultado(titulo) ?? titulo;
}
function grifoDa(p: Pick<ArteProps, "brand" | "tema"> & Partial<Pick<ArteProps, "foto" | "fotos" | "luz" | "slide">>, fundo: string): GrifoArte {
  const r = identidadeSchema.safeParse(p.brand.identidade);
  const fundoReal = decisoesBrunoR21Ligada() ? fundoRealDoGrifo(p, fundo) : undefined;
  if (!r.success) return decisoesBrunoR21Ligada() ? { fundoReal } : {};
  const t = p.tema;
  const acento = [t.assinatura, t.secundaria, t.primaria, t.destaqueNaPrimaria].find((c) => contrastRatio(c, fundo) >= 3);
  return { grifo: r.data.grifo, corMarcada: acento, fundoGrifo: fundo, ...(fundoReal !== undefined ? { fundoReal } : {}) };
}

function TituloCreator({ texto, destaque, fs, cor, marca, lh = 0.98, fonte = "Titulo", corMarcada, grifo, fundoGrifo, fundoReal, centro, peso }: { texto: string; destaque?: string | null; fs: number; cor: string; marca: string; lh?: number; fonte?: "Titulo" | "Corpo"; centro?: boolean; peso?: number } & GrifoArte) {
  const palavras = marcarDestaque(texto, destaque);
  const corpo = fonte === "Corpo";
  const gap = fs * (corpo ? 0.26 : 0.24);
  const pad = fs * 0.05;
  // Sem cor de acento que leia no fundo, a palavra na cor vira o marcador de antes.
  const legivel = decisoesBrunoR21Ligada() && fundoReal !== undefined ? grifoLegivel({ estilo: grifo, corTexto: cor, corMarcada, marca, fundoReal, fundoGrifo }) : null;
  const tipo = legivel ? legivel.tipo : grifo === "palavra_cor" && (!corMarcada || (decisoesBrunoR21Ligada() && contrastRatio(corMarcada, cor) < 1.8)) ? "marcador" : (grifo ?? (corMarcada ? "palavra_cor" : "marcador"));
  const estiloMarcada = (direita: number): CSSProperties => {
    if (tipo === "palavra_cor") return { display: "flex", color: corMarcada };
    if (tipo === "caixa_invertida") {
      const c = pad * 2.4;
      const dir = c + (direita - pad);
      return { display: "flex", background: cor, color: legivel?.corNaCaixa ?? fundoGrifo ?? marca, padding: `0 ${dir}px 0 ${c}px`, margin: `0 ${-dir}px 0 ${-c}px` };
    }
    const faixa = tipo === "sublinhado" ? [84, 97, corMarcada ?? marca] : [50, 94, marca];
    return { display: "flex", ...(decisoesBrunoR21Ligada() && tipo !== "sublinhado" ? { backgroundColor: marca } : {}), backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0) ${faixa[0]}%, ${faixa[2]} ${faixa[0]}%, ${faixa[2]} ${faixa[1]}%, rgba(0,0,0,0) ${faixa[1]}%)`, padding: `0 ${direita}px 0 ${pad}px`, margin: `0 ${-direita}px 0 ${-pad}px` };
  };
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: centro ? "center" : "flex-start", columnGap: gap, rowGap: fs * (corpo ? lh - 1 : 0.06), fontFamily: fonte, ...(peso ? { fontWeight: peso } : {}), fontSize: fs, lineHeight: corpo ? 1 : lh, color: cor, letterSpacing: corpo ? 0 : -fs * 0.035 }}>
      {palavras.map((w, i) => {
        // Palavra marcada seguida de outra marcada (na mesma linha): o marca-texto cobre também o espaço entre elas.
        const direita = pad + (w.marcada && palavras[i + 1]?.marcada && !palavras[i + 1]?.quebra ? gap : 0);
        return [
          // A quebra do motor (gancho em duas batidas): um item da largura toda empurra a palavra para a linha de baixo.
          w.quebra ? <div key={`q${i}`} style={{ display: "flex", width: "100%", height: decisoesBrunoR21Ligada() ? fs * 0.5 : 0 }} /> : null,
          <div
            key={i}
            style={w.marcada ? estiloMarcada(direita) : { display: "flex" }}
          >
            {corpo && w.marcada ? <div style={{ display: "flex", fontWeight: 700 }}>{w.palavra}</div> : palavraComKern(w.palavra, fs)}
          </div>,
        ];
      })}
    </div>
  );
}

/**
 * Rodapé do carrossel pela assinatura da marca (R15B): contador e barra ("barra", o de antes), pontos com a lâmina atual
 * alongada ("pontos"), o número grande da lâmina ("numero"), um fio fino com o contador ("fio") ou a chamada num selo
 * de contorno ("canto"). A chamada ("DESLIZE →", "ARRASTA →"...) é a da marca e some na última lâmina.
 */
function Progresso({ p, i, total, cor, trilho, barra, fundo, fundoDir, sobreFoto = false }: { p: ArteProps; i: number; total: number; cor: string; trilho: string; barra?: string; fundo?: string | null; fundoDir?: string | null; sobreFoto?: boolean }) {
  const u = Math.min(p.w, p.h) / 1080;
  const id = visualDaMarca(p.brand);
  // R18 (nota do Bruno: "o contador embaixo é igual em todos; use a paleta da marca ou o que ficar mais legível"): com o fundo da
  // lâmina conhecido (a cor do papel ou da marca, ou o cinza que a foto tem sob o véu), o número usa a cor da paleta da marca que lê
  // com 3 sobre ele (a de sempre primeiro) e o rótulo lê com 4,5; sem nenhuma que leia, branco ou tinta. Sem o fundo, como antes.
  const fundoHex = fundo && /^#[0-9a-f]{6}$/i.test(fundo) ? fundo : null;
  const forteBase = barra ?? p.tema.primaria;
  const forte = fundoHex ? corQueLe(fundoHex, [forteBase, p.tema.assinatura, p.tema.primaria, p.tema.secundaria, p.tema.destaqueNoEscuro], 3, sobreFoto) : forteBase;
  const corRotulo = fundoHex ? corQueLe(fundoHex, [cor], sobreFoto ? 3 : 4.5, sobreFoto) : cor;
  // A chamada ("ARRASTA →") fica no canto de baixo à direita: o fundo dela é o do canto dela (o mesmo da esquerda quando não há outro).
  const fundoDirHex = fundoDir && /^#[0-9a-f]{6}$/i.test(fundoDir) ? fundoDir : fundoHex;
  const corChamada = fundoDirHex ? corQueLe(fundoDirHex, [cor], sobreFoto ? 3 : 4.5, sobreFoto) : cor;
  const chamada = i + 1 < total ? id.chamada : "";
  // A assinatura nova lê no celular sem zoom (rodapé de 34 px em 1080, antes 28; o de barra 32, antes 24).
  const rotulo: CSSProperties = { fontFamily: "Corpo", fontWeight: 700, fontSize: (id.assinatura === "barra" ? 32 : 34) * u, letterSpacing: 2 * u, color: corRotulo };
  const dois = (n: number) => String(n).padStart(2, "0");
  switch (id.assinatura) {
    case "pontos":
      return (
        <div style={row({ width: "100%", justifyContent: "space-between", alignItems: "center" })}>
          <div style={row({ gap: 10 * u, alignItems: "center" })}>
            {Array.from({ length: total }, (_, k) => (
              <div key={k} style={{ width: (k === i ? 56 : 16) * u, height: 16 * u, borderRadius: 99, background: k === i ? forte : trilho }} />
            ))}
          </div>
          <div style={{ ...rotulo, color: corChamada }}>{chamada}</div>
        </div>
      );
    case "numero":
      return (
        <div style={row({ width: "100%", justifyContent: "space-between", alignItems: "flex-end" })}>
          <div style={row({ alignItems: "flex-end", gap: 6 * u })}>
            <div style={{ fontFamily: "Titulo", fontSize: 84 * u, lineHeight: 0.9, color: forte, letterSpacing: -2 * u }}>{dois(i + 1)}</div>
            <div style={{ ...rotulo, marginBottom: 4 * u }}>{`/ ${dois(total)}`}</div>
          </div>
          <div style={{ ...rotulo, marginBottom: 4 * u, color: corChamada }}>{chamada}</div>
        </div>
      );
    case "fio":
      return (
        <div style={col({ gap: 16 * u, width: "100%" })}>
          <div style={{ width: "100%", height: 2 * u, background: trilho }} />
          <div style={row({ justifyContent: "space-between", ...rotulo })}>
            <div>{`${i + 1} de ${total}`}</div>
            <div style={{ display: "flex", color: corChamada }}>{chamada}</div>
          </div>
        </div>
      );
    case "canto":
      return (
        <div style={row({ width: "100%", justifyContent: "space-between", alignItems: "center" })}>
          <div style={{ ...rotulo, opacity: 0.75 }}>{`${dois(i + 1)}/${dois(total)}`}</div>
          {chamada ? <div style={row({ ...rotulo, color: corChamada, border: `${3 * u}px solid ${forte}`, borderRadius: 999, padding: `${10 * u}px ${24 * u}px` })}>{chamada}</div> : null}
        </div>
      );
    default:
      return (
        <div style={col({ gap: 14 * u, width: "100%" })}>
          <div style={row({ justifyContent: "space-between", ...rotulo })}>
            <div>{`${i + 1} / ${total}`}</div>
            <div style={{ display: "flex", color: corChamada }}>{chamada}</div>
          </div>
          <div style={row({ width: "100%", height: 6 * u, borderRadius: 99, background: trilho })}>
            <div style={{ width: `${((i + 1) / total) * 100}%`, height: "100%", borderRadius: 99, background: forte }} />
          </div>
        </div>
      );
  }
}

/**
 * A superfície da capa sem foto e da lâmina final, pela identidade (R15B): a cor da marca inteira ("cor", a de antes), o
 * escuro da marca ("escuro") ou o papel com o título na tinta ("papel"). Todo par passa pelo contraste do tema.
 */
function superficieForte(p: ArteProps): { bg: string; tinta: string; muted: string; marca: string; naPrimaria: boolean; trilho: string; barra: string } {
  return superficieBase(p);
}

function superficieBase(p: ArteProps): { bg: string; tinta: string; muted: string; marca: string; naPrimaria: boolean; trilho: string; barra: string } {
  const { tema } = p;
  const { capa } = visualDaMarca(p.brand);
  if (capa === "escuro") {
    const marca = contrastRatio(tema.naEscuro, tema.primaria) >= 4.5 ? tema.primaria : mix(tema.primaria, "#000000", 0.45);
    return { bg: tema.escuro, tinta: tema.naEscuro, muted: withAlpha(tema.naEscuro, 0.78), marca, naPrimaria: false, trilho: withAlpha(tema.naEscuro, 0.22), barra: tema.destaqueNoEscuro };
  }
  if (capa === "papel") return { bg: tema.papel, tinta: tema.tintaNoPapel, muted: tema.mutedNoPapel, marca: tema.marcaTexto, naPrimaria: false, trilho: withAlpha(tema.tintaNoPapel, 0.12), barra: tema.assinatura };
  // R19 (A2): identidade já gravada com a secundária inteira, mas a secundária é um quente saturado (amarelo, laranja, vermelho): fundo inteiro não; usa a primária.
  if (capa === "secundaria" && !quenteSaturado(tema.secundaria)) {
    // A secundária inteira com o texto que lê nela; o marca-texto é ela mesma clareada ou escurecida até o texto ler.
    const tinta = tema.naSecundaria;
    const rumo = contrastRatio(tinta, "#ffffff") > contrastRatio(tinta, "#000000") ? "#ffffff" : "#000000";
    let marca = mix(tema.secundaria, rumo, 0.35);
    for (let k = 0; k < 8 && contrastRatio(tinta, marca) < 4.5; k++) marca = mix(marca, rumo, 0.25);
    const barra = contrastRatio(tema.primaria, tema.secundaria) >= 3 ? tema.primaria : tinta;
    return { bg: tema.secundaria, tinta, muted: withAlpha(tinta, 0.78), marca, naPrimaria: false, trilho: withAlpha(tinta, 0.2), barra };
  }
  return { bg: tema.primaria, tinta: tema.naPrimaria, muted: tema.mutedNaPrimaria, marca: tema.marcaNaPrimaria, naPrimaria: true, trilho: withAlpha(tema.naPrimaria, 0.22), barra: tema.naPrimaria };
}

/** Onde a imagem da IA fica: faixa de cima (retrato e quadrado) ou metade esquerda (paisagem). */
function faixaDaFoto(p: ArteProps, fracao: number) {
  const paisagem = p.w / p.h > 1.3;
  return paisagem ? { w: Math.round(p.w * 0.44), h: p.h, paisagem } : { w: p.w, h: Math.round(p.h * fracao), paisagem };
}

/** A imagem da IA na faixa, com a faixa de cor da marca por cima. */
function FotoFaixa({ p, foto, w, h }: { p: ArteProps; foto: string; w: number; h: number }) {
  return (
    <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
      <img src={foto} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: posicaoDaFoto(p, w, h) }} />
      <FaixaTopo p={p} largura={w} />
    </div>
  );
}

/** Padding da arte quando a imagem ocupa a faixa: o conteúdo começa depois dela. */
function depoisDaFoto(p: ArteProps, f: { w: number; h: number; paisagem: boolean } | null): CSSProperties | undefined {
  const u = Math.min(p.w, p.h) / 1080;
  if (!f) return undefined;
  return f.paisagem ? { paddingLeft: f.w + 60 * u } : { paddingTop: f.h + 44 * u };
}

// ---------------------------------------------------------------- foto de fundo (imagem da IA)

// veuLegivel mora em plano-capa.ts (a capa pelo viral também usa); a arte reexporta para quem já importava daqui.
export { veuLegivel } from "./plano-capa";

/** A primeira cor da lista (hex) que lê sobre o fundo com o contraste pedido; nenhuma lê, branco ou tinta, a que mais lê. */
function corQueLe(fundo: string, candidatas: string[], minimo: number, sobreFoto = false): string {
  // Sobre foto, só vale cor mais clara que o fundo estimado (o véu escurece o rodapé; cor mais escura que ele some).
  for (const c of candidatas) if (/^#[0-9a-f]{6}$/i.test(c) && (!sobreFoto || luminance(c) > luminance(fundo)) && contrastRatio(c, fundo) >= minimo) return c;
  // Sobre foto, o rodapé é sempre claro: a leitura vem do véu (o fundo medido é uma estimativa; letra escura numa foto escura some).
  return sobreFoto ? "#ffffff" : bestTextOn(fundo, ["#ffffff", "#16130f"]);
}

/** O alfa do véu numa posição (% de baixo para cima), interpolado entre as paradas. */
function alfaDoVeuEm(paradas: ParadaDoVeu[], pos: number): number {
  const o = [...paradas].sort((a, b) => a[1] - b[1]);
  if (!o.length) return 0;
  if (pos <= o[0][1]) return o[0][0];
  for (let k = 1; k < o.length; k++) if (pos <= o[k][1]) return o[k - 1][0] + ((o[k][0] - o[k - 1][0]) * (pos - o[k - 1][1])) / Math.max(1e-6, o[k][1] - o[k - 1][1]);
  return o[o.length - 1][0];
}

/**
 * R18: o cinza que o rodapé (o contador) tem de verdade numa lâmina com foto: a luz do canto claro da foto ali, sob o véu. Sem a
 * luz da foto, null (o contador segue com as cores de antes).
 */
function fundoDoRodape(p: ArteProps, i: number, paradas: ParadaDoVeu[]): { esq: string; dir: string } | null {
  const luz = luzDaLamina(p, i);
  if (!luz) return null;
  const a = alfaDoVeuEm(paradas, 6);
  const Lv = luminance(p.tema.escuro);
  // O número e o "/ NN" moram no canto de baixo à esquerda e a chamada no de baixo à direita: cada ponta tem o fundo do próprio canto,
  // nunca o da faixa inteira (uma escada clara do outro lado enganava a conta e trocava o branco por tinta escura).
  const canto = (colunas: [number, number]) => cinzaDaLuminancia(luzNaFaixa(luz, 0.9, 0.97, colunas).p85 * (1 - a) + Lv * a);
  return { esq: canto([0, 0.4]), dir: canto([0.6, 1]) };
}

/** A luz da foto da lâmina i (a capa também pode vir como "foto"), ou null sem medição. */
function luzDaLamina(p: ArteProps, i: number): LuzDaFoto | null {
  return p.luz?.[`lamina:${i}`] ?? (i === 0 ? (p.luz?.foto ?? null) : null) ?? null;
}

type ParadaDoVeu = [alfa: number, posicao: number];

/** O degradê do véu de baixo para cima, na cor escura da marca. */
const cssDoVeuDeBaixo = (tema: Tema, paradas: ParadaDoVeu[]) => `linear-gradient(to top, ${paradas.map(([a, pos]) => `${withAlpha(tema.escuro, a)} ${pos}%`).join(", ")})`;

/**
 * R21 (princípio 14, nota do Bruno na prova inédita: "sombreado em cima e embaixo, e em cima não é necessário"; "analise os virais, que
 * quase não usam blur"): o véu só existe onde o texto precisa. Em cima, só se há @ (ou outro elemento) no topo; embaixo, só atrás do bloco
 * de texto, com o MENOR alfa que dá o contraste da arte sobre a luz medida da foto (foto escura que já lê: nenhum véu; sem luz medida,
 * um véu leve), com rampa suave nas bordas (sem o degrau).
 */
export const ALFA_VEU_SEM_LUZ_R21 = 0.4;
function veuDaFotoR21(p: ArteProps, i: number, topoTexto: number, baseTexto: number): string {
  const { h } = p;
  const tratamento = repertorioLigado() ? p.post.estilo_lote?.tratamento : undefined;
  const transparente = "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 100%)";
  // Repertório (21 a 23): "caixa" desenha o texto numa caixa (sem véu na foto); "faixa_solida" põe uma faixa da cor escura da marca de borda dura atrás do texto.
  if (tratamento === "caixa") return transparente;
  if (tratamento === "faixa_solida") {
    const x = Math.round(Math.max(0.2, Math.min(0.95, topoTexto / h - 0.02)) * 10000) / 100;
    const cor = withAlpha(p.tema.escuro, 0.94);
    return `linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0) ${x}%, ${cor} ${x}%, ${cor} 100%)`;
  }
  const luz = luzDaLamina(p, i);
  const minimoDe = (de: number, ate: number, minimo: number) => { if (!luz) return ALFA_VEU_SEM_LUZ_R21; const f = luzNaFaixa(luz, de, ate); return alfaDoVeuParaLer((f.media + f.p85) / 2, 0, 1, { base: 0, minimo, teto: 0.7 }); };
  const de = Math.max(0.18, Math.min(0.98, topoTexto / h));
  const ate = Math.max(de, Math.min(1, baseTexto / h));
  const aTexto = minimoDe(de, ate, CONTRASTE_SOBRE_FOTO);
  const aTopo = p.brand.mostrar_arroba === true ? minimoDe(0, 0.1, 3) : 0;
  const pt = (a: number, pos: number) => `rgba(0,0,0,${Math.round(a * 1000) / 1000}) ${Math.round(pos * 10000) / 100}%`;
  const paradas: string[] = [];
  if (aTopo > 0.02) paradas.push(pt(aTopo, 0), pt(aTopo, 0.07), pt(0, 0.16));
  else paradas.push(pt(0, 0));
  if (aTexto > 0.02) {
    paradas.push(pt(0, Math.max(0.17, de - 0.12)), pt(aTexto, de), pt(aTexto, ate));
    if (ate < 0.97) paradas.push(pt(0, Math.min(1, ate + 0.12)));
  } else paradas.push(pt(0, 1));
  return `linear-gradient(to bottom, ${paradas.join(", ")})`;
}

/** R21 (princípio 19): a chamada final no meio da lâmina, um pouco acima (o centro fica em 42% da altura); o contador segue embaixo. */
function CentroDoFecho({ p, children }: { p: ArteProps; children: ReactNode }) {
  const u = Math.min(p.w, p.h) / 1080;
  return <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: p.w, height: p.h * 0.84, alignItems: "center", justifyContent: "center", padding: `0 ${84 * u}px` }}>{children}</div>;
}

/** Repertório (21 a 23), tratamento "caixa": o bloco de texto numa caixa sólida na cor escura da marca, sobre a foto sem véu. */
function caixaDoTexto(p: ArteProps, u: number): CSSProperties {
  return repertorioLigado() && p.post.estilo_lote?.tratamento === "caixa" ? { background: withAlpha(p.tema.escuro, 0.9), padding: `${34 * u}px ${40 * u}px`, borderRadius: 28 * u } : {};
}

/**
 * R18 (nota do Bruno nos serviços locais: "a parede do fundo é branca e a legenda e o texto também são brancos"): o véu de baixo
 * para cima do texto branco sobre foto. Sem a luz da foto, ou com foto que já lê (o véu de antes basta), devolve as paradas
 * de antes, sem mudar nada. Com foto clara, o véu sobe (até 85%) o necessário na altura do bloco de texto (`bloco`, px, mais o
 * rodapé), e some devagar acima dele. `paradas` é o desenho de antes (alfa e posição, de baixo para cima).
 */
function paradasDoVeu(p: ArteProps, i: number, paradas: ParadaDoVeu[], alturaDoBloco: number): ParadaDoVeu[] {
  const luz = luzDaLamina(p, i);
  if (!luz) return paradas;
  const { h, tema } = p;
  const ate = Math.min(92, Math.max(18, (alturaDoBloco / h) * 100 + 6));
  const faixa = luzNaFaixa(luz, 1 - ate / 100, 0.98);
  const baseNoTexto = Math.max(...paradas.filter(([, pos]) => pos <= ate).map(([a]) => a), 0);
  const a = alfaDoVeuParaLer(faixa.p85, luminance(tema.escuro), 1, { base: baseNoTexto, minimo: CONTRASTE_SOBRE_FOTO });
  if (a <= baseNoTexto + 0.005) return paradas;
  const dentro = paradas.filter(([, pos]) => pos < ate * 0.7).map(([al, pos]): ParadaDoVeu => [Math.max(al, a), pos]);
  const resto = paradas.filter(([, pos]) => pos > ate);
  return [...dentro, [a, ate * 0.7], [a * 0.5, ate], ...resto];
}

// ---------------------------------------------------------------- capa com a foto atrás do texto (R15C, D9)

/**
 * A capa com a foto inteira atrás do texto, o padrão que mais se repete nas referências do Bruno (15 de 23 fichas). O
 * véu é só um degradê do lado do texto, sem passar de 62% (D7, "colocaria a foto menos transparente atrás"): a foto
 * continua visível e a letra lê por cima, com uma sombra curta.
 */
function CapaFotoAtras({ p, titulo, sub, total, centro, lcT, meio = false, semProgresso = false, tamanhoTitulo = { max: 124, min: 60 } }: { p: ArteProps; titulo: string; sub: string; total: number; centro: boolean; lcT: number; meio?: boolean; semProgresso?: boolean; tamanhoTitulo?: { max: number; min: number } }) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const areaW = w - 168 * u;
  const fs = caber(titulo, areaW, h * (decisoesArteLigadas() ? .38 : .34), (decisoesArteLigadas() ? 124 : tamanhoTitulo.max) * u, (decisoesArteLigadas() ? 64 : tamanhoTitulo.min) * u, 0.98, lcT);
  const fsSub = caber(sub, areaW * 0.92, h * 0.1, 44 * u, PISO_CORPO * u, 1.3, 0.5);
  const tinta = "#ffffff";
  const veu = (a: number) => withAlpha(tema.escuro, a);
  // R18: o véu sobe sozinho quando a foto é clara na altura do texto (paradasDoVeu); foto que já lê fica como estava.
  const blocoDoTexto = alturaTexto(titulo, areaW, fs, 0.98, lcT) + (sub ? 22 * u + alturaTexto(sub, areaW * 0.92, fsSub, 1.3, 0.5) : 0);
  const paradas = paradasDoVeu(p, 0, [[0.62, 0], [0.5, 26], [0, 58], [0, 78], [0.45, 100]], blocoDoTexto + 234 * u);
  const veuDeBaixo = decisoesBrunoR21Ligada() ? veuDaFotoR21(p, 0, meio ? (h - blocoDoTexto) / 2 - 64 * u : h - blocoDoTexto - 234 * u, meio ? (h + blocoDoTexto) / 2 + 64 * u : h) : decisoesArteLigadas() ? gradienteFotoR20(h, meio ? (h - blocoDoTexto) / 2 - 64 * u : h - blocoDoTexto - 234 * u, meio ? (h + blocoDoTexto) / 2 + 64 * u : h) : cssDoVeuDeBaixo(tema, paradas);
  const fundoRodape = fundoDoRodape(p, 0, paradas);
  // Sombra curta que segura a letra sobre a foto; mais forte na letra à mão, de traço fino (crítica da folha R15C).
  const fina = categoriaDaFonte(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade)) === "manuscrita";
  const sombra = { textShadow: fina ? `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.7), 0 0 ${22 * u}px rgba(0,0,0,0.55)` : `0 ${2 * u}px ${16 * u}px rgba(0,0,0,0.55)` };
  return (
    <Moldura p={p} bg={tema.escuro}>
      <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
        <img src={p.foto!} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: posicaoDaFoto(p, w, h) }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, backgroundImage: decisoesArteLigadas() ? veuDeBaixo : meio ? `linear-gradient(to top, ${veu(0.55)} 0%, ${veu(0.4)} 30%, ${veu(0.4)} 70%, ${veu(0.5)} 100%)` : veuDeBaixo }} />
      </div>
      <FaixaTopo p={p} largura={w} />
      <div style={{ display: "flex", textShadow: `0 ${1 * u}px ${10 * u}px rgba(0,0,0,0.6)` }}>
        <Autor p={p} cor={tinta} corSec={withAlpha(tinta, 0.9)} />
      </div>
      {meio ? (
        // Emoção em série (forma aprovada): a frase no meio da foto, com um véu leve por igual (até 55%).
        <div style={col({ flex: 1, justifyContent: "center", alignItems: "center", textAlign: "center", ...sombra })}>
          <TituloCreator texto={titulo} destaque={post.destaque} fs={fs} cor={tinta} marca={tema.primaria} centro {...grifoDa(p, tema.escuro)} />
          {sub ? <div style={{ display: "flex", marginTop: 22 * u }}><Frases texto={sub} fs={fsSub} lh={1.3} cor={withAlpha(tinta, 0.9)} maxW={areaW * 0.92} /></div> : null}
        </div>
      ) : null}
      {meio && !semProgresso ? <Progresso p={p} i={0} total={total} cor={tinta} trilho={withAlpha(tinta, 0.3)} barra={tema.destaqueNoEscuro} /> : null}
      {/* O texto desce para a base, onde o degradê protege a leitura; a foto fica livre em cima. */}
      {meio ? null : <div style={col({ gap: 40 * u, width: "100%" })}>
        <div style={col({ gap: 22 * u, maxWidth: areaW, ...caixaDoTexto(p, u), ...sombra, ...(centro ? { alignItems: "center", alignSelf: "center", textAlign: "center" } : {}) })}>
          <TituloCreator texto={titulo} destaque={post.destaque} fs={fs} cor={tinta} marca={tema.primaria} centro={centro} {...grifoDa(p, tema.escuro)} />
          {sub ? <Frases texto={sub} fs={fsSub} lh={1.3} cor={withAlpha(tinta, 0.9)} maxW={areaW * 0.92} /> : null}
        </div>
        {semProgresso ? null : <Progresso p={p} i={0} total={total} cor={tinta} trilho={withAlpha(tinta, 0.3)} barra={tema.destaqueNoEscuro} fundo={fundoRodape?.esq} fundoDir={fundoRodape?.dir} sobreFoto />}
      </div>}
    </Moldura>
  );
}

// ---------------------------------------------------------------- cena do grupo em meme (forma aprovada, R15C)

/**
 * O meme: a situação curta em cima, numa faixa lisa no papel da marca, com a letra de título dela e o grifo dela, e a
 * foto da cena embaixo, de ponta a ponta (cartão 80 do Bruno: "gancho forte da imagem inicial, história boa com poucas
 * frases"). Serve à capa e a cada lâmina do meio.
 */
function LaminaMeme({ p, i, titulo, texto, foto }: { p: ArteProps; i: number; titulo: string; texto: string; foto: string }) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const total = post.slides.length;
  const areaW = w - 168 * u;
  const lcT = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
  // R15C (Bruno, 06/10: o título encostava no cabeçalho e na foto, com um vão grande em cima): a faixa tem a altura do
  // texto mais um respiro igual em cima e embaixo, e o texto fica no meio dela, entre o cabeçalho e a foto.
  const fs = caber(titulo, areaW, h * (texto ? 0.2 : 0.26), 92 * u, 52 * u, 1.04, lcT);
  // R16 (item 4): a lâmina da causa tem a caixa do corpo mais alta, com a mesma letra (causa.ts).
  const fsT = caber(texto, areaW, h * alturaDoCorpo(CORPO.meme, corpoDaCausa(post.slides, i)), CORPO.meme.max * u, PISO_CORPO * u, CORPO.meme.lh, 0.5);
  const topo = 56 * u;
  const cabecalho = 76 * 0.7 * u;
  const respiro = 64 * u;
  const blocoTexto = alturaTexto(titulo, areaW, fs, 1.04, lcT) + (texto ? 14 * u + alturaTexto(texto, areaW, fsT, 1.25, 0.5) : 0);
  const banda = Math.round(Math.min(h * 0.56, Math.max(h * 0.3, topo + cabecalho + 2 * respiro + blocoTexto)));
  const fotoH = h - banda;
  return (
    <Moldura p={p} bg={tema.papel} style={{ padding: 0, justifyContent: "flex-start" }}>
      <div style={col({ height: banda, padding: `${topo}px ${84 * u}px 0` })}>
        <Autor p={p} cor={tema.tintaNoPapel} corSec={tema.mutedNoPapel} tamanho={0.7} />
        {/* Centrado na faixa em toda marca (Bruno, 06/10: "não centralizado"), como a legenda de um meme. */}
        <div style={col({ flex: 1, gap: 14 * u, justifyContent: "center", alignItems: "center", textAlign: "center" })}>
          <TituloCreator texto={titulo} destaque={i === 0 ? post.destaque : null} fs={fs} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} lh={1.04} centro {...grifoDa(p, tema.papel)} />
          {texto ? <Frases texto={texto} fs={fsT} lh={1.25} cor={tema.mutedNoPapel} centro /> : null}
        </div>
      </div>
      <div style={{ display: "flex", position: "relative", width: w, height: fotoH }}>
        <img src={foto} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: fotoH, objectFit: "cover", objectPosition: "50% 50%" }} />
        <div style={{ position: "absolute", left: 0, top: fotoH * 0.7, width: w, height: fotoH * 0.3, backgroundImage: `linear-gradient(to top, ${withAlpha(tema.escuro, 0.55)} 0%, ${withAlpha(tema.escuro, 0)} 100%)` }} />
        <div style={{ display: "flex", position: "absolute", left: 84 * u, bottom: 56 * u, width: areaW }}>
          <Progresso p={p} i={i} total={total} cor="#ffffff" trilho="rgba(255, 255, 255, 0.35)" barra="#ffffff" />
        </div>
      </div>
    </Moldura>
  );
}

// ---------------------------------------------------------------- capa-gancho (carrossel)

/**
 * R17 (Frente C, decisão do Bruno): a chamada final com o rosto de quem conta. A foto dele cobre a lâmina, com o recorte
 * que guarda o rosto inteiro; o texto e a ação ficam embaixo, onde o degradê protege a leitura, e o rosto fica livre em
 * cima (no acervo de founders do Ocre, o texto nunca cobre o rosto).
 */
function FimComFoto({ p, i, foto, titulo, texto, acao, centro, lcT, iFoto = i }: { p: ArteProps; i: number; foto: string; titulo: string; texto: string; acao: string; centro: boolean; lcT: number; /** A lâmina de onde vem a foto (a luz e o foco): a da capa quando o fecho usa a foto da capa. */ iFoto?: number }) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const total = post.slides.length;
  const areaW = w - 168 * u;
  const fs = caber(titulo, areaW, h * (texto ? 0.24 : 0.3), 110 * u, 56 * u, 1.02, lcT);
  const fsT = caber(texto, areaW, h * 0.13, 50 * u, PISO_CORPO * u, 1.3, 0.5);
  const tinta = "#ffffff";
  const sombra = { textShadow: `0 ${2 * u}px ${16 * u}px rgba(0,0,0,0.55)` };
  // R18: o véu sobe sozinho quando a foto é clara na altura do texto (paradasDoVeu); foto que já lê fica como estava.
  const blocoDoTexto = alturaTexto(titulo, areaW, fs, 1.02, lcT) + (texto ? 24 * u + alturaTexto(texto, areaW, fsT, 1.3, 0.5) : 0) + 24 * u + 80 * u;
  const paradas = paradasDoVeu(p, iFoto, [[0.78, 0], [0.62, 34], [0.1, 62], [0, 80], [0.58, 100]], blocoDoTexto + 234 * u);
  const veuDeBaixo = decisoesBrunoR21Ligada() ? veuDaFotoR21(p, iFoto, h * 0.42 - blocoDoTexto / 2 - 64 * u, h * 0.42 + blocoDoTexto / 2 + 64 * u) : decisoesArteLigadas() ? gradienteFotoR20(h, h - blocoDoTexto - 234 * u, h) : cssDoVeuDeBaixo(tema, paradas);
  const fundoRodape = fundoDoRodape(p, iFoto, paradas);
  // R21 (princípio 19): a chamada final fica centralizada, um pouco acima do meio (CentroDoFecho).
  const centrada = centro || decisoesBrunoR21Ligada();
  const grupo = (
    <div style={col({ gap: 24 * u, maxWidth: areaW, ...caixaDoTexto(p, u), ...sombra, ...(centrada ? { alignItems: "center", alignSelf: "center", textAlign: "center" } : {}) })}>
          <TituloCreator texto={titulo} destaque={decisoesBrunoR21Ligada() ? trechoDoFecho(p.post.slides[i], titulo) : null} fs={fs} cor={tinta} marca={tema.primaria} lh={1.02} centro={centrada} {...(decisoesBrunoR21Ligada() ? { grifo: "caixa_invertida" as const, fundoGrifo: "#121212" } : {})} />
          {texto ? decisoesArteLigadas() ? <TituloCreator texto={texto} destaque={marcaNoFecho(texto, p.brand.nome)} fs={fsT * Math.min(1, 0.5 / lcT)} peso={700} lh={1.2} cor={tinta} marca={tema.primaria} grifo="caixa_invertida" fundoGrifo="#121212" /> : <Frases texto={texto} fs={fsT} lh={1.3} cor={withAlpha(tinta, 0.92)} /> : null}
          <div style={row({ alignItems: "center" })}>
            <div style={row({ background: tinta, color: tema.escuro, borderRadius: 999, padding: `${20 * u}px ${44 * u}px`, fontFamily: "Corpo", fontWeight: 700, fontSize: 40 * u })}>{acao}</div>
          </div>
        </div>
  );
  return (
    <Moldura p={p} bg={tema.escuro}>
      <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
        <img src={foto} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: posicaoDaInfo(p.fotosInfo?.[`lamina:${iFoto}`], w, h) }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, backgroundImage: veuDeBaixo }} />
      </div>
      <FaixaTopo p={p} largura={w} />
      <div style={{ display: "flex", textShadow: `0 ${1 * u}px ${10 * u}px rgba(0,0,0,0.6)` }}>
        <Autor p={p} cor={tinta} corSec={withAlpha(tinta, 0.9)} tamanho={0.85} />
      </div>
      {decisoesBrunoR21Ligada() ? <CentroDoFecho p={p}>{grupo}</CentroDoFecho> : null}
      <div style={col({ gap: 36 * u, width: "100%" })}>
        {decisoesBrunoR21Ligada() ? null : grupo}
        <Progresso p={p} i={i} total={total} cor={tinta} trilho={withAlpha(tinta, 0.3)} barra={tema.destaqueNoEscuro} fundo={fundoRodape?.esq} fundoDir={fundoRodape?.dir} sobreFoto />
      </div>
    </Moldura>
  );
}

function CapaGancho(p: ArteProps) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  const total = post.slides.length;
  const i = Math.min(p.slide, total - 1);
  const s = post.slides[i];
  const areaW = w - (paisagem ? 120 : 168) * u;
  const trilho = withAlpha(tema.tintaNoPapel, 0.12);

  const id = visualDaMarca(p.brand);
  const centro = id.alinhamento === "centro";
  // A largura real da fonte do título (condensada cabe maior, larga encolhe): o caber() foi calibrado na Schibsted.
  const lcT = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));

  if (i === 0) {
    // R16 (amostra v2): a frase partida entre o título e o texto da capa vira uma só, na letra do título (fraseInteira).
    const capa = ganchoDaCapa(post) ? { titulo: tituloDaCapa(post, s.titulo), texto: apoioDaCapa(post, s.texto ?? "") } : fraseInteira({ titulo: s.titulo || post.gancho, texto: s.texto ?? "" });
    const titulo = limpar(capa.titulo || capa.texto);
    const sub = capa.titulo ? subDaCapa(limpar(capa.texto)) : "";
    // R15C (formas aprovadas do Bruno): a forma do post manda na capa com foto; sem forma, a identidade da marca.
    const forma = desenhoDaForma(post as { forma?: unknown });
    if (p.foto && !paisagem && forma.composicao === "meme" && !decisoesArteLigadas()) return <LaminaMeme p={p} i={0} titulo={titulo} texto={sub} foto={p.foto} />;
    if (p.foto && !paisagem && forma.composicao === "foto_centro") return <CapaFotoAtras p={p} titulo={titulo} sub={sub} total={total} centro lcT={lcT} meio />;
    // R15C (D9, o padrão das referências do Bruno): a foto ocupa a capa inteira. R16 (Bruno, amostra v2: "a frase com
    // imagem no fundo, como nos outros"; a alimentação é a referência): toda capa com foto leva a foto atrás do gancho,
    // qualquer que seja a composição da identidade (a faixa fica para as lâminas do meio e para o quadro deitado).
    if (p.foto && (!paisagem || decisoesArteLigadas())) return <CapaFotoAtras p={p} titulo={titulo} sub={sub} total={total} centro={centro} lcT={lcT} />;
    const f = p.foto ? faixaDaFoto(p, 0.5) : null;
    const textoW = f?.paisagem ? w - f.w - 120 * u : areaW;
    const fs = f ? caber(titulo, textoW, f.paisagem ? h * 0.42 : h * 0.22, 104 * u, 44 * u, 0.98, lcT) : caber(titulo, areaW, h * (paisagem ? 0.46 : 0.42), 150 * u, 56 * u, 0.98, lcT);
    const fsSub = caber(sub, textoW * 0.92, h * (f ? 0.07 : 0.1), (f ? 42 : 44) * u, PISO_CORPO * u, 1.3, 0.5);
    if (!f) {
      // Sem imagem da IA, a capa é a superfície forte da marca (a cor inteira, o escuro ou o papel, pela identidade): é o
      // que aparece no feed e no grid do perfil.
      const S = superficieForte(p);
      return (
        <Moldura p={p} bg={S.bg}>
          {S.naPrimaria ? null : <FaixaTopo p={p} largura={w} />}
          <Autor p={p} cor={S.tinta} corSec={S.muted} naPrimaria={S.naPrimaria} />
          <div style={col({ gap: 26 * u, maxWidth: textoW, ...(centro ? { alignItems: "center", alignSelf: "center", textAlign: "center" } : {}) })}>
            <TituloCreator texto={titulo} destaque={post.destaque} fs={fs} cor={primariaNaArte() ? primariaLegivel(tema.primaria, S.bg, S.tinta) : S.tinta} marca={S.marca} centro={centro} {...grifoDa(p, S.bg)} />
            {sub ? <Frases texto={sub} fs={fsSub} lh={1.3} cor={S.muted} maxW={textoW * 0.92} /> : null}
          </div>
          <Progresso p={p} i={0} total={total} cor={S.tinta} trilho={S.trilho} barra={S.barra} fundo={S.bg} />
        </Moldura>
      );
    }
    return (
      <Papel p={p} style={depoisDaFoto(p, f)}>
        {f && p.foto ? <FotoFaixa p={p} foto={p.foto} w={f.w} h={f.h} /> : null}
        <Autor p={p} cor={tema.tintaNoPapel} corSec={tema.mutedNoPapel} tamanho={f ? 0.85 : 1} />
        <div style={col({ gap: (f ? 18 : 26) * u, maxWidth: textoW })}>
          <TituloCreator texto={titulo} destaque={post.destaque} fs={fs} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} {...grifoDa(p, tema.papel)} />
          {sub ? <Frases texto={sub} fs={fsSub} lh={1.3} cor={tema.mutedNoPapel} maxW={textoW * 0.92} /> : null}
        </div>
        <Progresso p={p} i={0} total={total} cor={tema.tintaNoPapel} trilho={trilho} barra={tema.assinatura} fundo={tema.papel} />
      </Papel>
    );
  }

  const plano = planoDoCarrossel(post);
  if (plano[i].tipo === "fim") {
    const fim = fraseInteira({ titulo: s.titulo, texto: s.texto ?? "" });
    // R18: o texto convida a chamar no direct: a ação é o @ do perfil, não o site.
    const acao = pedeMensagem(`${fim.titulo} ${fim.texto}`) ? arrobaDaChamada(p.brand, post) : dominioVisivel(p.brand) || handleDe(p.brand, post);
    // R17 (banca cega do rosto): a pílula leva o link; o texto da lâmina não repete.
    const titulo = semLinkRepetido(limpar(fim.titulo), acao) || limpar(fim.titulo);
    const texto = semLinkRepetido(limpar(fim.texto), acao);
    // R15C (Bruno, 06/10: "no final aumentaria a fonte cobrindo todo o post"; "a fonte está pequena para a pessoa
    // escrever o que o cachorro aprontou"): a chamada final em letra grande, ocupando a lâmina; o convite, no corpo grande.
    const fs = caber(titulo, areaW, h * (texto ? 0.38 : 0.5), 150 * u, 64 * u, 1.02, lcT);
    // R18 (nota do Bruno no imobiliário, lâmina 9: "pode deixar as letras um pouco maiores, ficou muito espaço em branco"): o
    // convite passa de 58 para até 80 px e a caixa dele de 22% para 30% da altura; o que não cabe continua encolhendo até 42.
    // R19 (A1): o piso do convite sobe de 42 para 44 px.
    const fsT = caber(texto, areaW, h * (titulo ? 0.22 : 0.3), (titulo ? 58 : 80) * u, 44 * u, 1.3, 0.5);
    // R17: com o rosto de quem conta na chamada final, a foto cobre a lâmina (se tem tamanho para a foto cheia).
    const fotoDoRosto = fechoComRosto(post as never, i) ? (p.fotos?.[`lamina:${i}`] ?? null) : null;
    const infoDoRosto = p.fotosInfo?.[`lamina:${i}`];
    if (fotoDoRosto && (!infoDoRosto || resolucaoBasta({ w: infoDoRosto.largura, h: infoDoRosto.altura }, { w, h }))) {
      return <FimComFoto p={p} i={i} foto={fotoDoRosto} titulo={titulo} texto={texto} acao={acao} centro={centro} lcT={lcT} />;
    }
    // R19 (A4, pets no B1: chamada final 62% vazia; R18: "pare de usar imagens"): sem o rosto de quem conta, e com a identidade de foto atrás, a chamada
    // final usa a foto da capa em véu, em vez de uma cor lisa. Sem foto da capa, ou com a identidade em faixa, a cor da marca de sempre.
    const fotoFecho = fotoDoFecho(s, { capa: p.fotos?.["lamina:0"] ?? null, propria: p.fotos?.[`lamina:${i}`] ?? null });
    if (fotoFecho && (!paisagem || decisoesArteLigadas()) && (visualDaMarca(p.brand).composicao === "foto_atras" || (process.env.DECISOES_BRUNO_R20 === "1" && fotoFecho.iFoto === "propria"))) {
      return <FimComFoto p={p} i={i} foto={fotoFecho.src} titulo={titulo} texto={texto} acao={acao} centro={centro} lcT={lcT} iFoto={fotoFecho.iFoto === "capa" ? 0 : i} />;
    }
    const S = superficieForte(p);
    const centrada = centro || decisoesBrunoR21Ligada();
    const grupoPlano = (
        <div style={col({ gap: 40 * u, ...(centrada ? { alignItems: "center", textAlign: "center" } : {}) })}>
          <TituloCreator texto={titulo} destaque={decisoesBrunoR21Ligada() ? trechoDoFecho(s, titulo) : null} fs={fs} cor={primariaNaArte() ? primariaLegivel(tema.primaria, S.bg, S.tinta) : S.tinta} marca={S.bg} lh={1.02} centro={centrada} {...(decisoesBrunoR21Ligada() ? { grifo: "caixa_invertida" as const, fundoGrifo: S.bg } : {})} />
          {texto ? decisoesArteLigadas() ? <TituloCreator texto={texto} destaque={marcaNoFecho(texto, p.brand.nome)} fs={fsT * Math.min(1, 0.5 / lcT)} peso={700} lh={1.2} cor={S.tinta} marca={S.bg} grifo="caixa_invertida" fundoGrifo={S.bg} /> : <Frases texto={texto} fs={fsT} lh={1.3} cor={S.tinta} /> : null}
          <div style={row({ alignItems: "center" })}>
            <div style={row({ background: S.tinta, color: S.bg, borderRadius: 999, padding: `${20 * u}px ${44 * u}px`, fontFamily: "Corpo", fontWeight: 700, fontSize: 40 * u })}>{acao}</div>
          </div>
        </div>
    );
    return (
      <Moldura p={p} bg={S.bg}>
        {S.naPrimaria ? null : <FaixaTopo p={p} largura={w} />}
        <Autor p={p} cor={S.tinta} corSec={S.muted} tamanho={0.85} naPrimaria={S.naPrimaria} />
        {decisoesBrunoR21Ligada() ? <CentroDoFecho p={p}>{grupoPlano}</CentroDoFecho> : null}
        {decisoesBrunoR21Ligada() ? null : grupoPlano}
        <Progresso p={p} i={i} total={total} cor={S.tinta} trilho={S.trilho} barra={S.barra} fundo={S.bg} />
      </Moldura>
    );
  }

  return <MeioCarrossel {...p} i={i} molde={plano[i] as MoldeSlide} />;
}

// ---------------------------------------------------------------- moldes do meio do carrossel (Rodada 10)

/** Ícone do passo em SVG, no traço único de src/lib/render/icones.ts. */
function Icone({ icone, lado, cor }: { icone: IconeSlide; lado: number; cor: string }) {
  return (
    <svg width={lado} height={lado} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {ICONES[icone].map((t, k) =>
        t.el === "path" ? <path key={k} d={t.d} /> : t.el === "circle" ? <circle key={k} cx={t.cx} cy={t.cy} r={t.r} /> : <rect key={k} x={t.x} y={t.y} width={t.width} height={t.height} rx={t.rx} />,
      )}
    </svg>
  );
}

/** Valor que não quebra no meio: "R$ 280 mil", "18 %", "6 mil" ficam numa linha só. */
export function semQuebra(s: string): string {
  return s
    .replace(/R\$\s+(?=\d)/g, "R$\u00a0")
    .replace(/(\d)\s+(?=(?:mil|milh[õo]es|bi|%|reais|kg|m²|anos?|dias?|meses|min|horas?)\b|%)/gi, "$1\u00a0");
}

/** Texto do slide respeitando as quebras de linha que o motor escreveu (uma frase por linha não vira uma só). */
function Linhas({ texto, fs, cor, lh, fonte = "Corpo", gap, peso, maxW, centro }: { texto: string; fs: number; cor: string; lh: number; fonte?: "Corpo" | "Titulo"; gap?: number; peso?: number; maxW?: number; centro?: boolean }) {
  const linhas = texto.split(/\n+/).map((l) => limpar(l)).filter(Boolean);
  return (
    <div style={col({ gap: gap ?? fs * 0.35, ...(maxW ? { maxWidth: maxW } : {}), ...(centro ? { alignItems: "center", textAlign: "center" } : {}) })}>
      {linhas.map((l, k) => (
        <div key={k} style={{ display: "flex", fontFamily: fonte, ...(peso ? { fontWeight: peso } : {}), fontSize: fs, lineHeight: lh, color: cor, ...(peso ? { fontWeight: peso } : {}) }}>{l}</div>
      ))}
    </div>
  );
}

/**
 * R15B (revisão da Prisma, item 1): o texto de apoio na "frase por linha" do pontuador. Cada frase numa linha, com um
 * respiro curto entre elas (o Satori juntaria o "\n" como espaço numa div só).
 */
function Frases(p: { texto: string; fs: number; cor: string; lh: number; peso?: number; maxW?: number; centro?: boolean }) {
  return <Linhas {...p} gap={p.fs * 0.18} />;
}

/** Cores de uma lâmina: papel (claro) ou cor da marca (forte). Os slides do meio alternam, como no carrossel da NOZ. */
export interface Lamina {
  forte: boolean;
  bg: string;
  tinta: string;
  muted: string;
  /** Número gigante, numeral do passo, filete. */
  acento: string;
  marca: string;
  trilho: string;
  barra: string;
  /** Selo do ícone e lado "depois" da comparação. */
  selo: string;
  naSelo: string;
}

function lamina(tema: Tema, forte: boolean): Lamina {
  return forte
    ? { forte, bg: tema.primaria, tinta: tema.naPrimaria, muted: tema.mutedNaPrimaria, acento: tema.naPrimaria, marca: tema.marcaNaPrimaria, trilho: withAlpha(tema.naPrimaria, 0.22), barra: tema.naPrimaria, selo: tema.naPrimaria, naSelo: tema.primaria }
    : { forte, bg: tema.papel, tinta: tema.tintaNoPapel, muted: tema.mutedNoPapel, acento: tema.primariaNoPapel, marca: tema.marcaTexto, trilho: withAlpha(tema.tintaNoPapel, 0.12), barra: tema.assinatura ?? tema.primaria, selo: tema.primaria, naSelo: tema.naPrimaria };
}

/**
 * Cores do slide do meio: o fundo alterna entre papel e cor da marca; grifo e foto ficam sempre no papel (o
 * marca-texto e a foto pedem fundo claro). O editor usa a mesma regra.
 */
export function laminaDoSlide(tema: Tema, molde: MoldeSlide, i: number, comFoto: boolean): Lamina {
  return lamina(tema, !comFoto && molde.tipo !== "grifo" && molde.tipo !== "foto" && i % 2 === 0);
}

const fonte = (c: CaixaTexto) => fonteDaCaixa(c);
const primeiraMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Filete curto de acento entre o que é forte e o que é apoio. */
function Filete({ cor, u }: { cor: string; u: number }) {
  return <div style={{ width: 120 * u, height: 8 * u, borderRadius: 99, background: cor }} />;
}

/** Destaque numérico gigante; a virada "4 → 6,5" ganha uma seta desenhada (a fonte do título pode não ter o →). */
function NumeroGigante({ texto, fs, cor }: { texto: string; fs: number; cor: string }) {
  const partes = texto.split(/\s*→\s*/);
  const estilo: CSSProperties = { display: "flex", fontFamily: "Titulo", fontSize: fs, lineHeight: 0.95, color: cor, letterSpacing: -fs * 0.04 };
  if (partes.length < 2) return <div style={estilo}>{semQuebra(texto)}</div>;
  return (
    <div style={row({ alignItems: "center", gap: fs * 0.14, flexWrap: "wrap" })}>
      <div style={{ ...estilo, opacity: 0.55 }}>{semQuebra(partes[0])}</div>
      <Icone icone="seta" lado={fs * 0.6} cor={cor} />
      <div style={estilo}>{semQuebra(partes[1])}</div>
    </div>
  );
}

/** Os moldes do meio que ganham a foto gerada da lâmina (lista e comparação ficam no desenho deles): a regra é de visual.ts. */
const MOLDES_COM_FOTO = MOLDES_QUE_MOSTRAM_FOTO;

/** A mediana (nas listas pares, a menor das duas do meio: a letra nunca passa do que cabe na maioria). */
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];

/** Quanto a letra de uma lâmina pode passar da lâmina do post que mais aperta (R18: uma letra "um pouco maior", não o dobro). */
const FOLGA_ENTRE_LAMINAS = 1.2;
/** A letra que as lâminas parecidas do post não passam: a mediana, e no máximo 20% acima da que mais aperta. */
const alvoDeLetra = (fits: number[]) => (fits.length ? (decisoesBrunoR21Ligada() ? Math.min(...fits) : Math.min(mediana(fits), FOLGA_ENTRE_LAMINAS * Math.min(...fits))) : Infinity);

/**
 * R18 (nota do Bruno nos serviços locais: "tem lâmina com texto um pouco maior, outra um pouco menor, uma com mais texto e
 * outra com menos"): a letra de um campo (título ou texto) das lâminas SÓ DE TEXTO do mesmo molde. Cada lâmina usa a que cabe
 * nela, mas nunca mais que a mediana das parecidas, e no máximo 20% acima da que mais aperta: o texto curto não salta de
 * tamanho de uma lâmina para a outra, e só o que não cabe encolhe. Sem outra lâmina parecida, não limita nada.
 */
function letraDoPost(p: ArteProps, molde: MoldeSlide, campo: "titulo" | "texto", g: ReturnType<typeof geometria>): number {
  const fits: number[] = [];
  planoDoCarrossel(p.post).forEach((m, j) => {
    if (j === 0 || m.tipo !== molde.tipo || p.fotos?.[`lamina:${j}`]) return;
    const cx = caixasDoMeio(g, m as MoldeSlide, laminaParaDesenho(p.post.slides[j]), corpoDaCausa(p.post.slides, j)) as Record<string, CaixaTexto>;
    if (cx[campo]?.texto) fits.push(fonteDaCaixa(cx[campo]));
  });
  return alvoDeLetra(fits);
}

/** A letra do título e a do texto da lâmina j com a foto atrás (a mesma conta do desenho). */
export function medidasFotoAtras(p: ArteProps, j: number, molde: MoldeSlide): { fs: number; fsT: number } {
  const { post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const areaW = w - 168 * u;
  const lcT = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
  const s = laminaParaDesenho(post.slides[j]);
  const passo = molde.tipo === "passo" || desenhoDaForma(post as { forma?: unknown }).passoGrande ? passoDoTitulo(s.titulo) : null;
  const titulo = limpar(passo ? passo.resto || s.titulo : s.titulo);
  return {
    // R18: a caixa do título com foto atrás passa de 24% para 34% da altura (o véu cobre a metade de baixo): o texto longo não fica miúdo.
    fs: caber(titulo, areaW, h * 0.34, 104 * u, 52 * u, 1.0, lcT),
    fsT: caber(limpar(s.texto), areaW, h * alturaDoCorpo(CORPO.foto_atras, corpoDaCausa(post.slides, j)), CORPO.foto_atras.max * u, PISO_CORPO * u, CORPO.foto_atras.lh, 0.5),
  };
}

/** A mediana das letras das lâminas com foto atrás do post (R18, a mesma coerência do texto sem foto). */
export function alvoFotoAtras(p: ArteProps): { fs: number; fsT: number } {
  const titulos: number[] = [];
  const corpos: number[] = [];
  planoDoCarrossel(p.post).forEach((m, j) => {
    if (j === 0 || m.tipo === "fim" || !p.fotos?.[`lamina:${j}`]) return;
    const x = medidasFotoAtras(p, j, m as MoldeSlide);
    titulos.push(x.fs);
    if (limpar(laminaParaDesenho(p.post.slides[j]).texto)) corpos.push(x.fsT);
  });
  return { fs: alvoDeLetra(titulos), fsT: alvoDeLetra(corpos) };
}

/**
 * R15C (decisão do Bruno: imagem com alta chance em todas as lâminas; I5 e D9): a lâmina do meio com a foto da cena dela.
 * Com a identidade de foto atrás do texto, a foto ocupa a lâmina e o véu é só o degradê do lado do texto (até 62%);
 * sem ela, a foto vai na faixa de cima, como na capa. O grifo (número ou trecho) segue o estilo da marca.
 */
function MeioComFoto({ p, i, molde, foto }: { p: ArteProps; i: number; molde: MoldeSlide; foto: string }) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const total = post.slides.length;
  const s = laminaParaDesenho(post.slides[i]);
  const id = visualDaMarca(p.brand);
  const forma = desenhoDaForma(post as { forma?: unknown });
  // A forma aprovada do post manda na composição (foto atrás, frase no meio); sem forma, a identidade da marca.
  // Repertório (21 a 23): o look "meia tela" tira a foto do fundo inteiro só nas lâminas do meio (a capa e o fecho seguem com a foto cheia).
  const faixaDoLook = repertorioLigado() && p.post.estilo_lote?.composicao === "foto_faixa";
  const composicao = faixaDoLook ? "foto_faixa" : decisoesArteLigadas() || forma.composicao === "foto_atras" || forma.composicao === "foto_centro" ? "foto_atras" : id.composicao;
  const noMeio = forma.composicao === "foto_centro";
  const centro = noMeio || id.alinhamento === "centro";
  const lcT = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
  const areaW = w - 168 * u;
  const passo = molde.tipo === "passo" || forma.passoGrande ? passoDoTitulo(s.titulo) : null;
  // R15C (Bruno, 06/10: "formatação de fontes mudando ao longo dos posts"): a continuação do divisor tem a tipografia das
  // outras lâminas do post: o título da origem no tamanho do título e o corpo no tamanho do corpo.
  const titulo = limpar(passo ? passo.resto || s.titulo : s.titulo);
  const texto = limpar(s.texto);
  const destaque0 = molde.tipo === "grifo" ? molde.trecho : molde.tipo === "numero" ? molde.destaque : null;
  // O grifo destaca um trecho, nunca o corpo inteiro (Bruno, 06/10).
  const destaque = molde.tipo === "grifo" && grifoCobreTudo(destaque0, texto) && !limpar(s.titulo).toLowerCase().includes(String(destaque0).toLowerCase()) ? null : destaque0;
  // R15C (auditoria da Fase 2, item 8): o grifo vai para onde o trecho está, no título ou no corpo.
  const naoAcento = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ");
  const grifoNoCorpo = !!destaque && naoAcento(texto).includes(naoAcento(destaque)) && !naoAcento(titulo).includes(naoAcento(destaque));
  const rotulo = passo ? `PASSO ${passo.numero}` : null;
  // Passo a passo com imagem (forma aprovada): o número do passo grande, na cor de destaque.
  const numeroGrande = (cor: string) => (passo && forma.passoGrande ? <div style={{ display: "flex", fontFamily: "Titulo", fontSize: 150 * u, lineHeight: 0.85, color: cor, letterSpacing: -4 * u }}>{String(passo.numero).padStart(2, "0")}</div> : null);
  if (composicao === "foto_atras") {
    const propria = medidasFotoAtras(p, i, molde);
    const alvo = alvoFotoAtras(p);
    const fs = Math.min(propria.fs, alvo.fs);
    const fsT = Math.min(propria.fsT, alvo.fsT);
    const tinta = "#ffffff";
    // R18: o véu sobe sozinho quando a foto é clara na altura do texto (paradasDoVeu); foto que já lê fica como estava.
    const blocoDoTexto = alturaTexto(titulo, areaW, fs, 1.0, lcT) + (texto ? 20 * u + alturaTexto(texto, areaW, fsT, 1.3, 0.5) : 0) + (rotulo ? 50 * u : 0);
    const paradas = paradasDoVeu(p, i, [[0.62, 0], [0.52, 30], [0, 62], [0, 80], [0.45, 100]], blocoDoTexto + 234 * u);
    const veuDeBaixo = decisoesBrunoR21Ligada() ? veuDaFotoR21(p, i, h - blocoDoTexto - 234 * u, h) : decisoesArteLigadas() ? gradienteFotoR20(h, h - blocoDoTexto - 234 * u, h) : cssDoVeuDeBaixo(tema, paradas);
    const fundoRodape = fundoDoRodape(p, i, paradas);
    return (
      <Moldura p={p} bg={tema.escuro}>
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
          <img src={foto} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: "50% 50%" }} />
          <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, backgroundImage: veuDeBaixo }} />
        </div>
        <div style={{ display: "flex", textShadow: `0 ${1 * u}px ${10 * u}px rgba(0,0,0,0.6)` }}>
          <Autor p={p} cor={tinta} corSec={withAlpha(tinta, 0.9)} tamanho={0.75} />
        </div>
        <div style={col({ gap: 40 * u, width: "100%" })}>
          <div style={col({ gap: 20 * u, maxWidth: areaW, ...caixaDoTexto(p, u), textShadow: categoriaDaFonte(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade)) === "manuscrita" ? `0 ${2 * u}px ${6 * u}px rgba(0,0,0,0.7), 0 0 ${22 * u}px rgba(0,0,0,0.55)` : `0 ${2 * u}px ${16 * u}px rgba(0,0,0,0.55)`, ...(centro ? { alignItems: "center", alignSelf: "center", textAlign: "center" } : {}) })}>
            {numeroGrande(tema.destaqueNoEscuro) ?? (rotulo ? <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 30 * u, letterSpacing: 4 * u, color: tema.destaqueNoEscuro }}>{rotulo}</div> : null)}
            {titulo ? <TituloCreator texto={titulo} destaque={grifoNoCorpo ? null : destaque} fs={fs} cor={tinta} marca={tema.primaria} centro={centro} {...grifoDa(p, tema.escuro)} /> : null}
            {texto ? grifoNoCorpo ? <TituloCreator texto={texto} destaque={destaque} fs={fsT * Math.min(1, 0.5 / lcT)} cor={withAlpha(tinta, 0.92)} marca={tema.primaria} lh={1.2} centro={centro} {...grifoDa(p, tema.escuro)} /> : <Frases texto={texto} fs={fsT} lh={1.3} cor={withAlpha(tinta, 0.92)} /> : null}
          </div>
          <Progresso p={p} i={i} total={total} cor={tinta} trilho={withAlpha(tinta, 0.3)} barra={tema.destaqueNoEscuro} fundo={fundoRodape?.esq} fundoDir={fundoRodape?.dir} sobreFoto />
        </div>
      </Moldura>
    );
  }
  const f = faixaDaFoto(p, 0.46);
  const textoW = f.paisagem ? w - f.w - 120 * u : areaW;
  const fs = caber(titulo, textoW, f.paisagem ? h * 0.36 : h * (faixaDoLook ? 0.3 : 0.18), 88 * u, 48 * u, 1.0, lcT);
  const corpoFaixa = f.paisagem ? CORPO.faixa_paisagem : CORPO.faixa;
  const fsT = caber(texto, textoW, h * alturaDoCorpo(corpoFaixa, corpoDaCausa(post.slides, i)), corpoFaixa.max * u, PISO_CORPO * u, corpoFaixa.lh, 0.5);
  return (
    <Papel p={p} style={depoisDaFoto(p, f)}>
      <FotoFaixa p={p} foto={foto} w={f.w} h={f.h} />
      <div style={col({ gap: 18 * u, maxWidth: textoW, ...(faixaDoLook ? { flexGrow: 1, justifyContent: "center" } : {}), ...(centro ? { alignItems: "center", alignSelf: "center", textAlign: "center" } : {}) })}>
        {numeroGrande(tema.primariaNoPapel) ?? (rotulo ? <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 28 * u, letterSpacing: 4 * u, color: tema.primariaNoPapel }}>{rotulo}</div> : null)}
        {titulo ? <TituloCreator texto={titulo} destaque={grifoNoCorpo ? null : destaque} fs={fs} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} centro={centro} {...grifoDa(p, tema.papel)} /> : null}
        {texto ? grifoNoCorpo ? <TituloCreator texto={texto} destaque={destaque} fs={fsT * Math.min(1, 0.5 / lcT)} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} lh={1.2} centro={centro} {...grifoDa(p, tema.papel)} /> : <Frases texto={texto} fs={fsT} lh={1.3} cor={tema.mutedNoPapel} /> : null}
      </div>
      <Progresso p={p} i={i} total={total} cor={tema.tintaNoPapel} trilho={withAlpha(tema.tintaNoPapel, 0.12)} barra={tema.assinatura} fundo={tema.papel} />
    </Papel>
  );
}

function MeioCarrossel(p: ArteProps & { i: number; molde: MoldeSlide }) {
  const { tema, post, w, h, i } = p;
  const g = geometria(w, h);
  const u = g.u;
  const total = post.slides.length;
  // R16 (Bruno, prova 2, opção A): a continuação do divisor sai sem o título da origem, só o corpo seguindo a frase, na
  // letra do corpo (caixas.ts, laminaParaDesenho); antes repetia o título e lia como lâmina duplicada.
  const original = laminaParaDesenho(post.slides[i]);
  const s = original;
  const gerada = p.fotos?.[`lamina:${i}`];
  const formaMeio = desenhoDaForma(post as { forma?: unknown });
  // Meme (forma aprovada): toda lâmina com foto é a situação em cima e a foto embaixo, qualquer que seja o molde.
  if (gerada && formaMeio.composicao === "meme" && w / h <= 1.3 && !decisoesArteLigadas()) return <LaminaMeme p={p} i={i} titulo={limpar(original.titulo)} texto={limpar(original.texto)} foto={gerada} />;
  if (gerada && (decisoesArteLigadas() || MOLDES_COM_FOTO.has(p.molde.tipo) || formaMeio.composicao)) return <MeioComFoto p={p} i={i} molde={p.molde} foto={gerada} />;
  const foto = p.molde.tipo === "foto" ? (p.fotos?.[p.molde.midia_id] ?? null) : null;
  // Foto pedida que não veio: o slide vira grifo no trecho combinado (ou no começo do texto).
  const molde: MoldeSlide = p.molde.tipo === "foto" && !foto ? { tipo: "grifo", trecho: p.molde.grifo || limpar(s.texto).split(" ").slice(0, 6).join(" ") } : p.molde;
  const L = laminaDoSlide(tema, molde, i, !!foto);
  const cx = caixasDoMeio(g, molde, s, corpoDaCausa(post.slides, i)) as Record<string, CaixaTexto>;
  const topo = (
    <div style={col({ gap: 18 * u })}>
      <Autor p={p} cor={L.tinta} corSec={L.muted} tamanho={0.75} naPrimaria={L.forte} />
    </div>
  );
  const base = <Progresso p={p} i={i} total={total} cor={L.tinta} trilho={L.trilho} barra={L.barra} fundo={L.bg} />;
  // R18: a letra do título e a do texto, coerentes com as lâminas parecidas do post (letraDoPost).
  const noPost = (c: CaixaTexto, campo: "titulo" | "texto") => Math.min(fonte(c), letraDoPost(p, molde, campo, g));
  // R19 (A1): a frase grande do grifo sai na fonte do título da marca (antes a do corpo); a medida do corpo (lc 0,5) encolhe pela largura dessa fonte.
  const lcFrase = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
  const textoApoio = (c: CaixaTexto, cor = L.muted, fs = fonte(c)) => (c.texto ? <Linhas texto={s.texto} fs={fs} cor={cor} lh={c.lh} /> : null);

  let meio: ReactNode;
  switch (molde.tipo) {
    case "numero": {
      meio = (
        <div style={col({ gap: 26 * u })}>
          {cx.entrada.texto ? <Frases texto={cx.entrada.texto} fs={fonte(cx.entrada)} lh={cx.entrada.lh} cor={L.tinta} /> : null}
          <NumeroGigante texto={cx.destaque.texto} fs={fonte(cx.destaque)} cor={L.acento} />
          {cx.forte.texto && limpar(cx.forte.texto) !== limpar(cx.destaque.texto) ? (
            <TituloCreator texto={cx.forte.texto} fs={fonte(cx.forte)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.forte.lh} {...grifoDa(p, L.bg)} />
          ) : null}
          <Filete cor={L.forte ? L.marca : tema.primaria} u={u} />
          {textoApoio(cx.texto)}
        </div>
      );
      break;
    }
    case "passo": {
      const lado = 132 * u;
      meio = (
        <div style={col({ gap: 30 * u })}>
          <div style={row({ alignItems: "center", gap: 30 * u })}>
            <div style={{ display: "flex", fontFamily: "Titulo", fontSize: 200 * u, lineHeight: 0.82, color: L.acento, letterSpacing: -8 * u }}>{String(molde.numero)}</div>
            <div style={row({ width: lado, height: lado, borderRadius: 9999, background: L.selo, alignItems: "center", justifyContent: "center" })}>
              <Icone icone={molde.icone ?? "check"} lado={lado * 0.5} cor={L.naSelo} />
            </div>
          </div>
          {cx.titulo.texto ? <TituloCreator texto={primeiraMaiuscula(cx.titulo.texto)} fs={fonte(cx.titulo)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.titulo.lh} {...grifoDa(p, L.bg)} /> : null}
          {textoApoio(cx.texto)}
          {/* Seta para o próximo passo: linha e cápsula com a seta, como na capa da NOZ. */}
          {i === total - 1 ? null : <div style={row({ alignItems: "center", width: "100%" })}>
            <div style={{ flex: 1, height: 3 * u, background: withAlpha(L.tinta, 0.35) }} />
            <div style={row({ width: 132 * u, height: 68 * u, borderRadius: 999, border: `${3 * u}px solid ${L.tinta}`, alignItems: "center", justifyContent: "center" })}>
              <Icone icone="seta" lado={40 * u} cor={L.tinta} />
            </div>
          </div>}
        </div>
      );
      break;
    }
    case "checklist": {
      const itens = Object.keys(cx).filter((k) => k.startsWith("item")).map((k) => cx[k]);
      const fsItem = Math.min(...itens.map(fonte));
      const caixa = 58 * u;
      meio = (
        <div style={col({ gap: 36 * u })}>
          {cx.titulo.texto ? <TituloCreator texto={cx.titulo.texto} destaque={post.destaque} fs={fonte(cx.titulo)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.titulo.lh} {...grifoDa(p, L.bg)} /> : null}
          <div style={col({ gap: 22 * u })}>
            {itens.slice(0, 6).map((it, k) => (
              <div key={k} style={row({ alignItems: "center", gap: 28 * u })}>
                <div style={row({ width: caixa, height: caixa, flexShrink: 0, borderRadius: 14 * u, border: `${5 * u}px solid ${L.acento}`, alignItems: "center", justifyContent: "center" })}>
                  <Icone icone="check" lado={caixa * 0.62} cor={L.acento} />
                </div>
                <div style={{ display: "flex", flex: 1, fontFamily: "Corpo", fontWeight: 700, fontSize: fsItem, lineHeight: it.lh, color: L.tinta }}>{semQuebra(it.texto)}</div>
              </div>
            ))}
          </div>
        </div>
      );
      break;
    }
    case "comparacao": {
      const lado = (c: CaixaTexto, rotulo: string, depois: boolean) => (
        <div style={col({ gap: 16 * u, padding: `${36 * u}px ${48 * u}px`, borderRadius: 28 * u, background: depois ? L.selo : withAlpha(L.tinta, 0.07) })}>
          <div style={{ display: "flex", fontFamily: "Corpo", fontWeight: 700, fontSize: 24 * u, letterSpacing: 3 * u, color: depois ? L.naSelo : L.muted }}>{rotulo}</div>
          <div style={{ display: "flex", fontFamily: "Titulo", fontSize: fonte(c), lineHeight: c.lh, color: depois ? L.naSelo : L.muted, letterSpacing: -fonte(c) * 0.02 }}>{semQuebra(primeiraMaiuscula(c.texto))}</div>
        </div>
      );
      meio = (
        <div style={col({ gap: 30 * u })}>
          {cx.titulo.texto ? <TituloCreator texto={cx.titulo.texto} fs={fonte(cx.titulo)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.titulo.lh} {...grifoDa(p, L.bg)} /> : null}
          <div style={col({ gap: 0, position: "relative" })}>
            {lado(cx.antes, "ANTES", false)}
            {/* R18 (nota do Bruno, seta cortada): a faixa da seta é tão alta quanto o círculo, sem margem negativa; antes o círculo
                entrava por baixo da caixa "Depois" e a metade de baixo sumia. */}
            <div style={row({ justifyContent: "center", alignItems: "center", height: 76 * u + 24 * u })}>
              <div style={row({ width: 76 * u, height: 76 * u, borderRadius: 9999, background: L.bg, border: `${4 * u}px solid ${L.selo}`, alignItems: "center", justifyContent: "center", transform: "rotate(90deg)" })}>
                <Icone icone="seta" lado={36 * u} cor={L.selo} />
              </div>
            </div>
            {lado(cx.depois, "DEPOIS", true)}
          </div>
        </div>
      );
      break;
    }
    case "grifo": {
      meio = (
        <div style={col({ gap: 30 * u })}>
          {cx.titulo.texto ? <Frases texto={cx.titulo.texto} fs={noPost(cx.titulo, "titulo")} lh={cx.titulo.lh} cor={L.tinta} peso={700} /> : null}
          {cx.texto.texto ? <TituloCreator texto={cx.texto.texto} destaque={grifoCobreTudo(molde.trecho, cx.texto.texto) ? null : molde.trecho} fs={noPost(cx.texto, "texto") * Math.min(1, cx.texto.lc / lcFrase)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={1.2} {...grifoDa(p, L.bg)} /> : null}
        </div>
      );
      break;
    }
    case "foto": {
      const f = faixaDaFoto(p, 0.5);
      return (
        <Papel p={p} style={depoisDaFoto(p, f)}>
          <FotoFaixa p={p} foto={foto!} w={f.w} h={f.h} />
          <div style={col({ gap: 22 * u })}>
            {cx.titulo.texto ? <TituloCreator texto={cx.titulo.texto} destaque={molde.grifo} fs={fonte(cx.titulo)} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.titulo.lh} {...grifoDa(p, L.bg)} /> : null}
            {textoApoio(cx.texto)}
          </div>
          {base}
        </Papel>
      );
    }
    default: {
      meio = (
        <div style={col({ gap: 30 * u })}>
          {cx.titulo.texto ? <TituloCreator texto={cx.titulo.texto} fs={noPost(cx.titulo, "titulo")} cor={primariaNaArte() ? primariaLegivel(tema.primaria, L.bg, L.tinta) : L.tinta} marca={L.marca} lh={cx.titulo.lh} {...grifoDa(p, L.bg)} /> : null}
          {cx.titulo.texto && cx.texto.texto ? <Filete cor={L.forte ? L.marca : tema.primaria} u={u} /> : null}
          {textoApoio(cx.texto, L.muted, noPost(cx.texto, "texto"))}
        </div>
      );
    }
  }
  return (
    <Moldura p={p} bg={L.bg}>
      {L.forte ? null : <FaixaTopo p={p} largura={w} />}
      {topo}
      {meio}
      {base}
    </Moldura>
  );
}

// ---------------------------------------------------------------- lista e checklist

function Lista(p: ArteProps & { check?: boolean }) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const paisagem = w / h > 1.3;
  const [cab, ...itens] = post.slides;
  const titulo = limpar(tituloDaCapa(post, cab?.titulo));
  const lista = itens.slice(0, 6);
  // R15C: a capa da lista (imagem sempre na capa) numa faixa em cima, quando a lista cabe com ela (até 4 itens).
  const fotoCheia = decisoesArteLigadas() && !!p.foto;
  const f = !fotoCheia && p.foto && listaAceitaFoto(post) ? faixaDaFoto(p, 0.32) : null;
  const tinta = fotoCheia ? "#ffffff" : tema.tintaNoPapel;
  const apoio = fotoCheia ? "#ffffff" : tema.mutedNoPapel;
  const acento = fotoCheia ? ensureContrast(tema.primaria, "#5c5c5c", 4.5) : tema.primariaNoPapel;
  const larguraItem = paisagem ? (w - 120 * u - (f?.paisagem ? f.w : 0)) / (f?.paisagem ? 1 : 2) - 24 * u : w - 168 * u;
  const fsItem = Math.min(44 * u, ...lista.map((it) => caber(it.titulo, larguraItem - 110 * u, 110 * u, 44 * u, PISO_CORPO * u, 1.15, 0.52)));
  const fsTitulo = caber(titulo, (f?.paisagem ? w - f.w - 120 * u : w - 168 * u), h * (fotoCheia ? .26 : paisagem ? 0.24 : f ? 0.16 : 0.22), (fotoCheia ? 112 : 92) * u, (fotoCheia ? 56 : 40) * u, 1.0);
  return (
    <Moldura p={p} bg={fotoCheia ? tema.escuro : tema.papel} style={depoisDaFoto(p, f)}>
      {fotoCheia ? <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
        <img src={p.foto!} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: posicaoDaFoto(p, w, h) }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, backgroundImage: decisoesBrunoR21Ligada() ? veuDaFotoR21(p, p.slide, 170 * u, h - 130 * u) : gradienteFotoR20(h, 170 * u, h - 130 * u) }} />
      </div> : <FaixaTopo p={p} largura={w} />}
      {f && p.foto ? <FotoFaixa p={p} foto={p.foto} w={f.w} h={f.h} /> : null}
      <div style={col({ gap: 24 * u })}>
        <Autor p={p} cor={tinta} corSec={apoio} tamanho={0.75} />
        <TituloCreator texto={titulo} destaque={post.destaque} fs={fsTitulo} cor={fotoCheia ? tinta : tema.tituloNoPapel ?? tema.tintaNoPapel} marca={fotoCheia ? tema.primaria : tema.marcaTexto} lh={1.0} {...grifoDa(p, fotoCheia ? "#5c5c5c" : tema.papel)} />
      </div>
      <div style={row({ flexWrap: "wrap", gap: `${(paisagem ? 16 : 24) * u}px ${48 * u}px` })}>
        {lista.map((it, k) => (
          <div key={k} style={row({ alignItems: "center", gap: 26 * u, width: larguraItem })}>
            {p.check ? (
              <div style={row({ width: 60 * u, height: 60 * u, flexShrink: 0, borderRadius: 14 * u, border: `${5 * u}px solid ${acento}`, alignItems: "center", justifyContent: "center" })}>
                <div style={{ width: 16 * u, height: 28 * u, borderRight: `${6 * u}px solid ${acento}`, borderBottom: `${6 * u}px solid ${acento}`, transform: "rotate(45deg)", marginTop: -8 * u }} />
              </div>
            ) : (
              <div style={row({ width: 64 * u, height: 64 * u, flexShrink: 0, borderRadius: 9999, background: tema.primaria, color: tema.naPrimaria, alignItems: "center", justifyContent: "center", fontFamily: "Titulo", fontSize: 32 * u })}>{k + 1}</div>
            )}
            <div style={col({ gap: 4 * u, flex: 1 })}>
              <div style={{ fontFamily: fotoCheia ? "Titulo" : "Corpo", fontWeight: 700, fontSize: fsItem, lineHeight: 1.15, color: tinta }}>{limpar(it.titulo)}</div>
              {it.texto ? <Frases texto={it.texto} fs={Math.max(PISO_CORPO * u, fsItem * 0.7)} lh={1.3} cor={apoio} /> : null}
            </div>
          </div>
        ))}
      </div>
      <div style={row({ justifyContent: "space-between", fontFamily: "Corpo", fontWeight: 700, fontSize: 24 * u, letterSpacing: 2 * u, color: apoio })}>
        <div>{handleDe(p.brand, post)}</div>
        <div>SALVE PARA CONSULTAR</div>
      </div>
    </Moldura>
  );
}

// ---------------------------------------------------------------- citação

/**
 * A imagem única com foto ocupa o quadro (foto atrás do texto, o véu só embaixo) quando a forma aprovada do post é "frase sobre foto" ou a identidade
 * da marca é de foto atrás; na paisagem, a faixa de sempre. R19 (A3, contabilidade no B1: "talvez uma foto no fundo e o texto um pouco maior").
 */
function fotoAtrasNaImagemUnica(p: ArteProps): boolean {
  if (!p.foto || (p.w / p.h > 1.3 && !decisoesArteLigadas())) return false;
  if (decisoesArteLigadas()) return true;
  const forma = desenhoDaForma(p.post as { forma?: unknown });
  return forma.composicao === "foto_atras" || forma.composicao === "foto_centro" || visualDaMarca(p.brand).composicao === "foto_atras";
}

function Citacao(p: ArteProps) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const s = post.slides[0];
  // R19 (A3): o título do slide é a manchete (o gancho, em letra grande) e só é crédito (pequeno) quando é nome de pessoa ou da marca.
  const citacao = citacaoDaImagem(s, post.gancho, p.brand.nome);
  const credito = citacaoComFonte(post, p.brand.paragrafos) ? citacao.credito : null;
  const frase = apoioDaCapa(post, citacao.frase);
  const manchete = ganchoDaCapa(post) ? limpar(post.gancho) : citacao.manchete;
  const id = visualDaMarca(p.brand);
  const lcT = 0.54 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
  if (fotoAtrasNaImagemUnica(p)) {
    return <CapaFotoAtras p={p} titulo={manchete ?? frase} sub={manchete ? frase : (credito ?? "")} total={1} centro={id.alinhamento === "centro"} lcT={lcT} semProgresso tamanhoTitulo={manchete ? { max: 120, min: 56 } : { max: 124, min: 60 }} />;
  }
  const f = p.foto ? faixaDaFoto(p, 0.42) : null;
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const grande = manchete ?? frase;
  const fs = caber(grande, areaW, f ? (f.paisagem ? h * 0.46 : h * (manchete ? 0.24 : 0.3)) : h * (manchete ? 0.3 : 0.5), (f ? 84 : 100) * u, (manchete ? 56 : PISO_CORPO) * u, manchete ? 1.0 : 1.1, manchete ? lcT : undefined);
  const fsApoio = manchete ? caber(frase, areaW, h * (f ? 0.14 : 0.2), 48 * u, PISO_CORPO * u, 1.3, 0.5) : 0;
  return (
    <Papel p={p} style={depoisDaFoto(p, f)}>
      {f && p.foto ? <FotoFaixa p={p} foto={p.foto} w={f.w} h={f.h} /> : null}
      {citacaoComFonte(post, p.brand.paragrafos) ? <div style={{ fontFamily: "Titulo", fontSize: (f ? 140 : 220) * u, lineHeight: 0.7, height: (f ? 60 : 100) * u, color: tema.primariaNoPapel }}>“</div> : null}
      <div style={col({ gap: 26 * u, maxWidth: areaW })}>
        <TituloCreator texto={grande} destaque={post.destaque} fs={fs} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} lh={manchete ? 1.0 : 1.1} {...grifoDa(p, tema.papel)} />
        {manchete ? <Frases texto={frase} fs={fsApoio} lh={1.3} cor={tema.mutedNoPapel} /> : null}
        {credito ? (
          <div style={row({ alignItems: "center", gap: 18 * u })}>
            <div style={{ width: 60 * u, height: 6 * u, background: tema.primaria }} />
            <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 30 * u, color: tema.tintaNoPapel }}>{credito}</div>
          </div>
        ) : null}
      </div>
      <Autor p={p} cor={tema.tintaNoPapel} corSec={tema.mutedNoPapel} tamanho={0.8} />
    </Papel>
  );
}

// ---------------------------------------------------------------- dado de impacto

function DadoImpacto(p: ArteProps) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const s = post.slides[0];
  const escolhido = ganchoDaCapa(post);
  const numero = limpar(escolhido ?? s.titulo ?? "");
  const texto = limpar(escolhido ? [s.titulo, s.texto].filter(t => t && t !== escolhido).join(" — ") : s.texto || post.gancho);
  // R19 (A3): com a forma "frase sobre foto" ou a identidade de foto atrás, o número grande fica sobre a foto inteira, como a capa.
  if (numero && fotoAtrasNaImagemUnica(p)) {
    const lcNum = 0.56 * escalaDeLargura(familiaDoTitulo(p.brand.fontes?.titulo ?? "Inter", "", p.brand.identidade));
    return <CapaFotoAtras p={p} titulo={numero} sub={texto} total={1} centro={visualDaMarca(p.brand).alinhamento === "centro"} lcT={lcNum} semProgresso tamanhoTitulo={escolhido ? { max: 124, min: 56 } : { max: 300, min: 96 }} />;
  }
  const f = p.foto ? faixaDaFoto(p, 0.4) : null;
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const fsNum = caber(numero, areaW, h * (f ? 0.22 : 0.36), (escolhido ? 124 : f ? 300 : 380) * u, (escolhido ? 56 : 96) * u, 1, 0.56);
  const fsTexto = caber(texto, areaW, h * (f ? 0.14 : 0.2), 48 * u, PISO_CORPO * u, 1.3, 0.5);
  return (
    <Papel p={p} style={depoisDaFoto(p, f)}>
      {f && p.foto ? <FotoFaixa p={p} foto={p.foto} w={f.w} h={f.h} /> : null}
      <div style={row({ alignItems: "center", gap: 14 * u })}>
        <div style={{ width: 16 * u, height: 16 * u, borderRadius: 99, background: tema.primaria }} />
        <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 28 * u, letterSpacing: 4 * u, color: tema.mutedNoPapel }}>EM NÚMEROS</div>
      </div>
      <div style={col({ gap: 20 * u, maxWidth: areaW })}>
        <div style={{ fontFamily: "Titulo", fontSize: fsNum, lineHeight: 0.9, color: tema.primariaNoPapel, letterSpacing: -fsNum * 0.04 }}>{numero}</div>
        <Frases texto={texto} fs={fsTexto} lh={1.3} cor={tema.tintaNoPapel} />
      </div>
      <Autor p={p} cor={tema.tintaNoPapel} corSec={tema.mutedNoPapel} tamanho={0.8} />
    </Papel>
  );
}

// ---------------------------------------------------------------- print estilo post de X

function PrintX(p: ArteProps) {
  const { tema, post, w, h, brand } = p;
  const g = geometria(w, h);
  const u = g.u;
  const q = quemAssina(p);
  const nome = q.pessoa ? q.nome : limpar(brand.nome);
  const handle = q.pessoa ? q.arroba : arrobaDoPrint(brand);
  const principal = ganchoDaCapa(post);
  const textoPrint = principal ? [principal, post.slides[0]?.texto].filter((t, i, ts) => t && ts.indexOf(t) === i).join("\n\n") : post.slides[0]?.texto || post.gancho;
  const cx = caixasDoPrint(g, textoPrint, nome, handle);
  const fs = fonteDaCaixa(cx.texto);
  const e = cx.e;
  // Nome numa linha na maior fonte que couber; se nem a mínima couber, a mínima em até 2 linhas (igual ao editor).
  const cab = fontesDoCabecalho(nome, handle, cx.nome.largura, 104 * e);
  const fsNome = cab.nome;
  const fsHandle = cab.arroba;
  return (
    // Fundo liso na cor da marca (ou a foto): o cartão é o único elemento, sem formas soltas atrás dele.
    <Moldura p={p} bg={p.foto ? tema.escuro : tema.primaria} style={{ alignItems: "center", justifyContent: "center" }}>
      {p.foto ? (
        // O cartão é branco com texto escuro: a foto fica inteira, só um pouco mais escura para o cartão saltar.
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: w, height: h }}>
          <img src={p.foto} alt="" style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", objectPosition: posicaoDaFoto(p, w, h) }} />
          <div style={{ position: "absolute", left: 0, top: 0, width: w, height: h, background: withAlpha(tema.escuro, 0.18) }} />
        </div>
      ) : null}
      <div
        style={col({
          width: cx.cartaoW,
          background: "#ffffff",
          borderRadius: 40 * e,
          padding: 60 * e,
          gap: 36 * e,
          boxShadow: `0 ${24 * u}px ${60 * u}px rgba(0,0,0,0.18)`,
        })}
      >
        <div style={row({ alignItems: "center", gap: 24 * e })}>
          <div style={row({ width: 104 * e, height: 104 * e, flexShrink: 0, borderRadius: 9999, background: p.logo ? "#ffffff" : tema.primaria, border: `${3 * e}px solid #e7e7e7`, alignItems: "center", justifyContent: "center", overflow: "hidden" })}>
            {q.foto ? (
              <img src={q.foto} alt="" style={{ width: 104 * e, height: 104 * e, objectFit: "cover" }} />
            ) : !q.pessoa && p.logo ? (
              <img src={p.logo} alt="" style={{ width: 72 * e, height: 72 * e, objectFit: "contain" }} />
            ) : (
              <div style={{ fontFamily: "Titulo", fontSize: 50 * e, color: tema.naPrimaria }}>{nome.charAt(0)}</div>
            )}
          </div>
          <div style={col({ gap: 4 * e, width: cx.nome.largura })}>
            <div style={{ display: "block", fontFamily: "Corpo", fontWeight: 700, fontSize: fsNome, lineHeight: cx.nome.lh, color: "#0f1419", lineClamp: 2, overflow: "hidden" }}>{nome}</div>
            {handle ? <div style={{ display: "block", fontFamily: "Corpo", fontSize: fsHandle, color: "#536471", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{handle}</div> : null}
          </div>
        </div>
        <TituloCreator texto={cx.texto.texto} destaque={post.destaque} fs={fs} cor="#0f1419" marca={tema.marcaTexto} lh={cx.texto.lh} fonte="Corpo" />
        {dominioVisivel(brand) ? <div style={{ fontFamily: "Corpo", fontSize: 28 * e, color: "#536471" }}>{brand.dominio}</div> : null}
      </div>
    </Moldura>
  );
}

// ---------------------------------------------------------------- bastidor do founder

function Bastidor(p: ArteProps) {
  const { tema, post, w, h } = p;
  const u = Math.min(w, h) / 1080;
  const s = post.slides[0];
  const titulo = limpar(tituloDaCapa(post, s.titulo));
  const texto = limpar(apoioDaCapa(post, s.texto));
  const f = p.foto ? faixaDaFoto(p, 0.42) : null;
  const areaW = f?.paisagem ? w - f.w - 120 * u : w - 168 * u;
  const fs = caber(titulo, areaW, f ? h * 0.26 : h * 0.42, 108 * u, 44 * u, 1.02);
  return (
    <Papel p={p} style={depoisDaFoto(p, f)}>
      {f && p.foto ? <FotoFaixa p={p} foto={p.foto} w={f.w} h={f.h} /> : null}
      <div style={row({ alignItems: "center", gap: 16 * u })}>
        <div style={{ fontFamily: "Corpo", fontWeight: 700, fontSize: 24 * u, letterSpacing: 5 * u, color: tema.primariaNoPapel }}>BASTIDORES</div>
        <div style={{ width: 120 * u, height: 3 * u, background: tema.primariaNoPapel }} />
      </div>
      <div style={col({ gap: 24 * u, maxWidth: areaW })}>
        <TituloCreator texto={titulo} destaque={post.destaque} fs={fs} cor={tema.tituloNoPapel ?? tema.tintaNoPapel} marca={tema.marcaTexto} lh={1.02} {...grifoDa(p, tema.papel)} />
        {texto ? <Frases texto={texto} fs={caber(texto, areaW, h * 0.18, 40 * u, PISO_CORPO * u, 1.38, 0.5)} lh={1.38} cor={tema.mutedNoPapel} /> : null}
      </div>
      <Autor p={p} cor={tema.tintaNoPapel} corSec={tema.mutedNoPapel} tamanho={0.8} />
    </Papel>
  );
}

// ---------------------------------------------------------------- antes e depois

/**
 * Manchete e itens de um lado do antes e depois. O rótulo repetido sai ("Antes: X" vira "X"); sem manchete, a
 * primeira frase do texto sobe para manchete; o resto vira itens, um por linha.
 */
export function ladoDoAntesDepois(lado: { titulo: string; texto: string }, rotulo: "antes" | "depois"): { manchete: string; itens: string[] } {
  let manchete = caixasDoAntesDepois(geometria(1080, 1350), lado, rotulo, false).manchete.texto;
  let itens = itensDoTexto(lado.texto.replace(new RegExp(`^\\s*${rotulo}\\b\\s*[:\\-–]\\s*`, "i"), "")).map(limpar).filter(Boolean);
  if (!manchete && itens.length) {
    if (itens.length === 1) {
      const frases = itens[0].split(/(?<=[.!?])\s+/);
      manchete = frases[0];
      itens = frases.slice(1).length ? [frases.slice(1).join(" ")] : [];
    } else [manchete, ...itens] = itens;
  }
  const cap = (t: string) => semQuebra(t.charAt(0).toUpperCase() + t.slice(1));
  return { manchete: cap(manchete), itens: itens.map(cap) };
}

function AntesDepois(p: ArteProps) {
  const gancho = ganchoDaCapa(p.post);
  if (!gancho) return <AntesDepoisCorpo {...p} />;
  // Reserva área própria: a manchete não cobre provas nem rebatiza os lados.
  const u = Math.min(p.w, p.h) / 1080;
  const topo = Math.round(p.h * 0.2);
  const fs = caber(limpar(gancho), p.w - 168 * u, topo - 48 * u, 88 * u, 40 * u, 1.05);
  return (
    <div style={col({ width: p.w, height: p.h, background: p.tema.papel })}>
      <div style={col({ height: topo, width: p.w, padding: `${24 * u}px ${84 * u}px`, justifyContent: "center" })}>
        <TituloCreator texto={limpar(gancho)} fs={fs} cor={p.tema.tituloNoPapel ?? p.tema.tintaNoPapel} marca={p.tema.marcaTexto} lh={1.05} />
      </div>
      <AntesDepoisCorpo {...p} h={p.h - topo} />
    </div>
  );
}

function AntesDepoisCorpo(p: ArteProps) {
  const { tema, post, w, h } = p;
  const g = geometria(w, h);
  const u = g.u;
  const lados: { rotulo: "antes" | "depois"; slide: { titulo: string; texto: string }; foto: string | null }[] = [
    { rotulo: "antes", slide: post.slides[0] ?? { titulo: "", texto: "" }, foto: p.fotos?.antes ?? null },
    { rotulo: "depois", slide: post.slides[1] ?? { titulo: "", texto: post.gancho }, foto: p.fotos?.depois ?? null },
  ];
  // Só com as duas fotos o molde vira foto contra foto; com uma só, uma metade ficaria sem prova.
  const comFotos = !!(lados[0].foto && lados[1].foto);
  const cinza = mix(tema.papel, "#000000", 0.07);
  const geo = caixasDoAntesDepois(g, lados[0].slide, "antes", comFotos);
  const { metadeW, metadeH, deitado } = geo;

  const metade = (l: (typeof lados)[number]) => {
    const depois = l.rotulo === "depois";
    const c = caixasDoAntesDepois(g, l.slide, l.rotulo, comFotos);
    const { manchete, itens } = ladoDoAntesDepois(l.slide, l.rotulo);
    const fsM = fonteDaCaixa({ ...c.manchete, texto: manchete });
    const fsT = fonteDaCaixa({ ...c.texto, texto: itens.join(" ") });
    const cor = comFotos ? "#ffffff" : depois ? tema.naPrimaria : tema.tintaNoPapel;
    const corApoio = comFotos ? "rgba(255,255,255,0.86)" : depois ? tema.mutedNaPrimaria : tema.mutedNoPapel;
    const selo = (
      <div style={row({ alignItems: "center" })}>
        <div style={{ display: "flex", padding: `${10 * u}px ${22 * u}px`, borderRadius: 999, background: comFotos ? (depois ? tema.primaria : "rgba(0,0,0,0.55)") : depois ? tema.naPrimaria : tema.tintaNoPapel, color: comFotos ? (depois ? tema.naPrimaria : "#ffffff") : depois ? tema.primaria : tema.papel, fontFamily: "Corpo", fontWeight: 700, fontSize: 24 * u, letterSpacing: 3 * u }}>
          {depois ? "DEPOIS" : "ANTES"}
        </div>
      </div>
    );
    const conteudo = (
      <div style={col({ gap: 18 * u })}>
        {selo}
        {manchete ? <div style={{ display: "flex", fontFamily: "Titulo", fontSize: fsM, lineHeight: c.manchete.lh, color: cor, letterSpacing: -fsM * 0.03 }}><Kern t={manchete} fs={fsM} /></div> : null}
        {itens.length ? (
          <div style={col({ gap: 10 * u })}>
            {itens.slice(0, 4).map((it, k) => (
              <div key={k} style={row({ alignItems: "flex-start", gap: 14 * u })}>
                {itens.length > 1 ? (
                  <div style={{ display: "flex", marginTop: fsT * 0.2 }}>
                    <Icone icone={depois ? "check" : "alerta"} lado={fsT * 0.95} cor={corApoio} />
                  </div>
                ) : null}
                <div style={{ display: "flex", flex: 1, fontFamily: "Corpo", fontSize: fsT, lineHeight: c.texto.lh, color: corApoio }}>{it}</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    );
    if (comFotos) {
      return (
        <div style={col({ width: metadeW, height: metadeH, position: "relative", justifyContent: "flex-end", padding: 60 * u, overflow: "hidden" })}>
          <img src={l.foto!} alt="" style={{ position: "absolute", left: 0, top: 0, width: metadeW, height: metadeH, objectFit: "cover" }} />
          <div style={{ position: "absolute", left: 0, top: 0, width: metadeW, height: metadeH, backgroundImage: "linear-gradient(to bottom, rgba(0,0,0,0) 35%, rgba(0,0,0,0.78) 100%)" }} />
          {conteudo}
        </div>
      );
    }
    return (
      <div style={col({ width: metadeW, height: metadeH, background: depois ? tema.primaria : cinza, padding: `${(deitado ? 60 : 64) * u}px ${76 * u}px`, justifyContent: "center" })}>
        {conteudo}
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: deitado ? "row" : "column", width: w, height: h, position: "relative" }}>
      {metade(lados[0])}
      {metade(lados[1])}
      <div
        style={row({
          position: "absolute",
          // Na divisa das metades: no meio quando lado a lado; na borda direita quando empilhadas (o texto fica livre).
          left: deitado ? w / 2 - 50 * u : w - 76 * u - 100 * u,
          top: h / 2 - 50 * u,
          width: 100 * u,
          height: 100 * u,
          borderRadius: 9999,
          background: tema.escuro,
          alignItems: "center",
          justifyContent: "center",
          transform: deitado ? "rotate(0deg)" : "rotate(90deg)",
        })}
      >
        <Icone icone="seta" lado={48 * u} cor="#ffffff" />
      </div>
      <div style={row({ position: "absolute", right: 60 * u, bottom: 48 * u, alignItems: "center" })}>
        <Marca p={p} cor={comFotos ? "#ffffff" : tema.naPrimaria} fundoClaro={false} tamanho={0.9} />
      </div>
      <FaixaTopo p={p} largura={w} />
    </div>
  );
}

// ---------------------------------------------------------------- capa pelo viral de origem (Rodada 13)

/** Texto do plano: palavras em flex-wrap, com o destaque no estilo do viral e a legenda (fundo por linha). */
function TextoPlano({ t }: { t: ItemTexto }) {
  const texto = t.caixaAlta ? t.texto.toLocaleUpperCase("pt-BR") : t.texto;
  const titulo = t.fonte === "titulo";
  const gap = t.fs * (titulo ? 0.24 : 0.26);
  const palavras = palavrasMarcadas(texto, t.destaque?.trecho);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        width: t.w,
        justifyContent: t.alinhamento === "centro" ? "center" : "flex-start",
        columnGap: t.legenda ? 0 : gap,
        rowGap: t.fs * vaoDeLinha(t),
        fontFamily: titulo ? "Titulo" : "Corpo",
        fontWeight: t.peso >= 700 && !titulo ? 700 : titulo ? 800 : 400,
        fontSize: t.fs,
        lineHeight: t.lh,
        color: t.cor,
        letterSpacing: t.espacamento,
      }}
    >
      {palavras.map((w, i) => [
        w.quebra ? <div key={`q${i}`} style={{ display: "flex", width: "100%", height: 0 }} /> : null,
        <div key={i} style={estiloDaPalavra({ marcada: w.marcada, proxMarcada: !!palavras[i + 1]?.marcada && !palavras[i + 1]?.quebra, destaque: t.destaque, legenda: t.legenda, fs: t.fs, gap, tinta: t.cor })}>
          {palavraComKern(w.palavra, t.fs)}
        </div>,
      ])}
    </div>
  );
}

/** Cabeçalho do print: avatar (logo ou inicial), nome e @, como num post de verdade. */
function CabecalhoPrint({ p, w, lado, cor }: { p: ArteProps; w: number; lado: number; cor: string }) {
  const q = quemAssina(p);
  const nome = q.nome;
  const handle = q.pessoa ? q.arroba : arrobaDoPrint(p.brand);
  const cab = fontesDoCabecalho(nome, handle, w - lado - (lado * 24) / 104, lado);
  return (
    <div style={row({ alignItems: "center", gap: (lado * 24) / 104, width: w })}>
      <div style={row({ width: lado, height: lado, flexShrink: 0, borderRadius: 9999, background: p.logo ? "#ffffff" : p.tema.primaria, border: `${(lado * 3) / 104}px solid #e7e7e7`, alignItems: "center", justifyContent: "center", overflow: "hidden" })}>
        {q.foto ? <img src={q.foto} alt="" style={{ width: lado, height: lado, objectFit: "cover" }} /> : !q.pessoa && p.logo ? <img src={p.logo} alt="" style={{ width: lado * 0.7, height: lado * 0.7, objectFit: "contain" }} /> : <div style={{ fontFamily: "Titulo", fontSize: lado * 0.48, color: p.tema.naPrimaria }}>{nome.charAt(0).toUpperCase()}</div>}
      </div>
      <div style={col({ gap: lado * 0.04, width: w - lado - (lado * 24) / 104 })}>
        <div style={{ display: "block", fontFamily: "Corpo", fontWeight: 700, fontSize: cab.nome, lineHeight: 1.15, color: cor, lineClamp: 2, overflow: "hidden" }}>{nome}</div>
        {handle ? <div style={{ display: "block", fontFamily: "Corpo", fontSize: cab.arroba, color: "#536471", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{handle}</div> : null}
      </div>
    </div>
  );
}

/**
 * Juiz da amostra final da R15 (o print em 1ª pessoa saiu assinado pela marca): quem fala assina. Com `post.autor` (o
 * founder), o nome dele, o @ só quando é real (nunca inventado) e a foto quando veio; sem autor, a marca.
 */
export function quemAssina(p: Pick<ArteProps, "post" | "brand" | "fotos">): { pessoa: boolean; nome: string; arroba: string; foto: string | null } {
  const a = p.post.autor?.nome?.trim() ? p.post.autor : null;
  if (!a) return { pessoa: false, nome: limpar(p.brand.nome), arroba: "", foto: null };
  const arroba = a.arroba?.trim().replace(/^@+/, "") ?? "";
  return { pessoa: true, nome: limpar(a.nome), arroba: arroba ? `@${arroba}` : "", foto: a.foto ? (p.fotos?.autor ?? null) : null };
}

/** @ do print: o do X, o do Instagram, o do site ou um curto pelo nome (o mesmo do print de sempre). */
export function arrobaDoPrint(brand: BrandProfile): string {
  return brand.handles.x ?? brand.handles.instagram ?? (dominioVisivel(brand) ? "@" + brand.dominio.split(".")[0] : arrobaDoNomeCurta(brand.nome));
}

function ItemDoPlano({ p, it }: { p: ArteProps; it: ItemPlano }) {
  if (it.tipo === "texto") return <TextoPlano t={it} />;
  if (it.tipo === "filete") return <div style={{ width: it.w, height: it.h, borderRadius: 99, background: it.cor }} />;
  if (it.bloco === "autor") return <Autor p={p} cor={it.cor} corSec={it.corSecundaria} tamanho={it.tamanho} naPrimaria={it.naPrimaria} />;
  if (it.bloco === "cabecalho-print") return <CabecalhoPrint p={p} w={it.w} lado={it.h} cor={it.cor} />;
  return (
    <div style={{ display: "flex", width: it.w }}>
      <Progresso p={p} i={0} total={p.post.slides.length} cor={it.cor} trilho={withAlpha(it.cor, 0.22)} barra={it.corSecundaria} />
    </div>
  );
}

function GrupoDoPlano({ p, g }: { p: ArteProps; g: GrupoPlano }) {
  const itens = g.itens.map((it, k) => (
    <div key={k} style={{ display: "flex", marginTop: k ? it.antes : 0, flexShrink: 0, justifyContent: g.centrado ? "center" : "flex-start" }}>
      <ItemDoPlano p={p} it={it} />
    </div>
  ));
  return (
    <div style={col({ position: "absolute", left: g.x, top: g.topo, width: g.w, height: g.base - g.topo, justifyContent: g.ancora === "topo" ? "flex-start" : g.ancora === "base" ? "flex-end" : "center" })}>
      {g.cartao ? (
        <div style={col({ width: g.w, padding: g.cartao.pad, background: g.cartao.cor, borderRadius: g.cartao.raio, boxShadow: `0 ${18 * (g.w / 1000)}px ${48 * (g.w / 1000)}px rgba(0,0,0,0.16)` })}>{itens}</div>
      ) : (
        itens
      )}
    </div>
  );
}

/** A capa desenhada pelo plano do viral: fundo, foto, véu e os grupos ancorados. */
function CapaViral({ p, plano }: { p: ArteProps; plano: PlanoCapa }) {
  const f = plano.foto;
  return (
    <div style={{ display: "flex", position: "relative", width: p.w, height: p.h, overflow: "hidden", background: plano.cor }}>
      {f && p.foto ? <img src={p.foto} alt="" style={{ position: "absolute", left: f.x, top: f.y, width: f.w, height: f.h, objectFit: "cover", objectPosition: posicaoDaFoto(p, f.w, f.h) }} /> : null}
      {plano.veu ? <div style={{ position: "absolute", left: 0, top: 0, width: p.w, height: p.h, ...cssDoVeu(plano.veu) }} /> : null}
      {plano.faixaTopo ? <FaixaTopo p={p} largura={plano.faixaTopo} /> : null}
      {plano.grupos.map((g, k) => (
        <GrupoDoPlano key={k} p={p} g={g} />
      ))}
    </div>
  );
}

/** O plano da capa pelo viral para estas props (null: a capa de sempre). */
export function planoDaArte(p: ArteProps): PlanoCapa | null {
  if (p.template === "capa-gancho" && p.slide !== 0) return null;
  return planoDaCapaViral({ post: p.post, template: p.template, tema: p.tema, w: p.w, h: p.h, foto: !!p.foto, rosto: !!(p.foto && p.fotoInfo?.rosto), nome: p.brand.nome, fontesCitacao: p.brand.paragrafos, dominio: dominioVisivel(p.brand) });
}

// ---------------------------------------------------------------- roteador

/**
 * R16 (Bruno, amostra v2: "o gancho ruim porque a capa não tem imagem: a pessoa tem de arrastar para ver uma imagem"): a
 * capa do carrossel nunca sai só de texto quando o post tem foto. Sem a foto da capa (a escolhida, a gerada para a lâmina
 * 0, ou a gerada que a conferência recusou), a capa leva a da primeira lâmina do meio que tem foto (a cena do começo da
 * história). O fio de tweets ganha a imagem na geração (imagem/dna.ts, planoDoFio), não aqui: lá a mesma foto em dois
 * tweets leria como repetição.
 */
export function fotoDaCapa(p: Pick<ArteProps, "post" | "template" | "slide" | "foto" | "fotos">): string | null {
  if (p.foto) return p.foto;
  if (p.slide !== 0 || p.template !== "capa-gancho" || ehFio({ ...p.post, template: p.template })) return null;
  if (p.fotos?.["lamina:0"]) return null;
  const k = Object.keys(p.fotos ?? {})
    .map((c) => /^lamina:(\d+)$/.exec(c)?.[1])
    .filter((n): n is string => !!n)
    .map(Number)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)[0];
  return k === undefined ? null : p.fotos![`lamina:${k}`];
}

export function Arte(props: ArteProps) {
  // R21 (repertório visual, 21 a 23): o look do post sobre a identidade da marca (cor, logo e fonte do título não mudam).
  if (repertorioLigado() && props.post.estilo_lote) { const b = brandComEstilo(props.brand, props.post.estilo_lote); props = { ...props, brand: b, tema: temaDaMarca(b) }; }
  const projetado = comEnfaseR21(props.post, props.slide);
  if (projetado !== props.post) props = { ...props, post: projetado };
  const template = templateDaSequencia(props.template, props.post);
  if (template !== props.template) props = { ...props, template, post: { ...props.post, template } };
  const capa = fotoDaCapa(props);
  let p = capa && capa !== props.foto ? { ...props, foto: capa } : props;
  if (p.slide === 0 && ganchoDaCapa(p.post) && !["lista", "checklist", "antes-depois"].includes(p.template)) {
    // Projeção para os templates clássicos: os textos salvos permanecem congelados.
    const primeiro = p.post.slides[0];
    p = { ...p, post: { ...p.post, slides: [{ ...primeiro, titulo: p.post.gancho, texto: "", visual: undefined }, ...p.post.slides.slice(1)] } };
  }
  // Rodada 14: com o DNA do viral de origem, a arte segue a estrutura do viral com a identidade da marca, em toda
  // lâmina. Sem DNA (peça antiga, viral sem DNA, lista, checklist, antes e depois), o desenho de antes, intacto.
  const dna = dnaDoPost(p.post);
  if (dna) return <ArteDna p={p} dna={dna} />;
  if (decisoesBrunoR21Ligada() && (p.foto || p.fotos?.[`lamina:${p.slide}`]) && !p.post.fio) return <CapaGancho {...p} foto={p.foto ?? (p.slide === 0 ? p.fotos?.["lamina:0"] ?? null : null)} template="capa-gancho" post={{ ...p.post, template: "capa-gancho", ...(p.slide === 0 ? { slides: [{ ...p.post.slides[0], titulo: p.post.gancho, texto: "" }, ...p.post.slides.slice(1)] } : {}) }} />;
  const plano = planoDaArte(p);
  if (plano) return <CapaViral p={p} plano={plano} />;
  switch (p.template) {
    case "capa-gancho":
      return <CapaGancho {...p} />;
    case "lista":
      return <Lista {...p} />;
    case "checklist":
      return <Lista {...p} check />;
    case "citacao":
      return <Citacao {...p} />;
    case "dado-impacto":
      return <DadoImpacto {...p} />;
    case "print-x":
      return <PrintX {...p} />;
    case "bastidor":
      return <Bastidor {...p} />;
    case "antes-depois":
      return <AntesDepois {...p} />;
  }
}

/** Quantas imagens um post gera (carrossel = uma por slide). */
export function totalDeImagens(template: TemplateId, post: PostGerado): number {
  template = templateDaSequencia(template, post);
  // O fio (R15) é um carrossel de prints: uma imagem por tweet.
  return template === "capa-gancho" || ehFio({ ...post, template }) ? Math.max(1, post.slides.length) : 1;
}
