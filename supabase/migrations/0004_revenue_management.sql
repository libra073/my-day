-- ============================================================================
-- 0004: MY DAY Revenue Management (manual payments, no payment gateway)
--
-- Adds configurable revenue packages, vendor subscriptions, featured listings,
-- advertising campaigns, manual payment requests, verification records, the
-- revenue ledger and audit logs. Additive only; no existing table is dropped or
-- modified. Conventions follow 0001/0003: text ids, profiles(uuid) members,
-- vendors(id) text references, is_admin() helper, least-privilege grants and
-- server-only writes to money/status tables.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Revenue packages: one configurable catalogue for subscriptions, featured
-- listings, advertising placements and optional paid planning services.
-- Prices and durations are data, editable by administrators — never hardcoded.
-- ---------------------------------------------------------------------------
create table if not exists public.revenue_packages (
  id           text primary key,
  slug         text not null unique,
  kind         text not null
               check (kind in ('subscription', 'featured', 'advertising', 'planning_service')),
  active       boolean not null default true,
  price_tzs    bigint not null default 0 check (price_tzs >= 0),
  duration_days int not null default 0 check (duration_days >= 0 and duration_days <= 3650),
  sort         int not null default 0,
  data         jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists revenue_packages_kind_idx on public.revenue_packages (kind, active, sort);

-- ---------------------------------------------------------------------------
-- Vendor subscriptions. Only one active row per vendor. Status, money and
-- activation are server-managed; expiry is enforced at read time and synced.
-- ---------------------------------------------------------------------------
create table if not exists public.vendor_subscriptions (
  id                   text primary key,
  vendor_id            text not null references public.vendors (id) on delete cascade,
  package_id           text not null references public.revenue_packages (id) on delete restrict,
  status               text not null default 'active'
                       check (status in ('active', 'expired', 'cancelled')),
  starts_at            timestamptz not null,
  ends_at              timestamptz not null,
  source_payment_request_id text,
  data                 jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists vendor_subscriptions_vendor_idx on public.vendor_subscriptions (vendor_id);
create index if not exists vendor_subscriptions_status_end_idx on public.vendor_subscriptions (status, ends_at);
create unique index if not exists vendor_subscriptions_one_active_idx
  on public.vendor_subscriptions (vendor_id) where status = 'active';

-- ---------------------------------------------------------------------------
-- Featured vendor listings (homepage or category-specific, time-bounded).
-- Public reads only live placements; expired rows lose visibility automatically.
-- ---------------------------------------------------------------------------
create table if not exists public.featured_listings (
  id                 text primary key,
  vendor_id          text not null references public.vendors (id) on delete cascade,
  package_id         text references public.revenue_packages (id) on delete set null,
  payment_request_id text,
  placement          text not null default 'homepage'
                     check (placement in ('homepage', 'category')),
  category           text not null default '',
  priority           int not null default 0,
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  status             text not null default 'active'
                     check (status in ('active', 'scheduled', 'expired', 'cancelled')),
  data               jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists featured_listings_vendor_idx on public.featured_listings (vendor_id);
create index if not exists featured_listings_window_idx on public.featured_listings (status, starts_at, ends_at);

-- ---------------------------------------------------------------------------
-- Advertising campaigns: admin-registered advertisers, assigned placement,
-- price and start/expiry dates. Contact details are never exposed publicly.
-- ---------------------------------------------------------------------------
create table if not exists public.advertising_campaigns (
  id                 text primary key,
  advertiser_name    text not null,
  advertiser_contact text not null default '',
  advertiser_email   text not null default '',
  title              text not null,
  placement          text not null
                     check (placement in ('homepage_banner', 'marketplace_banner', 'category')),
  category           text not null default '',
  package_id         text references public.revenue_packages (id) on delete set null,
  vendor_id          text references public.vendors (id) on delete set null,
  price_tzs          bigint not null default 0 check (price_tzs >= 0),
  starts_at          timestamptz not null,
  ends_at            timestamptz not null,
  status             text not null default 'scheduled'
                     check (status in ('scheduled', 'active', 'expired', 'cancelled')),
  payment_request_id text,
  data               jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists advertising_campaigns_window_idx on public.advertising_campaigns (status, starts_at, ends_at);
create index if not exists advertising_campaigns_placement_idx on public.advertising_campaigns (placement, status);

-- ---------------------------------------------------------------------------
-- Manual payment requests. Workflow:
-- awaiting_details -> pending_verification -> approved | rejected (or cancelled)
-- Submitting a reference never activates a service; only admin approval does.
-- ---------------------------------------------------------------------------
create table if not exists public.payment_requests (
  id                  text primary key,
  requester_id        uuid not null references public.profiles (id) on delete cascade,
  vendor_id           text references public.vendors (id) on delete set null,
  kind                text not null
                      check (kind in ('subscription', 'featured', 'advertising', 'planning_service')),
  package_id          text not null references public.revenue_packages (id) on delete restrict,
  amount_tzs          bigint not null check (amount_tzs > 0),
  method              text not null
                      check (method in ('mpesa', 'mixx', 'airtel_money', 'bank_transfer', 'cash')),
  status              text not null default 'awaiting_details'
                      check (status in ('awaiting_details', 'pending_verification', 'approved', 'rejected', 'cancelled')),
  payer_name          text not null default '',
  payer_phone         text not null default '',
  txn_ref             text not null default '',
  submitted_at        timestamptz,
  reviewed_by         uuid references public.profiles (id) on delete set null,
  reviewed_at         timestamptz,
  rejection_reason    text,
  data                jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists payment_requests_requester_idx on public.payment_requests (requester_id);
create index if not exists payment_requests_vendor_idx on public.payment_requests (vendor_id);
create index if not exists payment_requests_status_idx on public.payment_requests (status);
create unique index if not exists payment_requests_txn_ref_unique
  on public.payment_requests (lower(btrim(txn_ref)))
  where txn_ref is not null and btrim(txn_ref) <> '' and status <> 'cancelled';

-- ---------------------------------------------------------------------------
-- Payment verification records (one final decision per payment request).
-- ---------------------------------------------------------------------------
create table if not exists public.payment_verifications (
  id                   text primary key,
  payment_request_id   text not null unique references public.payment_requests (id) on delete cascade,
  decision             text not null check (decision in ('approved', 'rejected')),
  verified_by          uuid references public.profiles (id) on delete set null,
  verified_amount_tzs  bigint not null default 0,
  txn_ref              text not null default '',
  note                 text not null default '',
  created_at           timestamptz not null default now()
);
create index if not exists payment_verifications_request_idx on public.payment_verifications (payment_request_id);

-- ---------------------------------------------------------------------------
-- Revenue ledger. Rows exist only for admin-approved collections.
-- ---------------------------------------------------------------------------
create table if not exists public.revenue_transactions (
  id                 text primary key,
  source_type        text not null
                     check (source_type in ('subscription', 'featured', 'advertising', 'planning_service')),
  source_id          text not null,
  payment_request_id text not null unique references public.payment_requests (id) on delete restrict,
  vendor_id          text references public.vendors (id) on delete set null,
  requester_id       uuid references public.profiles (id) on delete set null,
  amount_tzs         bigint not null check (amount_tzs > 0),
  method             text not null
                     check (method in ('mpesa', 'mixx', 'airtel_money', 'bank_transfer', 'cash')),
  txn_ref            text not null,
  recorded_by        uuid references public.profiles (id) on delete set null,
  data               jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now()
);
create index if not exists revenue_transactions_date_idx on public.revenue_transactions (created_at desc);
create index if not exists revenue_transactions_source_idx on public.revenue_transactions (source_type);
create index if not exists revenue_transactions_method_idx on public.revenue_transactions (method);

-- ---------------------------------------------------------------------------
-- Audit logs for payment approvals, rejections and manual admin changes.
-- ---------------------------------------------------------------------------
create table if not exists public.revenue_audit_logs (
  id          text primary key,
  actor_id    uuid references public.profiles (id) on delete set null,
  action      text not null,
  entity_type text not null,
  entity_id   text not null,
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists revenue_audit_entity_idx on public.revenue_audit_logs (entity_type, entity_id);
create index if not exists revenue_audit_created_idx on public.revenue_audit_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- Business payment instructions (sensitive; admin/server only). API returns
-- only one method's instructions to the authenticated owner of a request.
-- ---------------------------------------------------------------------------
create table if not exists public.revenue_settings (
  id         text primary key,
  updated_by uuid references public.profiles (id) on delete set null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Foreign keys for cross-table payment request links (tables exist now).
-- ---------------------------------------------------------------------------
alter table public.vendor_subscriptions drop constraint if exists vendor_subscriptions_source_payment_fk;
alter table public.vendor_subscriptions add constraint vendor_subscriptions_source_payment_fk
  foreign key (source_payment_request_id) references public.payment_requests (id) on delete set null;
alter table public.featured_listings drop constraint if exists featured_listings_payment_fk;
alter table public.featured_listings add constraint featured_listings_payment_fk
  foreign key (payment_request_id) references public.payment_requests (id) on delete set null;
alter table public.advertising_campaigns drop constraint if exists advertising_campaigns_payment_fk;
alter table public.advertising_campaigns add constraint advertising_campaigns_payment_fk
  foreign key (payment_request_id) references public.payment_requests (id) on delete set null;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'revenue_packages', 'vendor_subscriptions', 'featured_listings',
    'advertising_campaigns', 'payment_requests', 'revenue_settings'
  ] loop
    execute format('drop trigger if exists touch_%I on public.%I', t, t);
    execute format(
      'create trigger touch_%I before update on public.%I for each row execute function public.touch_updated_at()',
      t, t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.revenue_packages       enable row level security;
alter table public.vendor_subscriptions   enable row level security;
alter table public.featured_listings      enable row level security;
alter table public.advertising_campaigns  enable row level security;
alter table public.payment_requests       enable row level security;
alter table public.payment_verifications  enable row level security;
alter table public.revenue_transactions   enable row level security;
alter table public.revenue_audit_logs     enable row level security;
alter table public.revenue_settings       enable row level security;

-- Package catalogue: public reads active packages; admins read all via service
-- role/API. Direct client writes are not granted; admin changes go through the
-- server API which checks global_role = admin and writes audit logs.
drop policy if exists revenue_packages_select on public.revenue_packages;
create policy revenue_packages_select on public.revenue_packages for select
  using (active or public.is_admin());

-- Subscriptions: vendor reads own (through vendor ownership) or admin. No
-- client insert/update/delete: activation is server-only.
drop policy if exists vendor_subscriptions_select on public.vendor_subscriptions;
create policy vendor_subscriptions_select on public.vendor_subscriptions for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.vendors v
      where v.id = vendor_subscriptions.vendor_id and v.owner_id = auth.uid()
    )
  );

-- Featured listings: public sees only live placements; vendor sees own; admin all.
drop policy if exists featured_listings_select on public.featured_listings;
create policy featured_listings_select on public.featured_listings for select
  using (
    public.is_admin()
    or (status = 'active' and starts_at <= now() and ends_at > now())
    or exists (
      select 1 from public.vendors v
      where v.id = featured_listings.vendor_id and v.owner_id = auth.uid()
    )
  );

-- Campaigns: public sees only live campaigns (contact columns are not exposed
-- by the public API); admin reads all. Writes are server-only.
drop policy if exists advertising_campaigns_select on public.advertising_campaigns;
create policy advertising_campaigns_select on public.advertising_campaigns for select
  using (
    public.is_admin()
    or (status = 'active' and starts_at <= now() and ends_at > now())
  );

-- Payment requests: requester, the owning vendor, or admin. Never another vendor.
drop policy if exists payment_requests_select on public.payment_requests;
create policy payment_requests_select on public.payment_requests for select
  using (
    public.is_admin()
    or requester_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = payment_requests.vendor_id and v.owner_id = auth.uid()
    )
  );

-- Verification records: owner of the request or admin.
drop policy if exists payment_verifications_select on public.payment_verifications;
create policy payment_verifications_select on public.payment_verifications for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.payment_requests r
      where r.id = payment_verifications.payment_request_id
        and (
          r.requester_id = auth.uid()
          or exists (
            select 1 from public.vendors v
            where v.id = r.vendor_id and v.owner_id = auth.uid()
          )
        )
    )
  );

-- Revenue ledger: admin or the requester/vendor of that transaction. Writes are
-- server-only so a payment request can never self-record revenue.
drop policy if exists revenue_transactions_select on public.revenue_transactions;
create policy revenue_transactions_select on public.revenue_transactions for select
  using (
    public.is_admin()
    or requester_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = revenue_transactions.vendor_id and v.owner_id = auth.uid()
    )
  );

-- Audit logs: administrators only; server writes only.
drop policy if exists revenue_audit_logs_select on public.revenue_audit_logs;
create policy revenue_audit_logs_select on public.revenue_audit_logs for select
  using (public.is_admin());

-- Payment instructions contain business account details: admin-only select.
drop policy if exists revenue_settings_admin_all on public.revenue_settings;
create policy revenue_settings_admin_all on public.revenue_settings for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Privileges: service role performs privileged writes. Clients get read-only
-- grants filtered by the policies above; no client writes to money/status.
-- ---------------------------------------------------------------------------
revoke all on public.revenue_packages, public.vendor_subscriptions,
  public.featured_listings, public.advertising_campaigns,
  public.payment_requests, public.payment_verifications,
  public.revenue_transactions, public.revenue_audit_logs,
  public.revenue_settings from anon, authenticated;

grant all on public.revenue_packages, public.vendor_subscriptions,
  public.featured_listings, public.advertising_campaigns,
  public.payment_requests, public.payment_verifications,
  public.revenue_transactions, public.revenue_audit_logs,
  public.revenue_settings to service_role;

grant select on public.revenue_packages to anon, authenticated;
grant select on public.featured_listings to anon, authenticated;
grant select on public.advertising_campaigns to anon, authenticated;
grant select on public.vendor_subscriptions to authenticated;
grant select on public.payment_requests to authenticated;
grant select on public.payment_verifications to authenticated;
grant select on public.revenue_transactions to authenticated;
grant select on public.revenue_audit_logs to authenticated;
grant select on public.revenue_settings to authenticated;

-- ---------------------------------------------------------------------------
-- Seed configuration: initial package prices/durations and empty payment
-- account placeholders. Admin edits them later; ON CONFLICT keeps re-runs and
-- existing production values untouched.
-- ---------------------------------------------------------------------------
insert into public.revenue_packages (id, slug, kind, active, price_tzs, duration_days, sort, data) values
('revpkg-sub-basic', 'basic', 'subscription', true, 0, 0, 1, '{
  "name": {"en": "Basic", "sw": "Msingi"},
  "description": {"en": "Free listing for every verified MY DAY vendor.", "sw": "Orodha ya bure kwa kila muuzaji wa MY DAY aliyethibitishwa."},
  "benefits": [
    {"en": "Verified business profile on the marketplace", "sw": "Wasifu wa biashara uliothibitishwa kwenye soko"},
    {"en": "Up to 10 portfolio images", "sw": "Hadi picha 10 za kwingineko"},
    {"en": "Standard placement in search and categories", "sw": "Nafasi ya kawaida kwenye utafutaji na kategoria"}
  ],
  "features": {"badge": "", "priorityWeight": 0, "maxPortfolioImages": 10, "increasedVisibility": false, "priorityPlacement": false, "featuredProfile": false}
}'::jsonb),
('revpkg-sub-premium', 'premium', 'subscription', true, 20000, 30, 2, '{
  "name": {"en": "Premium", "sw": "Premium"},
  "description": {"en": "More visibility, a Premium badge and extra portfolio space.", "sw": "Mwonekano zaidi, beji ya Premium na nafasi zaidi ya kwingineko."},
  "benefits": [
    {"en": "Promotional Premium badge on your listings", "sw": "Beji ya promosheni ya Premium kwenye orodha yako"},
    {"en": "Increased visibility in marketplace search and categories", "sw": "Mwonekano zaidi kwenye utafutaji na kategoria za soko"},
    {"en": "Priority placement in recommended vendors", "sw": "Nafasi ya kipaumbele kwenye watoa huduma wanaopendekezwa"},
    {"en": "Up to 30 portfolio images", "sw": "Hadi picha 30 za kwingineko"},
    {"en": "Additional business profile features", "sw": "Vipengele zaidi vya wasifu wa biashara"}
  ],
  "features": {"badge": "Premium", "priorityWeight": 20, "maxPortfolioImages": 30, "increasedVisibility": true, "priorityPlacement": true, "featuredProfile": true}
}'::jsonb),
('revpkg-sub-business', 'business', 'subscription', true, 50000, 30, 3, '{
  "name": {"en": "Business", "sw": "Biashara"},
  "description": {"en": "Maximum visibility and a Business badge for growing teams.", "sw": "Mwonekano wa juu zaidi na beji ya Biashara kwa timu zinazokua."},
  "benefits": [
    {"en": "Promotional Business badge on your listings", "sw": "Beji ya promosheni ya Biashara kwenye orodha yako"},
    {"en": "Highest visibility in marketplace search and categories", "sw": "Mwonekano wa juu zaidi kwenye utafutaji na kategoria za soko"},
    {"en": "Top priority placement in recommended vendors", "sw": "Nafasi ya kipaumbele cha juu kwenye watoa huduma wanaopendekezwa"},
    {"en": "Up to 100 portfolio images", "sw": "Hadi picha 100 za kwingineko"},
    {"en": "Full set of business profile features", "sw": "Seti kamili ya vipengele vya wasifu wa biashara"}
  ],
  "features": {"badge": "Business", "priorityWeight": 40, "maxPortfolioImages": 100, "increasedVisibility": true, "priorityPlacement": true, "featuredProfile": true}
}'::jsonb),
('revpkg-feat-home', 'featured-homepage', 'featured', true, 30000, 30, 4, '{
  "name": {"en": "Homepage Featured Placement", "sw": "Nafasi ya Kipekee ya Ukurasa wa Nyumbani"},
  "description": {"en": "A clearly labelled Featured placement on the MY DAY homepage.", "sw": "Nafasi ya Kipekee iliyoandikwa wazi kwenye ukurasa wa nyumbani wa MY DAY."},
  "benefits": [
    {"en": "Featured section on the homepage", "sw": "Sehemu ya watoa huduma waliyoangaziwa kwenye ukurasa wa nyumbani"},
    {"en": "Priority position above standard listings", "sw": "Nafasi ya kipaumbele juu ya orodha za kawaida"},
    {"en": "Clearly labelled placement that expires automatically", "sw": "Nafasi iliyoandikwa wazi inayoisha kiotomatiki"}
  ],
  "features": {"badge": "Featured", "priorityWeight": 100, "maxPortfolioImages": 0, "increasedVisibility": true, "priorityPlacement": true, "featuredProfile": false}
}'::jsonb),
('revpkg-feat-cat', 'featured-category', 'featured', true, 15000, 30, 5, '{
  "name": {"en": "Category Featured Placement", "sw": "Nafasi ya Kipekee ya Kategoria"},
  "description": {"en": "A Featured placement in one wedding service category.", "sw": "Nafasi ya Kipekee katika kategoria moja ya huduma za harusi."},
  "benefits": [
    {"en": "Featured placement on your chosen category page", "sw": "Nafasi ya Kipekee kwenye ukurasa wa kategoria uliyochagua"},
    {"en": "Priority position in category listings", "sw": "Nafasi ya kipaumbele kwenye orodha za kategoria"},
    {"en": "Clearly labelled placement that expires automatically", "sw": "Nafasi iliyoandikwa wazi inayoisha kiotomatiki"}
  ],
  "features": {"badge": "Featured", "priorityWeight": 80, "maxPortfolioImages": 0, "increasedVisibility": true, "priorityPlacement": true, "featuredProfile": false}
}'::jsonb),
('revpkg-ad-home', 'homepage-banner-ad', 'advertising', true, 50000, 14, 6, '{
  "name": {"en": "Homepage Banner Advertising", "sw": "Matangazo ya Bango la Ukurasa wa Nyumbani"},
  "description": {"en": "A managed advertising banner on the MY DAY homepage.", "sw": "Bango la matangazo linalosimamiwa kwenye ukurasa wa nyumbani wa MY DAY."},
  "benefits": [
    {"en": "Banner placement on the homepage", "sw": "Nafasi ya bango kwenye ukurasa wa nyumbani"},
    {"en": "Clear Advertisement label", "sw": "Lebo wazi ya Tangazo"},
    {"en": "Start and end dates set after payment verification", "sw": "Tarehe za kuanza na kuisha huwekwa baada ya uthibitishaji wa malipo"}
  ],
  "defaultPlacement": "homepage_banner",
  "features": {"badge": "", "priorityWeight": 0, "maxPortfolioImages": 0, "increasedVisibility": false, "priorityPlacement": false, "featuredProfile": false}
}'::jsonb),
('revpkg-ad-market', 'marketplace-banner-ad', 'advertising', true, 35000, 14, 7, '{
  "name": {"en": "Marketplace Banner Advertising", "sw": "Matangazo ya Bango la Soko"},
  "description": {"en": "A managed advertising banner on the vendor marketplace.", "sw": "Bango la matangazo linalosimamiwa kwenye soko la watoa huduma."},
  "benefits": [
    {"en": "Banner placement on the marketplace page", "sw": "Nafasi ya bango kwenye ukurasa wa soko"},
    {"en": "Clear Advertisement label", "sw": "Lebo wazi ya Tangazo"},
    {"en": "Start and end dates set after payment verification", "sw": "Tarehe za kuanza na kuisha huwekwa baada ya uthibitishaji wa malipo"}
  ],
  "defaultPlacement": "marketplace_banner",
  "features": {"badge": "", "priorityWeight": 0, "maxPortfolioImages": 0, "increasedVisibility": false, "priorityPlacement": false, "featuredProfile": false}
}'::jsonb),
('revpkg-plan-consult', 'premium-planning-consultation', 'planning_service', true, 50000, 0, 8, '{
  "name": {"en": "Premium Wedding Planning Consultation", "sw": "Ushauri wa Kipekee wa Kupanga Harusi"},
  "description": {"en": "A private planning session with a MY DAY wedding planner. Optional paid service; the free AI Planner stays free.", "sw": "Kikao cha faragha cha kupanga na mpangaji wa harusi wa MY DAY. Huduma ya hiari ya kulipia; AI Planner ya bure inabaki bure."},
  "benefits": [
    {"en": "Dedicated planning consultation with a MY DAY planner", "sw": "Ushauri wa kupanga na mpangaji wa MY DAY"},
    {"en": "Budget and vendor shortlist review", "sw": "Mapitio ya bajeti na orodha fupi ya watoa huduma"},
    {"en": "Action plan you can apply in the free AI Planner", "sw": "Mpango wa utekelezaji unaoweza kutumia kwenye AI Planner ya bure"}
  ],
  "features": {"badge": "", "priorityWeight": 0, "maxPortfolioImages": 0, "increasedVisibility": false, "priorityPlacement": false, "featuredProfile": false}
}'::jsonb),
('revpkg-plan-coord', 'wedding-day-coordination', 'planning_service', true, 250000, 0, 9, '{
  "name": {"en": "Premium Wedding Day Coordination", "sw": "Uratibu wa Kipekee wa Siku ya Harusi"},
  "description": {"en": "Coordinated support for your wedding day from the MY DAY planning team. Optional paid service.", "sw": "Msaada wa uratibu wa siku ya harusi kutoka timu ya kupanga ya MY DAY. Huduma ya hiari ya kulipia."},
  "benefits": [
    {"en": "Wedding day timeline coordination", "sw": "Uratibu wa ratiba ya siku ya harusi"},
    {"en": "Supplier check-ins and on-day support", "sw": "Mawasiliano na watoa huduma na msaada wa siku husika"},
    {"en": "Works alongside your free MY DAY AI Planner plan", "sw": "Hufanya kazi pamoja na mpango wako wa bure wa AI Planner"}
  ],
  "features": {"badge": "", "priorityWeight": 0, "maxPortfolioImages": 0, "increasedVisibility": false, "priorityPlacement": false, "featuredProfile": false}
}'::jsonb)
on conflict (id) do nothing;

insert into public.revenue_settings (id, data) values
('payment_instructions', '{
  "methods": {
    "mpesa": {"enabled": false, "accountName": "", "phone": "", "instructions": {"en": "Send the exact package amount by M-Pesa, then enter the transaction reference below.", "sw": "Tuma kiasi kamili cha kifurushi kwa M-Pesa, kisha uweke kumbukumbu ya muamala hapa chini."}},
    "mixx": {"enabled": false, "accountName": "", "phone": "", "instructions": {"en": "Send the exact package amount by Mixx by Yas, then enter the transaction reference below.", "sw": "Tuma kiasi kamili cha kifurushi kwa Mixx by Yas, kisha uweke kumbukumbu ya muamala hapa chini."}},
    "airtel_money": {"enabled": false, "accountName": "", "phone": "", "instructions": {"en": "Send the exact package amount by Airtel Money, then enter the transaction reference below.", "sw": "Tuma kiasi kamili cha kifurushi kwa Airtel Money, kisha uweke kumbukumbu ya muamala hapa chini."}},
    "bank_transfer": {"enabled": false, "bankName": "", "accountName": "", "accountNumber": "", "branch": "", "instructions": {"en": "Transfer the exact package amount to the bank account above, then enter the bank reference below.", "sw": "Hamisha kiasi kamili cha kifurushi kwenye akaunti ya benki hapo juu, kisha uweke kumbukumbu ya benki hapa chini."}},
    "cash": {"enabled": false, "officeAddress": "", "contactPhone": "", "instructions": {"en": "Pay in person at the MY DAY office and enter the receipt reference below.", "sw": "Lipa ana kwa ana ofisi ya MY DAY kisha uweke kumbukumbu ya risiti hapa chini."}}
  }
}'::jsonb)
on conflict (id) do nothing;
