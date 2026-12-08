# Rodada 16: página da amostra para o Bruno avaliar (cópia de scripts/r15c-pagina-amostra.py). A r16 em cima e a r15c
# recolhida embaixo de cada vaga (as 2 vagas novas, alimentação e advocacia, não têm par). Em cada peça, a lâmina da
# causa marcada e "De onde veio o caso" (o item da memória do founder, origem_caso): só nesta página, não no app. Sem IA.
#   python3 scripts/r16-pagina-amostra.py  →  data/qualidade/r16/amostra/amostra.html
import json, glob, hashlib, html, os

h = lambda s: hashlib.sha1(s.encode()).hexdigest()[:10]
B = 'data/qualidade/r16/amostra'
R15 = 'data/qualidade/r15c/amostra'
# O par de cada peça nova (a r15c da mesma vaga); as vagas novas ficam sem par.
par = {b: a for a, b in json.load(open(f'{B}/pares.json'))} if os.path.exists(f'{B}/pares.json') else {}
# Pets e fintech foram refeitos depois do pares.json: o par vem do juiz às cegas (data/qualidade/r16/juiz/progresso.json).
if os.path.exists('data/qualidade/r16/juiz/progresso.json'):
    for _b, _v in json.load(open('data/qualidade/r16/juiz/progresso.json')).get('pares', {}).items():
        par.setdefault(_b, _v.get('velha'))
escolhidos = json.load(open(f'{B}/escolhidos.json'))['escolhidos']
esc = {e['id']: e for e in escolhidos}


def indice(pasta, prefixo):
    idx = {}
    for f in sorted(glob.glob(f'{pasta}/pautas/*.json')):
        d = json.load(open(f)); n = d['nicho']; a = d['analise']
        for p in a.get('posts', []) + a.get('roteiros', []):
            idx[prefixo + h(f"{n}|{p['id']}")] = (n, p)
    return idx


novo, velho = indice(B, 'r16-'), indice(R15, 'r15c-')
# As referências do Bruno por forma (scripts/r16-referencias.py): o post que ele aprovou da mesma forma, para comparar
# ("siga as avaliações que já fiz", 06/10). Primeiro os de postaria; até 2 por forma.
REFS = json.load(open('data/qualidade/r16/referencias-por-forma.json')) if os.path.exists('data/qualidade/r16/referencias-por-forma.json') else {}


def referencias(forma):
    rs = sorted((REFS.get(forma) or {}).get('referencias', []), key=lambda r: r.get('balde') != 'postaria')
    rs = [r for r in rs if r.get('laminas')][:2]
    if not rs:
        return ''
    blocos = []
    for r in rs:
        imgs = ''.join('<img loading="lazy" alt="" src="%s">' % os.path.relpath(l, B) for l in r['laminas'][:4])
        quem = 'Cartão %s (@%s, %s): «%s»' % (r['cartao'], html.escape(r.get('perfil') or ''), html.escape(r.get('balde') or ''), html.escape(r.get('frase_do_bruno') or ''))
        blocos.append('<div class="artes">%s</div><p class="leg">%s</p>' % (imgs, quem))
    return '<details><summary>Ver o post que você aprovou nesta forma</summary>%s</details>' % ''.join(blocos)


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
            f"<li>{'<span class=causa>a causa</span> ' if s.get('papel') == 'causa' else ''}{'' if s.get('continua') else '<b>' + html.escape(s.get('titulo') or '') + '</b> '}{html.escape(s.get('texto') or '').replace(chr(10), ' / ')}</li>" for s in p['slides']) + '</ol>')
    leg = (p.get('legendas') or {}).get('instagram') or p.get('legenda') or ''
    out.append(f"<p class='leg'><b>Legenda:</b><br>{html.escape(leg).replace(chr(10), '<br>')}</p>")
    o = p.get('origem_caso')
    out.append(f"<p class='orig'><b>De onde veio o caso:</b> {html.escape(o['memoria_id'])}: “{html.escape(o['trecho'])}”</p>" if o
               else "<p class='orig'><b>De onde veio o caso:</b> nenhum caso da memória (cena do grupo ou fatos gerais)</p>")
    return ''.join(out)


