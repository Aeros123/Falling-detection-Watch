-- Jalankan script ini sekali di Supabase Dashboard -> SQL Editor -> Run
-- 1) Tabel state utama (1 baris 'singleton' untuk pembacaan cepat dashboard)
create table if not exists public.smart_fall_state (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2) Tabel riwayat lengkap tiap data masuk (untuk arsip & analisis PKM-KC)
create table if not exists public.smart_fall_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null default 'telemetry',
  level integer not null default 0,
  level_name text not null default 'NORMAL',
  svm double precision,
  bpm double precision,
  spo2 double precision,
  sbp double precision,
  dbp double precision,
  contact_ok boolean not null default false,
  vitals_valid boolean not null default false,
  bpm_abnormal boolean not null default false,
  bp_abnormal boolean not null default false,
  lat double precision,
  lon double precision,
  gps_sats integer,
  gps_hdop double precision,
  gps_fix boolean not null default false,
  gps_live boolean not null default false,
  source text
);

-- Aktifkan RLS (backend Vercel memakai SUPABASE_SERVICE_ROLE_KEY sehingga otomatis punya akses penuh)
alter table public.smart_fall_state enable row level security;
alter table public.smart_fall_logs enable row level security;
