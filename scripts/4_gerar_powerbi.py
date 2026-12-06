"""Gera o projeto Power BI (PBIP). Uso: python 4_gerar_powerbi.py <base_escolas.xlsx> <pasta de saida> <tema base .json>  (os icones ficam em ../icones)"""
import json, os, re, shutil, sys, uuid
import pandas as pd

BASE, OUT, TEMA = [os.path.abspath(a) for a in sys.argv[1:4]]
NOME = "CaseSelosV3"
COR = {"Kepler": "#eb6834", "Uno": "#2a78d6", "Farias Brito": "#4a3aa7", "Compartilha": "#1baf7a"}
PERFIL = {"Kepler": "mercado popular", "Uno": "tecnologia", "Farias Brito": "ENEM e vestibular", "Compartilha": "pedagógico"}
SEL = list(COR)
COR_C = {"Grandes e completas": "#b5307c", "Médias e populares": "#eda100", "Pequenas e equipadas": "#12a5c8", "Pequenas e simples": "#4f7a00"}
uid = lambda s: str(uuid.uuid5(uuid.NAMESPACE_URL, NOME + "/" + s))
qn = lambda n: n if re.fullmatch(r"[^\W\d]\w*", n) else "'" + n.replace("'", "''") + "'"

def grava(rel, txt):
    p = os.path.join(OUT, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        f.write(txt if isinstance(txt, str) else json.dumps(txt, ensure_ascii=False, indent=2))

for d in (f"{NOME}.Report", f"{NOME}.SemanticModel"):
    shutil.rmtree(os.path.join(OUT, d), ignore_errors=True)

# ------------------------------------------------------------------ modelo
FMT = {"Renda do Município": r"\R\$ #,0", "Nota ENEM": "0", "Dispositivos por 100 Alunos": "0.0", "% Professores com Pós": "0%", "% Formação Continuada": "0%",
       "Aderência": "0", "Diferença": "0", "Alunos": "#,0", "Alunos no Médio": "#,0"}
ORDENA = {"Porte": "Porte Ordem", "Faixa de Renda": "Faixa Renda Ordem"}
OCULTA = {"Porte Ordem", "Faixa Renda Ordem", "Ordem", "Eixo X", "Eixo Y"}
CATEG = {"Estado": "StateOrProvince", "Município": "City"}

def tabela(nome, aba, df, desc, ordena=None):
    ordena = ordena or {}
    t = [f"/// {desc}", f"table {qn(nome)}", f"\tlineageTag: {uid(nome)}", ""]
    tipos = []
    for c in df.columns:
        k = df[c].dtype
        dt, m = ("int64", "Int64.Type") if k.kind == "i" else ("double", "type number") if k.kind == "f" else ("string", "type text")
        if c == "Código INEP": dt, m = "string", "type text"
        tipos.append(f'{{"{c}", {m}}}')
        t.append(f"\tcolumn {qn(c)}"); t.append(f"\t\tdataType: {dt}")
        if c in OCULTA: t.append("\t\tisHidden")
        if dt != "string": t.append(f"\t\tformatString: {FMT.get(c, '0' if dt == 'int64' else '0.00')}")
        t.append(f"\t\tlineageTag: {uid(nome + c)}")
        if c in CATEG: t.append(f"\t\tdataCategory: {CATEG[c]}")
        t.append("\t\tsummarizeBy: none"); t.append(f"\t\tsourceColumn: {c}")
        if c in ordena: t.append(f"\t\tsortByColumn: {qn(ordena[c])}")
        t += ["", "\t\tannotation SummarizationSetBy = Automatic", ""]
    t += [f"\tpartition {qn(nome)} = m", "\t\tmode: import", "\t\tsource =", "\t\t\t\tlet",
          "\t\t\t\t    Fonte = Excel.Workbook(File.Contents(CaminhoArquivo), null, true),",
          f'\t\t\t\t    Aba = Fonte{{[Item="{aba}", Kind="Sheet"]}}[Data],',
          "\t\t\t\t    Cabecalho = Table.PromoteHeaders(Aba, [PromoteAllScalars=true]),",
          "\t\t\t\t    Tipos = Table.TransformColumnTypes(Cabecalho, {" + ", ".join(tipos) + "})",
          "\t\t\t\tin", "\t\t\t\t    Tipos", "", "\tannotation PBI_ResultType = Table", ""]
    grava(f"{NOME}.SemanticModel/definition/tables/{nome}.tmdl", "\n".join(t))

X = pd.read_excel(BASE, sheet_name=None)
E = X["Escolas"]
tabela("Escolas", "Escolas", E, "Uma linha por escola privada, com indicadores, nota em cada selo e selo indicado.", ORDENA)
tabela("Selos", "Selos", X["Selos"], "Os 4 selos da empresa.", {"Selo": "Ordem"})
tabela("Clusters", "Clusters", X["Clusters"], "Os 4 grupos achados pelo K-means, sem olhar para os selos.", {"Cluster": "Ordem"})
tabela("Critérios", "Criterios", X["Criterios"], "Critérios e pesos usados na nota de cada selo.")
tabela("Funil", "Funil", X["Funil"], "Filtros aplicados até chegar às escolas analisadas.", {"Etapa": "Ordem"})

med = lambda c: f"MEDIAN ( Escolas[{c}] )"
FILT = [("Escolas", "Região", "Região"), ("Escolas", "UF", "UF"), ("Selos", "Selo", "Selo"), ("Escolas", "Prioridade", "Prioridade"), ("Clusters", "Cluster", "Cluster"),
        ("Escolas", "Município", "Município"), ("Escolas", "Porte", "Porte"), ("Escolas", "Ensino Médio", "Ensino médio"), ("Escolas", "Faixa de Renda", "Renda")]
def _f(ent, col, rot):
    c = f"'{ent}'[{col}]"
    return (f'IF ( ISFILTERED ( {c} ), "{rot}: " & IF ( COUNTROWS ( VALUES ( {c} ) ) > 3, FORMAT ( COUNTROWS ( VALUES ( {c} ) ), "0" ) & " escolhidos", '
            f'CONCATENATEX ( VALUES ( {c} ), {c}, ", ", {c}, ASC ) ) )')
FILTROS_DAX = ("VAR t = CONCATENATEX ( FILTER ( { " + ", ".join(_f(*f) for f in FILT) + ' }, [Value] <> "" ), [Value], "   ·   " ) '
               'RETURN IF ( t = "", "Sem filtros: todas as 29 mil escolas", "Filtrado por   " & t )')
MED = [
 ("Total de Escolas", "COUNTROWS ( Escolas )", "#,0", "1. Tamanho", "Quantidade de escolas."),
 ("Total de Alunos", "SUM ( Escolas[Alunos] )", "#,0", "1. Tamanho", "Alunos do infantil ao médio."),
 ("% das Escolas", "DIVIDE ( [Total de Escolas], CALCULATE ( [Total de Escolas], ALL ( Selos ) ) )", "0%", "1. Tamanho", "Parte das escolas que ficou com o selo."),
 ("Escolas Prioridade A", 'CALCULATE ( [Total de Escolas], KEEPFILTERS ( Escolas[Prioridade] = "A" ) )', "#,0", "2. Prospecção", "200 alunos ou mais, aderência de 75 ou mais e indicação clara."),
 ("Alunos Prioridade A", 'CALCULATE ( [Total de Alunos], KEEPFILTERS ( Escolas[Prioridade] = "A" ) )', "#,0", "2. Prospecção", "Alunos nas escolas de prioridade A."),
 ("% Indicação Clara", 'DIVIDE ( CALCULATE ( [Total de Escolas], KEEPFILTERS ( Escolas[Indicação] = "Clara" ) ), [Total de Escolas] )', "0%", "2. Prospecção", "Escolas em que o primeiro selo fica 10 pontos ou mais à frente do segundo."),
 ("Escolas em Rede", 'CALCULATE ( [Total de Escolas], KEEPFILTERS ( Escolas[Rede] <> "Escola única" ) )', "#,0", "2. Prospecção", "Escolas cuja mantenedora tem duas ou mais escolas."),
 ("Alunos em Rede", 'CALCULATE ( [Total de Alunos], KEEPFILTERS ( Escolas[Rede] <> "Escola única" ) )', "#,0", "2. Prospecção", "Alunos em escolas de rede."),
 ("Selo Principal", "IF ( [Escolas em Rede] > 0, MAXX ( TOPN ( 1, VALUES ( Selos[Selo] ), CALCULATE ( [Total de Alunos] ) ), Selos[Selo] ) )", None, "2. Prospecção", "Selo com mais alunos na rede."),
 ("Renda Mediana", med("Renda do Município"), r"\R\$ #,0", "3. Perfil", "Mediana da renda por pessoa do município (IBGE 2022)."),
 ("Dispositivos por 100 alunos", med("Dispositivos por 100 Alunos"), "0.0", "3. Perfil", "Mediana de computadores, notebooks e tablets por 100 alunos."),
 ("ENEM Mediano", med("Nota ENEM"), "0", "3. Perfil", "Mediana da nota média no ENEM 2025."),
 ("Formação Continuada", med("% Formação Continuada"), "0%", "3. Perfil", "Mediana da parte dos professores com formação continuada."),
 ("Professores com Pós", med("% Professores com Pós"), "0%", "3. Perfil", "Mediana da parte dos professores com pós-graduação."),
 ("Alunos por Escola", med("Alunos"), "#,0", "3. Perfil", "Mediana de alunos por escola."),
 ("Coordenadores por Turma", med("Coordenação por Turma"), "0.00", "3. Perfil", "Mediana de coordenadores e apoio pedagógico por turma."),
 ("Itens de Infraestrutura", med("Itens de Estrutura"), "0", "3. Perfil", "Mediana de itens de estrutura física (de 15)."),
 ("% com Ensino Médio", 'DIVIDE ( CALCULATE ( [Total de Escolas], KEEPFILTERS ( Escolas[Ensino Médio] = "Sim" ) ), [Total de Escolas] )', "0%", "3. Perfil", "Escolas que têm ensino médio."),
 ("Posição X", "AVERAGE ( Escolas[Eixo X] )", "0.00", "5. Clusters", "Eixo horizontal do gráfico de pontos (PCA): mais estrutura e mais alunos para a direita."),
 ("Posição Y", "AVERAGE ( Escolas[Eixo Y] )", "0.00", "5. Clusters", "Eixo vertical do gráfico de pontos (PCA): menos alunos e mais equipamentos por aluno para cima."),
 ("Selo Líder", "IF ( [Total de Escolas] > 0, MAXX ( TOPN ( 1, VALUES ( Selos[Selo] ), CALCULATE ( [Total de Escolas] ), DESC, Selos[Selo], ASC ), Selos[Selo] ) )", None, "6. Mapa", "Selo indicado para mais escolas."),
 ("Cor do Selo Líder", "SWITCH ( [Selo Líder], " + ", ".join(f'"{a}", "{c}"' for a, c in COR.items()) + " )", None, "6. Mapa", "Cor usada no mapa."),
 *[(f"% {a}", f'DIVIDE ( CALCULATE ( [Total de Escolas], Selos[Selo] = "{a}" ), CALCULATE ( [Total de Escolas], ALL ( Selos ) ) )', "0%", "6. Mapa", f"Parte das escolas com indicação de {a}.") for a in SEL],
 *[(f"Resumo {c}", f'CALCULATE ( [Resumo do Cluster], \'Clusters\'[Cluster] = "{c}" )', None, "5. Clusters", f"Escolas e selo mais indicado no cluster {c}.") for c in COR_C],
 ("Resumo do Cluster", 'VAR s = [Selo Líder] VAR p = DIVIDE ( CALCULATE ( [Total de Escolas], Selos[Selo] = s ), [Total de Escolas] ) RETURN IF ( [Total de Escolas] > 0, FORMAT ( [Total de Escolas], "#,0" ) & " escolas · " & FORMAT ( p, "0%" ) & " " & s, "Nenhuma escola" )', None, "5. Clusters", "Texto usado nos cards dos clusters."),
 ("Filtros Ativos", FILTROS_DAX, None, "7. Navegação", "Lista os filtros em uso, para a página deixar claro o que está filtrado."),
 ("Escolas no Funil", "SUM ( Funil[Escolas] )", "#,0", "4. Método", "Escolas que restam em cada filtro."),
 ("Peso", "SUM ( 'Critérios'[Peso] )", "0", "4. Método", "Peso do critério na nota do selo (soma 100)."),
]
m = ["/// Todas as medidas, em pastas.", "table Medidas", f"\tlineageTag: {uid('Medidas')}", ""]
for n, dax, f, pasta, d in MED:
    m += [f"\t/// {d}", f"\tmeasure {qn(n)} = {dax}"] + ([f"\t\tformatString: {f}"] if f else []) + [f"\t\tdisplayFolder: {pasta}", f"\t\tlineageTag: {uid('m' + n)}", ""]
m += ["\tcolumn Coluna", "\t\tisHidden", f"\t\tlineageTag: {uid('MedidasColuna')}", "\t\tsummarizeBy: none", "\t\tdataType: string", "\t\tsourceColumn: [Coluna]", "",
      "\t\tannotation SummarizationSetBy = Automatic", "", "\tpartition Medidas = calculated", "\t\tmode: import", '\t\tsource = ROW ( "Coluna", BLANK () )', ""]
D = f"{NOME}.SemanticModel/definition/"
grava(D + "tables/Medidas.tmdl", "\n".join(m))
grava(D + "database.tmdl", "database\n\tcompatibilityLevel: 1606\n\n")
grava(D + "model.tmdl", "model Model\n\tculture: pt-BR\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tdiscourageImplicitMeasures\n\tsourceQueryCulture: pt-BR\n\tdataAccessOptions\n\t\tlegacyRedirects\n\t\treturnErrorValuesAsNull\n\n"
      "annotation __PBI_TimeIntelligenceEnabled = 0\n\nannotation PBI_ProTooling = [\"DevMode\"]\n\nref table Escolas\nref table Selos\nref table Clusters\nref table Critérios\nref table Funil\nref table Medidas\n\nref cultureInfo pt-BR\n\n")
grava(D + "cultures/pt-BR.tmdl", "cultureInfo pt-BR\n\n")
grava(D + "relationships.tmdl", f"relationship {uid('r1')}\n\tfromColumn: Escolas.Selo\n\ttoColumn: Selos.Selo\n\nrelationship {uid('r2')}\n\tfromColumn: Critérios.Selo\n\ttoColumn: Selos.Selo\n\nrelationship {uid('r3')}\n\tfromColumn: Escolas.Cluster\n\ttoColumn: Clusters.Cluster\n\n")
grava(D + "expressions.tmdl", f'/// Caminho do Excel com a base. Ajuste aqui se mover a pasta.\nexpression CaminhoArquivo = "{BASE}" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]\n\tlineageTag: {uid("cam")}\n\n\tannotation PBI_ResultType = Text\n\n')
grava(f"{NOME}.SemanticModel/definition.pbism", {"version": "4.2", "settings": {}})
plat = lambda t: {"$schema": "https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json", "metadata": {"type": t, "displayName": NOME}, "config": {"version": "2.0", "logicalId": uid(t)}}
grava(f"{NOME}.SemanticModel/.platform", plat("SemanticModel")); grava(f"{NOME}.Report/.platform", plat("Report"))
grava(f"{NOME}.pbip", {"version": "1.0", "artifacts": [{"report": {"path": f"{NOME}.Report"}}], "settings": {"enableAutoRecovery": True}})
grava(f"{NOME}.Report/definition.pbir", {"version": "4.0", "datasetReference": {"byPath": {"path": f"../{NOME}.SemanticModel"}}})

# ------------------------------------------------------------------ tema
t = json.load(open(TEMA, encoding="utf-8")); t["name"] = "selos"; t["dataColors"] = list(COR.values()) + t["dataColors"]
def opaco(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "dataPoint" and isinstance(v, list):
                for i in v: i.update({"fillTransparency": 0, "Transparency": 0, "borderShow": False})
            opaco(v)
    elif isinstance(o, list):
        for i in o: opaco(i)
opaco(t["visualStyles"])
g = t["visualStyles"]["*"]["*"]
g["background"] = [{"show": True, "color": {"solid": {"color": "#FFFFFF"}}, "transparency": 0}]
g["border"] = [{"show": False, "radius": 8, "width": 1, "color": {"solid": {"color": "#E7E7E7"}}}]
g["title"][0].update({"fontSize": 11, "fontColor": {"solid": {"color": "#404040"}}}); g["subTitle"] = [{"show": False}]; g["divider"] = [{"show": False}]
t["visualStyles"]["page"] = {"*": {"background": [{"color": {"solid": {"color": "#F3F4F6"}}, "transparency": 0}], "outspace": [{"color": {"solid": {"color": "#F3F4F6"}}, "transparency": 0}]}}
grava(f"{NOME}.Report/StaticResources/RegisteredResources/selos.json", t)
grava(f"{NOME}.Report/definition/version.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/versionMetadata/1.0.0/schema.json", "version": "2.0.0"})
# contorno dos estados (IBGE), com a sigla para casar com a coluna UF
UFS = {11: "RO", 12: "AC", 13: "AM", 14: "RR", 15: "PA", 16: "AP", 17: "TO", 21: "MA", 22: "PI", 23: "CE", 24: "RN", 25: "PB", 26: "PE", 27: "AL", 28: "SE", 29: "BA",
       31: "MG", 32: "ES", 33: "RJ", 35: "SP", 41: "PR", 42: "SC", 43: "RS", 50: "MS", 51: "MT", 52: "GO", 53: "DF"}
topo = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "estados_ibge.json"), encoding="utf-8"))
for o in topo["objects"].values():
    for ge in o["geometries"]: ge["properties"] = {"UF": UFS[int(ge["properties"]["codarea"])]}; ge["id"] = ge["properties"]["UF"]
