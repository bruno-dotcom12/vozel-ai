#!/usr/bin/env python3
"""Rodada 18, Fase 1 (Prisma): quando cada item do motor entrou no git (o primeiro commit que o menciona).

Serve à medição do cumprimento (scripts/r18-medicao-cumprimento.ts): um defeito só é falha de cumprimento quando o item que
o cobre já valia na hora em que o post foi escrito. Usa `git log -S` (a primeira vez que o texto aparece no arquivo), sem
rede e sem custo. Grava data/qualidade/r18/medicao/itens-desde.json.

    python3 scripts/r18-itens-desde.py
"""
import json
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "data/qualidade/r18/medicao/itens-desde.json"

PERGUNTAS = "src/lib/qualidade/avaliador/perguntas.ts"
TIPOS = "src/lib/qualidade/avaliador/tipos.ts"
CLARO = "src/lib/qualidade/portao-claro.ts"
R16 = "src/lib/qualidade/portao-r16.ts"
PORTAO = "src/lib/qualidade/portao.ts"
ROTEIRO = "src/lib/qualidade/portao-roteiro.ts"
REGUA = "src/lib/motor/regua.ts"
ESTRATEGISTA = "src/lib/motor/estrategista.ts"

# id -> (tipo, arquivo, trecho que só existe a partir do item)
ITENS = {}
for pid in ["G2", "G5", "G6", "H1", "H2", "H4", "H11", "V1", "V2", "V3", "V5", "U7", "K1", "K2", "K3", "K4", "K5"]:
    ITENS[pid] = ("pergunta", PERGUNTAS, f'id: "{pid}"')
ITENS["voz_ia"] = ("portao_do_avaliador", TIPOS, '"voz_ia"')
ITENS["texto_confuso"] = ("portao_do_avaliador", TIPOS, '"texto_confuso"')
ITENS["humor_contra_cliente"] = ("portao_do_avaliador", TIPOS, '"humor_contra_cliente"')
for codigo in ["molde-a-mostra", "enumeracao-sem-verbo", "tempo-refrao", "termo-sem-explicacao", "post-longo", "titulo-cortado", "eu-na-frente", "personagem-sem-papel"]:
    ITENS[codigo] = ("portao_em_codigo", CLARO, f'"{codigo}"')
ITENS["causa-longa"] = ("portao_em_codigo", R16, '"causa-longa"')
ITENS["chamada-so-comentario"] = ("portao_em_codigo", R16, '"chamada-so-comentario"')
for codigo in ["gancho-abre-pelo-nome", "aponta-pro-nada", "caso-fora-de-ordem", "gancho-abstrato", "texto-se-anuncia", "rotulo-de-aula"]:
    ITENS[codigo] = ("portao_em_codigo", PORTAO, f'"{codigo}"')
ITENS["caso-raso"] = ("portao_em_codigo", ROTEIRO, '"caso-raso"')
for regra in ["REGRA_DA_FLUIDEZ", "REGRA_DO_PAPEL", "REGRA_DA_ACAO", "REGRA_DO_GANCHO_DIRETO", "REGRA_UMA_HISTORIA", "REGRA_DO_TITULO", "REGRA_DA_CAUSA", "REGRA_DA_LAMINA"]:
    ITENS[regra] = ("regua", REGUA, regra)
# Campos que o estrategista passou a devolver (dor, termos no texto claro; personagens e outra_historia na v2).
ITENS["ESTRATEGISTA.dor"] = ("estrategista", ESTRATEGISTA, "dor?: DorDoPost")
ITENS["ESTRATEGISTA.termos"] = ("estrategista", ESTRATEGISTA, "termos:")
ITENS["ESTRATEGISTA.personagens"] = ("estrategista", ESTRATEGISTA, "personagens:")
ITENS["ESTRATEGISTA.outra_historia"] = ("estrategista", ESTRATEGISTA, "outra_historia")
ITENS["MIN_CENAS_CASO"] = ("regua", "src/lib/motor/roteiro-regras.ts", "MIN_CENAS_CASO")


def primeiro_commit(arquivo: str, trecho: str):
    saida = subprocess.run(
        ["git", "log", "--reverse", "-S" + trecho, "--format=%h|%aI|%s", "--", arquivo],
        cwd=RAIZ, capture_output=True, text=True, check=True,
    ).stdout.strip().splitlines()
    if not saida:
        return None
    h, quando, assunto = saida[0].split("|", 2)
    return {"commit": h, "desde": quando, "assunto": assunto[:120]}


def main():
    itens = {}
    faltou = []
    for pid, (tipo, arquivo, trecho) in ITENS.items():
        achou = primeiro_commit(arquivo, trecho)
        if not achou:
            faltou.append(pid)
            continue
        itens[pid] = {"tipo": tipo, "arquivo": arquivo, **achou}
    # A regra que o Bruno aprovou em 07/10 (git: 21a66014) entrou no motor depois das duas leituras da R16.
    itens["RM-038ed41e"] = {"tipo": "regra_ligada", "arquivo": "data/regras-motor/regras.json", "commit": "21a66014", "desde": "2026-10-07T09:34:00-03:00", "assunto": "regra 038ed41e aprovada pelo Bruno e ligada pela prova curta"}
    SAIDA.parent.mkdir(parents=True, exist_ok=True)
    SAIDA.write_text(json.dumps(itens, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(itens)} itens em {SAIDA.relative_to(RAIZ)}")
    if faltou:
        print("sem commit achado:", ", ".join(faltou), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
