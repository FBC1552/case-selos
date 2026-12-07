// Chatbot do case: roteador (IA escolhe ferramentas) -> ferramentas (código calcula) + busca no material -> resposta (IA redige) -> travas.
import { carregarBase, executar, valoresDosFiltros, PAGINAS, type Resultado, type Acao } from "./ferramentas.ts";
import { buscar, EMBEDDING, type Achado } from "./conhecimento.ts";
import { semEmpresa, numerosNaoConferidos } from "./trava.ts";
import type { Base, Filtros } from "../src/calculos/index.ts";

export const MODELO = "@cf/openai/gpt-oss-120b";
export const LIMITE_DIA = 40;           // perguntas por dia neste site (protege a cota do Advogato, mesma conta)
const RAJADA = { janelaMs: 60_000, max: 8 }; // por instância: segura loop/clique repetido

export type Env = { AI: Ai; DB: D1Database; ASSETS: Fetcher; DEV?: string };
export type Pedido = { pergunta: string; historico?: { role: "user" | "assistant"; content: string }[]; pagina?: string; filtros?: Filtros };
export type Resposta = {
  resposta: string; fontes: { fonte: string; titulo: string }[]; acoes: Acao[]; alertas: string[];
  ferramentas: { nome: string; erro?: string }[]; restantes: number; erro?: string;
};

// ---------------------------------------------------------------- cota
const diaUTC = () => new Date().toISOString().slice(0, 10);
async function garantirTabela(db: D1Database) {
  await db.prepare("CREATE TABLE IF NOT EXISTS uso_chat (dia TEXT PRIMARY KEY, perguntas INTEGER NOT NULL DEFAULT 0, neurons REAL NOT NULL DEFAULT 0)").run();
}
export async function usoHoje(db: D1Database) {
  await garantirTabela(db);
  const r = await db.prepare("SELECT perguntas, neurons FROM uso_chat WHERE dia = ?").bind(diaUTC()).first<{ perguntas: number; neurons: number }>();
  return { perguntas: r?.perguntas ?? 0, neurons: Math.round(r?.neurons ?? 0), restantes: Math.max(0, LIMITE_DIA - (r?.perguntas ?? 0)) };
}
async function registrar(db: D1Database, perguntas: number, neurons: number) {
  try {
    await db.prepare(`INSERT INTO uso_chat (dia, perguntas, neurons) VALUES (?,?,?) ON CONFLICT(dia) DO UPDATE SET perguntas = perguntas + excluded.perguntas, neurons = neurons + excluded.neurons`)
      .bind(diaUTC(), perguntas, neurons).run();
  } catch (e) { console.warn("uso_chat:", String(e)); }
}
const rajada: number[] = [];
const neuronsDe = (r: any) => (Number.isFinite(r?.usage?.neurons) ? r.usage.neurons : ((r?.usage?.prompt_tokens ?? 0) * 31818 + (r?.usage?.completion_tokens ?? 0) * 68182) / 1e6);
const textoDe = (r: any): string => r?.choices?.[0]?.message?.content ?? r?.response ?? r?.output_text ?? "";
const cotaEsgotada = (e: unknown) => /\b4006\b|daily free allocation|used up .*neurons/i.test(String((e as Error)?.message ?? e));

