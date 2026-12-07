"""Exporta a V3 (base + Power BI + documentação) para os arquivos que o site e o chatbot usam.

Só lê a V3; nunca roda o 4_gerar_powerbi.py nem altera o relatório.
Uso: python web/tools/exportar.py            (a partir da pasta versao3)

Saídas (web/public/dados e web/conhecimento):
  escolas.json     base colunar (textos repetidos viram índices de dicionário)
  tabelas.json     Selos, Critérios, Funil, Clusters, Observação, cores
  manifesto.json   páginas e visuais do relatório: tipo, posição, campos e textos
  dicionario.json  colunas (com descrição), medidas (DAX + descrição) e glossário
  conhecimento/*.json  trechos de texto para o índice do chatbot
O nome da empresa é trocado em todos os textos (o site não cita o nome).
"""
import json, math, re, sys
from pathlib import Path

import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
WEB = RAIZ / "web"
SAI = WEB / "public" / "dados"
CON = WEB / "conhecimento"
REL = next((RAIZ / "powerbi").glob("*.Report")) / "definition"
MOD = next((RAIZ / "powerbi").glob("*.SemanticModel")) / "definition"

# ---- nome da empresa fora de tudo ----
TROCAS = [
    (r"Selos Sant[i]llana", "Case Selos"),
    (r"dos quatro selos da Sant[i]llana", "dos quatro selos"),
    (r"da Sant[i]llana", "da empresa"),
    (r"Sant[i]llana", "a empresa"),
]


def limpa(s):
    if not isinstance(s, str):
        return s
    for a, b in TROCAS:
        s = re.sub(a, b, s)
    return s


def sem_empresa(obj):
    """Garante que nenhum texto exportado cite a empresa."""
    t = json.dumps(obj, ensure_ascii=False)
    assert "antillana" not in t, "nome da empresa sobrou em: " + t[max(0, t.find("antillana") - 80):][:200]


COR = {"Kepler": "#eb6834", "Uno": "#2a78d6", "Farias Brito": "#4a3aa7", "Compartilha": "#1baf7a"}
COR_C = {"Grandes e completas": "#b5307c", "Médias e populares": "#eda100",
         "Pequenas e equipadas": "#12a5c8", "Pequenas e simples": "#4f7a00"}

