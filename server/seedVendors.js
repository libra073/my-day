// Demo vendor catalogue seed.
//
// The marketplace used to read this list straight from the client bundle
// (src/data/initialData.js). That left the server with an empty vendor table,
// so booking a marketplace vendor always failed with "Vendor not found".
//
// The marketplace now reads from /api/vendors, so the demo catalogue has to
// live on the server. This module maps the client demo providers to the server
// vendor shape (keeping every display field in the jsonb overflow column) and
// is used to seed an empty vendor table on first boot.
import { providers } from '../src/data/initialData.js';

function priceRateFor(p) {
  if (Number.isFinite(Number(p.pricePerDay)) && Number(p.pricePerDay) > 0) return Number(p.pricePerDay);
  if (Number.isFinite(Number(p.pricePerEvent)) && Number(p.pricePerEvent) > 0) return Number(p.pricePerEvent);
  if (Number.isFinite(Number(p.pricePerPerson)) && Number(p.pricePerPerson) > 0) return Number(p.pricePerPerson);
  if (Array.isArray(p.packages) && p.packages.length && Number.isFinite(Number(p.packages[0].price))) {
    return Number(p.packages[0].price);
  }
  return 0;
}

export function seedVendors() {
  const now = new Date().toISOString();
  return providers.map((p) => ({
    ...p,
    id: p.id,
    ownerId: null,
    name: p.name,
    category: p.category,
    location: p.location,
    contact: p.contact || '',
    priceRate: priceRateFor(p),
    unavailableDates: Array.isArray(p.unavailableDates) ? p.unavailableDates : [],
    verified: true,
    status: 'approved',
    createdAt: now,
  }));
}

export default seedVendors;