// ---------------------------------------------------------------- prompts
function promptRoteador(b: Base, ped: Pedido) {
  const vals = valoresDosFiltros(b);
  return `Você é o roteador do assistente de um case de análise de dados: indicar, para cada uma das 29.630 escolas privadas do Censo Escolar 2025, qual de 4 selos de material didático oferecer (Kepler = mercado popular, Uno = tecnologia, Farias Brito = ENEM e vestibular, Compartilha = estrutura pedagógica). Nenhuma escola tem selo na base: o selo é uma INDICAÇÃO pela maior nota.

Sua tarefa: ler a pergunta e devolver SÓ um JSON (sem texto fora dele) dizendo quais ferramentas rodar. Você não responde a pergunta.

FERRAMENTAS (todas aceitam "filtros": {campo: [valores]}):
- resumo {filtros}: escolas, alunos, prioridade A, % indicação clara e divisão por selo.
- agrupar {filtros, por, quebra?, metrica: escolas|alunos|prioridadeA|alunosPrioridadeA|media, coluna? (só com media), top?}: conta por uma coluna (ex.: por "UF" quebra "Selo").
- mediana {filtros, coluna}: mediana de uma coluna numérica (o dashboard usa medianas nos perfis).
- ranking {filtros, coluna, top?, crescente?}: escolas com maior (ou menor) valor numa coluna, com a ficha completa.
- buscar_escola {termo, municipio?}: acha escola por nome ou código INEP (8 dígitos) e traz a ficha com as 4 notas.
- cidades {filtros, ordem: alunos|alunosPrioridadeA, top?}: municípios com mais alunos e selo líder.
- redes {filtros, top?}: redes de escolas (mesma mantenedora), selo principal, escolas e alunos.
- exportar_excel {filtros, colunas?, pedido}: quando a pessoa pedir planilha/Excel/exportar/baixar a lista. Omita "colunas" (usa as da Lista de escolas) a menos que ela peça colunas específicas (lista) ou "todas as colunas" ("todas"). "pedido" = resumo curto do que ela pediu.
- abrir_pagina {pagina, filtros}: quando pedir para ver/mostrar no dashboard. Páginas: ${PAGINAS.join(", ")}.

CAMPOS DE FILTRO E VALORES EXATOS:
${Object.entries(vals).map(([k, v]) => `- ${k}: ${v.join(" | ")}`).join("\n")}
- Município: nome do município (ex.: "São Paulo"); Mantenedora: nome da mantenedora (CNPJ raiz); Bandeira: rede pelo nome da escola (ex.: "Adventista", "Marista", "Objetivo").
COLUNAS: ${b.colunas.filter((c) => !["Porte Ordem", "Faixa Renda Ordem", "Eixo X", "Eixo Y"].includes(c)).join(", ")}

REGRAS:
- Pergunta sobre números/escolas/estados/cidades -> use ferramentas. Pergunta sobre conceito, critério, fórmula, nomenclatura, onde fica algo no dashboard ou conclusões -> "ferramentas": [] e preencha "busca".
- Use os filtros da tela SÓ se a pessoa se referir a eles ("aqui", "nesses filtros", "nesta seleção"). Senão, a base toda.
- "indicação Uno", "indicadas para Kepler", "selo Uno", "escolas Uno" -> filtro Selo (o selo indicado). A coluna Indicação só tem Clara ou Disputada (distância para o 2º selo); use-a só quando a pessoa falar em clara/disputada/firme/empate.
- A base NÃO tem clientes nem escolas "da empresa" dona dos selos. Pergunta sobre clientes/escolas da empresa/quem já compra -> não filtre Rede; use resumo com os outros filtros (ex.: Município) para mostrar o que é indicado.
- Estado por nome -> filtro UF com a sigla (São Paulo = SP). "Nordeste" -> Região.
- No máximo 4 ferramentas.
- Prefira responder com a leitura mais provável. Só se a pergunta for ambígua a ponto de mudar muito a resposta, devolva "esclarecer" com UMA pergunta curta, e ferramentas vazias.
- Fora do tema do case -> "fora_do_tema": true.

TELA ATUAL: página "${ped.pagina ?? "Visão geral"}", filtros ${JSON.stringify(ped.filtros ?? {})}.

FORMATO: {"ferramentas":[{"nome":"...","args":{...}}],"busca":"termos para procurar no material do case","esclarecer":null,"fora_do_tema":false}`;
}

