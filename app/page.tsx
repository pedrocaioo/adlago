"use client";

import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Heart, MapPin, Menu, Play, X } from "lucide-react";
import { createClient } from "@supabase/supabase-js";

type PublishedContent = { id: string; kind: string; title: string; body: Record<string, string>; image_path: string | null; image_url?: string | null };
type ServiceSchedule = { day: string; label?: string; time: string; description: string };
const defaultServices: ServiceSchedule[] = [
  { day: "DOMINGO", label: "MANHÃ", time: "10h", description: "Culto de celebração" },
  { day: "DOMINGO", label: "NOITE", time: "18h", description: "Culto de celebração" },
  { day: "SEGUNDA-FEIRA", time: "19h", description: "Encontro de oração" },
  { day: "QUINTA-FEIRA", time: "19h15", description: "Culto de ensino" },
];
const instagramUrl = "https://www.instagram.com/adlagofortaleza/";
const youtubeUrl = "https://youtube.com/@adlagooficial";
const mapsUrl = "https://maps.google.com/?q=Rua+C%C3%B4nego+Braveza,+1179,+Fortaleza";

function Logo({ footer = false }: { footer?: boolean }) {
  return <a href="#inicio" className={`brand ${footer ? "brand-footer" : ""}`} aria-label="AD Lago, início"><img src="/ad-lago-logo.svg" alt="AD Lago" /><small>MINISTÉRIO</small></a>;
}