grava(f"{NOME}.Report/StaticResources/RegisteredResources/estados.json", json.dumps(topo))
ICO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icones")
ICONES = sorted(f for f in os.listdir(ICO) if f.endswith(".svg"))
for f in ICONES:
    grava(f"{NOME}.Report/StaticResources/RegisteredResources/{f}", open(os.path.join(ICO, f), encoding="utf-8").read())
L = lambda v: {"expr": {"Literal": {"Value": v}}}
TX = lambda s: L("'" + s.replace("'", "''") + "'")
grava(f"{NOME}.Report/definition/report.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/report/3.3.0/schema.json",
 "themeCollection": {"customTheme": {"name": "selos.json", "reportVersionAtImport": {"visual": "1.8.95", "report": "2.0.95", "page": "1.3.95"}, "type": "RegisteredResources"}},
 "objects": {"outspacePane": [{"properties": {"expanded": L("false")}}]},
 "resourcePackages": [{"name": "RegisteredResources", "type": "RegisteredResources", "items": [{"name": "selos.json", "path": "selos.json", "type": "CustomTheme"}, {"name": "estados.json", "path": "estados.json", "type": "ShapeMap"}] + [{"name": f, "path": f, "type": "Image"} for f in ICONES]}],
 "settings": {"useStylableVisualContainerHeader": True, "defaultDrillFilterOtherVisuals": True, "useEnhancedTooltips": False, "filterPaneHiddenInEditMode": True}})

