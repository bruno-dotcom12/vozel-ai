// E-mail da pauta de domingo: assunto, HTML e texto puro, sem rede nem chave. O cron (servidor) monta os links,
// chama `montarEmailDomingo` e envia pelo Resend com List-Unsubscribe. O HTML segue as regras de e-mail: tabelas,
// estilos inline, largura de 600 px, fontes do sistema e nada que dependa de CSS externo ou de script.
import type { Rede } from "@/lib/types";

export interface PostDoEmail {
  gancho: string;
  rede: Rede;
  /** Dia sugerido para postar (AAAA-MM-DD). */
  dia: string;
  /** URL absoluta da capa (PNG). Sem capa, o post entra com um quadro da cor do papel no lugar. */
  capaUrl?: string | null;
}

export interface EntradaEmailDomingo {
  /** Primeiro nome de quem recebe; sem ele, o e-mail não chama pelo nome. */
  nome?: string | null;
  marca: string;
  /** Cor de fundo da marca (#rrggbb), para o quadro dos posts sem capa. Sem ela, o quadro sai na cor do papel. */
  corMarca?: string | null;
  /** Segunda-feira da semana da pauta (AAAA-MM-DD). */
  semana: string;
  posts: PostDoEmail[];
  linkRevisar: string;
  /** Pergunta da semana (a primeira sem resposta da entrevista); sem ela, o bloco não aparece. */
  pergunta: { id: string; texto: string } | null;
  /** Abre "Sobre você" já na pergunta, com a gravação pronta. */
  linkResponder: string;
  linkDescadastro: string;
  /** Onde ligar, desligar e mudar o horário. */
  linkPreferencias: string;
}

export interface EmailMontado {
  assunto: string;
  /** Primeira linha que o leitor de e-mail mostra ao lado do assunto. */
  previa: string;
  html: string;
  texto: string;
}

/** Quantos posts o e-mail mostra; o resto fica no "e mais N" e no painel. */
export const POSTS_NO_EMAIL = 6;

const NOME_REDE: Record<Rede, string> = { instagram: "Instagram", linkedin: "LinkedIn", x: "X", facebook: "Facebook" };
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

