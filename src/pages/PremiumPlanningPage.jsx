import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, Check, ArrowUpRight, Clock, ArrowLeft } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { revenueApi } from '../services/revenueApi';
import PaymentRequestModal from '../components/revenue/PaymentRequestModal';
import {
  glassCard, pick, fmtTzs, formatDate, PayStatusBadge, RevenueError, RevenueLoading, EmptyState,
} from '../components/revenue/revenueShared';

export default function PremiumPlanningPage() {
  const { language, isLoggedIn, openAuthModal, user } = useAppContext();
  const isSw = language === 'sw';
  const [services, setServices] = useState(null);
  const [myRequests, setMyRequests] = useState([]);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [resuming, setResuming] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [pkgRes, myRes] = await Promise.all([
        revenueApi.packages(),
        isLoggedIn ? revenueApi.my().catch(() => ({ paymentRequests: [] })) : Promise.resolve({ paymentRequests: [] }),
      ]);
      setServices((pkgRes.packages || []).filter(p => p.kind === 'planning_service'));
      setMyRequests((myRes.paymentRequests || []).filter(r => r.kind === 'planning_service'));
    } catch (e) {
      setError(e.message || (isSw ? 'Imeshindikana kupakia huduma za upangaji.' : 'Could not load planning services.'));
    }
  }, [isLoggedIn, isSw]);

  useEffect(() => { load(); }, [load]);

  const requestService = (pkg) => {
    if (!isLoggedIn) {
      openAuthModal({
        initialTab: 'login',
        contextNote: isSw ? 'Ingia ili kuomba huduma ya upangaji ya kipekee' : 'Sign in to request a premium planning service',
        onSuccess: () => load(),
      });
      return;
    }
    setModal({ pkg, targetKind: 'planning_service', existingRequest: null });
  };

  const resumeRequest = async (request) => {
    setResuming(request.id);
    setError('');
    try {
      const res = await revenueApi.paymentRequest(request.id);
      setModal({ pkg: res.package || request.package, targetKind: 'planning_service', existingRequest: res.paymentRequest });
    } catch (e) {
      setError(e.message);
    }
    setResuming('');
  };

  return (
    <div className="container rev-page" style={{ padding: '2.5rem 1.25rem 4rem' }}>
      <header className="mktg-hero glass-slab glass-frosted-optical" style={{ ...glassCard, marginBottom: '2rem' }}>
        <span className="mktg-badge" style={{ color: '#7c6cf8', borderColor: '#7c6cf855', background: '#7c6cf814' }}>
          <Sparkles size={13} /> {isSw ? 'Huduma za Hiari za Kulipia' : 'Optional Paid Services'}
        </span>
        <h1>{isSw ? 'Huduma za Kipekee za Kupanga Harusi' : 'Premium Wedding Planning Services'}</h1>
        <p>
          {isSw
            ? 'Huduma za hiari za kupanga kutoka timu ya MY DAY. Huchagua kifurushi, hulipa kwa njia rasmi, na timu huthibitisha malipo kabla ya huduma kuanza. AI Planner ya bure ya MY DAY inabaki bure na haijabadilishwa.'
            : 'Optional planning services from the MY DAY team. Choose a package, pay through official channels, and the team verifies payment before the service starts. The free MY DAY AI Planner stays free and unchanged.'}
        </p>
        <Link to="/planner" className="mktg-btn mktg-btn--ghost" style={{ textDecoration: 'none' }}>
          <ArrowLeft size={14} /> {isSw ? 'Tumia AI Planner ya bure' : 'Use the free AI Planner'}
        </Link>
      </header>

      <RevenueError error={error} language={language} onRetry={load} />

      {!services ? <RevenueLoading language={language} /> : services.length === 0 ? (
        <EmptyState language={language}>
          {isSw ? 'Hakuna huduma za upangaji zilizowekwa kwa sasa.' : 'No premium planning services are available right now.'}
        </EmptyState>
      ) : (
        <div className="rev-pkg-grid" style={{ marginBottom: '2.5rem' }}>
          {services.map(pkg => (
            <article key={pkg.id} className="rev-pkg-card glass-slab glass-frosted-optical" style={glassCard}>
              <div className="rev-pkg-head">
                <h4>{pick(pkg.name, language)}</h4>
                <div className="rev-pkg-price">{fmtTzs(pkg.priceTzs)}</div>
              </div>
              <p className="rev-pkg-desc">{pick(pkg.description, language)}</p>
              <ul className="rev-benefits">
                {(pkg.benefits || []).map((b, i) => (
                  <li key={i}><Check size={13} /> <span>{pick(b, language)}</span></li>
                ))}
              </ul>
              <button type="button" className="mktg-btn rev-pkg-btn" onClick={() => requestService(pkg)}>
                {isSw ? 'Omba huduma hii' : 'Request this service'}
              </button>
            </article>
          ))}
        </div>
      )}

      {isLoggedIn && myRequests.length > 0 && (
        <section className="rev-section">
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Maombi yako ya huduma za upangaji' : 'Your planning service requests'}</h3>
              <p>{isSw ? 'Hali zinaonyesha uthibitishaji halisi wa msimamizi.' : 'Statuses show real administrator verification.'}</p>
            </div>
          </div>
          <div className="rev-history-list">
            {myRequests.map(r => (
              <div key={r.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                <div className="rev-history-main">
                  <strong>{pick(r.package?.name, language) || r.packageId}</strong>
                  <span>
                    {fmtTzs(r.amountTzs)} · {isSw ? 'Njia' : 'Method'}: {pick(r.methodLabel, language) || r.method}
                    {r.txnRef ? ` · ${r.txnRef}` : ''} · {formatDate(r.createdAt, true)}
                  </span>
                  {r.status === 'rejected' && r.rejectionReason && (
                    <span className="rev-reject-reason">{isSw ? 'Sababu:' : 'Reason:'} {r.rejectionReason}</span>
                  )}
                </div>
                <div className="rev-history-side">
                  <PayStatusBadge status={r.status} language={language} />
                  {r.status === 'awaiting_details' && (
                    <button type="button" className="mktg-btn" disabled={resuming === r.id} onClick={() => resumeRequest(r)}>
                      {resuming === r.id ? (isSw ? 'Inafungua…' : 'Opening…') : <>{isSw ? 'Kamilisha malipo' : 'Complete payment'} <ArrowUpRight size={13} /></>}
                    </button>
                  )}
                  {r.status === 'pending_verification' && (
                    <span className="rev-wait-note"><Clock size={12} /> {isSw ? 'Inasubiri msimamizi' : 'Waiting for admin'}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {modal && (
        <PaymentRequestModal
          open={Boolean(modal)}
          onClose={() => setModal(null)}
          pkg={modal.pkg}
          targetKind="planning_service"
          user={user}
          language={language}
          existingRequest={modal.existingRequest}
          onDone={() => load()}
        />
      )}
    </div>
  );
}
