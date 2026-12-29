import React, { useCallback, useEffect, useState } from 'react';
import {
  DollarSign, Clock, Crown, Sparkles, Megaphone, Settings2, Plus, Check, X,
  ClipboardCheck, History, AlertTriangle, Save, Wallet, CalendarDays,
} from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { revenueApi } from '../../services/revenueApi';
import {
  glassCard, pick, fmtTzs, formatDate, daysLeft, categoryLabel, CATEGORY_OPTIONS,
  PAYMENT_METHODS, methodLabel, FEATURED_STATUS, CAMPAIGN_STATUS, SUBSCRIPTION_STATUS,
  REVENUE_SOURCES, RevenueBadge, PayStatusBadge, RevenueError, RevenueLoading, EmptyState,
} from './revenueShared';

const TABS = [
  { id: 'overview', icon: DollarSign },
  { id: 'pending', icon: Clock },
  { id: 'packages', icon: Settings2 },
  { id: 'subscriptions', icon: Crown },
  { id: 'featured', icon: Sparkles },
  { id: 'campaigns', icon: Megaphone },
  { id: 'settings', icon: Wallet },
  { id: 'audit', icon: History },
];

const TAB_LABELS = {
  overview: { en: 'Revenue overview', sw: 'Muhtasari wa mapato' },
  pending: { en: 'Pending verification', sw: 'Inasubiri uthibitishaji' },
  packages: { en: 'Packages & prices', sw: 'Vifurushi na bei' },
  subscriptions: { en: 'Subscriptions', sw: 'Usajili' },
  featured: { en: 'Featured listings', sw: 'Orodha za kipekee' },
  campaigns: { en: 'Advertising', sw: 'Matangazo' },
  settings: { en: 'Payment settings', sw: 'Mipangilio ya malipo' },
  audit: { en: 'Audit log', sw: 'Kumbukumbu za ukaguzi' },
};

const ACTION_LABELS = {
  package_created: { en: 'Package created', sw: 'Kifurushi kimeundwa' },
  package_updated: { en: 'Package updated', sw: 'Kifurushi kimebadilishwa' },
  payment_instructions_updated: { en: 'Payment instructions updated', sw: 'Maelekezo ya malipo yamebadilishwa' },
  payment_request_created: { en: 'Payment request created', sw: 'Ombi la malipo limeundwa' },
  payment_reference_submitted: { en: 'Payment reference submitted', sw: 'Kumbukumbu ya malipo imewasilishwa' },
  payment_request_cancelled: { en: 'Payment request cancelled', sw: 'Ombi la malipo limefutwa' },
  payment_approved: { en: 'Payment approved', sw: 'Malipo yameidhinishwa' },
  payment_rejected: { en: 'Payment rejected', sw: 'Malipo yamekataliwa' },
  subscription_activated: { en: 'Subscription activated', sw: 'Usajili umeanzishwa' },
  subscription_renewed: { en: 'Subscription renewed', sw: 'Usajili umehuishwa' },
  subscription_upgraded: { en: 'Subscription upgraded', sw: 'Usajili umeboreshwa' },
  subscription_extended: { en: 'Subscription extended', sw: 'Usajili umeongezwa' },
  subscription_cancelled: { en: 'Subscription cancelled', sw: 'Usajili umefutwa' },
  subscription_expired: { en: 'Subscription expired', sw: 'Usajili umeisha' },
  featured_listing_activated: { en: 'Featured listing activated', sw: 'Nafasi ya kipekee imeanzishwa' },
  featured_listing_extended: { en: 'Featured listing extended', sw: 'Nafasi ya kipekee imeongezwa' },
  featured_listing_cancelled: { en: 'Featured listing cancelled', sw: 'Nafasi ya kipekee imefutwa' },
  campaign_activated: { en: 'Campaign activated', sw: 'Kampeni imeanzishwa' },
  campaign_created: { en: 'Campaign created', sw: 'Kampeni imeundwa' },
  campaign_updated: { en: 'Campaign updated', sw: 'Kampeni imebadilishwa' },
  campaign_cancelled: { en: 'Campaign cancelled', sw: 'Kampeni imefutwa' },
  planning_service_purchased: { en: 'Planning service purchased', sw: 'Huduma ya upangaji imenunuliwa' },
};

const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const emptyPkgForm = () => ({
  id: null, slug: '', kind: 'subscription', nameEn: '', nameSw: '',
  descriptionEn: '', descriptionSw: '', priceTzs: '', durationDays: '30', sort: '1',
  active: true, benefitsText: '', badge: '', priorityWeight: '0', maxPortfolioImages: '0',
  increasedVisibility: false, priorityPlacement: false, featuredProfile: false,
  defaultPlacement: 'homepage_banner',
});

const emptyCampaignForm = () => ({
  id: null, advertiserName: '', advertiserContact: '', advertiserEmail: '',
  title: '', description: '', placement: 'homepage_banner', category: '',
  priceTzs: '', startsAt: '', endsAt: '',
});

const field = (label, node, hint) => (
  <div className="mktg-field">
    <label>{label}</label>
    {node}
    {hint && <span className="rev-hint">{hint}</span>}
  </div>
);

function requestTargetSummary(r, language) {
  const isSw = language === 'sw';
  const td = r.targetData || {};
  if (r.kind === 'featured') {
    return td.placement === 'category'
      ? `${isSw ? 'Kategoria' : 'Category'}: ${categoryLabel(td.category, language)}`
      : (isSw ? 'Ukurasa wa nyumbani' : 'Homepage placement');
  }
  if (r.kind === 'advertising') {
    return [
      td.title ? `${isSw ? 'Kichwa' : 'Title'}: ${td.title}` : '',
      td.advertiserName ? `${isSw ? 'Mtangazaji' : 'Advertiser'}: ${td.advertiserName}` : '',
      td.placement ? `${isSw ? 'Mahali' : 'Placement'}: ${td.placement}` : '',
      td.category ? `${isSw ? 'Kategoria' : 'Category'}: ${categoryLabel(td.category, language)}` : '',
    ].filter(Boolean).join(' · ');
  }
  if (r.kind === 'planning_service') {
    return [
      td.eventDate ? `${isSw ? 'Tarehe' : 'Date'}: ${td.eventDate}` : '',
      td.location ? `${isSw ? 'Mahali' : 'Location'}: ${td.location}` : '',
      td.guests ? `${isSw ? 'Wageni' : 'Guests'}: ${td.guests}` : '',
      td.notes ? `${isSw ? 'Maelezo' : 'Notes'}: ${td.notes}` : '',
    ].filter(Boolean).join(' · ');
  }
  return r.kind === 'subscription' ? (isSw ? 'Usajili wa muuzaji' : 'Vendor subscription') : '';
}

