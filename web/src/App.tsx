// Casca do dashboard: menu lateral com filtros, palco 1280x720 (posições do Power BI) e versão empilhada no celular.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { filtrar, opcoes, type Base, type Filtros } from "./calculos/index.ts";
import { useDados, useEstado, irPara, definirFiltro, limparFiltros, type Dados, type Pagina, type Run, type Visual } from "./dados.ts";
import { exportarExcel } from "./excel.ts";
import { PAGINAS, type Ctx } from "./paginas.tsx";
import { Chat } from "./Chat.tsx";

/** Build do portfólio (VITE_SEM_CHAT=1): só o dashboard, sem o chatbot (que depende da senha e do /api). */
const COM_CHAT = import.meta.env.VITE_SEM_CHAT !== "1";
const BASE = import.meta.env.BASE_URL;

const ICONE: Record<string, string> = {
  "Visão geral": "geral", "Perfil dos selos": "perfil", Clusters: "clusters", Mapa: "mapa", "Onde vender": "vender",
  "Lista de escolas": "lista", Método: "metodo", Conclusões: "conclusoes",
};
const SEM_FILTRO = new Set(["Método", "Conclusões"]);
const FILTROS_MENU = ["Região", "UF", "Selo", "Prioridade"];
const ESCURO = "#1F2937";

export default function App() {
  const { dados, erro } = useDados();
  if (erro) return <div className="p-8 text-red-700">Não consegui carregar os dados: {erro}</div>;
  if (!dados) return <div className="grid h-screen place-items-center text-[#666]">Carregando 29.630 escolas…</div>;
  return <Dashboard d={dados} />;
}

