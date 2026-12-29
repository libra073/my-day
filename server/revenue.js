// MY DAY Revenue Management API (manual payments, no payment gateway).
//
// Revenue is recognised only when the Super Admin approves a payment request.
// Submitting a transaction reference moves a request to pending_verification
// and never activates a service. Every privileged change is audited.

import crypto from 'node:crypto';
import { saveDatabase } from './db.js';
import { isSuperAdminRole } from './auth.js';
import { defaultPaymentInstructions } from './revenueSeed.js';

const nowIso = () => new Date().toISOString();
const newId = (prefix) => `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRING_SOON_MS = 7 * DAY_MS;

export const PAYMENT_METHODS = ['mpesa', 'mixx', 'airtel_money', 'bank_transfer', 'cash'];
export const AD_PLACEMENTS = ['homepage_banner', 'marketplace_banner', 'category'];
export const PACKAGE_KINDS = ['subscription', 'featured', 'advertising', 'planning_service'];
const CATEGORIES = ['wapambaji', 'kumbi', 'entertainment', 'catering', 'saloon', 'transport'];

const METHOD_LABELS = {
  mpesa: { en: 'M-Pesa', sw: 'M-Pesa' },
  mixx: { en: 'Mixx by Yas', sw: 'Mixx by Yas' },
  airtel_money: { en: 'Airtel Money', sw: 'Airtel Money' },
  bank_transfer: { en: 'Bank transfer', sw: 'Uhamisho wa benki' },
  cash: { en: 'Cash', sw: 'Fedha taslimu' },
};

const cleanString = (value, max = 500) => String(value == null ? '' : value).trim().slice(0, max);

function bilingualName(input) {
  if (!input || typeof input !== 'object') return { en: '', sw: '' };
  return { en: cleanString(input.en, 160), sw: cleanString(input.sw, 160) };
}

function normalizeBenefits(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map(item => {
      if (typeof item === 'string') {
        const text = cleanString(item, 400);
        return text ? { en: text, sw: text } : null;
      }
      if (!item || typeof item !== 'object') return null;
      const en = cleanString(item.en, 400);
      const sw = cleanString(item.sw, 400) || en;
      if (!en && !sw) return null;
      return { en: en || sw, sw };
    })
    .filter(Boolean)
    .slice(0, 20);
}

function normalizeFeatures(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const maxImages = Number(raw.maxPortfolioImages);
  const weight = Number(raw.priorityWeight);
  return {
    badge: cleanString(raw.badge, 40),
    priorityWeight: Number.isFinite(weight) ? Math.max(0, Math.min(1000, Math.round(weight))) : 0,
    maxPortfolioImages: Number.isFinite(maxImages) ? Math.max(0, Math.min(1000, Math.round(maxImages))) : 0,
    increasedVisibility: Boolean(raw.increasedVisibility),
    priorityPlacement: Boolean(raw.priorityPlacement),
    featuredProfile: Boolean(raw.featuredProfile),
  };
}

function methodLabel(method) {
  return METHOD_LABELS[method] || { en: method, sw: method };
}

const METHOD_TEXT_FIELDS = {
  bank_transfer: ['bankName', 'accountName', 'accountNumber', 'branch'],
  cash: ['officeAddress', 'contactPhone'],
  mobile: ['accountName', 'phone'],
};
const methodTextFields = (method) => METHOD_TEXT_FIELDS[method] || METHOD_TEXT_FIELDS.mobile;

// Payment account fields live only in revenue_settings.methods and are
// returned only for a specific method to an authenticated requester.
function paymentSettings(db) {
  if (!Array.isArray(db.revenue_settings)) db.revenue_settings = [];
  let settings = db.revenue_settings.find(s => s.id === 'payment_instructions');
  if (!settings) {
    settings = {
      id: 'payment_instructions',
      ...defaultPaymentInstructions(),
      updatedBy: null,
      updatedAt: nowIso(),
    };
    db.revenue_settings.push(settings);
  }
  if (!settings.methods || typeof settings.methods !== 'object') settings.methods = {};
  return settings;
}

function methodConfig(db, method) {
  const raw = paymentSettings(db).methods[method];
  if (!raw || typeof raw !== 'object') return null;
  const text = (v, max = 300) => cleanString(v, max);
  const cfg = {
    method,
    label: methodLabel(method),
    enabled: raw.enabled !== false,
    instructions: {
      en: text(raw.instructions?.en, 800),
      sw: text(raw.instructions?.sw, 800),
    },
  };
  for (const key of methodTextFields(method)) cfg[key] = text(raw[key]);
  return cfg;
}

function packageConfigError(kind, priceTzs, durationDays) {
  if (kind !== 'subscription' && priceTzs <= 0) return 'Paid packages must have a price greater than zero.';
  if (['featured', 'advertising'].includes(kind) && durationDays < 1) {
    return 'Featured and advertising packages need a duration of at least one day.';
  }
  if (kind === 'subscription' && priceTzs > 0 && durationDays < 1) {
    return 'Paid subscriptions need a duration of at least one day.';
  }
  return null;
}

function extensionDays(body) {
  const days = Math.round(Number(body.days));
  return Number.isFinite(days) && days >= 1 && days <= 3650 ? days : null;
}

function extendedEnd(endsAt, days, nowMs) {
  const currentEnd = new Date(endsAt).getTime();
  const base = Number.isFinite(currentEnd) ? Math.max(nowMs, currentEnd) : nowMs;
  return new Date(base + days * DAY_MS).toISOString();
}

function methodIsConfigured(method, cfg) {
  if (!cfg || !cfg.enabled) return false;
  if (method === 'bank_transfer') return Boolean(cfg.bankName && cfg.accountName && cfg.accountNumber);
  if (method === 'cash') return Boolean(cfg.officeAddress);
  return Boolean(cfg.phone);
}

function resolveVendor(db, user) {
  if (!user) return null;
  return (db.vendors || []).find(v =>
    v.ownerId === user.id || v.id === user.id || (user.providerId && v.id === user.providerId)
  ) || null;
}

function isVendorUser(user) {
  return user?.globalRole === 'provider';
}

function actorRole(user) {
  return user?.globalRole || 'system';
}

function audit(db, actor, action, entityType, entityId, extra = {}) {
  if (!db.revenue_audit_logs) db.revenue_audit_logs = [];
  db.revenue_audit_logs.push({
    id: newId('revaud'),
    actorId: actor?.id || null,
    actorRole: actorRole(actor),
    actorName: actor?.name || actor?.email || 'System',
    action,
    entityType,
    entityId,
    note: cleanString(extra.note, 500),
    details: extra.details && typeof extra.details === 'object' ? extra.details : {},
    createdAt: nowIso(),
  });
}

function notify(db, userId, type, title, message, entityId, entityType) {
  if (!userId) return false;
  if (!db.notifications) db.notifications = [];
  const exists = db.notifications.some(n =>
    n.userId === userId && n.type === type && n.entityId === entityId
  );
  if (exists) return false;
  const created = nowIso();
  db.notifications.push({
    id: newId('notif'),
    workspaceId: null,
    userId,
    type,
    title,
    message,
    read: false,
    createdAt: created,
    entityId,
    entityType,
    status: 'delivered',
    deliveredAt: created,
  });
  return true;
}

function packageSnapshot(pkg) {
  return {
    id: pkg.id,
    slug: pkg.slug,
    kind: pkg.kind,
    name: pkg.name,
    description: pkg.description || { en: '', sw: '' },
    priceTzs: pkg.priceTzs,
    durationDays: pkg.durationDays,
    benefits: pkg.benefits || [],
    features: pkg.features || {},
    defaultPlacement: pkg.defaultPlacement || null,
  };
}

// Expire time-bound privileges and queue expiry notifications. Idempotent.
export function syncRevenueState(db, now = new Date()) {
  let changed = false;
  if (!db.vendor_subscriptions) db.vendor_subscriptions = [];
  if (!db.featured_listings) db.featured_listings = [];
  if (!db.advertising_campaigns) db.advertising_campaigns = [];
  if (!db.notifications) db.notifications = [];
  if (!db.revenue_audit_logs) db.revenue_audit_logs = [];

  const nowT = now.getTime();
  const nowStr = now.toISOString();

  for (const sub of db.vendor_subscriptions) {
    if (!sub || !sub.id) continue;
    const endsT = new Date(sub.endsAt).getTime();
    if (sub.status === 'active' && Number.isFinite(endsT) && endsT <= nowT) {
      sub.status = 'expired';
      sub.updatedAt = nowStr;
      changed = true;
      const vendor = (db.vendors || []).find(v => v.id === sub.vendorId);
      const pkgName = sub.packageSnapshot?.name?.en || sub.packageName || 'subscription';
      if (notify(
        db, vendor?.ownerId, 'subscription_expired',
        'Subscription expired',
        `Your ${pkgName} subscription has expired. Renew to restore your premium benefits.`,
        sub.id, 'subscription'
      )) changed = true;
      audit(db, null, 'subscription_expired', 'subscription', sub.id, {
        note: 'Subscription expired automatically at the end of its term.',
        details: { vendorId: sub.vendorId, packageId: sub.packageId, endsAt: sub.endsAt },
      });
    } else if (sub.status === 'active' && Number.isFinite(endsT) && endsT > nowT && endsT - nowT <= EXPIRING_SOON_MS) {
      const vendor = (db.vendors || []).find(v => v.id === sub.vendorId);
      const pkgName = sub.packageSnapshot?.name?.en || sub.packageName || 'subscription';
      const date = sub.endsAt.slice(0, 10);
      if (notify(
        db, vendor?.ownerId, 'subscription_expiring',
        'Subscription expiring soon',
        `Your ${pkgName} subscription expires on ${date}. Renew to keep your premium benefits.`,
        sub.id, 'subscription'
      )) changed = true;
    }
  }

  for (const listing of db.featured_listings) {
    if (!listing || !listing.id) continue;
    const endsT = new Date(listing.endsAt).getTime();
    if (['active', 'scheduled'].includes(listing.status) && Number.isFinite(endsT) && endsT <= nowT) {
      listing.status = 'expired';
      listing.updatedAt = nowStr;
      changed = true;
    }
  }

  for (const campaign of db.advertising_campaigns) {
    if (!campaign || !campaign.id) continue;
    const endsT = new Date(campaign.endsAt).getTime();
    const startsT = new Date(campaign.startsAt).getTime();
    if (campaign.status === 'cancelled') continue;
    if (endsT <= nowT && campaign.status !== 'expired') {
      campaign.status = 'expired';
      campaign.updatedAt = nowStr;
      changed = true;
    } else if (startsT > nowT && campaign.status === 'active') {
      campaign.status = 'scheduled';
      campaign.updatedAt = nowStr;
      changed = true;
    } else if (startsT <= nowT && endsT > nowT && campaign.status === 'scheduled') {
      campaign.status = 'active';
      campaign.updatedAt = nowStr;
      changed = true;
    }
  }

  return changed;
}

function activeSubscriptionFor(db, vendorId, now = Date.now()) {
  return db.vendor_subscriptions.find(s =>
    s.vendorId === vendorId && s.status === 'active' && new Date(s.endsAt).getTime() > now
  ) || null;
}

// Public vendor catalogue decoration: premium badge, priority and live featured
// placement. Nothing here exposes payment or contact account details.
export function decorateVendors(db) {
  const now = Date.now();
  return (db.vendors || []).map(v => {
    const sub = activeSubscriptionFor(db, v.id, now);
    const listing = (db.featured_listings || []).find(l =>
      l.vendorId === v.id && l.status === 'active'
      && new Date(l.startsAt).getTime() <= now && new Date(l.endsAt).getTime() > now
    );
    const features = sub?.packageSnapshot?.features || sub?.features || {};
    const badge = features.badge || '';
    const priorityWeight = Number(features.priorityWeight) || 0;
    return {
      ...v,
      isFeatured: Boolean(listing),
      featuredPlacement: listing?.placement || null,
      featuredEndsAt: listing?.endsAt || null,
      premiumBadge: badge || null,
      premiumTier: sub?.packageSnapshot?.slug || sub?.packageSlug || null,
      subscription: sub ? {
        packageId: sub.packageId,
        name: sub.packageSnapshot?.name || null,
        badge: badge || null,
        features,
        startsAt: sub.startsAt,
        endsAt: sub.endsAt,
      } : null,
      priorityScore: priorityWeight + (listing ? 100 : 0),
    };
  });
}

function requestView(request, db, { includeInstructions = false } = {}) {
  if (!request) return null;
  const pkg = (db.revenue_packages || []).find(p => p.id === request.packageId);
  const vendor = request.vendorId ? (db.vendors || []).find(v => v.id === request.vendorId) : null;
  const requester = (db.users || []).find(u => u.id === request.requesterId);
  const base = {
    id: request.id,
    requesterId: request.requesterId,
    requesterName: requester?.name || null,
    requesterEmail: requester?.email || null,
    vendorId: request.vendorId || null,
    vendorName: vendor?.name || null,
    kind: request.kind,
    packageId: request.packageId,
    package: request.packageSnapshot || (pkg ? packageSnapshot(pkg) : null),
    amountTzs: request.amountTzs,
    method: request.method,
    methodLabel: methodLabel(request.method),
    status: request.status,
    payerName: request.payerName || '',
    payerPhone: request.payerPhone || '',
    txnRef: request.txnRef || '',
    screenshotData: request.screenshotData || null,
    paymentDetails: request.paymentDetails || {},
    targetData: request.targetData || {},
    submittedAt: request.submittedAt || null,
    reviewedBy: request.reviewedBy || null,
    reviewedAt: request.reviewedAt || null,
    rejectionReason: request.rejectionReason || null,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
  if (includeInstructions) base.instructions = request.instructionsSnapshot || null;
  return base;
}

function subscriptionView(sub, db) {
  if (!sub) return null;
  const vendor = (db.vendors || []).find(v => v.id === sub.vendorId);
  const pkg = (db.revenue_packages || []).find(p => p.id === sub.packageId);
  return {
    ...sub,
    vendorName: vendor?.name || sub.vendorName || null,
    package: sub.packageSnapshot || (pkg ? packageSnapshot(pkg) : null),
  };
}

function featuredView(listing, db) {
  if (!listing) return null;
  const vendor = (db.vendors || []).find(v => v.id === listing.vendorId);
  const pkg = (db.revenue_packages || []).find(p => p.id === listing.packageId);
  return {
    ...listing,
    vendorName: vendor?.name || null,
    vendorCategory: vendor?.category || null,
    vendorLocation: vendor?.location || null,
    package: listing.packageSnapshot || (pkg ? packageSnapshot(pkg) : null),
    live: listing.status === 'active'
      && new Date(listing.startsAt).getTime() <= Date.now()
      && new Date(listing.endsAt).getTime() > Date.now(),
  };
}

function campaignView(campaign, db) {
  if (!campaign) return null;
  const vendor = campaign.vendorId ? (db.vendors || []).find(v => v.id === campaign.vendorId) : null;
  return { ...campaign, vendorName: vendor?.name || null };
}

function publicCampaign(c) {
  return {
    id: c.id,
    title: c.title,
    description: c.description || '',
    advertiserName: c.advertiserName,
    placement: c.placement,
    category: c.category || '',
    startsAt: c.startsAt,
    endsAt: c.endsAt,
  };
}

function transactionView(t, db) {
  const vendor = t.vendorId ? (db.vendors || []).find(v => v.id === t.vendorId) : null;
  const requester = (db.users || []).find(u => u.id === t.requesterId);
  return {
    ...t,
    vendorName: vendor?.name || null,
    requesterName: requester?.name || null,
    requesterEmail: requester?.email || null,
  };
}

function inDateRange(iso, from, to) {
  if (!iso) return false;
  const day = String(iso).slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function parseDateInput(value) {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseTargetData(kind, body, user, vendor, pkg) {
  const raw = body && typeof body.targetData === 'object' && body.targetData ? body.targetData : {};
  if (kind === 'subscription') {
    return { mode: raw.mode === 'renewal' ? 'renewal' : raw.mode === 'upgrade' ? 'upgrade' : 'new' };
  }
  if (kind === 'featured') {
    const placement = raw.placement === 'category' ? 'category' : 'homepage';
    const category = cleanString(raw.category || vendor?.category || '', 40).toLowerCase();
    if (placement === 'category' && !CATEGORIES.includes(category)) {
      throw Object.assign(new Error('Choose a valid category for the category featured placement.'), { status: 422 });
    }
    if (category && !CATEGORIES.includes(category)) {
      throw Object.assign(new Error('Invalid category.'), { status: 422 });
    }
    return { placement, category: placement === 'category' ? category : '' };
  }
  if (kind === 'advertising') {
    const placement = AD_PLACEMENTS.includes(raw.placement)
      ? raw.placement
      : (AD_PLACEMENTS.includes(pkg?.defaultPlacement) ? pkg.defaultPlacement : 'homepage_banner');
    const advertiserName = cleanString(raw.advertiserName || vendor?.name || user?.name || '', 160);
    const advertiserContact = cleanString(raw.advertiserContact || vendor?.contact || user?.phone || '', 120);
    const advertiserEmail = cleanString(raw.advertiserEmail || user?.email || '', 160);
    const title = cleanString(raw.title, 160);
    if (!advertiserName) throw Object.assign(new Error('Advertiser name is required.'), { status: 422 });
    if (!advertiserContact) throw Object.assign(new Error('Advertiser contact is required.'), { status: 422 });
    if (!title) throw Object.assign(new Error('Campaign title is required.'), { status: 422 });
    const category = cleanString(raw.category || '', 40).toLowerCase();
    if (category && !CATEGORIES.includes(category)) {
      throw Object.assign(new Error('Invalid category.'), { status: 422 });
    }
    return {
      advertiserName, advertiserContact, advertiserEmail,
      title, description: cleanString(raw.description, 600),
      placement, category,
    };
  }
  if (kind === 'planning_service') {
    const eventDate = cleanString(raw.eventDate, 20);
    if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
      throw Object.assign(new Error('Event date must be a valid date.'), { status: 422 });
    }
    return {
      eventDate,
      location: cleanString(raw.location, 160),
      guests: Number.isFinite(Number(raw.guests)) ? Math.max(0, Math.min(10000, Math.round(Number(raw.guests)))) : null,
      notes: cleanString(raw.notes, 800),
    };
  }
  return {};
}

export async function handleRevenueRequest(ctx) {
  const { method, pathname, urlObj, json, err, readBody, authenticate, db } = ctx;
  const { user } = authenticate();
  const isSuperAdmin = isSuperAdminRole(user?.globalRole);

  // Sync expiry on every revenue read/write so a stale active flag can never
  // keep a paid privilege alive past its end date.
  const synced = syncRevenueState(db);
  if (synced) await saveDatabase();

  const requireAuth = () => {
    if (!user) { err('Unauthorized', 401); return true; }
    return false;
  };
  const requireSuperAdmin = () => {
    if (!user) { err('Unauthorized', 401); return true; }
    if (!isSuperAdmin) { err('Forbidden: super administrator access required', 403); return true; }
    return false;
  };
  const ownsRequest = (request) => {
    if (!request || !user) return false;
    if (isSuperAdmin) return true;
    if (request.requesterId === user.id) return true;
    if (request.vendorId) {
      const vendor = resolveVendor(db, user);
      if (vendor && vendor.id === request.vendorId) return true;
    }
    return false;
  };

  // ------------------------------------------------------------ packages
  if (pathname === '/api/revenue/packages' && method === 'GET') {
    const all = urlObj.searchParams.get('all') === '1';
    if (all) {
      if (requireSuperAdmin()) return;
      return json({ packages: [...db.revenue_packages].sort((a, b) => (a.sort || 0) - (b.sort || 0)) });
    }
    const packages = db.revenue_packages
      .filter(p => p.active)
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    return json({ packages });
  }

  if (pathname === '/api/revenue/packages' && method === 'POST') {
    if (requireSuperAdmin()) return;
    const body = await readBody();
    const slug = cleanString(body.slug, 60).toLowerCase();
    if (!/^[a-z0-9-]{3,60}$/.test(slug)) return err('A valid slug is required (lowercase letters, numbers, hyphens).', 422);
    if (db.revenue_packages.some(p => p.slug === slug)) return err('A package with this slug already exists.', 409);
    const kind = PACKAGE_KINDS.includes(body.kind) ? body.kind : null;
    if (!kind) return err('Invalid package kind.', 422);
    const name = bilingualName(body.name);
    if (!name.en || !name.sw) return err('English and Kiswahili names are required.', 422);
    const priceTzs = Math.round(Number(body.priceTzs));
    if (!Number.isFinite(priceTzs) || priceTzs < 0) return err('A valid price in TZS is required.', 422);
    if (kind !== 'subscription' && priceTzs <= 0) return err('Paid packages must have a price greater than zero.', 422);
    const durationDays = Math.round(Number(body.durationDays) || 0);
    if (!Number.isFinite(durationDays) || durationDays < 0 || durationDays > 3650) {
      return err('Duration must be between 0 and 3650 days.', 422);
    }
    const configError = packageConfigError(kind, priceTzs, durationDays);
    if (configError) return err(configError, 422);
    const defaultPlacement = kind === 'advertising' && AD_PLACEMENTS.includes(body.defaultPlacement)
      ? body.defaultPlacement : null;
    const pkg = {
      id: newId('revpkg'),
      slug,
      kind,
      active: body.active !== false,
      priceTzs,
      durationDays,
      sort: Number.isFinite(Number(body.sort)) ? Math.round(Number(body.sort)) : (db.revenue_packages.length + 1),
      name,
      description: bilingualName(body.description),
      benefits: normalizeBenefits(body.benefits),
      features: normalizeFeatures(body.features),
      ...(defaultPlacement ? { defaultPlacement } : {}),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    db.revenue_packages.push(pkg);
    audit(db, user, 'package_created', 'revenue_package', pkg.id, {
      note: `Created package ${slug}`,
      details: { after: { slug, kind, priceTzs, durationDays, active: pkg.active } },
    });
    await saveDatabase();
    return json({ package: pkg }, 201);
  }

  const packageMatch = pathname.match(/^\/api\/revenue\/packages\/([a-zA-Z0-9_-]+)$/);
  if (packageMatch && method === 'PATCH') {
    if (requireSuperAdmin()) return;
    const pkg = db.revenue_packages.find(p => p.id === packageMatch[1]);
    if (!pkg) return err('Package not found', 404);
    const body = await readBody();
    const summary = (p) => ({
      slug: p.slug, kind: p.kind, priceTzs: p.priceTzs, durationDays: p.durationDays,
      active: p.active, sort: p.sort, name: p.name,
    });
    const before = summary(pkg);
    // Validate all changes on a copy so a failed request never leaves the
    // stored package partially mutated.
    const next = { ...pkg };
    if (body.slug !== undefined && body.slug !== pkg.slug) {
      const slug = cleanString(body.slug, 60).toLowerCase();
      if (!/^[a-z0-9-]{3,60}$/.test(slug)) return err('A valid slug is required.', 422);
      if (db.revenue_packages.some(p => p.id !== pkg.id && p.slug === slug)) {
        return err('A package with this slug already exists.', 409);
      }
      next.slug = slug;
    }
    if (body.kind !== undefined) {
      if (!PACKAGE_KINDS.includes(body.kind)) return err('Invalid package kind.', 422);
      next.kind = body.kind;
    }
    if (body.name !== undefined) {
      const name = bilingualName(body.name);
      if (!name.en || !name.sw) return err('English and Kiswahili names are required.', 422);
      next.name = name;
    }
    if (body.description !== undefined) next.description = bilingualName(body.description);
    if (body.benefits !== undefined) next.benefits = normalizeBenefits(body.benefits);
    if (body.features !== undefined) next.features = normalizeFeatures(body.features);
    if (body.defaultPlacement !== undefined) {
      next.defaultPlacement = AD_PLACEMENTS.includes(body.defaultPlacement) ? body.defaultPlacement : null;
    }
    if (body.active !== undefined) next.active = Boolean(body.active);
    if (body.sort !== undefined && Number.isFinite(Number(body.sort))) next.sort = Math.round(Number(body.sort));
    if (body.priceTzs !== undefined) {
      const priceTzs = Math.round(Number(body.priceTzs));
      if (!Number.isFinite(priceTzs) || priceTzs < 0) return err('A valid price in TZS is required.', 422);
      next.priceTzs = priceTzs;
    }
    if (body.durationDays !== undefined) {
      const durationDays = Math.round(Number(body.durationDays));
      if (!Number.isFinite(durationDays) || durationDays < 0 || durationDays > 3650) {
        return err('Duration must be between 0 and 3650 days.', 422);
      }
      next.durationDays = durationDays;
    }
    const configError = packageConfigError(next.kind, next.priceTzs, next.durationDays);
    if (configError) return err(configError, 422);
    next.updatedAt = nowIso();
    Object.assign(pkg, next);
    audit(db, user, 'package_updated', 'revenue_package', pkg.id, {
      note: cleanString(body.note, 500) || `Updated package ${pkg.slug}`,
      details: { before, after: summary(pkg) },
    });
    await saveDatabase();
    return json({ package: pkg });
  }

  // ------------------------------------------------- payment instructions
  if (pathname === '/api/revenue/payment-instructions' && method === 'GET') {
    if (requireSuperAdmin()) return;
    const settings = paymentSettings(db);
    const methods = {};
    for (const m of PAYMENT_METHODS) {
      const cfg = methodConfig(db, m) || { method: m, label: methodLabel(m), enabled: false, instructions: { en: '', sw: '' } };
      methods[m] = { ...cfg, configured: methodIsConfigured(m, cfg) };
    }
    return json({ paymentInstructions: { methods, updatedAt: settings.updatedAt || null } });
  }

  if (pathname === '/api/revenue/payment-instructions' && method === 'PATCH') {
    if (requireSuperAdmin()) return;
    const body = await readBody();
    const settings = paymentSettings(db);
    const incoming = body && typeof body.methods === 'object' && body.methods ? body.methods : {};
    const before = {};
    for (const m of PAYMENT_METHODS) before[m] = methodConfig(db, m);
    for (const m of PAYMENT_METHODS) {
      if (!incoming[m] || typeof incoming[m] !== 'object') continue;
      const raw = incoming[m];
      const existing = settings.methods[m] && typeof settings.methods[m] === 'object' ? settings.methods[m] : {};
      const next = { ...existing };
      next.enabled = raw.enabled !== undefined ? Boolean(raw.enabled) : existing.enabled !== false;
      for (const key of methodTextFields(m)) {
        if (raw[key] !== undefined) next[key] = cleanString(raw[key], 300);
      }
      if (raw.instructions !== undefined) {
        next.instructions = {
          en: cleanString(raw.instructions?.en, 800),
          sw: cleanString(raw.instructions?.sw, 800),
        };
      }
      settings.methods[m] = next;
    }
    settings.updatedAt = nowIso();
    settings.updatedBy = user.id;
    audit(db, user, 'payment_instructions_updated', 'revenue_settings', settings.id, {
      note: cleanString(body.note, 500) || 'Updated manual payment instructions',
      details: { changedMethods: Object.keys(incoming).filter(m => PAYMENT_METHODS.includes(m)) },
    });
    await saveDatabase();
    const methods = {};
    for (const m of PAYMENT_METHODS) {
      const cfg = methodConfig(db, m);
      methods[m] = { ...cfg, configured: methodIsConfigured(m, cfg) };
    }
    return json({ paymentInstructions: { methods, updatedAt: settings.updatedAt } });
  }

  // ----------------------------------------------------- payment requests
  if (pathname === '/api/revenue/payment-requests' && method === 'GET') {
    if (requireAuth()) return;
    let list = isSuperAdmin ? [...db.payment_requests] : db.payment_requests.filter(r => ownsRequest(r));
    const status = urlObj.searchParams.get('status');
    const kind = urlObj.searchParams.get('kind');
    const from = urlObj.searchParams.get('from');
    const to = urlObj.searchParams.get('to');
    if (status) list = list.filter(r => r.status === status);
    if (kind) list = list.filter(r => r.kind === kind);
    if (from) list = list.filter(r => inDateRange(r.createdAt, from, null));
    if (to) list = list.filter(r => inDateRange(r.createdAt, null, to));
    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return json({
      paymentRequests: list.map(r => requestView(r, db, { includeInstructions: isSuperAdmin || r.requesterId === user.id })),
    });
  }

  if (pathname === '/api/revenue/payment-requests' && method === 'POST') {
    if (requireAuth()) return;
    const body = await readBody();
    const pkg = db.revenue_packages.find(p => p.id === body.packageId);
    if (!pkg || !pkg.active) return err('Package not found or inactive.', 422);
    if (pkg.priceTzs <= 0) return err('This package is free and does not need a payment request.', 422);
    if (pkg.kind !== 'planning_service' && !(pkg.durationDays >= 1)) {
      return err('This package is not configured with a valid duration.', 422);
    }
    const paymentMethod = String(body.method || '');
    if (!PAYMENT_METHODS.includes(paymentMethod)) return err('Choose a valid manual payment method.', 422);
    const cfg = methodConfig(db, paymentMethod);
    if (!methodIsConfigured(paymentMethod, cfg)) {
      return err('Payment instructions for this method are not configured yet. Choose another method or contact MY DAY.', 422);
    }
    if (paymentMethod === 'cash' && !isSuperAdmin) {
      return err('Cash payments are recorded by the Super Admin only.', 403);
    }
    let vendor = resolveVendor(db, user);
    if (isSuperAdmin && body.vendorId) {
      const byId = (db.vendors || []).find(v => v.id === body.vendorId);
      if (byId) vendor = byId;
    }
    if (['subscription', 'featured'].includes(pkg.kind)) {
      if (!isVendorUser(user) || !vendor) {
        return err('Only registered vendors can purchase this package.', 403);
      }
      if (vendor.status === 'suspended') return err('Suspended vendors cannot purchase packages.', 422);
    }
    let targetData;
    try {
      targetData = parseTargetData(pkg.kind, { targetData: body.targetData }, user, vendor, pkg);
    } catch (e) {
      return err(e.message, e.status || 422);
    }
    const now = nowIso();
    const request = {
      id: newId('payreq'),
      requesterId: user.id,
      vendorId: vendor?.id || null,
      kind: pkg.kind,
      packageId: pkg.id,
      packageSnapshot: packageSnapshot(pkg),
      amountTzs: pkg.priceTzs,
      method: paymentMethod,
      status: 'awaiting_details',
      targetData,
      instructionsSnapshot: cfg,
      payerName: user.name || '',
      payerPhone: user.phone || '',
      txnRef: '',
      paymentDetails: {},
      submittedAt: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      createdAt: now,
      updatedAt: now,
    };
    db.payment_requests.push(request);
    audit(db, user, 'payment_request_created', 'payment_request', request.id, {
      note: `Payment request created for ${pkg.name?.en || pkg.slug}`,
      details: { packageId: pkg.id, kind: pkg.kind, amountTzs: pkg.priceTzs, method: paymentMethod },
    });
    await saveDatabase();
    return json({
      paymentRequest: requestView(request, db, { includeInstructions: true }),
      paymentInstructions: cfg,
    }, 201);
  }

  const requestMatch = pathname.match(/^\/api\/revenue\/payment-requests\/([a-zA-Z0-9_-]+)(\/.*)?$/);
  if (requestMatch) {
    if (requireAuth()) return;
    const request = db.payment_requests.find(r => r.id === requestMatch[1]);
    if (!request) return err('Payment request not found', 404);
    if (!ownsRequest(request)) return err('Forbidden: this payment request belongs to another user', 403);
    const sub = requestMatch[2] || '';

    if (sub === '' && method === 'GET') {
      const verifications = (db.payment_verifications || [])
        .filter(v => v.paymentRequestId === request.id)
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      return json({
        paymentRequest: requestView(request, db, { includeInstructions: true }),
        verifications,
        package: (db.revenue_packages || []).find(p => p.id === request.packageId) || null,
      });
    }

    if (sub === '/submit-reference' && method === 'POST') {
      if (request.status !== 'awaiting_details') {
        return err('This payment request is not awaiting a payment reference.', 422);
      }
      const body = await readBody();
      const txnRef = cleanString(body.txnRef, 120);
      if (txnRef.length < 3) return err('Enter a valid transaction reference (at least 3 characters).', 422);
      const payerName = cleanString(body.payerName, 160) || cleanString(request.payerName, 160);
      if (!payerName) return err('Payer name is required.', 422);
      const payerPhone = cleanString(body.payerPhone, 60) || cleanString(request.payerPhone, 60);
      const duplicate = db.payment_requests.some(r =>
        r.id !== request.id && r.status !== 'cancelled' && r.txnRef
        && r.txnRef.trim().toLowerCase() === txnRef.toLowerCase()
      );
      if (duplicate) return err('This transaction reference has already been submitted.', 409);
      const detailsIn = body.paymentDetails && typeof body.paymentDetails === 'object' ? body.paymentDetails : {};
      const paymentDetails = {};
      for (const key of ['accountName', 'payerAccount', 'paidAt', 'note', 'bankName', 'branch']) {
        if (detailsIn[key] !== undefined) paymentDetails[key] = cleanString(detailsIn[key], key === 'note' ? 500 : 160);
      }
      const screenshot = typeof body.screenshot === 'string'
        ? body.screenshot
        : (typeof detailsIn.screenshot === 'string' ? detailsIn.screenshot : '');
      if (screenshot) {
        if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(screenshot)) {
          return err('Payment screenshot must be a PNG, JPEG or WebP image.', 422);
        }
        if (screenshot.length > 2000000) {
          return err('Payment screenshot is too large (max 1.5 MB).', 422);
        }
        request.screenshotData = screenshot;
      }
      const now = nowIso();
      request.payerName = payerName;
      request.payerPhone = payerPhone;
      request.txnRef = txnRef;
      request.paymentDetails = paymentDetails;
      request.status = 'pending_verification';
      request.submittedAt = now;
      request.updatedAt = now;
      audit(db, user, 'payment_reference_submitted', 'payment_request', request.id, {
        note: 'Customer submitted manual payment reference; awaiting Super Admin verification.',
        details: { txnRef, method: request.method, amountTzs: request.amountTzs },
      });
      await saveDatabase();
      return json({ paymentRequest: requestView(request, db, { includeInstructions: true }) });
    }

    if (sub === '/cancel' && method === 'POST') {
      if (request.status !== 'awaiting_details') {
        return err('Only a payment request awaiting details can be cancelled.', 422);
      }
      request.status = 'cancelled';
      request.updatedAt = nowIso();
      audit(db, user, 'payment_request_cancelled', 'payment_request', request.id, {
        note: cleanString((await readBody()).note, 500) || 'Payment request cancelled before submitting a reference.',
      });
      await saveDatabase();
      return json({ paymentRequest: requestView(request, db, { includeInstructions: true }) });
    }

    if (sub === '/review' && method === 'POST') {
      if (requireSuperAdmin()) return;
      if (request.status !== 'pending_verification') {
        return err('This payment request is not pending verification.', 409);
      }
      const body = await readBody();
      const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : null;
      if (!decision) return err('Decision must be approve or reject.', 422);
      const note = cleanString(body.note, 500);
      if (decision === 'reject' && note.length < 2) {
        return err('A rejection reason is required.', 422);
      }
      if (decision === 'approve') {
        if (!Number.isFinite(Number(request.amountTzs)) || Number(request.amountTzs) <= 0) {
          return err('Payment request has no valid amount.', 422);
        }
        const dupApproved = db.payment_requests.some(r =>
          r.id !== request.id && r.status === 'approved' && r.txnRef
          && r.txnRef.trim().toLowerCase() === String(request.txnRef).trim().toLowerCase()
        );
        if (dupApproved) return err('This transaction reference was already approved on another payment.', 409);
        const pkgSnap = request.packageSnapshot || {};
        const durationDays = Math.max(0, Math.round(Number(pkgSnap.durationDays) || 0));
        const now = new Date();
        const nowStr = now.toISOString();
        const endsAt = new Date(now.getTime() + durationDays * DAY_MS).toISOString();
        if (['featured', 'advertising'].includes(request.kind) && durationDays < 1) {
          return err('Package snapshot has no valid duration.', 422);
        }
        const vendor = request.vendorId ? (db.vendors || []).find(v => v.id === request.vendorId) : null;
        if (['subscription', 'featured'].includes(request.kind) && !vendor) {
          return err('The vendor record for this payment no longer exists.', 422);
        }
        if (request.kind === 'featured') {
          const placement = request.targetData?.placement === 'category' ? 'category' : 'homepage';
          if (placement === 'category' && !CATEGORIES.includes(request.targetData?.category)) {
            return err('Category featured placement has no valid category.', 422);
          }
        }
        if (request.kind === 'advertising') {
          if (!request.targetData?.advertiserName || !request.targetData?.title) {
            return err('Advertising details are incomplete.', 422);
          }
        }
        // Validation passed: record the decision, ledger transaction and activation.
        const verification = {
          id: newId('payver'),
          paymentRequestId: request.id,
          decision: 'approved',
          verifiedBy: user.id,
          verifiedAmountTzs: request.amountTzs,
          txnRef: request.txnRef,
          note,
          packageId: request.packageId,
          vendorId: request.vendorId || null,
          previousStatus: request.status,
          newStatus: 'approved',
          createdAt: nowStr,
        };
        if (!db.payment_verifications) db.payment_verifications = [];
        db.payment_verifications.push(verification);

        let sourceId = request.id;
        let activation = { kind: request.kind };

        if (request.kind === 'subscription') {
          const existing = activeSubscriptionFor(db, vendor.id, now.getTime());
          if (existing && existing.packageId === request.packageId) {
            // Same plan: extend the current term from its end date.
            existing.endsAt = extendedEnd(existing.endsAt, durationDays, now.getTime());
            existing.updatedAt = nowStr;
            existing.lastPaymentRequestId = request.id;
            existing.renewedAt = nowStr;
            sourceId = existing.id;
            activation = { kind: 'subscription', action: 'renewed', subscriptionId: existing.id, endsAt: existing.endsAt };
            audit(db, user, 'subscription_renewed', 'subscription', existing.id, {
              note: `Renewed for ${durationDays} days after payment approval ${request.id}`,
              details: { paymentRequestId: request.id, endsAt: existing.endsAt },
            });
          } else {
            // New plan or upgrade: retire any active plan, then activate the new one.
            if (existing) {
              existing.status = 'expired';
              existing.updatedAt = nowStr;
              existing.replacedBy = request.id;
            }
            const sub = {
              id: newId('sub'),
              vendorId: vendor.id,
              packageId: request.packageId,
              packageSlug: pkgSnap.slug || null,
              packageSnapshot: { ...pkgSnap },
              sourcePaymentRequestId: request.id,
              status: 'active',
              startsAt: nowStr,
              endsAt,
              createdAt: nowStr,
              updatedAt: nowStr,
            };
            db.vendor_subscriptions.push(sub);
            sourceId = sub.id;
            const action = existing ? 'upgraded' : 'activated';
            activation = { kind: 'subscription', action, subscriptionId: sub.id, endsAt };
            audit(db, user, `subscription_${action}`, 'subscription', sub.id, {
              note: `${existing ? 'Upgraded' : 'Activated'} subscription after payment approval ${request.id}`,
              details: {
                paymentRequestId: request.id, packageId: request.packageId, endsAt,
                ...(existing ? { previousSubscriptionId: existing.id } : {}),
              },
            });
          }
        } else if (request.kind === 'featured') {
          const listing = {
            id: newId('feat'),
            vendorId: vendor.id,
            packageId: request.packageId,
            packageSnapshot: { ...pkgSnap },
            paymentRequestId: request.id,
            placement: request.targetData?.placement === 'category' ? 'category' : 'homepage',
            category: request.targetData?.placement === 'category' ? request.targetData.category : '',
            priority: Number(pkgSnap.features?.priorityWeight) || 1,
            startsAt: nowStr,
            endsAt,
            status: 'active',
            createdAt: nowStr,
            updatedAt: nowStr,
          };
          db.featured_listings.push(listing);
          sourceId = listing.id;
          activation = { kind: 'featured', action: 'activated', featuredListingId: listing.id, endsAt };
          audit(db, user, 'featured_listing_activated', 'featured_listing', listing.id, {
            note: `Activated featured placement after payment approval ${request.id}`,
            details: { paymentRequestId: request.id, vendorId: vendor.id, placement: listing.placement, category: listing.category, endsAt },
          });
        } else if (request.kind === 'advertising') {
          const td = request.targetData || {};
          const campaign = {
            id: newId('ad'),
            advertiserName: td.advertiserName,
            advertiserContact: td.advertiserContact || '',
            advertiserEmail: td.advertiserEmail || '',
            title: td.title,
            description: td.description || '',
            placement: td.placement || pkgSnap.defaultPlacement || 'homepage_banner',
            category: td.category || '',
            packageId: request.packageId,
            vendorId: request.vendorId || null,
            priceTzs: request.amountTzs,
            startsAt: nowStr,
            endsAt,
            status: 'active',
            paymentRequestId: request.id,
            createdAt: nowStr,
            updatedAt: nowStr,
          };
          db.advertising_campaigns.push(campaign);
          sourceId = campaign.id;
          activation = { kind: 'advertising', action: 'activated', campaignId: campaign.id, endsAt };
          audit(db, user, 'campaign_activated', 'advertising_campaign', campaign.id, {
            note: `Activated advertising campaign after payment approval ${request.id}`,
            details: { paymentRequestId: request.id, placement: campaign.placement, endsAt },
          });
        } else if (request.kind === 'planning_service') {
          request.fulfilledAt = nowStr;
          activation = { kind: 'planning_service', action: 'purchased', paymentRequestId: request.id };
          audit(db, user, 'planning_service_purchased', 'payment_request', request.id, {
            note: `Premium planning service purchase approved (${request.id})`,
            details: { packageId: request.packageId, eventDate: request.targetData?.eventDate || null },
          });
        }

        const transaction = {
          id: newId('rev'),
          sourceType: request.kind,
          sourceId,
          paymentRequestId: request.id,
          vendorId: request.vendorId || null,
          requesterId: request.requesterId,
          amountTzs: request.amountTzs,
          method: request.method,
          txnRef: request.txnRef,
          recordedBy: user.id,
          recordedAt: nowStr,
          createdAt: nowStr,
          packageName: pkgSnap.name || null,
          packageSlug: pkgSnap.slug || null,
          notes: note,
        };
        if (!db.revenue_transactions) db.revenue_transactions = [];
        db.revenue_transactions.push(transaction);

        request.status = 'approved';
        request.reviewedBy = user.id;
        request.reviewedAt = nowStr;
        request.rejectionReason = null;
        request.updatedAt = nowStr;
        const pkgName = request.packageSnapshot?.name?.en || 'package';
        notify(
          db, request.requesterId, 'payment_approved',
          'Payment approved',
          `Your payment for ${pkgName} was approved and the service is now active.`,
          request.id, 'payment_request'
        );
        audit(db, user, 'payment_approved', 'payment_request', request.id, {
          note: note || `Approved payment of TSh ${Number(request.amountTzs).toLocaleString()}`,
          details: { txnRef: request.txnRef, amountTzs: request.amountTzs, method: request.method, sourceType: request.kind, sourceId, transactionId: transaction.id },
        });
        await saveDatabase();
        return json({
          paymentRequest: requestView(request, db, { includeInstructions: true }),
          verification,
          transaction: transactionView(transaction, db),
          activation,
        });
      }

      // Rejection: never creates a revenue transaction or activates anything.
      const verification = {
        id: newId('payver'),
        paymentRequestId: request.id,
        decision: 'rejected',
        verifiedBy: user.id,
        verifiedAmountTzs: request.amountTzs,
        txnRef: request.txnRef,
        note,
        packageId: request.packageId,
        vendorId: request.vendorId || null,
        previousStatus: request.status,
        newStatus: 'rejected',
        createdAt: nowIso(),
      };
      if (!db.payment_verifications) db.payment_verifications = [];
      db.payment_verifications.push(verification);
      request.status = 'rejected';
      request.rejectionReason = note;
      request.reviewedBy = user.id;
      request.reviewedAt = verification.createdAt;
      request.updatedAt = verification.createdAt;
      const pkgName = request.packageSnapshot?.name?.en || 'package';
      notify(
        db, request.requesterId, 'payment_rejected',
        'Payment rejected',
        `Your payment for ${pkgName} was rejected: ${note}. You may submit a corrected payment request.`,
        request.id, 'payment_request'
      );
      audit(db, user, 'payment_rejected', 'payment_request', request.id, {
        note,
        details: { txnRef: request.txnRef, amountTzs: request.amountTzs, method: request.method },
      });
      await saveDatabase();
      return json({
        paymentRequest: requestView(request, db, { includeInstructions: true }),
        verification,
      });
    }

    return err(`API endpoint not found: ${method} ${pathname}`, 404);
  }

  // ------------------------------------------------------ subscriptions
  if (pathname === '/api/revenue/subscriptions' && method === 'GET') {
    if (requireAuth()) return;
    let list = db.vendor_subscriptions;
    if (!isSuperAdmin) {
      if (!isVendorUser(user)) return err('Forbidden: vendor access required', 403);
      const vendor = resolveVendor(db, user);
      if (!vendor) return json({ subscriptions: [] });
      list = list.filter(s => s.vendorId === vendor.id);
    }
    const status = urlObj.searchParams.get('status');
    if (status) list = list.filter(s => s.status === status);
    const sorted = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return json({ subscriptions: sorted.map(s => subscriptionView(s, db)) });
  }

  const subActionMatch = pathname.match(/^\/api\/revenue\/subscriptions\/([a-zA-Z0-9_-]+)\/(extend|cancel)$/);
  if (subActionMatch && method === 'POST') {
    if (requireSuperAdmin()) return;
    const subscription = db.vendor_subscriptions.find(s => s.id === subActionMatch[1]);
    if (!subscription) return err('Subscription not found', 404);
    const body = await readBody();
    const action = subActionMatch[2];
    const now = new Date();
    const nowStr = now.toISOString();
    const before = { status: subscription.status, endsAt: subscription.endsAt };
    if (action === 'extend') {
      const days = extensionDays(body);
      if (!days) return err('Extension days must be between 1 and 3650.', 422);
      subscription.endsAt = extendedEnd(subscription.endsAt, days, now.getTime());
      subscription.status = 'active';
      subscription.updatedAt = nowStr;
      subscription.lastExtendedAt = nowStr;
      subscription.lastExtendedBy = user.id;
      audit(db, user, 'subscription_extended', 'subscription', subscription.id, {
        note: cleanString(body.note, 500) || `Extended subscription by ${days} days`,
        details: { before, after: { status: subscription.status, endsAt: subscription.endsAt }, days },
      });
      await saveDatabase();
      return json({ subscription: subscriptionView(subscription, db) });
    }
    subscription.status = 'cancelled';
    subscription.updatedAt = nowStr;
    audit(db, user, 'subscription_cancelled', 'subscription', subscription.id, {
      note: cleanString(body.note, 500) || 'Cancelled subscription manually',
      details: { before, after: { status: subscription.status, endsAt: subscription.endsAt } },
    });
    await saveDatabase();
    return json({ subscription: subscriptionView(subscription, db) });
  }

  // ----------------------------------------------------------- featured
  if (pathname === '/api/revenue/public/featured' && method === 'GET') {
    const placement = urlObj.searchParams.get('placement');
    const category = urlObj.searchParams.get('category');
    const now = Date.now();
    const live = db.featured_listings.filter(l =>
      l.status === 'active'
      && new Date(l.startsAt).getTime() <= now
      && new Date(l.endsAt).getTime() > now
      && (!placement || l.placement === placement)
      && (!category || !l.category || l.category === category)
    );
    const listings = live
      .sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0))
      .map(l => {
        const vendor = (db.vendors || []).find(v => v.id === l.vendorId);
        return {
          id: l.id,
          vendorId: l.vendorId,
          placement: l.placement,
          category: l.category || '',
          priority: l.priority || 0,
          startsAt: l.startsAt,
          endsAt: l.endsAt,
          packageName: l.packageSnapshot?.name || null,
          vendor: vendor ? {
            id: vendor.id, name: vendor.name, category: vendor.category,
            location: vendor.location, rating: vendor.rating || null,
            image: vendor.image || vendor.photos?.[0] || null,
            priceRate: vendor.priceRate || 0,
          } : null,
        };
      });
    return json({ listings });
  }

  if (pathname === '/api/revenue/featured' && method === 'GET') {
    if (requireSuperAdmin()) return;
    const status = urlObj.searchParams.get('status');
    let list = [...db.featured_listings];
    if (status) list = list.filter(l => l.status === status);
    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return json({ featuredListings: list.map(l => featuredView(l, db)) });
  }

  const featuredMatch = pathname.match(/^\/api\/revenue\/featured\/([a-zA-Z0-9_-]+)$/);
  if (featuredMatch && method === 'PATCH') {
    if (requireSuperAdmin()) return;
    const listing = db.featured_listings.find(l => l.id === featuredMatch[1]);
    if (!listing) return err('Featured listing not found', 404);
    const body = await readBody();
    const action = body.action === 'cancel' ? 'cancel' : body.action === 'extend' ? 'extend' : null;
    if (!action) return err('Action must be extend or cancel.', 422);
    const now = new Date();
    const nowStr = now.toISOString();
    const before = { status: listing.status, endsAt: listing.endsAt };
    if (action === 'extend') {
      const days = extensionDays(body);
      if (!days) return err('Extension days must be between 1 and 3650.', 422);
      listing.endsAt = extendedEnd(listing.endsAt, days, now.getTime());
      listing.status = 'active';
      listing.updatedAt = nowStr;
      audit(db, user, 'featured_listing_extended', 'featured_listing', listing.id, {
        note: cleanString(body.note, 500) || `Extended featured placement by ${days} days`,
        details: { before, after: { status: listing.status, endsAt: listing.endsAt }, days },
      });
      await saveDatabase();
      return json({ featuredListing: featuredView(listing, db) });
    }
    listing.status = 'cancelled';
    listing.updatedAt = nowStr;
    audit(db, user, 'featured_listing_cancelled', 'featured_listing', listing.id, {
      note: cleanString(body.note, 500) || 'Cancelled featured placement manually',
      details: { before, after: { status: listing.status, endsAt: listing.endsAt } },
    });
    await saveDatabase();
    return json({ featuredListing: featuredView(listing, db) });
  }

  // --------------------------------------------------------- advertising
  if (pathname === '/api/revenue/public/campaigns' && method === 'GET') {
    const placement = urlObj.searchParams.get('placement');
    const category = urlObj.searchParams.get('category');
    const now = Date.now();
    const live = db.advertising_campaigns.filter(c =>
      c.status === 'active'
      && new Date(c.startsAt).getTime() <= now
      && new Date(c.endsAt).getTime() > now
      && (!placement || c.placement === placement)
      && (!category || !c.category || c.category === category)
    );
    return json({ campaigns: live.map(publicCampaign) });
  }

  if (pathname === '/api/revenue/campaigns' && method === 'GET') {
    if (requireSuperAdmin()) return;
    const status = urlObj.searchParams.get('status');
    let list = [...db.advertising_campaigns];
    if (status) list = list.filter(c => c.status === status);
    list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return json({ campaigns: list.map(c => campaignView(c, db)) });
  }

  if (pathname === '/api/revenue/campaigns' && method === 'POST') {
    if (requireSuperAdmin()) return;
    const body = await readBody();
    const advertiserName = cleanString(body.advertiserName, 160);
    const advertiserContact = cleanString(body.advertiserContact, 120);
    const advertiserEmail = cleanString(body.advertiserEmail, 160);
    const title = cleanString(body.title, 160);
    const placement = AD_PLACEMENTS.includes(body.placement) ? body.placement : null;
    if (!advertiserName) return err('Advertiser name is required.', 422);
    if (!advertiserContact && !advertiserEmail) return err('Advertiser contact or email is required.', 422);
    if (!title) return err('Campaign title is required.', 422);
    if (!placement) return err('Choose a valid advertising placement.', 422);
    const category = cleanString(body.category, 40).toLowerCase();
    if (category && !CATEGORIES.includes(category)) return err('Invalid category.', 422);
    const priceTzs = Math.round(Number(body.priceTzs));
    if (!Number.isFinite(priceTzs) || priceTzs < 0) return err('A valid campaign price in TZS is required.', 422);
    const startsAt = parseDateInput(body.startsAt);
    const endsAt = parseDateInput(body.endsAt);
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      return err('Valid start and end dates are required (end after start).', 422);
    }
    const now = new Date();
    const status = startsAt.getTime() > now.getTime() ? 'scheduled'
      : endsAt.getTime() <= now.getTime() ? 'expired' : 'active';
    const campaign = {
      id: newId('ad'),
      advertiserName,
      advertiserContact,
      advertiserEmail,
      title,
      description: cleanString(body.description, 600),
      placement,
      category,
      packageId: cleanString(body.packageId, 80) || null,
      vendorId: cleanString(body.vendorId, 80) || null,
      priceTzs,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status,
      paymentRequestId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    db.advertising_campaigns.push(campaign);
    audit(db, user, 'campaign_created', 'advertising_campaign', campaign.id, {
      note: `Registered advertiser ${advertiserName} for campaign "${title}"`,
      details: { placement, priceTzs, startsAt: campaign.startsAt, endsAt: campaign.endsAt, status },
    });
    await saveDatabase();
    return json({ campaign: campaignView(campaign, db) }, 201);
  }

  const campaignMatch = pathname.match(/^\/api\/revenue\/campaigns\/([a-zA-Z0-9_-]+)$/);
  if (campaignMatch && method === 'PATCH') {
    if (requireSuperAdmin()) return;
    const campaign = db.advertising_campaigns.find(c => c.id === campaignMatch[1]);
    if (!campaign) return err('Campaign not found', 404);
    const body = await readBody();
    const summary = (c) => ({
      title: c.title, placement: c.placement, priceTzs: c.priceTzs,
      startsAt: c.startsAt, endsAt: c.endsAt, status: c.status,
    });
    const before = summary(campaign);
    if (body.action === 'cancel') {
      campaign.status = 'cancelled';
      campaign.updatedAt = nowIso();
      audit(db, user, 'campaign_cancelled', 'advertising_campaign', campaign.id, {
        note: cleanString(body.note, 500) || 'Cancelled advertising campaign',
        details: { before, after: { status: campaign.status } },
      });
      await saveDatabase();
      return json({ campaign: campaignView(campaign, db) });
    }
    // Validate all changes on a copy so a failed request never leaves the
    // stored campaign partially mutated.
    const next = { ...campaign };
    if (body.advertiserName !== undefined) {
      const value = cleanString(body.advertiserName, 160);
      if (!value) return err('Advertiser name is required.', 422);
      next.advertiserName = value;
    }
    if (body.advertiserContact !== undefined) next.advertiserContact = cleanString(body.advertiserContact, 120);
    if (body.advertiserEmail !== undefined) next.advertiserEmail = cleanString(body.advertiserEmail, 160);
    if (!next.advertiserContact && !next.advertiserEmail) {
      return err('Advertiser contact or email is required.', 422);
    }
    if (body.title !== undefined) {
      const value = cleanString(body.title, 160);
      if (!value) return err('Campaign title is required.', 422);
      next.title = value;
    }
    if (body.description !== undefined) next.description = cleanString(body.description, 600);
    if (body.placement !== undefined) {
      if (!AD_PLACEMENTS.includes(body.placement)) return err('Invalid placement.', 422);
      next.placement = body.placement;
    }
    if (body.category !== undefined) {
      const category = cleanString(body.category, 40).toLowerCase();
      if (category && !CATEGORIES.includes(category)) return err('Invalid category.', 422);
      next.category = category;
    }
    if (body.priceTzs !== undefined) {
      const priceTzs = Math.round(Number(body.priceTzs));
      if (!Number.isFinite(priceTzs) || priceTzs < 0) return err('A valid campaign price in TZS is required.', 422);
      next.priceTzs = priceTzs;
    }
    if (body.startsAt !== undefined || body.endsAt !== undefined) {
      const startsAt = parseDateInput(body.startsAt !== undefined ? body.startsAt : next.startsAt);
      const endsAt = parseDateInput(body.endsAt !== undefined ? body.endsAt : next.endsAt);
      if (!startsAt || !endsAt || endsAt <= startsAt) {
        return err('Valid start and end dates are required (end after start).', 422);
      }
      next.startsAt = startsAt.toISOString();
      next.endsAt = endsAt.toISOString();
    }
    const now = new Date();
    next.status = new Date(next.startsAt).getTime() > now.getTime() ? 'scheduled'
      : new Date(next.endsAt).getTime() <= now.getTime() ? 'expired' : 'active';
    next.updatedAt = now.toISOString();
    Object.assign(campaign, next);
    audit(db, user, 'campaign_updated', 'advertising_campaign', campaign.id, {
      note: cleanString(body.note, 500) || `Updated advertising campaign "${campaign.title}"`,
      details: { before, after: summary(campaign) },
    });
    await saveDatabase();
    return json({ campaign: campaignView(campaign, db) });
  }

  // ---------------------------------------------------------- dashboard
  if (pathname === '/api/revenue/dashboard' && method === 'GET') {
    if (requireSuperAdmin()) return;
    const from = cleanString(urlObj.searchParams.get('from'), 10);
    const to = cleanString(urlObj.searchParams.get('to'), 10);
    const now = new Date();
    const monthKey = now.toISOString().slice(0, 7);
    const yearKey = now.toISOString().slice(0, 4);
    const transactions = [...(db.revenue_transactions || [])]
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
    const sum = (list) => list.reduce((acc, t) => acc + (Number(t.amountTzs) || 0), 0);
    const filteredTx = transactions.filter(t => inDateRange(t.recordedAt, from || null, to || null));
    const bySource = {};
    const byMethod = {};
    for (const t of filteredTx) {
      bySource[t.sourceType] = (bySource[t.sourceType] || 0) + (Number(t.amountTzs) || 0);
      byMethod[t.method] = (byMethod[t.method] || 0) + (Number(t.amountTzs) || 0);
    }
    const pendingRequests = (db.payment_requests || [])
      .filter(r => r.status === 'pending_verification')
      .sort((a, b) => String(a.submittedAt || a.createdAt).localeCompare(String(b.submittedAt || b.createdAt)));
    const awaitingDetails = (db.payment_requests || []).filter(r => r.status === 'awaiting_details');
    const activeSubscriptions = (db.vendor_subscriptions || []).filter(s =>
      s.status === 'active' && new Date(s.endsAt).getTime() > now.getTime()
    );
    const expiringSubscriptions = activeSubscriptions
      .filter(s => new Date(s.endsAt).getTime() - now.getTime() <= EXPIRING_SOON_MS)
      .sort((a, b) => String(a.endsAt).localeCompare(String(b.endsAt)));
    const activeFeatured = (db.featured_listings || []).filter(l =>
      l.status === 'active'
      && new Date(l.startsAt).getTime() <= now.getTime()
      && new Date(l.endsAt).getTime() > now.getTime()
    );
    const activeCampaigns = (db.advertising_campaigns || []).filter(c =>
      c.status === 'active'
      && new Date(c.startsAt).getTime() <= now.getTime()
      && new Date(c.endsAt).getTime() > now.getTime()
    );
    return json({
      summary: {
        totalRevenueCollected: sum(transactions),
        revenueThisMonth: sum(transactions.filter(t => String(t.recordedAt).slice(0, 7) === monthKey)),
        revenueThisYear: sum(transactions.filter(t => String(t.recordedAt).slice(0, 4) === yearKey)),
        filteredRevenueCollected: sum(filteredTx),
        pendingVerificationCount: pendingRequests.length,
        pendingVerificationAmountTzs: sum(pendingRequests),
        awaitingDetailsCount: awaitingDetails.length,
        activePremiumSubscriptions: activeSubscriptions.length,
        activeFeaturedListings: activeFeatured.length,
        activeAdvertisingCampaigns: activeCampaigns.length,
        expiringSubscriptionsCount: expiringSubscriptions.length,
      },
      breakdownBySource: bySource,
      breakdownByMethod: byMethod,
      transactions: filteredTx.map(t => transactionView(t, db)),
      pendingRequests: pendingRequests.map(r => requestView(r, db, { includeInstructions: true })),
      awaitingDetailsRequests: awaitingDetails.map(r => requestView(r, db, { includeInstructions: false })),
      expiringSubscriptions: expiringSubscriptions.map(s => subscriptionView(s, db)),
      filters: { from: from || null, to: to || null },
    });
  }

  if (pathname === '/api/revenue/audit' && method === 'GET') {
    if (requireSuperAdmin()) return;
    const limit = Math.max(1, Math.min(500, Number(urlObj.searchParams.get('limit')) || 100));
    const logs = [...(db.revenue_audit_logs || [])]
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, limit);
    return json({ auditLogs: logs });
  }

  // ------------------------------------------------------------- vendor/customer self
  if (pathname === '/api/revenue/my' && method === 'GET') {
    if (requireAuth()) return;
    const vendor = resolveVendor(db, user);
    const myRequests = (db.payment_requests || [])
      .filter(r => ownsRequest(r))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(r => requestView(r, db, { includeInstructions: false }));
    let activeSubscription = null;
    let subscriptionHistory = [];
    let featuredListings = [];
    if (vendor) {
      subscriptionHistory = (db.vendor_subscriptions || [])
        .filter(s => s.vendorId === vendor.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .map(s => subscriptionView(s, db));
      activeSubscription = subscriptionHistory.find(s =>
        s.status === 'active' && new Date(s.endsAt).getTime() > Date.now()
      ) || null;
      featuredListings = (db.featured_listings || [])
        .filter(l => l.vendorId === vendor.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .map(l => featuredView(l, db));
    }
    const notifications = (db.notifications || [])
      .filter(n => n.userId === user.id && !n.workspaceId)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const packages = (db.revenue_packages || [])
      .filter(p => p.active)
      .sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const transactions = (db.revenue_transactions || [])
      .filter(t => t.requesterId === user.id || (vendor && t.vendorId === vendor.id))
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))
      .map(t => transactionView(t, db));
    return json({
      vendor: vendor ? { id: vendor.id, name: vendor.name, category: vendor.category, location: vendor.location, status: vendor.status || null } : null,
      activeSubscription,
      subscriptionHistory,
      featuredListings,
      paymentRequests: myRequests,
      transactions,
      notifications,
      packages,
    });
  }

  const notifReadMatch = pathname.match(/^\/api\/revenue\/notifications\/([a-zA-Z0-9_-]+)\/read$/);
  if (notifReadMatch && method === 'POST') {
    if (requireAuth()) return;
    const notif = (db.notifications || []).find(n =>
      n.id === notifReadMatch[1] && n.userId === user.id && !n.workspaceId
    );
    if (!notif) return err('Notification not found', 404);
    notif.read = true;
    await saveDatabase();
    return json({ notification: notif });
  }

  if (pathname === '/api/revenue/notifications/read-all' && method === 'POST') {
    if (requireAuth()) return;
    (db.notifications || [])
      .filter(n => n.userId === user.id && !n.workspaceId && !n.read)
      .forEach(n => { n.read = true; });
    await saveDatabase();
    return json({ success: true });
  }

  return err(`API endpoint not found: ${method} ${pathname}`, 404);
}
