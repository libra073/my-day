import React, { useCallback, useEffect, useState } from 'react';
import {
  Crown, Sparkles, Megaphone, Clock, Check, AlertTriangle, Wallet, Bell, ArrowUpRight,
} from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { revenueApi } from '../../services/revenueApi';
import PaymentRequestModal from './PaymentRequestModal';
import {
  glassCard, pick, fmtTzs, formatDate, daysLeft, categoryLabel,
  FEATURED_STATUS, SUBSCRIPTION_STATUS, RevenueBadge, PayStatusBadge,
  RevenueError, RevenueLoading, EmptyState,
} from './revenueShared';

function PackageCard({ pkg, language, actionLabel, onAction, disabled }) {
  const isSw = language === 'sw';
  const features = pkg.features || {};
  const free = Number(pkg.priceTzs) === 0;
  return (
    <article className="rev-pkg-card glass-slab glass-frosted-optical" style={glassCard}>
      <div className="rev-pkg-head">
        <div>
          {features.badge && <span className="rev-pkg-badge">{features.badge}</span>}
          <h4>{pick(pkg.name, language)}</h4>
        </div>
        <div className="rev-pkg-price">
          {free ? (isSw ? 'Bure' : 'Free') : fmtTzs(pkg.priceTzs)}
          {!free && Number(pkg.durationDays) > 0 && (
            <span>/{Number(pkg.durationDays)} {isSw ? 'siku' : 'days'}</span>
          )}
        </div>
      </div>
      {pick(pkg.description, language) && <p className="rev-pkg-desc">{pick(pkg.description, language)}</p>}
      <ul className="rev-benefits">
        {(pkg.benefits || []).map((b, i) => (
          <li key={i}><Check size={13} /> <span>{pick(b, language)}</span></li>
        ))}
      </ul>
      {pkg.kind === 'subscription' && (
        <div className="rev-feature-chips">
          {features.increasedVisibility && <span>{isSw ? 'Mwonekano zaidi' : 'Increased visibility'}</span>}
          {features.priorityPlacement && <span>{isSw ? 'Nafasi ya kipaumbele' : 'Priority placement'}</span>}
          {features.maxPortfolioImages > 0 && (
            <span>{isSw ? `Hadi picha ${features.maxPortfolioImages}` : `Up to ${features.maxPortfolioImages} photos`}</span>
          )}
        </div>
      )}
      {onAction && (
        <button
          type="button"
          className="mktg-btn rev-pkg-btn"
          onClick={() => onAction(pkg)}
          disabled={disabled}
        >
          {actionLabel}
        </button>
      )}
    </article>
  );
}

