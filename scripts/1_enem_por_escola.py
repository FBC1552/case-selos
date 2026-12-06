"""Media do ENEM 2025 por escola. Uso: python 1_enem_por_escola.py <zip do ENEM> <saida.csv>"""
import subprocess, sys
import pandas as pd
ZIP, OUT = sys.argv[1:3]
SETE = r"C:\Program Files\7-Zip\7z.exe"
NOTAS = ["NU_NOTA_CN", "NU_NOTA_CH", "NU_NOTA_LC", "NU_NOTA_MT", "NU_NOTA_REDACAO"]
PRES = ["TP_PRESENCA_CN", "TP_PRESENCA_CH", "TP_PRESENCA_LC", "TP_PRESENCA_MT"]
p = subprocess.Popen([SETE, "e", ZIP, "-so", r"microdados_enem_2025\DADOS\RESULTADOS_2025.csv"], stdout=subprocess.PIPE)
partes, linhas, com_escola = [], 0, 0
for d in pd.read_csv(p.stdout, sep=";", encoding="latin1", usecols=["CO_ESCOLA", "TP_DEPENDENCIA_ADM_ESC"] + NOTAS + PRES, chunksize=500_000):
    linhas += len(d)
    d = d[d.CO_ESCOLA.notna()]
    com_escola += len(d)
    d = d[(d[PRES] == 1).all(axis=1) & d[NOTAS].notna().all(axis=1)]   # fez as duas provas e a redacao
    d["MEDIA"] = d[NOTAS].mean(axis=1)
    g = d.groupby("CO_ESCOLA")[NOTAS + ["MEDIA"]].sum()
    g["N"] = d.groupby("CO_ESCOLA").size()
    partes.append(g)
t = pd.concat(partes).groupby(level=0).sum()
for c in NOTAS + ["MEDIA"]:
    t[c] = t[c] / t.N
t.index = t.index.astype("int64")
t.reset_index().to_csv(OUT, index=False)
print("linhas", linhas, "| com codigo de escola", com_escola, "| escolas", len(t), "| alunos validos", int(t.N.sum()))