# ------------------------------------------------------------------ visuais
MNAMES = {x[0] for x in MED}
def campo(ref):
    ent, prop = ref.split("|") if "|" in ref else ("Medidas", ref)
    k = "Measure" if ent == "Medidas" else "Column"
    return {k: {"Expression": {"SourceRef": {"Entity": ent}}, "Property": prop}}, f"{ent}.{prop}", prop
def proj(refs, ativo=False):
    out = []
    for r in refs:
        r, _, rot = r.partition("=>")
        f, q, n = campo(r); p = {"field": f, "queryRef": q, "nativeQueryRef": n}
        if rot: p["displayName"] = rot
        if ativo: p["active"] = True
        out.append(p)
    return {"projections": out}
def cores(ent="Selos", prop="Selo", mapa=None):
    return [{"properties": {"fill": {"solid": {"color": L(f"'{c}'")}}}, "selector": {"data": [{"scopeId": {"Comparison": {"ComparisonKind": 0,
             "Left": {"Column": {"Expression": {"SourceRef": {"Entity": ent}}, "Property": prop}}, "Right": {"Literal": {"Value": f"'{s}'"}}}}}]}} for s, c in (mapa or COR).items()]
PAGS = []
MENU = [("Visão geral", "geral"), ("Perfil dos selos", "perfil"), ("Clusters", "clusters"), ("Mapa", "mapa"), ("Onde vender", "vender"),
        ("Lista de escolas", "lista"), ("Método", "metodo"), ("Conclusões", "conclusoes")]
