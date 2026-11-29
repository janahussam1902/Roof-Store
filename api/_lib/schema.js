/*
 * Database schema. Every business table carries site_id and every query filters
 * on it, so one database can serve several stores without any of them seeing
 * another's rows. Statements are idempotent; setup runs them on every call.
 */
export const SCHEMA = [
  `create table if not exists sites (
    id text primary key,
    name text not null,
    origins text[] not null default '{}',
    retention_days int not null default 395,
    replay_sample real not null default 0.3,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists users (
    id uuid primary key,
    email text not null unique,
    name text not null,
    pass_hash text not null,
    must_change boolean not null default false,
    totp_secret text,
    totp_enabled boolean not null default false,
    totp_last_step bigint not null default 0,
    failed_logins int not null default 0,
    locked_until timestamptz,
    disabled boolean not null default false,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists memberships (
    user_id uuid not null references users(id) on delete cascade,
    site_id text not null references sites(id) on delete cascade,
    role text not null check (role in ('owner','manager','marketing','support')),
    primary key (user_id, site_id)
  )`,
  `create table if not exists admin_sessions (
    id_hash text primary key,
    user_id uuid not null references users(id) on delete cascade,
    site_id text not null references sites(id) on delete cascade,
    csrf text not null,
    mfa_ok boolean not null default false,
    created_at timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    expires_at timestamptz not null
  )`,
  `create table if not exists audit_log (
    id bigserial primary key,
    site_id text not null,
    user_id uuid,
    action text not null,
    target text,
    meta jsonb not null default '{}',
    at timestamptz not null default now()
  )`,
  `create index if not exists audit_site_at on audit_log (site_id, at desc)`,
  `create table if not exists rate_limits (
    key text primary key,
    hits int not null,
    reset_at timestamptz not null
  )`,
  `create table if not exists visits (
    site_id text not null,
    id text not null,
    visitor_id text not null,
    started_at timestamptz not null,
    last_seen timestamptz not null,
    country text,
    device text,
    browser text,
    os text,
    referrer text,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    landing text,
    exit_path text,
    pageviews int not null default 0,
    events int not null default 0,
    is_returning boolean not null default false,
    experiments jsonb not null default '{}',
    primary key (site_id, id)
  )`,
  `create index if not exists visits_site_start on visits (site_id, started_at desc)`,
  `create index if not exists visits_site_seen on visits (site_id, last_seen desc)`,
  `create table if not exists events (
    id bigserial primary key,
    site_id text not null,
    visit_id text not null,
    visitor_id text not null,
    name text not null,
    path text not null,
    at timestamptz not null,
    props jsonb not null default '{}'
  )`,
  `create index if not exists events_site_at on events (site_id, at desc)`,
  `create index if not exists events_site_visit on events (site_id, visit_id)`,
  `create table if not exists clicks (
    site_id text not null,
    path text not null,
    device text not null,
    x real not null,
    y real not null,
    target text,
    at timestamptz not null
  )`,
  `create index if not exists clicks_site_path on clicks (site_id, path, at desc)`,
  `create table if not exists replays (
    site_id text not null,
    visit_id text not null,
    seq int not null,
    path text not null,
    at timestamptz not null,
    vw int not null,
    vh int not null,
    frames jsonb not null,
    primary key (site_id, visit_id, seq)
  )`,
  `create table if not exists vitals (
    site_id text not null,
    path text not null,
    device text not null,
    name text not null,
    value real not null,
    at timestamptz not null
  )`,
  `create index if not exists vitals_site_at on vitals (site_id, at desc)`,
  `create table if not exists client_errors (
    site_id text not null,
    path text not null,
    message text not null,
    at timestamptz not null
  )`,
  `create table if not exists customers (
    id uuid primary key,
    site_id text not null,
    email text not null,
    name text,
    phone text,
    marketing_consent boolean not null default false,
    consent_at timestamptz,
    tags text[] not null default '{}',
    created_at timestamptz not null default now(),
    unique (site_id, email)
  )`,
  `create table if not exists orders (
    site_id text not null,
    id text not null,
    customer_id uuid references customers(id) on delete set null,
    visit_id text,
    status text not null default 'new',
    total int not null,
    discount int not null default 0,
    coupon text,
    items jsonb not null,
    payment_method text not null,
    gov text not null,
    utm_source text,
    utm_medium text,
    utm_campaign text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (site_id, id)
  )`,
  `create index if not exists orders_site_at on orders (site_id, created_at desc)`,
  `alter table orders add column if not exists lang text not null default 'en'`,
  `alter table orders add column if not exists courier text`,
  `alter table orders add column if not exists tracking_no text`,
  `alter table orders add column if not exists eta_from date`,
  `alter table orders add column if not exists eta_to date`,
  `create table if not exists order_events (
    id bigserial primary key,
    site_id text not null,
    order_id text not null,
    status text not null,
    note text,
    by_user uuid,
    notified boolean not null default false,
    email_error text,
    at timestamptz not null default now()
  )`,
  `create index if not exists order_events_order on order_events (site_id, order_id, at)`,
  `create table if not exists inventory (
    site_id text not null,
    product_id text not null,
    stock int,
    low_at int not null default 3,
    hidden boolean not null default false,
    updated_at timestamptz not null default now(),
    primary key (site_id, product_id)
  )`,
  `create table if not exists stock_alerts (
    site_id text not null,
    product_id text not null,
    email text not null,
    lang text not null default 'en',
    created_at timestamptz not null default now(),
    notified_at timestamptz,
    primary key (site_id, product_id, email)
  )`,
  `create table if not exists reviews (
    id uuid primary key,
    site_id text not null,
    product_id text not null,
    order_id text not null,
    name text not null,
    rating int not null check (rating between 1 and 5),
    body text not null,
    status text not null default 'pending' check (status in ('pending','approved','rejected')),
    created_at timestamptz not null default now(),
    unique (site_id, order_id, product_id)
  )`,
  `create table if not exists coupons (
    site_id text not null,
    code text not null,
    kind text not null check (kind in ('percent','fixed')),
    value int not null check (value > 0),
    min_total int not null default 0,
    max_uses int,
    used int not null default 0,
    starts_at timestamptz,
    ends_at timestamptz,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    primary key (site_id, code)
  )`,
  `create table if not exists checkouts (
    site_id text not null,
    visit_id text not null,
    email text not null,
    lang text not null default 'en',
    items jsonb not null,
    total int not null,
    started_at timestamptz not null default now(),
    completed boolean not null default false,
    reminded_at timestamptz,
    primary key (site_id, visit_id)
  )`,
  `create table if not exists experiments (
    id uuid primary key,
    site_id text not null,
    key text not null,
    name text not null,
    goal text not null default 'purchase',
    status text not null default 'draft' check (status in ('draft','running','stopped')),
    variants jsonb not null,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    ended_at timestamptz,
    unique (site_id, key)
  )`,
  `create table if not exists automations (
    id uuid primary key,
    site_id text not null,
    name text not null,
    trigger text not null,
    action text not null,
    config jsonb not null default '{}',
    enabled boolean not null default false,
    last_run timestamptz,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists automation_runs (
    id bigserial primary key,
    site_id text not null,
    automation_id uuid not null references automations(id) on delete cascade,
    at timestamptz not null default now(),
    result jsonb not null
  )`,
  `create table if not exists notifications (
    id bigserial primary key,
    site_id text not null,
    kind text not null,
    title text not null,
    body text not null default '',
    link text,
    at timestamptz not null default now(),
    read_by uuid[] not null default '{}'
  )`,
  `create index if not exists notifications_site_at on notifications (site_id, at desc)`,
  `create table if not exists ai_cooldown (
    provider text primary key,
    until timestamptz not null
  )`,
];