NOMES = {'cena_do_grupo_meme': 'cena do grupo em meme', 'frase_sobre_foto': 'frase sobre foto', 'serie_de_tweets_com_foto': 'série de tweets com foto',
         'passo_a_passo_com_imagem': 'passo a passo com imagem', 'lista_de_identificacao': 'lista de identificação',
         'curiosidade_com_dado': 'curiosidade com dado', 'emocao_em_serie': 'emoção em série'}

sec = []
for k, e in enumerate(escolhidos):
    b = e['id']; a = par.get(b)
    n, p = novo[b]; q = velho.get(a, (n, {}))[1] if a else None
    forma = NOMES.get(p.get('forma') or '', p.get('forma') or 'sem forma')
    sec.append(f"""<section data-id="{b}" data-vaga="{k+1}" data-nicho="{n}" data-formato="{e['formato']}">
<h2>{k+1}. {n} · {e['formato']}{f" <span class='tag'>formato mudou: na r15c era {e['formato_antes']}</span>" if e.get('formato_antes') else ''}{' (fio de prints)' if e.get('fio') else ''} <span class="tag">{html.escape(forma)}</span></h2>
<div class="lin"><div class="artes">{artes(B + '/artes', b) or '<em>sem arte (roteiro ou arte pendente)</em>'}</div>{texto(p)}</div>
{referencias(p.get('forma') or '')}
<form class="nota" onsubmit="return false">
<fieldset><legend>Balde</legend>
<label><input type="radio" name="b{k}" value="postaria"> Postaria</label>
<label><input type="radio" name="b{k}" value="editaria"> Editaria</label>
<label><input type="radio" name="b{k}" value="jogaria"> Jogaria fora</label></fieldset>
<label>Nota <select name="nota"><option value="">-</option>{''.join(f'<option>{i}</option>' for i in range(11))}</select></label>
{'' if q is None else f'''<fieldset><legend>Melhor que a r15c?</legend>
<label><input type="radio" name="v{k}" value="r16"> Sim, a nova</label>
<label><input type="radio" name="v{k}" value="igual"> Igual</label>
<label><input type="radio" name="v{k}" value="r15c"> Não, a r15c</label></fieldset>'''}
<label class="fr">O que pesou (uma frase)<textarea name="frase" rows="2"></textarea></label>
</form>
{'<p class="leg">Vaga nova: sem amostra anterior.</p>' if q is None else f'<details><summary>Ver a r15c (amostra anterior)</summary><div class="lin"><div class="artes">{artes(R15 + "/artes", a)}</div>{texto(q)}</div></details>'}</section>""")

