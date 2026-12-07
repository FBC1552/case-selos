"""
Monta a base do Power BI: uma linha por escola privada, com a nota (0 a 100) em cada selo e o selo indicado.
Uso: python 3_base_e_selos.py <pasta censo2025> <enem2025_por_escola.csv> <renda_municipio.csv> <saida.xlsx>
Para mudar a regra, mexa so nos PESOS abaixo e rode de novo.
"""
import os, sys
import numpy as np, pandas as pd

PESOS = {
    "Kepler":       {"Renda do município (menor)": 45, "Estrutura física (mais simples)": 35, "Alunos por professor (mais)": 20},
    "Uno":          {"Computadores, notebooks e tablets por aluno": 35, "Notebooks e tablets por aluno": 20, "Lousas digitais por sala": 15,
                     "TVs e projetores por sala": 15, "Internet para alunos e para ensino": 15},
    "Farias Brito": {"Nota média no ENEM 2025": 50, "Participação no ENEM": 20, "Peso do ensino médio na escola": 15, "Faz exame de seleção": 15},
    "Compartilha":  {"Professores com pós-graduação": 35, "Coordenadores e apoio pedagógico por turma": 25, "Professores com formação continuada": 15,
                     "Estrutura física (mais completa)": 15, "Gestores com pós-graduação": 10},
}
FONTE = {"Renda do município (menor)": "IBGE, Censo 2022", "Nota média no ENEM 2025": "INEP, ENEM 2025", "Participação no ENEM": "INEP, ENEM e Censo 2025"}
MIN_ENEM = 10        # alunos com todas as notas para a media da escola valer
SEM_FORMACAO = ["SP"]   # estados em que a formacao continuada parece mal preenchida no Censo: o criterio nao conta la
CLARA = 10           # diferenca minima (pontos) entre o 1o e o 2o selo
SELOS = list(PESOS)
INFRA = ("IN_AUDITORIO IN_BIBLIOTECA IN_LABORATORIO_CIENCIAS IN_LABORATORIO_INFORMATICA IN_PATIO_COBERTO IN_PISCINA IN_QUADRA_ESPORTES_COBERTA "
         "IN_REFEITORIO IN_SALA_ATELIE_ARTES IN_SALA_MUSICA_CORAL IN_SALA_ESTUDIO_DANCA IN_SALA_MULTIUSO IN_SALA_PROFESSOR IN_AREA_VERDE IN_SALA_ATENDIMENTO_ESPECIAL").split()


# colunas brutas que vão para a base (o resto é calculado no Power BI)
BRUTAS = ["CO_ENTIDADE", "NO_ENTIDADE", "NO_REGIAO", "SG_UF", "NO_UF", "CO_MUNICIPIO", "NO_MUNICIPIO", "TP_CATEGORIA_ESCOLA_PRIVADA", "NU_CNPJ_MANTENEDORA",
          "QT_MAT_INF", "QT_MAT_FUND", "QT_MAT_MED", "QT_MAT_MED_EAD", "QT_MAT_MED_3", "QT_DOC_BAS", "QT_TUR_BAS", "QT_SALAS_UTILIZADAS",
          "QT_DESKTOP_ALUNO", "QT_COMP_PORTATIL_ALUNO", "QT_TABLET_ALUNO", "QT_EQUIP_LOUSA_DIGITAL", "IN_EQUIP_LOUSA_DIGITAL", "QT_EQUIP_MULTIMIDIA", "QT_EQUIP_TV",
          "IN_INTERNET_ALUNOS", "IN_INTERNET_APRENDIZAGEM", "IN_EXAME_SELECAO",
          "QT_DOC_BAS_ESCO_SUP_GRAD", "QT_DOC_BAS_ESCO_SUP_POS_NENHUM", "QT_DOC_BAS_ESPEC_NENHUM", "QT_PROF_COORDENADOR", "QT_PROF_PEDAGOGIA",
          "QT_GEST_BAS", "QT_GEST_BAS_ESCO_SUP_GRAD", "QT_GEST_BAS_ESCO_SUP_POS_NENHUM", "RENDA", "MEDIA", "N"] + INFRA


