# Rodada 16 (Maestro): as referências do Bruno por forma. Para cada forma de formas-aprovadas.json, os cartões que ele
# aprovou (postaria, ou nota 7 ou mais) com a frase dele e o caminho das lâminas guardadas pelo radar (.radar-midia).
# Serve para ler cada peça da prova e da amostra ao lado do post que ele aprovou da mesma forma ("siga as avaliações
# que já fiz", 06/10). Sem IA.
#
#   python3 scripts/r16-referencias.py   grava data/qualidade/r16/referencias-por-forma.json
import glob, json, os

RAIZ = os.getcwd()
REF = os.path.join(RAIZ, "data/referencias-bruno")
formas = json.load(open(os.path.join(REF, "formas-aprovadas.json")))["formas"]
itens = json.load(open(os.path.join(REF, "dados/itens-avaliacao.json")))
itens = itens if isinstance(itens, list) else itens.get("itens", [])
por_n = {i["n"]: i for i in itens if "n" in i}
aval = json.load(open(os.path.join(REF, "avaliacoes-bruno.json")))
aval = aval.get("avaliacoes", aval) if isinstance(aval, dict) else aval
nota_de = {}
for a in aval:
    n = a.get("n") or a.get("cartao")
    if n is not None:
        nota_de[int(n)] = a


def laminas(item):
    ig = item["id"].replace("ig-", "")
    achados = sorted(glob.glob(os.path.join(RAIZ, ".radar-midia", "*", ig, "*.jpg")))
    return [os.path.relpath(a, RAIZ) for a in achados]


saida = {}
for f in formas:
    refs = []
    for ex in f.get("exemplos", []):
        n = ex["cartao"]
        it = por_n.get(n)
        a = nota_de.get(n, {})
        refs.append({
            "cartao": n,
            "perfil": ex.get("perfil"),
            "balde": ex.get("balde") or a.get("balde"),
            "nota": a.get("nota"),
            "frase_do_bruno": ex.get("frase_do_bruno"),
            "permalink": it.get("permalink") if it else None,
            "laminas": laminas(it) if it else [],
        })
    saida[f["id"]] = {"nome": f["nome"], "design": f.get("design"), "referencias": refs}

os.makedirs(os.path.join(RAIZ, "data/qualidade/r16"), exist_ok=True)
json.dump(saida, open(os.path.join(RAIZ, "data/qualidade/r16/referencias-por-forma.json"), "w"), ensure_ascii=False, indent=1)
for k, v in saida.items():
    print(k, [(r["cartao"], r["balde"], len(r["laminas"])) for r in v["referencias"]])
