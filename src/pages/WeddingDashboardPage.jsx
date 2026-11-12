import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles, Heart, Calendar, Users, PlusCircle, Star, ArrowRight, Wand2,
  Wallet, Receipt, BadgeCheck, PiggyBank, Layers, Clock, CheckCircle2,
  ChevronRight, ArrowLeft, ArrowRight as ArrowRightIcon, Bell, Settings,
  ShieldAlert, ShieldCheck
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { demoText } from '../i18n/demoContent';
import PaymentModal from '../components/PaymentModal';
import WorkspaceCollaborationCard from '../components/WorkspaceCollaborationCard';
import SharedChecklistCard from '../components/SharedChecklistCard';
import SharedDecisionsCard from '../components/SharedDecisionsCard';
import SharedBudgetLedgerCard from '../components/SharedBudgetLedgerCard';
import OverviewDashboard from '../components/dashboard/OverviewDashboard';

function useCountdown(dateStr) {
  const target = dateStr ? new Date(dateStr).getTime() : NaN;
  const calc = () => {
    if (Number.isNaN(target)) return null;
    const diff = Math.max(0, target - Date.now());
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff / 3600000) % 24),
      minutes: Math.floor((diff / 60000) % 60),
    };
  };
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    const t = setInterval(() => setLeft(calc()), 60000);
    return () => clearInterval(t);
  }, [dateStr]);
  return left;
}

function AnimatedNumber({ value, prefix = '' }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setN(value); return; }
    let raf; const start = performance.now(); const dur = 900;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / dur);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{prefix}{n.toLocaleString()}</>;
}

