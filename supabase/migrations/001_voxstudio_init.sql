-- =============================================================================
-- VOXSTUDIO — SAFE IDEMPOTENT SUPABASE MIGRATION (v1.0)
-- =============================================================================
-- Prinsip Safe Migration:
-- 1. Menggunakan CREATE TABLE IF NOT EXISTS & ADD COLUMN IF NOT EXISTS.
-- 2. DILARANG menghapus tabel atau data pengguna eksisting (tanpa DROP/TRUNCATE).
-- 3. Row Level Security (RLS) aktif pada semua tabel dengan optimasi (select auth.uid()).
-- =============================================================================

create extension if not exists "pgcrypto";

-- Helper trigger function untuk memperbarui kolom updated_at otomatis
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. Tabel user_provider_keys (BYOK API Key terenkripsi AES-256-GCM)
-- -----------------------------------------------------------------------------
create table if not exists public.user_provider_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  encrypted_key text not null,
  iv text not null,
  auth_tag text not null,
  key_hint text not null,
  plan_tier text,
  is_valid boolean not null default false,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_provider_keys add column if not exists plan_tier text;
alter table public.user_provider_keys add column if not exists is_valid boolean not null default false;
alter table public.user_provider_keys add column if not exists last_checked_at timestamptz;
alter table public.user_provider_keys add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_user_provider_keys_user_provider
  on public.user_provider_keys (user_id, provider);

drop trigger if exists trg_user_provider_keys_updated_at on public.user_provider_keys;
create trigger trg_user_provider_keys_updated_at
  before update on public.user_provider_keys
  for each row execute function public.set_updated_at();

alter table public.user_provider_keys enable row level security;

drop policy if exists "user_provider_keys_select_own" on public.user_provider_keys;
create policy "user_provider_keys_select_own" on public.user_provider_keys
  for select using ((select auth.uid()) = user_id);

drop policy if exists "user_provider_keys_insert_own" on public.user_provider_keys;
create policy "user_provider_keys_insert_own" on public.user_provider_keys
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "user_provider_keys_update_own" on public.user_provider_keys;
create policy "user_provider_keys_update_own" on public.user_provider_keys
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_provider_keys_delete_own" on public.user_provider_keys;
create policy "user_provider_keys_delete_own" on public.user_provider_keys
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 2. Tabel favorite_voices (Shortlist Suara Favorit)
-- -----------------------------------------------------------------------------
create table if not exists public.favorite_voices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  voice_id text not null,
  voice_name text not null,
  preview_url text,
  labels_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.favorite_voices add column if not exists preview_url text;
alter table public.favorite_voices add column if not exists labels_json jsonb not null default '{}'::jsonb;

create unique index if not exists idx_favorite_voices_unique
  on public.favorite_voices (user_id, provider, voice_id);

create index if not exists idx_favorite_voices_user
  on public.favorite_voices (user_id, created_at desc);

alter table public.favorite_voices enable row level security;

drop policy if exists "favorite_voices_select_own" on public.favorite_voices;
create policy "favorite_voices_select_own" on public.favorite_voices
  for select using ((select auth.uid()) = user_id);

drop policy if exists "favorite_voices_insert_own" on public.favorite_voices;
create policy "favorite_voices_insert_own" on public.favorite_voices
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "favorite_voices_update_own" on public.favorite_voices;
create policy "favorite_voices_update_own" on public.favorite_voices
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "favorite_voices_delete_own" on public.favorite_voices;
create policy "favorite_voices_delete_own" on public.favorite_voices
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 3. Tabel series (Grup Seri / Series Cast)
-- -----------------------------------------------------------------------------
create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  default_provider text not null default 'elevenlabs',
  default_model_id text default 'eleven_v4',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.series add column if not exists description text;
alter table public.series add column if not exists default_provider text not null default 'elevenlabs';
alter table public.series add column if not exists default_model_id text default 'eleven_v4';
alter table public.series add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_series_user_created
  on public.series (user_id, created_at desc);

drop trigger if exists trg_series_updated_at on public.series;
create trigger trg_series_updated_at
  before update on public.series
  for each row execute function public.set_updated_at();

alter table public.series enable row level security;

drop policy if exists "series_select_own" on public.series;
create policy "series_select_own" on public.series
  for select using ((select auth.uid()) = user_id);

