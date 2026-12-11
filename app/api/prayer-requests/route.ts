import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return NextResponse.json({ error: "Formato de pedido invÃ¡lido." }, { status: 415 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16_384) return NextResponse.json({ error: "O pedido excede o tamanho permitido." }, { status: 413 });

  let body: unknown;
  try {
    if (!request.body) return NextResponse.json({ error: "Confira os dados do pedido." }, { status: 400 });
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16_384) {
        await reader.cancel();
        return NextResponse.json({ error: "O pedido excede o tamanho permitido." }, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return NextResponse.json({ error: "Confira os dados do pedido." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "Confira os dados do pedido." }, { status: 400 });
  const data = body as { message?: unknown; name?: unknown; confidential?: unknown; website?: unknown };
  // Silently accept honeypot submissions to avoid signaling the bot check.
  if (typeof data.website === "string" && data.website.trim()) return NextResponse.json({ success: true }, { status: 201 });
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