doc = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amostra R16</title><style>
:root{{--fundo:#f6f4ef;--cartao:#fff;--texto:#1c1b19;--suave:#6b675f;--linha:#e3dfd6;--acento:#1f6f5c}}
@media (prefers-color-scheme:dark){{:root{{--fundo:#151412;--cartao:#1f1e1b;--texto:#eeeae2;--suave:#a39e94;--linha:#34312c;--acento:#5fbfa3}}}}
body{{margin:0;background:var(--fundo);color:var(--texto);font:16px/1.5 system-ui,sans-serif;padding:24px 16px}}
h1{{font-size:22px;margin:0 0 4px}}.sub{{color:var(--suave);margin:0 0 16px;max-width:760px}}
section{{background:var(--cartao);border:1px solid var(--linha);border-radius:14px;padding:16px;margin:0 0 28px}}
h2{{font-size:18px;margin:0 0 10px}}.tag{{font-size:13px;color:var(--suave);font-weight:400;border:1px solid var(--linha);border-radius:99px;padding:1px 8px}}
.artes{{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}}.artes img{{height:360px;border-radius:6px;flex:none}}
.lam{{font-size:15px;max-width:760px}}.causa{{font-size:12px;color:var(--acento);border:1px solid var(--acento);border-radius:99px;padding:0 6px}}.orig{{font-size:14px;max-width:760px;border-left:3px solid var(--acento);padding-left:10px}}.leg{{color:var(--suave);font-size:14px;max-width:760px}}summary{{cursor:pointer;color:var(--suave);margin-top:8px}}
.nota{{display:flex;flex-wrap:wrap;gap:12px 20px;align-items:flex-start;border-top:1px solid var(--linha);padding-top:12px;margin-top:8px}}
fieldset{{border:0;padding:0;margin:0}}legend{{font-size:13px;color:var(--suave)}}fieldset label{{margin-right:10px}}
.fr{{display:flex;flex-direction:column;flex:1 1 280px;font-size:13px;color:var(--suave)}}textarea{{font:inherit;color:var(--texto);background:var(--fundo);border:1px solid var(--linha);border-radius:8px;padding:6px}}
select{{font:inherit}}.barra{{position:sticky;top:0;background:var(--fundo);padding:8px 0 12px;z-index:1;display:flex;gap:12px;align-items:center}}
button{{font:inherit;background:var(--acento);color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer}}#prog{{color:var(--suave);font-size:14px}}
@media (max-width:600px){{.artes img{{height:280px}}}}
</style></head><body><h1>Amostra da Rodada 16</h1>
<p class="sub">8 vagas: 6 de antes e 2 nichos novos (alimentação e advocacia). A história agora conta a causa e o que fazer, e a chamada convida para o que a marca vende. Em cada peça, a lâmina da causa vem marcada e você vê de onde veio o caso, na memória do founder. Embaixo de cada peça você pode abrir o post que você aprovou da mesma forma, para comparar. A r15c fica recolhida embaixo de cada vaga antiga. Marque o balde, a nota, se ficou melhor e uma frase; as respostas ficam salvas neste navegador. No fim, baixe o arquivo e salve em data/referencias-bruno/.</p>
<div class="barra"><button id="baixar">Baixar avaliacoes-amostra-r16.json</button><span id="prog"></span></div>
{''.join(sec)}
<script>
const CHAVE='amostra-r16-bruno-v1';
let salvo={{}};try{{salvo=JSON.parse(localStorage.getItem(CHAVE)||'{{}}')}}catch(e){{}}
const secoes=[...document.querySelectorAll('section[data-id]')];
function ler(s){{const f=s.querySelector('form');const r=(n)=>(f.querySelector(`input[name="${{n}}"]:checked`)||{{}}).value||null;
const k=+s.dataset.vaga-1;return{{balde:r('b'+k),vs_r15c:r('v'+k),nota:f.nota.value===''?null:+f.nota.value,frase:f.frase.value.trim()}}}}
function gravar(){{secoes.forEach(s=>salvo[s.dataset.id]=ler(s));try{{localStorage.setItem(CHAVE,JSON.stringify(salvo))}}catch(e){{}}progresso()}}
function progresso(){{const n=secoes.filter(s=>{{const v=salvo[s.dataset.id]||{{}};return v.balde||v.nota!==null&&v.nota!==undefined}}).length;document.getElementById('prog').textContent=`${{n}} de ${{secoes.length}} avaliadas`}}
secoes.forEach(s=>{{const v=salvo[s.dataset.id];const f=s.querySelector('form');const k=+s.dataset.vaga-1;
if(v){{if(v.balde){{const i=f.querySelector(`input[name="b${{k}}"][value="${{v.balde}}"]`);if(i)i.checked=true}}
if(v.vs_r15c){{const i=f.querySelector(`input[name="v${{k}}"][value="${{v.vs_r15c}}"]`);if(i)i.checked=true}}
if(v.nota!==null&&v.nota!==undefined)f.nota.value=v.nota;f.frase.value=v.frase||''}}
f.addEventListener('input',gravar);f.addEventListener('change',gravar)}});progresso();
document.getElementById('baixar').onclick=()=>{{gravar();const out={{versao:'amostra-r16-v1',exportado_em:new Date().toISOString(),quem:'Bruno',
avaliacoes:secoes.map(s=>({{id:s.dataset.id,vaga:+s.dataset.vaga,nicho:s.dataset.nicho,formato:s.dataset.formato,origem:'motor',rodada:'r16',...(salvo[s.dataset.id]||{{}})}}))}};
const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,1)],{{type:'application/json'}}));a.download='avaliacoes-amostra-r16.json';a.click()}};
</script></body></html>"""
open(f'{B}/amostra.html', 'w').write(doc)
print(f'{B}/amostra.html')
