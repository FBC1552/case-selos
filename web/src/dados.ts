// Carrega os arquivos gerados pelo exportador (public/dados) e guarda o estado da tela (página e filtros) no endereço.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Base, Filtros } from "./calculos/index.ts";

export type Run = { t: string; b: boolean; pt: number; cor?: string };
export type Visual = {
  id: string; tipo: string; pos: { x: number; y: number; width: number; height: number };
  campos: { papel: string; tipo: string; tabela: string; campo: string }[];
  texto: string[]; paragrafos?: Run[][]; navega?: string;
};
export type Pagina = { id: string; nome: string; visuais: Visual[] };
export type Tabelas = {
  Selos: { Selo: string; Ordem: number; Perfil: string }[];
  Criterios: { Selo: string; Critério: string; Peso: number; Fonte: string }[];
  Funil: { Ordem: number; Etapa: string; Escolas: number }[];
  Clusters: { Cluster: string; Ordem: number }[];
  Observacao: { Item: string; Valor: number }[];
  cores_selo: Record<string, string>; cores_cluster: Record<string, string>;
};
export type Dados = { base: Base; tabelas: Tabelas; paginas: Pagina[]; estados: unknown };

export function useDados() {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => {
    const j = (n: string) => fetch(`${import.meta.env.BASE_URL}dados/${n}.json`).then((r) => { if (!r.ok) throw new Error(`${n}.json: ${r.status}`); return r.json(); });
    Promise.all([j("escolas"), j("tabelas"), j("manifesto"), j("estados")])
      .then(([base, tabelas, m, estados]) => setD({ base, tabelas, paginas: m.paginas, estados }))
      .catch((e) => setErro(String(e)));
  }, []);
  return { dados: d, erro };
}

// ---- estado no endereço: #/<pagina>?UF=SP,RJ&Selo=Uno ----
export type Estado = { pagina: string; filtros: Filtros };

function ler(): Estado {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const [pagina, q] = h.split("?");
  const filtros: Filtros = {};
  for (const [k, v] of new URLSearchParams(q ?? "")) filtros[k] = v.split("|").filter(Boolean);
  return { pagina: pagina || "", filtros };
}
let atual = ler();
const ouvintes = new Set<() => void>();
window.addEventListener("hashchange", () => { atual = ler(); ouvintes.forEach((f) => f()); });

export function useEstado(): Estado {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => atual);
}

export function irPara(e: Partial<Estado>) {
  const n = { pagina: e.pagina ?? atual.pagina, filtros: e.filtros ?? atual.filtros };
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(n.filtros)) if (v && v.length) q.set(k, v.join("|"));
  const s = q.toString();
  location.hash = `/${n.pagina}${s ? "?" + s : ""}`;
}

/** Liga/desliga um valor num filtro (clique em barra, mapa ou item de lista). */
export function alternar(campo: string, valor: string, multi = false) {
  const f = { ...atual.filtros };
  const v = f[campo] ?? [];
  f[campo] = v.includes(valor) ? v.filter((x) => x !== valor) : multi ? [...v, valor] : [valor];
  irPara({ filtros: f });
}
export const definirFiltro = (campo: string, vals: string[]) => irPara({ filtros: { ...atual.filtros, [campo]: vals } });
export const limparFiltros = () => irPara({ filtros: {} });

// ---- formatos pt-BR, iguais aos formatString do modelo ----
const nf = (d: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmt = {
  int: (v: number | null | undefined) => (v == null ? "—" : nf(0).format(v)),
  dec: (v: number | null | undefined, d = 1) => (v == null ? "—" : nf(d).format(v)),
  pct: (v: number | null | undefined) => (v == null ? "—" : nf(0).format(v * 100) + "%"),
  brl: (v: number | null | undefined) => (v == null ? "—" : "R$ " + nf(0).format(v)),
  curto: (v: number) => (v >= 1e6 ? nf(1).format(v / 1e6) + " mi" : v >= 1e3 ? nf(1).format(v / 1e3) + " mil" : nf(0).format(v)),
};
