# Rodada 15C (Fase 2): âncoras do avaliador. Os 8 pares contrastantes da constituição v0 (seção 3), com o texto das
# peças de setembro (data/qualidade/notas-bruno-r8b.json) e o motivo literal do Bruno, e as 24 referências de design
# de 05/10 (avaliacoes-bruno.json, referencia_design) com a frase dele. Nenhuma peça do teste congelado entra aqui: os
# pares são de setembro e as referências saem do teste. Uso: python3 scripts/r15c-ancoras.py
import json

R8B = "data/qualidade/notas-bruno-r8b.json"
AV = "data/referencias-bruno/avaliacoes-bruno.json"
SAIDA = "src/lib/qualidade/avaliador/ancoras.json"

# (formato, bom, ruim, motivo do bom, motivo do ruim): constituição v0, seção 3, citações literais.
PARES = [
    ("carrossel", "q-149462d59c", "q-c278d0c3b8", 'número concreto, curto, grifo em "6 mil"', 'o gancho tem 14 palavras e o grifo está em "antes do vencimento"'),
    ("carrossel", "q-cf5d8a2b91", "q-bec9586664", "eu gostei da construção de história", "a lição é para quem está construindo produto, o CTA é para o financeiro que vai comprar"),
    ("carrossel", "q-53476021ae", "q-b480f3636a", "História forte (recusou por achar caro, freezer queimou numa sexta), tensão real", "lista sem história e capa IA de mesa com caneca e caderno"),
    ("roteiro", "q-fc0508adac", "q-1c559267ff", "assume a objeção de preço de frente, gancho curto e honesto", "Abertura com 3 frases, 1min05 longo demais para um argumento sem caso"),
    ("roteiro", "q-c4c3c172f1", "q-f58d62d4a4", "gancho curto com número e curiosidade", 'vem colado com mais duas frases e um ataque genérico à "academia grande"'),
    ("print-tweet", "q-4e62e0c61a", "q-e63fcbab7f", "Gancho vulnerável e forte (perdi um cliente), gera autoridade por honestidade", "Metáfora clichê e confusa (piloto que só olha o tanque não explica lucro) e longa para gancho"),
    ("print-tweet", "q-290c1d949a", "q-f17fc0b81d", "contraste de números e tensão de golpe", "a legenda inteira foi colada dentro do tweet em letra minúscula; o gancho é um tiro no pé"),
    ("imagem-unica", "q-b5984152ec", "q-fab847885e", "número concreto e polêmico, gera comentário", 'arte é um parágrafo de 45 palavras em letra pequena e o "gancho" é o clichê'),
]

def texto(item, limite=900):
    if item.get("roteiro"):
        r = item["roteiro"]
        partes = [f"Primeira fala: {r.get('gancho', '')}"] + [f"- {c.get('fala', '')}" for c in r.get("cenas", [])]
    else:
        p = item["post"]
        partes = [f"Capa: {p.get('gancho', '')}"] + [f"{i + 1}. {s.get('titulo', '')} / {s.get('texto', '')}" for i, s in enumerate(p.get("slides", []))]
    t = "\n".join(partes)
    return t if len(t) <= limite else t[: limite - 3].rsplit(" ", 1)[0] + "..."

notas = {x["item_id"]: x for x in json.load(open(R8B))}
pares = []
for formato, bom, ruim, mb, mr in PARES:
    b, r = notas[bom], notas[ruim]
    pares.append({
        "formato": formato,
        "bom": {"id": bom, "nota": b["nota"], "nicho": b["item"]["nicho"], "texto": texto(b["item"]), "motivo": mb},
        "ruim": {"id": ruim, "nota": r["nota"], "nicho": r["item"]["nicho"], "texto": texto(r["item"]), "motivo": mr},
    })

# Adendo de 05/10 (frases-a-fundo.md, seção 6): o par 6 x 11, o mesmo tipo de autor e a mesma emoção, um com cara de
# IA (editaria) e o outro aprovado (postaria 8). O cartão 6 sai do teste congelado por ser âncora.
FRASES = "data/referencias-bruno/fase1/frases-com-texto.json"
fr = {x["n"]: x for x in json.load(open(FRASES))}
def texto_card(x, limite=900):
    t = "\n".join([f"Capa: {x['laminas'][0]}"] + [f"{i + 2}. {l}" for i, l in enumerate(x["laminas"][1:])])
    t = t.replace("\n\n", "\n")
    return t if len(t) <= limite else t[: limite - 3].rsplit(" ", 1)[0] + "..."
bom, ruim = fr[11], fr[6]
pares.append({
    "formato": "carrossel",
    "bom": {"id": bom["id"], "nota": bom["nota"] or 8, "nicho": bom["nicho"], "texto": texto_card(bom), "motivo": bom["frase"]},
    "ruim": {"id": ruim["id"], "nota": ruim.get("nota") or 5, "nicho": ruim["nicho"], "texto": texto_card(ruim), "motivo": ruim["frase"]},
})

refs = []
for x in json.load(open(AV))["avaliacoes"]:
    if not x.get("referencia_design") or x.get("repeticao"):
        continue
    refs.append({
        "id": x["id"], "n": x["n"], "nicho": x["nicho"], "formato": x["formato"], "usuario": x.get("usuario"),
        "frase": (x.get("frase") or "").strip(), "gosta_de": (x.get("design") or {}).get("gosta_de") or [], "motivos": x.get("motivos") or [],
    })

json.dump({"versao": "r15c-fase2", "fonte": "constituição v0 seção 3 e avaliacoes-bruno.json (referencia_design)", "pares": pares, "referencias": refs},
          open(SAIDA, "w"), ensure_ascii=False, indent=1)
print(len(pares), "pares,", len(refs), "referências")
