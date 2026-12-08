#!/usr/bin/env python3
"""Rodada 16 (Prisma): as contagens do guia de escrita humana (data/referencias-bruno/r16/guia-escrita-humana.md).

Só leitura, sem IA: compara o acervo de texto humano do Ocre (textos-humanos.json) com os 8 carrosséis da amostra r16
(lâminas e legendas). Regex simples; servem para acompanhar a tendência, não como portão.
Uso: python3 scripts/r16-texto-humano-medidas.py [caminho do textos-humanos.json]
"""
import json, os, re, statistics as st, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ACERVO = sys.argv[1] if len(sys.argv) > 1 else next(
    p for p in [os.path.join(RAIZ, "data/referencias-bruno/r16/textos-humanos.json"),
                os.path.join(RAIZ, "../r16-acervo/data/referencias-bruno/r16/textos-humanos.json")] if os.path.exists(p))
NICHOS = ["pets", "fitness", "ecommerce-dtc", "imobiliario", "fintech", "alimentacao", "advocacia", "saas-b2b"]

CONECTIVOS = r"\b(mas|s[oó] que|porque|pq|por que|quando|ent[aã]o|depois|a[ií]|da[ií]|tipo|enfim|at[eé] que|sendo que|ou seja|inclusive)\b"
TEMPO = r"\b(h[aá] \d+|h[aá] (uns|umas|alguns|algumas|pouco|muito)|ontem|hoje|semana passada|m[eê]s passado|ano passado|em (19|20)\d\d|no dia|dia \d+|depois de \d+|faz \d+|desde|anteontem|esse ano|este ano|(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(-feira)?)\b"
EXPLICA = r"(\bou seja\b|\bque [eé] (o|a|quando|um|uma)\b|\bquer dizer\b|\bbasicamente\b|\(|\bno caso\b|\bpra quem n[aã]o sabe\b|s[aã]o aquel[ae]s)"
FALA_DIRETA = r"[\"“][^\"”]{3,120}[\"”]"
SENTIMENTO = r"\b(medo|vergonha|raiva|triste|tristeza|ansiedade|ansios[oa]|desesper\w*|frustr\w*|cansad[oa]|exaust[oa]|culpa|humilha\w*|chor\w*|angusti\w*|preocupad[oa]|n[aã]o aguento|perdid[oa]|sozinh[oa]|decepcion\w*|revoltad[oa]|indignad[oa]|nervos[oa]|feliz|alivi\w*|me sinto|me senti|fiquei)\b"
MAS = r"\bmas\b"
PARA = r"\bpara\b"
PRA = r"\bpr[ao]s?\b"
NUMERO = r"(r\$\s?\d|\d+\s?(reais|mil|k\b|%|anos|meses|dias|horas|minutos))"


def palavras(t): return re.findall(r"[\wÀ-ú]+", t)
def frases(t): return [f for f in re.split(r"(?<=[.!?…])\s+|\n+", t) if palavras(f)]
def conta(ts, r): return sum(len(re.findall(r, t.lower())) for t in ts)
def textos_com(ts, r): return round(100 * sum(1 for t in ts if re.search(r, t.lower())) / len(ts))


def medidas(nome, ts):
    n = sum(len(palavras(t)) for t in ts)
    por100 = lambda r: round(100 * conta(ts, r) / n, 2)
    para, pra = conta(ts, PARA), conta(ts, PRA)
    print(f"== {nome}: {len(ts)} textos, {n} palavras")
    print(f"  palavras por frase (mediana): {st.median(len(palavras(f)) for t in ts for f in frases(t))}")
    print(f"  conectivos por 100: {por100(CONECTIVOS)}; 'mas' por 100: {por100(MAS)} ({conta(ts, MAS)} vezes)")
    print(f"  'pra/pro' sobre 'para': {round(100 * pra / max(1, pra + para))}% ({pra} x {para})")
    print(f"  marca de tempo por 100: {por100(TEMPO)} (textos com: {textos_com(ts, TEMPO)}%)")
    print(f"  explicação de termo: textos com {textos_com(ts, EXPLICA)}%")
    print(f"  fala entre aspas por 100: {por100(FALA_DIRETA)} (textos com: {textos_com(ts, FALA_DIRETA)}%)")
    print(f"  sentimento dito: textos com {textos_com(ts, SENTIMENTO)}%; número com unidade: textos com {textos_com(ts, NUMERO)}%")


acervo = json.load(open(ACERVO))["textos"]
medidas("gente (sem o radar)", [x["texto"] for x in acervo if x["plataforma"] != "instagram_radar"])
for plat in ["reddit", "reclame_aqui", "newsletter", "x", "instagram_radar"]:
    medidas(plat, [x["texto"] for x in acervo if x["plataforma"] == plat])
laminas, legendas = [], []
for nicho in NICHOS:
    p = json.load(open(os.path.join(RAIZ, f"data/qualidade/r16/amostra/pautas/{nicho}.json")))["analise"]["posts"][0]
    laminas.append("\n".join(f"{s.get('titulo', '')}. {s.get('texto', '')}" for s in p["slides"]))
    legendas.append(p["legendas"]["instagram"])
medidas("nossos 8: lâminas", laminas)
medidas("nossos 8: legendas", legendas)
