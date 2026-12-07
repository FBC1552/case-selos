// Busca no material do case (raciocínio, colunas, medidas, glossário, critérios, páginas): sentido + palavras.
// Os vetores ficam num arquivo do próprio site (conhecimento/vetores.json), gerado por tools/indexar.mjs.
import vetores from "../conhecimento/vetores.json";

export const EMBEDDING = "@cf/baai/bge-m3";
type Trecho = { fonte: string; titulo: string; texto: string; v: number[] };
const TRECHOS = (vetores as { trechos: Trecho[] }).trechos;

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const PARADAS = new Set("a o e de da do das dos em no na nos nas um uma por para com que qual quais como se mais menos ou os as ao the".split(" "));
const palavras = (s: string) => normal(s).split(/[^a-z0-9%]+/).filter((p) => p.length > 2 && !PARADAS.has(p));

function cos(a: number[], b: number[]) {
  let s = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return s / (Math.sqrt(na * nb) || 1);
}

export type Achado = { fonte: string; titulo: string; texto: string; nota: number };

/** Até `k` trechos: os mais parecidos por sentido, mais os que têm o título citado na pergunta (ex.: "Aderência"). */
export function buscar(pergunta: string, vetor: number[] | null, k = 6, maxChars = 6000): Achado[] {
  const q = normal(pergunta), pq = new Set(palavras(pergunta));
  const notas = TRECHOS.map((t) => {
    let n = vetor ? cos(vetor, t.v) : 0;
    const tit = normal(t.titulo);
    if (tit.length > 3 && q.includes(tit)) n += 0.25;                       // nome exato de coluna/medida/página
    const pt = palavras(t.titulo); if (pt.length && pt.every((p) => pq.has(p))) n += 0.1;
    return { t, n };
  }).sort((a, b) => b.n - a.n);
  const out: Achado[] = []; let usado = 0;
  for (const { t, n } of notas) {
    if (out.length >= k) break;
    if (vetor && n < 0.45) break;
    const texto = t.texto.length > 2200 ? t.texto.slice(0, 2200) + "…" : t.texto;
    if (usado + texto.length > maxChars) continue;
    out.push({ fonte: t.fonte, titulo: t.titulo, texto, nota: Math.round(n * 100) / 100 }); usado += texto.length;
  }
  return out;
}

export const totalTrechos = TRECHOS.length;