export default function WeddingDashboardPage() {
  const { wedding, bookings, providers, isLoggedIn, openAuthModal, language, t, user } = useAppContext();
  const [activePaymentModal, setActivePaymentModal] = useState(null);
  const countdown = useCountdown(wedding?.date);
  const isSw = language === 'sw';

  // the dashboard owns its own chrome on desktop (rail + search bar)
  useEffect(() => {
    document.documentElement.dataset.appShell = 'dashboard';
    return () => { delete document.documentElement.dataset.appShell; };
  }, []);

  const ALL_CATEGORIES = [
    { id: 'kumbi', name: isSw ? 'Kumbi (Ukumbi)' : 'Kumbi (Venue)', icon: '🏰' },
    { id: 'catering', name: isSw ? 'Chakula & Vinywaji' : 'Catering & Dining', icon: '🍽️' },
    { id: 'wapambaji', name: isSw ? 'Wapambaji (Mapambo)' : 'Wapambaji (Decorators)', icon: '🎨' },
    { id: 'entertainment', name: isSw ? 'MCs & Burudani' : 'MCs & Entertainment', icon: '🎤' },
    { id: 'saloon', name: isSw ? 'Saluni & Urembo' : 'Saloon & Barbershop', icon: '💇' },
    { id: 'transport', name: isSw ? 'Usafiri & Magari' : 'Transport & Luxury Cars', icon: '🚗' },
  ];

  // 1. Visitors without an account: friendly sign-up/login reminder
  if (!isLoggedIn) {
    return (
      <div className="container" style={{ padding: '4rem 1.25rem', textAlign: 'center' }}>
        <div className="glass-card glass-frosted-optical" style={{
          maxWidth: 580,
          margin: '0 auto',
          padding: '3rem 2rem',
          borderRadius: '28px'
        }}>
          <div className="glass-crystal" style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.25rem'
          }}>
            <Heart size={32} color="var(--liquid-sapphire-500, #0066EE)" fill="var(--liquid-sapphire-500, #0066EE)" />
          </div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--app-text-primary, #0f172a)', marginBottom: '0.75rem', letterSpacing: '-0.02em' }}>
            {t('auth_prompt_title', isSw ? 'Fungua akaunti yako ya MY DAY ili kuendelea.' : 'Create your free MY DAY account to continue.')}
          </h2>
          <p style={{ color: 'var(--app-text-secondary, #475569)', lineHeight: 1.6, marginBottom: '2rem' }}>
            {t('auth_prompt_desc', isSw ? 'Jiunge na MY DAY ili kuhifadhi mipango ya harusi yako, kusimamia bajeti, kuwasiliana na watoa huduma, na kupanga kila kitu sehemu moja.' : 'Join MY DAY to save your wedding plans, manage your budget, connect with vendors, and keep everything organized in one place.')}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => openAuthModal({ initialTab: 'register' })}
              className="btn-primary"
              style={{ padding: '0.85rem 1.75rem' }}
            >
              <Sparkles size={16} /> {t('auth_prompt_create_btn', isSw ? 'Fungua Akaunti' : 'Create Account')}
            </button>
            <button
              type="button"
              onClick={() => openAuthModal({ initialTab: 'login' })}
              className="btn-liquid-white"
              style={{ padding: '0.85rem 1.75rem' }}
            >
              {t('auth_prompt_login_btn', isSw ? 'Ingia' : 'Log In')}
            </button>
            <Link to="/marketplace" className="button" style={{ background: 'transparent', border: '1.5px solid rgba(148, 163, 184, 0.25)', color: 'var(--app-text-secondary, #475569)', borderRadius: 'var(--radius-pill)', padding: '0.85rem 1.4rem' }}>
              {t('celebration_browse_cta', isSw ? 'Tazama Watoa Huduma' : 'Browse Vendors')}
            </Link>
          </div>
        </div>
      </div>
 );
  }

  // 2. Logged-in users without a wedding: clear invitation to create wedding
  if (!wedding || !wedding.id) {
    return (
      <div className="container" style={{ padding: '4rem 1.25rem', textAlign: 'center' }}>
        <div className="glass-card glass-frosted-optical" style={{
          maxWidth: 580,
          margin: '0 auto',
          padding: '3rem 2rem',
          borderRadius: '28px'
        }}>
          <div className="glass-crystal" style={{
            width: 68,
            height: 68,
            borderRadius: '50%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.25rem'
          }}>
            <Heart size={32} color="var(--liquid-sapphire-500, #0066EE)" fill="var(--liquid-sapphire-500, #0066EE)" />
          </div>
          <h2 style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--app-text-primary, #0f172a)', marginBottom: '0.75rem', letterSpacing: '-0.02em' }}>
            {t('no_wedding_title', isSw ? 'Bado hujaweka maelezo ya harusi yako. Tuanze sasa!' : "You haven't created your wedding yet. Let's get started!")}
          </h2>
          <p style={{ color: 'var(--app-text-secondary, #475569)', lineHeight: 1.6, marginBottom: '2rem' }}>
            {t('no_wedding_desc', isSw ? 'Weka tarehe ya harusi yako na bajeti ili ufungue dashibodi binafsi, mfuatiliaji wa watoa huduma, na kihesabu siku.' : 'Set up your wedding date and budget to unlock your personalized planning dashboard, vendor tracker, and live countdown.')}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to="/wedding" className="btn-primary" style={{ padding: '0.85rem 1.75rem' }}>
              <Sparkles size={16} /> {t('no_wedding_create_btn', isSw ? 'Weka Maelezo ya Harusi' : 'Create Wedding')}
            </Link>
            <Link to="/marketplace" className="btn-liquid-white" style={{ padding: '0.85rem 1.75rem' }}>
              {t('celebration_browse_cta', isSw ? 'Tazama Watoa Huduma' : 'Browse Vendors')}
            </Link>
          </div>
        </div>
      </div>
 );
  }

  const totalBookedAmount = (bookings || []).reduce((sum, b) => sum + (b.price || 0), 0);
  const totalPaidAmount = (bookings || []).reduce((sum, b) => sum + (b.paidAmount || 0), 0);
  const targetBudget = wedding.budget || 0;
  const remainingBudget = Math.max(0, targetBudget - totalBookedAmount);
  const budgetUsagePct = targetBudget > 0 ? Math.min(100, Math.round((totalBookedAmount / targetBudget) * 100)) : 0;

  const categoryStatusMap = ALL_CATEGORIES.map(cat => {
    const bookedCategory = bookings.find(b => b.category === cat.id);
    return {
      ...cat,
      isBooked: !!bookedCategory,
      booking: bookedCategory,
      provider: bookedCategory ? providers.find(p => p.id === bookedCategory.providerId) : null
    };
  });

  const featured = [...providers].filter(p => p.isFeatured).slice(0, 3);
  const bookedCount = categoryStatusMap.filter(c => c.isBooked).length;
  const userName = (wedding.bride || user?.name || 'Mariya').split(' ')[0];

  return (
    <div className="container" style={{ padding: '1.75rem 1.25rem 3.5rem' }}>
      {/* ── Unverified Email Banner ── */}
      {user && user.emailVerified === false && (
        <div className="email-verify-banner" role="alert">
          <div className="email-verify-banner__content">
            <span className="email-verify-banner__icon">
              <ShieldAlert size={18} />
            </span>
            <div className="email-verify-banner__text">
              <strong>{isSw ? 'Barua pepe yako haijathibitishwa bado.' : 'Your email address is unverified.'}</strong>
              <span>
                {isSw
                  ? `Tafadhali thibitisha ${user.email} ili kupokea taarifa za mikataba na malipo ya harusi yako.`
                  : `Please verify ${user.email} to receive booking confirmations, receipts, and vendor updates.`}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="email-verify-banner__btn btn-sweep"
            onClick={() => openAuthModal({ initialTab: 'verify', initialEmail: user.email })}
          >
            <ShieldCheck size={14} />
            <span>{isSw ? 'Thibitisha Sasa' : 'Verify Now'}</span>
          </button>
        </div>
 )}

      {/* ── Reference-composition overview (rail, charts, stats) ── */}
      <OverviewDashboard />

      {/* ── Preserved Deep Workspace Collaboration Tools ────────── */}
      <WorkspaceCollaborationCard />
      <SharedChecklistCard />
      <SharedDecisionsCard />
      <SharedBudgetLedgerCard />

      {/* Payment Modal */}
      {activePaymentModal && (
        <PaymentModal
          booking={activePaymentModal}
          bookingId={activePaymentModal.bookingId || activePaymentModal._id || activePaymentModal.id}
          amount={activePaymentModal.amount || activePaymentModal.depositAmount || activePaymentModal.price}
          onClose={() => setActivePaymentModal(null)}
          onSuccess={() => setActivePaymentModal(null)}
        />
 )}
    </div>
 );
}