pid = lambda nome: uuid.uuid5(uuid.NAMESPACE_URL, nome).hex[:16]
X0, K = 216, 1048 / 1232          # o conteudo comeca depois do menu e encolhe na mesma proporcao
KA = 724 / 1232                   # paginas com painel de analise: o conteudo vai ate x=940
ESCURO, CINZA = "#1F2937", "#9CA3AF"
C_ = lambda c: {"solid": {"color": L(f"'{c}'")}}
SEM = {k: L("0D") for k in ("top", "bottom", "left", "right")}
class Pag:
    def __init__(s, nome, inter=None, filtros=True, analise=None, proxima=None):
        s.id = pid(nome); s.n = 0; PAGS.append(s.id); s.nome = nome; s.k = KA if analise else K
        grava(f"{NOME}.Report/definition/pages/{s.id}/page.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/page/2.1.0/schema.json",
              "name": s.id, "displayName": nome, "width": 1280, "height": 720, "displayOption": "FitToPage",
              **({"visualInteractions": [{"source": a, "target": b, "type": "DataFilter"} for a, bs in inter.items() for b in bs]} if inter else {})})
        s.menu(filtros)
        if analise: s.painel(analise, proxima)
    def painel(s, blocos, proxima):
        """Painel fixo a direita, como no case financeiro: o texto conta o que a pagina mostra e leva a proxima pergunta."""
        pars = [[("✍ Análise", 12, "#191919", True)], [("Sobre todas as escolas; o texto não muda com os filtros.", 8, "#8A8A8A", False)], [("", 6, "#404040", False)]]
        for tit, corpo in blocos:
            pars += [[(tit, 10, "#191919", True)]] + [[(c, 9.5, "#404040", False)] for c in corpo] + [[("", 6, "#404040", False)]]
        s.texto("analise", (952, 96, 312, 600), pars, cor_fundo="#FFFFFF", raw=True, pad={"top": L("14D"), "left": L("20D"), "right": L("14D"), "bottom": L("8D")})
        s.texto("analise_barra", (952, 112, 4, 524), [[("", 6, ESCURO, False)]], cor_fundo=ESCURO, raw=True)
        if proxima:
            dest, pergunta = proxima
            s.add("analise_proxima", (966, 646, 284, 38), {"visualType": "actionButton", "objects": {
                  "text": [{"properties": {"show": L("true")}}, {"properties": {"text": TX(pergunta + "  →"), "fontColor": C_("#FFFFFF"), "fontSize": L("9D"), "horizontalAlignment": L("'center'")}, "selector": {"id": "default"}}],
                  "icon": [{"properties": {"show": L("false")}}], "fill": [{"properties": {"show": L("false")}}], "outline": [{"properties": {"show": L("false")}}]},
                  "visualContainerObjects": {"background": [{"properties": {"show": L("true"), "color": C_(ESCURO), "transparency": L("0D")}}], "dropShadow": [{"properties": {"show": L("false")}}], "title": [{"properties": {"show": L("false")}}],
                  "border": [{"properties": {"show": L("true"), "color": C_(ESCURO), "radius": L("8D")}}], "padding": [{"properties": SEM}], "visualLink": [{"properties": s.link(dest, "Ir para " + dest)}]}}, raw=True)
    def link(s, destino, dica):
        return {"show": L("true"), "type": L("'PageNavigation'"), "navigationSection": L(f"'{pid(destino)}'"), "tooltip": TX(dica)}
    def imagem(s, nome, pos, arquivo, link=None, raw=False):
        vc = {"background": [{"properties": {"show": L("false")}}], "title": [{"properties": {"show": L("false")}}], "padding": [{"properties": SEM}], "dropShadow": [{"properties": {"show": L("false")}}]}
        if link: vc["visualLink"] = [{"properties": link}]
        s.add(nome, pos, {"visualType": "image", "objects": {"general": [{"properties": {"imageUrl": {"expr": {"ResourcePackageItem": {"PackageName": "RegisteredResources", "PackageType": 1, "ItemName": arquivo}}}}}],
              "imageScaling": [{"properties": {"imageScalingType": L("'Fit'")}}]}, "visualContainerObjects": vc}, raw=raw)
    def menu(s, filtros):
        s.texto("menu_fundo", (8, 8, 192, 704), [[("", 9, ESCURO, False)]], cor_fundo=ESCURO, raw=True)
        s.imagem("menu_logo", (22, 22, 34, 34), "logo_claro.svg", raw=True)
        s.texto("menu_nome", (62, 16, 134, 50), [[("Case Selos", 12, "#FFFFFF", True)], [("Escolas privadas · 2025", 8, CINZA, False)]], raw=True)
        for i, (nome, ico) in enumerate(MENU):
            y, ativo = 84 + i * 38, nome == s.nome
            fundo, letra = ("#FFFFFF", ESCURO) if ativo else (ESCURO, "#E5E7EB")
            s.add(f"menu_{ico}", (16, y, 176, 34), {"visualType": "actionButton", "objects": {
                  "text": [{"properties": {"show": L("true")}}, {"properties": {"text": TX(nome), "fontColor": C_(letra), "fontSize": L("10D"), "horizontalAlignment": L("'left'"),
                           "fontFamily": L("'Segoe UI Semibold'" if ativo else "'Segoe UI'")}, "selector": {"id": "default"}}],
                  "icon": [{"properties": {"show": L("false")}}], "fill": [{"properties": {"show": L("false")}}], "outline": [{"properties": {"show": L("false")}}]},
                  "visualContainerObjects": {"background": [{"properties": {"show": L("true" if ativo else "false"), "color": C_(fundo), "transparency": L("0D")}}],
                  "border": [{"properties": {"show": L("true" if ativo else "false"), "color": C_(fundo), "radius": L("8D")}}], "dropShadow": [{"properties": {"show": L("false")}}],
                  "padding": [{"properties": {"left": L("40D"), "right": L("4D"), "top": L("0D"), "bottom": L("0D")}}], "title": [{"properties": {"show": L("false")}}],
                  "visualLink": [{"properties": s.link(nome, "Ir para " + nome)}]}}, raw=True)
            s.imagem(f"menu_{ico}_ico", (28, y + 8, 18, 18), f"{ico}_{'escuro' if ativo else 'claro'}.svg", s.link(nome, "Ir para " + nome), raw=True)
        s.texto("menu_filtros", (24, 394, 168, 22), [[("FILTROS", 8, CINZA, True)]], raw=True)
        if not filtros:
            s.texto("menu_semfiltro", (24, 418, 168, 60), [[("Esta página não muda com os filtros.", 9, "#E5E7EB", False)]], raw=True)
            return
        for i, (col, ent) in enumerate((("Região", "Escolas"), ("UF", "Escolas"), ("Selo", "Selos"))):
            s.filtro(f"menu_f{i}", (16, 418 + i * 62, 176, 56), col, ent, raw=True)
        s.filtro("menu_f3", (16, 604, 176, 56), "Prioridade", raw=True)
        s.add("menu_limpar", (16, 670, 176, 32), {"visualType": "actionButton", "objects": {
              "text": [{"properties": {"show": L("true")}}, {"properties": {"text": TX("✕  Limpar filtros"), "fontColor": C_("#FFFFFF"), "fontSize": L("9D"), "horizontalAlignment": L("'center'")}, "selector": {"id": "default"}}],
              "icon": [{"properties": {"show": L("false")}}], "fill": [{"properties": {"show": L("false")}}],
              "outline": [{"properties": {"show": L("true"), "lineColor": C_("#6B7280"), "weight": L("1D"), "roundEdge": L("8L")}}]},
              "visualContainerObjects": {"background": [{"properties": {"show": L("false")}}], "dropShadow": [{"properties": {"show": L("false")}}], "title": [{"properties": {"show": L("false")}}],
              "padding": [{"properties": SEM}], "visualLink": [{"properties": {"show": L("true"), "type": L("'ClearAllSlicers'"), "tooltip": TX("Tira todos os filtros, em todas as páginas")}}]}}, raw=True)
    def add(s, nome, pos, vis, extra=None, raw=False):
        s.n += 1; x, y, w, h = pos
        if not raw: x, w = round(X0 + (x - 24) * s.k, 1), round(w * s.k, 1)
        grava(f"{NOME}.Report/definition/pages/{s.id}/visuals/{nome}/visual.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.14.0/schema.json",
              "name": nome, "position": {"x": x, "y": y, "z": s.n * 1000, "height": h, "width": w, "tabOrder": s.n * 1000}, "visual": {**vis, "drillFilterOtherVisuals": True}, **(extra or {})})
    def texto(s, nome, pos, pars, fundo=False, cor_fundo=None, raw=False, pad=None):
        ps = [{"textRuns": [{"value": v, "textStyle": {"fontFamily": "Segoe UI Semibold" if b else "Segoe UI", "fontSize": f"{tam}pt", "color": cor}} for v, tam, cor, b in p] or [{"value": ""}]} for p in pars]
        b = "true" if (fundo or cor_fundo) else "false"
        vc = {"background": [{"properties": {"show": L(b), **({"color": C_(cor_fundo), "transparency": L("0D")} if cor_fundo else {})}}], "title": [{"properties": {"show": L("false")}}],
              "padding": [{"properties": pad or {k: L("12D" if fundo else "0D") for k in ("top", "bottom", "left", "right")}}]}
        if cor_fundo: vc["border"] = [{"properties": {"show": L("true"), "color": C_(cor_fundo), "radius": L("12D")}}]
        s.add(nome, pos, {"visualType": "textbox", "objects": {"general": [{"properties": {"paragraphs": ps}}]}, "visualContainerObjects": vc}, raw=raw)
    def cabeca(s, titulo, filtros=True):
        s.texto("titulo", (216, 12, 600, 40), [[(titulo, 18, "#191919", True)]], raw=True)
        s.texto("legenda", (216, 52, 620, 32), [[r for k in SEL for r in (("■ ", 10, COR[k], True), (k, 9, "#191919", True), (f" {PERFIL[k]}    ", 9, "#666666", False))]], raw=True)
        s.add("filtros_ativos", (840, 18, 416, 58), {"visualType": "card", "query": {"queryState": {"Values": proj(["Filtros Ativos"])}},
              "objects": {"labels": [{"properties": {"fontSize": L("9D"), "color": C_("#404040"), "fontFamily": L("'Segoe UI'")}}], "categoryLabels": [{"properties": {"show": L("false")}}], "wordWrap": [{"properties": {"show": L("true")}}]},
              "visualContainerObjects": {"title": [{"properties": {"show": L("false")}}], "background": [{"properties": {"show": L("true"), "color": C_("#E9ECF2"), "transparency": L("0D")}}],
                                         "border": [{"properties": {"show": L("true"), "color": C_("#E9ECF2"), "radius": L("8D")}}]}}, raw=True)
    def filtro(s, nome, pos, col, ent="Escolas", raw=False, botoes=False):
        f, q, n = campo(f"{ent}|{col}")
        obj = {"data": [{"properties": {"mode": L("'Basic'" if botoes else "'Dropdown'")}}], "header": [{"properties": {"textSize": L("9D")}}], "items": [{"properties": {"textSize": L("9D")}}]}
        if botoes: obj["general"] = [{"properties": {"orientation": L("1D")}}]
        s.add(nome, pos, {"visualType": "slicer", "query": {"queryState": {"Values": proj([f"{ent}|{col}"], True)}}, "objects": obj,
              "visualContainerObjects": {"padding": [{"properties": {k: L("4D") for k in ("top", "bottom", "left", "right")}}]},
              "syncGroup": {"groupName": col, "fieldChanges": True, "filterChanges": True}}, raw=raw)
    def cont(s, titulo, alt=None):
        return {"title": [{"properties": {"show": L("true"), "text": TX(titulo)}}], "general": [{"properties": {"altText": TX(alt or titulo)}}]}
    def card(s, nome, pos, med, titulo, fonte=24):
        s.add(nome, pos, {"visualType": "cardVisual", "query": {"queryState": {"Data": proj([med])}},
              "objects": {"value": [{"properties": {"fontSize": L(f"{fonte}D"), "labelDisplayUnits": L("1D")}, "selector": {"id": "default"}}], "label": [{"properties": {"show": L("false")}, "selector": {"id": "default"}}]}, "visualContainerObjects": s.cont(titulo)})
    def barra(s, nome, pos, cat, med, titulo, serie=None, tipo="clusteredBarChart", por_valor=False, dica=(), colorir=True, rotulo=True, cor=None, margem=None, catw=20):
        qs = {"Category": proj([cat], True), "Y": proj([med])}
        if serie: qs["Series"] = proj([serie])
        if dica: qs["Tooltips"] = proj(dica)
        ordem = {"field": campo(med if por_valor else cat)[0], "direction": "Descending" if por_valor else "Ascending"}
        lab = {"show": L("true" if rotulo else "false"), "labelDisplayUnits": L("1D")}
        if serie: lab["color"] = {"solid": {"color": L("'#FFFFFF'")}}
        obj = {"valueAxis": [{"properties": {"show": L("false"), "gridlineShow": L("false"), "showAxisTitle": L("false")}}], "categoryAxis": [{"properties": {"showAxisTitle": L("false"), "preferredCategoryWidth": L(f"{catw}D")}}], "labels": [{"properties": lab}], "legend": [{"properties": {"show": L("false")}}]}
        if margem: obj["categoryAxis"][0]["properties"]["maxMarginFactor"] = L(f"{margem}L")
        if cor: obj["dataPoint"] = cor
        elif colorir: obj["dataPoint"] = cores()
        else: obj["dataPoint"] = [{"properties": {"fill": {"solid": {"color": L("'#8A929C'")}}}}]
        s.add(nome, pos, {"visualType": tipo, "query": {"queryState": qs, "sortDefinition": {"sort": [ordem]}}, "objects": obj, "visualContainerObjects": s.cont(titulo)})
    def pontos(s, nome, pos, titulo):
        eixo = lambda tx: [{"properties": {"showAxisTitle": L("true"), "titleText": TX(tx), "titleFontSize": L("9D"), "gridlineShow": L("false"), "labelColor": {"solid": {"color": L("'#FFFFFF'")}}, "fontSize": L("8D")}}]
        s.add(nome, pos, {"visualType": "scatterChart", "query": {"queryState": {"Category": proj(["Escolas|Código INEP"], True), "Series": proj(["Clusters|Cluster"]), "X": proj(["Posição X"]), "Y": proj(["Posição Y"]), "Tooltips": proj(["Total de Alunos", "Selo Líder=>Selo indicado"])}},
              "objects": {"categoryAxis": eixo("Mais estrutura e mais alunos →"), "valueAxis": eixo("Mais equipamentos por aluno →"), "dataPoint": cores("Clusters", "Cluster", COR_C), "bubbles": [{"properties": {"bubbleSize": L("-24L")}}],
                          "legend": [{"properties": {"show": L("false")}}]}, "visualContainerObjects": s.cont(titulo)})
    def mapa(s, nome, pos, titulo):
        geo = {"geoJson": {"type": L("'packaged'"), "name": L("'estados.json'"), "content": {"expr": {"ResourcePackageItem": {"PackageName": "RegisteredResources", "PackageType": 1, "ItemName": "estados.json"}}}}}
        s.add(nome, pos, {"visualType": "shapeMap", "query": {"queryState": {"Category": proj(["Escolas|UF"], True), "Value": proj(["Total de Escolas=>Escolas"]), "Tooltips": proj(["Selo Líder"] + [f"% {a}" for a in SEL])}},
              "objects": {"shape": [{"properties": {"datasourceType": L("'file_upload'"), "map": geo, "projectionEnum": L("'mercator'")}}], "legend": [{"properties": {"show": L("false")}}],
                          "zoom": [{"properties": {"autoZoom": L("true"), "selectionZoom": L("false"), "manualZoom": L("false")}}],
                          "defaultColors": [{"properties": {"defaultShow": L("true"), "defaultColor": {"solid": {"color": L("'#E7E7E7'")}}, "borderColor": {"solid": {"color": L("'#FFFFFF'")}}, "borderThickness": L("1D")}}],
                          "dataPoint": [{"properties": {"fill": {"solid": {"color": {"expr": campo("Cor do Selo Líder")[0]}}}}, "selector": {"data": [{"dataViewWildcard": {"matchingOption": 1}}]}}]}, "visualContainerObjects": s.cont(titulo)})
    def tab(s, nome, pos, cols, titulo, ordem=None, desc=True, larg=None):
        q = {"queryState": {"Values": proj(cols)}}
        if ordem: q["sortDefinition"] = {"sort": [{"field": campo(ordem)[0], "direction": "Descending" if desc else "Ascending"}]}
        s.add(nome, pos, {"visualType": "tableEx", "query": q, "objects": {"total": [{"properties": {"totals": L("false")}}], "columnWidth": [{"properties": {"value": L(f"{w}D")}, "selector": {"metadata": c}} for c, w in ((k_, round(v_ * s.k)) for k_, v_ in (larg or {}).items())]}, "visualContainerObjects": s.cont(titulo)})

