// Ferramentas do chatbot: contas sobre a base, feitas com o MESMO módulo da tela (src/calculos).
// A IA só escolhe a ferramenta e os argumentos; quem calcula é o código.
import {
  CAMPOS_FILTRO, filtrar, resumo, agrupar, mediana, ranking, buscarEscola, linha, opcoes, cidades, redes, valor,
  type Base, type Filtros,
} from "../src/calculos/index.ts";

let base: Base | null = null;
export async function carregarBase(assets: Fetcher, origin: string): Promise<Base> {
  if (base) return base;
  const r = await assets.fetch(new Request(`${origin}/dados/escolas.json`));
  if (!r.ok) throw new Error("base indisponível");
  base = (await r.json()) as Base;
  return base;
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const NUMERICAS = ["Alunos", "Alunos no Médio", "Professores", "Turmas", "Renda do Município", "Nota ENEM", "Alunos no ENEM", "Dispositivos por 100 Alunos",
  "% Professores com Pós", "% Formação Continuada", "Coordenação por Turma", "Itens de Estrutura", "Nota Kepler", "Nota Uno", "Nota Farias Brito",
  "Nota Compartilha", "Aderência", "Diferença", "Escolas na Mantenedora", "Tem Lousa Digital"];
export const PAGINAS = ["Visão geral", "Perfil dos selos", "Clusters", "Mapa", "Onde vender", "Lista de escolas", "Método", "Conclusões"];

/** Confere os filtros pedidos pela IA contra os valores reais (sem acento/caixa). Devolve os válidos e o que não existe. */
export function validarFiltros(b: Base, f: unknown): { filtros: Filtros; problemas: string[] } {
  const filtros: Filtros = {}, problemas: string[] = [];
  if (!f || typeof f !== "object") return { filtros, problemas };
  for (const [campoPedido, vals] of Object.entries(f as Record<string, unknown>)) {
    const campo = CAMPOS_FILTRO.find((c) => normal(c) === normal(campoPedido));
    if (!campo) { problemas.push(`campo de filtro inexistente: ${campoPedido}`); continue; }
    const lista = (Array.isArray(vals) ? vals : [vals]).map(String).filter(Boolean);
    const ops = opcoes(b, campo);
    const ok: string[] = [];
    for (const v of lista) {
      const achado = ops.find((o) => normal(o) === normal(v));
      if (achado) ok.push(achado); else problemas.push(`${campo} "${v}" não existe na base`);
    }
    if (ok.length) filtros[campo] = ok;
  }
  return { filtros, problemas };
}

const colunaValida = (b: Base, c: unknown) => b.colunas.find((x) => normal(x) === normal(String(c ?? "")));
const arred = (v: number | null, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const FICHA = ["Código INEP", "Escola", "Município", "UF", "Tipo", "Porte", "Alunos", "Ensino Médio", "Faixa de Renda", "Nota ENEM", "Nota Kepler", "Nota Uno",
  "Nota Farias Brito", "Nota Compartilha", "Selo", "Aderência", "Segundo Selo", "Diferença", "Indicação", "Prioridade", "Cluster", "Mantenedora", "Bandeira", "Tipo de Bandeira", "Escolas na Mantenedora"];
function ficha(b: Base, i: number) {
  const l = linha(b, i);
  const f: Record<string, unknown> = Object.fromEntries(FICHA.map((c) => [c, l[c]]));
  // frase pronta: o modelo tende a copiar, e assim não esquece selo, nota e prioridade
  f.leitura = `${l["Escola"]} (${l["Município"]}/${l["UF"]}): selo indicado ${l["Selo"]} com aderência ${Math.round(l["Aderência"] as number)}; ` +
    `segundo selo ${l["Segundo Selo"]}, ${Math.round(l["Diferença"] as number)} pontos atrás, então a indicação é ${String(l["Indicação"]).toLowerCase()}; prioridade ${l["Prioridade"]}; ` +
    `${l["Alunos"]} alunos; cluster ${l["Cluster"]}.`;
  return f;
}

export type Acao = { tipo: "excel"; filtros: Filtros; colunas: string[] | "todas"; escolas: number; pedido: string } | { tipo: "abrir"; pagina: string; filtros: Filtros };
export type Resultado = { ferramenta: string; args: unknown; resultado?: unknown; erro?: string; acao?: Acao };

/** Executa uma ferramenta pedida pela IA. Nunca lança: erros voltam como texto para a resposta. */
export function executar(b: Base, nome: string, args: any = {}): Resultado {
  const base: Resultado = { ferramenta: nome, args };
  try {
    const { filtros, problemas } = validarFiltros(b, args.filtros);
    if (problemas.length && nome !== "buscar_escola") return { ...base, erro: problemas.join("; ") };
    const idx = filtrar(b, filtros);
    switch (nome) {
      case "resumo": {
        const r = resumo(b, idx);
        return { ...base, resultado: { filtros, escolas: r.escolas, alunos: r.alunos, escolas_prioridade_A: r.prioridadeA, alunos_prioridade_A: r.alunosPrioridadeA,
          pct_indicacao_clara: arred(r.indicacaoClara * 100), por_selo: r.porSelo.map((s) => ({ selo: s.selo, escolas: s.escolas, pct_escolas: arred(s.pctEscolas * 100), alunos: s.alunos, prioridade_A: s.prioridadeA })) } };
      }
      case "agrupar": {
        const por = colunaValida(b, args.por);
        if (!por) return { ...base, erro: `coluna para agrupar inexistente: ${args.por}` };
        const quebra = args.quebra ? colunaValida(b, args.quebra) : undefined;
        const metrica = ["escolas", "alunos", "prioridadeA", "alunosPrioridadeA", "media"].includes(args.metrica) ? args.metrica : "escolas";
        const colMedia = metrica === "media" ? colunaValida(b, args.coluna) : undefined;
        if (metrica === "media" && (!colMedia || !NUMERICAS.includes(colMedia))) return { ...base, erro: `coluna numérica inválida para média: ${args.coluna}` };
        let g = agrupar(b, idx, por, { quebra, metrica, colMedia });
        g = g.sort((x, y) => (y.total ?? (y.partes[0].valor as number) ?? 0) - (x.total ?? (x.partes[0].valor as number) ?? 0));
        const top = Math.min(Number(args.top) || 30, 60);
        return { ...base, resultado: { filtros, por, quebra, metrica, coluna: colMedia, grupos_total: g.length, grupos: g.slice(0, top).map((x) => ({
          [por]: x.chave, total: x.total,
          ...(quebra ? { partes: x.partes.map((p) => ({ [quebra]: p.chave, valor: p.valor, pct: p.pct == null ? null : arred(p.pct * 100) })) } : { valor: metrica === "media" ? arred(x.partes[0].valor as number, 2) : x.partes[0].valor }),
        })) } };
      }
      case "mediana": {
        const col = colunaValida(b, args.coluna);
        if (!col || !NUMERICAS.includes(col)) return { ...base, erro: `coluna numérica inválida: ${args.coluna}` };
        return { ...base, resultado: { filtros, coluna: col, mediana: arred(mediana(b, idx, col), 3), escolas: idx.length } };
      }
      case "ranking": {
        const col = colunaValida(b, args.coluna) ?? "Alunos";
        if (!NUMERICAS.includes(col)) return { ...base, erro: `coluna numérica inválida: ${args.coluna}` };
        const top = Math.min(Number(args.top) || 10, 30);
        return { ...base, resultado: { filtros, coluna: col, ordem: args.crescente ? "crescente" : "decrescente", escolas_no_filtro: idx.length,
          escolas: ranking(b, idx, col, top, !args.crescente).map((i) => ficha(b, i)) } };
      }
      case "buscar_escola": {
        const achadas = buscarEscola(b, String(args.termo ?? ""), args.municipio, 8);
        return { ...base, resultado: { termo: args.termo, encontradas: achadas.length, escolas: achadas.map((i) => ficha(b, i)) } };
      }
      case "cidades":
        return { ...base, resultado: { filtros, ordem: args.ordem === "alunosPrioridadeA" ? "alunos em prioridade A" : "alunos", cidades: cidades(b, idx, args.ordem === "alunosPrioridadeA" ? "alunosPrioridadeA" : "alunos", Math.min(Number(args.top) || 10, 30)) } };
      case "redes":
        return { ...base, resultado: { filtros, redes: redes(b, idx, Math.min(Number(args.top) || 10, 30)) } };
      case "exportar_excel": {
        const pedidas = args.colunas === "todas" ? "todas" : Array.isArray(args.colunas) ? args.colunas.map((c: unknown) => colunaValida(b, c)).filter(Boolean) as string[] : [];
        const colunas = pedidas === "todas" ? "todas" : pedidas.length ? (pedidas.includes("Escola") ? pedidas : ["Código INEP", "Escola", ...pedidas]) : (undefined as any);
        const acao: Acao = { tipo: "excel", filtros, colunas: colunas ?? [], escolas: idx.length, pedido: String(args.pedido ?? "") };
        return { ...base, resultado: { filtros, escolas: idx.length, colunas: colunas ?? "padrão da Lista de escolas" }, acao };
      }
      case "abrir_pagina": {
        const pagina = PAGINAS.find((p) => normal(p) === normal(String(args.pagina ?? "")));
        if (!pagina) return { ...base, erro: `página inexistente: ${args.pagina}` };
        return { ...base, resultado: { pagina, filtros, escolas: idx.length }, acao: { tipo: "abrir", pagina, filtros } };
      }
      default:
        return { ...base, erro: `ferramenta desconhecida: ${nome}` };
    }
  } catch (e) {
    return { ...base, erro: String((e as Error)?.message ?? e) };
  }
}

/** Valores possíveis dos campos de filtro com poucas opções (vão no prompt do roteador). */
export function valoresDosFiltros(b: Base) {
  const out: Record<string, string[]> = {};
  for (const c of CAMPOS_FILTRO) if (c !== "Município" && c !== "Mantenedora") out[c] = opcoes(b, c);
  return out;
}
export { valor };
