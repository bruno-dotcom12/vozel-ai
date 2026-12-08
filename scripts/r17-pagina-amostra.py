# Rodada 17: página da amostra para o Bruno avaliar, a partir de scripts/r16-pagina-amostra.py. Em cada post ele marca o
# balde (postaria, editaria, jogaria), a nota de 0 a 10 (opcional), uma frase, uma frase por lâmina (ou fala do roteiro,
# opcional) e a referência de design. "Baixar notas" gera o arquivo "notas-pagina-v1" (arquivoNotasSchema em
# src/lib/regras-motor/contrato.ts) que scripts/r17-propor-regras.ts lê para propor as regras do motor. Sem IA.
# A página mostra o que a da R16 mostrava: as artes, o texto, a legenda, o roteiro, a lâmina da causa, de onde veio o
# caso e o post que ele aprovou na mesma forma; a amostra anterior fica recolhida (--anterior), se houver pares.json.
#   python3 scripts/r17-pagina-amostra.py [--amostra data/qualidade/r17/amostra] [--anterior data/qualidade/r16/amostra]
#       [--referencias data/qualidade/r16/referencias-por-forma.json] [--saida <arquivo.html>] [--quem Bruno]
#   → <amostra>/amostra.html (as imagens saem com o caminho relativo ao HTML, onde quer que ele fique)
# R18: um post de escolhidos.json pode trazer "aviso" ({titulo, itens: [{texto}]}); a página o desenha num quadro dentro do post.
# Layout esperado da pasta da amostra (o mesmo de data/qualidade/r16/amostra): escolhidos.json, pautas/<nicho>.json e
# artes/<id do post>-s<n>.png. O "id do post" é o id de escolhidos.json: prefixo da rodada, "-" e 10 letras do sha1 de
# "<nicho>|<id na pauta>".
import argparse
import glob
import hashlib
import html
import json
import os
import re
import sys
from urllib.parse import quote

VERSAO = "notas-pagina-v1"
# O mesmo limite do contrato (LIMITE_FRASE_NOTA): o navegador já não deixa passar disso.
LIMITE_FRASE = 2000

esc = html.escape
sha = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]

FORMAS = {
    "cena_do_grupo_meme": "cena do grupo em meme",
    "frase_sobre_foto": "frase sobre foto",
    "serie_de_tweets_com_foto": "série de tweets com foto",
    "passo_a_passo_com_imagem": "passo a passo com imagem",
    "lista_de_identificacao": "lista de identificação",
    "curiosidade_com_dado": "curiosidade com dado",
    "emocao_em_serie": "emoção em série",
}


def ler(caminho, padrao=None):
    if not os.path.exists(caminho):
        return padrao
    with open(caminho, encoding="utf-8") as f:
        return json.load(f)


def slug_da_amostra(pasta):
    """O nome curto da rodada: 'data/qualidade/r17/amostra' vira 'r17'; qualquer outra pasta, o último pedaço."""
    partes = [p for p in pasta.replace("\\", "/").split("/") if p]
    if len(partes) > 1 and partes[-1] == "amostra":
        return partes[-2]
    return partes[-1] if partes else "amostra"


def titulo_da_pagina(slug):
    m = re.match(r"^r(\d+)", slug)
    return f"Amostra da Rodada {m.group(1)}" if m else f"Amostra {slug}"


def indice_de_posts(pasta):
    """Os posts e roteiros das pautas, pelo sha1 de '<nicho>|<id>' (o fim do id do post em escolhidos.json)."""
    idx = {}
    for f in sorted(glob.glob(os.path.join(glob.escape(pasta), "pautas", "*.json"))):
        d = ler(f, {})
        nicho = d.get("nicho")
        analise = d.get("analise") or {}
        for p in (analise.get("posts") or []) + (analise.get("roteiros") or []):
            idx[sha(f"{nicho}|{p['id']}")] = (nicho, p)
    return idx


def post_do_id(idx, post_id):
    return idx.get(post_id.rsplit("-", 1)[-1])


def tamanho_png(arquivo):
    """(largura, altura) lidas do cabeçalho do PNG, para o navegador reservar o espaço antes da imagem carregar."""
    try:
        with open(arquivo, "rb") as f:
            c = f.read(24)
        if c[:8] == b"\x89PNG\r\n\x1a\n" and c[12:16] == b"IHDR":
            return int.from_bytes(c[16:20], "big"), int.from_bytes(c[20:24], "big")
    except OSError:
        pass
    return None


