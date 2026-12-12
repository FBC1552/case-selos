// Conteúdo de cada página: um componente por id de visual do manifesto (o resto vem de App.padrao).
import type { ReactNode } from "react";
import { feature } from "topojson-client";
import {
  SELOS, CLUSTERS, resumo, agrupar, mediana, separar, seloLider, cidades, redes, ranking, valor, type Filtros,
} from "./calculos/index.ts";
import { alternar, fmt, type Dados, type Pagina } from "./dados.ts";
import { EChart, Moldura, Cartao, Tabela, Marca, barrasSimples, barras100, echarts } from "./graficos.tsx";
import { Multi, Texto } from "./App.tsx";

export type Ctx = { d: Dados; idx: number[]; filtros: Filtros; pagina: Pagina };
type Conteudo = Record<string, ReactNode>;

const sel = (f: Filtros, campo: string, v: string) => !f[campo]?.length || f[campo]!.includes(v);

/** Barras simples por selo (Escolas/Alunos por selo indicado, perfis medianos). */
function porSelo(c: Ctx, titulo: string, met: (ix: number[]) => number | null, f: (v: number) => string, rot?: (v: number, ix: number[]) => string) {
  const grupos = separar(c.d.base, c.idx, "Selo", SELOS);
  const itens = grupos.map(([s, ix]) => { const v = met(ix) ?? 0; return { nome: s, valor: v, rotulo: rot ? rot(v, ix) : f(v), cor: c.d.tabelas.cores_selo[s], ativo: sel(c.filtros, "Selo", s) }; });
  return <Moldura titulo={titulo}><EChart opcao={barrasSimples(itens, f)} onClick={(p) => alternar("Selo", p.name)} /></Moldura>;
}

/** Barras 100% por selo numa dimensão (região, renda, porte, cluster). */
function cruzado(c: Ctx, titulo: string, dim: string, ordem?: string[]) {
  let g = agrupar(c.d.base, c.idx, dim, { quebra: "Selo" });
  if (ordem) g = g.sort((a, b) => ordem.indexOf(a.chave) - ordem.indexOf(b.chave));
  return <Moldura titulo={titulo}><EChart opcao={barras100(g as any, [...SELOS], c.d.tabelas.cores_selo)} onClick={(p) => alternar(dim, p.name)} /></Moldura>;
}

function ordemDe(c: Ctx, campo: string, colOrdem: string) {
  const b = c.d.base, m = new Map<string, number>();
  for (let i = 0; i < b.linhas; i++) { const k = valor(b, campo, i) as string; if (!m.has(k)) m.set(k, b.dados[colOrdem][i] as number); }
  return [...m.entries()].sort((a, d) => a[1] - d[1]).map((x) => x[0]);
}

const REGIOES = ["Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"];

