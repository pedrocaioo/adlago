import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type Role = "admin" | "editor";

function publicClient(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Configure NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  return createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
}

async function authorize(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return { error: NextResponse.json({ error: "Sessão necessária." }, { status: 401 }) };
  let authClient: ReturnType<typeof publicClient>;
  try { authClient = publicClient(token); } catch (error) { return { error: NextResponse.json({ error: error instanceof Error ? error.message : "Configuração ausente." }, { status: 503 }) }; }
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user) return { error: NextResponse.json({ error: "Sessão inválida ou expirada." }, { status: 401 }) };
  const { data: profile, error: profileError } = await authClient.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profileError || profile?.role !== "admin") return { error: NextResponse.json({ error: "Somente administradores podem gerenciar a equipe." }, { status: 403 }) };
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return { error: NextResponse.json({ error: "Configure SUPABASE_SERVICE_ROLE_KEY no ambiente do servidor para gerenciar a equipe." }, { status: 503 }) };
  const serviceClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  return { user, serviceClient };
}

export async function GET(request: Request) {
  const access = await authorize(request);
  if ("error" in access) return access.error;
  const { data: authData, error: authError } = await access.serviceClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (authError) return NextResponse.json({ error: "Não foi possível carregar os usuários." }, { status: 502 });
  const { data: profiles, error: profileError } = await access.serviceClient.from("profiles").select("id,display_name,role,can_publish,created_at");
  if (profileError) return NextResponse.json({ error: "Não foi possível carregar os perfis." }, { status: 502 });
  const byId = new Map((profiles ?? []).map(profile => [profile.id, profile]));
  const users = authData.users.map(user => ({
    id: user.id,
    email: user.email ?? "",
    invited_at: user.invited_at,
    last_sign_in_at: user.last_sign_in_at,
    confirmed_at: user.email_confirmed_at,
    profile: byId.get(user.id) ?? null,
  })).filter(user => user.profile);
  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  const access = await authorize(request);
  if ("error" in access) return access.error;
  let body: { email?: unknown; display_name?: unknown; role?: unknown; can_publish?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Confira os dados enviados." }, { status: 400 }); }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const displayName = typeof body.display_name === "string" ? body.display_name.trim() : "";
  const role: Role = body.role === "admin" ? "admin" : "editor";
  const canPublish = role === "admin" || body.can_publish === true;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || displayName.length < 2 || displayName.length > 100) return NextResponse.json({ error: "Informe nome e e-mail válidos." }, { status: 400 });
  const { data, error } = await access.serviceClient.auth.admin.inviteUserByEmail(email, { data: { display_name: displayName } });
  if (error || !data.user) return NextResponse.json({ error: error?.message || "Não foi possível enviar o convite." }, { status: 400 });
  const { error: profileError } = await access.serviceClient.from("profiles").upsert({ id: data.user.id, display_name: displayName, role, can_publish: canPublish }, { onConflict: "id" });
  if (profileError) {
    await access.serviceClient.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: "O convite foi iniciado, mas não foi possível criar o perfil. Confira a configuração de e-mail e tente novamente." }, { status: 502 });
  }
  return NextResponse.json({ success: true }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await authorize(request);
  if ("error" in access) return access.error;
  let body: { user_id?: unknown; role?: unknown; can_publish?: unknown; display_name?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Confira os dados enviados." }, { status: 400 }); }
  const userId = typeof body.user_id === "string" ? body.user_id : "";
  if (!userId || !["admin", "editor"].includes(String(body.role))) return NextResponse.json({ error: "Perfil de equipe inválido." }, { status: 400 });
  const role = body.role as Role;
  if (userId === access.user.id && role !== "admin") return NextResponse.json({ error: "Você não pode remover seu próprio acesso de administrador." }, { status: 400 });
  if (role !== "admin") {
    const { count, error } = await access.serviceClient.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if (error) return NextResponse.json({ error: "Não foi possível validar os administradores." }, { status: 502 });
    if ((count ?? 0) <= 1) return NextResponse.json({ error: "Mantenha pelo menos um administrador ativo." }, { status: 400 });
  }
  const update: Record<string, unknown> = { role, can_publish: role === "admin" || body.can_publish === true };
  if (typeof body.display_name === "string") update.display_name = body.display_name.trim().slice(0, 100);
  const { error } = await access.serviceClient.from("profiles").update(update).eq("id", userId);
  if (error) return NextResponse.json({ error: "Não foi possível atualizar as permissões." }, { status: 502 });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: Request) {
  const access = await authorize(request);
  if ("error" in access) return access.error;
  let body: { user_id?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Confira o usuário selecionado." }, { status: 400 }); }
  const userId = typeof body.user_id === "string" ? body.user_id : "";
  if (!userId || userId === access.user.id) return NextResponse.json({ error: "Não é possível remover sua própria conta." }, { status: 400 });
  const { data: target } = await access.serviceClient.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (target?.role === "admin") {
    const { count, error } = await access.serviceClient.from("profiles").select("id", { count: "exact", head: true }).eq("role", "admin");
    if (error) return NextResponse.json({ error: "Não foi possível validar os administradores." }, { status: 502 });
    if ((count ?? 0) <= 1) return NextResponse.json({ error: "Mantenha pelo menos um administrador ativo." }, { status: 400 });
  }
  const { error } = await access.serviceClient.auth.admin.deleteUser(userId);
  if (error) return NextResponse.json({ error: "Não foi possível remover o usuário." }, { status: 502 });
  return NextResponse.json({ success: true });
}