def img_html(arquivo, pasta_html, alt):
    tam = tamanho_png(arquivo)
    medidas = f' width="{tam[0]}" height="{tam[1]}"' if tam else ""
    return f'<img loading="lazy" alt="{esc(alt, quote=True)}"{medidas} src="{url_relativa(arquivo, pasta_html)}">'


def url_relativa(arquivo, pasta_html):
    return quote(os.path.relpath(arquivo, pasta_html).replace(os.sep, "/"))


def artes_do_post(pasta, post_id):
    """As artes do post, na ordem das lâminas: [(n, arquivo)], com o n do nome (-s<n>.png)."""
    achados = []
    for f in glob.glob(os.path.join(glob.escape(pasta), "artes", glob.escape(post_id) + "-s*.png")):
        m = re.search(r"-s(\d+)\.png$", f)
        if m:
            achados.append((int(m.group(1)), f))
    return sorted(achados)


def campo_lamina(n, rotulo):
    return (
        f'<label class="campo-lamina"><span class="so-leitor">{esc(rotulo)} {n}</span>'
        f'<textarea data-lamina="{n}" rows="2" maxlength="{LIMITE_FRASE}" placeholder="{esc(rotulo)} {n} (opcional)"></textarea></label>'
    )


def artes_html(artes, pasta_html, com_campo):
    figuras = []
    for n, arquivo in artes:
        campo = campo_lamina(n, "Sobre a lâmina") if com_campo else ""
        figuras.append(f'<figure>{img_html(arquivo, pasta_html, f"Lâmina {n}")}<figcaption>Lâmina {n}</figcaption>{campo}</figure>')
    return f'<div class="artes">{"".join(figuras)}</div>'


def texto_do_post(p, com_campo):
    """O texto: as falas do roteiro ou o texto de cada lâmina; a legenda; de onde veio o caso. Com campo por lâmina
    quando o post não tem arte (com arte, o campo fica embaixo da imagem)."""
    saida = []
    if p.get("cenas"):
        itens = []
        for n, c in enumerate(p["cenas"], 1):
            campo = campo_lamina(n, "Sobre a fala") if com_campo else ""
            itens.append(f'<li>{esc(c.get("fala") or "")}<br><i>tela: {esc(c.get("tela") or "")}</i>{campo}</li>')
        saida.append(f'<p><b>Gancho:</b> {esc(p.get("gancho") or "")}</p><ol class="lam">{"".join(itens)}</ol>')
    elif p.get("slides"):
        itens = []
        for n, s in enumerate(p["slides"], 1):
            causa = '<span class="causa">a causa</span> ' if s.get("papel") == "causa" else ""
            titulo = "" if s.get("continua") else f'<b>{esc(s.get("titulo") or "")}</b> '
            corpo = esc(s.get("texto") or "").replace("\n", " / ")
            campo = campo_lamina(n, "Sobre a lâmina") if com_campo else ""
            itens.append(f"<li>{causa}{titulo}{corpo}{campo}</li>")
        saida.append(f'<ol class="lam">{"".join(itens)}</ol>')
    legenda = (p.get("legendas") or {}).get("instagram") or p.get("legenda") or ""
    saida.append(f'<p class="leg"><b>Legenda:</b><br>{esc(legenda).replace(chr(10), "<br>")}</p>')
    origem = p.get("origem_caso")
    if origem:
        saida.append(
            f'<p class="orig"><b>De onde veio o caso:</b> {esc(origem.get("memoria_id") or "")}: “{esc(origem.get("trecho") or "")}”</p>'
        )
    else:
        saida.append('<p class="orig"><b>De onde veio o caso:</b> nenhum caso da memória (cena do grupo ou fatos gerais)</p>')
    return "".join(saida)


