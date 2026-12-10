-- Run this in Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.accounts (
  id text primary key,
  name text not null,
  ghl_location_id text,
  fb_profile_page_id text,
  fb_content_page_id text,
  updated_at timestamptz not null default now()
);

create table if not exists public.fb_daily_metrics (
  account_id text not null references public.accounts(id) on delete cascade,
  date date not null,
  page_id text,
  page_name text,
  data_comment text,
  views integer not null default 0,
  viewers integer not null default 0,
  impressions integer not null default 0,
  interactions integer not null default 0,
  reactions integer not null default 0,
  comments_and_replies integer not null default 0,
  shares integer not null default 0,
  net_follows integer not null default 0,
  approximate_earnings_usd numeric(12, 2) not null default 0,
  content_monetization_usd numeric(12, 2) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (account_id, date)
);

create table if not exists public.fb_posts (
  account_id text not null references public.accounts(id) on delete cascade,
  post_id text not null,
  page_id text,
  page_name text,
  title text,
  duration_sec numeric(10, 2) not null default 0,
  publish_time text,
  publish_date date,
  permalink text,
  post_type text,
  data_comment text,
  date_label text,
  distribution text,
  views integer not null default 0,
  viewers integer not null default 0,
  impressions integer not null default 0,
  interactions integer not null default 0,
  reactions integer not null default 0,
  comments integer not null default 0,
  shares integer not null default 0,
  saves integer not null default 0,
  approximate_earnings_usd numeric(12, 2) not null default 0,
  content_monetization_usd numeric(12, 2) not null default 0,
  average_seconds_viewed numeric(12, 3) not null default 0,
  seconds_viewed numeric(14, 3) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (account_id, post_id)
);

create table if not exists public.fb_extension_snapshots (
  account_id text primary key references public.accounts(id) on delete cascade,
  captured_at timestamptz not null default now(),
  views_data jsonb,
  engagement_data jsonb,
  audience_data jsonb,
  updated_at timestamptz not null default now()
);

-- Enable RLS and allow server-side API access via Supabase client
alter table public.accounts enable row level security;
alter table public.fb_daily_metrics enable row level security;
alter table public.fb_posts enable row level security;
alter table public.fb_extension_snapshots enable row level security;

drop policy if exists "Allow all for accounts" on public.accounts;
create policy "Allow all for accounts" on public.accounts for all using (true) with check (true);

drop policy if exists "Allow all for fb_daily_metrics" on public.fb_daily_metrics;
create policy "Allow all for fb_daily_metrics" on public.fb_daily_metrics for all using (true) with check (true);

drop policy if exists "Allow all for fb_posts" on public.fb_posts;
create policy "Allow all for fb_posts" on public.fb_posts for all using (true) with check (true);

drop policy if exists "Allow all for fb_extension_snapshots" on public.fb_extension_snapshots;
create policy "Allow all for fb_extension_snapshots" on public.fb_extension_snapshots for all using (true) with check (true);

-- ==========================================
-- LinkedIn Analytics Tables
-- ==========================================

create table if not exists public.li_snapshots (
  account_id text primary key references public.accounts(id) on delete cascade,
  date_range_label text,
  start_date date,
  end_date date,
  total_impressions integer not null default 0,
  members_reached integer not null default 0,
  total_followers integer not null default 0,
  followers_as_of date,
  audience_demographics jsonb,
  content_demographics jsonb,
  top_posts_by_engagements jsonb,
  top_posts_by_impressions jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.li_daily_metrics (
  account_id text not null references public.accounts(id) on delete cascade,
  date date not null,
  impressions integer not null default 0,
  engagements integer not null default 0,
  new_followers integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (account_id, date)
);

create table if not exists public.li_posts (
  account_id text not null references public.accounts(id) on delete cascade,
  post_url text not null,
  publish_date date,
  post_type text,
  impressions integer not null default 0,
  in_network_pct numeric(6, 2) not null default 0,
  out_of_network_pct numeric(6, 2) not null default 0,
  members_reached integer not null default 0,
  followers_gained integer not null default 0,
  profile_viewers integer not null default 0,
  reactions integer not null default 0,
  comments integer not null default 0,
  reposts integer not null default 0,
  saves integer not null default 0,
  sends integer not null default 0,
  custom_button_engagements integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (account_id, post_url)
);

alter table public.li_snapshots enable row level security;
alter table public.li_daily_metrics enable row level security;
alter table public.li_posts enable row level security;

drop policy if exists "Allow all for li_snapshots" on public.li_snapshots;
create policy "Allow all for li_snapshots" on public.li_snapshots for all using (true) with check (true);

drop policy if exists "Allow all for li_daily_metrics" on public.li_daily_metrics;
create policy "Allow all for li_daily_metrics" on public.li_daily_metrics for all using (true) with check (true);

drop policy if exists "Allow all for li_posts" on public.li_posts;
create policy "Allow all for li_posts" on public.li_posts for all using (true) with check (true);
