# Raciocínio, critérios e conclusões

Este documento explica como cheguei à indicação de um selo para cada escola privada: o que considerei, por que, como conferi e o que os dados mostram para o negócio.

## 1. O problema

A pergunta é qual dos quatro selos da empresa faz mais sentido oferecer a cada escola privada do Brasil:

| Selo | Proposta |
|---|---|
| **Kepler** | Mercado mais popular |
| **Uno** | Escolas com mais tecnologia |
| **Farias Brito** | Foco em ENEM e vestibular |
| **Compartilha** | Estrutura pedagógica forte |

Nenhuma escola da base tem selo. O selo é uma indicação construída a partir do perfil da escola, e não um rótulo que exista nos dados. Por isso não dá para "treinar" um modelo com respostas certas. O caminho foi transformar a proposta de cada selo em critérios mensuráveis e conferir, de forma independente, se os grupos que surgem nos dados batem com essa leitura.

## 2. Dados usados

| Fonte | O que traz |
|---|---|
| INEP, Censo Escolar 2025 (microdados) | Escola, matrículas, professores, turmas, gestores, estrutura e equipamentos |
| INEP, ENEM 2025 (microdados) | Nota média por escola, só de quem fez todas as provas e a redação |
| IBGE, Censo 2022 (SIDRA, tabela 10295) | Renda domiciliar per capita média de cada município |

O Censo Escolar não traz mensalidade. A renda do município foi o melhor substituto público para o poder de compra das famílias, com a limitação de ser uma média da cidade, e não da escola.

## 3. Quais escolas entraram

| Etapa | Escolas |
|---|---|
| Privadas em atividade | 42.454 |
| Com alunos do infantil ao médio | 39.045 |
| Sem convênio com o poder público | 30.237 |
| Sem Sistema S | 29.648 |
| Sem escolas só de ensino a distância | **29.630** |

- **Convênio público e Sistema S saíram:** quem decide o material nessas escolas não é a própria escola, e a lógica de compra é outra.
- **Só alunos presenciais contam:** o ensino médio a distância não usa a sala, os professores nem os equipamentos da escola. Somar esses alunos distorcia os indicadores por aluno. Um caso real: uma escola de Barbacena (MG) tinha 4.674 matrículas, das quais 4.304 eram a distância. Ela aparecia como a 2ª maior escola de prioridade máxima e, com a correção, tem 370 alunos presenciais.

Ficam 29.630 escolas e 6.868.701 alunos.

## 4. Critérios e pesos

Cada selo virou um conjunto de critérios que traduz a sua proposta. Os pesos somam 100 em cada selo.

**Kepler (mercado popular)**

| Critério | Peso | Por quê |
|---|---|---|
| Renda do município (menor) | 45 | É a medida mais direta de público de menor poder de compra |
| Estrutura física (mais simples) | 35 | Escola com menos itens de estrutura tende a ter mensalidade menor |
| Alunos por professor (mais) | 20 | Operação mais enxuta, típica de escola de custo menor |

**Uno (tecnologia)**

| Critério | Peso | Por quê |
|---|---|---|
| Computadores, notebooks e tablets por aluno | 35 | O núcleo da proposta: equipamento na mão do aluno |
| Notebooks e tablets por aluno | 20 | Dispositivo móvel indica uso em sala, e não só laboratório |
| Lousas digitais por sala | 15 | Tecnologia na rotina da sala |
| TVs e projetores por sala | 15 | Idem, num nível mais básico |
| Internet para alunos e para ensino | 15 | Sem internet para o aluno, a plataforma digital não funciona |

**Farias Brito (ENEM e vestibular)**

| Critério | Peso | Por quê |
|---|---|---|
| Nota média no ENEM 2025 | 50 | O resultado que o selo promete |
| Participação no ENEM | 20 | Escola que leva a maioria do 3º ano para a prova tem cultura de vestibular |
| Peso do ensino médio na escola | 15 | O selo conversa mais com escolas centradas no médio |
| Faz exame de seleção | 15 | Sinal de escola seletiva e voltada a desempenho |

**Compartilha (estrutura pedagógica)**