# Descrição das colunas (não há /// nas colunas do modelo). Base: docs/raciocinio.md e scripts/3_base_e_selos.py.
DESC_COL = {
    "Código INEP": "Código da escola no INEP (Censo Escolar).",
    "Escola": "Nome da escola no Censo Escolar 2025.",
    "Região": "Região do Brasil.", "UF": "Sigla do estado.", "Estado": "Nome do estado.",
    "Município": "Município da escola.",
    "Tipo": "Categoria da escola privada no Censo (particular, confessional, comunitária, filantrópica).",
    "Porte": "Faixa de alunos presenciais do infantil ao médio.",
    "Porte Ordem": "Ordem das faixas de porte, para ordenar gráficos.",
    "Ensino Médio": "Se a escola tem alunos presenciais no ensino médio (Sim/Não).",
    "Faixa de Renda": "Faixa da renda domiciliar per capita média do município (IBGE, Censo 2022).",
    "Faixa Renda Ordem": "Ordem das faixas de renda, para ordenar gráficos.",
    "Alunos": "Alunos presenciais do infantil ao médio (matrículas a distância ficam fora).",
    "Alunos no Médio": "Alunos presenciais do ensino médio.",
    "Professores": "Docentes da escola.", "Turmas": "Turmas da escola.",
    "Renda do Município": "Renda domiciliar per capita média do município, em reais (IBGE, Censo 2022, SIDRA 10295).",
    "Nota ENEM": "Nota média da escola no ENEM 2025, só de quem fez todas as provas e a redação. Vazio quando não há participantes suficientes.",
    "Alunos no ENEM": "Participantes do ENEM 2025 da escola usados na nota média.",
    "Dispositivos por 100 Alunos": "Computadores, notebooks e tablets para alunos a cada 100 alunos.",
    "Tem Lousa Digital": "1 se a escola tem lousa digital, 0 se não.",
    "% Professores com Pós": "Parte dos professores com pós-graduação.",
    "% Formação Continuada": "Parte dos professores com formação continuada (em SP fica fora da nota, por provável falha no Censo).",
    "Coordenação por Turma": "Coordenadores e apoio pedagógico por turma.",
    "Itens de Estrutura": "Quantidade de itens de estrutura física da escola (biblioteca, laboratórios, quadra etc.).",
    "Nota Kepler": "Nota de 0 a 100 da escola no selo Kepler (mercado popular).",
    "Nota Uno": "Nota de 0 a 100 da escola no selo Uno (tecnologia).",
    "Nota Farias Brito": "Nota de 0 a 100 no selo Farias Brito (ENEM e vestibular). Vazia em escola sem ensino médio.",
    "Nota Compartilha": "Nota de 0 a 100 no selo Compartilha (estrutura pedagógica).",
    "Cluster": "Grupo da clusterização independente, que não olha para os selos.",
    "Eixo X": "Posição da escola no gráfico de clusters: mais estrutura e mais alunos para a direita.",
    "Eixo Y": "Posição da escola no gráfico de clusters: mais equipamentos por aluno para cima.",
    "Selo": "Selo indicado: o de maior nota. Nenhuma escola tem selo na base; é uma indicação.",
    "Aderência": "Nota do selo indicado (a maior das quatro).",
    "Segundo Selo": "Selo com a segunda maior nota.",
    "Diferença": "Pontos entre a nota do selo indicado e a do segundo selo.",
    "Indicação": "Clara quando a diferença para o segundo selo é de 10 pontos ou mais; senão, Disputada.",
    "Prioridade": "A: 200 alunos ou mais, aderência 75 ou mais e indicação clara. B e C nas faixas abaixo.",
    "Mantenedora": "Escolas com a mesma raiz de CNPJ da mantenedora, pelo nome da maior escola; 'Escola única' se só há uma.",
    "Escolas na Mantenedora": "Quantidade de escolas da mesma mantenedora na base.",
    "Bandeira": "Rede identificada pelo nome da escola (Adventista, Marista, Anglo...), pela tabela regras/bandeiras.csv; vazio se não há.",
    "Tipo de Bandeira": "Rede confessional, franquia ou rede, rede comunitária, ou sistema de ensino no nome.",
}

GLOSSARIO = {
    "Selo": "Uma das quatro linhas de material: Kepler (mercado popular), Uno (tecnologia), Farias Brito (ENEM e vestibular) e Compartilha (estrutura pedagógica). Nenhuma escola tem selo na base: o selo é indicado pela maior nota.",
    "Nota do selo": "Cada selo tem critérios com pesos que somam 100. A escola recebe de 0 a 100 em cada selo.",
    "Aderência": "A maior das quatro notas, ou seja, a nota do selo indicado.",
    "Indicação clara": "Quando o primeiro selo fica 10 pontos ou mais à frente do segundo.",
    "Indicação disputada": "Quando a diferença para o segundo selo é menor que 10 pontos.",
    "Prioridade A": "Escola com 200 alunos ou mais, aderência de 75 ou mais e indicação clara.",
    "Cluster": "Grupo encontrado por uma clusterização que não olha para os selos; serve de conferência independente da regra.",
    "Mantenedora": "Escolas com o mesmo CNPJ raiz de mantenedora; um contrato leva o selo a várias escolas de uma vez.",
    "Bandeira": "Rede reconhecida pelo nome da escola (ex.: Adventista tem várias mantenedoras); regra em regras/bandeiras.csv.",
    "Origem dos números": "Cluster vem do script Python (k-means). Indicadores, notas, mantenedora e bandeira vêm do Power Query. Selo, aderência, indicação, prioridade, porte e faixa de renda são colunas DAX.",
    "Alunos presenciais": "Só alunos presenciais contam; o ensino médio a distância foi descontado e 18 escolas só EaD saíram.",
}