export default function Home() {
  const [published, setPublished] = useState<PublishedContent[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [prayerOpen, setPrayerOpen] = useState(false);
  const [prayerSent, setPrayerSent] = useState(false);
  const [prayer, setPrayer] = useState("");
  const [confidential, setConfidential] = useState(false);
  const [prayerError, setPrayerError] = useState("");
  const [prayerLoading, setPrayerLoading] = useState(false);
  const month = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(new Date());

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    const client = createClient(url, key, { auth: { persistSession: false } });
    let active = true;
    let rows: PublishedContent[] = [];
    const refreshImages = async () => {
      const freshRows = await Promise.all(rows.map(async row => {
        if (!row.image_path) return { ...row, image_url: null };
        const { data: signed } = await client.storage.from("site-media").createSignedUrl(row.image_path, 3600);
        return { ...row, image_url: signed?.signedUrl ?? null };
      }));
      if (active) setPublished(freshRows);
    };
    client.from("content").select("id,kind,title,body,image_path").eq("published", true).order("created_at", { ascending: false }).then(({ data }) => {
      rows = data ?? [];
      if (active) setPublished(rows.map(row => ({ ...row, image_url: null })));
      void refreshImages();
    });
    const refreshTimer = window.setInterval(() => void refreshImages(), 45 * 60 * 1000);
    return () => { active = false; window.clearInterval(refreshTimer); };
  }, []);

  async function sendPrayer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!prayer.trim() || prayerLoading) return;
    setPrayerLoading(true); setPrayerError("");
    try {
      const website = String(new FormData(e.currentTarget).get("website") ?? "");
      const response = await fetch("/api/prayer-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: prayer, confidential, website }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível enviar agora.");
      setPrayerSent(true); setPrayer("");
    } catch (error) {
      setPrayerError(error instanceof Error ? error.message : "Não foi possível enviar agora.");
    } finally { setPrayerLoading(false); }
  }

  const events = published.filter(item => item.kind === "event");
  const sermons = published.filter(item => item.kind === "sermon");
  const homeContent = published.find(item => item.kind === "home");
  const siteInfo = published.find(item => item.kind === "general")?.body ?? {};
  const currentInstagram = siteInfo.instagram || instagramUrl;
  const currentYoutube = siteInfo.youtube || youtubeUrl;
  const currentMaps = siteInfo.maps || mapsUrl;
  const address = siteInfo.address || "Rua Cônego Braveza, 1179";
  let services = defaultServices;
  try {
    const savedServices = JSON.parse(siteInfo.services || "null");
    if (Array.isArray(savedServices)) services = savedServices.map(service => ({ day: String(service.day ?? "").toLocaleUpperCase("pt-BR"), label: String(service.label ?? "").toLocaleUpperCase("pt-BR"), time: String(service.time ?? ""), description: String(service.description ?? "") }));
    else services = defaultServices.map((service, index) => ({ ...service, time: [siteInfo.sunday_morning, siteInfo.sunday_evening, siteInfo.monday, siteInfo.thursday][index] || service.time }));
  } catch {
    services = defaultServices.map((service, index) => ({ ...service, time: [siteInfo.sunday_morning, siteInfo.sunday_evening, siteInfo.monday, siteInfo.thursday][index] || service.time }));
  }
  const headline = homeContent?.body.headline || homeContent?.title;
  const heroDescription = homeContent?.body.description || "Seja bem-vindo à nossa casa. Uma comunidade acolhedora onde a fé se expressa através do amor, propósito e serviço.";

  return <main>
    <section className="hero" id="inicio">
      <header className="nav wrap">
        <Logo />
        <nav className={menuOpen ? "nav-links open" : "nav-links"} aria-label="Navegação principal">{[["Início","inicio"],["Quem somos","quem-somos"],["Agenda","eventos"],["Mensagens","mensagens"],["Oração","oracao"],["Contato","contato"]].map(([label,id]) => <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)}>{label}</a>)}</nav>
        <div className="nav-actions"><a className="live-pill" href={youtubeUrl} target="_blank" rel="noreferrer"><span className="live-dot"><Play size={8} fill="currentColor" /></span>Ao Vivo</a><button className="menu-toggle" aria-label={menuOpen ? "Fechar menu" : "Abrir menu"} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={18} /> : <Menu size={17} />}</button></div>
      </header>
      <div className="hero-content">
        <p className="hero-kicker"><i /> ASSEMBLEIA DE DEUS</p>
        <h1>{headline || <>Um lugar para <em>conhecer<span className="mobile-line-break" /> a Deus</em>, viver em<span className="mobile-line-break" /> comunidade e<span className="mobile-line-break" /> <strong>transformar vidas.</strong></>}</h1>
        <p className="hero-description">{heroDescription}</p>
        <div className="hero-actions"><a className="button button-light" href="#cultos">Nossos cultos <ArrowRight size={14} /></a><a className="button button-outline" href={currentMaps} target="_blank" rel="noreferrer"><MapPin size={14} />Como chegar</a></div>
      </div>
      <div className="quick-info wrap" id="cultos" aria-label="Horários dos cultos">{services.map((service, index) => <a className="service-card" key={index} href={currentMaps} target="_blank" rel="noreferrer"><span className="service-day">{service.day}{service.label && <small>{service.label}</small>}</span><b>{service.time}</b><small>{service.description}</small></a>)}</div>
      <div className="quick-info-secondary wrap">
        <a href={currentMaps} target="_blank" rel="noreferrer"><span className="quick-label">ENDEREÇO</span><b>{address}</b><small>Ver no mapa <ArrowRight size={10} /></small></a>
        <a href={currentInstagram} target="_blank" rel="noreferrer"><span className="quick-label">NOSSA COMUNIDADE</span><b>AD Lago · Fortaleza, CE</b><small>Acompanhe no Instagram <ArrowRight size={10} /></small></a>
      </div>
    </section>

    <section className="about content-wrap" id="quem-somos">
      <div className="section-heading"><p className="eyebrow"><span>01 / QUEM SOMOS</span></p><span className="heading-aside">Compromisso com a Palavra</span></div>
      <article className="identity-card"><h2>{homeContent?.body.identity_title || "Uma igreja vibrante, fundamentada nas Escrituras e dedicada a amar pessoas."}</h2><p>{homeContent?.body.identity_text || <>A <b>AD Lago</b> é uma família de fé que celebra a graça de Jesus. Buscamos ser refúgio, comunhão e luz relevante para cada geração e família.</>}</p><blockquote>“Porque para Deus nada é impossível.”<small>LUCAS 1:37</small></blockquote></article>
    </section>

    <section className="events content-wrap" id="eventos">
      <div className="section-heading"><p className="eyebrow"><span>02 / AGENDA</span></p><span className="heading-aside">{month}</span></div>
      <div className="section-title-row"><h2>Eventos</h2><span className="section-rule" /></div>
      <div className="event-list">{events.length ? events.map((event, index) => { const date = eventDateParts(event.body.date); return <article className={`event-row ${index === 2 ? "event-highlight" : ""}`} key={event.id}>{event.image_url && <div className="event-cover"><img src={event.image_url} alt={`Imagem de ${event.title}`} loading="lazy" /></div>}<div className="event-date"><strong>{event.body.day || date.day || "—"}</strong><span>{event.body.month || date.month || "DATA"}</span></div><div className="event-details"><span className="event-meta">{formatTime(event.body.time) || "Horário a confirmar"} <i /> {event.body.location || "AD Lago"}</span><h3>{event.title}</h3>{event.body.description && <p>{event.body.description}</p>}</div><span className="event-category">{event.body.category || "Evento"}</span>{event.body.link && <a className="event-link" href={event.body.link} target="_blank" rel="noreferrer" aria-label={`Mais informações: ${event.title}`}><ArrowRight size={14} /></a>}</article>; }) : <article className="event-row event-empty"><CalendarDays size={18} /><div className="event-details"><span className="event-meta">AGENDA AD LAGO</span><h3>Novos encontros serão anunciados em breve</h3></div></article>}</div>
    </section>

    <section className="messages content-wrap" id="mensagens">
      <div className="section-heading"><p className="eyebrow"><span>03 / PALAVRA</span></p><a className="heading-aside" href={currentYoutube} target="_blank" rel="noreferrer">Culto e mensagens <ArrowRight size={11} /></a></div>
      <div className="section-title-row"><h2>Última Mensagem Ministrada</h2></div>
      <div className="sermon-list">{sermons.length ? sermons.map(sermon => <article className="sermon-card" key={sermon.id}><a className="sermon-image" href={sermon.body.link || currentYoutube} target="_blank" rel="noreferrer" style={sermon.image_url ? { backgroundImage: `linear-gradient(0deg,rgba(0,0,0,.58),transparent 70%),url('${sermon.image_url}')` } : undefined}><span className="sermon-play"><Play fill="currentColor" size={20} /></span><span className="sermon-series">MENSAGEM AD LAGO</span></a><div className="sermon-info"><div><h3>{sermon.title}</h3><p>{sermon.body.description || "Uma mensagem para edificar sua semana."}</p></div><a href={sermon.body.link || currentYoutube} target="_blank" rel="noreferrer">Assistir <ArrowRight size={14} /></a></div></article>) : <article className="sermon-card"><a className="sermon-image sermon-placeholder" href={currentYoutube} target="_blank" rel="noreferrer"><span className="sermon-play"><Play fill="currentColor" size={20} /></span><span className="sermon-series">CANAL OFICIAL · AD LAGO</span></a><div className="sermon-info"><div><h3>Acompanhe as mensagens da AD Lago</h3><p>Palavra e esperança para sua semana.</p></div><a href={currentYoutube} target="_blank" rel="noreferrer">Assistir <ArrowRight size={14} /></a></div></article>}</div>
    </section>

    <section className="connection content-wrap" id="oracao">
      <article className="prayer-card"><p className="prayer-kicker"><i /> INTERCESSÃO &amp; CUIDADO <Heart size={13} /></p><h2>Podemos orar por você hoje?</h2><p>Nossa equipe pastoral e círculo de intercessão recebem seu pedido com confidencialidade e amor fraternal.</p>{prayerSent ? <div className="form-success" role="status"><Heart size={16} /> Obrigado por compartilhar. Estamos com você em oração.</div> : !prayerOpen ? <button className="prayer-open" onClick={() => setPrayerOpen(true)}><Heart size={14} />Enviar Pedido de Oração</button> : <form className="prayer-form" onSubmit={sendPrayer}><label className="sr-only" htmlFor="website">Deixe este campo vazio</label><input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1 }} /><label className="sr-only" htmlFor="prayer">Seu pedido de oração</label><textarea id="prayer" required maxLength={5000} value={prayer} onChange={e => setPrayer(e.target.value)} placeholder="Escreva seu pedido de oração..." rows={3} /><label className="check-row"><input type="checkbox" checked={confidential} onChange={e => setConfidential(e.target.checked)} /> Manter meu pedido confidencial</label>{prayerError && <p className="form-error" role="alert">{prayerError}</p>}<div className="prayer-form-actions"><button className="prayer-open" disabled={prayerLoading} type="submit">{prayerLoading ? "Enviando…" : "Enviar pedido"} <ArrowRight size={14} /></button><button className="prayer-cancel" type="button" onClick={() => { setPrayerOpen(false); setPrayerError(""); }}>Cancelar</button></div></form>}</article>
      <a className="contact-card" href={siteInfo.whatsapp ? `https://wa.me/${siteInfo.whatsapp.replace(/\D/g, "")}` : currentInstagram} target="_blank" rel="noreferrer"><span className="contact-icon">◎</span><span><b>Precisa conversar?</b><small>Canal direto com nossa equipe</small></span><strong>Falar agora <ArrowRight size={12} /></strong></a>
    </section>

    <footer id="contato"><div className="footer-main wrap"><div className="footer-brand"><Logo footer /><p>“Porque para Deus nada é impossível.”</p><span className="footer-verse">LUCAS 1:37</span><div className="social-links"><a href={currentYoutube} aria-label="YouTube AD Lago" target="_blank" rel="noreferrer"><Play size={12} fill="currentColor" /></a><a href={currentInstagram} aria-label="Instagram AD Lago" target="_blank" rel="noreferrer">◎</a><a href={currentInstagram} aria-label="Fale com a equipe" target="_blank" rel="noreferrer">f</a><a href={currentYoutube} aria-label="Canal AD Lago" target="_blank" rel="noreferrer">◉</a></div></div><div className="footer-address" id="cultos-info"><span>{address} — Fortaleza</span><span>Cultos: {services.map(service => `${service.day} ${service.label ? service.label + ` ` : ``}${service.time}`).join(` \u00b7 `)}</span><a href={currentMaps} target="_blank" rel="noreferrer">Como chegar <ArrowRight size={12} /></a></div></div><div className="footer-bottom wrap"><span>© 2026 Assembleia de Deus AD Lago. Todos os direitos reservados.</span></div></footer>
  </main>;
}

function eventDateParts(value?: string) {
  if (!value) return { day: "", month: "" };
  const parsed = new Date(`${value}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? { day: "", month: "" } : { day: new Intl.DateTimeFormat("pt-BR", { day: "2-digit" }).format(parsed), month: new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(parsed).replace(".", "").toLocaleUpperCase("pt-BR") };
}

function formatTime(value?: string) {
  if (!value) return "";
  const match = value.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${Number(match[1])}h${match[2]}` : value;
}
