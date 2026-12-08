#!/usr/bin/env python3
"""Separa o acervo analisado em modelos (4 notas >= 7) e referências (4 notas >= 6). Só lê data/qualidade/r21/virais-haiku-v2."""
import json, glob, os
D = "data/qualidade/r21/virais-haiku-v2"
cls = json.load(open(f"{D}/classificacao.json"))
def porque(l):
    f = f"{D}/resultados/{l['id']}-" + ("gemini-reels" if l["formato"] == "reels" else "haiku-v2s") + ".json"
    r = json.load(open(f))["resultado"]; c = r["qualidade_modelo"]["criterios"]
    return {"mecanismo": c["transferencia"]["mecanismo"], "gancho": r["gancho"]["mecanismo"],
            "motivos": {k: c[k]["motivo"] for k in ("texto", "gancho", "capricho", "transferencia")},
            "gancho_provocante": (r.get("gancho_provocante") or {}).get("presente"), "excesso_de_texto": (r.get("excesso_de_texto") or {}).get("nivel")}
def item(l, corte):
    n = l["notas"]
    return {"id": l["id"], "formato": l["formato"], "nicho": l.get("nicho"), "nota": min(n),
            "notas": dict(zip(("texto", "gancho", "capricho", "transferencia"), n)), "objetivo": l["objetivo"],
            "permalink": l.get("permalink"), "tambem_modelo": min(n) >= 7, "porque": porque(l)}
ok = [l for l in cls if l["valido"] and len(l["notas"]) == 4]
modelos = sorted([item(l, 7) for l in ok if min(l["notas"]) >= 7], key=lambda x: (-x["nota"], -sum(x["notas"].values())))
refs = sorted([item(l, 6) for l in ok if min(l["notas"]) >= 6], key=lambda x: (-x["nota"], -sum(x["notas"].values())))
cnt = lambda xs, k: {v: sum(1 for x in xs if x[k] == v) for v in sorted({x[k] for x in xs})}
out = {"regra": "modelo do motor = as 4 notas (texto, gancho, capricho, transferência) >= 7; referência = as 4 notas >= 6 (inclui os modelos; veja tambem_modelo). nota = a menor das 4.",
       "contagens": {"modelos": len(modelos), "referencias": len(refs), "modelos_por_formato": cnt(modelos, "formato"), "modelos_por_objetivo": cnt(modelos, "objetivo"), "referencias_por_formato": cnt(refs, "formato")},
       "modelos": modelos, "referencias": refs}
json.dump(out, open(f"{D}/modelos.json", "w"), ensure_ascii=False, indent=2)
print(out["contagens"])
