import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Confira os dados do pedido." }, { status: 400 }); }
  const data = body as { message?: unknown; name?: unknown; confidential?: unknown };
  if (typeof data.message !== "string" || data.message.trim().length < 2 || data.message.length > 5000) return NextResponse.json({ error: "Escreva um pedido com até 5.000 caracteres." }, { status: 400 });
  if (data.name !== undefined && (typeof data.name !== "string" || data.name.length > 120)) return NextResponse.json({ error: "Confira o nome informado." }, { status: 400 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ error: "O formulário ainda não está conectado. Tente novamente mais tarde." }, { status: 503 });
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await supabase.from("prayer_requests").insert({ message: data.message.trim(), name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : null, confidential: data.confidential === true });
  if (error) return NextResponse.json({ error: "Não foi possível registrar seu pedido agora. Tente novamente mais tarde." }, { status: 503 });
  return NextResponse.json({ success: true }, { status: 201 });
}