def referencias_html(refs, forma, pasta_html):
    """O post que o Bruno aprovou da mesma forma (scripts/r16-referencias.py): primeiro os de 'postaria', até 2."""
    rs = sorted((refs.get(forma) or {}).get("referencias", []), key=lambda r: r.get("balde") != "postaria")
    rs = [r for r in rs if r.get("laminas")][:2]
    if not rs:
        return ""
    blocos = []
    for r in rs:
        imgs = "".join(img_html(l, pasta_html, "") for l in r["laminas"][:4])
        quem = f'Cartão {r.get("cartao")} (@{esc(r.get("perfil") or "")}, {esc(r.get("balde") or "")}): «{esc(r.get("frase_do_bruno") or "")}»'
        blocos.append(f'<div class="artes">{imgs}</div><p class="leg">{quem}</p>')
    return f'<details><summary>Ver o post que você aprovou nesta forma</summary>{"".join(blocos)}</details>'


def numeros_nota():
    return "".join(
        f'<label class="num"><input type="radio" name="nota" value="{i}"><span>{i}</span></label>' for i in range(11)
    )


def formulario():
    return f"""<form class="avaliacao" onsubmit="return false">
<fieldset class="balde"><legend>O que você faria com este post?</legend>
<label class="pilula postaria"><input type="radio" name="balde" value="postaria"><span>Postaria</span></label>
<label class="pilula editaria"><input type="radio" name="balde" value="editaria"><span>Editaria</span></label>
<label class="pilula jogaria"><input type="radio" name="balde" value="jogaria"><span>Jogaria fora</span></label>
</fieldset>
<fieldset class="nota"><legend>Nota de 0 a 10 <span class="opc">(opcional)</span></legend>
<div class="escala">{numeros_nota()}<button type="button" class="limpar" aria-label="Tirar a nota" style="visibility:hidden">Limpar</button></div>
</fieldset>
<label class="frase"><span>O que pesou? <span class="opc">Uma frase basta (opcional)</span></span>
<textarea name="frase" rows="2" maxlength="{LIMITE_FRASE}" placeholder="Diga o motivo: o que funcionou ou o que quebrou."></textarea></label>
<label class="estrela"><input type="checkbox" name="ref" value="on">
<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M12 3.6l2.6 5.3 5.8.9-4.2 4.1 1 5.8L12 16.9 6.8 19.7l1-5.8-4.2-4.1 5.8-.9L12 3.6z"/></svg>
<span>Referência de design <span class="opc">Marque se o visual serve de modelo</span></span></label>
</form>"""


def aviso_do_post(e):
    """O quadro de aviso do post (R18): o campo "aviso" de escolhidos.json ({titulo, itens: [{texto}]}), antes das artes.
    Sem o campo, sem itens ou com itens vazios, não desenha nada: o resto da página não muda."""
    aviso = e.get("aviso")
    if not isinstance(aviso, dict):
        return ""
    itens = []
    for i in aviso.get("itens") or []:
        texto = i if isinstance(i, str) else (i or {}).get("texto", "")
        if isinstance(texto, str) and texto.strip():
            itens.append(texto.strip())
    if not itens:
        return ""
    titulo = str(aviso.get("titulo") or "Atenção")
    lis = "".join(f"<li>{esc(t)}</li>" for t in itens)
    return f'<div class="aviso-do-post" role="note"><strong>{esc(titulo)}</strong><ul>{lis}</ul></div>\n'


def secao_do_post(vaga, e, nicho, p, ctx):
    post_id = e["id"]
    artes = artes_do_post(ctx["pasta"], post_id)
    forma = FORMAS.get(p.get("forma") or "", (p.get("forma") or "sem forma").replace("_", " "))
    formato = e.get("formato") or ("roteiro" if p.get("cenas") else "carrossel")
    etiquetas = ""
    if e.get("formato_antes"):
        etiquetas += f' <span class="tag">formato mudou: antes era {esc(e["formato_antes"])}</span>'
    if e.get("fio"):
        etiquetas += " <span class=\"tag\">fio de prints</span>"
    etiquetas += f' <span class="tag">{esc(forma)}</span>'
    corpo = artes_html(artes, ctx["pasta_html"], True) if artes else '<p class="leg"><em>sem arte (roteiro ou arte pendente)</em></p>'
    anterior = anterior_html(post_id, ctx)
    return f"""<section id="post-{vaga}" data-id="{esc(post_id, quote=True)}" data-vaga="{vaga}" data-nicho="{esc(nicho, quote=True)}" data-formato="{esc(formato, quote=True)}">
<h2>{vaga}. {esc(nicho)} · {esc(formato)}{etiquetas}</h2>
{aviso_do_post(e)}<div class="post">{corpo}<div class="texto">{texto_do_post(p, not artes)}</div></div>
{referencias_html(ctx["refs"], p.get("forma") or "", ctx["pasta_html"])}
{anterior}
{formulario()}
</section>"""


