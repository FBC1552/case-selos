import { responder, usoHoje, type Env, type Pedido } from "../../servidor/chat.ts";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let ped: Pedido;
  try { ped = await request.json(); } catch { return Response.json({ erro: "pedido inválido" }, { status: 400 }); }
  return Response.json(await responder(env, new URL(request.url).origin, ped));
};
export const onRequestGet: PagesFunction<Env> = async ({ env }) => Response.json(await usoHoje(env.DB));
