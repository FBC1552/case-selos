let
    // ===== 1. Base bruta =====
    // Colunas do INEP (Censo Escolar 2025 e ENEM 2025) e do IBGE (renda), como vieram.
    // A única coluna calculada fora do Power BI é CLUSTER (com EIXO_X e EIXO_Y): modelo k-means
    // treinado no script Python scripts/3_base_e_selos.py. Todo o resto é calculado aqui ou em DAX.
    Fonte = Excel.Workbook(File.Contents(CaminhoArquivo), null, true),
    Bruto = Table.PromoteHeaders(Fonte{[Item="Escolas", Kind="Sheet"]}[Data], [PromoteAllScalars=true]),
    ColunasTexto = {"CO_ENTIDADE", "NO_ENTIDADE", "NO_REGIAO", "SG_UF", "NO_UF", "NO_MUNICIPIO", "CLUSTER"},
    Tipado = Table.TransformColumnTypes(Bruto, List.Transform(Table.ColumnNames(Bruto), each {_, if List.Contains(ColunasTexto, _) then type text else type number})),

    // ===== 2. Funções de apoio =====
    Div = (a, b) => if a = null or b = null or b <= 0 then null else a / b,   // divisão sem erro: denominador vazio ou zero dá vazio
    Q = (v) => if v = null or v >= 88888 then null else v,                     // 88888 é o código do INEP para valor extremo
    Um = (v) => if v = 1 then 1 else 0,                                          // indicador do Censo (1 = sim)
    Entre0e1 = (v) => if v = null then null else List.Min({List.Max({v, 0}), 1}),
    ItensEstrutura = {"IN_AUDITORIO", "IN_BIBLIOTECA", "IN_LABORATORIO_CIENCIAS", "IN_LABORATORIO_INFORMATICA", "IN_PATIO_COBERTO", "IN_PISCINA",
        "IN_QUADRA_ESPORTES_COBERTA", "IN_REFEITORIO", "IN_SALA_ATELIE_ARTES", "IN_SALA_MUSICA_CORAL", "IN_SALA_ESTUDIO_DANCA", "IN_SALA_MULTIUSO",
        "IN_SALA_PROFESSOR", "IN_AREA_VERDE", "IN_SALA_ATENDIMENTO_ESPECIAL"},
    MinimoEnem = 10,          // alunos com todas as provas para a média da escola valer
    SemFormacao = {"SP"},     // estados em que a formação continuada parece mal preenchida no Censo

    // ===== 3. Alunos presenciais =====
    // O ensino médio a distância não usa a sala, os professores nem os equipamentos da escola.
    MedioPresencial = Table.AddColumn(Tipado, "Alunos no Médio", each List.Max({([QT_MAT_MED] ?? 0) - ([QT_MAT_MED_EAD] ?? 0), 0}), type number),
    Alunos = Table.AddColumn(MedioPresencial, "Alunos", each ([QT_MAT_INF] ?? 0) + ([QT_MAT_FUND] ?? 0) + [Alunos no Médio], type number),

    // ===== 4. Indicadores por escola (um por critério) =====
    Indicadores = Table.AddColumn(Alunos, "_i", each [
        renda = [RENDA],
        infra = List.Sum(List.Transform(ItensEstrutura, (c) => Um(Record.Field(_, c)))),
        al_prof = Div([Alunos], [QT_DOC_BAS]),
        moveis_qt = Q([QT_COMP_PORTATIL_ALUNO]) + Q([QT_TABLET_ALUNO]),
        disp = Div(Q([QT_DESKTOP_ALUNO]) + moveis_qt, [Alunos]),
        moveis = Div(moveis_qt, [Alunos]),
        lousa = Div(Q([QT_EQUIP_LOUSA_DIGITAL]), [QT_SALAS_UTILIZADAS]),
        projetor = Div(Q([QT_EQUIP_MULTIMIDIA]) + Q([QT_EQUIP_TV]), [QT_SALAS_UTILIZADAS]),
        internet = Um([IN_INTERNET_ALUNOS]) + Um([IN_INTERNET_APRENDIZAGEM]),
        enem = if [ENEM_N] <> null and [ENEM_N] >= MinimoEnem then [ENEM_MEDIA] else null,
        part = Entre0e1(Div([ENEM_N], [QT_MAT_MED_3])),
        p_medio = Div([Alunos no Médio], [Alunos]),
        exame = Um([IN_EXAME_SELECAO]),
        pos = Div([QT_DOC_BAS_ESCO_SUP_GRAD] - [QT_DOC_BAS_ESCO_SUP_POS_NENHUM], [QT_DOC_BAS]),
        formcont_censo = let x = Div([QT_DOC_BAS_ESPEC_NENHUM], [QT_DOC_BAS]) in if x = null then null else 1 - x,
        formcont = if List.Contains(SemFormacao, [SG_UF]) then null else formcont_censo,
        coord = Div(Q([QT_PROF_COORDENADOR]) + Q([QT_PROF_PEDAGOGIA]), [QT_TUR_BAS]),
        gestor_pos = Entre0e1(Div([QT_GEST_BAS_ESCO_SUP_GRAD] - [QT_GEST_BAS_ESCO_SUP_POS_NENHUM], [QT_GEST_BAS]))
    ]),
    NomesIndicadores = {"renda", "infra", "al_prof", "disp", "moveis", "lousa", "projetor", "internet", "enem", "part", "p_medio", "exame", "pos", "formcont_censo", "formcont", "coord", "gestor_pos"},
    Abertos = Table.ExpandRecordColumn(Indicadores, "_i", NomesIndicadores, List.Transform(NomesIndicadores, each "i_" & _)),
    // escolas com ENEM são comparadas entre si; escolas sem ENEM, entre si
    ComGrupo = Table.Buffer(Table.AddColumn(Abertos, "TemENEM", each [i_enem] <> null, type logical)),

    // ===== 5. Percentil (0 a 100) dentro do grupo, com empate pela posição média =====
    Percentil = (t as table, col as text, saida as text) as table =>
        let
            Validos = Table.SelectRows(Table.SelectColumns(t, {"CO_ENTIDADE", "TemENEM", col}), each Record.Field(_, col) <> null),
            PorGrupo = Table.Group(Validos, {"TemENEM"}, {{"_g", (g) =>
                let
                    n = Table.RowCount(g),
                    Ordenado = Table.AddIndexColumn(Table.Sort(g, {{col, Order.Ascending}}), "_pos", 1, 1),
                    PorValor = Table.Group(Ordenado, {col}, {{"_rank", each (List.Min([_pos]) + List.Max([_pos])) / 2, type number}, {"_id", each [CO_ENTIDADE], type list}}),
                    UmPorEscola = Table.ExpandListColumn(PorValor, "_id"),
                    ComPct = Table.AddColumn(UmPorEscola, saida, each [_rank] / n * 100, type number)
                in
                    Table.SelectColumns(ComPct, {"_id", saida})}}),
            Juntos = Table.Combine(PorGrupo[_g]),
            Junta = Table.Join(t, "CO_ENTIDADE", Juntos, "_id", JoinKind.LeftOuter)
        in
            Table.RemoveColumns(Junta, {"_id"}),

    // ===== 6. Critérios e pesos (aba Criterios: Selo, Critério, Peso, Indicador, Sentido) =====
    Criterios = Table.Buffer(Table.TransformColumnTypes(
        Table.PromoteHeaders(Fonte{[Item="Criterios", Kind="Sheet"]}[Data], [PromoteAllScalars=true]),
        {{"Selo", type text}, {"Indicador", type text}, {"Peso", type number}, {"Sentido", type number}})),
    // Sentido 1 = quanto mais, melhor; -1 = quanto menos, melhor (ex.: renda para Kepler)
    Pares = Table.ToRecords(Table.Distinct(Table.SelectColumns(Criterios, {"Indicador", "Sentido"}))),
    NomeP = (r) => "p_" & r[Indicador] & "_" & Text.From(r[Sentido]),
    ComPercentis = List.Accumulate(Pares, ComGrupo, (t, r) =>
        let
            ComValor = Table.AddColumn(t, "_v", each let x = Record.Field(_, "i_" & r[Indicador]) in if x = null then null else x * r[Sentido], type number),
            Pct = Percentil(ComValor, "_v", NomeP(r))
        in
            Table.Buffer(Table.RemoveColumns(Pct, {"_v"}))),

    // ===== 7. Nota de cada selo =====
    // média dos percentis ponderada pelos pesos; critério sem dado sai da conta (não conta contra a escola).
    // Farias Brito só existe para escola com ENEM. No fim, a média vira percentil de novo (0 a 100).
    SelosLista = List.Distinct(Criterios[Selo]),
    ComNotas = List.Accumulate(SelosLista, ComPercentis, (t, selo) =>
        let
            Crits = List.Buffer(Table.ToRecords(Table.SelectRows(Criterios, each [Selo] = selo))),
            Media = Table.AddColumn(t, "_m", (e) =>
                let
                    Soma = List.Accumulate(Crits, [num = 0, den = 0], (s, r) =>
                        let p = Record.Field(e, NomeP(r)) in if p = null then s else [num = s[num] + p * r[Peso], den = s[den] + r[Peso]]),
                    m = if Soma[den] = 0 then null else Soma[num] / Soma[den]
                in
                    if selo = "Farias Brito" and not e[TemENEM] then null else m, type number),
            Nota = Percentil(Media, "_m", "Nota " & selo)
        in
            Table.Buffer(Table.RemoveColumns(Nota, {"_m"}))),

    // ===== 8. Mantenedora: escolas com a mesma raiz de CNPJ (8 primeiros dígitos) =====
    ComRaiz = Table.AddColumn(ComNotas, "_raiz", each let c = [NU_CNPJ_MANTENEDORA] in if c <> null and c > 0 and c < 99999999999999 then Number.IntegerDivide(c, 1000000) else null),
    PorRaiz = Table.Group(Table.SelectRows(ComRaiz, each [_raiz] <> null), {"_raiz"}, {
        {"_qtd", Table.RowCount, Int64.Type},
        {"_maior", each Text.Trim(Table.Max(_, "Alunos")[NO_ENTIDADE]), type text}}),
    ComMantenedora = Table.Join(ComRaiz, "_raiz", Table.RenameColumns(PorRaiz, {{"_raiz", "_r"}}), "_r", JoinKind.LeftOuter),

    // ===== 9. Bandeira: rede pelo nome da escola (aba Bandeiras, gerada de regras/bandeiras.csv) =====
    // Palavra inteira no nome; a primeira linha da tabela que bater vence.
    Bandeiras = List.Buffer(List.Transform(Table.ToRecords(Table.PromoteHeaders(Fonte{[Item="Bandeiras", Kind="Sheet"]}[Data], [PromoteAllScalars=true])),
        (r) => [Bandeira = r[Bandeira], Tipo = r[Tipo], Palavras = List.Transform(Text.Split(r[Palavras], "|"), each " " & _ & " ")])),
    SoLetras = (s) => " " & Text.Combine(List.Select(Text.Split(Text.Combine(List.Transform(Text.ToList(Text.Upper(s ?? "")),
        each if (_ >= "A" and _ <= "Z") or (_ >= "0" and _ <= "9") then _ else " ")), " "), each _ <> ""), " ") & " ",
    ComBandeira = Table.AddColumn(ComMantenedora, "_b", each let nome = SoLetras([NO_ENTIDADE]) in
        List.First(List.Select(Bandeiras, (b) => List.AnyTrue(List.Transform(b[Palavras], (p) => Text.Contains(nome, p)))), null)),

    // ===== 10. Colunas finais do modelo =====
    Finais = Table.AddColumn(ComBandeira, "_f", each [
        #"Código INEP" = [CO_ENTIDADE],
        Escola = Text.Trim([NO_ENTIDADE]),
        #"Região" = [NO_REGIAO], UF = [SG_UF], Estado = [NO_UF], #"Município" = [NO_MUNICIPIO],
        Tipo = {null, "Particular", "Comunitária", "Confessional", "Filantrópica"}{[TP_CATEGORIA_ESCOLA_PRIVADA] ?? 0},
        Alunos = [Alunos], #"Alunos no Médio" = [Alunos no Médio],
        #"Ensino Médio" = if [Alunos no Médio] > 0 then "Sim" else "Não",
        Professores = [QT_DOC_BAS], Turmas = [QT_TUR_BAS],
        #"Renda do Município" = [RENDA],
        #"Nota ENEM" = [i_enem],
        #"Alunos no ENEM" = if [i_enem] = null then null else [ENEM_N],
        #"Dispositivos por 100 Alunos" = if [i_disp] = null then null else [i_disp] * 100,
        #"Tem Lousa Digital" = Um([IN_EQUIP_LOUSA_DIGITAL]),
        #"% Professores com Pós" = [i_pos],
        #"% Formação Continuada" = [i_formcont],
        #"Coordenação por Turma" = [i_coord],
        #"Itens de Estrutura" = [i_infra],
        #"Nota Kepler" = [Nota Kepler], #"Nota Uno" = [Nota Uno], #"Nota Farias Brito" = [Nota Farias Brito], #"Nota Compartilha" = [Nota Compartilha],
        Cluster = [CLUSTER], #"Eixo X" = [EIXO_X], #"Eixo Y" = [EIXO_Y],
        Mantenedora = if [_qtd] <> null and [_qtd] >= 2 then [_maior] else "Escola única",
        #"Escolas na Mantenedora" = [_qtd] ?? 1,
        Bandeira = if [_b] = null then null else [_b][Bandeira],
        #"Tipo de Bandeira" = if [_b] = null then null else [_b][Tipo]
    ]),
    NomesFinais = {"Código INEP", "Escola", "Região", "UF", "Estado", "Município", "Tipo", "Alunos", "Alunos no Médio", "Ensino Médio", "Professores", "Turmas",
        "Renda do Município", "Nota ENEM", "Alunos no ENEM", "Dispositivos por 100 Alunos", "Tem Lousa Digital", "% Professores com Pós", "% Formação Continuada",
        "Coordenação por Turma", "Itens de Estrutura", "Nota Kepler", "Nota Uno", "Nota Farias Brito", "Nota Compartilha", "Cluster", "Eixo X", "Eixo Y",
        "Mantenedora", "Escolas na Mantenedora", "Bandeira", "Tipo de Bandeira"},
    Resultado = Table.FromRecords(Table.Column(Finais, "_f"), NomesFinais),
    Tipos = Table.TransformColumnTypes(Resultado, {
        {"Código INEP", type text}, {"Escola", type text}, {"Região", type text}, {"UF", type text}, {"Estado", type text}, {"Município", type text}, {"Tipo", type text},
        {"Alunos", Int64.Type}, {"Alunos no Médio", Int64.Type}, {"Ensino Médio", type text}, {"Professores", Int64.Type}, {"Turmas", Int64.Type},
        {"Renda do Município", type number}, {"Nota ENEM", type number}, {"Alunos no ENEM", type number}, {"Dispositivos por 100 Alunos", type number},
        {"Tem Lousa Digital", Int64.Type}, {"% Professores com Pós", type number}, {"% Formação Continuada", type number}, {"Coordenação por Turma", type number},
        {"Itens de Estrutura", Int64.Type}, {"Nota Kepler", type number}, {"Nota Uno", type number}, {"Nota Farias Brito", type number}, {"Nota Compartilha", type number},
        {"Cluster", type text}, {"Eixo X", type number}, {"Eixo Y", type number}, {"Mantenedora", type text}, {"Escolas na Mantenedora", Int64.Type},
        {"Bandeira", type text}, {"Tipo de Bandeira", type text}})
in
    Tipos
