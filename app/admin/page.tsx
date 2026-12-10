"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { createSupabaseBrowserClient } from "@/lib/supabase";
import {
  ArrowDownRight, ArrowRight, CalendarDays, Check, ChevronRight, CircleUserRound,
  Eye, Files, HeartHandshake, ImagePlus, LayoutDashboard, LogOut, MessageCircleHeart,
  Monitor, Pencil, Plus, Save, Search, Send, Settings2, ShieldCheck, Smartphone, Trash2, Upload,
  UsersRound, X,
} from "lucide-react";

type Kind = "home" | "event" | "sermon" | "general";
type Role = "admin" | "editor";
type View = "overview" | "content" | "prayers" | "team";
type Content = { id: string; kind: Kind; title: string; body: Record<string, string>; image_path: string | null; published: boolean; updated_at: string };
type Prayer = { id: string; name: string | null; message: string; confidential: boolean; status: "unread" | "read" | "attended"; created_at: string };
type Profile = { id: string; display_name: string | null; role: Role; can_publish: boolean; created_at: string };
type SessionView = { email: string; userId: string; accessToken: string };
type TeamUser = { id: string; email: string; invited_at: string | null; last_sign_in_at: string | null; confirmed_at: string | null; profile: Profile };
type ServiceSchedule = { day: string; label: string; time: string; description: string };

const defaultServices: ServiceSchedule[] = [
  { day: "Domingo", label: "Manhã", time: "10h", description: "Culto de celebração" },
  { day: "Domingo", label: "Noite", time: "18h", description: "Culto de celebração" },
  { day: "Segunda-feira", label: "", time: "19h", description: "Encontro de oração" },
  { day: "Quinta-feira", label: "", time: "19h15", description: "Culto de ensino" },
];

function readServices(body: Record<string, string>): ServiceSchedule[] {
  try {
    const saved = JSON.parse(body.services || "null");
    if (Array.isArray(saved)) return saved.map(item => ({ day: String(item.day ?? ""), label: String(item.label ?? ""), time: String(item.time ?? ""), description: String(item.description ?? "") }));
  } catch { /* Fall back to the schedule fields saved by earlier versions. */ }
  return defaultServices.map((service, index) => ({ ...service, time: [body.sunday_morning, body.sunday_evening, body.monday, body.thursday][index] || service.time }));
}

const kindNames: Record<Kind, string> = { home: "Página inicial", event: "Evento", sermon: "Pregação", general: "Informações do site" };
const emptyBody: Record<Kind, Record<string, string>> = {
  home: { headline: "", description: "", identity_title: "", identity_text: "" },
  event: { description: "", date: "", time: "", location: "", category: "", link: "" },
  sermon: { description: "", link: "", speaker: "" },
  general: { address: "", services: JSON.stringify(defaultServices), sunday_morning: "", sunday_evening: "", monday: "", thursday: "", instagram: "", youtube: "", whatsapp: "", maps: "" },
};