// Cores da marca (as mesmas de globals.css), escritas por extenso: e-mail não lê variáveis de CSS.
export const COR = {
  papel: "#f7f6f2",
  papel2: "#ebe4d6",
  tinta: "#16130f",
  tinta2: "#3b352d",
  tinta3: "#6f675b",
  pauta: "#c8350e",
  linha: "#e3ddd2",
  branco: "#ffffff",
};
export const FONTE = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function data(iso: string): Date | null {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "seg 05/10". */
export function diaDoPost(iso: string): string {
  const d = data(iso);
  if (!d) return "";
  return `${DIAS[d.getDay()]} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** "5 de outubro". */
function diaPorExtenso(iso: string): string {
  const d = data(iso);
  return d ? `${d.getDate()} de ${MESES[d.getMonth()]}` : "";
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function montarEmailDomingo(e: EntradaEmailDomingo): EmailMontado {
  const nome = e.nome?.trim().split(/\s+/)[0] ?? "";
  const marca = e.marca.trim();
  const total = e.posts.length;
  const mostrados = e.posts.slice(0, POSTS_NO_EMAIL);
  const resto = total - mostrados.length;
  const semana = diaPorExtenso(e.semana);
  const pergunta = e.pergunta && e.pergunta.texto.trim() ? { ...e.pergunta, texto: e.pergunta.texto.trim() } : null;
  const fundoSemCapa = e.corMarca && /^#[0-9a-f]{6}$/i.test(e.corMarca) ? e.corMarca : COR.papel2;

  const assunto = `${nome ? `${nome}, s` : "S"}ua pauta da semana está pronta: ${plural(total, "post", "posts")} para ${marca}`;
  const previa = pergunta
    ? `Revise e aprove em poucos minutos. E a pergunta da semana: ${pergunta.texto}`
    : "Revise e aprove em poucos minutos. Os posts já têm capa e legenda.";
  const abertura = `${nome ? `Oi, ${nome}. ` : ""}Separamos ${plural(total, "post", "posts")} para ${marca}${semana ? `, para a semana de ${semana}` : ""}. Cada um já tem capa e legenda: é só revisar, aprovar e postar no dia marcado.`;

  return { assunto, previa, html: html(), texto: texto() };

  function html(): string {
    const botao = (href: string, rotulo: string, fundo: string) =>
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${fundo}" style="border-radius:999px;">` +
      `<a href="${escapar(href)}" style="display:inline-block;padding:14px 26px;font-family:${FONTE};font-size:16px;font-weight:600;line-height:20px;color:${COR.branco};text-decoration:none;border-radius:999px;">${escapar(rotulo)}</a>` +
      `</td></tr></table>`;

    const linhasPosts = mostrados
      .map((p, i) => {
        const quando = [diaDoPost(p.dia), NOME_REDE[p.rede] ?? p.rede].filter(Boolean).join(" · ");
        const borda = i === 0 ? "" : `border-top:1px solid ${COR.linha};`;
        return (
          `<tr><td style="${borda}padding:14px 0;">` +
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>` +
          `<td width="88" valign="top" style="padding-right:14px;">` +
          (p.capaUrl
            ? `<a href="${escapar(e.linkRevisar)}"><img src="${escapar(p.capaUrl)}" width="88" height="110" alt="Capa do post: ${escapar(p.gancho)}" style="display:block;width:88px;height:110px;border-radius:10px;object-fit:cover;background:${COR.papel2};border:0;"></a>`
            : `<div style="width:88px;height:110px;border-radius:10px;background:${fundoSemCapa};"></div>`) +
          `</td>` +
          `<td valign="top" style="font-family:${FONTE};">` +
          `<p style="margin:0 0 4px;font-size:13px;line-height:18px;color:${COR.tinta3};">${escapar(quando)}</p>` +
          `<p style="margin:0;font-size:16px;line-height:22px;font-weight:600;color:${COR.tinta};">${escapar(p.gancho)}</p>` +
          `</td></tr></table></td></tr>`
        );
      })
      .join("");

    const maisPosts = resto > 0 ? `<p style="margin:4px 0 0;font-family:${FONTE};font-size:14px;line-height:20px;color:${COR.tinta2};">E mais ${plural(resto, "post", "posts")} no painel.</p>` : "";

    const blocoPergunta = pergunta
      ? `<tr><td style="padding:8px 32px 32px;">` +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${COR.papel2}" style="border-radius:20px;padding:24px;font-family:${FONTE};">` +
        `<p style="margin:0 0 6px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:0.02em;color:${COR.tinta2};">A pergunta da semana</p>` +
        `<p style="margin:0 0 16px;font-size:20px;line-height:27px;font-weight:600;color:${COR.tinta};">${escapar(pergunta.texto)}</p>` +
        botao(e.linkResponder, "Responder com um áudio", COR.tinta) +
        `<p style="margin:12px 0 0;font-size:14px;line-height:20px;color:${COR.tinta2};">Leva um minuto. O que você contar vira assunto dos próximos posts, com as suas palavras.</p>` +
        `</td></tr></table></td></tr>`
      : "";

    return (
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapar(assunto)}</title></head>` +
      `<body style="margin:0;padding:0;background:${COR.papel};">` +
      // Prévia escondida: o leitor de e-mail mostra ao lado do assunto.
      `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapar(previa)}</div>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COR.papel}"><tr><td align="center" style="padding:24px 12px;">` +
      `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">` +
      `<tr><td style="padding:0 8px 16px;font-family:${FONTE};font-size:20px;line-height:24px;font-weight:700;letter-spacing:-0.02em;color:${COR.tinta};">vozel.ai</td></tr>` +
      `<tr><td bgcolor="${COR.branco}" style="border-radius:24px;">` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">` +
      `<tr><td style="padding:32px 32px 8px;font-family:${FONTE};">` +
      `<h1 style="margin:0 0 12px;font-size:28px;line-height:32px;font-weight:700;letter-spacing:-0.02em;color:${COR.tinta};">Sua semana está pronta</h1>` +
      `<p style="margin:0;font-size:16px;line-height:24px;color:${COR.tinta2};">${escapar(abertura)}</p>` +
      `</td></tr>` +
      // No celular, a lista de posts empurra o botão de baixo para fora da primeira tela: um aqui em cima também.
      `<tr><td style="padding:16px 32px 8px;">${botao(e.linkRevisar, "Revisar e aprovar", COR.pauta)}</td></tr>` +
      `<tr><td style="padding:8px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhasPosts}</table>${maisPosts}</td></tr>` +
      `<tr><td style="padding:20px 32px 32px;">${botao(e.linkRevisar, "Revisar e aprovar", COR.pauta)}</td></tr>` +
      blocoPergunta +
      `</table></td></tr>` +
      `<tr><td style="padding:20px 8px 0;font-family:${FONTE};font-size:13px;line-height:20px;color:${COR.tinta3};">` +
      `Você recebe este e-mail porque ligou a pauta de domingo na sua conta vozel.ai. ` +
      `<a href="${escapar(e.linkPreferencias)}" style="color:${COR.tinta2};text-decoration:underline;">Mudar o horário</a> · ` +
      `<a href="${escapar(e.linkDescadastro)}" style="color:${COR.tinta2};text-decoration:underline;">Parar de receber</a>` +
      `</td></tr>` +
      `</table></td></tr></table></body></html>`
    );
  }

  function texto(): string {
    const linhas = [
      "Sua semana está pronta",
      "",
      abertura,
      "",
      `Revisar e aprovar: ${e.linkRevisar}`,
      "",
      ...mostrados.map((p) => `- ${[diaDoPost(p.dia), NOME_REDE[p.rede] ?? p.rede].filter(Boolean).join(" · ")}: ${p.gancho}`),
      ...(resto > 0 ? [`- E mais ${plural(resto, "post", "posts")} no painel.`] : []),
      "",
      `Revisar e aprovar: ${e.linkRevisar}`,
    ];
    if (pergunta) {
      linhas.push(
        "",
        "A pergunta da semana",
        pergunta.texto,
        `Responder com um áudio: ${e.linkResponder}`,
        "Leva um minuto. O que você contar vira assunto dos próximos posts, com as suas palavras.",
      );
    }
    linhas.push(
      "",
      "Você recebe este e-mail porque ligou a pauta de domingo na sua conta vozel.ai.",
      `Mudar o horário: ${e.linkPreferencias}`,
      `Parar de receber: ${e.linkDescadastro}`,
    );
    return linhas.join("\n");
  }
}
