# Rodada 15: página da amostra para o Bruno (R15 em cima, a r14 recolhida embaixo de cada vaga). Sem IA.
#   python3 scripts/r15-pagina-amostra.py  →  data/qualidade/r15/amostra/amostra.html
import json, glob, hashlib, html, os

h = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]
B = 'data/qualidade/r15/amostra'
pares = json.load(open(f'{B}/pares.json'))
r14 = {i['id']: i for i in json.load(open('data/qualidade/r14/amostra-notas-r14.json'))['itens']}
idx = {}
for f in glob.glob(f'{B}/pautas/*.json'):
    d = json.load(open(f)); n = d['nicho']; a = d['analise']
    for p in a.get('posts', []) + a.get('roteiros', []):
        idx['r15-' + h(f"{n}|{p['id']}")] = (n, p)
esc = {e['id']: e for e in json.load(open(f'{B}/escolhidos.json'))['escolhidos']}

def artes(pasta, id):
    fs = sorted(glob.glob(f'{pasta}/{id}-s*.png'), key=lambda f: int(f.split('-s')[-1][:-4]))
    return ''.join(f'<img loading="lazy" alt="" src="{os.path.relpath(f, B)}">' for f in fs)

def texto(p):
    out = []
    if p.get('cenas'):
        out.append(f"<p><b>Gancho:</b> {html.escape(p.get('gancho') or '')}</p><ol>" + ''.join(
            f"<li>{html.escape(c.get('fala') or '')}<br><i>tela: {html.escape(c.get('tela') or '')}</i></li>" for c in p['cenas']) + "</ol>")
    leg = (p.get('legendas') or {}).get('instagram') or p.get('legenda') or ''
    out.append(f"<p class='leg'><b>Legenda:</b><br>{html.escape(leg).replace(chr(10), '<br>')}</p>")
    return ''.join(out)

sec = []
for k, (a, b) in enumerate(pares):
    n, p = idx[b]; e = esc[b]; q = r14[a]; qp = q.get('post') or q.get('roteiro') or {}
    sec.append(f"""<section><h2>{k+1}. {n} · {e['formato']}{' (fio de prints)' if e.get('fio') else ''}</h2>
<div class="lin"><h3>R15</h3><div class="artes">{artes(B + '/artes', b) or '<em>roteiro: só texto</em>'}</div>{texto(p)}</div>
<details><summary>Ver a r14 reprovada</summary><div class="lin"><div class="artes">{artes('data/qualidade/r14/amostra-v1/artes', a)}</div>{texto(qp)}</div></details></section>""")

doc = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amostra R15</title><style>
:root{{--fundo:#f6f4ef;--cartao:#fff;--texto:#1c1b19;--suave:#6b675f;--linha:#e3dfd6}}
@media (prefers-color-scheme:dark){{:root{{--fundo:#151412;--cartao:#1f1e1b;--texto:#eeeae2;--suave:#a39e94;--linha:#34312c}}}}
body{{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.5 system-ui,sans-serif;padding:24px 16px}}
h1{{font-size:22px;margin:0 0 4px}}.sub{{color:var(--suave);margin:0 0 24px;max-width:760px}}
section{{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:16px;margin:0 0 28px}}
h2{{font-size:18px;margin:0 0 10px}}h3{{font-size:14px;color:var(--suave);margin:0 0 6px}}
.artes{{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}}.artes img{{height:360px;border-radius:6px;flex:none}}
.leg{{color:var(--suave);font-size:14px;max-width:760px}}summary{{cursor:pointer;color:var(--suave);margin-top:8px}}
</style></head><body><h1>Amostra final da Rodada 15</h1><p class="sub">As mesmas 10 vagas da r14, com a cadeia nova e os consertos das suas notas da v1. A r14 fica recolhida embaixo de cada uma.</p>{''.join(sec)}</body></html>"""
open(f'{B}/amostra.html', 'w').write(doc)
print(f'{B}/amostra.html')
