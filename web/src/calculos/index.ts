// Cálculos do dashboard, usados pela tela e pelo chatbot (mesmo código = mesmos números).
// Só TypeScript "apagável" (sem enum/namespace) para rodar também no Node 24 sem compilar.

export type Base = {
  linhas: number;
  colunas: string[];
  dic: Record<string, string[]>;
  dados: Record<string, (number | string | null)[]>;
};

export const SELOS = ["Kepler", "Uno", "Farias Brito", "Compartilha"] as const;
export const CLUSTERS = ["Grandes e completas", "Médias e populares", "Pequenas e equipadas", "Pequenas e simples"] as const;

/** Campos que dá para filtrar (os mesmos das segmentações do Power BI). */
export const CAMPOS_FILTRO = ["Região", "UF", "Município", "Selo", "Prioridade", "Cluster", "Porte", "Ensino Médio", "Faixa de Renda", "Indicação", "Tipo", "Mantenedora", "Bandeira"] as const;
export type Filtros = Partial<Record<string, string[]>>;

/** Valor de uma célula já decodificado (índice de dicionário -> texto). */
export function valor(b: Base, col: string, i: number): string | number | null {
  const v = b.dados[col]?.[i];
  if (v == null) return null;
  const d = b.dic[col];
  return d ? d[v as number] : v;
}

/** Linha completa como objeto. */
export function linha(b: Base, i: number): Record<string, string | number | null> {
  const o: Record<string, string | number | null> = {};
  for (const c of b.colunas) o[c] = valor(b, c, i);
  return o;
}

/** Índices das escolas que passam nos filtros. Lista vazia ou ausente = sem filtro no campo. */
export function filtrar(b: Base, f: Filtros = {}): number[] {
  const regras: { col: string; aceitos: Set<number | string> }[] = [];
  for (const [col, vals] of Object.entries(f)) {
    if (!vals || vals.length === 0) continue;
    if (!b.dados[col]) throw new Error(`campo de filtro desconhecido: ${col}`);
    const d = b.dic[col];
    const aceitos = new Set<number | string>();
    for (const v of vals) {
      if (d) { const k = d.indexOf(v); if (k >= 0) aceitos.add(k); }
      else aceitos.add(v);
    }
    regras.push({ col, aceitos });
  }
  const out: number[] = [];
  for (let i = 0; i < b.linhas; i++) {
    let ok = true;
    for (const r of regras) {
      const v = b.dados[r.col][i];
      if (v == null || !r.aceitos.has(v)) { ok = false; break; }
    }
    if (ok) out.push(i);
  }
  return out;
}

const num = (b: Base, col: string, i: number) => (b.dados[col][i] as number | null) ?? 0;

export type Resumo = {
  escolas: number; alunos: number; prioridadeA: number; alunosPrioridadeA: number;
  indicacaoClara: number; // fração 0..1
  porSelo: { selo: string; escolas: number; alunos: number; pctEscolas: number; prioridadeA: number }[];
};

/** Cartões e barras da Visão geral (medidas Total de Escolas, Total de Alunos, Escolas Prioridade A, % Indicação Clara, % das Escolas). */
export function resumo(b: Base, idx: number[]): Resumo {
  let alunos = 0, pa = 0, apa = 0, clara = 0;
  const ps = new Map<string, { escolas: number; alunos: number; prioridadeA: number }>();
  for (const s of SELOS) ps.set(s, { escolas: 0, alunos: 0, prioridadeA: 0 });
  for (const i of idx) {
    const al = num(b, "Alunos", i), selo = valor(b, "Selo", i) as string, prio = valor(b, "Prioridade", i);
    alunos += al;
    if (prio === "A") { pa++; apa += al; }
    if (valor(b, "Indicação", i) === "Clara") clara++;
    const s = ps.get(selo)!; s.escolas++; s.alunos += al; if (prio === "A") s.prioridadeA++;
  }
  const n = idx.length;
  return {
    escolas: n, alunos, prioridadeA: pa, alunosPrioridadeA: apa, indicacaoClara: n ? clara / n : 0,
    porSelo: SELOS.map((selo) => { const s = ps.get(selo)!; return { selo, ...s, pctEscolas: n ? s.escolas / n : 0 }; }),
  };
}

export type Metrica = "escolas" | "alunos" | "prioridadeA" | "alunosPrioridadeA" | "media";

/**
 * Agrupa por uma coluna e, opcionalmente, quebra por outra (ex.: Região x Selo, como "Selo em cada região").
 * Com `media`, devolve a média da coluna `colMedia` (ignora vazios).
 */
export function agrupar(b: Base, idx: number[], por: string, opc: { quebra?: string; metrica?: Metrica; colMedia?: string } = {}) {
  const met = opc.metrica ?? "escolas";
  const g = new Map<string, Map<string, { v: number; n: number }>>();
  for (const i of idx) {
    const k = String(valor(b, por, i) ?? "(vazio)");
    const q = opc.quebra ? String(valor(b, opc.quebra, i) ?? "(vazio)") : "total";
    let m = g.get(k); if (!m) g.set(k, (m = new Map()));
    let c = m.get(q); if (!c) m.set(q, (c = { v: 0, n: 0 }));
    const prioA = valor(b, "Prioridade", i) === "A";
    if (met === "escolas") c.v++;
    else if (met === "alunos") c.v += num(b, "Alunos", i);
    else if (met === "prioridadeA") c.v += prioA ? 1 : 0;
    else if (met === "alunosPrioridadeA") c.v += prioA ? num(b, "Alunos", i) : 0;
    else { const x = b.dados[opc.colMedia!][i] as number | null; if (x != null) { c.v += x; c.n++; } }
  }
  return [...g.entries()].map(([chave, m]) => {
    const partes = [...m.entries()].map(([q, c]) => ({ chave: q, valor: met === "media" ? (c.n ? c.v / c.n : null) : c.v }));
    const total = met === "media" ? null : partes.reduce((a, p) => a + (p.valor as number), 0);
    return { chave, total, partes: partes.map((p) => ({ ...p, pct: total ? (p.valor as number) / total : null })) };
  });
}

