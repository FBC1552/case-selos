// Exporta escolas filtradas para .xlsx no próprio navegador (sem servidor e sem cota de IA).
// Usado pelo botão do dashboard e, na etapa 4, pelo chatbot (mesma função).
import { linha, ranking, type Base, type Filtros } from "./calculos/index.ts";

/** Colunas da página "Lista de escolas" (padrão). */
export const COLUNAS_LISTA = ["Código INEP", "Escola", "Município", "UF", "Selo", "Aderência", "Segundo Selo", "Diferença", "Indicação", "Prioridade", "Nota ENEM", "Bandeira", "Mantenedora", "Alunos"];
const OCULTAS = new Set(["Porte Ordem", "Faixa Renda Ordem", "Eixo X", "Eixo Y"]);

const FORMATO: Record<string, string> = {
  "Renda do Município": '"R$" #,##0', Alunos: "#,##0", "Alunos no Médio": "#,##0", "Nota ENEM": "0", Aderência: "0", Diferença: "0",
  "% Professores com Pós": "0%", "% Formação Continuada": "0%", "Dispositivos por 100 Alunos": "0.0", "Coordenação por Turma": "0.00",
};

export async function exportarExcel(b: Base, idx: number[], filtros: Filtros, opc: { colunas?: string[] | "todas"; nome?: string; pedido?: string } = {}) {
  const ExcelJS = (await import("exceljs")).default;
  const cols = opc.colunas === "todas" ? b.colunas.filter((c) => !OCULTAS.has(c)) : (opc.colunas ?? COLUNAS_LISTA).filter((c) => b.colunas.includes(c));
  const ordenados = ranking(b, idx, "Alunos", idx.length);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Case Selos";
  const ws = wb.addWorksheet("Escolas", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c, key: c, width: c === "Escola" || c === "Mantenedora" ? 44 : Math.max(10, c.length + 2), style: FORMATO[c] ? { numFmt: FORMATO[c] } : {} }));
  for (const i of ordenados) {
    const l = linha(b, i);
    ws.addRow(cols.map((c) => (c === "Código INEP" ? String(l[c]) : l[c])));
  }
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: "FFFFFFFF" } };
  h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  const info = wb.addWorksheet("Filtros");
  info.columns = [{ header: "Item", key: "a", width: 22 }, { header: "Valor", key: "b", width: 80 }];
  info.getRow(1).font = { bold: true };
  if (opc.pedido) info.addRow(["Pedido", opc.pedido]);
  const fs = Object.entries(filtros).filter(([, v]) => v && v.length);
  if (!fs.length) info.addRow(["Filtros", "Nenhum: todas as escolas"]);
  for (const [k, v] of fs) info.addRow([k, v!.join(", ")]);
  info.addRow(["Escolas", ordenados.length]);
  info.addRow(["Ordem", "Das maiores para as menores (alunos)"]);
  info.addRow(["Fonte", "INEP, Censo Escolar 2025 e ENEM 2025; IBGE, Censo 2022"]);
  info.addRow(["Gerado em", new Date().toLocaleString("pt-BR")]);

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${opc.nome ?? "escolas"}.xlsx`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return ordenados.length;
}