def carregar(pasta, enem, renda):
    rd = lambda n: pd.read_csv(os.path.join(pasta, n), sep=";", encoding="latin1", low_memory=False)
    e = rd("Tabela_Escola_2025_V2.csv")
    e = e[(e.TP_DEPENDENCIA == 4) & (e.TP_SITUACAO_FUNCIONAMENTO == 1)]
    for n in ("Tabela_Matricula_2025_V2.csv", "Tabela_Docente_2025_V2.csv", "Tabela_Turma_2025_V2.csv", "Tabela_Gestor_Escolar_2025_v2.csv"):
        t = rd(n)
        e = e.merge(t[["CO_ENTIDADE"] + [c for c in t if c.startswith("QT_")]], on="CO_ENTIDADE", how="left")
    funil = [("Privadas em atividade", len(e))]
    e = e[e[["QT_MAT_INF", "QT_MAT_FUND", "QT_MAT_MED"]].fillna(0).sum(axis=1) > 0]; funil.append(("Do infantil ao médio", len(e)))
    e = e[e.IN_PODER_PUBLICO_PARCERIA == 0]; funil.append(("Sem convênio público", len(e)))
    e = e[e.IN_MANT_ESCOLA_PRIVADA_SIST_S == 0]; funil.append(("Sem Sistema S", len(e)))
    # so alunos presenciais: o medio a distancia (EaD) nao usa a sala, os professores nem os equipamentos da escola
    e["QT_MAT_MED_ORIGINAL"] = e.QT_MAT_MED
    e["QT_MAT_MED"] = (e.QT_MAT_MED.fillna(0) - e.QT_MAT_MED_EAD.fillna(0)).clip(lower=0)
    e["ALUNOS"] = e[["QT_MAT_INF", "QT_MAT_FUND", "QT_MAT_MED"]].fillna(0).sum(axis=1)
    e = e[e.ALUNOS > 0]; funil.append(("Sem escolas só EaD", len(e)))
    e = e.merge(pd.read_csv(enem), left_on="CO_ENTIDADE", right_on="CO_ESCOLA", how="left")
    return e.merge(pd.read_csv(renda), on="CO_MUNICIPIO", how="left").reset_index(drop=True), funil


def indicadores(x):
    q = lambda c: x[c].where(x[c] < 88888)                      # 88888 = codigo do INEP para valor extremo
    div = lambda a, b: (a / b.where(b > 0)).replace([np.inf], np.nan)
    i = pd.DataFrame(index=x.index)
    i["renda"] = x.RENDA
    i["infra"] = (x[INFRA] == 1).sum(axis=1)
    i["al_prof"] = div(x.ALUNOS, x.QT_DOC_BAS)
    moveis = q("QT_COMP_PORTATIL_ALUNO") + q("QT_TABLET_ALUNO")
    i["disp"] = div(q("QT_DESKTOP_ALUNO") + moveis, x.ALUNOS)
    i["moveis"] = div(moveis, x.ALUNOS)
    i["lousa"] = div(q("QT_EQUIP_LOUSA_DIGITAL"), x.QT_SALAS_UTILIZADAS)
    i["projetor"] = div(q("QT_EQUIP_MULTIMIDIA") + q("QT_EQUIP_TV"), x.QT_SALAS_UTILIZADAS)
    i["internet"] = (x.IN_INTERNET_ALUNOS == 1).astype(int) + (x.IN_INTERNET_APRENDIZAGEM == 1).astype(int)
    i["enem"] = x.MEDIA.where(x.N >= MIN_ENEM)
    i["part"] = div(x.N, x.QT_MAT_MED_3).clip(0, 1)
    i["p_medio"] = x.QT_MAT_MED / x.ALUNOS
    i["exame"] = (x.IN_EXAME_SELECAO == 1).astype(int)
    i["pos"] = div(x.QT_DOC_BAS_ESCO_SUP_GRAD - x.QT_DOC_BAS_ESCO_SUP_POS_NENHUM, x.QT_DOC_BAS)
    i["formcont_censo"] = 1 - div(x.QT_DOC_BAS_ESPEC_NENHUM, x.QT_DOC_BAS)
    i["formcont"] = i.formcont_censo.where(~x.SG_UF.isin(SEM_FORMACAO))
    i["coord"] = div(q("QT_PROF_COORDENADOR") + q("QT_PROF_PEDAGOGIA"), x.QT_TUR_BAS)
    i["gestor_pos"] = div(x.QT_GEST_BAS_ESCO_SUP_GRAD - x.QT_GEST_BAS_ESCO_SUP_POS_NENHUM, x.QT_GEST_BAS).clip(0, 1)
    return i


