"""Rodada 15C, Fase 1, item 3 (Vitral): as fichas de design dos 24 posts que o Bruno marcou como referência.

Sem IA e sem abrir o Instagram: cada ficha tem SÓ o que o Bruno escreveu (a frase, os motivos e o "gosta de" do
cartão). Campo do ficha-modelo.json que ele não disse fica null, nunca inventado; o que foi preenchido traz em
`_evidencia` o trecho dele que sustenta. A leitura das frases (o que é design, o que é conteúdo, o que ele pediu para
mudar) está escrita à mão abaixo, cartão por cartão, para poder ser conferida.

    python3 scripts/r15c-fichas-design.py   ->  data/referencias-bruno/design/fichas.json
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
REF = RAIZ / "data/referencias-bruno"

# Por cartão (n): o que a frase dele diz de design, de conteúdo, o que pediu para mudar e os campos do modelo que
# as palavras dele sustentam (campo -> (valor, trecho)).
LEITURA = {
    1: dict(design=["foto real", "grifo", "fonte do título", "composição"], conteudo=["ataca um sentimento comum de quem tem o cargo"], mudar=[],
            campos={"foto_origem": ("real_cliente", "motivo: Foto real")}),
    11: dict(design=["imagem em todas as lâminas", "fonte do título", "par de fontes", "tratamento da foto"], conteudo=["gancho forte em todas as lâminas"],
             mudar=["a formatação (ele não disse qual)"], campos={"foto_presenca": ("todas", "imagens em todos")}),
    14: dict(design=[], conteudo=["ensina algo", "pega o emocional"], mudar=[], campos={}),
    16: dict(design=["foto atrás do texto"], conteudo=[], mudar=["trocar a fonte", "a foto atrás menos transparente"],
             campos={"fundo_tipo": ("foto_cheia", "colocaria a foto menos transparente atras")}),
    19: dict(design=["passo a passo", "o design (sem dizer o quê)"], conteudo=["alta taxa de salvamento"], mudar=[], campos={}),
    21: dict(design=[], conteudo=["pega o emocional"], mudar=[], campos={}),
    24: dict(design=["design bonito (sem dizer o quê)"], conteudo=["fala algo novo"], mudar=[], campos={}),
    25: dict(design=["design impactante", "paleta", "fonte do título"], conteudo=[], mudar=["diminuir o tamanho do texto", "grifar o que for mais importante"], campos={}),
    28: dict(design=["design bonito (sem dizer o quê)"], conteudo=["útil para as pessoas"], mudar=["cuidado com transparência demais nas fontes"], campos={}),
    29: dict(design=["fotos", "passo a passo"], conteudo=["envolve história", "impacto cultural"], mudar=[], campos={}),
    37: dict(design=["fonte do título", "paleta", "capa", "ritmo entre lâminas"], conteudo=["conta história", "gancho para arrastar"], mudar=[], campos={}),
    42: dict(design=["tweet"], conteudo=["tweet com história", "emocional do dinheiro"], mudar=[], campos={"arquetipo": ("print", "tweet com história")}),
    45: dict(design=["design bonito", "fonte bonita", "fonte do título", "tratamento da foto", "composição", "ritmo entre lâminas", "capa"], conteudo=[],
             mudar=["texto maior"], campos={}),
    49: dict(design=["imagens boas", "fontes boas", "fonte do título", "par de fontes", "ritmo entre lâminas", "composição"], conteudo=["gancho de curiosidade", "história boa"], mudar=[], campos={}),
    54: dict(design=["fotos boas"], conteudo=["gancho bom", "gatilho de curiosidade"], mudar=[], campos={}),
    57: dict(design=["tweet com imagens", "levar esse tipo de referência para todo post estilo tweet"], conteudo=["conta história"], mudar=[],
             campos={"arquetipo": ("print", "conta historia com tweet com imagens")}),
    63: dict(design=["várias imagens com uma frase no meio", "jovem"], conteudo=[], mudar=[], campos={}),
    65: dict(design=["o design (sem dizer o quê)"], conteudo=["assunto temporal"], mudar=[], campos={}),
    70: dict(design=["passo a passo com imagens"], conteudo=["alta taxa de salvamento"], mudar=["uma fonte mais cool"], campos={}),
    78: dict(design=["estilo de caneta"], conteudo=[], mudar=[], campos={}),
    80: dict(design=["imagem inicial como gancho"], conteudo=["história boa com poucas frases"], mudar=[], campos={}),
    83: dict(design=["tweet com foto atrás"], conteudo=[], mudar=[],
             campos={"arquetipo": ("print", "estilo de tweet com foto atras"), "fundo_tipo": ("foto_cheia", "tweet com foto atras")}),
    86: dict(design=["cores bonitas"], conteudo=[], mudar=["cuidado com muito texto"], campos={}),
    88: dict(design=["imagens de alta qualidade"], conteudo=["conta algo interessante"], mudar=["muito texto, diminuiria"], campos={}),
}

# Os campos do ficha-modelo.json que nenhuma frase sustenta ficam null (o Vitral não olhou as imagens: sem API).
NULOS = [
    "arquetipo", "fonte_titulo", "fonte_corpo", "contraste_peso", "caixa", "tamanho_titulo_px", "tamanho_corpo_px",
    "palavras_por_lamina", "paleta", "fundo_tipo", "foto_presenca", "foto_tratamento", "foto_origem", "grifo_estilo",
    "grifo_por_lamina", "grade", "capa_padrao", "lamina2_segunda_capa", "ritmo", "elemento_assinatura", "navegacao", "cta_estilo",
]


def principal() -> None:
    avaliacoes = json.loads((REF / "avaliacoes-bruno.json").read_text())["avaliacoes"]
    meta = {m["id"]: m for m in json.loads((REF / "dados/itens-avaliacao.json").read_text())}
    refs = [a for a in avaliacoes if a.get("referencia_design")]
    faltam = sorted(set(a["n"] for a in refs) - set(LEITURA))
    if faltam:
        raise SystemExit(f"cartões de referência sem leitura: {faltam}")
    fichas = []
    for a in refs:
        m = meta.get(a["id"], {})
        leitura = LEITURA[a["n"]]
        ficha = {
            "ref_id": a["id"],
            "n": a["n"],
            "arquivo_ou_link": a.get("permalink") or m.get("permalink"),
            "handle": f"@{a['usuario']}" if a.get("usuario") else None,
            "usuario": a.get("usuario"),
            "nicho": a.get("nicho"),
            "formato": a.get("formato"),
            "permalink": a.get("permalink") or m.get("permalink"),
            # Todos os 24 começam com "gosto": o lado feio do mural ainda não existe (ver padrao-visual.md).
            "gosto": "bonito",
            **{c: None for c in NULOS},
            "notas_gosto": a.get("frase") or None,
            "anti_padroes": "; ".join(leitura["mudar"]) or None,
            # O que ele marcou e escreveu, sem edição.
            "bruno": {
                "balde": a.get("balde"),
                "nota": a.get("nota"),
                "motivos": a.get("motivos") or [],
                "frase": a.get("frase") or "",
                "gosta_de": (a.get("design") or {}).get("gosta_de") or [],
                "frase_design": (a.get("design") or {}).get("frase") or "",
            },
            # A leitura da frase, separada em design e conteúdo (o padrão visual conta só o design).
            "design_destaques": leitura["design"],
            "conteudo_destaques": leitura["conteudo"],
            "pediu_para_mudar": leitura["mudar"],
            "_evidencia": {},
        }
        for campo, (valor, trecho) in leitura["campos"].items():
            ficha[campo] = valor
            ficha["_evidencia"][campo] = trecho
        fichas.append(ficha)
    destino = REF / "design/fichas.json"
    destino.write_text(json.dumps(fichas, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(fichas)} fichas em {destino.relative_to(RAIZ)}")


if __name__ == "__main__":
    principal()