export default function VendorRevenuePanel({ provider = null }) {
  const { language, user } = useAppContext();
  const isSw = language === 'sw';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [resuming, setResuming] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await revenueApi.my();
      setData(res);
    } catch (e) {
      setError(e.message || (isSw ? 'Imeshindikana kupakia taarifa za mapato.' : 'Could not load revenue information.'));
    } finally {
      setLoading(false);
    }
  }, [isSw]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <RevenueLoading language={language} />;

  const activeSub = data?.activeSubscription || null;
  const latestSub = data?.subscriptionHistory?.[0] || null;
  const packages = data?.packages || [];
  const subscriptionPackages = packages.filter(p => p.kind === 'subscription');
  const featuredPackages = packages.filter(p => p.kind === 'featured');
  const adPackages = packages.filter(p => p.kind === 'advertising');
  const requests = data?.paymentRequests || [];
  const featuredListings = data?.featuredListings || [];
  const notifications = data?.notifications || [];
  const unread = notifications.filter(n => !n.read);
  const vendor = data?.vendor || provider;

  const openPurchase = (pkg) => setModal({ pkg, targetKind: pkg.kind, existingRequest: null });

  const resumeRequest = async (request) => {
    setResuming(request.id);
    setError('');
    try {
      const res = await revenueApi.paymentRequest(request.id);
      setModal({
        pkg: res.package || request.package,
        targetKind: res.paymentRequest.kind,
        existingRequest: res.paymentRequest,
      });
    } catch (e) {
      setError(e.message || 'Could not open the payment request.');
    }
    setResuming('');
  };

  const markRead = async (id) => {
    try {
      await revenueApi.markNotificationRead(id);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const markAllRead = async () => {
    try {
      await revenueApi.markAllNotificationsRead();
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const notificationText = (n) => {
    if (n.type === 'subscription_expiring') {
      return {
        title: isSw ? 'Usajili unaisha hivi karibuni' : 'Subscription expiring soon',
        body: isSw ? 'Usajili wako wa Premium unaisha hivi karibuni. Uhuisha ili kuendelea na manufaa.' : 'Your premium subscription expires soon. Renew to keep your benefits.',
      };
    }
    if (n.type === 'subscription_expired') {
      return {
        title: isSw ? 'Usajili umeisha' : 'Subscription expired',
        body: isSw ? 'Usajili wako umeisha na manufaa ya Premium yamezimwa. Uhuisha ili kuyarejesha.' : 'Your subscription expired and premium benefits were removed. Renew to restore them.',
      };
    }
    return { title: n.title, body: n.message };
  };

  const subActionMeta = (pkg) => {
    if (Number(pkg.priceTzs) === 0) return { disabled: true, label: isSw ? 'Hujumuisha kwenye mpango wa bure' : 'Included in free plan' };
    if (activeSub && activeSub.packageId === pkg.id) return { disabled: false, label: isSw ? 'Uhuisha usajili' : 'Renew subscription' };
    if (activeSub) return { disabled: false, label: isSw ? 'Badilisha kwenda mpango huu' : 'Switch to this plan' };
    if (latestSub && latestSub.status === 'expired') return { disabled: false, label: isSw ? 'Rejesha kwa mpango huu' : 'Reactivate with this plan' };
    return { disabled: false, label: isSw ? 'Chagua mpango huu' : 'Choose this plan' };
  };

  return (
    <div className="rev-panel">
      <RevenueError error={error} language={language} onRetry={load} />

      {unread.length > 0 && (
        <div className="rev-notice glass-slab glass-frosted-optical" style={glassCard}>
          <div className="rev-notice-head">
            <strong><Bell size={15} /> {isSw ? 'Taarifa za usajili' : 'Subscription notifications'}</strong>
            <button type="button" className="mktg-btn mktg-btn--ghost" style={{ padding: '0.3rem 0.8rem' }} onClick={markAllRead}>
              {isSw ? 'Zote zimesomwa' : 'Mark all read'}
            </button>
          </div>
          {unread.map(n => {
            const text = notificationText(n);
            return (
              <div key={n.id} className="rev-notice-row">
                <AlertTriangle size={15} />
                <span><strong>{text.title}:</strong> {text.body}</span>
                <button type="button" className="rev-icon-btn" onClick={() => markRead(n.id)} aria-label={isSw ? 'Weka imesomwa' : 'Mark as read'}>
                  <Check size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Current subscription status */}
      <div className="rev-status-grid">
        <section className="glass-slab glass-frosted-optical" style={{ ...glassCard, padding: '1.4rem' }}>
          <div className="rev-section-kicker"><Crown size={14} /> {isSw ? 'Hali ya usajili wako' : 'Your subscription status'}</div>
          {activeSub ? (
            <>
              <div className="rev-status-title">
                <h2>{pick(activeSub.package?.name, language) || activeSub.packageId}</h2>
                <RevenueBadge meta={SUBSCRIPTION_STATUS.active} language={language} />
              </div>
              <p className="rev-status-line">
                {isSw ? 'Inatumika hadi' : 'Active until'} <strong>{formatDate(activeSub.endsAt)}</strong>
                {' · '}{daysLeft(activeSub.endsAt)} {isSw ? 'siku zimebaki' : 'days left'}
              </p>
              {activeSub.package?.features?.badge && (
                <p className="rev-status-line">
                  {isSw ? 'Beji ya promosheni:' : 'Promotional badge:'} <strong>{activeSub.package.features.badge}</strong>
                </p>
              )}
            </>
          ) : latestSub && latestSub.status === 'expired' ? (
            <>
              <div className="rev-status-title">
                <h2>{isSw ? 'Usajili umeisha' : 'Subscription expired'}</h2>
                <RevenueBadge meta={SUBSCRIPTION_STATUS.expired} language={language} />
              </div>
              <p className="rev-status-line">
                {isSw ? 'Uliisha tarehe' : 'Expired on'} <strong>{formatDate(latestSub.endsAt)}</strong>. {isSw ? 'Manufaa ya Premium yamezimwa.' : 'Premium benefits are inactive.'}
              </p>
            </>
          ) : (
            <>
              <div className="rev-status-title">
                <h2>{isSw ? 'Mpango wa Msingi (Bure)' : 'Basic plan (Free)'}</h2>
                <span className="rev-badge" style={{ color: '#64748B', borderColor: '#64748B55', background: '#64748B14' }}>
                  {isSw ? 'Bure' : 'Free'}
                </span>
              </div>
              <p className="rev-status-line">
                {isSw ? 'Huenda ukachagua mpango wa Premium au Business hapa chini.' : 'Choose a Premium or Business plan below to add premium benefits.'}
              </p>
            </>
          )}
        </section>

        <section className="glass-slab glass-frosted-optical" style={{ ...glassCard, padding: '1.4rem' }}>
          <div className="rev-section-kicker"><Sparkles size={14} /> {isSw ? 'Nafasi ya kipekee (Featured)' : 'Featured placement status'}</div>
          {featuredListings.some(l => l.status === 'active' && new Date(l.endsAt).getTime() > Date.now()) ? (
            featuredListings
              .filter(l => l.status === 'active' && new Date(l.endsAt).getTime() > Date.now())
              .map(l => (
                <div key={l.id} className="rev-status-title" style={{ marginTop: '0.35rem' }}>
                  <div>
                    <strong style={{ fontSize: '0.95rem' }}>
                      {l.placement === 'category'
                        ? `${isSw ? 'Kategoria' : 'Category'}: ${categoryLabel(l.category, language)}`
                        : (isSw ? 'Ukurasa wa nyumbani' : 'Homepage')}
                    </strong>
                    <p className="rev-status-line">{isSw ? 'Hadi' : 'Until'} {formatDate(l.endsAt)} · {daysLeft(l.endsAt)} {isSw ? 'siku' : 'days'}</p>
                  </div>
                  <RevenueBadge meta={FEATURED_STATUS.active} language={language} />
                </div>
              ))
          ) : (
            <p className="rev-status-line">
              {isSw ? 'Hakuna nafasi ya kipekee inayotumika. Nunua nafasi hapa chini.' : 'No active featured placement. Purchase one below.'}
            </p>
          )}
        </section>
      </div>

      {/* Subscription plans */}
      <section className="rev-section">
        <div className="rev-section-head">
          <div>
            <h3><Crown size={17} /> {isSw ? 'Vifurushi vya usajili' : 'Subscription packages'}</h3>
            <p>{isSw ? 'Linganisha manufaa na uchague mpango. Bei na muda hupangwa na wasimamizi wa MY DAY.' : 'Compare benefits and choose a plan. Prices and durations are set by MY DAY administrators.'}</p>
          </div>
        </div>
        <div className="rev-pkg-grid">
          {subscriptionPackages.map(pkg => {
            const meta = subActionMeta(pkg);
            return (
              <PackageCard
                key={pkg.id}
                pkg={pkg}
                language={language}
                actionLabel={meta.label}
                disabled={meta.disabled}
                onAction={meta.disabled ? null : openPurchase}
              />
            );
          })}
        </div>
      </section>

      {/* Featured listing packages */}
      <section className="rev-section">
        <div className="rev-section-head">
          <div>
            <h3><Sparkles size={17} /> {isSw ? 'Nafasi za kipekee (Featured)' : 'Featured listings'}</h3>
            <p>{isSw ? 'Pata mwonekano wa kipaumbele kwenye ukurasa wa nyumbani au kategoria yako baada ya malipo kuthibitishwa.' : 'Get priority visibility on the homepage or in your category after payment verification.'}</p>
          </div>
        </div>
        <div className="rev-pkg-grid">
          {featuredPackages.map(pkg => (
            <PackageCard
              key={pkg.id}
              pkg={pkg}
              language={language}
              actionLabel={isSw ? 'Nunua nafasi ya kipekee' : 'Purchase featured placement'}
              onAction={openPurchase}
            />
          ))}
        </div>
        {featuredListings.length > 0 && (
          <div className="rev-history-list" style={{ marginTop: '1rem' }}>
            {featuredListings.map(l => (
              <div key={l.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                <div className="rev-history-main">
                  <strong>{pick(l.package?.name, language) || (isSw ? 'Nafasi ya kipekee' : 'Featured placement')}</strong>
                  <span>
                    {l.placement === 'category' ? `${isSw ? 'Kategoria' : 'Category'}: ${categoryLabel(l.category, language)}` : (isSw ? 'Ukurasa wa nyumbani' : 'Homepage')}
                    {' · '}{formatDate(l.startsAt)} → {formatDate(l.endsAt)}
                  </span>
                </div>
                <RevenueBadge meta={FEATURED_STATUS[l.status]} language={language} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Advertising packages */}
      {adPackages.length > 0 && (
        <section className="rev-section">
          <div className="rev-section-head">
            <div>
              <h3><Megaphone size={17} /> {isSw ? 'Matangazo' : 'Advertising'}</h3>
              <p>{isSw ? 'Tangaza biashara yako kwenye MY DAY. Kampeni huanza baada ya msimamizi kuthibitisha malipo.' : 'Advertise your business on MY DAY. Campaigns start after an administrator verifies payment.'}</p>
            </div>
          </div>
          <div className="rev-pkg-grid">
            {adPackages.map(pkg => (
              <PackageCard
                key={pkg.id}
                pkg={pkg}
                language={language}
                actionLabel={isSw ? 'Weka tangazo' : 'Book advertising'}
                onAction={openPurchase}
              />
            ))}
          </div>
        </section>
      )}

      {/* Payment history */}
      <section className="rev-section">
        <div className="rev-section-head">
          <div>
            <h3><Wallet size={17} /> {isSw ? 'Historia ya malipo yako' : 'Your payment history'}</h3>
            <p>{isSw ? 'Ona maombi yako yote na hali zao. Malipo huhesabiwa kama yamekamilika tu baada ya idhini ya msimamizi.' : 'View all your requests and their status. A payment counts as collected only after administrator approval.'}</p>
          </div>
        </div>
        {requests.length === 0 ? (
          <EmptyState language={language}>
            {isSw ? 'Bado hujaomba malipo ya kifurushi chochote.' : 'You have not requested any package payment yet.'}
          </EmptyState>
        ) : (
          <div className="rev-history-list">
            {requests.map(r => (
              <div key={r.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                <div className="rev-history-main">
                  <strong>{pick(r.package?.name, language) || r.packageId}</strong>
                  <span>
                    {fmtTzs(r.amountTzs)} · {isSw ? 'Njia' : 'Method'}: {pick(r.methodLabel, language) || r.method}
                    {r.txnRef ? ` · ${isSw ? 'Kumbukumbu' : 'Ref'}: ${r.txnRef}` : ''}
                    {' · '}{formatDate(r.createdAt, true)}
                  </span>
                  {r.status === 'rejected' && r.rejectionReason && (
                    <span className="rev-reject-reason">{isSw ? 'Sababu:' : 'Reason:'} {r.rejectionReason}</span>
                  )}
                </div>
                <div className="rev-history-side">
                  <PayStatusBadge status={r.status} language={language} />
                  {r.status === 'awaiting_details' && (
                    <button type="button" className="mktg-btn" disabled={resuming === r.id} onClick={() => resumeRequest(r)}>
                      {resuming === r.id
                        ? (isSw ? 'Inafungua…' : 'Opening…')
                        : <>{isSw ? 'Kamilisha malipo' : 'Complete payment'} <ArrowUpRight size={13} /></>}
                    </button>
                  )}
                  {r.status === 'pending_verification' && (
                    <span className="rev-wait-note"><Clock size={12} /> {isSw ? 'Inasubiri msimamizi' : 'Waiting for admin'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {modal && (
        <PaymentRequestModal
          open={Boolean(modal)}
          onClose={() => setModal(null)}
          pkg={modal.pkg}
          targetKind={modal.targetKind}
          vendor={vendor}
          user={user}
          language={language}
          existingRequest={modal.existingRequest}
          onDone={() => load()}
        />
      )}
    </div>
  );
}