drop policy if exists "series_insert_own" on public.series;
create policy "series_insert_own" on public.series
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "series_update_own" on public.series;
create policy "series_update_own" on public.series
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "series_delete_own" on public.series;
create policy "series_delete_own" on public.series
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 4. Tabel series_characters (Casting Tokoh per Seri)
-- -----------------------------------------------------------------------------
create table if not exists public.series_characters (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  character_name text not null,
  is_narrator boolean not null default false,
  color_hex text not null default '#111827',
  provider text not null default 'elevenlabs',
  voice_id text not null,
  voice_name text not null,
  model_id text not null default 'eleven_v4',
  voice_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.series_characters add column if not exists is_narrator boolean not null default false;
alter table public.series_characters add column if not exists color_hex text not null default '#111827';
alter table public.series_characters add column if not exists provider text not null default 'elevenlabs';
alter table public.series_characters add column if not exists model_id text not null default 'eleven_v4';
alter table public.series_characters add column if not exists voice_settings jsonb not null default '{}'::jsonb;
alter table public.series_characters add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_series_characters_unique_name
  on public.series_characters (series_id, lower(character_name));

create index if not exists idx_series_characters_user
  on public.series_characters (user_id, series_id);

drop trigger if exists trg_series_characters_updated_at on public.series_characters;
create trigger trg_series_characters_updated_at
  before update on public.series_characters
  for each row execute function public.set_updated_at();

alter table public.series_characters enable row level security;

drop policy if exists "series_characters_select_own" on public.series_characters;
create policy "series_characters_select_own" on public.series_characters
  for select using ((select auth.uid()) = user_id);

drop policy if exists "series_characters_insert_own" on public.series_characters;
create policy "series_characters_insert_own" on public.series_characters
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "series_characters_update_own" on public.series_characters;
create policy "series_characters_update_own" on public.series_characters
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "series_characters_delete_own" on public.series_characters;
create policy "series_characters_delete_own" on public.series_characters
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 5. Tabel pronunciation_glossary (Kamus Pelafalan per Seri & Global)
-- -----------------------------------------------------------------------------
create table if not exists public.pronunciation_glossary (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  series_id uuid references public.series(id) on delete cascade,
  source_term text not null,
  replacement_text text not null,
  is_case_sensitive boolean not null default false,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pronunciation_glossary add column if not exists is_case_sensitive boolean not null default false;
alter table public.pronunciation_glossary add column if not exists is_active boolean not null default true;
alter table public.pronunciation_glossary add column if not exists notes text;
alter table public.pronunciation_glossary add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_pronunciation_glossary_lookup
  on public.pronunciation_glossary (user_id, series_id, is_active);

drop trigger if exists trg_pronunciation_glossary_updated_at on public.pronunciation_glossary;
create trigger trg_pronunciation_glossary_updated_at
  before update on public.pronunciation_glossary
  for each row execute function public.set_updated_at();

alter table public.pronunciation_glossary enable row level security;

drop policy if exists "pronunciation_glossary_select_own" on public.pronunciation_glossary;
create policy "pronunciation_glossary_select_own" on public.pronunciation_glossary
  for select using ((select auth.uid()) = user_id);

drop policy if exists "pronunciation_glossary_insert_own" on public.pronunciation_glossary;
create policy "pronunciation_glossary_insert_own" on public.pronunciation_glossary
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "pronunciation_glossary_update_own" on public.pronunciation_glossary;
create policy "pronunciation_glossary_update_own" on public.pronunciation_glossary
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "pronunciation_glossary_delete_own" on public.pronunciation_glossary;
create policy "pronunciation_glossary_delete_own" on public.pronunciation_glossary
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 6. Tabel projects (Riwayat & Episode)
-- -----------------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  series_id uuid references public.series(id) on delete set null,
  title text not null,
  mode text not null check (mode in ('single', 'narration', 'custom_dialog')),
  render_method text not null default 'dialogue_api' check (render_method in ('dialogue_api', 'per_segment_cache')),
  provider text not null default 'elevenlabs',
  model_id text not null,
  raw_script text not null,
  use_glossary boolean not null default true,
  default_pause_ms integer not null default 400,
  final_audio_path text,
  total_chars integer not null default 0,
  billed_chars integer not null default 0,
  estimated_cost_usd numeric(10,4) not null default 0,
  duration_sec numeric(10,2) not null default 0,
  is_pinned boolean not null default false,
  status text not null default 'draft',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects add column if not exists render_method text not null default 'dialogue_api';
alter table public.projects add column if not exists use_glossary boolean not null default true;
alter table public.projects add column if not exists default_pause_ms integer not null default 400;
alter table public.projects add column if not exists final_audio_path text;
alter table public.projects add column if not exists total_chars integer not null default 0;
alter table public.projects add column if not exists billed_chars integer not null default 0;
alter table public.projects add column if not exists estimated_cost_usd numeric(10,4) not null default 0;
alter table public.projects add column if not exists duration_sec numeric(10,2) not null default 0;
alter table public.projects add column if not exists is_pinned boolean not null default false;
alter table public.projects add column if not exists status text not null default 'draft';
alter table public.projects add column if not exists error_message text;
alter table public.projects add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_projects_user_created
  on public.projects (user_id, created_at desc);

create index if not exists idx_projects_user_series
  on public.projects (user_id, series_id);

create index if not exists idx_projects_user_pinned
  on public.projects (user_id, is_pinned);

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

alter table public.projects enable row level security;

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own" on public.projects
  for select using ((select auth.uid()) = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own" on public.projects
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own" on public.projects
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own" on public.projects
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 7. Tabel project_segments (Struktur Segmen/Adegan, Timestamp & Cache)
-- -----------------------------------------------------------------------------
create table if not exists public.project_segments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_index integer not null,
  chunk_group integer not null default 0,
  speaker_name text not null,
  text_content text not null,
  processed_text text not null,
  voice_id text not null,
  voice_name text,
  voice_settings jsonb not null default '{}'::jsonb,
  pause_after_ms integer not null default 400,
  content_hash text not null,
  segment_audio_path text,
  start_time_sec numeric(10,3) not null default 0,
  end_time_sec numeric(10,3) not null default 0,
  duration_sec numeric(10,3) not null default 0,
  cache_expires_at timestamptz,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

alter table public.project_segments add column if not exists chunk_group integer not null default 0;
alter table public.project_segments add column if not exists voice_name text;
alter table public.project_segments add column if not exists pause_after_ms integer not null default 400;
alter table public.project_segments add column if not exists segment_audio_path text;
alter table public.project_segments add column if not exists start_time_sec numeric(10,3) not null default 0;
alter table public.project_segments add column if not exists end_time_sec numeric(10,3) not null default 0;
alter table public.project_segments add column if not exists duration_sec numeric(10,3) not null default 0;
alter table public.project_segments add column if not exists cache_expires_at timestamptz;
alter table public.project_segments add column if not exists status text not null default 'pending';

create index if not exists idx_project_segments_project_order
  on public.project_segments (project_id, order_index);

create index if not exists idx_project_segments_user_hash
  on public.project_segments (user_id, content_hash);

create index if not exists idx_project_segments_cache_expires
  on public.project_segments (cache_expires_at);

alter table public.project_segments enable row level security;

drop policy if exists "project_segments_select_own" on public.project_segments;
create policy "project_segments_select_own" on public.project_segments
  for select using ((select auth.uid()) = user_id);

drop policy if exists "project_segments_insert_own" on public.project_segments;
create policy "project_segments_insert_own" on public.project_segments
  for insert with check ((select auth.uid()) = user_id);

drop policy if exists "project_segments_update_own" on public.project_segments;
create policy "project_segments_update_own" on public.project_segments
  for update using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "project_segments_delete_own" on public.project_segments;
create policy "project_segments_delete_own" on public.project_segments
  for delete using ((select auth.uid()) = user_id);

-- -----------------------------------------------------------------------------
-- 8. Supabase Storage Private Bucket: audio-files + RLS Storage Policies
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'audio-files',
  'audio-files',
  false,
  52428800,
  array['audio/mpeg', 'audio/mp3']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['audio/mpeg', 'audio/mp3'];

drop policy if exists "audio_files_select_own" on storage.objects;
create policy "audio_files_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'audio-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "audio_files_insert_own" on storage.objects;
create policy "audio_files_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'audio-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "audio_files_update_own" on storage.objects;
create policy "audio_files_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'audio-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'audio-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "audio_files_delete_own" on storage.objects;
create policy "audio_files_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'audio-files'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- -----------------------------------------------------------------------------
-- 9. Table-Level GRANT untuk role authenticated & service_role (RLS tetap aktif)
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on table
  public.user_provider_keys,
  public.favorite_voices,
  public.series,
  public.series_characters,
  public.pronunciation_glossary,
  public.projects,
  public.project_segments
to authenticated;

grant all privileges on table
  public.user_provider_keys,
  public.favorite_voices,
  public.series,
  public.series_characters,
  public.pronunciation_glossary,
  public.projects,
  public.project_segments
to service_role;