// ---------------------------------------------------------------- páginas
export const PAGINAS: Record<string, (c: Ctx) => Conteudo> = {
  "Visão geral": (c) => {
    const r = resumo(c.d.base, c.idx), b = c.d.base;
    return {
      kpi_escolas: <Cartao rotulo="Escolas" valor={fmt.int(r.escolas)} />,
      kpi_alunos: <Cartao rotulo="Alunos" valor={fmt.int(r.alunos)} />,
      kpi_prior: <Cartao rotulo="Prioridade A" valor={fmt.int(r.prioridadeA)} />,
      kpi_clara: <Cartao rotulo="Indicação clara" valor={fmt.pct(r.indicacaoClara)} />,
      escolas: porSelo(c, "Escolas por selo indicado", (ix) => ix.length, fmt.int, (v) => `${fmt.int(v)} · ${fmt.pct(r.escolas ? v / r.escolas : 0)}`),
      alunos: porSelo(c, "Alunos por selo indicado", (ix) => ix.reduce((s, i) => s + ((b.dados["Alunos"][i] as number) ?? 0), 0), fmt.int, (v) => fmt.curto(v)),
      regiao: cruzado(c, "Selo em cada região (% das escolas)", "Região", REGIOES),
      renda: cruzado(c, "Selo por renda do município", "Faixa de Renda", ordemDe(c, "Faixa de Renda", "Faixa Renda Ordem")),
      porte: cruzado(c, "Selo por número de alunos", "Porte", ordemDe(c, "Porte", "Porte Ordem")),
      funil: (
        <Moldura titulo="Como chegamos às escolas analisadas">
          <EChart opcao={barrasSimples(c.d.tabelas.Funil.map((f) => ({ nome: f.Etapa, valor: f.Escolas, rotulo: fmt.int(f.Escolas) })), fmt.int)} />
        </Moldura>
      ),
    };
  },

  "Perfil dos selos": (c) => {
    const b = c.d.base;
    const med = (col: string) => (ix: number[]) => mediana(b, ix, col);
    const grupos = separar(b, c.idx, "Selo", SELOS);
    return {
      perfil0: porSelo(c, "Renda do município (Kepler)", med("Renda do Município"), fmt.brl),
      perfil1: porSelo(c, "Dispositivos por 100 alunos (Uno)", med("Dispositivos por 100 Alunos"), (v) => fmt.dec(v, 1)),
      perfil2: porSelo(c, "Nota no ENEM (Farias Brito)", med("Nota ENEM"), fmt.int),
      perfil3: porSelo(c, "Formação continuada (Compartilha)", med("% Formação Continuada"), fmt.pct),
      comparativo: (
        <Moldura titulo="Valor mediano em cada selo">
          <Tabela linhas={grupos.filter(([, ix]) => ix.length)} onLinha={([s]) => alternar("Selo", s)} colunas={[
            { titulo: "Selo", valor: ([s]) => <Marca nome={s} cor={c.d.tabelas.cores_selo[s]} /> },
            { titulo: "Escolas", num: true, valor: ([, ix]) => fmt.int(ix.length) },
            { titulo: "Alunos por escola", num: true, valor: ([, ix]) => fmt.int(mediana(b, ix, "Alunos")) },
            { titulo: "Renda", num: true, valor: ([, ix]) => fmt.brl(mediana(b, ix, "Renda do Município")) },
            { titulo: "Dispositivos /100", num: true, valor: ([, ix]) => fmt.dec(mediana(b, ix, "Dispositivos por 100 Alunos"), 1) },
            { titulo: "ENEM", num: true, valor: ([, ix]) => fmt.int(mediana(b, ix, "Nota ENEM")) },
            { titulo: "Prof. com pós", num: true, valor: ([, ix]) => fmt.pct(mediana(b, ix, "% Professores com Pós")) },
            { titulo: "Formação cont.", num: true, valor: ([, ix]) => fmt.pct(mediana(b, ix, "% Formação Continuada")) },
            { titulo: "Coord. por turma", num: true, valor: ([, ix]) => fmt.dec(mediana(b, ix, "Coordenação por Turma"), 2) },
            { titulo: "Itens de infra", num: true, valor: ([, ix]) => fmt.int(mediana(b, ix, "Itens de Estrutura")) },
          ]} />
        </Moldura>
      ),
    };
  },

  Clusters: (c) => {
    const b = c.d.base, cores = c.d.tabelas.cores_cluster;
    const grupos = separar(b, c.idx, "Cluster", CLUSTERS);
    const icone: Record<string, string> = { "Grandes e completas": "grandes", "Médias e populares": "medias", "Pequenas e equipadas": "equipadas", "Pequenas e simples": "simples" };
    const out: Conteudo = {};
    grupos.forEach(([cl, ix], i) => {
      const s = seloLider(b, ix), p = s ? ix.filter((k) => valor(b, "Selo", k) === s).length / ix.length : 0;
      out[`card_${i}`] = (
        <button onClick={() => alternar("Cluster", cl)} className={`flex h-full w-full gap-2.5 rounded-lg bg-white p-2 text-left hover:ring-2 hover:ring-[#E7E7E7] ${sel(c.filtros, "Cluster", cl) ? "" : "opacity-40"}`}>
          <img src={`${import.meta.env.BASE_URL}icones/cluster_${icone[cl]}.svg`} className="h-10 w-10" alt="" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[#191919]">{cl}</div>
            <div className="mt-1.5 text-[11px] leading-tight text-[#191919]">{ix.length ? `${fmt.int(ix.length)} escolas · ${fmt.pct(p)} ${s}` : "Nenhuma escola"}</div>
          </div>
        </button>
      );
    });
    // amostra fixa de até 3.000 escolas (igual ao Power BI, que amostra a dispersão)
    const comXY = c.idx.filter((i) => b.dados["Eixo X"][i] != null);
    const passo = Math.max(1, Math.ceil(comXY.length / 3000));
    const amostra = comXY.filter((_, k) => k % passo === 0);
    out.pontos = (
      <Moldura titulo={`Cada ponto é uma escola (amostra de ${fmt.int(amostra.length)}). Cluster e eixos vêm do script Python (k-means e PCA)`}>
        <EChart onClick={(p) => alternar("Cluster", p.seriesName)} opcao={{
          tooltip: { trigger: "item", confine: true, formatter: (p: any) => `<b>${p.data[2]}</b><br/>${p.seriesName}<br/>Selo: ${p.data[3]} · ${fmt.int(p.data[4])} alunos` },
          grid: { left: 34, right: 10, top: 8, bottom: 30 },
          xAxis: { type: "value", name: "Mais estrutura e mais alunos →", nameLocation: "middle", nameGap: 10, nameTextStyle: { fontSize: 10, color: "#666" }, axisLabel: { show: false }, splitLine: { show: false }, axisTick: { show: false } },
          yAxis: { type: "value", name: "Mais equipamentos por aluno →", nameLocation: "middle", nameGap: 14, nameTextStyle: { fontSize: 10, color: "#666" }, axisLabel: { show: false }, splitLine: { show: false }, axisTick: { show: false } },
          series: CLUSTERS.map((cl) => ({
            name: cl, type: "scatter", symbolSize: 5, large: true, itemStyle: { color: cores[cl], opacity: 0.75 },
            data: amostra.filter((i) => valor(b, "Cluster", i) === cl).map((i) => [b.dados["Eixo X"][i], b.dados["Eixo Y"][i], b.dados["Escola"][i], valor(b, "Selo", i), b.dados["Alunos"][i]]),
          })),
        }} />
      </Moldura>
    );
    out.cluster_selo = cruzado(c, "Selo indicado em cada cluster", "Cluster", [...CLUSTERS]);
    out.cluster_perfil = (
      <Moldura titulo="Valor mediano em cada cluster">
        <Tabela linhas={grupos.filter(([, ix]) => ix.length)} onLinha={([cl]) => alternar("Cluster", cl)} colunas={[
          { titulo: "Cluster", valor: ([cl]) => <Marca nome={cl} cor={cores[cl]} /> },
          { titulo: "Alunos por escola", num: true, valor: ([, ix]) => fmt.int(mediana(b, ix, "Alunos")) },
          { titulo: "% com ensino médio", num: true, valor: ([, ix]) => fmt.pct(ix.filter((i) => valor(b, "Ensino Médio", i) === "Sim").length / ix.length) },
          { titulo: "Renda", num: true, valor: ([, ix]) => fmt.brl(mediana(b, ix, "Renda do Município")) },
          { titulo: "Dispositivos /100", num: true, valor: ([, ix]) => fmt.dec(mediana(b, ix, "Dispositivos por 100 Alunos"), 1) },
          { titulo: "Prof. com pós", num: true, valor: ([, ix]) => fmt.pct(mediana(b, ix, "% Professores com Pós")) },
        ]} />
      </Moldura>
    );
    return out;
  },

  Mapa: (c) => {
    const b = c.d.base, r = resumo(b, c.idx);
    registrarMapa(c.d);
    const porUf = separar(b, c.idx, "UF");
    const dadosUf = porUf.map(([uf, ix]) => {
      const s = seloLider(b, ix);
      const pct = Object.fromEntries(SELOS.map((x) => [x, ix.filter((i) => valor(b, "Selo", i) === x).length / ix.length]));
      return { name: uf, value: ix.length, selo: s, pct, itemStyle: { areaColor: s ? c.d.tabelas.cores_selo[s] : "#E7E7E7", opacity: sel(c.filtros, "UF", uf) ? 1 : 0.35 } };
    });
    return {
      mapa: (
        <Moldura titulo="Selo líder por estado (clique para filtrar)">
          <EChart onClick={(p) => p.name && alternar("UF", p.name, true)} opcao={{
            tooltip: { trigger: "item", confine: true, formatter: (p: any) => !p.data ? p.name : `<b>${p.name}</b> · ${fmt.int(p.data.value)} escolas<br/>Selo líder: <b>${p.data.selo}</b><br/>` + SELOS.map((s) => `${s}: ${fmt.pct(p.data.pct[s])}`).join("<br/>") },
            series: [{ type: "map", map: "BR", roam: false, layoutCenter: ["50%", "50%"], layoutSize: "98%", selectedMode: false,
              itemStyle: { areaColor: "#E7E7E7", borderColor: "#fff", borderWidth: 1 },
              emphasis: { label: { show: false }, itemStyle: { borderColor: "#191919", borderWidth: 1.5 } },
              label: { show: true, fontSize: 9, color: "#fff" }, data: dadosUf }],
          }} />
        </Moldura>
      ),
      m_escolas: <Cartao rotulo="Escolas" valor={fmt.int(r.escolas)} />,
      m_alunos: <Cartao rotulo="Alunos" valor={fmt.curto(r.alunos)} />,
      m_renda: <Cartao rotulo="Renda" valor={fmt.brl(mediana(b, c.idx, "Renda do Município"))} />,
      m_selos: porSelo(c, "Escolas por selo", (ix) => ix.length, fmt.int, (v) => fmt.pct(r.escolas ? v / r.escolas : 0)),
      m_clusters: (
        <Moldura titulo="Escolas por cluster">
          <EChart onClick={(p) => alternar("Cluster", p.name)} opcao={barrasSimples(separar(b, c.idx, "Cluster", CLUSTERS).map(([cl, ix]) => ({ nome: cl, valor: ix.length, rotulo: fmt.int(ix.length), cor: c.d.tabelas.cores_cluster[cl], ativo: sel(c.filtros, "Cluster", cl) })), fmt.int)} />
        </Moldura>
      ),
      m_cidades: (
        <Moldura titulo="Cidades com mais alunos">
          <Tabela linhas={cidades(b, c.idx, "alunos", 30)} onLinha={(l) => alternar("Município", l.municipio)} colunas={[
            { titulo: "Município", valor: (l) => l.municipio }, { titulo: "UF", valor: (l) => l.uf },
            { titulo: "Selo líder", valor: (l) => <Marca nome={l.seloLider} cor={c.d.tabelas.cores_selo[l.seloLider ?? ""]} /> },
            { titulo: "Escolas", num: true, valor: (l) => fmt.int(l.escolas) }, { titulo: "Alunos", num: true, valor: (l) => fmt.int(l.alunos) },
          ]} />
        </Moldura>
      ),
    };
  },

  "Onde vender": (c) => {
    const b = c.d.base;
    const g = agrupar(b, c.idx, "UF", { quebra: "Selo", metrica: "alunosPrioridadeA" }).filter((x) => (x.total ?? 0) > 0).sort((x, y) => (y.total ?? 0) - (x.total ?? 0));
    return {
      uf: (
        <Moldura titulo="Alunos em escolas de prioridade A, por estado e selo">
          <EChart onClick={(p) => alternar("UF", p.name, true)} opcao={{
            tooltip: { trigger: "axis", axisPointer: { type: "shadow" }, confine: true,
              formatter: (ps: any[]) => `<b>${ps[0].name}</b><br/>` + ps.filter((p) => p.value).map((p) => `${p.marker}${p.seriesName}: ${fmt.int(p.value)}`).join("<br/>") },
            legend: { top: 0, right: 8, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11 } },
            grid: { left: 8, right: 8, top: 26, bottom: 4, containLabel: true },
            xAxis: { type: "category", data: g.map((x) => x.chave), axisTick: { show: false }, axisLine: { lineStyle: { color: "#E7E7E7" } }, axisLabel: { color: "#404040", fontSize: 10, interval: 0 } },
            yAxis: { type: "value", splitLine: { lineStyle: { color: "#EEEEEE" } }, axisLabel: { color: "#8A8A8A", fontSize: 10, formatter: (v: number) => fmt.curto(v) } },
            series: SELOS.map((s) => ({ name: s, type: "bar", stack: "t", barWidth: "60%", itemStyle: { color: c.d.tabelas.cores_selo[s], borderColor: "#fff", borderWidth: 0.5 },
              data: g.map((x) => x.partes.find((p) => p.chave === s)?.valor ?? 0) })),
          }} />
        </Moldura>
      ),
      municipios: (
        <Moldura titulo="Cidades com mais alunos em prioridade A">
          <Tabela linhas={cidades(b, c.idx, "alunosPrioridadeA", 40).filter((l) => l.prioridadeA)} onLinha={(l) => alternar("Município", l.municipio)} colunas={[
            { titulo: "Município", valor: (l) => l.municipio }, { titulo: "UF", valor: (l) => l.uf },
            { titulo: "Escolas A", num: true, valor: (l) => fmt.int(l.prioridadeA) }, { titulo: "Alunos A", num: true, valor: (l) => fmt.int(l.alunosPrioridadeA) },
            { titulo: "Escolas", num: true, valor: (l) => fmt.int(l.escolas) },
          ]} />
        </Moldura>
      ),
      redes: (
        <Moldura titulo="Mantenedoras: um contrato alcança várias escolas">
          <Tabela linhas={redes(b, c.idx, 40)} colunas={[
            { titulo: "Mantenedora", valor: (l) => l.rede },
            { titulo: "Selo principal", valor: (l) => <Marca nome={l.seloPrincipal} cor={c.d.tabelas.cores_selo[l.seloPrincipal ?? ""]} /> },
            { titulo: "Escolas", num: true, valor: (l) => fmt.int(l.escolas) }, { titulo: "Alunos", num: true, valor: (l) => fmt.int(l.alunos) },
          ]} />
        </Moldura>
      ),
    };
  },

  "Lista de escolas": (c) => {
    const b = c.d.base;
    const ord = ranking(b, c.idx, "Alunos", 500);
    const f = (i: number) => c.filtros[["Cluster", "Município", "Porte", "Ensino Médio"][i]] ?? [];
    return {
      ...Object.fromEntries(["Cluster", "Município", "Porte", "Ensino Médio"].map((campo, i) => [`f_${i}`, <Multi campo={campo} base={b} valores={f(i)} claro />])),
      lista: (
        <Moldura titulo={`Escolas, das maiores para as menores${c.idx.length > 500 ? ` (500 de ${fmt.int(c.idx.length)}; o Excel do menu traz todas)` : ""}`}>
          <Tabela linhas={ord} colunas={[
            { titulo: "Escola", valor: (i) => b.dados["Escola"][i] as string, largura: "26%" },
            { titulo: "Município", valor: (i) => valor(b, "Município", i) }, { titulo: "UF", valor: (i) => valor(b, "UF", i) },
            { titulo: "Selo", valor: (i) => <Marca nome={valor(b, "Selo", i) as string} cor={c.d.tabelas.cores_selo[valor(b, "Selo", i) as string]} /> },
            { titulo: "Aderência", num: true, valor: (i) => fmt.int(b.dados["Aderência"][i] as number) },
            { titulo: "Segundo selo", valor: (i) => valor(b, "Segundo Selo", i) },
            { titulo: "Prioridade", valor: (i) => valor(b, "Prioridade", i) },
            { titulo: "ENEM", num: true, valor: (i) => fmt.int(b.dados["Nota ENEM"][i] as number | null) },
            { titulo: "Bandeira", valor: (i) => valor(b, "Bandeira", i), largura: "18%" },
            { titulo: "Alunos", num: true, valor: (i) => fmt.int(b.dados["Alunos"][i] as number) },
          ]} />
        </Moldura>
      ),
    };
  },

  Método: (c) => ({
    criterios: (
      <Moldura titulo="Critérios e pesos (somam 100 em cada selo)">
        <Tabela linhas={c.d.tabelas.Criterios} colunas={[
          { titulo: "Selo", valor: (r) => <Marca nome={r.Selo} cor={c.d.tabelas.cores_selo[r.Selo]} /> },
          { titulo: "Critério", valor: (r) => r.Critério }, { titulo: "Peso", num: true, valor: (r) => r.Peso }, { titulo: "Fonte", valor: (r) => r.Fonte },
        ]} />
      </Moldura>
    ),
  }),

  Conclusões: () => ({}),
};

// mapa do Brasil: topojson do IBGE (codarea) -> GeoJSON com nome = UF
const COD_UF: Record<string, string> = { "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF" };
let mapaPronto = false;
function registrarMapa(d: Dados) {
  if (mapaPronto) return;
  const t = d.estados as any;
  const geo = feature(t, t.objects.BRUF) as any;
  for (const f of geo.features) f.properties = { name: COD_UF[f.properties.codarea] };
  echarts.registerMap("BR", geo);
  mapaPronto = true;
}