C3 = [24, 440, 856]; W3 = 400
OB = X["Observacao"].set_index("Item").Valor; pc = lambda v: f"{v:.0%}"
OBS = (f"Em São Paulo, só {pc(OB['SP'])} dos professores aparecem com formação continuada, contra {pc(OB['Menor'])} a {pc(OB['Maior'])} nos outros estados. "
       f"Parece falha de preenchimento, então esse critério não conta nas escolas de lá ({pc(OB['Parte das escolas'])} do total).")
OBS_CURTA = [[("Observação do Censo: ", 9, "#191919", True), (f"em São Paulo a formação continuada parece mal preenchida ({pc(OB['SP'])} dos professores, contra {pc(OB['Menor'])} a {pc(OB['Maior'])} nos outros estados) e ficou fora das notas e gráficos de lá.", 9, "#404040", False)]]
# ---- fatos usados nos textos (calculados da base, para o texto nao ficar velho quando os dados mudarem)
mil = lambda v: f"{v:,.0f}".replace(",", "."); mi = lambda v: f"{v / 1e6:.1f} milhões".replace(".", ",")
A = E[E.Prioridade == "A"]; NT = len(E); AT = E.Alunos.sum()
por = lambda col: pd.crosstab(E[col], E.Selo, normalize="index")
RG, RD, PT = por("Região"), por("Faixa de Renda"), por("Porte")
SE = E.groupby("Selo").agg(n=("Alunos", "size"), al=("Alunos", "sum"))
md = lambda s_, c: E.loc[E.Selo == s_, c].median()
LID = E.groupby("UF").Selo.agg(lambda v: v.value_counts().index[0]); NLID = LID.value_counts()
RE = E[E["Escolas na Rede"] >= 2]; RMAX = RE.groupby("Rede").Alunos.agg(["size", "sum"]).sort_values("sum").iloc[-1]
DISP = E[E["Indicação"] == "Disputada"]; UC = ((DISP.Selo + DISP["Segundo Selo"]).isin(["UnoCompartilha", "CompartilhaUno"])).sum()
UFA = A.groupby("UF").Alunos.sum().sort_values(ascending=False)
OBP = X["Observacao"].set_index("Item").Valor
v1 = lambda x_: f"{x_:.1f}".replace(".", ",")