| Critério | Peso | Por quê |
|---|---|---|
| Professores com pós-graduação | 35 | A medida mais confiável de qualificação do corpo docente |
| Coordenadores e apoio pedagógico por turma | 25 | Quem acompanha o projeto pedagógico no dia a dia |
| Professores com formação continuada | 15 | Investimento contínuo na equipe |
| Estrutura física (mais completa) | 15 | Escola que investe em estrutura costuma investir no pedagógico |
| Gestores com pós-graduação | 10 | Gestão qualificada sustenta o projeto |

## 5. Como a nota é calculada

1. **Cada critério vira percentil (0 a 100).** Assim, critérios em escalas diferentes (reais, proporção, contagem) ficam comparáveis, e um valor extremo não domina a nota.
2. **Escolas parecidas são comparadas entre si.** Só 5.999 escolas têm nota de ENEM (com pelo menos 10 alunos com todas as notas). Elas formam um grupo e as demais formam outro. Sem isso, uma escola sem ensino médio seria comparada com colégios de vestibular. Só escolas com nota de ENEM podem receber Farias Brito.
3. **Critério sem dado não pesa contra a escola.** A nota é a média ponderada só dos critérios que a escola tem.
4. **A nota final de cada selo vira percentil de novo.** Nota 80 em Uno quer dizer que a escola supera 80% das escolas parecidas nesse selo.
5. **A escola fica com o selo de maior nota.** O segundo selo também é guardado.

Duas regras de decisão completam a indicação:

- **Indicação clara ou disputada:** é clara quando o primeiro selo está pelo menos 10 pontos à frente do segundo. É o caso de 72% das escolas.
- **Prioridade comercial:**
  - A: 200 alunos ou mais, nota de 75 ou mais e indicação clara;
  - B: as outras escolas com 200 alunos ou mais;
  - C: menos de 200 alunos.

**Onde cada conta é feita.** A base chega ao Power BI só com dados brutos e o Cluster. O Power Query calcula indicadores, percentis e notas (com os pesos da tabela Critérios); colunas DAX aplicam as regras de decisão acima (selo, aderência, diferença, indicação, prioridade, porte, faixa de renda). Só o Cluster vem do script Python, porque k-means é um modelo estatístico que não existe em DAX; o dashboard indica isso no gráfico e na página Método. O script também grava `dados/referencia_python.csv` com as mesmas contas, para conferir os totais.

Uma consequência importante: como a nota é relativa, o tamanho de cada selo mostra onde as escolas se destacam, e não a demanda pelo selo.

## 6. Conferências

**Os pesos mudam o resultado?** Com todos os pesos iguais, 88% das escolas ficam com o mesmo selo. A indicação vem dos critérios escolhidos, e não do ajuste fino dos pesos.

**Os grupos aparecem nos dados sem a regra dos selos?** Rodei uma clusterização (k-means, 4 grupos) que não olha para os selos. Ela usa 13 indicadores de estrutura, tecnologia, equipe, porte e renda, todos em percentil. Ficaram de fora o ENEM, que só 20% das escolas têm, e a formação continuada, pelo problema de São Paulo (seção 7). Os grupos receberam nome pelo perfil:

| Cluster | Escolas | Perfil | Selo mais indicado |
|---|---|---|---|
| Grandes e completas | 7.693 | Muitos alunos e estrutura completa | Dividido: Uno 38%, Compartilha 35%, Farias Brito 15% |
| Médias e populares | 7.661 | Renda menor e turmas cheias | Kepler 62% |
| Pequenas e equipadas | 7.369 | Poucos alunos e muito equipamento | Uno 64% |
| Pequenas e simples | 6.907 | Poucos alunos e pouca estrutura | Kepler 70% |

A regra dos selos e os clusters contam a mesma história nos grupos populares e nos equipados, o que dá confiança na regra. A silhueta é baixa (0,12): os grupos se misturam nas bordas, como é comum em dados reais de escolas. Por isso o selo vem da regra, e o cluster serve para conferir e para descrever o mercado.

## 7. Problemas nos dados e como tratei

- **Formação continuada em São Paulo:** em SP, só 10% dos professores aparecem com formação continuada, em média por escola. Nos outros estados são de 36% a 56%. Parece falha de preenchimento, e não realidade. Esse critério deixou de contar nas escolas de SP, que são 24% do total. As demais notas dessas escolas seguem normais.
- **Ensino a distância:** descrito na seção 3. Resta um efeito: a participação no ENEM usa as matrículas do 3º ano, e o Censo não separa a série por tipo de aula. Isso afeta só uma escola da base e não muda a indicação dela.
- **Valores extremos:** o INEP usa 88888 como código de valor extremo nas contagens de equipamentos. Esses valores viraram "sem dado".

