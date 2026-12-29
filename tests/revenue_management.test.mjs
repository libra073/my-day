// tests/revenue_management.test.mjs
// Revenue Management System: manual payments, subscriptions, featured listings,
// advertising, planning services, expiry, isolation, RLS-facing API security.
// Run: node tests/revenue_management.test.mjs

import assert from 'node:assert/strict';
import { createApiServer } from '../server/server.js';
import { resetDatabase, loadDatabase, saveDatabase } from '../server/db.js';
import { resetRateLimits } from '../server/routes.js';
import { seedUser, seedVendor } from './fixtures.mjs';

let server;
let baseUrl;
let passed = 0;
let failed = 0;
const failures = [];

function pass(msg) { passed++; console.log(`  PASS: ${msg}`); }
function fail(msg, err) { failed++; failures.push({ msg, err }); console.error(`  FAIL: ${msg}`); console.error(err); }

async function request(path, { method = 'GET', token = null, body } = {}) {
  const headers = { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function runTests() {
  resetDatabase();
  resetRateLimits();

  const superAdmin = seedUser({ name: 'Revenue Super Admin', email: 'superadmin.rev@myday.test', globalRole: 'super_admin' });
  const ordinaryAdmin = seedUser({ name: 'Ordinary Admin', email: 'admin.ordinary@myday.test', globalRole: 'admin' });
  const vendorUserA = seedUser({ name: 'Amina Vendor', email: 'vendor.a@myday.test', globalRole: 'provider', phone: '+255700000001' });
  const vendorUserB = seedUser({ name: 'Baraka Vendor', email: 'vendor.b@myday.test', globalRole: 'provider', phone: '+255700000002' });
  const customer = seedUser({ name: 'Neema Customer', email: 'customer.rev@myday.test', globalRole: 'customer', phone: '+255700000003' });
  const customer2 = seedUser({ name: 'Other Customer', email: 'customer2.rev@myday.test', globalRole: 'customer' });

  const vendorA = seedVendor({ id: 'rev-vendor-a', name: 'Amina Decor', category: 'wapambaji', ownerId: vendorUserA.user.id });
  const vendorB = seedVendor({ id: 'rev-vendor-b', name: 'Baraka Venue', category: 'kumbi', ownerId: vendorUserB.user.id });

  server = createApiServer();
  await new Promise(resolve => server.listen(0, () => {
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    resolve();
  }));

  try {
    console.log('\n--- 1. Packages & configuration ---');
    {
      const res = await request('/api/revenue/packages');
      assert.equal(res.status, 200);
      assert.ok(res.data.packages.length >= 8);
      const basic = res.data.packages.find(p => p.slug === 'basic');
      const premium = res.data.packages.find(p => p.slug === 'premium');
      const business = res.data.packages.find(p => p.slug === 'business');
      assert.equal(basic.priceTzs, 0);
      assert.equal(premium.priceTzs, 20000);
      assert.equal(business.priceTzs, 50000);
      assert.ok(premium.features.badge && premium.features.maxPortfolioImages > basic.features.maxPortfolioImages);
      assert.ok(!JSON.stringify(res.data).includes('accountNumber'));
      pass('Public package catalogue returns seeded configurable plans without payment instructions');
    }

    {
      const priceEdit = await request('/api/revenue/packages/revpkg-sub-premium', {
        method: 'PATCH', token: superAdmin.token, body: { priceTzs: 25000, durationDays: 30 },
      });
      assert.equal(priceEdit.status, 200);
      assert.equal(priceEdit.data.package.priceTzs, 25000);
      const publicList = await request('/api/revenue/packages');
      assert.equal(publicList.data.packages.find(p => p.id === 'revpkg-sub-premium').priceTzs, 25000);
      pass('Super Admin can change package price; public price reflects config');
    }

    {
      const denyCreate = await request('/api/revenue/packages', {
        method: 'POST', token: customer.token, body: { slug: 'bad-plan', kind: 'subscription', name: { en: 'X', sw: 'X' }, priceTzs: 1000, durationDays: 30 },
      });
      assert.equal(denyCreate.status, 403);
      const newPkg = await request('/api/revenue/packages', {
        method: 'POST', token: superAdmin.token,
        body: {
          slug: 'custom-planning-plus', kind: 'planning_service',
          name: { en: 'Custom Planning Plus', sw: 'Mpango Maalum Plus' },
          description: { en: 'Extra planning', sw: 'Upangaji wa ziada' },
          priceTzs: 75000, durationDays: 0,
          benefits: [{ en: 'Custom benefit', sw: 'Faida maalum' }],
        },
      });
      assert.equal(newPkg.status, 201);
      assert.equal(newPkg.data.package.priceTzs, 75000);
      pass('Only the Super Admin can create packages; new configurable planning package works');
    }

    console.log('\n--- 2. Payment instructions sensitivity ---');
    {
      const anon = await request('/api/revenue/payment-instructions');
      assert.equal(anon.status, 401);
      const nonAdmin = await request('/api/revenue/payment-instructions', { token: vendorUserA.token });
      assert.equal(nonAdmin.status, 403);
      const ordinary = await request('/api/revenue/payment-instructions', { token: ordinaryAdmin.token });
      assert.equal(ordinary.status, 403);
      const unconfigured = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserA.token,
        body: { packageId: 'revpkg-sub-premium', method: 'mpesa', targetData: {} },
      });
      assert.equal(unconfigured.status, 422, 'Unconfigured method must not accept payment requests');
      const update = await request('/api/revenue/payment-instructions', {
        method: 'PATCH', token: superAdmin.token,
        body: {
          methods: {
            mpesa: { enabled: true, accountName: 'MY DAY Ltd', phone: '255700999888', instructions: { en: 'Use M-Pesa number.', sw: 'Tumia namba ya M-Pesa.' } },
            mixx: { enabled: true, accountName: 'MY DAY Ltd', phone: '255700999777' },
            airtel_money: { enabled: true, accountName: 'MY DAY Ltd', phone: '255700999666' },
            bank_transfer: { enabled: true, bankName: 'Test Bank', accountName: 'MY DAY Ltd', accountNumber: '0123456789', branch: 'Dar' },
            cash: { enabled: true, officeAddress: 'Mbezi Beach, Dar es Salaam', contactPhone: '+255700999555' },
          },
        },
      });
      assert.equal(update.status, 200);
      assert.equal(update.data.paymentInstructions.methods.mpesa.configured, true);
      const publicPackages = await request('/api/revenue/packages');
      assert.ok(!JSON.stringify(publicPackages.data).includes('255700999888'));
      assert.ok(!JSON.stringify(publicPackages.data).includes('0123456789'));
      pass('Payment account details require the Super Admin; public package catalogue never leaks them');
    }

    console.log('\n--- 3. Unauthorized revenue access ---');
    {
      for (const path of ['/api/revenue/dashboard', '/api/revenue/campaigns', '/api/revenue/audit', '/api/revenue/featured']) {
        const anon = await request(path);
        assert.equal(anon.status, 401, `${path} anon should be 401`);
        const nonAdmin = await request(path, { token: vendorUserA.token });
        assert.equal(nonAdmin.status, 403, `${path} vendor should be 403`);
        const ordinary = await request(path, { token: ordinaryAdmin.token });
        assert.equal(ordinary.status, 403, `${path} ordinary admin should be 403`);
        const ok = await request(path, { token: superAdmin.token });
        assert.equal(ok.status, 200, `${path} super admin should be 200`);
      }
      pass('Revenue endpoints reject anonymous, vendor and ordinary admin callers');
    }

    console.log('\n--- 4. Package selection, manual submission, pending state ---');
    let subRequestA;
    {
      const forbidden = await request('/api/revenue/payment-requests', {
        method: 'POST', token: customer.token,
        body: { packageId: 'revpkg-sub-premium', method: 'mpesa', targetData: {} },
      });
      assert.equal(forbidden.status, 403, 'Customer cannot buy vendor subscription');

      const create = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserA.token,
        body: { packageId: 'revpkg-sub-premium', method: 'mpesa', targetData: {} },
      });
      assert.equal(create.status, 201);
      subRequestA = create.data.paymentRequest;
      assert.equal(subRequestA.status, 'awaiting_details');
      assert.equal(subRequestA.amountTzs, 25000);
      assert.equal(create.data.paymentInstructions.phone, '255700999888');
      assert.equal(subRequestA.packageId, 'revpkg-sub-premium');
      pass('Vendor selects paid package; server creates awaiting_details request with own instructions');

      const submit = await request(`/api/revenue/payment-requests/${subRequestA.id}/submit-reference`, {
        method: 'POST', token: vendorUserA.token,
        body: { payerName: 'Amina Vendor', payerPhone: '+255700000001', txnRef: 'MP-REV-0001', paymentDetails: { accountName: 'Amina', paidAt: '2026-12-26' } },
      });
      assert.equal(submit.status, 200);
      assert.equal(submit.data.paymentRequest.status, 'pending_verification');
      assert.equal(submit.data.paymentRequest.txnRef, 'MP-REV-0001');

      const vendorsAfter = await request('/api/vendors');
      const decorated = vendorsAfter.data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decorated.premiumBadge, null);
      assert.equal(decorated.subscription, null);
      const subs = await request('/api/revenue/subscriptions', { token: vendorUserA.token });
      assert.equal(subs.data.subscriptions.length, 0);
      const tx = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(tx.data.summary.pendingVerificationCount, 1);
      assert.equal(tx.data.summary.pendingVerificationAmountTzs, 25000);
      assert.equal(tx.data.summary.totalRevenueCollected, 0);
      assert.equal(tx.data.transactions.length, 0);
      pass('Submitting reference sets pending_verification only; no activation, no collected revenue');
    }

    console.log('\n--- 5. Vendor isolation ---');
    let requestB;
    {
      // Vendor B creates an advertising request as customer? use vendor B advertising purchase.
      const createB = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserB.token,
        body: {
          packageId: 'revpkg-ad-home', method: 'bank_transfer',
          targetData: { advertiserName: 'Baraka Venue', advertiserContact: '+255700000002', title: 'Baraka Wedding Expo', description: 'Open day', placement: 'homepage_banner' },
        },
      });
      assert.equal(createB.status, 201);
      requestB = createB.data.paymentRequest;
      const peek = await request(`/api/revenue/payment-requests/${requestB.id}`, { token: vendorUserA.token });
      assert.equal(peek.status, 403);
      const listA = await request('/api/revenue/payment-requests', { token: vendorUserA.token });
      assert.ok(listA.data.paymentRequests.every(r => r.id !== requestB.id));
      assert.ok(listA.data.paymentRequests.some(r => r.id === subRequestA.id));
      const listB = await request('/api/revenue/payment-requests', { token: vendorUserB.token });
      assert.ok(listB.data.paymentRequests.every(r => r.id !== subRequestA.id));
      const dup = await request(`/api/revenue/payment-requests/${requestB.id}/submit-reference`, {
        method: 'POST', token: vendorUserB.token,
        body: { payerName: 'Baraka', txnRef: 'mp-rev-0001' },
      });
      assert.equal(dup.status, 409, 'Duplicate payment reference must be rejected case-insensitively');
      pass('Vendors cannot access or list another vendor\'s payments; duplicate references are blocked');
    }

    console.log('\n--- 6. Super Admin rejection ---');
    {
      const noReason = await request(`/api/revenue/payment-requests/${subRequestA.id}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'reject', note: '' },
      });
      assert.equal(noReason.status, 422);
      const reject = await request(`/api/revenue/payment-requests/${subRequestA.id}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'reject', note: 'Reference not found on statement' },
      });
      assert.equal(reject.status, 200);
      assert.equal(reject.data.paymentRequest.status, 'rejected');
      assert.equal(reject.data.paymentRequest.rejectionReason, 'Reference not found on statement');
      const tx = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(tx.data.summary.totalRevenueCollected, 0);
      assert.equal(tx.data.summary.pendingVerificationCount, 0);
      const again = await request(`/api/revenue/payment-requests/${subRequestA.id}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve' },
      });
      assert.equal(again.status, 409);
      pass('Rejection requires a reason, records no revenue and cannot be reviewed twice');
    }

    console.log('\n--- 7. Subscription approval, activation and upgrade ---');
    let premiumSubId;
    {
      const create = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserA.token,
        body: { packageId: 'revpkg-sub-premium', method: 'mpesa', targetData: {} },
      });
      const reqId = create.data.paymentRequest.id;
      await request(`/api/revenue/payment-requests/${reqId}/submit-reference`, {
        method: 'POST', token: vendorUserA.token,
        body: { payerName: 'Amina Vendor', txnRef: 'MP-REV-0002' },
      });
      const approve = await request(`/api/revenue/payment-requests/${reqId}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve', note: 'Statement matched' },
      });
      assert.equal(approve.status, 200);
      assert.equal(approve.data.paymentRequest.status, 'approved');
      assert.equal(approve.data.activation.kind, 'subscription');
      assert.equal(approve.data.activation.action, 'activated');
      premiumSubId = approve.data.activation.subscriptionId;

      const vendors = await request('/api/vendors');
      const decorated = vendors.data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decorated.premiumBadge, 'Premium');
      assert.equal(decorated.priorityScore, 20);
      assert.equal(decorated.subscription.features.maxPortfolioImages, 30);

      const my = await request('/api/revenue/my', { token: vendorUserA.token });
      assert.equal(my.data.activeSubscription.id, premiumSubId);
      assert.equal(my.data.activeSubscription.packageId, 'revpkg-sub-premium');
      assert.ok(new Date(my.data.activeSubscription.endsAt).getTime() > Date.now() + 29 * 86400000);

      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dash.data.summary.totalRevenueCollected, 25000);
      assert.equal(dash.data.summary.revenueThisMonth, 25000);
      assert.equal(dash.data.summary.revenueThisYear, 25000);
      assert.equal(dash.data.summary.activePremiumSubscriptions, 1);
      assert.equal(dash.data.breakdownBySource.subscription, 25000);
      assert.equal(dash.data.breakdownByMethod.mpesa, 25000);
      assert.equal(dash.data.transactions.length, 1);
      assert.equal(dash.data.transactions[0].txnRef, 'MP-REV-0002');
      pass('Super Admin approval activates subscription, decorates vendor benefits and records collected revenue');

      // Upgrade to Business
      const createBiz = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserA.token,
        body: { packageId: 'revpkg-sub-business', method: 'mixx', targetData: {} },
      });
      const bizId = createBiz.data.paymentRequest.id;
      await request(`/api/revenue/payment-requests/${bizId}/submit-reference`, {
        method: 'POST', token: vendorUserA.token, body: { payerName: 'Amina Vendor', txnRef: 'MIX-REV-0003' },
      });
      const approveBiz = await request(`/api/revenue/payment-requests/${bizId}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve' },
      });
      assert.equal(approveBiz.status, 200);
      assert.equal(approveBiz.data.activation.action, 'upgraded');
      const subsList = await request('/api/revenue/subscriptions', { token: vendorUserA.token });
      assert.equal(subsList.data.subscriptions.filter(s => s.status === 'active').length, 1);
      assert.equal(subsList.data.subscriptions.find(s => s.id === premiumSubId).status, 'expired');
      const decoratedBiz = (await request('/api/vendors')).data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decoratedBiz.premiumBadge, 'Business');
      assert.equal(decoratedBiz.priorityScore, 40);
      const dashBiz = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dashBiz.data.summary.totalRevenueCollected, 75000);
      assert.equal(dashBiz.data.breakdownByMethod.mpesa, 25000);
      assert.equal(dashBiz.data.breakdownByMethod.mixx, 50000);
      pass('Upgrade replaces active subscription, removes old privileges and updates revenue breakdown');
    }

    console.log('\n--- 8. Featured listing approval, public placement and expiry ---');
    let featuredId;
    {
      const create = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserA.token,
        body: { packageId: 'revpkg-feat-home', method: 'mpesa', targetData: { placement: 'homepage' } },
      });
      assert.equal(create.status, 201);
      const id = create.data.paymentRequest.id;
      await request(`/api/revenue/payment-requests/${id}/submit-reference`, {
        method: 'POST', token: vendorUserA.token, body: { payerName: 'Amina', txnRef: 'MP-REV-0004' },
      });
      const approve = await request(`/api/revenue/payment-requests/${id}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve' },
      });
      assert.equal(approve.status, 200);
      featuredId = approve.data.activation.featuredListingId;
      const pub = await request('/api/revenue/public/featured?placement=homepage');
      assert.equal(pub.status, 200);
      assert.ok(pub.data.listings.some(l => l.id === featuredId && l.vendorId === vendorA.id));
      assert.equal(pub.data.listings[0].vendor.name, 'Amina Decor');
      const decorated = (await request('/api/vendors')).data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decorated.isFeatured, true);
      assert.equal(decorated.priorityScore, 140);
      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dash.data.summary.totalRevenueCollected, 105000);
      assert.equal(dash.data.summary.activeFeaturedListings, 1);
      assert.equal(dash.data.breakdownBySource.featured, 30000);
      pass('Featured listing activates on approval and appears in live public placements with priority');
    }

    console.log('\n--- 9. Expiry, notifications and automatic privilege removal ---');
    {
      const db = loadDatabase();
      const sub = db.vendor_subscriptions.find(s => s.vendorId === vendorA.id && s.status === 'active');
      sub.endsAt = daysFromNow(-1);
      const listing = db.featured_listings.find(l => l.id === featuredId);
      listing.endsAt = daysFromNow(-1);
      await saveDatabase();

      const decorated = (await request('/api/vendors')).data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decorated.premiumBadge, null);
      assert.equal(decorated.subscription, null);
      assert.equal(decorated.isFeatured, false);
      assert.equal(decorated.featuredPlacement, null);
      assert.equal(decorated.priorityScore, 0);

      const pub = await request('/api/revenue/public/featured?placement=homepage');
      assert.ok(!pub.data.listings.some(l => l.id === featuredId));

      const my = await request('/api/revenue/my', { token: vendorUserA.token });
      assert.equal(my.data.activeSubscription, null);
      assert.ok(my.data.subscriptionHistory.some(s => s.id === sub.id && s.status === 'expired'));
      assert.ok(my.data.featuredListings.some(l => l.id === featuredId && l.status === 'expired'));
      assert.ok(my.data.notifications.some(n => n.type === 'subscription_expired' && n.entityId === sub.id));

      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dash.data.summary.activePremiumSubscriptions, 0);
      assert.equal(dash.data.summary.activeFeaturedListings, 0);
      assert.equal(dash.data.summary.totalRevenueCollected, 105000, 'Expiry must not remove collected revenue');
      pass('Expired subscription and featured listing lose all public privileges; expiry notification recorded');
    }

    console.log('\n--- 10. Manual Super Admin extension ---');
    {
      const subs = await request('/api/revenue/subscriptions', { token: superAdmin.token });
      const expiredSub = subs.data.subscriptions.find(s => s.vendorId === vendorA.id);
      const extend = await request(`/api/revenue/subscriptions/${expiredSub.id}/extend`, {
        method: 'POST', token: superAdmin.token, body: { days: 10, note: 'Goodwill extension' },
      });
      assert.equal(extend.status, 200);
      assert.equal(extend.data.subscription.status, 'active');
      const newEnds = new Date(extend.data.subscription.endsAt).getTime();
      assert.ok(newEnds > Date.now() + 9 * 86400000 && newEnds < Date.now() + 11 * 86400000);
      const decorated = (await request('/api/vendors')).data.vendors.find(v => v.id === vendorA.id);
      assert.equal(decorated.premiumBadge, 'Business');
      const nonAdmin = await request(`/api/revenue/subscriptions/${expiredSub.id}/extend`, {
        method: 'POST', token: vendorUserA.token, body: { days: 30 },
      });
      assert.equal(nonAdmin.status, 403);
      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.ok(dash.data.summary.activePremiumSubscriptions >= 1);
      pass('Super Admin can extend an expired subscription; vendor cannot; active subscription is restored');
    }

    console.log('\n--- 11. Advertising workflow and Super Admin campaign management ---');
    {
      // Pending advertising request B from earlier
      const submitB = await request(`/api/revenue/payment-requests/${requestB.id}/submit-reference`, {
        method: 'POST', token: vendorUserB.token,
        body: { payerName: 'Baraka Venue', txnRef: 'BANK-REV-0005' },
      });
      assert.equal(submitB.status, 200);
      const approveB = await request(`/api/revenue/payment-requests/${requestB.id}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve' },
      });
      assert.equal(approveB.status, 200);
      assert.equal(approveB.data.activation.kind, 'advertising');
      const pub = await request('/api/revenue/public/campaigns?placement=homepage_banner');
      assert.equal(pub.status, 200);
      const live = pub.data.campaigns.find(c => c.id === approveB.data.activation.campaignId);
      assert.ok(live);
      assert.equal(live.title, 'Baraka Wedding Expo');
      assert.equal(live.advertiserContact, undefined);
      assert.equal(live.advertiserEmail, undefined);
      assert.equal(live.priceTzs, undefined);

      const createCampaign = await request('/api/revenue/campaigns', {
        method: 'POST', token: superAdmin.token,
        body: {
          advertiserName: 'Serengeti Bridal', advertiserContact: '+255711111111', advertiserEmail: 'ads@serengeti.test',
          title: 'Serengeti Bridal Fair', description: 'Annual fair', placement: 'marketplace_banner',
          category: 'saloon', priceTzs: 40000, startsAt: daysFromNow(2), endsAt: daysFromNow(16),
        },
      });
      assert.equal(createCampaign.status, 201);
      const cid = createCampaign.data.campaign.id;
      assert.equal(createCampaign.data.campaign.status, 'scheduled');
      const patch = await request(`/api/revenue/campaigns/${cid}`, {
        method: 'PATCH', token: superAdmin.token, body: { priceTzs: 45000, note: 'Negotiated rate' },
      });
      assert.equal(patch.status, 200);
      assert.equal(patch.data.campaign.priceTzs, 45000);
      const all = await request('/api/revenue/campaigns', { token: superAdmin.token });
      assert.equal(all.data.campaigns.find(c => c.id === cid).advertiserEmail, 'ads@serengeti.test');
      const noneLive = await request('/api/revenue/public/campaigns?placement=marketplace_banner');
      assert.ok(!noneLive.data.campaigns.some(c => c.id === cid), 'Scheduled campaign is not public yet');
      const cancel = await request(`/api/revenue/campaigns/${cid}`, {
        method: 'PATCH', token: superAdmin.token, body: { action: 'cancel' },
      });
      assert.equal(cancel.data.campaign.status, 'cancelled');
      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dash.data.summary.activeAdvertisingCampaigns, 1);
      assert.equal(dash.data.breakdownBySource.advertising, 50000);
      pass('Advertising approval auto-activates campaign; public view hides contact and price; Super Admin tracks campaigns');
    }

    console.log('\n--- 12. Planning services and customer isolation ---');
    let planRequestId;
    {
      const create = await request('/api/revenue/payment-requests', {
        method: 'POST', token: customer.token,
        body: {
          packageId: 'revpkg-plan-consult', method: 'mpesa',
          targetData: { eventDate: '2027-06-12', location: 'Dar es Salaam', guests: 250, notes: 'Beach wedding' },
        },
      });
      assert.equal(create.status, 201);
      planRequestId = create.data.paymentRequest.id;
      assert.equal(create.data.paymentRequest.amountTzs, 50000);
      await request(`/api/revenue/payment-requests/${planRequestId}/submit-reference`, {
        method: 'POST', token: customer.token, body: { payerName: 'Neema Customer', txnRef: 'MP-REV-0006' },
      });
      const approve = await request(`/api/revenue/payment-requests/${planRequestId}/review`, {
        method: 'POST', token: superAdmin.token, body: { decision: 'approve' },
      });
      assert.equal(approve.status, 200);
      assert.equal(approve.data.activation.kind, 'planning_service');
      const otherCustomer = await request(`/api/revenue/payment-requests/${planRequestId}`, { token: customer2.token });
      assert.equal(otherCustomer.status, 403);
      const my = await request('/api/revenue/my', { token: customer.token });
      assert.ok(my.data.paymentRequests.some(r => r.id === planRequestId && r.status === 'approved'));
      assert.ok(my.data.transactions.some(t => t.paymentRequestId === planRequestId && t.sourceType === 'planning_service'));
      const vendorPeek = await request(`/api/revenue/payment-requests/${planRequestId}`, { token: vendorUserA.token });
      assert.equal(vendorPeek.status, 403);
      pass('Customer planning service purchase works; other customers and vendors cannot read it');
    }

    console.log('\n--- 13. Revenue calculations and date filtering ---');
    {
      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      // Collected: 25k (rejected no) + 50k upgrade + 30k featured + 50k advertising + 50k planning = 205k
      assert.equal(dash.data.summary.totalRevenueCollected, 205000);
      assert.equal(dash.data.summary.revenueThisMonth, 205000);
      assert.equal(dash.data.summary.revenueThisYear, 205000);
      assert.equal(dash.data.summary.pendingVerificationCount, 0);
      assert.equal(dash.data.summary.pendingVerificationAmountTzs, 0);
      assert.equal(dash.data.transactions.length, 5);
      assert.equal(dash.data.breakdownBySource.subscription, 75000);
      assert.equal(dash.data.breakdownBySource.featured, 30000);
      assert.equal(dash.data.breakdownBySource.advertising, 50000);
      assert.equal(dash.data.breakdownBySource.planning_service, 50000);
      assert.equal(dash.data.breakdownByMethod.mpesa, 105000); // 25k premium + 30k featured + 50k planning
      assert.equal(dash.data.breakdownByMethod.mixx, 50000);
      assert.equal(dash.data.breakdownByMethod.bank_transfer, 50000);
      assert.equal(dash.data.breakdownByMethod.airtel_money, undefined);

      const today = new Date().toISOString().slice(0, 10);
      const todayDash = await request(`/api/revenue/dashboard?from=${today}&to=${today}`, { token: superAdmin.token });
      assert.equal(todayDash.data.summary.filteredRevenueCollected, 205000);
      assert.equal(todayDash.data.summary.totalRevenueCollected, 205000);

      const future = '2099-01-01';
      const emptyRange = await request(`/api/revenue/dashboard?from=${future}`, { token: superAdmin.token });
      assert.equal(emptyRange.data.summary.filteredRevenueCollected, 0);
      assert.equal(emptyRange.data.summary.totalRevenueCollected, 205000);
      assert.equal(emptyRange.data.transactions.length, 0);
      assert.equal(emptyRange.data.summary.revenueThisYear, 205000);
      pass('Collected revenue, pending payments, breakdowns and date filters calculate correctly');
    }

    console.log('\n--- 14. Audit logs and pending vs collected distinction ---');
    {
      const pendingCreate = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserB.token,
        body: { packageId: 'revpkg-sub-basic', method: 'cash', targetData: {} },
      });
      assert.equal(pendingCreate.status, 422, 'Free Basic package does not create a payment request');

      const p2 = await request('/api/revenue/payment-requests', {
        method: 'POST', token: vendorUserB.token,
        body: { packageId: 'revpkg-sub-premium', method: 'airtel_money', targetData: {} },
      });
      assert.equal(p2.status, 201);
      await request(`/api/revenue/payment-requests/${p2.data.paymentRequest.id}/submit-reference`, {
        method: 'POST', token: vendorUserB.token, body: { payerName: 'Baraka', txnRef: 'AIRTEL-REV-0007' },
      });
      const dash = await request('/api/revenue/dashboard', { token: superAdmin.token });
      assert.equal(dash.data.summary.totalRevenueCollected, 205000);
      assert.equal(dash.data.summary.pendingVerificationCount, 1);
      assert.equal(dash.data.summary.pendingVerificationAmountTzs, 25000);
      assert.ok(dash.data.transactions.length === 5, 'Pending payment must not appear in revenue ledger');

      const audit = await request('/api/revenue/audit', { token: superAdmin.token });
      const actions = audit.data.auditLogs.map(a => a.action);
      for (const expected of ['payment_approved', 'payment_rejected', 'package_updated', 'payment_instructions_updated', 'subscription_extended', 'subscription_activated', 'featured_listing_activated', 'campaign_activated']) {
        assert.ok(actions.includes(expected), `Audit log should include ${expected}`);
      }
      const auditNonAdmin = await request('/api/revenue/audit', { token: vendorUserA.token });
      assert.equal(auditNonAdmin.status, 403);
      pass('Pending payments are separated from collected revenue; privileged changes are audited');
    }

    console.log('\n--- 15. Expiry notifications for vendor and Super Admin controls ---');
    {
      const db = loadDatabase();
      const sub = db.vendor_subscriptions.find(s => s.vendorId === vendorA.id && s.status === 'active');
      sub.endsAt = daysFromNow(3);
      await saveDatabase();
      // Any revenue read triggers sync and the 7-day expiring notification.
      const my = await request('/api/revenue/my', { token: vendorUserA.token });
      assert.ok(my.data.notifications.some(n => n.type === 'subscription_expiring' && n.entityId === sub.id));
      const unread = my.data.notifications.find(n => n.type === 'subscription_expiring' && n.entityId === sub.id);
      const markRead = await request(`/api/revenue/notifications/${unread.id}/read`, { method: 'POST', token: vendorUserA.token });
      assert.equal(markRead.status, 200);
      const markOther = await request(`/api/revenue/notifications/${unread.id}/read`, { method: 'POST', token: vendorUserB.token });
      assert.equal(markOther.status, 404);
      pass('Expiring subscriptions generate vendor notifications; only the owner can mark them read');
    }

    // Clean up the temporary server
  } catch (err) {
    fail('Unhandled test error', err);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

console.log('================================================================');
console.log('RUNNING REVENUE MANAGEMENT TESTS');
console.log('================================================================');

await runTests();

console.log(`\nREVENUE SUMMARY: ${passed} Passed, ${failed} Failed`);
if (failed > 0) {
  for (const f of failures) console.error(`- ${f.msg}: ${f.err?.message || f.err}`);
  process.exit(1);
}
