-- 0005: Restrict all financial operations to the Super Admin role.
-- Ordinary admins keep marketplace/vendor/booking access but lose Revenue Management.

-- Super admin implies admin at the database level, so all existing admin
-- policies keep working for super admins without special-casing.
create or replace function public.is_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(public.current_global_role() in ('admin', 'super_admin'), false);
$function$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select coalesce(public.current_global_role() = 'super_admin', false);
$function$;

-- Revenue tables: financial authority is super-admin only.
drop policy if exists revenue_packages_select on public.revenue_packages;
create policy revenue_packages_select on public.revenue_packages for select
  using (active or public.is_super_admin());

drop policy if exists vendor_subscriptions_select on public.vendor_subscriptions;
create policy vendor_subscriptions_select on public.vendor_subscriptions for select
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.vendors v
      where v.id = vendor_subscriptions.vendor_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists featured_listings_select on public.featured_listings;
create policy featured_listings_select on public.featured_listings for select
  using (
    public.is_super_admin()
    or (status = 'active' and starts_at <= now() and ends_at > now())
    or exists (
      select 1 from public.vendors v
      where v.id = featured_listings.vendor_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists advertising_campaigns_select on public.advertising_campaigns;
create policy advertising_campaigns_select on public.advertising_campaigns for select
  using (
    public.is_super_admin()
    or (status = 'active' and starts_at <= now() and ends_at > now())
  );

drop policy if exists payment_requests_select on public.payment_requests;
create policy payment_requests_select on public.payment_requests for select
  using (
    public.is_super_admin()
    or requester_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = payment_requests.vendor_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists payment_verifications_select on public.payment_verifications;
create policy payment_verifications_select on public.payment_verifications for select
  using (
    public.is_super_admin()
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

drop policy if exists revenue_transactions_select on public.revenue_transactions;
create policy revenue_transactions_select on public.revenue_transactions for select
  using (
    public.is_super_admin()
    or requester_id = auth.uid()
    or exists (
      select 1 from public.vendors v
      where v.id = revenue_transactions.vendor_id and v.owner_id = auth.uid()
    )
  );

drop policy if exists revenue_audit_logs_select on public.revenue_audit_logs;
create policy revenue_audit_logs_select on public.revenue_audit_logs for select
  using (public.is_super_admin());

drop policy if exists revenue_settings_admin_all on public.revenue_settings;
create policy revenue_settings_admin_all on public.revenue_settings for all
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Allow the new super_admin role in profiles.
alter table public.profiles drop constraint if exists profiles_global_role_check;
alter table public.profiles add constraint profiles_global_role_check
  check (global_role = any (array['customer'::text, 'vendor'::text, 'admin'::text, 'super_admin'::text]));

-- Match the helper grants in 0001 so clients can call the new helper from RLS.
grant execute on function public.is_super_admin() to anon, authenticated;