p = Pag("Visão geral", analise=[
  ("A resposta em uma frase", [f"Kepler é o selo de {pc(SE.n['Kepler'] / NT)} das {mil(NT)} escolas; Uno e Compartilha vêm perto, com {pc(SE.n['Uno'] / NT)} e {pc(SE.n['Compartilha'] / NT)}. Farias Brito é um nicho: {pc(SE.n['Farias Brito'] / NT)} das escolas, mas {pc(SE.al['Farias Brito'] / AT)} dos alunos."]),
  ("A renda separa os selos", [f"Em cidades com renda até R$ 1.200, {pc(RD.loc['Até R$ 1.200', 'Kepler'])} das escolas ficam com Kepler. Acima de R$ 2.000, Uno lidera com {pc(RD.loc['Acima de R$ 2.000', 'Uno'])}."]),
  ("O porte também", [f"Farias Brito sobe com o tamanho da escola: é o selo de {pc(PT.loc['Mais de 1.000', 'Farias Brito'])} das escolas com mais de 1.000 alunos."]),
  ("A indicação é firme", [f"Em {pc((E['Indicação'] == 'Clara').mean())} das escolas o primeiro selo fica 10 pontos ou mais à frente do segundo."])],
  proxima=("Perfil dos selos", "O que diferencia cada selo?"))
p.cabeca("Qual selo oferecer para cada escola privada?")
for i, (n, md_, tt) in enumerate((("kpi_escolas", "Total de Escolas", "Escolas"), ("kpi_alunos", "Total de Alunos", "Alunos"),
                                  ("kpi_prior", "Escolas Prioridade A", "Prioridade A"), ("kpi_clara", "% Indicação Clara", "Indicação clara"))):
    p.card(n, (24 + i * 312, 96, 296, 76), md_, tt, 16)
C2 = [24, 648]; W2 = 608
p.barra("escolas", (C2[0], 178, W2, 150), "Selos|Selo", "Total de Escolas", "Escolas por selo indicado", dica=["% das Escolas"], catw=8)
p.barra("alunos", (C2[1], 178, W2, 150), "Selos|Selo", "Total de Alunos", "Alunos por selo indicado", catw=8)
p.barra("regiao", (C2[0], 334, W2, 182), "Escolas|Região", "% das Escolas", "Selo em cada região (% das escolas)", "Selos|Selo", "barChart", catw=8)
p.barra("renda", (C2[1], 334, W2, 182), "Escolas|Faixa de Renda", "% das Escolas", "Selo por renda do município", "Selos|Selo", "barChart", catw=8)
p.barra("porte", (C2[0], 522, W2, 176), "Escolas|Porte", "% das Escolas", "Selo por número de alunos", "Selos|Selo", "barChart", catw=8)
p.barra("funil", (C2[1], 522, W2, 176), "Funil|Etapa", "Escolas no Funil", "Como chegamos às escolas analisadas", colorir=False, catw=8)

p = Pag("Perfil dos selos", analise=[
  ("Cada selo se destaca no que promete", [
    f"Kepler: renda mediana do município de R$ {mil(md('Kepler', 'Renda do Município'))}, contra R$ {mil(E['Renda do Município'].median())} no total.",
    f"Uno: {v1(md('Uno', 'Dispositivos por 100 Alunos'))} dispositivos por 100 alunos, contra {v1(E['Dispositivos por 100 Alunos'].median())}.",
    f"Farias Brito: ENEM mediano de {mil(md('Farias Brito', 'Nota ENEM'))}, contra {mil(E['Nota ENEM'].median())} nas escolas com nota.",
    f"Compartilha: {pc(md('Compartilha', '% Formação Continuada'))} dos professores com formação continuada, contra {pc(E['% Formação Continuada'].median())} (sem SP)."]),
  ("Por que importa", ["As diferenças batem com a proposta de cada selo, então a indicação é explicável para o time comercial: dá para dizer à escola por que aquele selo."]),
  ("Atenção", [f"As escolas de Farias Brito são bem maiores: {mil(md('Farias Brito', 'Alunos'))} alunos na mediana, contra {mil(E.Alunos.median())} no total."])],
  proxima=("Clusters", "Esses grupos existem sem a regra?"))