const INSTRUCAO = `Você é o assistente do case "Selos para escolas privadas" (Censo Escolar 2025). Responda em português do Brasil, direto e curto (até ~150 palavras, listas curtas quando ajudar).

REGRAS:
1. Use SÓ os RESULTADOS das ferramentas e o MATERIAL abaixo. Não invente número, escola, critério ou conclusão. Se não estiver lá, diga que o case não traz essa informação.
2. Números: copie dos RESULTADOS/MATERIAL, no formato brasileiro com PONTO no milhar (29.630; 1.278; 38%; R$ 1.700), nunca com espaço. Percentuais dos resultados já estão em % (38.1 = 38,1%). Não faça contas novas além de arredondar.
3. Nenhuma escola TEM selo: o selo é indicado pelas notas. Fale "selo indicado".
4. Nunca cite o nome da empresa dona dos selos; diga "a empresa" se precisar.
5. Se houver ação de Excel, diga quantas escolas entraram e que o botão abaixo baixa a planilha. Se houver ação de abrir página, diga que o botão abaixo abre o dashboard. Não escreva o botão nem link: a tela mostra o botão sozinha.
6. Quando usar o MATERIAL, cite a fonte entre colchetes, ex.: [Raciocínio §4], [Medida Aderência], [Página Mapa].
7. Se uma ferramenta deu erro (ex.: valor que não existe), explique de forma simples e sugira o valor certo se der.
8. Se a pergunta supõe que a escola JÁ TEM selo ou é cliente, corrija na primeira frase: a base não tem clientes nem selos contratados; o que existe é o selo indicado.
9. Sobre uma escola: diga o selo indicado, a aderência (nota), o segundo selo, a diferença, se a indicação é clara ou disputada e a prioridade.
10. Escreva sempre em português. Não use marcadores como [1] para os resultados das ferramentas (cite só o MATERIAL). Não escreva botões, links nem colchetes de ação.
11. Pesos dos critérios são pontos de 100 (ex.: "peso 45 de 100"), não porcentagem.`;

function extrairJson(s: string): any {
  const i = s.indexOf("{"), j = s.lastIndexOf("}");
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch { return null; }
}

const rotulo = (a: Achado) =>
  a.fonte === "raciocinio" ? `Raciocínio: ${a.titulo}` : a.fonte === "pagina" ? `Página ${a.titulo}` : a.fonte === "medida" ? `Medida ${a.titulo}`
  : a.fonte === "coluna" ? `Coluna ${a.titulo}` : a.fonte === "criterios" ? a.titulo : `Glossário: ${a.titulo}`;

