# Rodada 15C: página da amostra para o Bruno avaliar (r15c em cima, a r15 recolhida embaixo de cada vaga). Sem IA.
# Cada vaga tem balde, nota, frase e "melhor que a r15?"; as respostas ficam no navegador (amostra-r15c-bruno-v1) e
# saem num JSON no formato do avaliacoes-bruno.json.
#   python3 scripts/r15c-pagina-amostra.py  →  data/qualidade/r15c/amostra/amostra.html
import json, glob, hashlib, html, os

h = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]
B = 'data/qualidade/r15c/amostra'
R15 = 'data/qualidade/r15/amostra'
pares = json.load(open(f'{B}/pares.json'))
esc = {e['id']: e for e in json.load(open(f'{B}/escolhidos.json'))['escolhidos']}


def indice(pasta, prefixo):
    idx = {}
    for f in sorted(glob.glob(f'{pasta}/pautas/*.json')):
        d = json.load(open(f)); n = d['nicho']; a = d['analise']
        for p in a.get('posts', []) + a.get('roteiros', []):
            idx[prefixo + h(f"{n}|{p['id']}")] = (n, p)
    return idx


novo, velho = indice(B, 'r15c-'), indice(R15, 'r15-')


def artes(pasta, id):
    fs = sorted(glob.glob(f'{pasta}/{id}-s*.png'), key=lambda f: int(f.split('-s')[-1][:-4]))
    return ''.join(f'<img loading="lazy" alt="" src="{os.path.relpath(f, B)}">' for f in fs)


def texto(p):
    out = []
    if p.get('cenas'):
        out.append(f"<p><b>Gancho:</b> {html.escape(p.get('gancho') or '')}</p><ol>" + ''.join(
            f"<li>{html.escape(c.get('fala') or '')}<br><i>tela: {html.escape(c.get('tela') or '')}</i></li>" for c in p['cenas']) + "</ol>")
    elif p.get('slides'):
        out.append('<ol class="lam">' + ''.join(
            f"<li><b>{html.escape(s.get('titulo') or '')}</b> {html.escape(s.get('texto') or '').replace(chr(10), ' / ')}</li>" for s in p['slides']) + '</ol>')
    leg = (p.get('legendas') or {}).get('instagram') or p.get('legenda') or ''
    out.append(f"<p class='leg'><b>Legenda:</b><br>{html.escape(leg).replace(chr(10), '<br>')}</p>")
    return ''.join(out)


NOMES = {'cena_do_grupo_meme': 'cena do grupo em meme', 'frase_sobre_foto': 'frase sobre foto', 'serie_de_tweets_com_foto': 'série de tweets com foto',
         'passo_a_passo_com_imagem': 'passo a passo com imagem', 'lista_de_identificacao': 'lista de identificação',
         'curiosidade_com_dado': 'curiosidade com dado', 'emocao_em_serie': 'emoção em série'}

sec = []
for k, (a, b) in enumerate(pares):
    n, p = novo[b]; e = esc[b]; q = velho.get(a, (n, {}))[1]
    forma = NOMES.get(p.get('forma') or '', p.get('forma') or 'sem forma')
    sec.append(f"""<section data-id="{b}" data-vaga="{k+1}" data-nicho="{n}" data-formato="{e['formato']}">
<h2>{k+1}. {n} · {e['formato']}{' (fio de prints)' if e.get('fio') else ''} <span class="tag">{html.escape(forma)}</span></h2>
<div class="lin"><div class="artes">{artes(B + '/artes', b) or '<em>sem arte (roteiro ou arte pendente)</em>'}</div>{texto(p)}</div>
<form class="nota" onsubmit="return false">
<fieldset><legend>Balde</legend>
<label><input type="radio" name="b{k}" value="postaria"> Postaria</label>
<label><input type="radio" name="b{k}" value="editaria"> Editaria</label>
<label><input type="radio" name="b{k}" value="jogaria"> Jogaria fora</label></fieldset>
<label>Nota <select name="nota"><option value="">-</option>{''.join(f'<option>{i}</option>' for i in range(11))}</select></label>
<fieldset><legend>Melhor que a r15?</legend>
<label><input type="radio" name="v{k}" value="r15c"> Sim, a nova</label>
<label><input type="radio" name="v{k}" value="igual"> Igual</label>
<label><input type="radio" name="v{k}" value="r15"> Não, a r15</label></fieldset>
<label class="fr">O que pesou (uma frase)<textarea name="frase" rows="2"></textarea></label>
</form>
<details><summary>Ver a r15 (amostra anterior)</summary><div class="lin"><div class="artes">{artes(R15 + '/artes', a)}</div>{texto(q)}</div></details></section>""")

