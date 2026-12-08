// E-mails dos avisos da Rodada 8 (reunião de sexta, primeira hora, comentário no LinkedIn e perfis-alvo): assunto,
// HTML e texto puro, sem rede nem chave. Mesmo visual e mesmas regras do e-mail de domingo (tabelas, estilos inline,
// 600 px, fontes do sistema). Quem envia (servidor) monta os links e manda pelo Resend com List-Unsubscribe.
import { notaParcial, type ReuniaoSexta } from "@/lib/reuniao/sexta";
import { COR, escapar, FONTE, type EmailMontado } from "./pauta-domingo";

interface Bloco {
  /** Rótulo pequeno em cima (ex.: "O que funcionou"). */
  rotulo?: string;
  texto: string;
}

interface Layout {
  assunto: string;
  previa: string;
  titulo: string;
  abertura: string;
  blocos: Bloco[];
  /** Lista curta com marcador (ex.: o que espera aprovação). */
  lista?: { titulo: string; itens: { texto: string; href?: string }[] };
  botao: { href: string; rotulo: string };
  /** Por que a pessoa recebe este e-mail. */
  motivo: string;
  linkDescadastro: string;
  linkPreferencias: string;
}

function botao(href: string, rotulo: string): string {
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${COR.pauta}" style="border-radius:999px;">` +
    `<a href="${escapar(href)}" style="display:inline-block;padding:14px 26px;font-family:${FONTE};font-size:16px;font-weight:600;line-height:20px;color:${COR.branco};text-decoration:none;border-radius:999px;">${escapar(rotulo)}</a>` +
    `</td></tr></table>`
  );
}

