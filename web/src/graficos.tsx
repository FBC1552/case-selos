// Gráficos do dashboard (ECharts, só os módulos usados) e os blocos visuais comuns: moldura, cartão, tabela.
import { useEffect, useRef, type ReactNode } from "react";
import * as echarts from "echarts/core";
import { BarChart, ScatterChart, MapChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, GeoComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { fmt } from "./dados.ts";

echarts.use([BarChart, ScatterChart, MapChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, GeoComponent, CanvasRenderer]);
export { echarts };

const TEXTO = "#404040", EIXO = "#8A8A8A", GRADE = "#EEEEEE";
const FONTE = "'Segoe UI', system-ui, sans-serif";

export function EChart({ opcao, onClick, altura = "100%" }: { opcao: echarts.EChartsCoreOption; onClick?: (p: any) => void; altura?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const graf = useRef<echarts.ECharts | null>(null);
  const clique = useRef(onClick);
  clique.current = onClick;
  useEffect(() => {
    const g = echarts.init(el.current!, undefined, { renderer: "canvas" });
    graf.current = g;
    g.on("click", (p) => clique.current?.(p));
    const ro = new ResizeObserver(() => g.resize());
    ro.observe(el.current!);
    return () => { ro.disconnect(); g.dispose(); };
  }, []);
  useEffect(() => { graf.current?.setOption({ textStyle: { fontFamily: FONTE }, animationDuration: 300, ...opcao }, true); }, [opcao]);
  return <div ref={el} style={{ width: "100%", height: altura }} />;
}

/** Moldura branca com título, como os visuais do Power BI. */
export function Moldura({ titulo, children, className = "" }: { titulo?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex h-full flex-col overflow-hidden rounded-lg bg-white ${className}`}>
      {titulo && <div className="px-3 pt-2 text-[11px] font-semibold leading-tight text-[#404040]">{titulo}</div>}
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

/** Cartão de número (cardVisual). */
export function Cartao({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="flex h-full flex-col justify-center rounded-lg bg-white px-4">
      <div className={`${valor.length > 6 ? "text-[18px]" : "text-[22px]"} whitespace-nowrap font-semibold leading-none text-[#191919] tabular-nums`}>{valor}</div>
      <div className="mt-1 text-[11px] text-[#666]">{rotulo}</div>
    </div>
  );
}

const tooltip = { backgroundColor: "#fff", borderColor: "#E7E7E7", textStyle: { color: "#191919", fontSize: 12 }, confine: true };

/** Barras horizontais de uma série (clusteredBarChart): uma barra por categoria, com cor própria. */
export function barrasSimples(itens: { nome: string; valor: number; rotulo: string; cor?: string; ativo?: boolean }[], f: (v: number) => string) {
  return {
    tooltip: { ...tooltip, trigger: "item", formatter: (p: any) => `${p.name}<br/><b>${f(p.value)}</b>` },
    grid: { left: 8, right: 64, top: 6, bottom: 6, containLabel: true },
    xAxis: { type: "value", show: false },
    yAxis: { type: "category", inverse: true, data: itens.map((i) => i.nome), axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: TEXTO, fontSize: 11 } },
    series: [{ type: "bar", barWidth: "62%", barMaxWidth: 26, cursor: "pointer",
      data: itens.map((i) => ({ value: i.valor, itemStyle: { color: i.cor ?? "#8A929C", borderRadius: [0, 4, 4, 0], opacity: i.ativo === false ? 0.3 : 1 } })),
      label: { show: true, position: "right", color: TEXTO, fontSize: 10, formatter: (p: any) => itens[p.dataIndex].rotulo } }],
  };
}

/** Barras 100% empilhadas por selo (barChart com % das Escolas e legenda Selo). */
export function barras100(linhas: { chave: string; partes: { chave: string; pct: number | null; valor: number | null }[] }[], series: string[], cores: Record<string, string>, horizontal = true) {
  const cat = linhas.map((l) => l.chave);
  const eixoCat = { type: "category", data: cat, inverse: horizontal, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: TEXTO, fontSize: 10 } };
  const eixoVal = { type: "value", max: 1, show: false };
  return {
    tooltip: { ...tooltip, trigger: "axis", axisPointer: { type: "shadow" },
      formatter: (ps: any[]) => `<b>${ps[0].name}</b><br/>` + ps.map((p) => `${p.marker}${p.seriesName}: ${fmt.pct(p.value)} <span style="color:#888">(${fmt.int(p.data.n)} escolas)</span>`).join("<br/>") },
    legend: { show: false },
    grid: { left: 8, right: 12, top: 4, bottom: 4, containLabel: true },
    xAxis: horizontal ? eixoVal : eixoCat, yAxis: horizontal ? eixoCat : eixoVal,
    series: series.map((s) => ({
      name: s, type: "bar", stack: "t", barWidth: "70%", barMaxWidth: 30, cursor: "pointer",
      itemStyle: { color: cores[s], borderColor: "#fff", borderWidth: 1 },
      label: { show: true, color: "#fff", fontSize: 9, formatter: (p: any) => (p.value >= 0.12 ? fmt.pct(p.value) : "") },
      data: linhas.map((l) => { const p = l.partes.find((x) => x.chave === s); return { value: p?.pct ?? 0, n: p?.valor ?? 0 }; }),
    })),
  };
}

/** Legenda dos selos, na mesma ordem das cores (a identidade nunca fica só na cor). */
export function Legenda({ cores, rotulos }: { cores: Record<string, string>; rotulos?: Record<string, string> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
      {Object.entries(cores).map(([k, c]) => (
        <span key={k} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
          <b className="font-semibold text-[#191919]">{k}</b>
          {rotulos?.[k] && <span className="text-[#666]">{rotulos[k]}</span>}
        </span>
      ))}
    </div>
  );
}

export type Coluna<T> = { titulo: string; valor: (r: T) => ReactNode; num?: boolean; largura?: string };

/** Tabela (tableEx): cabeçalho fixo, rolagem e linhas clicáveis opcionais. */
export function Tabela<T>({ colunas, linhas, onLinha, vazio = "Nenhuma linha com esses filtros." }: { colunas: Coluna<T>[]; linhas: T[]; onLinha?: (r: T) => void; vazio?: string }) {
  return (
    <div className="h-full overflow-auto px-2 pb-2">
      <table className="w-full border-collapse text-[11px]">
        <thead className="sticky top-0 bg-white">
          <tr>{colunas.map((c) => <th key={c.titulo} style={{ width: c.largura }} className={`border-b border-[#E7E7E7] px-1.5 py-1 font-semibold text-[#404040] ${c.num ? "text-right" : "text-left"}`}>{c.titulo}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((r, i) => (
            <tr key={i} onClick={onLinha && (() => onLinha(r))} className={`border-b border-[#F3F4F6] ${onLinha ? "cursor-pointer hover:bg-[#F3F4F6]" : ""}`}>
              {colunas.map((c) => <td key={c.titulo} className={`px-1.5 py-1 text-[#191919] ${c.num ? "text-right tabular-nums" : ""}`}>{c.valor(r)}</td>)}
            </tr>
          ))}
          {!linhas.length && <tr><td colSpan={colunas.length} className="px-2 py-4 text-center text-[#888]">{vazio}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Marcador de selo/cluster: quadradinho de cor + nome (texto na cor do texto, não da série). */
export const Marca = ({ nome, cor }: { nome: string | null; cor?: string }) =>
  nome ? <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm" style={{ background: cor }} />{nome}</span> : <>—</>;