// ---------------------------------------------------------------- fluxo
export async function responder(env: Env, origin: string, ped: Pedido): Promise<Resposta> {
  const vazio = (resposta: string, restantes: number, erro?: string): Resposta => ({ resposta, fontes: [], acoes: [], alertas: [], ferramentas: [], restantes, erro });
  const pergunta = String(ped.pergunta ?? "").trim().slice(0, 800);
  if (pergunta.length < 2) return vazio("Escreva a pergunta.", 0, "vazia");

  const uso = await usoHoje(env.DB);
  if (uso.restantes <= 0) return vazio(`O limite de ${LIMITE_DIA} perguntas de hoje acabou. Renova à meia-noite (UTC, 21h em Brasília). O dashboard e o Excel continuam funcionando.`, 0, "limite");
  const agora = Date.now();
  while (rajada.length && agora - rajada[0] > RAJADA.janelaMs) rajada.shift();
  if (rajada.length >= RAJADA.max) return vazio("Muitas perguntas seguidas. Espere um minuto.", uso.restantes, "rajada");
  rajada.push(agora);

  const b = await carregarBase(env.ASSETS, origin);
  const hist = (ped.historico ?? []).slice(-6).map((m) => ({ role: m.role, content: String(m.content).slice(0, 1200) }));
  let neurons = 0;

  try {
    // 1) roteador + embedding da pergunta em paralelo
    const contexto = hist.length ? `Conversa até aqui:\n${hist.map((m) => `${m.role === "user" ? "Pessoa" : "Assistente"}: ${m.content}`).join("\n")}\n\nPergunta nova: ${pergunta}` : pergunta;
    const [rr, emb] = await Promise.all([
      env.AI.run(MODELO as any, { messages: [{ role: "system", content: promptRoteador(b, ped) }, { role: "user", content: contexto }], max_tokens: 900, temperature: 0.1, reasoning_effort: "low" } as any),
      env.AI.run(EMBEDDING as any, { text: [pergunta] } as any).catch(() => null),
    ]);
    neurons += neuronsDe(rr) + 1;
    const plano = extrairJson(textoDe(rr)) ?? { ferramentas: [], busca: pergunta };
    if (plano.fora_do_tema) { await registrar(env.DB, 1, neurons); return vazio("Só consigo ajudar com o case: as escolas, os selos, os critérios e o dashboard.", uso.restantes - 1); }
    if (plano.esclarecer) { await registrar(env.DB, 1, neurons); return { ...vazio(semEmpresa(String(plano.esclarecer)), uso.restantes - 1) }; }

    // 2) ferramentas (código) + material (busca)
    const pedidas = (Array.isArray(plano.ferramentas) ? plano.ferramentas : []).slice(0, 4);
    const resultados: Resultado[] = pedidas.map((f: any) => executar(b, String(f?.nome ?? ""), f?.args ?? {}));
    const vetor = (emb as any)?.data?.[0] ?? null;
    const material = buscar(`${pergunta} ${plano.busca ?? ""}`, vetor, resultados.length ? 4 : 6, resultados.length ? 4000 : 7000);

    // 3) resposta
    const blocoRes = resultados.length ? resultados.map((r, i) => `[${i + 1}] ${r.ferramenta} ${JSON.stringify(r.args)}\n${r.erro ? "ERRO: " + r.erro : JSON.stringify(r.resultado)}`).join("\n\n") : "(nenhuma ferramenta usada)";
    const blocoMat = material.length ? material.map((m) => `[${rotulo(m)}]\n${m.texto}`).join("\n\n") : "(nenhum trecho relevante)";
    const rr2 = await env.AI.run(MODELO as any, {
      messages: [{ role: "system", content: `${INSTRUCAO}\n\nRESULTADOS DAS FERRAMENTAS:\n${blocoRes}\n\nMATERIAL DO CASE:\n${blocoMat}` }, ...hist, { role: "user", content: pergunta }],
      max_tokens: 1400, temperature: 0.2, reasoning_effort: "low",
    } as any);
    neurons += neuronsDe(rr2);
    await registrar(env.DB, 1, neurons);

    // milhar com espaço (1 278 / 1 278) vira ponto
    let resposta = semEmpresa(textoDe(rr2).trim()).replace(/(\d)[   ](?=\d{3}(?!\d))/g, "$1.") || "(a IA não devolveu texto)";
    // marcadores que o modelo insiste em pôr ([1], 【1】, [buscar_escola]) saem; 【Fonte】 vira [Fonte]
    resposta = resposta.replace(/\s*(\[\d+\]|【\d+】|\[(?:resumo|agrupar|mediana|ranking|buscar_escola|cidades|redes|exportar_excel|abrir_pagina)[^\]]*\])/gi, "")
      .replace(/^[ \t]*\[[^\]\n]{3,}\][ \t]*$/gm, "").replace(/\n{3,}/g, "\n\n").trim()
      .replace(/^For (o|a|os|as) /, "Para $1 ").replace(/^For /, "Para ")
      .replace(/【([^】]+)】/g, " [$1]").replace(/\[​?\s*/g, "[");
    const fontesTexto = `${blocoRes}\n${blocoMat}\n${pergunta}\n${hist.map((m) => m.content).join("\n")}`;
    const soltos = numerosNaoConferidos(resposta, fontesTexto);
    const alertas = soltos.length ? [`Números não encontrados nos dados nem no material: ${soltos.join(", ")}. Confira antes de usar.`] : [];

    return {
      resposta, alertas,
      fontes: material.map((m) => ({ fonte: m.fonte, titulo: rotulo(m) })),
      acoes: resultados.filter((r) => r.acao).map((r) => r.acao!),
      ferramentas: resultados.map((r) => ({ nome: r.ferramenta, erro: r.erro })),
      restantes: uso.restantes - 1,
    };
  } catch (e) {
    if (neurons) await registrar(env.DB, 1, neurons);
    if (cotaEsgotada(e)) return vazio("A cota gratuita de IA da conta acabou por hoje. O dashboard e o Excel continuam funcionando.", 0, "cota");
    console.error("chat:", e);
    return vazio("Não consegui responder agora. Tente de novo em instantes.", uso.restantes, String((e as Error)?.message ?? e));
  }
}