def anterior_html(post_id, ctx):
    """A peça da amostra anterior da mesma vaga (pares.json: [antiga, nova]), recolhida."""
    antigo_id = ctx["pares"].get(post_id)
    if not antigo_id or not ctx["anterior"]:
        return ""
    achado = post_do_id(ctx["indice_anterior"], antigo_id)
    if not achado:
        return ""
    _, q = achado
    artes = artes_do_post(ctx["anterior"], antigo_id)
    corpo = artes_html(artes, ctx["pasta_html"], False) if artes else ""
    return f'<details><summary>Ver a amostra anterior</summary><div class="post">{corpo}<div class="texto">{texto_do_post(q, False)}</div></div></details>'


CSS = """
:root{--papel:#f7f6f2;--cartao:#fff;--tinta:#16130f;--tinta-2:#3b352d;--suave:#6f675b;--linha:#e2ded3;--ok:#1a7a50;--meio:#8a5a00;--ruim:#c8350e;--sobre:#fff;--destaque:#c8350e;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--papel:#151412;--cartao:#1f1e1b;--tinta:#eeeae2;--tinta-2:#d6d1c6;--suave:#a39e94;--linha:#34312c;--ok:#5fbf94;--meio:#e0a84a;--ruim:#ff8a68;--sobre:#12100d;--destaque:#ff8a68}}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--papel);color:var(--tinta);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
:focus-visible{outline:2px solid var(--tinta);outline-offset:2px}
.so-leitor{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.barra{position:sticky;top:0;z-index:5;background:var(--papel);border-bottom:1px solid var(--linha)}
.barra-in{max-width:1000px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:12px;justify-content:space-between}
.barra h1{font:400 1.25rem/1.2 ui-serif,Georgia,serif;margin:0}
.prog{display:block;color:var(--suave);font-size:.875rem}
#baixar{font:inherit;font-weight:600;background:var(--tinta);color:var(--papel);border:0;border-radius:999px;min-height:44px;padding:0 20px;cursor:pointer;flex:none}
#baixar:hover{opacity:.88}
.aviso{max-width:1000px;margin:0 auto;padding:0 16px 10px;font-size:.875rem;color:var(--destaque)}
.aviso a{color:inherit;font-weight:600}
.status{max-width:1000px;margin:0 auto;padding:0 16px 10px;font-size:.875rem;color:var(--ok)}
main{max-width:1000px;margin:0 auto;padding:20px 16px 72px}
.sub{color:var(--tinta-2);max-width:68ch;margin:0 0 24px}
section{background:var(--cartao);border:1px solid var(--linha);border-radius:16px;padding:16px;margin:0 0 28px;scroll-margin-top:96px}
h2{font:400 1.25rem/1.3 ui-serif,Georgia,serif;margin:0 0 12px}
.tag{font:400 .875rem/1.4 system-ui,sans-serif;color:var(--suave);border:1px solid var(--linha);border-radius:999px;padding:1px 8px;white-space:nowrap}
.aviso-do-post{border:2px solid var(--destaque);border-radius:12px;background:color-mix(in srgb,var(--destaque) 8%,transparent);padding:10px 14px;margin:0 0 14px;font-size:.9375rem;color:var(--tinta)}
.aviso-do-post strong{display:block;color:var(--destaque);margin-bottom:4px}
.aviso-do-post ul{margin:0;padding-left:1.2em;max-width:68ch}
.aviso-do-post li{margin:0 0 4px}
.artes{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px;scroll-snap-type:x proximity}
.artes figure{margin:0;flex:none;scroll-snap-align:start;display:flex;flex-direction:column;gap:6px}
.artes img{height:360px;width:auto;border-radius:8px;display:block}
.artes figcaption{font-size:.875rem;color:var(--suave)}
.campo-lamina{display:block;position:relative}
.campo-lamina textarea{display:block;width:100%;min-width:180px}
.texto{margin-top:12px}
.lam{font-size:1rem;max-width:68ch;padding-left:1.4em}
.lam li{margin:0 0 8px}
.lam .campo-lamina{margin-top:6px}
.causa{font-size:.875rem;color:var(--destaque);border:1px solid var(--destaque);border-radius:999px;padding:0 6px}
.orig{font-size:.875rem;max-width:68ch;background:color-mix(in srgb,var(--tinta) 5%,transparent);border-radius:8px;padding:8px 12px}
.leg{color:var(--suave);font-size:.875rem;max-width:68ch}
summary{cursor:pointer;color:var(--suave);margin-top:8px;min-height:44px;display:flex;align-items:center}
textarea{font:inherit;color:var(--tinta);background:var(--papel);border:1px solid var(--linha);border-radius:8px;padding:8px;width:100%}
.avaliacao{display:flex;flex-direction:column;gap:16px;border-top:1px solid var(--linha);padding-top:16px;margin-top:12px}
fieldset{border:0;padding:0;margin:0;min-width:0}
legend{font-size:.875rem;color:var(--tinta-2);padding:0;margin-bottom:8px}
.opc{color:var(--suave);font-weight:400}
.balde{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:480px}
.balde legend{grid-column:1/-1}
.pilula,.num{position:relative;display:block}
.pilula input,.num input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.pilula span{display:flex;align-items:center;justify-content:center;min-height:44px;padding:0 8px;white-space:nowrap;border:1px solid var(--linha);border-radius:999px;font-weight:600;background:var(--papel);pointer-events:none}
.pilula.postaria{--cor:var(--ok)}.pilula.editaria{--cor:var(--meio)}.pilula.jogaria{--cor:var(--ruim)}
.pilula input:checked+span{background:var(--cor);border-color:var(--cor);color:var(--sobre)}
.pilula input:focus-visible+span,.num input:focus-visible+span{outline:2px solid var(--tinta);outline-offset:2px}
.escala{display:flex;flex-wrap:wrap;gap:6px}
.num span{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:44px;border:1px solid var(--linha);border-radius:12px;font-variant-numeric:tabular-nums;background:var(--papel);pointer-events:none}
.num input:checked+span{background:var(--tinta);border-color:var(--tinta);color:var(--papel);font-weight:600}
.limpar{font:inherit;font-size:.875rem;background:none;border:0;color:var(--suave);text-decoration:underline;text-underline-offset:3px;min-height:44px;padding:0 6px;cursor:pointer}
.frase{display:flex;flex-direction:column;gap:6px;font-size:.875rem;color:var(--tinta-2)}
.estrela{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;position:relative}
.estrela input{position:absolute;opacity:0;width:44px;height:44px;margin:0;left:0;cursor:pointer}
.estrela svg{flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round;color:var(--suave)}
.estrela input:checked+svg{fill:currentColor;color:var(--destaque)}
.estrela input:focus-visible+svg{outline:2px solid var(--tinta);outline-offset:3px;border-radius:4px}
.geral{padding:16px}
.geral label{display:flex;flex-direction:column;gap:6px;font-size:.875rem;color:var(--tinta-2)}
@media (max-width:600px){.artes img{height:280px}.barra-in{padding:8px 12px}#baixar{padding:0 16px}}
"""

