-- Everything besides accounts and transactions (budgets, goals, debts, cheques, installment
-- plans, recurring items, category rules, transfers, net-worth history, profile, settings)
-- syncs as one JSON document per section. The app sends a section only when it changed.

create table if not exists public.user_documents (
  user_id uuid not null references public.profiles (id) on delete cascade,
  section text not null check (section in (
    'profile', 'settings', 'budgets', 'budgetCategories', 'goals', 'recurring', 'rules',
    'transfers', 'netWorthHistory', 'installmentPlans', 'cheques', 'debts'
  )),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, section),
  constraint user_documents_payload_size check (pg_column_size(payload) < 5 * 1024 * 1024)
);

alter table public.user_documents enable row level security;

drop policy if exists "own_documents" on public.user_documents;
create policy "own_documents" on public.user_documents
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.user_documents from anon;
grant select, insert, update, delete on public.user_documents to authenticated;
