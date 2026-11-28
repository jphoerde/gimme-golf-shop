-- Gimme Golf Shop — migração 001: tabelas do marketplace
-- Executar no SQL Editor do Supabase ou via supabase db push

-- ============================================================
-- PERFIL: campos adicionais (precisa vir antes das políticas que
-- referenciam profiles.role)
-- ============================================================
alter table public.profiles
  add column if not exists role text not null default 'user',
  add column if not exists status text not null default 'ativo',
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text,
  add column if not exists suspended_by uuid,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid,
  add column if not exists last_seen_at timestamptz,
  add column if not exists email_confirmed boolean default false,
  add column if not exists phone text,
  add column if not exists avg_rating numeric default 0,
  add column if not exists rating_count int default 0,
  add column if not exists sales_count int default 0;

-- ============================================================
-- SETTINGS — parâmetros globais editáveis pelo admin
-- ============================================================
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references public.profiles(id)
);

insert into public.settings (key, value) values
  ('fee_rate',      '0.10'),
  ('dispatch_days', '3'),
  ('protection_hours', '48'),
  ('freight_manual', '{"padrao":{"label":"Padrão (5–10 dias úteis)","price":1800,"days":8},"expresso":{"label":"Expresso (2–4 dias úteis)","price":3200,"days":3}}')
on conflict (key) do nothing;

alter table public.settings enable row level security;
create policy "settings_public_read"  on public.settings for select using (true);
create policy "settings_admin_write"  on public.settings for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- QUESTIONS — perguntas e respostas por anúncio
-- ============================================================
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  buyer_id uuid references public.profiles(id) on delete set null,
  buyer_name text not null,
  text text not null,
  answer text,
  answered_by uuid references public.profiles(id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists questions_product_idx on public.questions(product_id);

alter table public.questions enable row level security;
create policy "questions_public_read" on public.questions for select using (answer is not null or buyer_id = auth.uid());
create policy "questions_buyer_insert" on public.questions for insert with check (auth.uid() = buyer_id);
create policy "questions_seller_update" on public.questions for update
  using (exists (select 1 from public.products p where p.id = product_id and p.seller_id = auth.uid()));
create policy "questions_admin_all" on public.questions for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- PAYMENT_INTENTS — intenções de pagamento
-- ============================================================
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  order_id text,
  product_id text not null,
  buyer_id uuid references public.profiles(id) not null,
  seller_id text not null,
  amount_cents int not null,
  freight_cents int not null default 0,
  fee_rate numeric not null,
  fee_cents int not null,
  payout_cents int not null,
  status text not null default 'pending',
  provider text not null default 'fake',
  external_id text,
  external_data jsonb,
  pix_code text,
  pix_qr_base64 text,
  release_at timestamptz,
  paid_at timestamptz,
  refunded_at timestamptz,
  refund_note text,
  expires_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists payment_intents_order_idx on public.payment_intents(order_id);
create index if not exists payment_intents_buyer_idx on public.payment_intents(buyer_id);
create index if not exists payment_intents_external_idx on public.payment_intents(external_id);

alter table public.payment_intents enable row level security;
create policy "payment_intents_parties_read" on public.payment_intents for select
  using (auth.uid() = buyer_id or auth.uid()::text = seller_id);
create policy "payment_intents_buyer_insert" on public.payment_intents for insert
  with check (auth.uid() = buyer_id);
create policy "payment_intents_admin_all" on public.payment_intents for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- WEBHOOK_EVENTS — idempotência de webhooks
-- ============================================================
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  external_id text not null,
  event_type text not null,
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  created_at timestamptz default now(),
  unique (provider, external_id)
);

alter table public.webhook_events enable row level security;
-- apenas service role acessa (via Edge Function com service key)

-- ============================================================
-- ORDER_EVENTS — histórico de eventos do pedido
-- ============================================================
create table if not exists public.order_events (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  type text not null,
  payload jsonb default '{}',
  actor_id uuid references public.profiles(id),
  actor_type text, -- 'buyer' | 'seller' | 'admin' | 'system'
  created_at timestamptz default now()
);

create index if not exists order_events_order_idx on public.order_events(order_id, created_at);

alter table public.order_events enable row level security;
create policy "order_events_parties_read" on public.order_events for select
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
    and (o.buyer_id = auth.uid() or o.seller_id = auth.uid()::text)
  ));
create policy "order_events_admin_all" on public.order_events for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- DISPUTES — disputas de pedido
-- ============================================================
create table if not exists public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  opened_by uuid references public.profiles(id) not null,
  opened_at timestamptz default now(),
  reason text not null,
  text text,
  status text not null default 'aberta',
  resolution text,
  resolution_note text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz
);

create index if not exists disputes_order_idx on public.disputes(order_id);

alter table public.disputes enable row level security;
create policy "disputes_parties_read" on public.disputes for select
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
    and (o.buyer_id = auth.uid() or o.seller_id = auth.uid()::text)
  ));
create policy "disputes_buyer_insert" on public.disputes for insert
  with check (auth.uid() = opened_by);
create policy "disputes_admin_all" on public.disputes for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- REPORTS — denúncias de anúncios
-- ============================================================
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  reporter_id uuid references public.profiles(id) not null,
  reason text not null,
  text text,
  status text not null default 'aberta',
  resolution text,
  resolved_by uuid references public.profiles(id),
  resolved_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists reports_product_idx on public.reports(product_id);