JS = r"""
(function () {
  const CFG = __CONFIG__;
  const CHAVE = 'notas-pagina-v1:' + CFG.amostra;
  const secoes = Array.from(document.querySelectorAll('section[data-id]'));
  const geral = document.getElementById('geral');
  const prog = document.getElementById('prog');
  const aviso = document.getElementById('aviso');
  const status = document.getElementById('status');

  function carregar() {
    try { const d = JSON.parse(localStorage.getItem(CHAVE) || '{}'); return d && typeof d === 'object' ? d : {}; } catch (e) { return {}; }
  }
  function guardar(d) { try { localStorage.setItem(CHAVE, JSON.stringify(d)); } catch (e) { /* navegação privada: vale só nesta aba */ } }

  function ler(s) {
    const f = s.querySelector('form.avaliacao');
    const marcado = (nome) => { const el = f.querySelector('input[name="' + nome + '"]:checked'); return el ? el.value : null; };
    const nota = marcado('nota');
    const laminas = Array.from(s.querySelectorAll('textarea[data-lamina]'))
      .map((t) => ({ n: +t.dataset.lamina, frase: t.value.trim() }))
      .filter((l) => l.frase)
      .sort((a, b) => a.n - b.n);
    return { balde: marcado('balde'), nota: nota === null ? null : +nota, frase: f.elements.frase.value.trim(), laminas: laminas, ref: f.elements.ref.checked };
  }
  function aplicar(s, v) {
    const f = s.querySelector('form.avaliacao');
    ['balde', 'nota'].forEach((nome) => {
      const valor = nome === 'nota' ? v.nota : v.balde;
      if (valor === null || valor === undefined) return;
      const el = f.querySelector('input[name="' + nome + '"][value="' + valor + '"]');
      if (el) el.checked = true;
    });
    f.elements.frase.value = v.frase || '';
    f.elements.ref.checked = !!v.ref;
    (v.laminas || []).forEach((l) => { const t = s.querySelector('textarea[data-lamina="' + l.n + '"]'); if (t) t.value = l.frase; });
  }

  function semBalde() {
    return secoes.filter((s) => { const v = ler(s); return !v.balde && (v.nota !== null || v.frase || v.laminas.length || v.ref); });
  }
  function atualizar() {
    const feitas = secoes.filter((s) => ler(s).balde).length;
    prog.textContent = feitas + ' de ' + secoes.length + ' com balde';
    secoes.forEach((s) => { s.querySelector('.limpar').style.visibility = ler(s).nota === null ? 'hidden' : 'visible'; });
    const faltam = semBalde();
    aviso.textContent = '';
    aviso.hidden = faltam.length === 0;
    if (faltam.length) {
      aviso.append('Falta o balde em: ');
      faltam.forEach((s, i) => {
        if (i) aviso.append(', ');
        const a = document.createElement('a');
        a.href = '#post-' + s.dataset.vaga;
        a.textContent = 'post ' + s.dataset.vaga;
        aviso.append(a);
      });
      aviso.append('. Sem balde, o post fica de fora do arquivo.');
    }
  }
  function gravar() {
    const posts = {};
    secoes.forEach((s) => { posts[s.dataset.id] = ler(s); });
    guardar({ posts: posts, geral: geral.value });
    status.textContent = '';
    atualizar();
  }

  const salvo = carregar();
  secoes.forEach((s) => { const v = (salvo.posts || {})[s.dataset.id]; if (v) aplicar(s, v); });
  geral.value = salvo.geral || '';
  atualizar();
  document.addEventListener('input', gravar);
  document.addEventListener('change', gravar);
  document.addEventListener('click', (e) => {
    const botao = e.target.closest ? e.target.closest('.limpar') : null;
    if (!botao) return;
    botao.closest('section').querySelectorAll('input[name="nota"]').forEach((r) => { r.checked = false; });
    gravar();
  });

  function arquivo() {
    const notas = [];
    secoes.forEach((s) => {
      const v = ler(s);
      if (!v.balde) return;
      const n = { id: CFG.slug + '-' + s.dataset.id, post_id: s.dataset.id, vaga: +s.dataset.vaga, nicho: s.dataset.nicho, formato: s.dataset.formato, balde: v.balde };
      if (v.nota !== null) n.nota = v.nota;
      n.frase = v.frase;
      n.laminas = v.laminas;
      n.referencia_design = v.ref;
      notas.push(n);
    });
    return { versao: CFG.versao, amostra: CFG.amostra, dado_em: new Date().toISOString(), quem: CFG.quem, geral: geral.value.trim(), notas: notas };
  }
  document.getElementById('baixar').addEventListener('click', () => {
    const dados = arquivo();
    if (!dados.notas.length) { status.textContent = ''; aviso.hidden = false; aviso.textContent = 'Marque o balde de pelo menos um post antes de baixar.'; return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 1)], { type: 'application/json' }));
    a.download = 'notas-pagina-' + CFG.slug + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    status.textContent = 'Arquivo baixado com ' + dados.notas.length + (dados.notas.length === 1 ? ' nota' : ' notas') + '. Mande para o Maestro.';
    atualizar();
  });
})();
"""