function useLargura() {
  const [w, setW] = useState([innerWidth, innerHeight]);
  useEffect(() => { const f = () => setW([innerWidth, innerHeight]); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  return w;
}

function Dashboard({ d }: { d: Dados }) {
  const { pagina: slug, filtros } = useEstado();
  const pag = d.paginas.find((p) => slugDe(p.nome) === slug) ?? d.paginas[0];
  const semFiltro = SEM_FILTRO.has(pag.nome);
  const idx = useMemo(() => filtrar(d.base, semFiltro ? {} : filtros), [d.base, filtros, semFiltro]);
  const ctx: Ctx = { d, idx, filtros, pagina: pag };
  const conteudo = PAGINAS[pag.nome]?.(ctx) ?? {};
  const [w, h] = useLargura();
  const celular = w < 820;

  useEffect(() => { document.title = `${pag.nome} · Case Selos`; }, [pag.nome]);

  const blocos = pag.visuais.filter((v) => !v.id.startsWith("menu_") && !v.id.endsWith("_ico") && v.id !== "analise_barra");
  const render = (v: Visual): ReactNode => conteudo[v.id] ?? padrao(v, ctx);

  if (celular) {
    const ordem = [...blocos].sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
    return (
      <div className="min-h-screen bg-[#F3F4F6]">
        <Menu d={d} pag={pag} filtros={filtros} idx={idx} celular />
        <div className="flex flex-col gap-2 p-2">
          {ordem.map((v) => { const n = render(v); return n ? <div key={v.id} style={{ height: alturaCelular(v) }}>{n}</div> : null; })}
        </div>
        {COM_CHAT && <Chat d={d} pagina={pag.nome} filtros={filtros} />}
      </div>
    );
  }

  const esc = Math.min(w / 1280, h / 720);
  return (
    <div className="grid h-screen w-screen place-items-center overflow-hidden bg-[#F3F4F6]">
      <div style={{ width: 1280 * esc, height: 720 * esc }}>
        <div className="relative origin-top-left bg-[#F3F4F6]" style={{ width: 1280, height: 720, transform: `scale(${esc})` }}>
          <Menu d={d} pag={pag} filtros={filtros} idx={idx} />
          {blocos.map((v) => {
            const n = render(v);
            return n ? <div key={v.id} className="absolute" style={{ left: v.pos.x, top: v.pos.y, width: v.pos.width, height: v.pos.height }}>{n}</div> : null;
          })}
        </div>
      </div>
      {COM_CHAT && <Chat d={d} pagina={pag.nome} filtros={filtros} />}
    </div>
  );
}

const alturaCelular = (v: Visual) => (v.tipo === "actionButton" ? 46 : v.tipo === "cardVisual" ? 76 : v.tipo === "textbox" ? "auto" : v.tipo === "shapeMap" ? 460 : v.tipo === "tableEx" ? Math.max(260, v.pos.height) : Math.max(v.pos.height, 90));
export const slugDe = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "-");

/** Visuais que não precisam de código próprio: título, legenda, faixa de filtros, painel Análise, caixas de texto. */
function padrao(v: Visual, c: Ctx): ReactNode {
  if (v.id === "filtros_ativos") return <FiltrosAtivos filtros={c.filtros} semFiltro={SEM_FILTRO.has(c.pagina.nome)} />;
  if (v.id === "analise") return <Analise v={v} />;
  if (v.id === "analise_proxima") {
    const destino = c.d.paginas.find((p) => p.id === v.navega);
    return (
      <button onClick={() => destino && irPara({ pagina: slugDe(destino.nome) })}
        className="h-full w-full rounded-lg text-[12px] font-semibold text-white hover:brightness-110" style={{ background: ESCURO }}>
        {v.texto[0]}
      </button>
    );
  }
  if (v.tipo === "textbox" && v.paragrafos) return <Texto pars={v.paragrafos} fundo={v.id === "passos" ? ESCURO : v.id.startsWith("conc_") || v.id === "obs" || v.id === "como_ler" ? "#fff" : undefined} />;
  return null;
}

/** Caixa de texto com os estilos do Power BI (negrito, tamanho, cor). */
export function Texto({ pars, fundo }: { pars: Run[][]; fundo?: string }) {
  const escuro = fundo === ESCURO;
  return (
    <div className={`h-full overflow-auto ${fundo ? "rounded-lg px-3.5 py-2.5" : ""}`} style={{ background: fundo }}>
      {pars.map((p, i) => (
        <p key={i} className="leading-snug" style={{ minHeight: p.every((r) => !r.t) ? 6 : undefined }}>
          {p.map((r, j) => (
            <span key={j} style={{ fontWeight: r.b ? 600 : 400, fontSize: `${r.pt * 1.333}px`, color: escuro ? (r.b ? "#fff" : "#E5E7EB") : r.cor ?? "#404040" }}>{r.t}</span>
          ))}
        </p>
      ))}
    </div>
  );
}

function Analise({ v }: { v: Visual }) {
  return (
    <div className="flex h-full rounded-lg bg-white">
      <div className="my-4 ml-0 w-1 shrink-0 rounded" style={{ background: ESCURO }} />
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3 pb-14"><Texto pars={v.paragrafos ?? []} /></div>
    </div>
  );
}

function FiltrosAtivos({ filtros, semFiltro }: { filtros: Filtros; semFiltro: boolean }) {
  const ativos = Object.entries(filtros).filter(([, v]) => v && v.length);
  const txt = semFiltro ? "Esta página não muda com os filtros"
    : !ativos.length ? "Sem filtros: todas as 29 mil escolas"
    : "Filtrado por " + ativos.map(([k, v]) => `${k}: ${v!.length > 3 ? `${v!.length} escolhidos` : v!.join(", ")}`).join(" · ");
  return <div className="flex h-full items-center rounded-lg bg-[#E9ECF2] px-3 text-[12px] text-[#404040]">{txt}</div>;
}

// ---------------------------------------------------------------- menu
function Menu({ d, pag, filtros, idx, celular }: { d: Dados; pag: Pagina; filtros: Filtros; idx: number[]; celular?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const semFiltro = SEM_FILTRO.has(pag.nome);
  const exportar = async () => { setExportando(true); try { await exportarExcel(d.base, idx, semFiltro ? {} : filtros, { nome: "escolas-filtradas" }); } finally { setExportando(false); } };

  const itens = d.paginas.map((p) => {
    const ativo = p.id === pag.id;
    return (
      <button key={p.id} onClick={() => { irPara({ pagina: slugDe(p.nome) }); setAberto(false); }}
        className={`flex h-[34px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-[12.5px] ${ativo ? "bg-white font-semibold text-[#1F2937]" : "text-[#E5E7EB] hover:bg-white/10"}`}>
        <img src={`${BASE}icones/${ICONE[p.nome]}_${ativo ? "escuro" : "claro"}.svg`} className="h-[18px] w-[18px]" alt="" />
        {p.nome}
      </button>
    );
  });
  const filtrosUi = (
    <>
      <div className="mt-2.5 px-2 text-[10.5px] font-semibold tracking-wide text-[#9CA3AF]">FILTROS</div>
      {semFiltro ? <div className="px-2 py-1 text-[12px] text-[#E5E7EB]">Esta página não muda com os filtros.</div> : (
        <div className="flex flex-col gap-1.5">
          {FILTROS_MENU.map((f) => <Multi key={f} campo={f} base={d.base} valores={filtros[f] ?? []} />)}
          <button onClick={limparFiltros} className="h-8 rounded-lg border border-[#6B7280] text-[12px] text-white hover:bg-white/10">✕  Limpar filtros</button>
        </div>
      )}
      <button onClick={exportar} disabled={exportando} className="mt-1.5 h-8 rounded-lg bg-[#1baf7a] text-[12px] font-semibold text-white hover:brightness-110 disabled:opacity-60">
        {exportando ? "Gerando…" : `⤓  Excel (${idx.length.toLocaleString("pt-BR")})`}
      </button>
    </>
  );
  const cabeca = (
    <div className="flex items-center gap-2.5 px-1.5 py-1">
      <img src={`${BASE}icones/logo_claro.svg`} className="h-[34px] w-[34px]" alt="" />
      <div><div className="text-[16px] font-semibold leading-tight text-white">Case Selos</div><div className="text-[10.5px] text-[#9CA3AF]">Escolas privadas · 2025</div></div>
    </div>
  );

  if (celular) return (
    <div className="sticky top-0 z-10 p-2 pb-0" style={{ background: "#F3F4F6" }}>
      <div className="rounded-lg p-2" style={{ background: ESCURO }}>
        <div className="flex items-center justify-between">{cabeca}<button onClick={() => setAberto(!aberto)} className="px-3 text-[20px] text-white">{aberto ? "✕" : "☰"}</button></div>
        {aberto && <div className="mt-2 flex flex-col gap-1">{itens}{filtrosUi}</div>}
      </div>
    </div>
  );
  return (
    <div className="absolute flex flex-col gap-1 rounded-xl p-2" style={{ left: 8, top: 8, width: 192, height: 704, background: ESCURO }}>
      {cabeca}
      <div className="mt-1.5 flex flex-col gap-1">{itens}</div>
      {filtrosUi}
    </div>
  );
}

/** Segmentação com várias escolhas (lista suspensa com busca). */
export function Multi({ campo, base, valores, claro }: { campo: string; base: Base; valores: string[]; claro?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const todas = useMemo(() => {
    const o = opcoes(base, campo);
    const ord = campo === "Porte" || campo === "Faixa de Renda" ? ordemPor(base, campo) : null;
    return ord ? [...o].sort((a, b) => ord[a] - ord[b]) : o;
  }, [base, campo]);
  const vis = todas.filter((o) => o.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(busca.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""))).slice(0, 300);
  const resumo = !valores.length ? "Todos" : valores.length > 2 ? `${valores.length} escolhidos` : valores.join(", ");
  const troca = (o: string) => definirFiltro(campo, valores.includes(o) ? valores.filter((x) => x !== o) : [...valores, o]);
  return (
    <div className="relative">
      <button onClick={() => setAberto(!aberto)}
        className={`flex w-full flex-col rounded-lg px-2.5 py-1 text-left ${claro ? "h-full bg-white" : "bg-white/10 hover:bg-white/15"}`}>
        <span className={`text-[10.5px] ${claro ? "text-[#666]" : "text-[#9CA3AF]"}`}>{campo}</span>
        <span className={`truncate text-[12.5px] ${claro ? "text-[#191919]" : "text-white"}`}>{resumo} ▾</span>
      </button>
      {aberto && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setAberto(false)} />
          <div className="absolute left-0 z-30 mt-1 max-h-72 w-60 overflow-auto rounded-lg border border-[#E7E7E7] bg-white p-1.5 shadow-lg">
            {todas.length > 8 && <input autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar…" className="mb-1 w-full rounded border border-[#E7E7E7] px-2 py-1 text-[12px]" />}
            {valores.length > 0 && <button onClick={() => definirFiltro(campo, [])} className="mb-1 w-full rounded px-2 py-1 text-left text-[12px] text-[#2a78d6] hover:bg-[#F3F4F6]">Limpar {campo}</button>}
            {vis.map((o) => (
              <label key={o} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[12px] text-[#191919] hover:bg-[#F3F4F6]">
                <input type="checkbox" checked={valores.includes(o)} onChange={() => troca(o)} />{o}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ordemPor(b: Base, campo: string): Record<string, number> {
  const oc = campo === "Porte" ? "Porte Ordem" : "Faixa Renda Ordem";
  const m: Record<string, number> = {};
  for (let i = 0; i < b.linhas; i++) { const k = b.dic[campo][b.dados[campo][i] as number]; if (!(k in m)) m[k] = b.dados[oc][i] as number; }
  return m;
}
