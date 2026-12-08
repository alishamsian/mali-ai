-- Challenges (چالش‌ها) sync as their own user_documents section.
alter table public.user_documents drop constraint if exists user_documents_section_check;
alter table public.user_documents add constraint user_documents_section_check check (section in (
  'profile', 'settings', 'budgets', 'budgetCategories', 'goals', 'recurring', 'rules',
  'transfers', 'netWorthHistory', 'installmentPlans', 'cheques', 'debts', 'challenges'
));
