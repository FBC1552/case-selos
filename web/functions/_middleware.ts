// Portão de senha na frente de tudo (páginas, dados e chatbot). Mesmo modelo do oab-estudo.
// A senha fica no segredo SENHA da Cloudflare (local: .dev.vars). O cookie guarda só um hash dela.
type Env = { SENHA: string; ASSETS: Fetcher };
const COOKIE = "case_sessao";
const DIAS = 30;

async function hash(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`case-selos|${s}`));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function iguais(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const lerCookie = (req: Request) => (req.headers.get("Cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) ?? "";

const tela = (erro = "") => new Response(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Case Selos · Entrar</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F3F4F6;font-family:"Segoe UI",system-ui,sans-serif}
form{background:#1F2937;color:#fff;padding:28px;border-radius:14px;width:300px;display:flex;flex-direction:column;gap:12px}
h1{font-size:18px;margin:0}p{margin:0;color:#9CA3AF;font-size:12px}input{padding:10px;border-radius:8px;border:0;font-size:14px}
button{padding:10px;border-radius:8px;border:0;background:#1baf7a;color:#fff;font-weight:600;font-size:14px;cursor:pointer}.e{color:#fca5a5}</style></head>
<body><form method="post" action="/entrar"><h1>Case Selos</h1><p>Escolas privadas · 2025</p>
<input type="password" name="senha" placeholder="Senha" autofocus required>${erro ? `<p class="e">${erro}</p>` : ""}<button>Entrar</button></form></body></html>`,
  { status: erro ? 401 : 200, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" } });

export const onRequest: PagesFunction<Env> = async (ctx) => {
  const { request: req, env } = ctx;
  const url = new URL(req.url);
  if (!env.SENHA) return new Response("Senha não configurada no servidor.", { status: 500 });
  const certo = await hash(env.SENHA.trim());

  if (url.pathname === "/entrar" && req.method === "POST") {
    const f = await req.formData();
    if (!iguais(await hash(String(f.get("senha") ?? "").trim()), certo)) return tela("Senha incorreta.");
    return new Response(null, { status: 303, headers: {
      Location: "/", "Set-Cookie": `${COOKIE}=${certo}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DIAS * 86400}` } });
  }
  if (url.pathname === "/robots.txt") return ctx.next();
  if (!iguais(lerCookie(req), certo)) {
    if (url.pathname.startsWith("/api/")) return Response.json({ erro: "Sessão expirada. Recarregue a página e entre de novo." }, { status: 401 });
    return tela();
  }
  const r = await ctx.next();
  const h = new Response(r.body, r);
  h.headers.set("X-Robots-Tag", "noindex, nofollow");
  return h;
};