INTRO = (
    "Para cada post, marque se você postaria, editaria ou jogaria fora. A nota de 0 a 10 é opcional. A frase é o que mais ensina: "
    "diga o que pesou, de preferência o motivo, e não só o veredito. Para falar de uma lâmina (ou de uma fala do roteiro), escreva "
    "no campo dela. Suas respostas ficam salvas neste navegador. No fim, toque em Baixar notas e mande o arquivo para o Maestro: "
    "as suas notas viram regras que você aprova em /admin/regras."
)


def montar(args):
    pasta = os.path.normpath(args.amostra)
    escolhidos = (ler(os.path.join(pasta, "escolhidos.json"), None) or {}).get("escolhidos")
    if not escolhidos:
        sys.exit(f"escolhidos.json não encontrado (ou vazio) em {pasta}")
    saida = args.saida or os.path.join(pasta, "amostra.html")
    pasta_html = os.path.dirname(os.path.abspath(saida))
    anterior = os.path.normpath(args.anterior) if args.anterior else None
    refs_caminho = args.referencias
    if not refs_caminho:
        refs_caminho = next((c for c in ("data/qualidade/r17/referencias-por-forma.json", "data/qualidade/r16/referencias-por-forma.json") if os.path.exists(c)), None)
    # pares.json: [[id na amostra anterior, id nesta]]; só vale com --anterior.
    pares = {nova: antiga for antiga, nova in (ler(os.path.join(pasta, "pares.json"), []) or [])}
    ctx = {
        "pasta": pasta,
        "pasta_html": pasta_html,
        "refs": (ler(refs_caminho, {}) if refs_caminho else {}) or {},
        "pares": pares,
        "anterior": anterior,
        "indice_anterior": indice_de_posts(anterior) if anterior else {},
    }
    indice = indice_de_posts(pasta)
    secoes = []
    for vaga, e in enumerate(escolhidos, 1):
        achado = post_do_id(indice, e["id"])
        if not achado:
            print(f"aviso: o post {e['id']} não está em {pasta}/pautas; a vaga {vaga} sai sem texto", file=sys.stderr)
            achado = (e.get("nicho") or "", {})
        nicho, p = achado
        secoes.append(secao_do_post(vaga, e, e.get("nicho") or nicho, p, ctx))
    slug = slug_da_amostra(pasta)
    config = {
        "versao": VERSAO,
        "amostra": os.path.relpath(pasta).replace(os.sep, "/"),
        "slug": slug,
        "quem": args.quem,
    }
    titulo = titulo_da_pagina(slug)
    script = JS.replace("__CONFIG__", json.dumps(config, ensure_ascii=False).replace("</", "<\\/"))
    documento = f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{esc(titulo)}: notas</title><style>{CSS}</style></head>
