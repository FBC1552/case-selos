// Janela do chatbot: pergunta com o contexto da tela, mostra fontes, alertas e botões de ação (Excel, abrir no dashboard).
import { useEffect, useRef, useState } from "react";
import { filtrar, type Filtros } from "./calculos/index.ts";
import { irPara, type Dados } from "./dados.ts";
import { exportarExcel } from "./excel.ts";
import { slugDe } from "./App.tsx";

type Acao = { tipo: "excel"; filtros: Filtros; colunas: string[] | "todas"; escolas: number; pedido: string } | { tipo: "abrir"; pagina: string; filtros: Filtros };
type Msg = { role: "user" | "assistant"; content: string; fontes?: { titulo: string }[]; acoes?: Acao[]; alertas?: string[]; erro?: boolean };

const SUGESTOES = [
  "Quantas escolas de prioridade A com indicação Uno existem em SP?",
  "O que é aderência e como é calculada?",
  "Me dá em Excel as escolas de prioridade A do Nordeste indicadas para Kepler",
  "Por que Farias Brito tem poucas escolas e muitos alunos?",
];
const CHAVE = "case-selos-chat";

/** Negrito com **texto** e quebras de linha; o resto fica como texto puro (sem HTML vindo da IA). */
function Rico({ texto }: { texto: string }) {
  return <>{texto.split("\n").map((l, i) => (
    <p key={i} className={l.trim() ? "" : "h-2"}>
      {l.split(/(\*\*[^*]+\*\*)/g).map((p, j) => (p.startsWith("**") && p.endsWith("**") ? <b key={j}>{p.slice(2, -2)}</b> : <span key={j}>{p.replace(/^[-•]\s/, "• ")}</span>))}
    </p>
  ))}</>;
}

export function Chat({ d, pagina, filtros }: { d: Dados; pagina: string; filtros: Filtros }) {
  const [aberto, setAberto] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(CHAVE) ?? "[]"); } catch { return []; } });
  const [texto, setTexto] = useState("");
  const [esperando, setEsperando] = useState(false);
  const [restantes, setRestantes] = useState<number | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => { sessionStorage.setItem(CHAVE, JSON.stringify(msgs.slice(-30))); fim.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, esperando]);
  useEffect(() => { if (aberto && restantes == null) fetch("/api/chat").then((r) => r.json()).then((u) => setRestantes(u.restantes)).catch(() => {}); }, [aberto, restantes]);

  async function enviar(q: string) {
    q = q.trim();
    if (!q || esperando) return;
    const historico = msgs.filter((m) => !m.erro).slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMsgs((m) => [...m, { role: "user", content: q }]);
    setTexto(""); setEsperando(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pergunta: q, historico, pagina, filtros }) });
      const bruto = await r.text();
      let j: any;
      try { j = JSON.parse(bruto); } catch { throw new Error(r.status === 404 ? "o servidor do chatbot não está neste endereço (use http://127.0.0.1:8788)" : `resposta inválida (${r.status})`); }
      if (!r.ok && !j.resposta) throw new Error(j.erro ?? r.statusText);
      setMsgs((m) => [...m, { role: "assistant", content: j.resposta, fontes: j.fontes, acoes: j.acoes, alertas: j.alertas, erro: !!j.erro }]);
      if (typeof j.restantes === "number") setRestantes(j.restantes);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: `Não consegui falar com o servidor: ${String((e as Error).message ?? e)}`, erro: true }]);
    } finally { setEsperando(false); }
  }

  async function agir(a: Acao) {
    if (a.tipo === "abrir") { irPara({ pagina: slugDe(a.pagina), filtros: a.filtros }); return; }
    const idx = filtrar(d.base, a.filtros);
    await exportarExcel(d.base, idx, a.filtros, { colunas: a.colunas === "todas" ? "todas" : a.colunas.length ? a.colunas : undefined, pedido: a.pedido, nome: "escolas-chat" });
  }

  if (!aberto) return (
    <button onClick={() => setAberto(true)} className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full bg-[#1F2937] px-4 py-3 text-[13px] font-semibold text-white shadow-lg hover:brightness-125">
      💬 Pergunte ao case
    </button>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white shadow-2xl sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[620px] sm:max-h-[calc(100vh-2rem)] sm:w-[420px] sm:rounded-xl">
      <div className="flex items-center justify-between rounded-t-xl bg-[#1F2937] px-4 py-3 text-white">
        <div>
          <div className="text-[14px] font-semibold">Assistente do case</div>
          <div className="text-[11px] text-[#9CA3AF]">Responde só com a base e a documentação{restantes != null ? ` · ${restantes} perguntas hoje` : ""}</div>
        </div>
        <div className="flex gap-1">
          {msgs.length > 0 && <button title="Limpar conversa" onClick={() => setMsgs([])} className="rounded px-2 py-1 text-[12px] text-[#9CA3AF] hover:bg-white/10">Limpar</button>}
          <button onClick={() => setAberto(false)} className="rounded px-2 py-1 text-[16px] hover:bg-white/10">✕</button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-auto bg-[#F3F4F6] p-3 text-[13px]">
        {!msgs.length && (
          <div className="space-y-2">
            <p className="text-[#404040]">Pergunte sobre as escolas, os selos, os critérios, as medidas ou o dashboard. Também posso montar uma planilha Excel com as escolas que você pedir.</p>
            {SUGESTOES.map((s) => <button key={s} onClick={() => enviar(s)} className="block w-full rounded-lg border border-[#E7E7E7] bg-white px-3 py-2 text-left text-[12.5px] text-[#191919] hover:border-[#9CA3AF]">{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => m.role === "user" ? (
          <div key={i} className="ml-10 rounded-lg bg-[#1F2937] px-3 py-2 text-white">{m.content}</div>
        ) : (
          <div key={i} className={`mr-4 space-y-2 rounded-lg bg-white px-3 py-2 leading-relaxed text-[#191919] ${m.erro ? "border border-[#fca5a5]" : ""}`}>
            <Rico texto={m.content} />
            {m.acoes?.map((a, k) => (
              <button key={k} onClick={() => agir(a)} className={`block w-full rounded-lg px-3 py-2 text-left text-[12.5px] font-semibold text-white hover:brightness-110 ${a.tipo === "excel" ? "bg-[#1baf7a]" : "bg-[#2a78d6]"}`}>
                {a.tipo === "excel" ? `⤓ Baixar Excel (${a.escolas.toLocaleString("pt-BR")} escolas)` : `↗ Abrir "${a.pagina}" com esses filtros`}
              </button>
            ))}
            {m.alertas?.map((a, k) => <div key={k} className="rounded bg-[#FEF3C7] px-2 py-1 text-[11.5px] text-[#92400E]">⚠ {a}</div>)}
            {!!m.fontes?.length && <div className="text-[11px] text-[#666]">Fontes: {m.fontes.slice(0, 4).map((f) => f.titulo).join(" · ")}</div>}
          </div>
        ))}
        {esperando && <div className="mr-4 rounded-lg bg-white px-3 py-2 text-[#666]">Consultando a base…</div>}
        <div ref={fim} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); enviar(texto); }} className="flex gap-2 border-t border-[#E7E7E7] p-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Sua pergunta…" maxLength={800}
          className="min-w-0 flex-1 rounded-lg border border-[#E7E7E7] px-3 py-2 text-[13px] outline-none focus:border-[#9CA3AF]" />
        <button disabled={esperando || !texto.trim()} className="rounded-lg bg-[#1F2937] px-4 text-[13px] font-semibold text-white disabled:opacity-40">Enviar</button>
      </form>
    </div>
  );
}
