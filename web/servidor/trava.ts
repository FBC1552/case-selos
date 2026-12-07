// Travas da resposta: (1) nome da empresa nunca aparece; (2) todo número precisa existir nos resultados ou no material.

export function semEmpresa(s: string) {
  return s.replace(/selos\s+sant[i]llana/gi, "Case Selos").replace(/\bda\s+sant[i]llana\b/gi, "da empresa").replace(/sant[i]llana/gi, "a empresa");
}

/** Formas em que um número pode aparecer escrito (29.630 / 29630 / 38% / 2,2 milhões / 1.796,4). */
function formas(n: number): string[] {
  const s = new Set<string>();
  const add = (x: number, d: number) => {
    s.add(x.toFixed(d).replace(".", ","));
    s.add(new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x));
  };
  for (const d of [0, 1, 2]) add(n, d);
  if (Math.abs(n) <= 1) for (const d of [0, 1]) add(n * 100, d);        // fração -> %
  if (Math.abs(n) >= 1e3) for (const d of [0, 1]) add(n / 1e3, d);     // "mil"
  if (Math.abs(n) >= 1e6) for (const d of [0, 1, 2]) add(n / 1e6, d);  // "milhões"
  return [...s];
}

/** Números citados na resposta (ignora 1 a 10 soltos, anos e posições como "1." de lista). */
function citados(texto: string): string[] {
  const out: string[] = [];
  for (const m of texto.matchAll(/(?<![\w.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(?![\w])/g)) {
    const bruto = m[0];
    const v = Number(bruto.replace(/\./g, "").replace(",", "."));
    if (!m[2] && v <= 10) continue;
    if (!m[2] && v >= 1990 && v <= 2030) continue;
    out.push(bruto);
  }
  return [...new Set(out)];
}

/** Números da resposta que não aparecem em nenhuma forma nas fontes (resultados das ferramentas + material + pergunta). */
export function numerosNaoConferidos(resposta: string, fontes: string): string[] {
  const aceitos = new Set<string>();
  for (const m of fontes.matchAll(/-?\d+(?:[.,]\d+)*/g)) {
    const t = m[0];
    aceitos.add(t);
    // número cru do JSON (29630, 0.3807) ou texto pt-BR (29.630, 38%)
    // "29.630" pode ser JSON (29,63) ou texto pt-BR (29630): aceita as duas leituras
    for (const cru of [Number(t.replace(",", ".")), Number(t.replace(/\./g, "").replace(",", "."))])
      if (Number.isFinite(cru)) for (const f of formas(cru)) aceitos.add(f);
  }
  return citados(resposta).filter((n) => !aceitos.has(n));
}