## 8. Conclusões de negócio

1. **Kepler é o maior mercado em escolas e é regional.** São 11.280 escolas (38%) e 2,2 milhões de alunos. É o selo de 60% das escolas do Nordeste e 46% do Norte, e de 72% das escolas em cidades com renda até R$ 1.200.
2. **Uno é o selo das cidades mais ricas e das escolas pequenas bem equipadas.** São 8.733 escolas (29%), com 43% das escolas em cidades acima de R$ 2.000. Lidera no Sudeste (37%) e é forte no Sul (39%).
3. **Farias Brito é um nicho de poucas escolas grandes.** São só 4% das escolas, mas 12% dos alunos (825 mil). Fica com 29% das escolas de mais de 1.000 alunos. A nota mediana no ENEM é 648, contra 600 no total das escolas com nota.
4. **Compartilha domina o Centro-Oeste e o Sul.** É o selo de 48% e 47% das escolas dessas regiões. A marca do grupo é a equipe: 50% dos professores com formação continuada na escola mediana, contra 42% no total (sem SP).
5. **A prioridade A concentra o esforço comercial.** São 5.539 escolas (19%), mas 2,6 milhões de alunos (38%). Por selo: Kepler 2.057 escolas, Compartilha 1.594, Uno 1.337 e Farias Brito 551. As de Farias Brito têm em média mais de 700 alunos.
6. **Redes multiplicam a venda.** Por CNPJ, 3.781 escolas pertencem a 1.087 mantenedoras com duas escolas ou mais, somando 1,8 milhão de alunos; a maior tem 72 escolas e 62 mil alunos. Pelo nome, 1.197 escolas (714 mil alunos) levam uma de 29 bandeiras de rede, como Adventista, Marista, Objetivo e Anglo. A bandeira pega o que o CNPJ não pega: as 331 escolas adventistas estão espalhadas em 16 mantenedoras. Negociar com a mantenedora fecha o contrato; falar com a bandeira abre a porta para todas as mantenedoras dela.
7. **A disputa mais comum é entre Uno e Compartilha.** Das escolas com indicação disputada (28%), 3.336 ficam entre esses dois selos. É o perfil da escola que tem tecnologia e equipe forte. Uma oferta combinada ou a escolha guiada por conversa faz mais sentido do que a regra.
8. **Um ponto a revisar:** 70% das escolas "Pequenas e simples" vão para Kepler. Mas a renda mediana das cidades delas (R$ 1.796) é parecida com a geral (R$ 1.700). Nesse grupo, o Kepler vem mais da estrutura simples do que do público de baixa renda. Vale validar com o time comercial se esse perfil compra Kepler.

## 9. Como o dashboard conta essa história

As páginas seguem a ordem do raciocínio, e cada uma responde uma pergunta:
1. **Resposta:** qual selo para cada escola (Visão geral).
2. **Por quê:** o que diferencia cada selo (Perfil dos selos).
3. **Prova:** os grupos aparecem nos dados sem a regra (Clusters).
4. **Onde:** em quais estados (Mapa).
5. **Por onde começar:** a prioridade A, as mantenedoras e as bandeiras (Onde vender).
6. **Para quem:** quais escolas visitar (Lista de escolas).

O painel "Análise" de cada página resume o que ela mostra e termina com um botão para a próxima pergunta. A página Conclusões reúne as 8 conclusões da seção 8 e os próximos passos. A página Método mostra os critérios, as regras e os limites.

## 10. Limites

- A renda é a média do município, e não a das famílias da escola.
- O Censo não traz mensalidade nem o material que a escola já usa. A análise não sabe quem já é cliente da empresa ou da concorrência.
- A nota é relativa: mostra onde a escola se destaca, e não quanto ela compraria.
- Os pesos são uma proposta fundamentada. O ideal é calibrá-los com o histórico de vendas, comparando a indicação com o selo que cada cliente comprou.

## 11. Próximos passos sugeridos

1. **Cruzar com a base de clientes** para medir o acerto da indicação e recalibrar os pesos.
2. **Trocar a renda do município** por um dado mais próximo da escola, como a mensalidade de fontes de mercado ou a renda do bairro.
3. **Testar a lista de prioridade A** com o time comercial numa região antes de usar em escala.