doc = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amostra R15C</title><style>
:root{{--fundo:#f6f4ef;--cartao:#fff;--texto:#1c1b19;--suave:#6b675f;--linha:#e3dfd6;--acento:#1f6f5c}}
@media (prefers-color-scheme:dark){{:root{{--fundo:#151412;--cartao:#1f1e1b;--texto:#eeeae2;--suave:#a39e94;--linha:#34312c;--acento:#5fbfa3}}}}
body{{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.5 system-ui,sans-serif;padding:24px 16px}}
h1{{font-size:22px;margin:0 0 4px}}.sub{{color:var(--suave);margin:0 0 16px;max-width:760px}}
section{{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:16px;margin:0 0 28px}}
h2{{font-size:18px;margin:0 0 10px}}.tag{{font-size:13px;color:var(--suave);font-weight:400;border:1px solid var(--linha);border-radius:99px;padding:1px 8px}}
.artes{{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}}.artes img{{height:360px;border-radius:6px;flex:none}}
.lam{{font-size:15px;max-width:760px}}.leg{{color:var(--suave);font-size:14px;max-width:760px}}summary{{cursor:pointer;color:var(--suave);margin-top:8px}}
.nota{{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:flex-start;border-top:1px solid var(--linha);padding-top:12px;margin-top:8px}}
fieldset{{border:0;padding:0;margin:0}}legend{{font-size:13px;color:var(--suave)}}fieldset label{{margin-right:10px}}
.fr{{display:flex;flex-direction:column;flex:1 1 280px;font-size:13px;color:var(--suave)}}textarea{{font:inherit;color:var(--texto);background:var(--fundo);border:1px solid var(--linha);border-radius:8px;padding:6px}}
select{{font:inherit}}.barra{{position:sticky;top:0;background:var(--fundo);padding:8px 0 12px;z-index:1;display:flex;gap:12px;align-items:center}}
button{{font:inherit;background:var(--acento);color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer}}#prog{{color:var(--suave);font-size:14px}}
@media (max-width:600px){{.artes img{{height:280px}}}}
</style></head><body><h1>Amostra da Rodada 15C</h1>
<p class="sub">As mesmas 10 vagas, agora com as formas que você elogiou, o grupo antes do personagem e a régua de texto nova. A r15 fica recolhida embaixo de cada vaga. Marque o balde, a nota, se ficou melhor que a r15 e uma frase; as respostas ficam salvas neste navegador. No fim, baixe o arquivo e salve em data/referencias-bruno/.</p>
<div class="barra"><button id="baixar">Baixar avaliacoes-amostra-r15c.json</button><span id="prog"></span></div>
{''.join(sec)}
<script>
const CHAVE='amostra-r15c-bruno-v1';
let salvo={{}};try{{salvo=JSON.parse(localStorage.getItem(CHAVE)||'{{}}')}}catch(e){{}}
const secoes=[...document.querySelectorAll('section[data-id]')];
function ler(s){{const f=s.querySelector('form');const r=(n)=>(f.querySelector(`input[name="${{n}}"]:checked`)||{{}}).value||null;
const k=+s.dataset.vaga-1;return{{balde:r('b'+k),vs_r15:r('v'+k),nota:f.nota.value===''?null:+f.nota.value,frase:f.frase.value.trim()}}}}
function gravar(){{secoes.forEach(s=>salvo[s.dataset.id]=ler(s));try{{localStorage.setItem(CHAVE,JSON.stringify(salvo))}}catch(e){{}}progresso()}}
function progresso(){{const n=secoes.filter(s=>{{const v=salvo[s.dataset.id]||{{}};return v.balde||v.nota!==null&&v.nota!==undefined}}).length;document.getElementById('prog').textContent=`${{n}} de ${{secoes.length}} avaliadas`}}
secoes.forEach(s=>{{const v=salvo[s.dataset.id];const f=s.querySelector('form');const k=+s.dataset.vaga-1;
if(v){{if(v.balde){{const i=f.querySelector(`input[name="b${{k}}"][value="${{v.balde}}"]`);if(i)i.checked=true}}
if(v.vs_r15){{const i=f.querySelector(`input[name="v${{k}}"][value="${{v.vs_r15}}"]`);if(i)i.checked=true}}
if(v.nota!==null&&v.nota!==undefined)f.nota.value=v.nota;f.frase.value=v.frase||''}}
f.addEventListener('input',gravar);f.addEventListener('change',gravar)}});progresso();
document.getElementById('baixar').onclick=()=>{{gravar();const out={{versao:'amostra-r15c-v1',exportado_em:new Date().toISOString(),quem:'Bruno',
avaliacoes:secoes.map(s=>({{id:s.dataset.id,vaga:+s.dataset.vaga,nicho:s.dataset.nicho,formato:s.dataset.formato,origem:'motor',rodada:'r15c',...(salvo[s.dataset.id]||{{}})}}))}};
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{{type:'application/json'}}));a.download='avaliacoes-amostra-r15c.json';a.click()}};
</script></body></html>"""
open(f'{B}/amostra.html', 'w').write(doc)
print(f'{B}/amostra.html')
