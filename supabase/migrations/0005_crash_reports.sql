-- Opt-in crash reports from the app. Clients (signed in or not) may only insert; nobody can
-- read rows through the API, so reports are visible only to the project owner (dashboard /
-- service role). Rows hold error text and stack, never financial data.

create table if not exists public.crash_reports (
  id uuid primary key default gen_random_uuid(),
  received_at timestamptz not null default now(),
  occurred_at timestamptz not null,
  kind text not null check (kind in ('render', 'global')),
  fatal boolean not null default false,
  message text not null check (char_length(message) <= 300),
  stack text check (char_length(stack) <= 1500),
  component_stack text check (char_length(component_stack) <= 1500),
  scope text check (char_length(scope) <= 120),
  app_version text not null check (char_length(app_version) <= 32),
  platform text not null check (char_length(platform) <= 16),
  os_version text not null check (char_length(os_version) <= 32)
);

create index if not exists crash_reports_received_at_idx on public.crash_reports (received_at desc);
create index if not exists crash_reports_app_version_idx on public.crash_reports (app_version);

alter table public.crash_reports enable row level security;

drop policy if exists "insert_crash_reports" on public.crash_reports;
create policy "insert_crash_reports" on public.crash_reports
  for insert to anon, authenticated with check (true);

revoke all on public.crash_reports from anon, authenticated;
grant insert on public.crash_reports to anon, authenticated;
