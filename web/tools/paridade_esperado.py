"""Calcula, com pandas e direto da base_escolas.xlsx, os números que o site precisa reproduzir.
Gera web/tools/paridade_esperado.json, lido por paridade.test.ts. Também confere os números publicados no README."""
import json
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
d = pd.read_excel(RAIZ / "base_escolas.xlsx", "Escolas")

# números do README / conclusões (escritos à mão no relatório): a base tem de bater com eles
README = {"escolas": 29630, "alunos": 6868701,
          "porSelo": {"Kepler": [11280, 2215727, 2057], "Uno": [8733, 1870361, 1337],
                      "Farias Brito": [1327, 824859, 551], "Compartilha": [8290, 1957754, 1594]},
          "prioridadeA": 5539}
assert len(d) == README["escolas"], len(d)
assert int(d["Alunos"].sum()) == README["alunos"], d["Alunos"].sum()
for s, (e, a, p) in README["porSelo"].items():
    x = d[d["Selo"] == s]
    assert (len(x), int(x["Alunos"].sum()), int((x["Prioridade"] == "A").sum())) == (e, a, p), s
assert int((d["Prioridade"] == "A").sum()) == README["prioridadeA"]


def cruz(col, quebra="Selo"):
    t = d.groupby([col, quebra]).size().unstack(fill_value=0)
    pct = t.div(t.sum(axis=1), axis=0)
    return {str(k): {str(q): [int(t.loc[k, q]), round(float(pct.loc[k, q]), 6)] for q in t.columns} for k in t.index}


casos = []
def caso(nome, filtros):
    x = d
    for c, vals in filtros.items():
        x = x[x[c].isin(vals)]
    casos.append({"nome": nome, "filtros": filtros, "escolas": len(x), "alunos": int(x["Alunos"].sum()),
                  "prioridadeA": int((x["Prioridade"] == "A").sum()),
                  "indicacaoClara": round(float((x["Indicação"] == "Clara").mean()) if len(x) else 0, 6),
                  "porSelo": {s: int((x["Selo"] == s).sum()) for s in ["Kepler", "Uno", "Farias Brito", "Compartilha"]}})

caso("sem filtro", {})
caso("SP", {"UF": ["SP"]})
caso("SP prioridade A Uno", {"UF": ["SP"], "Prioridade": ["A"], "Selo": ["Uno"]})
caso("Nordeste e Sul com médio", {"Região": ["Nordeste", "Sul"], "Ensino Médio": ["Sim"]})
caso("cluster pequenas e equipadas", {"Cluster": ["Pequenas e equipadas"]})
caso("renda até 1.200", {"Faixa de Renda": [v for v in d["Faixa de Renda"].unique() if "1.200" in v and "a" not in v.split("1.200")[0][-3:]][:1]})

uf_lider = d.groupby("UF")["Selo"].agg(lambda s: s.value_counts().idxmax()).to_dict()
enem = d.groupby("Selo")["Nota ENEM"].mean().round(6).to_dict()
maiores_a = d[d["Prioridade"] == "A"].nlargest(5, "Alunos")["Código INEP"].astype(str).tolist()

out = {"casos": casos, "regiao": cruz("Região"), "renda": cruz("Faixa de Renda"), "porte": cruz("Porte"),
       "cluster": cruz("Cluster"), "ufLider": uf_lider, "enemPorSelo": enem, "maioresA": maiores_a,
       "faixasRenda": sorted(d["Faixa de Renda"].unique().tolist())}
json.dump(out, open(Path(__file__).with_name("paridade_esperado.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("README confere; casos:", [(c["nome"], c["escolas"]) for c in casos])