export default function AdminRevenuePanel() {
  const { language } = useAppContext();
  const isSw = language === 'sw';

  const [tab, setTab] = useState('overview');
  const [dash, setDash] = useState(null);
  const [rangeForm, setRangeForm] = useState({ from: '', to: '' });
  const [appliedRange, setAppliedRange] = useState({ from: '', to: '' });
  const [packages, setPackages] = useState(null);
  const [subs, setSubs] = useState(null);
  const [featured, setFeatured] = useState(null);
  const [campaigns, setCampaigns] = useState(null);
  const [instructions, setInstructions] = useState(null);
  const [instForm, setInstForm] = useState(null);
  const [auditLogs, setAuditLogs] = useState(null);

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [pkgForm, setPkgForm] = useState(null);
  const [campaignForm, setCampaignForm] = useState(null);
  const [selectedReq, setSelectedReq] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [actionState, setActionState] = useState(null); // {type,id,days,note}
  const [instNote, setInstNote] = useState('');

  const loadDash = useCallback(async (filters = appliedRange) => {
    setError('');
    try {
      const res = await revenueApi.dashboard(filters);
      setDash(res);
    } catch (e) {
      setError(e.message || 'Could not load the revenue dashboard.');
    }
  }, [appliedRange]);

  const loadPackages = useCallback(async () => {
    try { setPackages((await revenueApi.packages(true)).packages || []); } catch (e) { setError(e.message); }
  }, []);
  const loadSubs = useCallback(async () => {
    try { setSubs((await revenueApi.subscriptions()).subscriptions || []); } catch (e) { setError(e.message); }
  }, []);
  const loadFeatured = useCallback(async () => {
    try { setFeatured((await revenueApi.featured()).featuredListings || []); } catch (e) { setError(e.message); }
  }, []);
  const loadCampaigns = useCallback(async () => {
    try { setCampaigns((await revenueApi.campaigns()).campaigns || []); } catch (e) { setError(e.message); }
  }, []);
  const loadInstructions = useCallback(async () => {
    try {
      const res = await revenueApi.paymentInstructions();
      setInstructions(res.paymentInstructions);
      setInstForm(JSON.parse(JSON.stringify(res.paymentInstructions.methods || {})));
    } catch (e) { setError(e.message); }
  }, []);
  const loadAudit = useCallback(async () => {
    try { setAuditLogs((await revenueApi.audit(150)).auditLogs || []); } catch (e) { setError(e.message); }
  }, []);

  useEffect(() => { loadDash(appliedRange); }, [appliedRange, loadDash]);

  useEffect(() => {
    setError('');
    setNotice('');
    if (tab === 'pending') loadDash(appliedRange);
    if (tab === 'packages') loadPackages();
    if (tab === 'subscriptions') loadSubs();
    if (tab === 'featured') loadFeatured();
    if (tab === 'campaigns') loadCampaigns();
    if (tab === 'settings' && !instructions) loadInstructions();
    if (tab === 'audit') loadAudit();
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshAfterAction = async () => {
    await loadDash(appliedRange);
    if (tab === 'subscriptions') await loadSubs();
    if (tab === 'featured') await loadFeatured();
    if (tab === 'campaigns') await loadCampaigns();
    if (tab === 'packages') await loadPackages();
  };

  const applyRange = (e) => {
    e.preventDefault();
    if (rangeForm.from && rangeForm.to && rangeForm.to < rangeForm.from) {
      setError(isSw ? 'Tarehe ya mwisho lazima iwe baada ya tarehe ya kuanza.' : 'End date must be after the start date.');
      return;
    }
    setError('');
    setAppliedRange({ from: rangeForm.from, to: rangeForm.to });
    setTab('overview');
  };

  // ------------------------------------------------------------- packages
  const openPkgEdit = (pkg) => {
    if (!pkg) { setPkgForm(emptyPkgForm()); return; }
    setPkgForm({
      id: pkg.id, slug: pkg.slug, kind: pkg.kind,
      nameEn: pkg.name?.en || '', nameSw: pkg.name?.sw || '',
      descriptionEn: pkg.description?.en || '', descriptionSw: pkg.description?.sw || '',
      priceTzs: String(pkg.priceTzs ?? ''), durationDays: String(pkg.durationDays ?? 0),
      sort: String(pkg.sort ?? 0), active: pkg.active !== false,
      benefitsText: (pkg.benefits || []).map(b => `${b.en} :: ${b.sw}`).join('\n'),
      badge: pkg.features?.badge || '',
      priorityWeight: String(pkg.features?.priorityWeight ?? 0),
      maxPortfolioImages: String(pkg.features?.maxPortfolioImages ?? 0),
      increasedVisibility: Boolean(pkg.features?.increasedVisibility),
      priorityPlacement: Boolean(pkg.features?.priorityPlacement),
      featuredProfile: Boolean(pkg.features?.featuredProfile),
      defaultPlacement: pkg.defaultPlacement || 'homepage_banner',
    });
  };

  const savePkg = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const f = pkgForm;
    const benefits = String(f.benefitsText || '').split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const idx = line.indexOf('::');
      if (idx < 0) return { en: line, sw: line };
      const en = line.slice(0, idx).trim();
      const sw = line.slice(idx + 2).trim() || en;
      return { en, sw };
    });
    const body = {
      slug: f.slug,
      kind: f.kind,
      name: { en: f.nameEn, sw: f.nameSw },
      description: { en: f.descriptionEn, sw: f.descriptionSw },
      benefits,
      priceTzs: Number(f.priceTzs),
      durationDays: Number(f.durationDays),
      sort: Number(f.sort) || 0,
      active: f.active,
      defaultPlacement: f.kind === 'advertising' ? f.defaultPlacement : null,
      features: {
        badge: f.badge,
        priorityWeight: Number(f.priorityWeight) || 0,
        maxPortfolioImages: Number(f.maxPortfolioImages) || 0,
        increasedVisibility: f.increasedVisibility,
        priorityPlacement: f.priorityPlacement,
        featuredProfile: f.featuredProfile,
      },
    };
    try {
      if (f.id) await revenueApi.updatePackage(f.id, body);
      else await revenueApi.createPackage(body);
      setPkgForm(null);
      await loadPackages();
      setNotice(isSw ? 'Kifurushi kimehifadhiwa.' : 'Package saved.');
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  const togglePackage = async (pkg) => {
    setError(''); setNotice('');
    try {
      await revenueApi.updatePackage(pkg.id, { active: !pkg.active });
      await loadPackages();
    } catch (err) { setError(err.message); }
  };

  // ------------------------------------------------------------- review
  const reviewRequest = async (decision) => {
    if (!selectedReq) return;
    if (decision === 'reject' && reviewNote.trim().length < 2) {
      setError(isSw ? 'Weka sababu ya kukataa malipo.' : 'Enter a rejection reason.');
      return;
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await revenueApi.reviewPaymentRequest(selectedReq.id, { decision, note: reviewNote.trim() });
      if (decision === 'approve') {
        setNotice(isSw
          ? `Malipo yameidhinishwa na huduma imeanzishwa (${res.activation?.kind || selectedReq.kind}).`
          : `Payment approved and service activated (${res.activation?.kind || selectedReq.kind}).`);
      } else {
        setNotice(isSw ? 'Malipo yamekataliwa. Hakuna mapato yaliyorekodiwa.' : 'Payment rejected. No revenue was recorded.');
      }
      setSelectedReq(null);
      setReviewNote('');
      await refreshAfterAction();
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  // --------------------------------------------------- subscriptions/featured
  const runAction = async (type, item) => {
    if (!actionState) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (type === 'subscription') {
        if (actionState.mode === 'cancel') {
          await revenueApi.cancelSubscription(item.id, { note: actionState.note });
          setNotice(isSw ? 'Usajili umefutwa.' : 'Subscription cancelled.');
        } else {
          await revenueApi.extendSubscription(item.id, { days: Number(actionState.days), note: actionState.note });
          setNotice(isSw ? 'Usajili umeongezwa.' : 'Subscription extended.');
        }
        await loadSubs();
      } else {
        if (actionState.mode === 'cancel') {
          await revenueApi.updateFeatured(item.id, { action: 'cancel', note: actionState.note });
          setNotice(isSw ? 'Nafasi ya kipekee imefutwa.' : 'Featured listing cancelled.');
        } else {
          await revenueApi.updateFeatured(item.id, { action: 'extend', days: Number(actionState.days), note: actionState.note });
          setNotice(isSw ? 'Nafasi ya kipekee imeongezwa.' : 'Featured listing extended.');
        }
        await loadFeatured();
      }
      setActionState(null);
      await loadDash(appliedRange);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  // ------------------------------------------------------------ campaigns
  const openCampaignEdit = (campaign) => {
    if (!campaign) { setCampaignForm(emptyCampaignForm()); return; }
    setCampaignForm({
      id: campaign.id, advertiserName: campaign.advertiserName || '',
      advertiserContact: campaign.advertiserContact || '', advertiserEmail: campaign.advertiserEmail || '',
      title: campaign.title || '', description: campaign.description || '',
      placement: campaign.placement || 'homepage_banner', category: campaign.category || '',
      priceTzs: String(campaign.priceTzs ?? ''),
      startsAt: toLocalInput(campaign.startsAt), endsAt: toLocalInput(campaign.endsAt),
    });
  };

  const saveCampaign = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const f = campaignForm;
    const body = {
      advertiserName: f.advertiserName, advertiserContact: f.advertiserContact,
      advertiserEmail: f.advertiserEmail, title: f.title, description: f.description,
      placement: f.placement, category: f.category, priceTzs: Number(f.priceTzs),
      startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : null,
      endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : null,
    };
    try {
      if (f.id) await revenueApi.updateCampaign(f.id, body);
      else await revenueApi.createCampaign(body);
      setCampaignForm(null);
      await loadCampaigns();
      await loadDash(appliedRange);
      setNotice(isSw ? 'Kampeni imehifadhiwa.' : 'Campaign saved.');
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  const cancelCampaign = async (campaign) => {
    if (!window.confirm(isSw ? 'Ghairi kampeni hii?' : 'Cancel this campaign?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await revenueApi.updateCampaign(campaign.id, { action: 'cancel' });
      await loadCampaigns();
      await loadDash(appliedRange);
      setNotice(isSw ? 'Kampeni imefutwa.' : 'Campaign cancelled.');
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  // ------------------------------------------------------------ settings
  const setMethodField = (method, key, value) => {
    setInstForm(prev => ({
      ...(prev || {}),
      [method]: { ...(prev?.[method] || {}), [key]: value },
    }));
  };
  const setMethodInstruction = (method, langKey, value) => {
    setInstForm(prev => ({
      ...(prev || {}),
      [method]: {
        ...(prev?.[method] || {}),
        instructions: { ...(prev?.[method]?.instructions || {}), [langKey]: value },
      },
    }));
  };
  const saveInstructions = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await revenueApi.updatePaymentInstructions({ methods: instForm, note: instNote || 'Updated payment settings' });
      setInstructions(res.paymentInstructions);
      setInstForm(JSON.parse(JSON.stringify(res.paymentInstructions.methods || {})));
      setInstNote('');
      setNotice(isSw ? 'Mipangilio ya malipo imehifadhiwa.' : 'Payment settings saved.');
    } catch (err) { setError(err.message); }
    setBusy(false);
  };

  const pending = dash?.pendingRequests || [];
  const awaiting = dash?.awaitingDetailsRequests || [];
  const summary = dash?.summary || {};
  const sourceEntries = Object.entries(dash?.breakdownBySource || {});
  const methodEntries = Object.entries(dash?.breakdownByMethod || {});
  const filteredTotal = summary.filteredRevenueCollected || 0;

  const kpis = [
    {
      label: isSw ? 'Jumla ya mapato yaliyokusanywa' : 'Total revenue collected',
      value: fmtTzs(summary.totalRevenueCollected),
      sub: isSw ? 'Malipo yaliyoidhinishwa pekee' : 'Approved payments only', tone: '#059669', icon: DollarSign,
    },
    {
      label: isSw ? 'Mapato ya mwezi huu' : 'Revenue this month',
      value: fmtTzs(summary.revenueThisMonth),
      sub: isSw ? 'Kwa mwezi huu wa kalenda' : 'Current calendar month', tone: '#0071E3', icon: CalendarDays,
    },
    {
      label: isSw ? 'Mapato ya mwaka huu' : 'Revenue this year',
      value: fmtTzs(summary.revenueThisYear),
      sub: isSw ? 'Kwa mwaka huu wa kalenda' : 'Current calendar year', tone: '#0071E3', icon: Wallet,
    },
    {
      label: isSw ? 'Malipo yanayosubiri uthibitishaji' : 'Pending payment verifications',
      value: `${summary.pendingVerificationCount ?? 0}`,
      sub: `${fmtTzs(summary.pendingVerificationAmountTzs)} · ${isSw ? 'HAIJAJUMUISHWA kwenye mapato yaliyokusanywa' : 'NOT included in collected revenue'}`,
      tone: '#b45309', icon: Clock,
    },
    {
      label: isSw ? 'Usajili hai wa Premium' : 'Active premium subscriptions',
      value: `${summary.activePremiumSubscriptions ?? 0}`,
      sub: isSw ? 'Usajili wa kulipia unaotumika' : 'Active paid subscriptions', tone: '#7c6cf8', icon: Crown,
    },
    {
      label: isSw ? 'Orodha hai za kipekee' : 'Active featured listings',
      value: `${summary.activeFeaturedListings ?? 0}`,
      sub: isSw ? 'Ndani ya muda wa matumizi' : 'Inside active time window', tone: '#7c6cf8', icon: Sparkles,
    },
    {
      label: isSw ? 'Kampeni hai za matangazo' : 'Active advertising campaigns',
      value: `${summary.activeAdvertisingCampaigns ?? 0}`,
      sub: isSw ? 'Kampeni zinazoendelea sasa' : 'Live campaigns right now', tone: '#ec4899', icon: Megaphone,
    },
    {
      label: isSw ? 'Usajili unaoisha hivi karibuni' : 'Expiring subscriptions',
      value: `${summary.expiringSubscriptionsCount ?? 0}`,
      sub: isSw ? 'Ndani ya siku 7 zijazo' : 'Within the next 7 days', tone: '#b45309', icon: AlertTriangle,
    },
  ];

  return (
    <div className="rev-panel">
      <div className="rev-tabs" role="tablist" aria-label={isSw ? 'Sehemu za mapato' : 'Revenue sections'}>
        {TABS.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`rev-tab${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <Icon size={14} /> {isSw ? TAB_LABELS[t.id].sw : TAB_LABELS[t.id].en}
              {t.id === 'pending' && (summary.pendingVerificationCount || 0) > 0 && (
                <span className="rev-tab-count">{summary.pendingVerificationCount}</span>
              )}
            </button>
          );
        })}
      </div>

      <RevenueError error={error} language={language} onRetry={() => { setError(''); refreshAfterAction(); if (tab === 'settings') loadInstructions(); if (tab === 'audit') loadAudit(); }} />
      {notice && <div className="rev-success" role="status"><Check size={15} /> {notice}</div>}

      {/* ------------------------------------------------------- overview */}
      {tab === 'overview' && (
        !dash ? <RevenueLoading language={language} /> : (
          <div>
            <div className="rev-kpi-grid">
              {kpis.map((k, i) => {
                const Icon = k.icon;
                return (
                  <div key={i} className={`rev-kpi glass-slab glass-frosted-optical${i === 3 ? ' rev-kpi--pending' : ''}`} style={glassCard}>
                    <div className="rev-kpi-top">
                      <span>{k.label}</span>
                      <Icon size={16} color={k.tone} />
                    </div>
                    <strong style={{ color: k.tone }}>{k.value}</strong>
                    <small>{k.sub}</small>
                  </div>
                );
              })}
            </div>

            <div className="rev-note-banner">
              <AlertTriangle size={15} />
              {isSw
                ? 'Mapato yaliyokusanywa huhesabiwa tu kutoka malipo yaliyoidhinishwa na msimamizi. Malipo yanayosubiri uthibitishaji hayajajumuishwa.'
                : 'Collected revenue counts only administrator-approved payments. Pending verifications are not included.'}
            </div>

            <form onSubmit={applyRange} className="rev-filter-bar glass-slab glass-frosted-optical" style={glassCard}>
              {field(isSw ? 'Kutoka tarehe' : 'From date', <input type="date" value={rangeForm.from} onChange={e => setRangeForm({ ...rangeForm, from: e.target.value })} />)}
              {field(isSw ? 'Hadi tarehe' : 'To date', <input type="date" value={rangeForm.to} onChange={e => setRangeForm({ ...rangeForm, to: e.target.value })} />)}
              <div className="rev-filter-actions">
                <button type="submit" className="mktg-btn">{isSw ? 'Chuja' : 'Apply filter'}</button>
                <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => { setRangeForm({ from: '', to: '' }); setAppliedRange({ from: '', to: '' }); }}>
                  {isSw ? 'Ondoa chujio' : 'Clear'}
                </button>
              </div>
            </form>
            {(appliedRange.from || appliedRange.to) && (
              <p className="rev-filter-summary">
                {isSw ? 'Kipindi kilichochaguliwa:' : 'Selected period:'} {appliedRange.from || '…'} → {appliedRange.to || '…'} · {isSw ? 'Mapato yaliyokusanywa kipindi hiki' : 'Collected in this period'}: <strong>{fmtTzs(filteredTotal)}</strong>
              </p>
            )}

            <div className="rev-two-col">
              <section className="glass-slab glass-frosted-optical" style={{ ...glassCard, padding: '1.4rem' }}>
                <h3 className="rev-block-title">{isSw ? 'Mgawanyo kwa chanzo' : 'Revenue by source'}</h3>
                {sourceEntries.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna mapato kwenye kipindi hiki.' : 'No collected revenue in this period.'}</EmptyState> : sourceEntries.map(([source, amount]) => {
                  const meta = REVENUE_SOURCES[source] || { en: source, sw: source, tone: '#0071E3' };
                  const pct = filteredTotal > 0 ? Math.round((amount / filteredTotal) * 100) : 0;
                  return (
                    <div key={source} className="rev-bar-row">
                      <div className="rev-bar-head">
                        <span>{isSw ? meta.sw : meta.en}</span>
                        <strong>{fmtTzs(amount)} ({pct}%)</strong>
                      </div>
                      <div className="rev-bar"><span style={{ width: `${pct}%`, background: meta.tone }} /></div>
                    </div>
                  );
                })}
              </section>
              <section className="glass-slab glass-frosted-optical" style={{ ...glassCard, padding: '1.4rem' }}>
                <h3 className="rev-block-title">{isSw ? 'Mgawanyo kwa njia ya malipo' : 'Revenue by payment method'}</h3>
                {methodEntries.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna malipo kwenye kipindi hiki.' : 'No collected payments in this period.'}</EmptyState> : methodEntries.map(([method, amount]) => {
                  const pct = filteredTotal > 0 ? Math.round((amount / filteredTotal) * 100) : 0;
                  return (
                    <div key={method} className="rev-bar-row">
                      <div className="rev-bar-head">
                        <span>{methodLabel(method, language)}</span>
                        <strong>{fmtTzs(amount)} ({pct}%)</strong>
                      </div>
                      <div className="rev-bar"><span style={{ width: `${pct}%`, background: '#0071E3' }} /></div>
                    </div>
                  );
                })}
              </section>
            </div>

            <section className="glass-slab glass-frosted-optical" style={{ ...glassCard, padding: '1.4rem', marginTop: '1.25rem' }}>
              <h3 className="rev-block-title"><History size={16} /> {isSw ? 'Historia ya miamala iliyokusanywa' : 'Collected transaction history'}</h3>
              {!dash.transactions?.length ? (
                <EmptyState language={language}>{isSw ? 'Hakuna miamala iliyoidhinishwa kwenye kipindi hiki.' : 'No approved transactions in this period.'}</EmptyState>
              ) : (
                <div className="rev-table-wrap">
                  <table className="rev-table">
                    <thead>
                      <tr>
                        <th>{isSw ? 'Tarehe' : 'Date'}</th>
                        <th>{isSw ? 'Chanzo' : 'Source'}</th>
                        <th>{isSw ? 'Kifurushi / Maelezo' : 'Package / description'}</th>
                        <th>{isSw ? 'Mteja / Muuzaji' : 'Customer / vendor'}</th>
                        <th>{isSw ? 'Njia' : 'Method'}</th>
                        <th>{isSw ? 'Kumbukumbu' : 'Reference'}</th>
                        <th>{isSw ? 'Kiasi' : 'Amount'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dash.transactions.map(t => (
                        <tr key={t.id}>
                          <td>{formatDate(t.recordedAt || t.createdAt, true)}</td>
                          <td>{isSw ? (REVENUE_SOURCES[t.sourceType]?.sw || t.sourceType) : (REVENUE_SOURCES[t.sourceType]?.en || t.sourceType)}</td>
                          <td>{pick(t.packageName, language) || '—'}</td>
                          <td>{t.vendorName || t.requesterName || t.requesterEmail || '—'}</td>
                          <td>{methodLabel(t.method, language)}</td>
                          <td className="rev-mono">{t.txnRef}</td>
                          <td><strong style={{ color: '#059669' }}>{fmtTzs(t.amountTzs)}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )
      )}

      {/* -------------------------------------------------------- pending */}
      {tab === 'pending' && (
        !dash ? <RevenueLoading language={language} /> : (
          <div>
            <div className="rev-note-banner">
              <Clock size={15} />
              {isSw
                ? 'Malipo hapa yanasubiri uthibitishaji wa msimamizi. Hayajajumuishwa kwenye mapato yaliyokusanywa na huduma haijaanzishwa.'
                : 'Payments here are waiting for administrator verification. They are not in collected revenue and no service is active yet.'}
            </div>

            {pending.length === 0 ? (
              <EmptyState language={language}>
                {isSw ? 'Hakuna malipo yanayosubiri uthibitishaji.' : 'No payments are waiting for verification.'}
              </EmptyState>
            ) : (
              <div className="rev-review-list">
                {pending.map(r => {
                  const open = selectedReq?.id === r.id;
                  return (
                    <article key={r.id} className={`rev-review-card glass-slab glass-frosted-optical${open ? ' is-open' : ''}`} style={glassCard}>
                      <div className="rev-review-head">
                        <div className="rev-review-main">
                          <strong>{pick(r.package?.name, language) || r.packageId}</strong>
                          <span className="rev-review-meta">
                            {r.requesterName || r.vendorName || r.requesterEmail || r.requesterId} · <span className="rev-mono">{r.id}</span> · {formatDate(r.submittedAt || r.createdAt, true)}
                          </span>
                          <span className="rev-review-meta">
                            {isSw ? 'Njia' : 'Method'}: {pick(r.methodLabel, language) || methodLabel(r.method, language)} · {isSw ? 'Kumbukumbu' : 'Reference'}: <strong className="rev-mono">{r.txnRef}</strong> · {isSw ? 'Mlipaji' : 'Payer'}: {r.payerName || '—'}{r.payerPhone ? ` (${r.payerPhone})` : ''}
                          </span>
                          {requestTargetSummary(r, language) && (
                            <span className="rev-review-meta">{requestTargetSummary(r, language)}</span>
                          )}
                        </div>
                        <div className="rev-review-amount">
                          <strong>{fmtTzs(r.amountTzs)}</strong>
                          <PayStatusBadge status={r.status} language={language} />
                        </div>
                      </div>

                      {open && (
                        <div className="rev-review-detail">
                          <div className="rev-detail-grid">
                            <div>
                              <h4>{isSw ? 'Maelezo ya malipo' : 'Payment details'}</h4>
                              <p><strong>{isSw ? 'Mlipaji' : 'Payer'}:</strong> {r.payerName || '—'}</p>
                              <p><strong>{isSw ? 'Simu' : 'Phone'}:</strong> {r.payerPhone || '—'}</p>
                              <p><strong>{isSw ? 'Muda wa kuwasilisha' : 'Submitted'}:</strong> {formatDate(r.submittedAt, true)}</p>
                              {r.paymentDetails && Object.entries(r.paymentDetails).filter(([, v]) => v).map(([k, v]) => (
                                <p key={k}><strong>{k}:</strong> {String(v)}</p>
                              ))}
                              {r.screenshotData && (
                                <div style={{ marginTop: '0.5rem' }}>
                                  <p><strong>{isSw ? 'Picha ya uthibitisho' : 'Payment screenshot'}</strong></p>
                                  <a href={r.screenshotData} target="_blank" rel="noreferrer">
                                    <img src={r.screenshotData} alt={isSw ? 'Picha ya uthibitisho' : 'Payment confirmation'} style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 8, border: '1px solid rgba(0,0,0,0.1)' }} />
                                  </a>
                                </div>
                              )}
                              {r.instructions && (
                                <p className="rev-muted-line">
                                  {isSw ? 'Akaunti rasmi:' : 'Official account:'} {[r.instructions.bankName, r.instructions.accountName, r.instructions.accountNumber, r.instructions.phone, r.instructions.officeAddress].filter(Boolean).join(' · ') || '—'}
                                </p>
                              )}
                            </div>
                            <div>
                              <h4>{isSw ? 'Kitakachowekwa hewani' : 'What will activate'}</h4>
                              <p>{isSw ? 'Aina' : 'Type'}: <strong>{isSw ? (REVENUE_SOURCES[r.kind]?.sw || r.kind) : (REVENUE_SOURCES[r.kind]?.en || r.kind)}</strong></p>
                              <p>{isSw ? 'Kifurushi' : 'Package'}: {pick(r.package?.name, language)}</p>
                              <p>{isSw ? 'Muda' : 'Duration'}: {r.package?.durationDays || 0} {isSw ? 'siku' : 'days'}</p>
                              <p>{isSw ? 'Muuzaji' : 'Vendor'}: {r.vendorName || '—'}</p>
                              {requestTargetSummary(r, language) && <p>{requestTargetSummary(r, language)}</p>}
                            </div>
                          </div>

                          <div className="mktg-field">
                            <label htmlFor={`rev-note-${r.id}`}>{isSw ? 'Maelezo ya uthibitishaji (sababu ya kukataa inahitajika)' : 'Verification note (required for rejection)'}</label>
                            <textarea id={`rev-note-${r.id}`} rows={2} value={reviewNote} onChange={e => setReviewNote(e.target.value)} placeholder={isSw ? 'Mfano: Kumbukumbu imethibitishwa kwenye taarifa ya akaunti.' : 'e.g. Reference matched on the account statement.'} />
                          </div>
                          <div className="rev-modal-actions">
                            <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => { setSelectedReq(null); setReviewNote(''); }} disabled={busy}>
                              {isSw ? 'Funga' : 'Close'}
                            </button>
                            <button type="button" className="mktg-btn mktg-btn--danger" onClick={() => reviewRequest('reject')} disabled={busy}>
                              <X size={14} /> {isSw ? 'Kataa malipo' : 'Reject payment'}
                            </button>
                            <button type="button" className="mktg-btn" onClick={() => reviewRequest('approve')} disabled={busy}>
                              <Check size={14} /> {busy ? (isSw ? 'Inachakata…' : 'Processing…') : (isSw ? 'Idhinisha na uanzishe' : 'Approve & activate')}
                            </button>
                          </div>
                        </div>
                      )}

                      {!open && (
                        <button type="button" className="mktg-btn rev-review-open" onClick={() => { setSelectedReq(r); setReviewNote(''); setError(''); setNotice(''); }}>
                          <ClipboardCheck size={14} /> {isSw ? 'Kagua malipo' : 'Review payment'}
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {awaiting.length > 0 && (
              <section className="rev-section" style={{ marginTop: '1.5rem' }}>
                <h3 className="rev-block-title">{isSw ? `Yanasubiri kumbukumbu ya mteja (${awaiting.length})` : `Awaiting customer reference (${awaiting.length})`}</h3>
                <p className="rev-section-sub">{isSw ? 'Haya hayajaingia kwenye foleni ya uthibitishaji bado.' : 'These have not entered the verification queue yet.'}</p>
                <div className="rev-history-list">
                  {awaiting.map(r => (
                    <div key={r.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                      <div className="rev-history-main">
                        <strong>{pick(r.package?.name, language) || r.packageId}</strong>
                        <span>{r.requesterName || r.vendorName || r.requesterId} · {fmtTzs(r.amountTzs)} · {formatDate(r.createdAt, true)}</span>
                      </div>
                      <PayStatusBadge status={r.status} language={language} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      )}

      {/* ------------------------------------------------------- packages */}
      {tab === 'packages' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Vifurushi na bei' : 'Packages & prices'}</h3>
              <p>{isSw ? 'Bei, muda na manufaa vyote vinahifadhiwa kwenye hifadhidata. Mabadiliko yanaathiri maombi mapya tu.' : 'Prices, durations and benefits are stored in the database. Changes apply to new requests only.'}</p>
            </div>
            <button type="button" className="mktg-btn" onClick={() => openPkgEdit(null)}>
              <Plus size={14} /> {isSw ? 'Ongeza kifurushi' : 'Add package'}
            </button>
          </div>

          {pkgForm && (
            <form onSubmit={savePkg} className="rev-form-card glass-slab glass-frosted-optical" style={glassCard}>
              <h4>{pkgForm.id ? (isSw ? 'Hariri kifurushi' : 'Edit package') : (isSw ? 'Kifurushi kipya' : 'New package')}</h4>
              <div className="rev-form-grid">
                {field(isSw ? 'Slug *' : 'Slug *', <input type="text" required value={pkgForm.slug} onChange={e => setPkgForm({ ...pkgForm, slug: e.target.value })} />)}
                {field(isSw ? 'Aina *' : 'Kind *',
                  <select value={pkgForm.kind} onChange={e => setPkgForm({ ...pkgForm, kind: e.target.value })}>
                    <option value="subscription">{isSw ? 'Usajili wa muuzaji' : 'Vendor subscription'}</option>
                    <option value="featured">{isSw ? 'Nafasi ya kipekee' : 'Featured listing'}</option>
                    <option value="advertising">{isSw ? 'Matangazo' : 'Advertising'}</option>
                    <option value="planning_service">{isSw ? 'Huduma ya upangaji' : 'Planning service'}</option>
                  </select>)}
                {field(isSw ? 'Jina (Kiingereza) *' : 'Name (English) *', <input type="text" required value={pkgForm.nameEn} onChange={e => setPkgForm({ ...pkgForm, nameEn: e.target.value })} />)}
                {field(isSw ? 'Jina (Kiswahili) *' : 'Name (Kiswahili) *', <input type="text" required value={pkgForm.nameSw} onChange={e => setPkgForm({ ...pkgForm, nameSw: e.target.value })} />)}
                {field(isSw ? 'Maelezo (Kiingereza)' : 'Description (English)', <input type="text" value={pkgForm.descriptionEn} onChange={e => setPkgForm({ ...pkgForm, descriptionEn: e.target.value })} />)}
                {field(isSw ? 'Maelezo (Kiswahili)' : 'Description (Kiswahili)', <input type="text" value={pkgForm.descriptionSw} onChange={e => setPkgForm({ ...pkgForm, descriptionSw: e.target.value })} />)}
                {field(isSw ? 'Bei (TSh) *' : 'Price (TSh) *', <input type="number" min="0" step="1" required value={pkgForm.priceTzs} onChange={e => setPkgForm({ ...pkgForm, priceTzs: e.target.value })} />)}
                {field(isSw ? 'Muda (siku)' : 'Duration (days)', <input type="number" min="0" max="3650" value={pkgForm.durationDays} onChange={e => setPkgForm({ ...pkgForm, durationDays: e.target.value })} />)}
                {field(isSw ? 'Mpangilio' : 'Sort order', <input type="number" value={pkgForm.sort} onChange={e => setPkgForm({ ...pkgForm, sort: e.target.value })} />)}
                {pkgForm.kind === 'advertising' && field(isSw ? 'Mahali chaguo-msingi' : 'Default placement',
                  <select value={pkgForm.defaultPlacement} onChange={e => setPkgForm({ ...pkgForm, defaultPlacement: e.target.value })}>
                    <option value="homepage_banner">homepage_banner</option>
                    <option value="marketplace_banner">marketplace_banner</option>
                    <option value="category">category</option>
                  </select>)}
                <div className="mktg-field rev-span-2">
                  <label>{isSw ? 'Manufaa (mstari mmoja: Kiingereza :: Kiswahili)' : 'Benefits (one per line: English :: Kiswahili)'}</label>
                  <textarea rows={5} value={pkgForm.benefitsText} onChange={e => setPkgForm({ ...pkgForm, benefitsText: e.target.value })} />
                </div>
              </div>
              <div className="rev-detail-grid" style={{ marginTop: '0.5rem' }}>
                <div>
                  <h5>{isSw ? 'Vipengele vya usajili / uonekano' : 'Subscription / visibility features'}</h5>
                  <div className="rev-form-grid">
                    {pkgForm.kind === 'subscription' && field(isSw ? 'Beji ya promosheni' : 'Promotional badge', <input type="text" value={pkgForm.badge} onChange={e => setPkgForm({ ...pkgForm, badge: e.target.value })} placeholder="Premium" />)}
                    {pkgForm.kind === 'subscription' && field(isSw ? 'Uzito wa kipaumbele' : 'Priority weight', <input type="number" min="0" max="1000" value={pkgForm.priorityWeight} onChange={e => setPkgForm({ ...pkgForm, priorityWeight: e.target.value })} />)}
                    {pkgForm.kind === 'subscription' && field(isSw ? 'Kikomo cha picha za kwingineko' : 'Portfolio image limit', <input type="number" min="0" max="1000" value={pkgForm.maxPortfolioImages} onChange={e => setPkgForm({ ...pkgForm, maxPortfolioImages: e.target.value })} />)}
                  </div>
                  {pkgForm.kind === 'subscription' && (
                    <div className="rev-checkbox-row">
                      {[['increasedVisibility', isSw ? 'Mwonekano zaidi' : 'Increased visibility'], ['priorityPlacement', isSw ? 'Nafasi ya kipaumbele' : 'Priority placement'], ['featuredProfile', isSw ? 'Vipengele zaidi vya wasifu' : 'Additional profile features']].map(([key, label]) => (
                        <label key={key}><input type="checkbox" checked={pkgForm[key]} onChange={e => setPkgForm({ ...pkgForm, [key]: e.target.checked })} /> {label}</label>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="rev-check-line">
                    <input type="checkbox" checked={pkgForm.active} onChange={e => setPkgForm({ ...pkgForm, active: e.target.checked })} />
                    {isSw ? 'Kifurushi kinapatikana kwa wateja' : 'Package available to customers'}
                  </label>
                </div>
              </div>
              <div className="rev-modal-actions">
                <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setPkgForm(null)} disabled={busy}>{isSw ? 'Ghairi' : 'Cancel'}</button>
                <button type="submit" className="mktg-btn" disabled={busy}><Save size={14} /> {busy ? (isSw ? 'Inahifadhi…' : 'Saving…') : (isSw ? 'Hifadhi kifurushi' : 'Save package')}</button>
              </div>
            </form>
          )}

          {!packages ? <RevenueLoading language={language} /> : packages.length === 0 ? <EmptyState language={language} /> : (
            <div className="rev-history-list">
              {packages.map(p => (
                <div key={p.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                  <div className="rev-history-main">
                    <strong>{pick(p.name, language)} <span className="rev-kind-chip">{p.kind}</span></strong>
                    <span>{fmtTzs(p.priceTzs)} · {p.durationDays || 0} {isSw ? 'siku' : 'days'} · {p.slug} · {p.active ? (isSw ? 'Inapatikana' : 'Active') : (isSw ? 'Imezimwa' : 'Inactive')}</span>
                    {p.features?.badge && <span>{isSw ? 'Beji' : 'Badge'}: {p.features.badge} · {isSw ? 'Kipaumbele' : 'Priority'}: {p.features.priorityWeight || 0} · {isSw ? 'Picha' : 'Photos'}: {p.features.maxPortfolioImages || 0}</span>}
                  </div>
                  <div className="rev-history-side">
                    <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => openPkgEdit(p)}>{isSw ? 'Hariri' : 'Edit'}</button>
                    <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => togglePackage(p)}>{p.active ? (isSw ? 'Zima' : 'Deactivate') : (isSw ? 'Washa' : 'Activate')}</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* --------------------------------------------------- subscriptions */}
      {tab === 'subscriptions' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Usajili wa watoa huduma' : 'Vendor subscriptions'}</h3>
              <p>{isSw ? 'Uhuishaji na upanuzi wa mikono hurekodiwa kwenye kumbukumbu za ukaguzi. Usajili huisha kiotomatiki.' : 'Manual extensions and cancellations are audited. Subscriptions expire automatically.'}</p>
            </div>
          </div>
          {!subs ? <RevenueLoading language={language} /> : subs.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna usajili bado.' : 'No subscriptions yet.'}</EmptyState> : (
            <div className="rev-history-list">
              {subs.map(s => {
                const editing = actionState?.type === 'subscription' && actionState?.id === s.id;
                const live = s.status === 'active' && new Date(s.endsAt).getTime() > Date.now();
                return (
                  <div key={s.id} className="rev-history-card glass-slab glass-frosted-optical" style={glassCard}>
                    <div className="rev-history-row" style={{ background: 'transparent', border: 0, padding: 0, boxShadow: 'none' }}>
                      <div className="rev-history-main">
                        <strong>{s.vendorName || s.vendorId} — {pick(s.package?.name, language) || s.packageId}</strong>
                        <span>
                          {formatDate(s.startsAt)} → {formatDate(s.endsAt)}
                          {live ? ` · ${daysLeft(s.endsAt)} ${isSw ? 'siku zimebaki' : 'days left'}` : ''}
                          {s.lastExtendedAt ? ` · ${isSw ? 'Imeongezwa' : 'Extended'}: ${formatDate(s.lastExtendedAt)}` : ''}
                        </span>
                      </div>
                      <div className="rev-history-side">
                        <RevenueBadge meta={SUBSCRIPTION_STATUS[s.status]} language={language} />
                        {s.status !== 'cancelled' && (
                          <>
                            <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState({ type: 'subscription', id: s.id, mode: 'extend', days: '7', note: '' })}>
                              {isSw ? 'Ongeza siku' : 'Extend'}
                            </button>
                            <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState({ type: 'subscription', id: s.id, mode: 'cancel', days: '', note: 'Cancelled by admin' })}>
                              {isSw ? 'Futa' : 'Cancel'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {editing && (
                      <div className="rev-inline-action">
                        {actionState.mode === 'extend' ? (
                          <div className="mktg-field">
                            <label>{isSw ? 'Siku za kuongeza *' : 'Days to add *'}</label>
                            <input type="number" min="1" max="3650" value={actionState.days} onChange={e => setActionState({ ...actionState, days: e.target.value })} />
                          </div>
                        ) : null}
                        <div className="mktg-field" style={{ flex: 1, minWidth: 180 }}>
                          <label>{isSw ? 'Maelezo ya ukaguzi' : 'Audit note'}</label>
                          <input type="text" value={actionState.note} onChange={e => setActionState({ ...actionState, note: e.target.value })} />
                        </div>
                        <div className="rev-inline-buttons">
                          <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState(null)} disabled={busy}>{isSw ? 'Ghairi' : 'Cancel'}</button>
                          <button type="button" className="mktg-btn" onClick={() => runAction('subscription', s)} disabled={busy}>
                            {actionState.mode === 'extend' ? (isSw ? 'Ongeza' : 'Extend') : (isSw ? 'Thibitisha kufuta' : 'Confirm cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* -------------------------------------------------------- featured */}
      {tab === 'featured' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Orodha za kipekee (Featured)' : 'Featured listings'}</h3>
              <p>{isSw ? 'Nafasi huanzishwa tu baada ya idhini ya malipo na huisha kiotomatiki.' : 'Placements activate only after payment approval and expire automatically.'}</p>
            </div>
          </div>
          {!featured ? <RevenueLoading language={language} /> : featured.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna nafasi za kipekee bado.' : 'No featured listings yet.'}</EmptyState> : (
            <div className="rev-history-list">
              {featured.map(l => {
                const editing = actionState?.type === 'featured' && actionState?.id === l.id;
                return (
                  <div key={l.id} className="rev-history-card glass-slab glass-frosted-optical" style={glassCard}>
                    <div className="rev-history-row" style={{ background: 'transparent', border: 0, padding: 0, boxShadow: 'none' }}>
                      <div className="rev-history-main">
                        <strong>{l.vendorName || l.vendorId} — {pick(l.package?.name, language) || (isSw ? 'Nafasi ya kipekee' : 'Featured placement')}</strong>
                        <span>
                          {l.placement === 'category' ? `${isSw ? 'Kategoria' : 'Category'}: ${categoryLabel(l.category, language)}` : (isSw ? 'Ukurasa wa nyumbani' : 'Homepage')}
                          {' · '}{formatDate(l.startsAt)} → {formatDate(l.endsAt)}
                          {l.live ? ` · ${isSw ? 'Hai sasa' : 'Live now'}` : ''}
                          {l.paymentRequestId ? ` · ${isSw ? 'Malipo' : 'Payment'}: ${l.paymentRequestId}` : ''}
                        </span>
                      </div>
                      <div className="rev-history-side">
                        <RevenueBadge meta={FEATURED_STATUS[l.status]} language={language} />
                        {l.status !== 'cancelled' && (
                          <>
                            <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState({ type: 'featured', id: l.id, mode: 'extend', days: '7', note: '' })}>
                              {isSw ? 'Ongeza siku' : 'Extend'}
                            </button>
                            <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState({ type: 'featured', id: l.id, mode: 'cancel', days: '', note: 'Cancelled by admin' })}>
                              {isSw ? 'Futa' : 'Cancel'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    {editing && (
                      <div className="rev-inline-action">
                        {actionState.mode === 'extend' ? (
                          <div className="mktg-field">
                            <label>{isSw ? 'Siku za kuongeza *' : 'Days to add *'}</label>
                            <input type="number" min="1" max="3650" value={actionState.days} onChange={e => setActionState({ ...actionState, days: e.target.value })} />
                          </div>
                        ) : null}
                        <div className="mktg-field" style={{ flex: 1, minWidth: 180 }}>
                          <label>{isSw ? 'Maelezo ya ukaguzi' : 'Audit note'}</label>
                          <input type="text" value={actionState.note} onChange={e => setActionState({ ...actionState, note: e.target.value })} />
                        </div>
                        <div className="rev-inline-buttons">
                          <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setActionState(null)} disabled={busy}>{isSw ? 'Ghairi' : 'Cancel'}</button>
                          <button type="button" className="mktg-btn" onClick={() => runAction('featured', l)} disabled={busy}>
                            {actionState.mode === 'extend' ? (isSw ? 'Ongeza' : 'Extend') : (isSw ? 'Thibitisha kufuta' : 'Confirm cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------- campaigns */}
      {tab === 'campaigns' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Kampeni za matangazo' : 'Advertising campaigns'}</h3>
              <p>{isSw ? 'Sajili watangazaji, weka bei, tarehe na mahali. Kampeni zinaonyeshwa hadharani tu ndani ya muda wao.' : 'Register advertisers, set prices, dates and placements. Campaigns are public only inside their time window.'}</p>
            </div>
            <button type="button" className="mktg-btn" onClick={() => openCampaignEdit(null)}>
              <Plus size={14} /> {isSw ? 'Ongeza kampeni' : 'Add campaign'}
            </button>
          </div>

          {campaignForm && (
            <form onSubmit={saveCampaign} className="rev-form-card glass-slab glass-frosted-optical" style={glassCard}>
              <h4>{campaignForm.id ? (isSw ? 'Hariri kampeni' : 'Edit campaign') : (isSw ? 'Kampeni mpya / msajili mtangazaji' : 'New campaign / register advertiser')}</h4>
              <div className="rev-form-grid">
                {field(isSw ? 'Jina la mtangazaji *' : 'Advertiser name *', <input type="text" required value={campaignForm.advertiserName} onChange={e => setCampaignForm({ ...campaignForm, advertiserName: e.target.value })} />)}
                {field(isSw ? 'Mawasiliano (simu)' : 'Contact (phone)', <input type="text" value={campaignForm.advertiserContact} onChange={e => setCampaignForm({ ...campaignForm, advertiserContact: e.target.value })} />)}
                {field(isSw ? 'Barua pepe' : 'Email', <input type="email" value={campaignForm.advertiserEmail} onChange={e => setCampaignForm({ ...campaignForm, advertiserEmail: e.target.value })} />)}
                {field(isSw ? 'Kichwa cha kampeni *' : 'Campaign title *', <input type="text" required value={campaignForm.title} onChange={e => setCampaignForm({ ...campaignForm, title: e.target.value })} />)}
                {field(isSw ? 'Bei ya kampeni (TSh) *' : 'Campaign price (TSh) *', <input type="number" min="0" step="1" required value={campaignForm.priceTzs} onChange={e => setCampaignForm({ ...campaignForm, priceTzs: e.target.value })} />)}
                {field(isSw ? 'Mahali *' : 'Placement *',
                  <select value={campaignForm.placement} onChange={e => setCampaignForm({ ...campaignForm, placement: e.target.value })}>
                    <option value="homepage_banner">homepage_banner</option>
                    <option value="marketplace_banner">marketplace_banner</option>
                    <option value="category">category</option>
                  </select>)}
                {field(isSw ? 'Kategoria (hiari)' : 'Category (optional)',
                  <select value={campaignForm.category} onChange={e => setCampaignForm({ ...campaignForm, category: e.target.value })}>
                    <option value="">{isSw ? 'Zote' : 'All categories'}</option>
                    {CATEGORY_OPTIONS.map(c => <option key={c.id} value={c.id}>{isSw ? c.sw : c.en}</option>)}
                  </select>)}
                {field(isSw ? 'Huanza *' : 'Starts *', <input type="datetime-local" required value={campaignForm.startsAt} onChange={e => setCampaignForm({ ...campaignForm, startsAt: e.target.value })} />)}
                {field(isSw ? 'Huisha *' : 'Ends *', <input type="datetime-local" required value={campaignForm.endsAt} onChange={e => setCampaignForm({ ...campaignForm, endsAt: e.target.value })} />)}
                <div className="mktg-field rev-span-2">
                  <label>{isSw ? 'Maelezo' : 'Description'}</label>
                  <textarea rows={2} value={campaignForm.description} onChange={e => setCampaignForm({ ...campaignForm, description: e.target.value })} />
                </div>
              </div>
              <div className="rev-modal-actions">
                <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => setCampaignForm(null)} disabled={busy}>{isSw ? 'Ghairi' : 'Cancel'}</button>
                <button type="submit" className="mktg-btn" disabled={busy}><Save size={14} /> {busy ? (isSw ? 'Inahifadhi…' : 'Saving…') : (isSw ? 'Hifadhi kampeni' : 'Save campaign')}</button>
              </div>
            </form>
          )}

          {!campaigns ? <RevenueLoading language={language} /> : campaigns.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna kampeni bado.' : 'No campaigns yet.'}</EmptyState> : (
            <div className="rev-history-list">
              {campaigns.map(c => (
                <div key={c.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                  <div className="rev-history-main">
                    <strong>{c.title} <span className="rev-kind-chip">{c.placement}</span></strong>
                    <span>{isSw ? 'Mtangazaji' : 'Advertiser'}: {c.advertiserName} · {c.advertiserContact || c.advertiserEmail || '—'} · {fmtTzs(c.priceTzs)}</span>
                    <span>{formatDate(c.startsAt, true)} → {formatDate(c.endsAt, true)}{c.category ? ` · ${categoryLabel(c.category, language)}` : ''}{c.vendorName ? ` · ${isSw ? 'Muuzaji' : 'Vendor'}: ${c.vendorName}` : ''}</span>
                  </div>
                  <div className="rev-history-side">
                    <RevenueBadge meta={CAMPAIGN_STATUS[c.status]} language={language} />
                    {c.status !== 'cancelled' && (
                      <>
                        <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => openCampaignEdit(c)}>{isSw ? 'Hariri' : 'Edit'}</button>
                        <button type="button" className="mktg-btn mktg-btn--ghost" onClick={() => cancelCampaign(c)} disabled={busy}>{isSw ? 'Futa' : 'Cancel'}</button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* -------------------------------------------------------- settings */}
      {tab === 'settings' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Maelekezo ya malipo ya mkono' : 'Manual payment instructions'}</h3>
              <p>
                {isSw
                  ? 'Weka akaunti rasmi za biashara kwa M-Pesa, Mixx by Yas, Airtel Money, benki na fedha taslimu. Maelezo haya yanaonyeshwa tu kwa mteja aliyeingia baada ya kuchagua kifurushi; hayaonyeshwi hadharani.'
                  : 'Configure official business accounts for M-Pesa, Mixx by Yas, Airtel Money, bank transfer and cash. These details are shown only to a signed-in customer after selecting a package; they are never exposed publicly.'}
              </p>
            </div>
          </div>
          {!instForm ? <RevenueLoading language={language} /> : (
            <form onSubmit={saveInstructions} className="rev-settings-form">
              {PAYMENT_METHODS.map(m => {
                const cfg = instForm[m.id] || {};
                const configured = instructions?.methods?.[m.id]?.configured;
                return (
                  <section key={m.id} className="rev-form-card glass-slab glass-frosted-optical" style={glassCard}>
                    <div className="rev-settings-head">
                      <h4>{pick(m.label, language)}</h4>
                      <span className={`rev-config-badge${configured ? ' is-ok' : ''}`}>
                        {configured ? (isSw ? 'Imeimarishwa' : 'Configured') : (isSw ? 'Haijaimarishwa' : 'Not configured')}
                      </span>
                    </div>
                    <label className="rev-check-line">
                      <input type="checkbox" checked={cfg.enabled !== false} onChange={e => setMethodField(m.id, 'enabled', e.target.checked)} />
                      {isSw ? 'Ruhusu njia hii' : 'Enable this method'}
                    </label>
                    <div className="rev-form-grid">
                      {m.id === 'bank_transfer' ? (
                        <>
                          {field(isSw ? 'Jina la benki' : 'Bank name', <input type="text" value={cfg.bankName || ''} onChange={e => setMethodField(m.id, 'bankName', e.target.value)} />)}
                          {field(isSw ? 'Jina la akaunti' : 'Account name', <input type="text" value={cfg.accountName || ''} onChange={e => setMethodField(m.id, 'accountName', e.target.value)} />)}
                          {field(isSw ? 'Namba ya akaunti' : 'Account number', <input type="text" value={cfg.accountNumber || ''} onChange={e => setMethodField(m.id, 'accountNumber', e.target.value)} />)}
                          {field(isSw ? 'Tawi' : 'Branch', <input type="text" value={cfg.branch || ''} onChange={e => setMethodField(m.id, 'branch', e.target.value)} />)}
                        </>
                      ) : m.id === 'cash' ? (
                        <>
                          {field(isSw ? 'Anwani ya ofisi' : 'Office address', <input type="text" value={cfg.officeAddress || ''} onChange={e => setMethodField(m.id, 'officeAddress', e.target.value)} />)}
                          {field(isSw ? 'Simu ya mawasiliano' : 'Contact phone', <input type="text" value={cfg.contactPhone || ''} onChange={e => setMethodField(m.id, 'contactPhone', e.target.value)} />)}
                        </>
                      ) : (
                        <>
                          {field(isSw ? 'Jina la akaunti' : 'Account name', <input type="text" value={cfg.accountName || ''} onChange={e => setMethodField(m.id, 'accountName', e.target.value)} />)}
                          {field(isSw ? 'Namba ya simu / lipa' : 'Phone / lipa number', <input type="text" value={cfg.phone || ''} onChange={e => setMethodField(m.id, 'phone', e.target.value)} />)}
                        </>
                      )}
                      {field(isSw ? 'Maelekezo (Kiingereza)' : 'Instructions (English)', <textarea rows={2} value={cfg.instructions?.en || ''} onChange={e => setMethodInstruction(m.id, 'en', e.target.value)} />)}
                      {field(isSw ? 'Maelekezo (Kiswahili)' : 'Instructions (Kiswahili)', <textarea rows={2} value={cfg.instructions?.sw || ''} onChange={e => setMethodInstruction(m.id, 'sw', e.target.value)} />)}
                    </div>
                  </section>
                );
              })}
              <div className="rev-form-card glass-slab glass-frosted-optical" style={glassCard}>
                {field(isSw ? 'Maelezo ya mabadiliko (ukaguzi)' : 'Change note (audit)', <input type="text" value={instNote} onChange={e => setInstNote(e.target.value)} placeholder={isSw ? 'Mfano: Namba mpya ya M-Pesa' : 'e.g. Updated M-Pesa number'} />)}
                <div className="rev-modal-actions">
                  <button type="button" className="mktg-btn mktg-btn--ghost" onClick={loadInstructions} disabled={busy}>{isSw ? 'Tenganua upya' : 'Reset'}</button>
                  <button type="submit" className="mktg-btn" disabled={busy}><Save size={14} /> {busy ? (isSw ? 'Inahifadhi…' : 'Saving…') : (isSw ? 'Hifadhi mipangilio' : 'Save payment settings')}</button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ----------------------------------------------------------- audit */}
      {tab === 'audit' && (
        <div>
          <div className="rev-section-head">
            <div>
              <h3>{isSw ? 'Kumbukumbu za ukaguzi' : 'Audit log'}</h3>
              <p>{isSw ? 'Kumbukumbu za idhini, kukataa na mabadiliko ya mikono.' : 'Records of approvals, rejections and manual changes.'}</p>
            </div>
          </div>
          {!auditLogs ? <RevenueLoading language={language} /> : auditLogs.length === 0 ? <EmptyState language={language}>{isSw ? 'Hakuna kumbukumbu bado.' : 'No audit entries yet.'}</EmptyState> : (
            <div className="rev-history-list">
              {auditLogs.map(log => (
                <div key={log.id} className="rev-history-row glass-slab glass-frosted-optical" style={glassCard}>
                  <div className="rev-history-main">
                    <strong>{isSw ? (ACTION_LABELS[log.action]?.sw || log.action) : (ACTION_LABELS[log.action]?.en || log.action)} <span className="rev-kind-chip">{log.entityType}</span></strong>
                    <span>{log.actorName || log.actorRole || 'System'} · {formatDate(log.createdAt, true)} · {log.entityId}</span>
                    {log.note && <span>{log.note}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
