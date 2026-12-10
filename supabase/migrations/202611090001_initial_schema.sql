-- Run in the Supabase SQL editor. Create the first administrator from a trusted
-- Supabase Auth account using the documented SQL below; public sign-up is disabled.
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'editor' check (role in ('admin', 'editor')),
  can_publish boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid())
$$;
create or replace function public.can_edit_content()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and (p.role = 'admin' or p.role = 'editor'))
$$;
create or replace function public.can_publish_content()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and (p.role = 'admin' or (p.role = 'editor' and p.can_publish)))
$$;

create table public.content (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('home', 'event', 'sermon', 'general')),
  title text not null,
  body jsonb not null default '{}'::jsonb,
  image_path text,
  published boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index content_public_kind_idx on public.content(kind, published, created_at desc);

create table public.prayer_requests (
  id uuid primary key default gen_random_uuid(),
  name text,
  message text not null check (char_length(message) between 2 and 5000),
  confidential boolean not null default false,
  status text not null default 'unread' check (status in ('unread', 'read', 'attended')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.content enable row level security;
alter table public.prayer_requests enable row level security;

create policy "users read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()) or public.current_user_role() = 'admin');
create policy "admins manage profiles" on public.profiles for all to authenticated using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
create policy "visitors read published content" on public.content for select to anon, authenticated using (published or public.can_edit_content());
create policy "editors create content drafts" on public.content for insert to authenticated with check (public.can_edit_content() and (not published or public.can_publish_content()));
create policy "editors update content" on public.content for update to authenticated using (public.can_edit_content()) with check (public.can_edit_content() and (not published or public.can_publish_content()));
create policy "admins delete content" on public.content for delete to authenticated using (public.current_user_role() = 'admin');
create policy "visitors submit prayer requests" on public.prayer_requests for insert to anon, authenticated with check (status = 'unread' and char_length(message) between 2 and 5000);
create policy "staff read prayer requests" on public.prayer_requests for select to authenticated using (public.current_user_role() = 'admin');
create policy "staff update prayer requests" on public.prayer_requests for update to authenticated using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
create policy "admins delete prayer requests" on public.prayer_requests for delete to authenticated using (public.current_user_role() = 'admin');

revoke all on public.profiles, public.content, public.prayer_requests from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.content to authenticated;
grant select, insert on public.content to anon;
grant select, insert, update, delete on public.prayer_requests to authenticated;
grant insert on public.prayer_requests to anon;

-- Draft images stay private. Anonymous reads are allowed only when an image path
-- is referenced by published content.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];
create policy "read published media or staff media" on storage.objects for select to anon, authenticated using (
  bucket_id = 'site-media' and (
    public.can_edit_content() or exists (
      select 1 from public.content c where c.published and c.image_path = storage.objects.name
    )
  )
);
create policy "staff uploads media" on storage.objects for insert to authenticated with check (bucket_id = 'site-media' and public.can_edit_content());
create policy "staff updates media" on storage.objects for update to authenticated using (bucket_id = 'site-media' and public.can_edit_content()) with check (bucket_id = 'site-media' and public.can_edit_content());
create policy "admins delete media" on storage.objects for delete to authenticated using (bucket_id = 'site-media' and public.current_user_role() = 'admin');
