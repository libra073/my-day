import React from 'react';

export const pick = (pair, language) => (pair && (pair[language] || pair.en)) || '';

export const fmtTzs = (n) => `TSh ${Number(n || 0).toLocaleString()}`;

export const CATEGORY_OPTIONS = [
  { id: 'wapambaji', en: 'Decorators', sw: 'Wapambaji' },
  { id: 'kumbi', en: 'Venues', sw: 'Kumbi' },
  { id: 'entertainment', en: 'MCs & Entertainment', sw: 'MCs & Burudani' },
  { id: 'catering', en: 'Catering & Food', sw: 'Chakula na Huduma za Chakula' },
  { id: 'saloon', en: 'Saloon & Beauty', sw: 'Saluni na Urembo' },
  { id: 'transport', en: 'Transport', sw: 'Usafiri' },
];

export const categoryLabel = (id, language) => {
  const row = CATEGORY_OPTIONS.find(c => c.id === id);
  return row ? (language === 'sw' ? row.sw : row.en) : id;
};

export const PAYMENT_METHODS = [
  { id: 'mpesa', label: { en: 'M-Pesa', sw: 'M-Pesa' } },
  { id: 'mixx', label: { en: 'Mixx by Yas', sw: 'Mixx by Yas' } },
  { id: 'airtel_money', label: { en: 'Airtel Money', sw: 'Airtel Money' } },
  { id: 'bank_transfer', label: { en: 'Bank transfer', sw: 'Uhamisho wa benki' } },
  { id: 'cash', label: { en: 'Cash', sw: 'Fedha taslimu' } },
];

export const methodLabel = (id, language) => {
  const row = PAYMENT_METHODS.find(m => m.id === id);
  return row ? pick(row.label, language) : id;
};

export const PAY_STATUS = {
  awaiting_details: { en: 'Awaiting payment reference', sw: 'Inasubiri kumbukumbu ya malipo', tone: '#64748B' },
  pending_verification: { en: 'Pending verification', sw: 'Inasubiri uthibitishaji', tone: '#b45309' },
  approved: { en: 'Approved & paid', sw: 'Imeidhinishwa na kulipwa', tone: '#059669' },
  rejected: { en: 'Rejected', sw: 'Imekataliwa', tone: '#dc2626' },
  cancelled: { en: 'Cancelled', sw: 'Imefutwa', tone: '#64748B' },
};

export const REVENUE_SOURCES = {
  subscription: { en: 'Premium subscriptions', sw: 'Usajili wa Premium', tone: '#0071E3' },
  featured: { en: 'Featured listings', sw: 'Orodha za kipekee', tone: '#7c6cf8' },
  advertising: { en: 'Advertising', sw: 'Matangazo', tone: '#ec4899' },
  planning_service: { en: 'Premium planning services', sw: 'Huduma za kupanga za kipekee', tone: '#059669' },
};

export const FEATURED_STATUS = {
  active: { en: 'Active', sw: 'Inatumika', tone: '#059669' },
  scheduled: { en: 'Scheduled', sw: 'Imepangwa', tone: '#0071E3' },
  expired: { en: 'Expired', sw: 'Imeisha', tone: '#64748B' },
  cancelled: { en: 'Cancelled', sw: 'Imefutwa', tone: '#dc2626' },
};

export const CAMPAIGN_STATUS = {
  scheduled: { en: 'Scheduled', sw: 'Imepangwa', tone: '#0071E3' },
  active: { en: 'Active', sw: 'Inatumika', tone: '#059669' },
  expired: { en: 'Expired', sw: 'Imeisha', tone: '#64748B' },
  cancelled: { en: 'Cancelled', sw: 'Imefutwa', tone: '#dc2626' },
};

export const SUBSCRIPTION_STATUS = {
  active: { en: 'Active', sw: 'Inatumika', tone: '#059669' },
  expired: { en: 'Expired', sw: 'Imeisha', tone: '#64748B' },
  cancelled: { en: 'Cancelled', sw: 'Imefutwa', tone: '#dc2626' },
};

export function RevenueBadge({ meta, language, icon = null }) {
  const value = meta || { en: 'Unknown', sw: 'Haijulikani', tone: '#64748B' };
  return (
    <span
      className="rev-badge"
      style={{ color: value.tone, borderColor: `${value.tone}55`, background: `${value.tone}14` }}
    >
      {icon}{language === 'sw' ? value.sw : value.en}
    </span>
  );
}

export function PayStatusBadge({ status, language }) {
  return <RevenueBadge meta={PAY_STATUS[status]} language={language} />;
}

export const glassCard = {
  background: 'var(--slab-bg)',
  borderRadius: '26px',
  border: 'var(--slab-border, 1px solid rgba(255, 255, 255, 0.35))',
  boxShadow: 'var(--slab-shadow)',
  backdropFilter: 'blur(24px) saturate(158%)',
  WebkitBackdropFilter: 'blur(28px) saturate(158%)',
};

export function RevenueError({ error, language, onRetry }) {
  if (!error) return null;
  return (
    <div className="rev-error" role="alert">
      <span>{error}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {language === 'sw' ? 'Jaribu tena' : 'Retry'}
        </button>
      )}
    </div>
  );
}

export function RevenueLoading({ language }) {
  return (
    <div className="rev-loading" aria-busy="true">
      {language === 'sw' ? 'Inapakia…' : 'Loading…'}
    </div>
  );
}

export function EmptyState({ language, children }) {
  return (
    <p className="rev-empty">
      {children || (language === 'sw' ? 'Hakuna kitu hapa bado.' : 'Nothing here yet.')}
    </p>
  );
}

export function formatDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return withTime ? d.toLocaleString() : d.toLocaleDateString();
}

export function daysLeft(iso) {
  if (!iso) return 0;
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return 0;
  return Math.ceil(diff / (24 * 60 * 60 * 1000));
}