/** Ranking de linhas (ex.: as maiores escolas de prioridade A). */
export function ranking(b: Base, idx: number[], col: string, top = 10, desc = true) {
  return [...idx]
    .filter((i) => b.dados[col][i] != null)
    .sort((x, y) => ((b.dados[col][x] as number) - (b.dados[col][y] as number)) * (desc ? -1 : 1))
    .slice(0, top);
}

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Busca escola por código INEP ou por pedaço do nome (ignora acento e caixa). */
export function buscarEscola(b: Base, termo: string, municipio?: string, max = 10): number[] {
  const t = normal(termo);
  if (/^\d{8}$/.test(t)) return filtrar(b).filter((i) => String(b.dados["Código INEP"][i]) === t);
  const palavras = t.split(/\s+/).filter(Boolean);
  const mun = municipio ? normal(municipio) : null;
  const out: number[] = [];
  for (let i = 0; i < b.linhas && out.length < max; i++) {
    const nome = normal(String(b.dados["Escola"][i] ?? ""));
    if (!palavras.every((p) => nome.includes(p))) continue;
    if (mun && normal(String(valor(b, "Município", i) ?? "")) !== mun) continue;
    out.push(i);
  }
  return out;
}

/** Valores distintos de um campo (para os filtros e para validar o que o chatbot pediu). */
export function opcoes(b: Base, col: string): string[] {
  if (b.dic[col]) return b.dic[col];
  return [...new Set(b.dados[col].filter((v) => v != null).map(String))].sort();
}

/** Mediana de uma coluna (ignora vazios), como MEDIAN() do DAX. */
export function mediana(b: Base, idx: number[], col: string): number | null {
  const v: number[] = [];
  for (const i of idx) { const x = b.dados[col][i]; if (x != null) v.push(x as number); }
  if (!v.length) return null;
  v.sort((a, c) => a - c);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Separa os índices por valor de uma coluna, na ordem dada (ou alfabética). */
export function separar(b: Base, idx: number[], col: string, ordem?: readonly string[]): [string, number[]][] {
  const m = new Map<string, number[]>();
  for (const k of ordem ?? []) m.set(k, []);
  for (const i of idx) { const k = String(valor(b, col, i) ?? "(vazio)"); let a = m.get(k); if (!a) m.set(k, (a = [])); a.push(i); }
  const out = [...m.entries()];
  return ordem ? out : out.sort((x, y) => x[0].localeCompare(y[0], "pt-BR"));
}

/** Selo com mais escolas (medida Selo Líder; empate pelo nome). */
export function seloLider(b: Base, idx: number[], peso: "escolas" | "alunos" = "escolas"): string | null {
  const c = new Map<string, number>();
  for (const i of idx) { const s = valor(b, "Selo", i) as string; c.set(s, (c.get(s) ?? 0) + (peso === "alunos" ? num(b, "Alunos", i) : 1)); }
  let best: string | null = null, bv = -1;
  for (const [s, v] of [...c.entries()].sort((a, d) => a[0].localeCompare(d[0]))) if (v > bv) { best = s; bv = v; }
  return best;
}

/** Cidades: escolas, alunos, prioridade A e selo líder, ordenadas por uma métrica. */
export function cidades(b: Base, idx: number[], ordenar: "alunos" | "alunosPrioridadeA" = "alunos", top = 20) {
  const g = new Map<string, number[]>();
  for (const i of idx) { const k = `${valor(b, "Município", i)}|${valor(b, "UF", i)}`; let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(i); }
  return [...g.entries()].map(([k, ix]) => {
    const r = resumo(b, ix); const [municipio, uf] = k.split("|");
    return { municipio, uf, seloLider: seloLider(b, ix), escolas: r.escolas, alunos: r.alunos, prioridadeA: r.prioridadeA, alunosPrioridadeA: r.alunosPrioridadeA };
  }).sort((a, c) => c[ordenar] - a[ordenar]).slice(0, top);
}

/** Redes (sem "Escola única"): selo principal (por alunos), escolas e alunos. */
export function redes(b: Base, idx: number[], top = 20) {
  const g = new Map<string, number[]>();
  for (const i of idx) { const k = valor(b, "Mantenedora", i) as string; if (!k || k === "Escola única") continue; let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(i); }
  return [...g.entries()].map(([rede, ix]) => ({ rede, seloPrincipal: seloLider(b, ix, "alunos"), escolas: ix.length, alunos: ix.reduce((s, i) => s + num(b, "Alunos", i), 0) }))
    .sort((a, c) => c.alunos - a.alunos).slice(0, top);
}
