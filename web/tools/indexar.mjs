// Gera conhecimento/vetores.json (trechos + vetores bge-m3) a partir de conhecimento/trechos.json.
// Precisa do site local rodando: npm run build && npx wrangler pages dev (porta 8788). Uso: node tools/indexar.mjs [url] [cookie]
import { readFileSync, writeFileSync } from "node:fs";
const url = process.argv[2] ?? "http://localhost:8788", cookie = process.argv[3] ?? "";
const trechos = JSON.parse(readFileSync(new URL("../conhecimento/trechos.json", import.meta.url), "utf-8"));
const out = [];
for (let i = 0; i < trechos.length; i += 20) {
  const lote = trechos.slice(i, i + 20);
  const r = await fetch(`${url}/api/indexar`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ textos: lote.map((t) => `${t.titulo}\n${t.texto}`) }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const { vetores } = await r.json();
  lote.forEach((t, k) => out.push({ ...t, v: vetores[k].map((x) => Math.round(x * 1e4) / 1e4) }));
  console.log(`${out.length}/${trechos.length}`);
}
writeFileSync(new URL("../conhecimento/vetores.json", import.meta.url), JSON.stringify({ modelo: "@cf/baai/bge-m3", trechos: out }));
console.log("ok: conhecimento/vetores.json");