p.cabeca("O que diferencia as escolas de cada selo?")
for i, (md_, tt) in enumerate((("Renda Mediana", "Renda do município (Kepler)"), ("Dispositivos por 100 alunos", "Dispositivos por 100 alunos (Uno)"),
                               ("ENEM Mediano", "Nota no ENEM (Farias Brito)"), ("Formação Continuada", "Formação continuada (Compartilha)"))):
    p.barra(f"perfil{i}", (C2[i % 2], 96 + (i // 2) * 186, W2, 178), "Selos|Selo", md_, tt)
p.tab("comparativo", (24, 470, 1232, 194), ["Selos|Selo", "Total de Escolas=>Escolas", "Alunos por Escola=>Alunos", "Renda Mediana=>Renda", "Dispositivos por 100 alunos=>Disp.", "ENEM Mediano=>ENEM", "Professores com Pós=>Pós", "Formação Continuada=>Form.", "Coordenadores por Turma=>Coord.", "Itens de Infraestrutura=>Estrut."],
      "Valor mediano em cada selo", "Selos|Selo", False, {**{f"Medidas.{m_}": 110 for m_ in MNAMES}, "Selos.Selo": 150})
p.texto("obs", (24, 668, 1232, 44), OBS_CURTA)

cr = pd.crosstab(E.Cluster, E.Selo, normalize="index"); rm = E.groupby("Cluster")["Renda do Município"].median(); GR = "Grandes e completas"; PS = "Pequenas e simples"
reais = lambda v: f"R$ {v:,.0f}".replace(",", ".")
p = Pag("Clusters", analise=[
  ("Uma conferência independente", ["Separei as escolas em 4 grupos sem olhar para os selos, só por estrutura, tecnologia, equipe, porte e renda. Depois vi para qual selo cada grupo vai."]),
  ("A regra faz sentido", [f"{pc(cr.loc['Médias e populares', 'Kepler'])} das médias e populares ficam com Kepler, e {pc(cr.loc['Pequenas e equipadas', 'Uno'])} das pequenas e equipadas com Uno. "
                           f"Com todos os pesos iguais, {pc(OBP['Mesmo selo com pesos iguais'])} das escolas manteriam o selo."]),
  ("Onde há disputa", [f"As grandes e completas se dividem entre Uno ({pc(cr.loc[GR, 'Uno'])}), Compartilha ({pc(cr.loc[GR, 'Compartilha'])}) e Farias Brito ({pc(cr.loc[GR, 'Farias Brito'])}): é onde mais vale conversar com a escola."]),
  ("A revisar", [f"{pc(cr.loc[PS, 'Kepler'])} das pequenas e simples vão para Kepler, mas a renda das cidades delas ({reais(rm[PS])}) é parecida com a geral ({reais(E['Renda do Município'].median())})."]),
  ("Limite", [f"Os grupos se misturam nas bordas (silhueta de {str(round(OBP['Silhueta dos clusters'], 2)).replace('.', ',')}, numa escala até 1). Por isso o selo vem das notas, e o cluster serve para conferir."])],
  proxima=("Mapa", "Onde estão essas escolas?"))
p.cabeca("Que grupos de escolas aparecem nos dados?")
ICO_C = dict(zip(COR_C, ("cluster_grandes.svg", "cluster_medias.svg", "cluster_equipadas.svg", "cluster_simples.svg")))
for i, c in enumerate(COR_C):
    x = 216 + i * 184
    p.texto(f"card_{i}", (x, 96, 172, 92), [[(c, 10, "#191919", True)]], True, raw=True, pad={"top": L("10D"), "left": L("54D"), "right": L("6D"), "bottom": L("4D")})
    p.imagem(f"card_{i}_ico", (x + 8, 104, 40, 40), ICO_C[c], raw=True)
    p.add(f"card_{i}_valor", (x + 4, 152, 166, 30), {"visualType": "cardVisual", "query": {"queryState": {"Data": proj([f"Resumo {c}"])}},
          "objects": {"value": [{"properties": {"fontSize": L("8D"), "fontColor": C_("#191919")}, "selector": {"id": "default"}}], "label": [{"properties": {"show": L("false")}, "selector": {"id": "default"}}],
                      "padding": [{"properties": SEM, "selector": {"id": "default"}}]},
          "visualContainerObjects": {"title": [{"properties": {"show": L("false")}}], "background": [{"properties": {"show": L("false")}}], "padding": [{"properties": SEM}]}}, raw=True)
p.pontos("pontos", (24, 200, 608, 280), "Cada ponto é uma escola, na cor do seu cluster (amostra de 3.000)")
p.barra("cluster_selo", (648, 200, 608, 280), "Clusters|Cluster", "% das Escolas", "Selo indicado em cada cluster", "Selos|Selo", "barChart")
p.tab("cluster_perfil", (24, 488, 1232, 208), ["Clusters|Cluster", "Alunos por Escola=>Alunos", "% com Ensino Médio=>Com médio", "Renda Mediana=>Renda", "Dispositivos por 100 alunos=>Dispositivos", "Professores com Pós=>Pós"],
      "Valor mediano em cada cluster", "Clusters|Cluster", False, {"Clusters.Cluster": 300, "Medidas.Alunos por Escola": 160, "Medidas.% com Ensino Médio": 180, "Medidas.Renda Mediana": 170, "Medidas.Dispositivos por 100 alunos": 200, "Medidas.Professores com Pós": 140})

ALVOS = ["m_escolas", "m_alunos", "m_renda", "m_selos", "m_clusters", "m_cidades"]
p = Pag("Mapa", {"mapa": ALVOS}, analise=[
  ("Cada região tem um selo", [f"Kepler lidera em {NLID.get('Kepler', 0)} estados, quase todos no Norte e no Nordeste ({pc(RG.loc['Nordeste', 'Kepler'])} das escolas do Nordeste).",
                               f"Compartilha lidera em {NLID.get('Compartilha', 0)}, no Centro-Oeste ({pc(RG.loc['Centro-Oeste', 'Compartilha'])}) e no Sul ({pc(RG.loc['Sul', 'Compartilha'])}).",
                               f"Uno lidera em {NLID.get('Uno', 0)}: {', '.join(LID[LID == 'Uno'].index)}. É o selo mais comum no Sudeste ({pc(RG.loc['Sudeste', 'Uno'])})."]),
  ("Por que importa", ["O selo que lidera no estado aponta onde a equipe de cada marca deve estar, e o clique no mapa mostra as cidades de cada estado."]),
  ("Atenção", [f"São Paulo sozinha tem {mil((E['Município'] == 'São Paulo').sum())} escolas. Nas capitais, os quatro selos aparecem e a escolha é escola a escola."])],
  proxima=("Onde vender", "Por onde começar a vender?"))
p.cabeca("Qual selo lidera em cada estado?")
p.mapa("mapa", (24, 96, 600, 560), "Selo líder por estado (clique para filtrar)")
for i, (n, md_, tt) in enumerate((("m_escolas", "Total de Escolas", "Escolas"), ("m_alunos", "Total de Alunos", "Alunos"), ("m_renda", "Renda Mediana", "Renda"))):
    p.card(n, (640 + i * 208, 96, 200, 76), md_, tt, 12)
p.barra("m_selos", (640, 178, 616, 156), "Selos|Selo", "% das Escolas", "Escolas por selo", catw=8)
p.barra("m_clusters", (640, 340, 616, 156), "Clusters|Cluster", "Total de Escolas", "Escolas por cluster", cor=cores("Clusters", "Cluster", COR_C), margem=55, catw=8)
p.tab("m_cidades", (640, 502, 616, 154), ["Escolas|Município", "Escolas|UF", "Selo Líder=>Selo", "Total de Escolas=>Escolas", "Total de Alunos=>Alunos"], "Cidades com mais alunos", "Total de Alunos", larg={"Escolas.Município": 170, "Escolas.UF": 50, "Medidas.Selo Líder": 110, "Medidas.Total de Escolas": 100, "Medidas.Total de Alunos": 120})
p.texto("obs", (24, 664, 1232, 48), OBS_CURTA)

p = Pag("Onde vender", analise=[
  ("Foco na prioridade A", [f"{mil(len(A))} escolas ({pc(len(A) / NT)}) têm 200 alunos ou mais e um selo bem à frente. Elas somam {mi(A.Alunos.sum())} de alunos, {pc(A.Alunos.sum() / AT)} do total.",
                            f"Os estados com mais alunos em prioridade A são {UFA.index[0]}, {UFA.index[1]}, {UFA.index[2]}, {UFA.index[3]} e {UFA.index[4]}."]),
  ("Redes multiplicam a venda", [f"{mil(len(RE))} escolas pertencem a {mil(RE.Rede.nunique())} redes, com {mi(RE.Alunos.sum())} de alunos. A maior tem {mil(RMAX['size'])} escolas: negociar com a mantenedora alcança todas de uma vez."]),
  ("Como usar", ["Filtre Prioridade A e o selo no menu: as tabelas mostram as cidades e as redes por onde começar. A lista completa está na página seguinte."])],
  proxima=("Lista de escolas", "Quais escolas visitar?"))
p.cabeca("Onde cada selo tem mais espaço?")
p.barra("uf", (24, 96, 1232, 290), "Escolas|UF", "Alunos Prioridade A", "Alunos em escolas de prioridade A, por estado e selo", "Selos|Selo", "columnChart", por_valor=True, rotulo=False)
p.tab("municipios", (24, 402, 608, 294), ["Escolas|Município", "Escolas|UF", "Escolas Prioridade A=>Esc. A", "Alunos Prioridade A=>Alunos A", "Total de Escolas=>Total"], "Cidades com mais alunos em prioridade A", "Alunos Prioridade A", larg={"Escolas.Município": 165, "Escolas.UF": 60, "Medidas.Escolas Prioridade A": 95, "Medidas.Alunos Prioridade A": 130, "Medidas.Total de Escolas": 95})
p.tab("redes", (648, 402, 608, 294), ["Escolas|Rede=>Rede (maior escola)", "Selo Principal=>Selo", "Escolas em Rede=>Esc.", "Alunos em Rede=>Alunos"], "Redes: uma venda alcança várias escolas", "Alunos em Rede", larg={"Escolas.Rede": 215, "Medidas.Selo Principal": 125, "Medidas.Escolas em Rede": 70, "Medidas.Alunos em Rede": 120})

p = Pag("Lista de escolas"); p.cabeca("Qual é a indicação de cada escola?")
for i, (c, ent) in enumerate((("Cluster", "Clusters"), ("Município", "Escolas"), ("Porte", "Escolas"), ("Ensino Médio", "Escolas"))):
    p.filtro("f_" + str(i), (24 + i * 312, 92, 296, 76), c, ent)
p.tab("lista", (24, 176, 1232, 520), ["Escolas|Escola", "Escolas|Município", "Escolas|UF", "Selos|Selo", "Escolas|Aderência", "Escolas|Segundo Selo", "Escolas|Prioridade", "Escolas|Nota ENEM", "Escolas|Rede", "Total de Alunos=>Alunos"],
      "Escolas, das maiores para as menores", "Total de Alunos", larg={"Escolas.Escola": 300, "Escolas.Rede": 170, "Escolas.Município": 124})

p = Pag("Método", filtros=False); p.cabeca("Como a nota de cada selo é calculada?", False)
p.tab("criterios", (24, 96, 744, 600), ["Selos|Selo", "Critérios|Critério", "Peso", "Critérios|Fonte"], "Critérios e pesos (somam 100 em cada selo)", "Selos|Selo", False, {"Selos.Selo": 106, "Critérios.Critério": 346, "Medidas.Peso": 50, "Critérios.Fonte": 200})
T = lambda s: [(s, 10, "#191919", True)]; B = lambda s: [(s, 9.5, "#404040", False)]
p.texto("como_ler", (784, 96, 472, 476), [T("Como ler"), B("Cada escola recebe uma nota de 0 a 100 em cada selo e fica com a maior. Nota 80 quer dizer que ela supera 80% das escolas parecidas naquele selo."), B(""),
  T("Escolas parecidas"), B("Escolas com nota de ENEM são comparadas entre si, e as demais também. Só as com nota de ENEM podem receber Farias Brito."), B(""),
  T("Alunos"), B("Só contam alunos presenciais: o ensino médio a distância e as escolas só EaD ficaram de fora. A participação no ENEM ainda usa o 3º ano com EaD, porque o Censo não separa a série por tipo de aula; isso afeta 1 escola."), B(""),
  T("Prioridade"), B("A: 200 alunos ou mais, nota de 75 ou mais e 10 pontos à frente do segundo selo. B: as outras com 200 alunos ou mais. C: menos de 200 alunos."), B(""),
  T("Limites"), B("A renda é a média do município, não das famílias da escola. O Censo não traz mensalidade nem o material que a escola já usa. Como a nota é relativa, o tamanho de cada selo mostra onde a escola se destaca, e não a demanda.")], True)

p.texto("obs", (784, 584, 472, 112), [T("Observação sobre o Censo"), B(OBS)], True)

p = Pag("Conclusões", filtros=False); p.cabeca("O que os dados mostram e o que fazer?", False)
uf3 = lambda s_: ", ".join(A[A.Selo == s_].groupby("UF").Alunos.sum().sort_values(ascending=False).head(3).index)
na = lambda s_: mil((A.Selo == s_).sum())
CONC = [
  ("Kepler é o maior mercado e é regional", f"{mil(SE.n['Kepler'])} escolas ({pc(SE.n['Kepler'] / NT)}) e {mi(SE.al['Kepler'])} de alunos. É o selo de {pc(RG.loc['Nordeste', 'Kepler'])} das escolas do Nordeste e de {pc(RD.loc['Até R$ 1.200', 'Kepler'])} das escolas em cidades com renda até R$ 1.200. Prioridade A: {na('Kepler')} escolas, mais alunos em {uf3('Kepler')}."),
  ("Uno é o selo das cidades ricas e das escolas equipadas", f"{mil(SE.n['Uno'])} escolas ({pc(SE.n['Uno'] / NT)}). É o selo de {pc(RD.loc['Acima de R$ 2.000', 'Uno'])} das escolas em cidades acima de R$ 2.000 e de {pc(cr.loc['Pequenas e equipadas', 'Uno'])} das pequenas e equipadas. Prioridade A: {na('Uno')} escolas, mais alunos em {uf3('Uno')}."),
  ("Farias Brito é um nicho de escolas grandes", f"Só {pc(SE.n['Farias Brito'] / NT)} das escolas, mas {pc(SE.al['Farias Brito'] / AT)} dos alunos. É o selo de {pc(PT.loc['Mais de 1.000', 'Farias Brito'])} das escolas com mais de 1.000 alunos. ENEM mediano de {mil(md('Farias Brito', 'Nota ENEM'))}, contra {mil(E['Nota ENEM'].median())}. Prioridade A: {na('Farias Brito')} escolas, mais alunos em {uf3('Farias Brito')}."),
  ("Compartilha domina o Centro-Oeste e o Sul", f"É o selo de {pc(RG.loc['Centro-Oeste', 'Compartilha'])} das escolas do Centro-Oeste e {pc(RG.loc['Sul', 'Compartilha'])} do Sul. A marca é a equipe: {pc(md('Compartilha', '% Formação Continuada'))} dos professores com formação continuada, contra {pc(E['% Formação Continuada'].median())}. Prioridade A: {na('Compartilha')} escolas, mais alunos em {uf3('Compartilha')}."),
  ("A prioridade A concentra o esforço", f"{mil(len(A))} escolas ({pc(len(A) / NT)}) somam {mi(A.Alunos.sum())} de alunos ({pc(A.Alunos.sum() / AT)} do total). Começar por elas dá o maior alcance por visita."),
  ("Redes multiplicam a venda", f"{mil(len(RE))} escolas estão em {mil(RE.Rede.nunique())} redes, com {mi(RE.Alunos.sum())} de alunos. A maior tem {mil(RMAX['size'])} escolas e {mil(RMAX['sum'])} alunos: a negociação com a mantenedora vale por todas."),
  ("A disputa mais comum é Uno contra Compartilha", f"{pc(len(DISP) / NT)} das escolas têm indicação disputada, e {mil(UC)} delas ficam entre esses dois selos. É a escola com tecnologia e equipe forte: oferta combinada ou conversa decidem melhor que a nota."),
  ("Um ponto a revisar", f"{pc(cr.loc[PS, 'Kepler'])} das pequenas e simples vão para Kepler, mas a renda das cidades delas ({reais(rm[PS])}) é parecida com a geral. Ali o Kepler vem da estrutura simples, e não da renda: vale validar com o time comercial.")]
for i, (tit, txt) in enumerate(CONC):
    p.texto(f"conc_{i}", (24 + (i % 2) * 624, 96 + (i // 2) * 134, 608, 126), [[(f"{i + 1}. ", 11, "#191919", True), (tit, 11, "#191919", True)], [(txt, 9.5, "#404040", False)]], True)
p.texto("passos", (24, 632, 1232, 64), [[("Próximos passos  ", 10, "#FFFFFF", True), ("1. Cruzar com a base de clientes para medir o acerto e recalibrar os pesos.   2. Trocar a renda do município por um dado mais perto da escola, como a mensalidade.   "
         "3. Testar a lista de prioridade A com o time comercial numa região antes de usar em escala.", 9.5, "#E5E7EB", False)]], cor_fundo=ESCURO, pad={k: L("12D") for k in ("top", "bottom", "left", "right")})
grava(f"{NOME}.Report/definition/pages/pages.json", {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/pagesMetadata/1.1.0/schema.json", "pageOrder": PAGS, "activePageName": PAGS[0]})
print("ok", OUT, len(PAGS), "paginas")