<body>
<header class="barra"><div class="barra-in"><div><h1>{esc(titulo)}</h1><span id="prog" class="prog"></span></div><button id="baixar" type="button">Baixar notas</button></div>
<p id="aviso" class="aviso" role="status" hidden></p><p id="status" class="status" role="status"></p></header>
<main>
<p class="sub">{esc(INTRO)}</p>
{"".join(secoes)}
<section class="geral"><label for="geral">Quer dizer algo sobre a rodada toda? <span class="opc">(opcional)</span><textarea id="geral" rows="3" maxlength="{LIMITE_FRASE}"></textarea></label></section>
</main>
<script>{script}</script>
</body></html>
"""
    with open(saida, "w", encoding="utf-8") as f:
        f.write(documento)
    return saida


def main(argv=None):
    ap = argparse.ArgumentParser(description="Página da amostra para o Bruno dar as notas (Rodada 17).")
    ap.add_argument("--amostra", default="data/qualidade/r17/amostra", help="pasta da amostra (escolhidos.json, pautas/, artes/)")
    ap.add_argument("--anterior", help="pasta da amostra anterior, para o comparativo recolhido (usa pares.json da amostra)")
    ap.add_argument("--referencias", help="referencias-por-forma.json (o post que ele aprovou em cada forma)")
    ap.add_argument("--saida", help="arquivo HTML de saída (padrão: <amostra>/amostra.html)")
    ap.add_argument("--quem", default="Bruno", help="quem dá as notas (vai no arquivo)")
    print(montar(ap.parse_args(argv)))


if __name__ == "__main__":
    main()