export default function AdminPage() {
  const [client, setClient] = useState<ReturnType<typeof createSupabaseBrowserClient> | null>(null);
  const [session, setSession] = useState<SessionView | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [view, setView] = useState<View>("overview");
  const [items, setItems] = useState<Content[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [prayers, setPrayers] = useState<Prayer[]>([]);
  const [team, setTeam] = useState<TeamUser[]>([]);
  const [editing, setEditing] = useState<Content | null>(null);
  const [preview, setPreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [signedImage, setSignedImage] = useState("");
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [prayerFilter, setPrayerFilter] = useState<"all" | Prayer["status"]>("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<Role>("editor");
  const [inviteCanPublish, setInviteCanPublish] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const flash = (text: string) => { setNotice(text); setError(""); };
  const fail = (text: string) => { setError(text); setNotice(""); };

  useEffect(() => {
    try {
      const supabase = createSupabaseBrowserClient();
      setClient(supabase);
      supabase.auth.getSession().then(({ data }) => {
        const user = data.session?.user;
        setSession(user && data.session ? { email: user.email ?? "", userId: user.id, accessToken: data.session.access_token } : null);
        setLoading(false);
      });
      const { data } = supabase.auth.onAuthStateChange((_event, next) => {
        const user = next?.user;
        setSession(user && next ? { email: user.email ?? "", userId: user.id, accessToken: next.access_token } : null);
        if (!next) { setProfile(null); setItems([]); setPrayers([]); setTeam([]); }
        setLoading(false);
      });
      return () => data.subscription.unsubscribe();
    } catch (e) { fail(e instanceof Error ? e.message : "Configure o Supabase para acessar o painel."); setLoading(false); }
  }, []);

  const refresh = useCallback(async () => {
    if (!client || !session) return;
    setLoading(true); setError("");
    const { data: profileData, error: profileError } = await client.from("profiles").select("id,display_name,role,can_publish,created_at").eq("id", session.userId).maybeSingle();
    if (profileError || !profileData) {
      setProfile(null); setItems([]); setPrayers([]); setLoading(false);
      fail("Esta conta ainda não tem um perfil autorizado no painel. Peça ao administrador para conferir o cadastro.");
      return;
    }
    setProfile(profileData as Profile);
    const { data: contentData, error: contentError } = await client.from("content").select("*").order("updated_at", { ascending: false });
    if (contentError) fail("Não foi possível carregar o conteúdo. Confira as políticas do Supabase.");
    const content = (contentData ?? []) as Content[];
    setItems(content);
    const previews = await Promise.all(content.filter(item => item.image_path).map(async item => {
      const { data } = await client.storage.from("site-media").createSignedUrl(item.image_path!, 3600);
      return [item.id, data?.signedUrl ?? ""] as const;
    }));
    setImageUrls(Object.fromEntries(previews));
    if (profileData.role === "admin") {
      const { data: prayerData, error: prayerError } = await client.from("prayer_requests").select("id,name,message,confidential,status,created_at").order("created_at", { ascending: false });
      if (prayerError) fail("Não foi possível carregar os pedidos de oração.");
      setPrayers((prayerData ?? []) as Prayer[]);
    } else setPrayers([]);
    setLoading(false);
  }, [client, session]);

  useEffect(() => { if (session && client) void refresh(); }, [session, client, refresh]);

  const loadTeam = useCallback(async () => {
    if (!session) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/users", { headers: { Authorization: `Bearer ${session.accessToken}` }, cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar a equipe.");
      setTeam(result.users as TeamUser[]);
    } catch (e) { fail(e instanceof Error ? e.message : "Não foi possível carregar a equipe."); }
    finally { setBusy(false); }
  }, [session]);

  useEffect(() => { if (view === "team" && profile?.role === "admin") void loadTeam(); }, [view, profile?.role, loadTeam]);

  const filteredItems = useMemo(() => items.filter(item => (filter === "all" || item.kind === filter) && item.title.toLocaleLowerCase("pt-BR").includes(searchTerm.toLocaleLowerCase("pt-BR"))), [items, filter, searchTerm]);
  const filteredPrayers = useMemo(() => prayers.filter(item => prayerFilter === "all" || item.status === prayerFilter), [prayers, prayerFilter]);

  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!client) return;
    setBusy(true); setError("");
    const { error: authError } = await client.auth.signInWithPassword({ email, password });
    if (authError) fail("Não foi possível entrar. Confira seu e-mail e senha.");
    setBusy(false);
  }

  async function signOut() { await client?.auth.signOut(); setView("overview"); }

  function newContent(kind: Kind = "event") {
    if (kind === "home" || kind === "general") {
      const existing = items.filter(item => item.kind === kind).find(item => item.published) ?? items.find(item => item.kind === kind);
      if (existing) {
        setEditing(existing); setPreview(false); setError(""); setNotice(""); void previewImage(existing.image_path); return;
      }
    }
    setEditing({ id: "", kind, title: kind === "general" ? "Informações do site" : "", body: { ...emptyBody[kind] }, image_path: null, published: false, updated_at: new Date().toISOString() });
    setPreview(false); setSignedImage(""); setError(""); setNotice("");
  }

  function updateBody(key: string, value: string) {
    setEditing(current => current ? { ...current, body: { ...current.body, [key]: value } } : current);
  }

  function updateServices(services: ServiceSchedule[]) {
    updateBody("services", JSON.stringify(services));
  }

  async function saveContent(published: boolean) {
    if (!client || !editing || !profile) return;
    if (published && profile.role === "editor" && !profile.can_publish) { fail("Seu perfil pode salvar rascunhos, mas não tem permissão para publicar."); return; }
    if (!editing.title.trim()) { fail("Preencha o título antes de salvar."); return; }
    setBusy(true); setError(""); setNotice("");
    const payload = { kind: editing.kind, title: editing.title.trim(), body: editing.body, image_path: editing.image_path, published, updated_by: session?.userId, updated_at: new Date().toISOString() };
    const result = editing.id ? await client.from("content").update(payload).eq("id", editing.id) : await client.from("content").insert(payload);
    if (result.error) fail(result.error.message.includes("row-level security") ? "Você não tem permissão para esta alteração." : "Não foi possível salvar. Confira sua conexão e tente novamente.");
    else { flash(published ? "Conteúdo publicado no site." : "Rascunho salvo com segurança."); setEditing(null); setPreview(false); await refresh(); }
    setBusy(false);
  }

  async function togglePublish(item: Content) {
    if (!client || !profile) return;
    if (!item.published && profile.role === "editor" && !profile.can_publish) { fail("Seu perfil ainda não tem permissão para publicar."); return; }
    setBusy(true);
    const { error: updateError } = await client.from("content").update({ published: !item.published, updated_by: session?.userId, updated_at: new Date().toISOString() }).eq("id", item.id);
    if (updateError) fail("Não foi possível alterar o status. Confira sua permissão."); else { flash(item.published ? "Conteúdo despublicado." : "Conteúdo publicado."); await refresh(); }
    setBusy(false);
  }

  async function deleteContent(item: Content) {
    if (!client || !window.confirm(`Excluir “${item.title}”? Esta ação não pode ser desfeita.`)) return;
    const { error: deleteError } = await client.from("content").delete().eq("id", item.id);
    if (deleteError) fail("Não foi possível excluir este conteúdo."); else { flash("Conteúdo excluído."); await refresh(); }
  }

  async function uploadImage(file?: File) {
    if (!client || !file || !editing) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) { fail("Envie um arquivo JPG, PNG ou WebP com até 5 MB."); return; }
    setBusy(true);
    const extension = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
    const path = `content/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await client.storage.from("site-media").upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) fail("O envio falhou. Confira se o bucket site-media e as permissões estão configurados.");
    else {
      const { data } = await client.storage.from("site-media").createSignedUrl(path, 3600);
      setSignedImage(data?.signedUrl ?? ""); setEditing(current => current ? { ...current, image_path: path } : current); flash("Imagem enviada. Salve o conteúdo para usá-la no site.");
    }
    setBusy(false);
  }

  async function previewImage(path: string | null) {
    if (!client || !path) { setSignedImage(""); return; }
    const { data } = await client.storage.from("site-media").createSignedUrl(path, 3600);
    setSignedImage(data?.signedUrl ?? "");
  }

  async function changePrayerStatus(prayer: Prayer, status: Prayer["status"]) {
    if (!client) return;
    const { error: updateError } = await client.from("prayer_requests").update({ status }).eq("id", prayer.id);
    if (updateError) fail("Não foi possível atualizar este pedido."); else { setPrayers(current => current.map(item => item.id === prayer.id ? { ...item, status } : item)); flash("Status do pedido atualizado."); }
  }

  async function deletePrayer(prayer: Prayer) {
    if (!client || !window.confirm("Excluir este pedido de oração? Esta ação não pode ser desfeita.")) return;
    const { error: deleteError } = await client.from("prayer_requests").delete().eq("id", prayer.id);
    if (deleteError) fail("Não foi possível excluir este pedido."); else { setPrayers(current => current.filter(item => item.id !== prayer.id)); flash("Pedido excluído."); }
  }

  async function inviteUser(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!session) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` }, body: JSON.stringify({ email: inviteEmail, display_name: inviteName, role: inviteRole, can_publish: inviteRole === "admin" || inviteCanPublish }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar o convite.");
      setInviteOpen(false); setInviteName(""); setInviteEmail(""); setInviteRole("editor"); setInviteCanPublish(false); flash("Convite enviado. A pessoa receberá um e-mail para entrar na equipe."); await loadTeam();
    } catch (e) { fail(e instanceof Error ? e.message : "Não foi possível enviar o convite."); }
    finally { setBusy(false); }
  }

  async function updateTeamMember(member: TeamUser, next: { role?: Role; can_publish?: boolean }) {
    if (!session) return;
    const role = next.role ?? member.profile.role;
    const can_publish = role === "admin" || (next.can_publish ?? member.profile.can_publish);
    try {
      const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` }, body: JSON.stringify({ user_id: member.id, role, can_publish }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar permissões.");
      setTeam(current => current.map(user => user.id === member.id ? { ...user, profile: { ...user.profile, role, can_publish } } : user)); flash("Permissões atualizadas.");
    } catch (e) { fail(e instanceof Error ? e.message : "Não foi possível atualizar permissões."); }
  }

  async function removeTeamMember(member: TeamUser) {
    if (!session || !window.confirm(`Remover ${member.profile.display_name || member.email} da equipe? A conta será excluída.`)) return;
    try {
      const response = await fetch("/api/admin/users", { method: "DELETE", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.accessToken}` }, body: JSON.stringify({ user_id: member.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível remover a conta.");
      setTeam(current => current.filter(user => user.id !== member.id)); flash("Conta removida da equipe.");
    } catch (e) { fail(e instanceof Error ? e.message : "Não foi possível remover a conta."); }
  }

  const views: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
    { id: "overview", label: "Visão geral", icon: LayoutDashboard },
    { id: "content", label: "Conteúdo", icon: Files },
    { id: "prayers", label: "Pedidos de oração", icon: MessageCircleHeart },
    ...(profile?.role === "admin" ? [{ id: "team" as View, label: "Equipe e acessos", icon: UsersRound }] : []),
  ];

  if (loading && !session) return <main className="admin-shell admin-loading"><span className="admin-spinner" /><p>Conectando ao painel…</p></main>;

  if (!session) return <main className="admin-shell admin-login-shell"><form className="admin-login-card" onSubmit={signIn}><Link className="admin-back" href="/">← Voltar ao site</Link><div className="admin-login-logo"><img src="/ad-lago-logo.svg" alt="AD Lago" /><small>PAINEL ADMINISTRATIVO</small></div><p className="admin-eyebrow">ACESSO DA EQUIPE</p><h1>Bem-vindo de volta.</h1><p className="admin-muted">Entre com o e-mail e a senha da sua conta autorizada.</p><label htmlFor="admin-email">E-mail</label><input id="admin-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /><label htmlFor="admin-password">Senha</label><input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /><button className="admin-primary" disabled={busy} type="submit">{busy ? "Entrando…" : "Entrar no painel"}<ArrowRight size={15} /></button>{error && <p className="admin-alert" role="alert">{error}</p>}</form></main>;

  if (!profile && error) return <main className="admin-shell admin-login-shell"><section className="admin-login-card"><Link className="admin-back" href="/">← Voltar ao site</Link><div className="admin-login-logo"><img src="/ad-lago-logo.svg" alt="AD Lago" /><small>PAINEL ADMINISTRATIVO</small></div><p className="admin-alert" role="alert">{error}</p><button className="admin-primary" onClick={() => void signOut()}>Sair da conta <LogOut size={15} /></button></section></main>;

  return <main className="admin-shell">
    <header className="admin-topbar"><Link className="admin-brand" href="/"><img src="/ad-lago-logo.svg" alt="AD Lago" /><span>PAINEL <i>ADMINISTRATIVO</i></span></Link><div className="admin-top-actions"><Link href="/" className="admin-site-link"><ArrowDownRight size={14} /> Ver site</Link><span className="admin-user"><CircleUserRound size={17} /><span>{profile?.display_name || session.email}<small>{profile?.role === "admin" ? "Administrador" : "Editor"}</small></span></span><button className="admin-icon-button" onClick={() => void signOut()} aria-label="Sair"><LogOut size={16} /></button></div></header>
    <div className="admin-frame"><aside className="admin-sidebar"><p className="admin-nav-label">ESPAÇO DE TRABALHO</p><nav>{views.map(item => { const Icon = item.icon; return <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => { setView(item.id); setEditing(null); setPreview(false); }}><Icon size={17} /><span>{item.label}</span>{item.id === "prayers" && profile?.role === "admin" && prayers.some(prayer => prayer.status === "unread") && <i className="admin-nav-badge" />}</button>; })}</nav><div className="admin-sidebar-bottom"><div className="admin-help-mark">AD</div><span><b>AD Lago</b><small>Ministério</small></span><Link href="/" aria-label="Abrir site"><ArrowRight size={14} /></Link></div></aside>

      <section className="admin-main">
        {notice && <div className="admin-notice" role="status"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="Fechar"><X size={14} /></button></div>}
        {error && <div className="admin-alert admin-alert-inline" role="alert">{error}<button onClick={() => setError("")} aria-label="Fechar"><X size={14} /></button></div>}

        {view === "overview" && <>
          <div className="admin-page-heading"><div><p className="admin-eyebrow">PAINEL AD LAGO</p><h1>Olá, {profile?.display_name || "equipe"}.</h1><p>Acompanhe o site e mantenha as informações da comunidade atualizadas.</p></div><button className="admin-primary admin-new-button" onClick={() => { setView("content"); newContent("event"); }}><Plus size={16} />Novo conteúdo</button></div>
          <div className="admin-stat-grid"><button onClick={() => { setFilter("event"); setView("content"); }}><span className="stat-icon"><CalendarDays size={17} /></span><strong>{items.filter(item => item.kind === "event").length}</strong><small>Eventos cadastrados</small><ArrowRight size={14} /></button><button onClick={() => { setFilter("sermon"); setView("content"); }}><span className="stat-icon"><PlayIcon /></span><strong>{items.filter(item => item.kind === "sermon").length}</strong><small>Mensagens publicadas</small><ArrowRight size={14} /></button><button onClick={() => setView(profile?.role === "admin" ? "prayers" : "content")}><span className="stat-icon"><HeartHandshake size={17} /></span><strong>{profile?.role === "admin" ? prayers.filter(prayer => prayer.status === "unread").length : items.filter(item => !item.published).length}</strong><small>{profile?.role === "admin" ? "Pedidos novos de oração" : "Rascunhos em revisão"}</small><ArrowRight size={14} /></button></div>
          <div className="admin-dashboard-grid"><section className="admin-card admin-recent"><div className="admin-card-heading"><div><h2>Atualizações recentes</h2><p>Últimos conteúdos editados pela equipe.</p></div><button className="admin-text-button" onClick={() => setView("content")}>Ver todos <ArrowRight size={13} /></button></div>{items.slice(0, 5).map(item => <article className="admin-recent-row" key={item.id}><span className={`kind-mark ${item.kind}`}><KindMark kind={item.kind} /></span><span className="admin-recent-info"><b>{item.title}</b><small>{kindNames[item.kind]} · {new Date(item.updated_at).toLocaleDateString("pt-BR")}</small></span><span className={`status-pill ${item.published ? "published" : "draft"}`}>{item.published ? "Publicado" : "Rascunho"}</span><button className="admin-icon-button" aria-label={`Editar ${item.title}`} onClick={() => { setEditing(item); setView("content"); setFilter(item.kind); void previewImage(item.image_path); }}><Pencil size={14} /></button></article>)}{!items.length && <div className="admin-empty"><Files size={22} /><b>Seu site está pronto para receber conteúdo.</b><span>Cadastre o primeiro evento, mensagem ou texto da página inicial.</span><button className="admin-secondary" onClick={() => { setView("content"); newContent("home"); }}>Começar agora <ArrowRight size={14} /></button></div>}</section>
          <aside className="admin-side-stack"><section className="admin-card admin-today"><p className="admin-eyebrow">ATALHOS</p><h2>O que você quer atualizar?</h2><button onClick={() => { setView("content"); newContent("home"); }}><span><Files size={15} /></span>Página inicial<ChevronRight size={14} /></button><button onClick={() => { setView("content"); newContent("event"); }}><span><CalendarDays size={15} /></span>Próximo evento<ChevronRight size={14} /></button><button onClick={() => { setView("content"); newContent("sermon"); }}><span><PlayIcon /></span>Nova mensagem<ChevronRight size={14} /></button><button onClick={() => { setView("content"); newContent("general"); }}><span><Settings2 size={15} /></span>Informações do site<ChevronRight size={14} /></button></section><section className="admin-card admin-permission-card"><ShieldCheck size={19} /><div><b>{profile?.role === "admin" ? "Acesso de administrador" : "Acesso de editor"}</b><p>{profile?.role === "admin" ? "Você pode gerenciar a equipe e os pedidos de oração." : profile?.can_publish ? "Você pode editar e publicar conteúdo." : "Você pode editar e salvar rascunhos."}</p></div></section></aside></div>
        </>}

        {view === "content" && <>
          {editing ? <>
            <div className="admin-breadcrumb"><button onClick={() => { setEditing(null); setPreview(false); }}>Conteúdo</button><ChevronRight size={13} /><span>{editing.id ? "Editar item" : "Novo item"}</span></div>
            <div className="admin-page-heading editor-page-heading"><div><p className="admin-eyebrow">{kindNames[editing.kind].toLocaleUpperCase("pt-BR")}</p><h1>{editing.id ? "Edite seu conteúdo." : "Vamos criar algo novo."}</h1><p>As alterações ficam em rascunho até que você publique.</p></div><span className={`status-pill ${editing.published ? "published" : "draft"}`}>{editing.published ? "Publicado" : "Rascunho"}</span></div>
            <div className="admin-editor-layout"><div className="admin-card admin-editor-form">
              <label className="admin-field">Tipo de conteúdo<select value={editing.kind} onChange={e => { const kind = e.target.value as Kind; setEditing(current => current ? { ...current, kind, body: { ...emptyBody[kind], ...current.body } } : current); }}><option value="home">Página inicial</option><option value="event">Evento</option><option value="sermon">Pregação</option><option value="general">Informações do site</option></select></label>
              <label className="admin-field">Título<input required value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} placeholder={editing.kind === "general" ? "Informações do site" : "Digite um título claro"} /></label>
              {editing.kind === "home" && <><label className="admin-field">Título principal<input value={editing.body.headline ?? ""} onChange={e => updateBody("headline", e.target.value)} placeholder="Um lugar para conhecer a Deus…" /></label><label className="admin-field">Texto de apresentação<textarea rows={3} value={editing.body.description ?? ""} onChange={e => updateBody("description", e.target.value)} placeholder="Apresente a comunidade em poucas palavras." /></label><label className="admin-field">Título da seção Quem somos<input value={editing.body.identity_title ?? ""} onChange={e => updateBody("identity_title", e.target.value)} placeholder="Uma igreja que ama Deus e pessoas" /></label><label className="admin-field">Texto da seção Quem somos<textarea rows={3} value={editing.body.identity_text ?? ""} onChange={e => updateBody("identity_text", e.target.value)} placeholder="Conte um pouco sobre a igreja." /></label></>}
              {editing.kind === "event" && <><label className="admin-field">Descrição<textarea rows={3} value={editing.body.description ?? ""} onChange={e => updateBody("description", e.target.value)} placeholder="O que as pessoas precisam saber sobre o evento?" /></label><div className="admin-fields-2"><label className="admin-field">Data<input type="date" value={editing.body.date ?? ""} onChange={e => updateBody("date", e.target.value)} /></label><label className="admin-field">Horário<input type="time" value={editing.body.time ?? ""} onChange={e => updateBody("time", e.target.value)} /></label></div><div className="admin-fields-2"><label className="admin-field">Local<input value={editing.body.location ?? ""} onChange={e => updateBody("location", e.target.value)} placeholder="Local do encontro" /></label><label className="admin-field">Categoria<input value={editing.body.category ?? ""} onChange={e => updateBody("category", e.target.value)} placeholder="Geral, ensino…" /></label></div><label className="admin-field">Link de inscrição<input type="url" value={editing.body.link ?? ""} onChange={e => updateBody("link", e.target.value)} placeholder="https://" /></label></>}
              {editing.kind === "sermon" && <><label className="admin-field">Descrição<textarea rows={3} value={editing.body.description ?? ""} onChange={e => updateBody("description", e.target.value)} placeholder="Resumo da mensagem" /></label><div className="admin-fields-2"><label className="admin-field">Pregador<input value={editing.body.speaker ?? ""} onChange={e => updateBody("speaker", e.target.value)} placeholder="Nome do pregador" /></label><label className="admin-field">Link do YouTube<input type="url" value={editing.body.link ?? ""} onChange={e => updateBody("link", e.target.value)} placeholder="https://youtube.com/..." /></label></div></>}
              {editing.kind === "general" && <><p className="admin-form-note">Esses dados aparecem nos contatos e nas informa??es dos cultos.</p><label className="admin-field">Endereço<input value={editing.body.address ?? ""} onChange={e => updateBody("address", e.target.value)} placeholder="Endereço da igreja" /></label><section className="admin-services-editor"><header><div><b>Horários de culto</b><small>Adicione, edite ou remova os encontros exibidos no site.</small></div><button type="button" className="admin-secondary" onClick={() => updateServices([...readServices(editing.body), { day: "", label: "", time: "", description: "" }])}><Plus size={14} />Adicionar culto</button></header>{readServices(editing.body).map((service, index) => <div className="admin-service-row" key={index}><label className="admin-field">Dia<input value={service.day} onChange={e => { const next = readServices(editing.body); next[index] = { ...service, day: e.target.value }; updateServices(next); }} placeholder="Ex.: Domingo" /></label><label className="admin-field">Período<input value={service.label} onChange={e => { const next = readServices(editing.body); next[index] = { ...service, label: e.target.value }; updateServices(next); }} placeholder="Ex.: Manhã" /></label><label className="admin-field">Horário<input value={service.time} onChange={e => { const next = readServices(editing.body); next[index] = { ...service, time: e.target.value }; updateServices(next); }} placeholder="Ex.: 10h" /></label><label className="admin-field">Descrição<input value={service.description} onChange={e => { const next = readServices(editing.body); next[index] = { ...service, description: e.target.value }; updateServices(next); }} placeholder="Ex.: Culto de celebração" /></label><button type="button" className="admin-icon-button danger" aria-label={"Excluir culto " + service.day} onClick={() => updateServices(readServices(editing.body).filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></button></div>)}</section><label className="admin-field">Instagram<input type="url" value={editing.body.instagram ?? ""} onChange={e => updateBody("instagram", e.target.value)} placeholder="https://instagram.com/..." /></label><label className="admin-field">YouTube<input type="url" value={editing.body.youtube ?? ""} onChange={e => updateBody("youtube", e.target.value)} placeholder="https://youtube.com/@..." /></label><div className="admin-fields-2"><label className="admin-field">WhatsApp<input value={editing.body.whatsapp ?? ""} onChange={e => updateBody("whatsapp", e.target.value)} placeholder="N?mero com DDI e DDD" /></label><label className="admin-field">Google Maps<input type="url" value={editing.body.maps ?? ""} onChange={e => updateBody("maps", e.target.value)} placeholder="https://maps.google.com/..." /></label></div></>}
              {editing.kind !== "general" && <div className="admin-image-field"><label className="admin-field">Imagem de capa <span className="admin-field-subtitle">JPG, PNG ou WebP · até 5 MB</span><span className="admin-upload-control"><Upload size={16} /> Escolher imagem do computador<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void uploadImage(e.target.files?.[0])} /></span></label>{signedImage && <img className="admin-image-preview" src={signedImage} alt="Prévia da imagem selecionada" />}</div>}
              <div className="admin-editor-footer"><button className="admin-secondary" onClick={() => { void previewImage(editing.image_path); setPreview(true); }}><Eye size={15} />Pré-visualizar</button><span /><button className="admin-secondary" disabled={busy} onClick={() => void saveContent(false)}><Save size={15} />Salvar rascunho</button><button className="admin-primary" disabled={busy || (profile?.role === "editor" && !profile.can_publish)} onClick={() => void saveContent(true)}>{busy ? "Salvando…" : editing.published ? "Salvar e publicar" : "Publicar"}<ArrowRight size={15} /></button></div>
              {profile?.role === "editor" && !profile.can_publish && <p className="admin-form-note">Seu administrador precisa liberar a permissão de publicação.</p>}
            </div><aside className="admin-editor-side"><section className="admin-card"><p className="admin-eyebrow">STATUS DE PUBLICAÇÃO</p><span className={`status-pill ${editing.published ? "published" : "draft"}`}>{editing.published ? "No ar no site" : "Privado · Rascunho"}</span><p>Somente conteúdos publicados ficam visíveis para visitantes.</p></section><section className="admin-card admin-image-tip"><ImagePlus size={18} /><b>Uma boa imagem ajuda a contar a história.</b><span>Use uma foto clara em JPG, PNG ou WebP. O limite é 5 MB.</span></section></aside></div>
            {preview && <div className="admin-preview-backdrop" role="dialog" aria-modal="true" aria-label="Pré-visualização do conteúdo"><div className="admin-preview-window"><header><span><Eye size={15} />Prévia de visitante</span><div><button className={previewMode === "desktop" ? "selected" : ""} onClick={() => setPreviewMode("desktop")} aria-label="Prévia desktop"><Monitor size={15} /></button><button className={previewMode === "mobile" ? "selected" : ""} onClick={() => setPreviewMode("mobile")} aria-label="Prévia mobile"><Smartphone size={15} /></button><button onClick={() => setPreview(false)} aria-label="Fechar prévia"><X size={17} /></button></div></header><div className={`admin-preview-viewport ${previewMode}`}><div className="admin-preview-site"><span className="admin-preview-brand">AD LAGO <small>MINISTÉRIO</small></span><p className="admin-eyebrow">{kindNames[editing.kind].toLocaleUpperCase("pt-BR")}</p><h2>{editing.kind === "home" ? editing.body.headline || editing.title || "Um lugar para conhecer a Deus" : editing.title || "Seu título aparecerá aqui"}</h2><p>{editing.body.description || "O texto e as informações cadastradas aparecerão nesta prévia."}</p>{signedImage && <img src={signedImage} alt="Imagem de capa" />}</div></div><footer><span>{editing.published ? "As alterações publicadas já estão visíveis." : "Esta prévia é privada e não foi publicada."}</span><button className="admin-secondary" onClick={() => setPreview(false)}>Voltar para edição</button><button className="admin-primary" disabled={profile?.role === "editor" && !profile.can_publish} onClick={() => { setPreview(false); void saveContent(true); }}>Publicar <ArrowRight size={14} /></button></footer></div></div>}
          </> : <>
            <div className="admin-page-heading"><div><p className="admin-eyebrow">EDITORIAL</p><h1>Conteúdo do site</h1><p>Atualize os textos, eventos, mensagens e informações da comunidade.</p></div><button className="admin-primary admin-new-button" onClick={() => newContent("event")}><Plus size={16} />Novo conteúdo</button></div>
            <div className="admin-content-toolbar"><div className="admin-filter-tabs">{(["all", ...Object.keys(kindNames)] as ("all" | Kind)[]).map(value => <button key={value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>{value === "all" ? "Tudo" : kindNames[value]}</button>)}</div><label className="admin-search"><Search size={15} /><input placeholder="Buscar por título" value={searchTerm} onChange={e => setSearchTerm(e.target.value)} /></label></div>
            <div className="admin-content-grid">{filteredItems.map(item => <article className="admin-content-card" key={item.id}><button className="admin-content-cover" onClick={() => { setEditing(item); setPreview(false); void previewImage(item.image_path); }} aria-label={`Editar ${item.title}`}>{item.image_path && imageUrls[item.id] ? <img src={imageUrls[item.id]} alt="" /> : <span className={`cover-placeholder ${item.kind}`}><KindMark kind={item.kind} /></span>}<span className={`status-pill ${item.published ? "published" : "draft"}`}>{item.published ? "Publicado" : "Rascunho"}</span></button><div className="admin-content-card-info"><span className="admin-card-kicker">{kindNames[item.kind]}</span><h2>{item.title}</h2><p>{item.body.description || "Sem descrição."}</p><div className="admin-content-card-meta"><small>Atualizado {new Date(item.updated_at).toLocaleDateString("pt-BR")}</small><div><button className="admin-icon-button" aria-label={`Editar ${item.title}`} onClick={() => { setEditing(item); setPreview(false); void previewImage(item.image_path); }}><Pencil size={14} /></button><button className="admin-icon-button" aria-label={item.published ? "Despublicar" : "Publicar"} onClick={() => void togglePublish(item)}>{item.published ? <Eye size={14} /> : <EyeOffIcon />}</button>{profile?.role === "admin" && <button className="admin-icon-button danger" aria-label={`Excluir ${item.title}`} onClick={() => void deleteContent(item)}><Trash2 size={14} /></button>}</div></div></div></article>)}{!filteredItems.length && <div className="admin-empty admin-empty-wide"><Files size={25} /><b>{items.length ? "Nenhum resultado para esse filtro." : "Ainda não há conteúdo por aqui."}</b><span>Cadastre um evento, uma pregação, as informações do site ou atualize a página inicial.</span><button className="admin-primary" onClick={() => newContent(filter === "all" ? "event" : filter)}><Plus size={15} />Criar conteúdo</button></div>}</div>
          </>}
        </>}

        {view === "prayers" && <><div className="admin-page-heading"><div><p className="admin-eyebrow">CUIDADO PASTORAL</p><h1>Pedidos de oração</h1><p>Mensagens privadas enviadas pela comunidade.</p></div><span className="admin-private-badge"><ShieldCheck size={14} />Acesso restrito</span></div>{profile?.role !== "admin" ? <div className="admin-card admin-restricted"><ShieldCheck size={24} /><h2>Área reservada a administradores</h2><p>Para preservar a confidencialidade dos pedidos, apenas administradores podem consultar esta lista.</p></div> : <><div className="admin-prayer-summary"><div><b>{prayers.length}</b><span>Total recebido</span></div><div><b>{prayers.filter(item => item.status === "unread").length}</b><span>Novos pedidos</span></div><div><b>{prayers.filter(item => item.status === "attended").length}</b><span>Atendidos</span></div></div><div className="admin-content-toolbar"><div className="admin-filter-tabs">{(["all", "unread", "read", "attended"] as const).map(value => <button key={value} className={prayerFilter === value ? "selected" : ""} onClick={() => setPrayerFilter(value)}>{({ all: "Todos", unread: "Não lidos", read: "Lidos", attended: "Atendidos" })[value]}</button>)}</div></div><div className="admin-prayer-list">{filteredPrayers.map(prayer => <article className="admin-prayer-card" key={prayer.id}><div className="prayer-card-top"><span className={`prayer-status-dot ${prayer.status}`} /> <span>{({ unread: "Novo pedido", read: "Lido", attended: "Atendido" })[prayer.status]}</span><time>{new Date(prayer.created_at).toLocaleString("pt-BR")}</time><button className="admin-icon-button danger" aria-label="Excluir pedido" onClick={() => void deletePrayer(prayer)}><Trash2 size={14} /></button></div><h2>{prayer.name || "Pedido sem nome"}{prayer.confidential && <span className="confidential-label"><ShieldCheck size={12} />Confidencial</span>}</h2><p>{prayer.message}</p><label className="admin-prayer-status">Atualizar status<select value={prayer.status} onChange={e => void changePrayerStatus(prayer, e.target.value as Prayer["status"])}><option value="unread">Não lido</option><option value="read">Lido</option><option value="attended">Atendido</option></select></label></article>)}{!filteredPrayers.length && <div className="admin-empty admin-empty-wide"><HeartHandshake size={24} /><b>Nenhum pedido nesta lista.</b><span>Os novos pedidos enviados pelo site aparecerão aqui.</span></div>}</div></>}</>}

        {view === "team" && <><div className="admin-page-heading"><div><p className="admin-eyebrow">ACESSO E PERMISSÕES</p><h1>Equipe AD Lago</h1><p>Convide pessoas e escolha o nível de acesso para cada conta.</p></div><button className="admin-primary admin-new-button" onClick={() => setInviteOpen(true)}><Plus size={16} />Convidar pessoa</button></div><div className="admin-role-guide"><div><ShieldCheck size={18} /><span><b>Administrador</b><small>Equipe, conteúdo, configurações e pedidos de oração.</small></span></div><div><Pencil size={18} /><span><b>Editor</b><small>Conteúdo e rascunhos. A publicação pode ser liberada por um administrador.</small></span></div></div><div className="admin-card admin-team-list"><div className="admin-card-heading"><div><h2>Pessoas com acesso</h2><p>{team.length} contas na equipe</p></div><button className="admin-text-button" onClick={() => void loadTeam()}>Atualizar <ArrowRight size={13} /></button></div>{team.map(member => <article className="admin-team-row" key={member.id}><span className="team-avatar">{(member.profile.display_name || member.email || "A").slice(0,1).toLocaleUpperCase("pt-BR")}</span><span className="team-person"><b>{member.profile.display_name || "Sem nome"}</b><small>{member.email}</small></span><span className={`status-pill ${member.confirmed_at ? "published" : "draft"}`}>{member.confirmed_at ? "Ativo" : "Convite pendente"}</span><select aria-label={`Perfil de ${member.email}`} value={member.profile.role} onChange={e => void updateTeamMember(member, { role: e.target.value as Role })}><option value="admin">Administrador</option><option value="editor">Editor</option></select><label className="admin-publish-permission"><input type="checkbox" checked={member.profile.role === "admin" || member.profile.can_publish} disabled={member.profile.role === "admin"} onChange={e => void updateTeamMember(member, { can_publish: e.target.checked })} />Pode publicar</label><button className="admin-icon-button danger" aria-label={`Remover ${member.email}`} onClick={() => void removeTeamMember(member)}><Trash2 size={14} /></button></article>)}{busy && <p className="admin-loading-label">Carregando equipe…</p>}{!team.length && !busy && <div className="admin-empty"><UsersRound size={22} /><b>Nenhuma outra conta carregada.</b><span>Convide a primeira pessoa para ajudar na atualização do site.</span></div>}</div><p className="admin-form-note team-note"><ShieldCheck size={14} />Não existe cadastro público. Convites são enviados por e-mail e permissões são verificadas no servidor.</p>{inviteOpen && <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="invite-title"><form className="admin-modal" onSubmit={inviteUser}><header><div><p className="admin-eyebrow">NOVA CONTA</p><h2 id="invite-title">Convide alguém da equipe.</h2></div><button type="button" className="admin-icon-button" onClick={() => setInviteOpen(false)} aria-label="Fechar"><X size={17} /></button></header><label className="admin-field">Nome<input required minLength={2} maxLength={100} value={inviteName} onChange={e => setInviteName(e.target.value)} placeholder="Nome da pessoa" /></label><label className="admin-field">E-mail<input required type="email" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="pessoa@exemplo.com" /></label><label className="admin-field">Perfil<select value={inviteRole} onChange={e => setInviteRole(e.target.value as Role)}><option value="editor">Editor</option><option value="admin">Administrador</option></select></label>{inviteRole === "editor" && <label className="admin-publish-permission"><input type="checkbox" checked={inviteCanPublish} onChange={e => setInviteCanPublish(e.target.checked)} />Liberar publicação de conteúdo</label>}<p className="admin-form-note"><Send size={14} />A pessoa receberá um convite pelo sistema de e-mail do Supabase.</p><footer><button type="button" className="admin-secondary" onClick={() => setInviteOpen(false)}>Cancelar</button><button className="admin-primary" disabled={busy}>{busy ? "Enviando…" : "Enviar convite"}<ArrowRight size={14} /></button></footer></form></div>}</>}
      </section></div>
  </main>;
}

function PlayIcon() { return <span className="play-icon-small">▶</span>; }
function EyeOffIcon() { return <span className="eye-off-icon">◌</span>; }
function KindMark({ kind }: { kind: Kind }) { return kind === "event" ? <CalendarDays size={17} /> : kind === "sermon" ? <PlayIcon /> : kind === "general" ? <Settings2 size={17} /> : <Files size={17} />; }