COLUNA = {"Renda do município (menor)": ("renda", -1), "Estrutura física (mais simples)": ("infra", -1), "Alunos por professor (mais)": ("al_prof", 1),
          "Computadores, notebooks e tablets por aluno": ("disp", 1), "Notebooks e tablets por aluno": ("moveis", 1), "Lousas digitais por sala": ("lousa", 1),
          "TVs e projetores por sala": ("projetor", 1), "Internet para alunos e para ensino": ("internet", 1), "Nota média no ENEM 2025": ("enem", 1),
          "Participação no ENEM": ("part", 1), "Peso do ensino médio na escola": ("p_medio", 1), "Faz exame de seleção": ("exame", 1),
          "Professores com pós-graduação": ("pos", 1), "Coordenadores e apoio pedagógico por turma": ("coord", 1),
          "Professores com formação continuada": ("formcont", 1), "Estrutura física (mais completa)": ("infra", 1), "Gestores com pós-graduação": ("gestor_pos", 1)}


def notas(i, pesos):
    """Compara cada escola so com as do mesmo grupo (com ou sem nota de ENEM) e devolve o percentil em cada selo."""
    grupo = i.enem.notna()
    pct = lambda s: s.groupby(grupo).rank(pct=True) * 100
    out = {}
    for selo, crit in pesos.items():
        num = den = 0
        for nome, w in crit.items():
            col, sinal = COLUNA[nome]
            p = pct(i[col] * sinal)
            num, den = num + p.fillna(0) * w, den + p.notna() * w   # criterio sem dado nao conta contra a escola
        n = num / den
        if selo == "Farias Brito":
            n = n.where(grupo)                                       # so entra quem tem nota de ENEM
        out[selo] = pct(n)
    return pd.DataFrame(out)


def escolher(n):
    v = n.fillna(-1).values
    o = np.argsort(-v, axis=1)
    s = np.array(n.columns)
    return s[o[:, 0]], s[o[:, 1]], np.take_along_axis(v, o[:, :1], 1)[:, 0], np.take_along_axis(v, o[:, :1], 1)[:, 0] - np.take_along_axis(v, o[:, 1:2], 1)[:, 0]


# indicadores usados para achar os clusters (sem formacao continuada, por causa de Sao Paulo, e sem ENEM, que so 20% das escolas tem)
CLUSTER = ["renda", "infra", "al_prof", "disp", "moveis", "lousa", "projetor", "internet", "pos", "coord", "gestor_pos", "alunos", "p_medio"]
GRUPOS = ["Grandes e completas", "Médias e populares", "Pequenas e equipadas", "Pequenas e simples"]


def clusters(i, alunos):
    """K-means com 4 grupos, sem olhar para os selos. Devolve o nome do grupo e 2 eixos (PCA) para desenhar as escolas."""
    from sklearn.cluster import KMeans
    from sklearn.decomposition import PCA
    from sklearn.metrics import silhouette_score
    i = i.assign(alunos=alunos)
    R = i[CLUSTER].rank(pct=True).fillna(.5)
    l = KMeans(4, n_init=20, random_state=0).fit_predict(R)
    sil = silhouette_score(R, l, sample_size=8000, random_state=0); print("silhueta dos clusters: %.3f" % sil)
    m = i.groupby(l)[["alunos", "renda", "disp"]].median()
    nome = {m.alunos.idxmax(): GRUPOS[0]}                            # o nome vem do perfil, nao do numero do grupo
    resto = m.drop(list(nome)); nome[resto.alunos.idxmax()] = GRUPOS[1]
    resto = m.drop(list(nome)); nome[resto.disp.idxmax()] = GRUPOS[2]; nome[resto.disp.idxmin()] = GRUPOS[3]
    assert len(nome) == 4
    pca = PCA(2, random_state=0).fit(R); xy = pca.transform(R)
    c = pd.DataFrame(pca.components_, columns=CLUSTER)
    sinal = [np.sign(c.loc[0, "infra"]), np.sign(c.loc[1, "disp"])]
    print("eixos (PCA), variancia", pca.explained_variance_ratio_.round(2)); print((c.mul(sinal, axis=0)).round(2).T.to_string())
    return pd.Series(l, index=i.index).map(nome), xy * sinal, sil


