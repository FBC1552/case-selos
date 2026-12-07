// Só no local (DEV=1 no .dev.vars): gera os vetores dos trechos. Usado por tools/indexar.mjs.
import { EMBEDDING } from "../../servidor/conhecimento.ts";
type Env = { AI: Ai; DEV?: string };
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (env.DEV !== "1") return new Response("não disponível", { status: 404 });
  const { textos } = (await request.json()) as { textos: string[] };
  const r: any = await env.AI.run(EMBEDDING as any, { text: textos.map((t) => t.slice(0, 2000)) } as any);
  return Response.json({ vetores: r.data });
};
