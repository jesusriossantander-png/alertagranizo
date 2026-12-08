import { vapidKeys } from "../_lib/push.js";

export async function onRequestGet({ env }) {
  const k = await vapidKeys(env);
  return Response.json({ publicKey: k.publicKey });
}