def num(v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def bandeiras(nomes):
    """Mesma regra do Power Query: palavra inteira no nome, primeira linha de regras/bandeiras.csv que bater."""
    import re as _re
    r = pd.read_csv(RAIZ / "regras" / "bandeiras.csv", sep=";")
    regras = [(b, tp, [" " + w + " " for w in ps.split("|")]) for b, tp, ps in r[["Bandeira", "Tipo", "Palavras"]].itertuples(index=False)]
    out_b, out_t = [], []
    for n in nomes:
        s = " " + " ".join(_re.sub(r"[^A-Z0-9]", " ", str(n).upper()).split()) + " "
        hit = next(((b, tp) for b, tp, ws in regras if any(w in s for w in ws)), (None, None))
        out_b.append(hit[0]); out_t.append(hit[1])
    return out_b, out_t


def exportar_escolas(xl):
    # A base do Power BI é crua; o site usa a tabela final que o script 3 grava para conferência (mesmas regras do PQ/DAX).
    d = pd.read_csv(RAIZ / "dados" / "referencia_python.csv", dtype={"Código INEP": str})
    d = d.rename(columns={"Rede": "Mantenedora", "Escolas na Rede": "Escolas na Mantenedora"})
    d["Bandeira"], d["Tipo de Bandeira"] = bandeiras(d["Escola"])
    cols, dic = {}, {}
    for c in d.columns:
        s = d[c]
        if s.dtype == object:
            vals = sorted(s.dropna().unique().tolist())
            if len(vals) <= 6000 and c not in ("Escola",):
                idx = {v: i for i, v in enumerate(vals)}
                dic[c] = vals
                cols[c] = [None if pd.isna(v) else idx[v] for v in s]
                continue
            cols[c] = [None if pd.isna(v) else limpa(v) for v in s]
        else:
            cols[c] = [num(v) for v in s.tolist()]
    out = {"linhas": len(d), "colunas": list(d.columns), "dic": dic, "dados": cols}
    return out, d


def exportar_tabelas(xl):
    t = {}
    for s in ["Selos", "Criterios", "Funil", "Clusters", "Observacao"]:
        df = xl.parse(s)
        t[s] = [{k: num(v) if not isinstance(v, str) else limpa(v) for k, v in r.items()} for r in df.to_dict("records")]
    t["cores_selo"] = COR
    t["cores_cluster"] = COR_C
    return t


# ---- relatório (PBIR) ----
def textos(o, acc):
    """Junta os trechos de texto de um visual (caixas de texto, títulos, rótulos de botão)."""
    if isinstance(o, dict):
        if "textRuns" in o:
            acc.append("".join(r.get("value", "") for r in o["textRuns"]))
        for k, v in o.items():
            if k == "text" and isinstance(v, dict):
                lit = v.get("expr", {}).get("Literal", {}).get("Value")
                if isinstance(lit, str) and lit.startswith("'"):
                    acc.append(lit.strip("'").replace("''", "'"))
            else:
                textos(v, acc)
    elif isinstance(o, list):
        for v in o:
            textos(v, acc)
    return acc


def paragrafos(v):
    """Parágrafos das caixas de texto com o estilo de cada trecho (negrito, tamanho, cor)."""
    out = []
    for g in v.get("objects", {}).get("general", []):
        for par in g.get("properties", {}).get("paragraphs", []):
            runs = []
            for r in par.get("textRuns", []):
                st = r.get("textStyle", {})
                runs.append({"t": limpa(r.get("value", "")), "b": "Semibold" in st.get("fontFamily", "") or st.get("fontWeight") == "bold",
                             "pt": float(str(st.get("fontSize", "9pt")).rstrip("pt") or 9), "cor": st.get("color")})
            out.append(runs)
    return out


def campos(v):
    out = []
    qs = v.get("query", {}).get("queryState", {})
    for papel, b in qs.items():
        for p in b.get("projections", []):
            f = p.get("field", {})
            for tipo in ("Column", "Measure", "Aggregation"):
                if tipo in f:
                    x = f[tipo]
                    if tipo == "Aggregation":
                        x = x["Expression"]["Column"]
                    out.append({"papel": papel, "tipo": "medida" if tipo == "Measure" else "coluna",
                                "tabela": x["Expression"]["SourceRef"]["Entity"], "campo": x["Property"]})
    return out


def navegacao(v):
    """Destino de botão (navegação de página / indicador)."""
    acc = []
    def busca(o):
        if isinstance(o, dict):
            if "navigationSection" in o:
                acc.append(o["navigationSection"].get("expr", {}).get("Literal", {}).get("Value", "").strip("'"))
            if "bookmark" in o:
                acc.append("bookmark:" + str(o["bookmark"].get("expr", {}).get("Literal", {}).get("Value", "")).strip("'"))
            for x in o.values():
                busca(x)
        elif isinstance(o, list):
            for x in o:
                busca(x)
    busca(v)
    return acc[0] if acc else None


def exportar_manifesto():
    ordem = json.load(open(REL / "pages" / "pages.json", encoding="utf-8"))
    paginas = []
    for pid in ordem["pageOrder"]:
        pd_ = REL / "pages" / pid
        p = json.load(open(pd_ / "page.json", encoding="utf-8"))
        vis = []
        for vf in sorted((pd_ / "visuals").glob("*/visual.json")):
            j = json.load(open(vf, encoding="utf-8"))
            v = j.get("visual", {})
            item = {"id": j["name"], "tipo": v.get("visualType"),
                    "pos": {k: round(j["position"][k], 1) for k in ("x", "y", "width", "height")},
                    "z": j["position"].get("z", 0),
                    "campos": campos(v),
                    "texto": [limpa(t) for t in textos(v, []) if t.strip()]}
            pars = paragrafos(v)
            if pars:
                item["paragrafos"] = pars
            nav = navegacao(v)
            if nav:
                item["navega"] = nav
            if j.get("isHidden"):
                item["oculto"] = True
            vis.append(item)
        vis.sort(key=lambda x: x["z"])
        paginas.append({"id": pid, "nome": p["displayName"], "largura": p.get("width"), "altura": p.get("height"), "visuais": vis})
    return {"paginas": paginas}


# ---- modelo (TMDL) ----
def exportar_medidas():
    txt = (MOD / "tables" / "Medidas.tmdl").read_text(encoding="utf-8")
    meds = []
    blocos = re.split(r"\n[ \t]*\n", txt)
    for b in blocos:
        m = re.search(r"measure (?:'([^']+)'|(\S+)) = (.*?)(?=\n\t\t(?:formatString|displayFolder|lineageTag)|\Z)", b, re.S)
        if not m:
            continue
        desc = re.search(r"/// (.*)", b)
        pasta = re.search(r"displayFolder: (.*)", b)
        fmt = re.search(r"formatString: (.*)", b)
        meds.append({"nome": m.group(1) or m.group(2), "dax": re.sub(r"\s+", " ", m.group(3)).strip(),
                     "descricao": limpa(desc.group(1).strip()) if desc else "",
                     "pasta": pasta.group(1).strip() if pasta else "", "formato": fmt.group(1).strip() if fmt else ""})
    return meds


# ---- conhecimento para o chatbot ----
def trechos_markdown(caminho, fonte):
    t = limpa(caminho.read_text(encoding="utf-8"))
    partes = re.split(r"\n(?=## )", t)
    out = []
    for p in partes:
        titulo = p.strip().split("\n")[0].lstrip("# ").strip()
        out.append({"fonte": fonte, "titulo": titulo, "texto": p.strip()})
    return out


def main():
    SAI.mkdir(parents=True, exist_ok=True)
    CON.mkdir(parents=True, exist_ok=True)
    xl = pd.ExcelFile(RAIZ / "base_escolas.xlsx")

    escolas, df = exportar_escolas(xl)
    tabelas = exportar_tabelas(xl)
    manifesto = exportar_manifesto()
    colunas = [{"nome": c, "descricao": DESC_COL.get(c, ""), "tipo": "texto" if df[c].dtype == object else "número",
                "vazios": int(df[c].isna().sum())} for c in df.columns]
    faltam = [c for c in df.columns if c not in DESC_COL]
    assert not faltam, f"colunas sem descrição: {faltam}"
    dicionario = {"colunas": colunas, "medidas": exportar_medidas(), "glossario": GLOSSARIO}

    for nome, obj in [("escolas", escolas), ("tabelas", tabelas), ("manifesto", manifesto), ("dicionario", dicionario)]:
        sem_empresa(obj)
        sep = (",", ":") if nome == "escolas" else None
        json.dump(obj, open(SAI / f"{nome}.json", "w", encoding="utf-8"), ensure_ascii=False,
                  separators=sep, indent=None if sep else 1)

    # trechos para o índice
    tre = trechos_markdown(RAIZ / "docs" / "raciocinio.md", "raciocinio")
    for c in colunas:
        tre.append({"fonte": "coluna", "titulo": c["nome"], "texto": f"Coluna {c['nome']} ({c['tipo']}): {c['descricao']}"})
    for m in dicionario["medidas"]:
        tre.append({"fonte": "medida", "titulo": m["nome"],
                    "texto": f"Medida {m['nome']} (pasta {m['pasta']}): {m['descricao']} Fórmula DAX: {m['dax']}"})
    for k, v in GLOSSARIO.items():
        tre.append({"fonte": "glossario", "titulo": k, "texto": f"{k}: {v}"})
    for s in tabelas["Selos"]:
        cr = [r for r in tabelas["Criterios"] if r["Selo"] == s["Selo"]]
        tre.append({"fonte": "criterios", "titulo": f"Critérios {s['Selo']}",
                    "texto": f"Selo {s['Selo']} ({s['Perfil']}). Critérios e pesos: " +
                             "; ".join(f"{r['Critério']} peso {r['Peso']} (fonte {r['Fonte']})" for r in cr)})
    for p in manifesto["paginas"]:
        nomes = {"tableEx": "tabela", "slicer": "filtro", "card": "cartão", "cardVisual": "cartões",
                 "clusteredBarChart": "gráfico de barras", "barChart": "gráfico de barras", "columnChart": "gráfico de colunas",
                 "scatterChart": "gráfico de dispersão", "shapeMap": "mapa", "textbox": "texto"}
        conteudo = [v for v in p["visuais"] if not v["id"].startswith("menu_") and v["tipo"] in nomes]
        linhas = []
        for v in conteudo:
            cs = ", ".join(c["campo"] for c in v["campos"])
            tx = " ".join(v["texto"])[:600]
            linhas.append(f"- {nomes[v['tipo']]} '{v['id']}'" + (f" com {cs}" if cs else "") + (f": {tx}" if tx else ""))
        tre.append({"fonte": "pagina", "titulo": p["nome"], "texto": f"Página {p['nome']} do dashboard. Conteúdo:\n" + "\n".join(linhas)})
    sem_empresa(tre)
    # ícones e mapa
    import shutil
    (SAI.parent / "icones").mkdir(exist_ok=True)
    for f in (RAIZ / "icones").glob("*.svg"):
        shutil.copy(f, SAI.parent / "icones" / f.name)
    shutil.copy(RAIZ / "scripts" / "estados_ibge.json", SAI / "estados.json")
    json.dump(tre, open(CON / "trechos.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    print(f"escolas: {escolas['linhas']} linhas, {len(escolas['colunas'])} colunas")
    print(f"páginas: {[p['nome'] for p in manifesto['paginas']]}")
    print(f"medidas: {len(dicionario['medidas'])}  trechos: {len(tre)}")
    for f in sorted(SAI.glob("*.json")):
        print(f"  {f.name}: {f.stat().st_size/1024:.0f} KB")


if __name__ == "__main__":
    main()