/** Monta o e-mail a partir do layout comum. Exportado para os testes. */
export function montarLayout(l: Layout): EmailMontado {
  const blocos = l.blocos
    .map((b, i) =>
      `<tr><td style="padding:${i === 0 ? 16 : 12}px 32px 0;font-family:${FONTE};">` +
      (b.rotulo ? `<p style="margin:0 0 4px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.02em;color:${COR.tinta3};">${escapar(b.rotulo)}</p>` : "") +
      `<p style="margin:0;font-size:17px;line-height:25px;color:${COR.tinta};">${escapar(b.texto)}</p></td></tr>`)
    .join("");
  const lista = l.lista?.itens.length
    ? `<tr><td style="padding:20px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${COR.papel2}" style="border-radius:20px;padding:20px 24px;font-family:${FONTE};">` +
      `<p style="margin:0 0 8px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.02em;color:${COR.tinta2};">${escapar(l.lista.titulo)}</p>` +
      l.lista.itens.map((it) => `<p style="margin:0 0 6px;font-size:16px;line-height:23px;color:${COR.tinta};">· ${it.href ? `<a href="${escapar(it.href)}" style="color:${COR.tinta};text-decoration:underline;">${escapar(it.texto)}</a>` : escapar(it.texto)}</p>`).join("") +
      `</td></tr></table></td></tr>`
    : "";
  const html =
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapar(l.assunto)}</title></head>` +
    `<body style="margin:0;padding:0;background:${COR.papel};">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapar(l.previa)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COR.papel}"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">` +
    `<tr><td style="padding:0 8px 16px;font-family:${FONTE};font-size:20px;line-height:24px;font-weight:700;letter-spacing:-0.02em;color:${COR.tinta};">vozel.ai</td></tr>` +
    `<tr><td bgcolor="${COR.branco}" style="border-radius:24px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">` +
    `<tr><td style="padding:32px 32px 0;font-family:${FONTE};">` +
    `<h1 style="margin:0 0 12px;font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.02em;color:${COR.tinta};">${escapar(l.titulo)}</h1>` +
    `<p style="margin:0;font-size:16px;line-height:24px;color:${COR.tinta2};">${escapar(l.abertura)}</p></td></tr>` +
    blocos + lista +
    `<tr><td style="padding:24px 32px 32px;">${botao(l.botao.href, l.botao.rotulo)}</td></tr>` +
    `</table></td></tr>` +
    `<tr><td style="padding:20px 8px 0;font-family:${FONTE};font-size:13px;line-height:20px;color:${COR.tinta3};">` +
    `${escapar(l.motivo)} ` +
    `<a href="${escapar(l.linkPreferencias)}" style="color:${COR.tinta2};text-decoration:underline;">Escolher os avisos</a> · ` +
    `<a href="${escapar(l.linkDescadastro)}" style="color:${COR.tinta2};text-decoration:underline;">Parar de receber este</a>` +
    `</td></tr></table></td></tr></table></body></html>`;
  const texto = [
    l.titulo,
    "",
    l.abertura,
    ...l.blocos.flatMap((b) => ["", ...(b.rotulo ? [b.rotulo] : []), b.texto]),
    ...(l.lista?.itens.length ? ["", l.lista.titulo, ...l.lista.itens.map((it) => (it.href ? `- ${it.texto.replace(/[.]$/, "")}: ${it.href}` : `- ${it.texto}`))] : []),
    "",
    `${l.botao.rotulo}: ${l.botao.href}`,
    "",
    l.motivo,
    `Escolher os avisos: ${l.linkPreferencias}`,
    `Parar de receber este: ${l.linkDescadastro}`,
  ].join("\n");
  return { assunto: l.assunto, previa: l.previa, html, texto };
}

export interface LinksAviso {
  linkDescadastro: string;
  linkPreferencias: string;
}

const saudacao = (nome: string | null | undefined) => (nome?.trim() ? `Oi, ${nome.trim().split(/\s+/)[0]}. ` : "");
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// ---------- Reunião de sexta ----------

export function montarEmailReuniao(r: ReuniaoSexta, e: LinksAviso & { nome?: string | null; marca: string; linkResultados: string; linkPauta: string; linkCaixa: string; linkRitmo?: string }): EmailMontado {
  if (r.tipo === "empurrao") return montarEmailEmpurrao(r, e);
  const aprovar = r.aprovar.map((a) => ({ texto: a.texto, href: a.aba === "caixa" ? e.linkCaixa : a.aba === "ajustes" ? (e.linkRitmo ?? e.linkPreferencias) : e.linkPauta }));
  return montarLayout({
    assunto: `${e.nome?.trim() ? `${e.nome.trim().split(/\s+/)[0]}, a s` : "A s"}ua semana em 3 frases`,
    previa: r.funcionou,
    titulo: "Sua semana em 3 frases",
    abertura: `${saudacao(e.nome)}O resumo da semana de ${e.marca.trim()}, com os números que a gente leu das suas redes.`,
    // As mesmas frases e a mesma nota de leitura parcial que a tela mostra (notaParcial, Rodada 8.2).
    blocos: [
      { rotulo: "O que funcionou", texto: r.funcionou },
      { rotulo: "Por quê", texto: r.porque },
      { rotulo: "O que muda na próxima pauta", texto: r.muda },
      ...((n) => (n ? [{ texto: n }] : []))(notaParcial(r)),
    ],
    lista: { titulo: "Precisa de você", itens: aprovar.length ? aprovar : [{ texto: "Nada esperando por você agora." }] },
    botao: { href: e.linkResultados, rotulo: "Ver os números" },
    motivo: "Você recebe a reunião de sexta porque tem uma conta vozel.ai.",
    linkDescadastro: e.linkDescadastro,
    linkPreferencias: e.linkPreferencias,
  });
}

/**
 * Semana sem post publicado, com peças prontas (decisão do Bruno em 01/10): em vez do placar vazio, quantas peças
 * esperam, uma frase sem cobrança e o caminho para aprovar. Nada de "você não publicou".
 */
function montarEmailEmpurrao(r: ReuniaoSexta, e: LinksAviso & { nome?: string | null; marca: string; linkPauta: string }): EmailMontado {
  const n = r.aprovar.find((a) => a.aba === "pauta")?.quantos ?? 0;
  const primeiro = e.nome?.trim() ? e.nome.trim().split(/\s+/)[0] : "";
  return montarLayout({
    assunto: `${primeiro ? `${primeiro}, ` : ""}${n === 1 ? "1 post pronto" : `${n} posts prontos`} para ${e.marca.trim()}`,
    previa: r.funcionou,
    titulo: n === 1 ? "Tem 1 post pronto" : `Tem ${n} posts prontos`,
    abertura: `${saudacao(e.nome)}${r.funcionou}`,
    blocos: [],
    botao: { href: e.linkPauta, rotulo: n === 1 ? "Ver o post pronto" : "Ver os posts prontos" },
    motivo: "Você recebe a reunião de sexta porque tem uma conta vozel.ai.",
    linkDescadastro: e.linkDescadastro,
    linkPreferencias: e.linkPreferencias,
  });
}

// ---------- Primeira hora ----------

export interface EntradaPrimeiraHora extends LinksAviso {
  nome?: string | null;
  gancho: string;
  rede: "instagram" | "linkedin";
  /** Minutos desde a publicação. */
  minutos: number;
  comentarios: number;
  /** Comentários que esperam o founder em Conversas. */
  aguardando: number;
  linkCaixa: string;
  linkPost: string | null;
}

export function montarEmailPrimeiraHora(e: EntradaPrimeiraHora): EmailMontado {
  const rede = e.rede === "linkedin" ? "LinkedIn" : "Instagram";
  const minutos = Math.max(1, Math.round(e.minutos));
  return montarLayout({
    assunto: `Seu post já tem ${plural(e.comentarios, "comentário", "comentários")}: responda na primeira hora`,
    previa: `“${e.gancho.trim()}” no ${rede}, ${plural(minutos, "minuto", "minutos")} depois de sair.`,
    titulo: "Seu post começou a conversar",
    abertura: `${saudacao(e.nome)}“${e.gancho.trim()}” saiu no ${rede} há ${plural(minutos, "minuto", "minutos")} e já tem ${plural(e.comentarios, "comentário", "comentários")}.`,
    blocos: [
      { texto: "Responder ainda na primeira hora mostra à rede que o post está gerando conversa, e quem comentou vê que tem alguém do outro lado." },
      ...(e.aguardando ? [{ texto: `${plural(e.aguardando, "comentário espera", "comentários esperam")} a sua resposta em Conversas, a maioria com um rascunho na sua voz.` }] : []),
    ],
    botao: { href: e.aguardando ? e.linkCaixa : (e.linkPost ?? e.linkCaixa), rotulo: e.aguardando ? "Responder agora" : "Abrir o post" },
    motivo: "Você recebe este aviso quando um post seu ganha comentários na primeira hora.",
    linkDescadastro: e.linkDescadastro,
    linkPreferencias: e.linkPreferencias,
  });
}

// ---------- Comentário novo no LinkedIn ----------

export interface EntradaComentariosLinkedin extends LinksAviso {
  nome?: string | null;
  gancho: string | null;
  novos: number;
  total: number;
  linkPost: string | null;
  /** Onde colar o comentário para ganhar um rascunho de resposta. */
  linkRascunho: string;
}

export function montarEmailComentariosLinkedin(e: EntradaComentariosLinkedin): EmailMontado {
  const post = e.gancho?.trim() ? `“${e.gancho.trim()}”` : "Seu post";
  return montarLayout({
    assunto: `${plural(e.novos, "comentário novo", "comentários novos")} no seu post do LinkedIn`,
    previa: `${post} tem ${plural(e.total, "comentário", "comentários")}. Responda pelo app do LinkedIn.`,
    titulo: "Tem gente comentando",
    abertura: `${saudacao(e.nome)}${post} ganhou ${plural(e.novos, "comentário novo", "comentários novos")} no LinkedIn (${plural(e.total, "comentário", "comentários")} no total).`,
    blocos: [
      { texto: "O LinkedIn não deixa a gente ler nem responder os comentários por você. Abra o post e responda pelo app." },
      { texto: "Quer ajuda com a resposta? Cole o comentário no vozel e receba um rascunho na sua voz." },
    ],
    botao: { href: e.linkPost ?? e.linkRascunho, rotulo: e.linkPost ? "Abrir o post no LinkedIn" : "Pedir um rascunho" },
    motivo: "Você recebe este aviso quando um post seu no LinkedIn ganha comentários.",
    linkDescadastro: e.linkDescadastro,
    linkPreferencias: e.linkPreferencias,
  });
}

// ---------- Perfis-alvo do LinkedIn ----------

export interface EntradaPerfisAlvo extends LinksAviso {
  nome?: string | null;
  perfis: { nome: string; url: string }[];
  linkRascunho: string;
}

/** Atividade recente de um perfil do LinkedIn (onde ficam os posts dele). */
export function atividadeRecente(url: string): string {
  return /\/recent-activity\//.test(url) ? url : `${url.replace(/[?#].*$/, "").replace(/\/+$/, "")}/recent-activity/all/`;
}

export function montarEmailPerfisAlvo(e: EntradaPerfisAlvo): EmailMontado {
  const nomes = e.perfis.map((p) => p.nome.trim());
  return montarLayout({
    assunto: `Hoje: comente em ${nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0]}`,
    previa: "Um comentário bom nos primeiros 30 minutos de um post vale mais que um post novo seu.",
    titulo: "Seus comentários de hoje",
    abertura: `${saudacao(e.nome)}Abra o perfil, escolha um post recente e cole o link e o texto dele no vozel. A gente devolve um rascunho de comentário na sua voz, com conteúdo de verdade, para você publicar à mão.`,
    blocos: [],
    lista: { titulo: "Perfis de hoje", itens: e.perfis.map((p) => ({ texto: p.nome.trim(), href: atividadeRecente(p.url) })) },
    botao: { href: e.linkRascunho, rotulo: "Escrever o comentário" },
    motivo: "Você recebe este lembrete porque escolheu perfis do LinkedIn para acompanhar.",
    linkDescadastro: e.linkDescadastro,
    linkPreferencias: e.linkPreferencias,
  });
}