create index if not exists reports_status_idx on public.reports(status);

alter table public.reports enable row level security;
create policy "reports_reporter_insert" on public.reports for insert
  with check (auth.uid() = reporter_id);
create policy "reports_reporter_read" on public.reports for select
  using (auth.uid() = reporter_id);
create policy "reports_admin_all" on public.reports for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- TRACKING_EVENTS — eventos de rastreio do Correios
-- ============================================================
create table if not exists public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  tracking_code text not null,
  status text not null,
  raw_status text,
  occurred_at timestamptz not null,
  created_at timestamptz default now()
);

create index if not exists tracking_events_order_idx on public.tracking_events(order_id, occurred_at);

alter table public.tracking_events enable row level security;
create policy "tracking_events_parties_read" on public.tracking_events for select
  using (exists (
    select 1 from public.orders o
    where o.id = order_id
    and (o.buyer_id = auth.uid() or o.seller_id = auth.uid()::text)
  ));
create policy "tracking_events_admin_all" on public.tracking_events for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- PAYOUTS — repasses aos vendedores
-- ============================================================
create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  order_id text not null,
  seller_id uuid references public.profiles(id),
  amount_cents int not null,
  status text not null default 'pending',
  provider text not null default 'fake',
  external_id text,
  released_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists payouts_seller_idx on public.payouts(seller_id);

alter table public.payouts enable row level security;
create policy "payouts_seller_read" on public.payouts for select
  using (auth.uid() = seller_id);
create policy "payouts_admin_all" on public.payouts for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- RATINGS — avaliações (só após pedido concluído)
-- ============================================================
create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  rater_id uuid references public.profiles(id) not null,
  rated_id uuid references public.profiles(id) not null,
  score smallint not null check (score between 1 and 5),
  comment text,
  created_at timestamptz default now()
);

create index if not exists ratings_rated_idx on public.ratings(rated_id);

alter table public.ratings enable row level security;
create policy "ratings_public_read" on public.ratings for select using (true);
create policy "ratings_buyer_insert" on public.ratings for insert
  with check (
    auth.uid() = rater_id
    and exists (
      select 1 from public.orders o
      where o.id = order_id
      and o.buyer_id = auth.uid()
      and o.data->>'orderStatus' = 'concluido'
    )
  );

-- ============================================================
-- EMAIL_JOBS — fila de e-mails a enviar
-- ============================================================
create table if not exists public.email_jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  recipient_email text not null,
  recipient_name text,
  subject text not null,
  html text not null,
  text text,
  order_id text,
  user_id uuid references public.profiles(id),
  status text not null default 'pending',
  attempts int not null default 0,
  last_error text,
  scheduled_at timestamptz default now(),
  sent_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists email_jobs_status_idx on public.email_jobs(status, scheduled_at);

alter table public.email_jobs enable row level security;
-- apenas service role

-- ============================================================
-- EMAILS_ENVIADOS — log de envios
-- ============================================================
create table if not exists public.emails_enviados (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.email_jobs(id),
  type text not null,
  recipient_email text not null,
  subject text not null,
  status text not null,
  external_id text,
  error text,
  sent_at timestamptz default now()
);

alter table public.emails_enviados enable row level security;
create policy "emails_admin_read" on public.emails_enviados for select
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- DEV_FAKE_EVENTS — eventos do painel de desenvolvimento
-- ============================================================
create table if not exists public.dev_fake_events (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  payload jsonb default '{}',
  processed boolean default false,
  created_at timestamptz default now()
);

alter table public.dev_fake_events enable row level security;
create policy "dev_fake_admin_all" on public.dev_fake_events for all
  using (exists (select 1 from public.profiles where id = auth.uid() and role = 'admin'));

-- ============================================================
-- PRODUTO: campos adicionais para marketplace real
-- ============================================================
alter table public.products
  add column if not exists published_at timestamptz,
  add column if not exists sold_at timestamptz,
  add column if not exists removed_at timestamptz,
  add column if not exists removed_reason text,
  add column if not exists removed_by uuid references public.profiles(id),
  add column if not exists paused_by_admin boolean default false,
  add column if not exists stock_reserved boolean default false,
  add column if not exists reserved_until timestamptz,
  add column if not exists origin_cep text,
  add column if not exists weight_g int,
  add column if not exists pkg_length_cm int,
  add column if not exists pkg_width_cm int,
  add column if not exists pkg_height_cm int;

-- (campos de profiles adicionados no topo da migração)

-- Trigger: atualizar avg_rating e rating_count após nova avaliação
create or replace function update_seller_rating()
returns trigger language plpgsql as $$
begin
  update public.profiles
  set
    avg_rating   = (select round(avg(score)::numeric, 2) from public.ratings where rated_id = new.rated_id),
    rating_count = (select count(*)                       from public.ratings where rated_id = new.rated_id),
    sales_count  = (select count(*)                       from public.orders  where seller_id = new.rated_id::text and data->>'orderStatus' = 'concluido')
  where id = new.rated_id;
  return new;
end;
$$;

drop trigger if exists trg_update_seller_rating on public.ratings;
create trigger trg_update_seller_rating
  after insert on public.ratings
  for each row execute function update_seller_rating();