if __name__ == "__main__":
    x, funil = carregar(*sys.argv[1:4])
    i = indicadores(x); n = notas(i, PESOS)
    selo, segundo, ader, dif = escolher(n)
    # conferencias
    iguais = {k: {c: 1 for c in v} for k, v in PESOS.items()}
    estab = (escolher(notas(i, iguais))[0] == selo).mean()
    from scipy.optimize import linear_sum_assignment
    from sklearn.cluster import KMeans
    from sklearn.metrics import silhouette_score
    Z = n.fillna(0).values; km = KMeans(4, n_init=20, random_state=0).fit(Z)
    ct = pd.crosstab(km.labels_, selo); a, b = linear_sum_assignment(-ct.values); acordo = ct.values[a, b].sum() / len(x)
    print("funil", funil); print("mesmo selo com pesos iguais: %.3f | acordo com k-means (4 grupos): %.3f | silhueta %.3f" % (estab, acordo, silhouette_score(Z, km.labels_, sample_size=8000, random_state=0)))

    grupo, xy, sil = clusters(i, x.ALUNOS)
    amostra = pd.Series(False, index=x.index); amostra[x.sample(3000, random_state=0).index] = True
    clara = np.where(dif >= CLARA, "Clara", "Disputada")
    al = x.ALUNOS
    prior = np.select([(al >= 200) & (ader >= 75) & (clara == "Clara"), (al >= 200)], ["A", "B"], "C")
    raiz = pd.to_numeric(x.NU_CNPJ_MANTENEDORA, errors="coerce"); raiz = (raiz.where((raiz > 0) & (raiz < 99999999999999)) // 10**6)
    tam = raiz.map(raiz.value_counts())
    maior = x.assign(r=raiz).sort_values("ALUNOS", ascending=False).drop_duplicates("r").set_index("r").NO_ENTIDADE
    d = pd.DataFrame({
        "Código INEP": x.CO_ENTIDADE, "Escola": x.NO_ENTIDADE.str.strip(), "Região": x.NO_REGIAO, "UF": x.SG_UF, "Estado": x.NO_UF, "Município": x.NO_MUNICIPIO,
        "Tipo": x.TP_CATEGORIA_ESCOLA_PRIVADA.map({1: "Particular", 2: "Comunitária", 3: "Confessional", 4: "Filantrópica"}),
        "Porte": pd.cut(al, [0, 100, 200, 500, 1000, 1e9], labels=["Até 100", "101 a 200", "201 a 500", "501 a 1.000", "Mais de 1.000"]).astype(str),
        "Porte Ordem": pd.cut(al, [0, 100, 200, 500, 1000, 1e9], labels=[1, 2, 3, 4, 5]).astype(int),
        "Ensino Médio": np.where(x.QT_MAT_MED > 0, "Sim", "Não"),
        "Faixa de Renda": pd.cut(i.renda, [0, 1200, 2000, 1e9], labels=["Até R$ 1.200", "R$ 1.200 a 2.000", "Acima de R$ 2.000"]).astype(str),
        "Faixa Renda Ordem": pd.cut(i.renda, [0, 1200, 2000, 1e9], labels=[1, 2, 3]).astype(int),
        "Alunos": al.astype(int), "Alunos no Médio": x.QT_MAT_MED.fillna(0).astype(int), "Professores": x.QT_DOC_BAS, "Turmas": x.QT_TUR_BAS,
        "Renda do Município": i.renda.round(2), "Nota ENEM": i.enem.round(1), "Alunos no ENEM": x.N.where(x.N >= MIN_ENEM),
        "Dispositivos por 100 Alunos": (i.disp * 100).round(2), "Tem Lousa Digital": (x.IN_EQUIP_LOUSA_DIGITAL == 1).astype(int),
        "% Professores com Pós": i.pos.round(4), "% Formação Continuada": i.formcont.round(4), "Coordenação por Turma": i.coord.round(3), "Itens de Estrutura": i.infra,
        "Nota Kepler": n["Kepler"].round(1), "Nota Uno": n["Uno"].round(1), "Nota Farias Brito": n["Farias Brito"].round(1), "Nota Compartilha": n["Compartilha"].round(1),
        "Cluster": grupo, "Eixo X": np.where(amostra, xy[:, 0].round(3), np.nan), "Eixo Y": np.where(amostra, xy[:, 1].round(3), np.nan),
        "Selo": selo, "Aderência": ader.round(1), "Segundo Selo": segundo, "Diferença": dif.round(1), "Indicação": clara, "Prioridade": prior,
        "Rede": np.where(tam >= 2, raiz.map(maior).fillna("").astype(str).str.strip(), "Escola única"), "Escolas na Rede": tam.fillna(1).astype(int)})
    crit = pd.DataFrame([(s, k, w, FONTE.get(k, "INEP, Censo Escolar 2025")) for s, c in PESOS.items() for k, w in c.items()], columns=["Selo", "Critério", "Peso", "Fonte"])
    sel = pd.DataFrame({"Selo": SELOS, "Ordem": [1, 2, 3, 4], "Perfil": ["Mercado mais popular", "Escolas mais tecnológicas", "Foco em ENEM e vestibular", "Estrutura pedagógica forte"]})
    gru = pd.DataFrame({"Cluster": GRUPOS, "Ordem": [1, 2, 3, 4]})
    # observacao sobre o Censo: media por escola em cada estado
    fc = i.formcont_censo.groupby(x.SG_UF).mean(); ou = fc.drop(SEM_FORMACAO)
    obs = pd.DataFrame([("SP", fc["SP"]), ("Menor", ou.min()), ("Maior", ou.max()), ("Parte das escolas", (x.SG_UF == "SP").mean()),
                        ("Mesmo selo com pesos iguais", estab), ("Silhueta dos clusters", sil)], columns=["Item", "Valor"])
    print(obs)
    fun = pd.DataFrame([(k + 1, a, b) for k, (a, b) in enumerate(funil)], columns=["Ordem", "Etapa", "Escolas"])
    # A base sai BRUTA: colunas do INEP/IBGE como vieram + o cluster (modelo k-means, só existe aqui).
    # Indicadores, percentis, notas e rede são calculados no Power Query; selo, indicação, prioridade, porte e faixas em DAX.
    # O resultado deste script (d) fica como referência para conferir o Power BI: dados/referencia_python.csv.
    x2 = x.assign(QT_MAT_MED=x.QT_MAT_MED_ORIGINAL)
    bruto = x2[BRUTAS].rename(columns={"MEDIA": "ENEM_MEDIA", "N": "ENEM_N"})
    bruto["CLUSTER"] = grupo.values
    bruto["EIXO_X"] = d["Eixo X"].values; bruto["EIXO_Y"] = d["Eixo Y"].values
    crit["Indicador"] = [COLUNA[k][0] for k in crit["Critério"]]
    crit["Sentido"] = [COLUNA[k][1] for k in crit["Critério"]]
    os.makedirs("dados", exist_ok=True); d.to_csv("dados/referencia_python.csv", index=False, encoding="utf-8")
    with pd.ExcelWriter(sys.argv[4], engine="openpyxl") as w:
        band = pd.read_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "regras", "bandeiras.csv"), sep=";")
        for nome, t in (("Escolas", bruto), ("Selos", sel), ("Criterios", crit), ("Funil", fun), ("Clusters", gru), ("Observacao", obs), ("Bandeiras", band)):
            t.to_excel(w, sheet_name=nome, index=False)
    pd.set_option("display.width", 220); pd.set_option("display.max_columns", 30)
    g = d.groupby("Selo")
    print(pd.concat([g.size().rename("escolas"), g.Alunos.sum(), g[["Alunos", "Renda do Município", "Nota ENEM", "Dispositivos por 100 Alunos", "% Professores com Pós", "% Formação Continuada", "Coordenação por Turma", "Itens de Estrutura"]].median().round(2)], axis=1))
    print(d[d["Nota ENEM"].notna()].Selo.value_counts().to_dict(), "| indicacao", d["Indicação"].value_counts().to_dict(), "| prioridade", d.Prioridade.value_counts().to_dict())
    print(pd.crosstab(d["Região"], d.Selo, normalize="index").round(2))
    print(pd.crosstab(d["UF"], d.Selo, normalize="index").round(2).loc[["SP", "RJ", "MG", "PR", "SC", "RS"]])
    print(pd.crosstab(d["Cluster"], d.Selo, normalize="index").round(2)); print(d.groupby("Cluster")[["Alunos", "Renda do Município", "Nota ENEM", "Dispositivos por 100 Alunos", "% Professores com Pós", "Itens de Estrutura"]].median().assign(n=d.Cluster.value_counts()))
