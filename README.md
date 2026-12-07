# Case Selos: qual selo oferecer a cada escola privada

Análise das 29.630 escolas privadas do Censo Escolar 2025. Para cada escola, indica qual dos quatro selos da empresa faz mais sentido: Kepler (mercado popular), Uno (tecnologia), Farias Brito (ENEM e vestibular) ou Compartilha (estrutura pedagógica).

**O raciocínio completo está em [docs/raciocinio.md](docs/raciocinio.md):** os critérios e pesos de cada selo, como a nota é calculada, as conferências, os problemas encontrados nos dados e as conclusões de negócio.

## Resultado em resumo

| Selo | Escolas | Alunos | Prioridade A |
|---|---|---|---|
| Kepler | 11.280 (38%) | 2.215.727 | 2.057 |
| Uno | 8.733 (29%) | 1.870.361 | 1.337 |
| Farias Brito | 1.327 (4%) | 824.859 | 551 |
| Compartilha | 8.290 (28%) | 1.957.754 | 1.594 |

- **Indicação clara:** 72% das escolas têm o primeiro selo pelo menos 10 pontos à frente do segundo.
- **Prioridade A:** 5.539 escolas (19%) concentram 38% dos alunos.
- **Conferência independente:** uma clusterização que não olha para os selos encontra 4 grupos que batem com a regra. 62% das escolas médias e populares ficam com Kepler e 64% das pequenas e equipadas ficam com Uno.

## Dashboard

O relatório Power BI fica em `powerbi/CaseSelosV3.pbip` (formato PBIP), com menu e filtros na lateral. As páginas contam a análise como uma história. Cada página responde uma pergunta, e as cinco primeiras têm um painel **Análise** à direita com o que os dados mostram. O botão no fim do painel leva à próxima pergunta.

| Página | Pergunta | Painel Análise |
|---|---|---|
| Visão geral | Qual selo oferecer para cada escola privada? | A resposta, e o peso da renda e do porte |
| Perfil dos selos | O que diferencia as escolas de cada selo? | Cada selo se destaca no que promete |
| Clusters | Esses grupos existem sem a regra? | A conferência independente e o ponto a revisar |
| Mapa | Qual selo lidera em cada estado? | Onde cada selo domina |
| Onde vender | Por onde começar a vender? | Prioridade A, mantenedoras e bandeiras |
| Lista de escolas | Quais escolas visitar? | — (é a ferramenta de consulta) |
| Método | Como a nota é calculada? | Critérios, pesos, regras e limites |
| Conclusões | O que os dados mostram e o que fazer? | As 8 conclusões de negócio e os próximos passos |

Os textos dos painéis e das conclusões são calculados a partir da base pelo script que gera o relatório. Eles descrevem todas as escolas e não mudam com os filtros.

**Para abrir:** antes de atualizar os dados no Power BI, ajuste o caminho da planilha no parâmetro `CaminhoArquivo` (`powerbi/CaseSelosV3.SemanticModel/definition/expressions.tmdl`).

## De onde vem cada número

A base `base_escolas.xlsx` traz só dados brutos (INEP e IBGE) e uma coluna calculada fora: o Cluster. Toda regra de negócio fica dentro do Power BI, onde dá para ler e auditar.

| Camada | Onde | O que calcula |
|---|---|---|
| Script Python | `scripts/3_base_e_selos.py` | Filtro das escolas (funil), junção do ENEM e da renda, e o **Cluster** (k-means com 4 grupos sobre 13 indicadores, mais PCA para os eixos do gráfico). É um modelo estatístico, sem equivalente em DAX, e o dashboard avisa que vem de script. |
| Power Query | consulta `Escolas` (cópia legível em `powerbi/escolas.pq`) | Alunos presenciais, indicadores por escola, percentil de cada critério entre escolas parecidas, nota de cada selo com os pesos da tabela `Critérios`, **Mantenedora** e **Bandeira**. |
| DAX | colunas calculadas da tabela `Escolas` | Selo, Segundo Selo, Aderência, Diferença, Indicação, Prioridade, Porte e Faixa de Renda. |

**Pesos:** ficam na aba `Criterios` da base (tabela `Critérios` no modelo), com o indicador e o sentido de cada critério. Mudar um peso e atualizar o Power BI recalcula as notas.

**Mantenedora × Bandeira.** São dois jeitos de ver rede:
- *Mantenedora:* escolas com a mesma raiz de CNPJ (8 primeiros dígitos) da mantenedora. É quem assina o contrato.
- *Bandeira:* a rede que aparece no nome da escola (Adventista, Marista, Objetivo, Anglo...). Uma bandeira pode ter várias mantenedoras: as 331 escolas adventistas estão em 16 CNPJs. A regra está em `regras/bandeiras.csv` (palavra inteira no nome; vale a primeira linha que bater). A lista foi montada com ajuda de IA e revisada; nomes genéricos (Batista, Montessori, Sagrado Coração) ficaram de fora, porque juntariam escolas sem relação. Para incluir uma rede, basta acrescentar uma linha e rodar o script 3.

**Conferência:** o script 3 grava `dados/referencia_python.csv` com as mesmas contas feitas em Python. Os totais do Power BI devem bater com ela.

## Como reproduzir

Os dados brutos (cerca de 1 GB) não estão no repositório. A base pronta é `base_escolas.xlsx`.

1. Baixe os microdados do INEP:
   - Censo Escolar 2025: extraia as tabelas para `dados/censo2025`.
   - ENEM 2025: deixe o zip baixado.
2. Gere as bases auxiliares:
   ```
   python scripts/1_enem_por_escola.py <zip do ENEM 2025> dados/enem2025_por_escola.csv
   python scripts/2_renda_ibge.py dados/renda_municipio.csv
   ```
   O script do ENEM usa o 7-Zip em `C:\Program Files\7-Zip`.
3. Monte a base e as notas de cada selo:
   ```
   python scripts/3_base_e_selos.py dados/censo2025 dados/enem2025_por_escola.csv dados/renda_municipio.csv base_escolas.xlsx
   ```
   Os pesos iniciais ficam no dicionário `PESOS` do script e vão para a aba `Criterios`.
4. Abra `powerbi/CaseSelosV3.pbip` e clique em **Atualizar**. O Power Query e o DAX recalculam tudo.

   O `scripts/4_gerar_powerbi.py` gerou a primeira versão do relatório. Ele recria os arquivos e apagaria os ajustes feitos depois, por isso não deve ser rodado de novo.

Requisitos: Python 3 com pandas, numpy, scikit-learn, scipy e openpyxl.

## Estrutura

```
docs/raciocinio.md   raciocínio, critérios e conclusões
scripts/             dados -> base bruta + cluster
regras/bandeiras.csv bandeiras de rede pelo nome da escola
powerbi/             relatório (PBIP: modelo TMDL e relatório PBIR)
icones/              ícones do menu e dos clusters
base_escolas.xlsx    base bruta, uma linha por escola (+ Cluster)
web/                 versão web do dashboard com chatbot
```

## Fontes

- **INEP:** Censo Escolar 2025 e ENEM 2025 (microdados).
- **IBGE:** Censo 2022, renda domiciliar per capita por município (SIDRA, tabela 10295).
