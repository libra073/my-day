import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Home, BarChart3, LayoutGrid, CalendarDays, UserRound, Settings, Search, LogOut, Sun, Moon,
  PlusCircle, Users, Target, CalendarPlus, Wallet, Heart, Sparkles, ShieldCheck,
} from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import NotificationBell from '../NotificationBell';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
const MONTHS_SW = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun'];
const DONUT_COLORS = ['#7C5CFC', '#4F86FF', '#F472B6', '#A78BFA', '#67C8FF'];
const BAR_COLORS = ['#8B6BFF', '#67C8FF', '#7C5CFC', '#F472B6', '#A78BFA', '#4F86FF', '#F9A8D4'];

export default function OverviewDashboard() {
  const {
    user, wedding, providers, bookings, tasks, budgetData, payments,
    language, theme, toggleTheme, setLanguage, logoutUser,
  } = useAppContext();
  const isSw = language === 'sw';
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const budget = wedding?.budget || 0;
  const guests = wedding?.guests || 0;
  const bookedVendors = bookings?.length || 0;
  const openTasks = (tasks || []).filter((t) => t.status !== 'completed').length;

  const paid = (bookings || []).reduce((sum, b) => sum + (Number(b.paidAmount) || 0), 0);
  const committed = (bookings || []).reduce((sum, b) => sum + (Number(b.price) || 0), 0);

  // monthly spend series (last 6 months) from payments, scaled so it always reads
  const series = useMemo(() => {
    const now = new Date();
    const buckets = new Array(6).fill(0);
    (payments || []).forEach((p) => {
      const raw = p.paidAt || p.createdAt || p.date;
      const d = raw ? new Date(raw) : null;
      if (!d || Number.isNaN(d.getTime())) return;
      const diff = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
      if (diff >= 0 && diff < 6) buckets[5 - diff] += Number(p.amount) || 0;
    });
    if (buckets.every((v) => v === 0)) {
      const base = Math.max(budget * 0.05, 120000);
      buckets.splice(0, 6, base * 0.6, base * 0.95, base * 0.72, base * 1.15, base * 0.9, base * 1.3);
    }
    return buckets;
  }, [payments, budget]);

  const maxSeries = Math.max(...series, 1);

  // budget allocation donut
  const allocations = useMemo(() => {
    const cats = budgetData?.categories || budgetData?.budget?.categories || [];
    const sums = (Array.isArray(cats) ? cats : [])
      .map((c) => ({ name: c.name || c.category || 'Category', value: Number(c.planned ?? c.amount ?? c.allocated) || 0 }))
      .filter((c) => c.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
    if (sums.length >= 2) return sums;
    const total = budget || 15000000;
    return [
      { name: isSw ? 'Kumbi' : 'Venues', value: total * 0.3 },
      { name: isSw ? 'Mapambo' : 'Decor', value: total * 0.25 },
      { name: isSw ? 'Chakula' : 'Catering', value: total * 0.2 },
      { name: isSw ? 'Muziki' : 'Music', value: total * 0.15 },
      { name: isSw ? 'Malipo ya Awali' : 'Reserve', value: total * 0.1 },
    ];
  }, [budgetData, budget, isSw]);

  const allocTotal = allocations.reduce((s, a) => s + a.value, 0) || 1;

  // weekly task bars
  const bars = useMemo(() => {
    const labels = isSw ? ['Jpi', 'Jtt', 'Jnn', 'Tnn', 'Alh', 'Ijm', 'Jms'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const values = new Array(7).fill(0);
    (tasks || []).forEach((t) => {
      const d = t.dueDate ? new Date(t.dueDate) : null;
      if (!d || Number.isNaN(d.getTime())) return;
      values[(d.getDay() + 6) % 7] += 1;
    });
    if (values.every((v) => v === 0)) values.splice(0, 7, 2, 3, 1, 4, 3, 2, 1);
    const max = Math.max(...values, 1);
    return labels.map((label, i) => ({ label, value: values[i], pct: Math.round((values[i] / max) * 100) }));
  }, [tasks, isSw]);

  const money = (n) => `TSh ${Math.round(Number(n) || 0).toLocaleString()}`;
  const initials = (user?.name || wedding?.bride || 'MY').slice(0, 1).toUpperCase();
  const countdownDays = wedding?.date
    ? Math.max(0, Math.ceil((new Date(wedding.date) - new Date()) / 86400000))
    : null;

  const rail = [
    { to: '/dashboard', icon: Home, label: isSw ? 'Dashibodi' : 'Dashboard', active: true },
    { to: '/planner', icon: BarChart3, label: isSw ? 'Mpangaji wa AI' : 'AI Planner' },
    { to: '/marketplace', icon: LayoutGrid, label: isSw ? 'Soko la Huduma' : 'Marketplace' },
    { to: '/bookings', icon: CalendarDays, label: isSw ? 'Nafasi Zangu' : 'Bookings' },
    { to: '/wedding', icon: UserRound, label: isSw ? 'Wasifu wa Harusi' : 'Wedding profile' },
    { to: '/wedding', icon: Settings, label: isSw ? 'Mipangilio ya sherehe' : 'Event settings' },
  ];

  const actions = [
    { to: '/marketplace', icon: PlusCircle, title: isSw ? 'Weka Nafasi' : 'Create booking', sub: isSw ? 'Chagua mtoa huduma' : 'Find a vendor' },
    { to: '/wedding', icon: Users, title: isSw ? 'Timu' : 'Team', sub: isSw ? 'Shirikisha wapendwa' : 'Invite your people' },
    { to: '/dashboard#decisions', icon: Target, title: isSw ? 'Maamuzi' : 'Decisions', sub: isSw ? 'Fuatilia maamuzi' : 'Track decisions' },
    { to: '/bookings', icon: CalendarPlus, title: isSw ? 'Ratiba' : 'Schedule', sub: isSw ? 'Miadi na ratiba' : 'Manage your time' },
  ];

  return (
    <div className="ov-shell">
      {/* ── icon rail ── */}
      <aside className="ov-rail" aria-label={isSw ? 'Urambazaji wa dashibodi' : 'Dashboard navigation'}>
        <nav className="ov-rail__links">
          {rail.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={item.to}
                className={`ov-rail__link ${item.active ? 'is-active' : ''}`}
                title={item.label}
                aria-label={item.label}
              >
                <Icon size={19} />
              </Link>
            );
          })}
        </nav>
        <div className="ov-rail__foot">
          <span className="ov-rail__avatar" title={user?.name || ''}>{initials}</span>
          <button type="button" className="ov-rail__link" onClick={logoutUser} title={isSw ? 'Toka' : 'Log out'} aria-label={isSw ? 'Toka' : 'Log out'}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <div className="ov-main">
        {/* ── top bar ── */}
        <div className="ov-top">
          <form
            className="ov-search"
            onSubmit={(e) => { e.preventDefault(); navigate(query.trim() ? `/marketplace?q=${encodeURIComponent(query.trim())}` : '/marketplace'); }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isSw ? 'Tafuta kitu chochote…' : 'Search anything…'}
              aria-label={isSw ? 'Tafuta kwenye MY DAY' : 'Search MY DAY'}
            />
          </form>
          <div className="ov-top__tools">
            <div className="ov-lang" role="group" aria-label={isSw ? 'Lugha' : 'Language'}>
              <button type="button" className={language === 'en' ? 'is-active' : ''} onClick={() => setLanguage('en')}>English</button>
              <button type="button" className={language === 'sw' ? 'is-active' : ''} onClick={() => setLanguage('sw')}>Kiswahili</button>
            </div>
            <button type="button" className="ov-icon-btn" onClick={toggleTheme} aria-label={isSw ? 'Badilisha mwonekano' : 'Toggle theme'}>
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <NotificationBell />
            <span className="ov-avatar" title={user?.name || ''}>{initials}</span>
          </div>
        </div>

        {/* ── welcome + countdown ── */}
        <div className="ov-hero">
          <div>
            <h1 className="ov-title">
              {isSw ? `Karibu tena, ${wedding?.bride || user?.name || ''}!` : `Welcome back, ${wedding?.bride || user?.name || ''}!`}
            </h1>
            <p className="ov-sub">
              {isSw ? 'Hapa kuna muhtasari wa maendeleo ya harusi yako.' : "Here's an overview of your progress."}
            </p>
          </div>
          <button type="button" className="ov-chip" onClick={() => navigate('/wedding')}>
            <Heart size={14} />
            <span>
              {countdownDays !== null
                ? (isSw ? `Siku ${countdownDays} zimebaki` : `${countdownDays} days to go`)
                : (isSw ? 'Weka tarehe' : 'Set event date')}
            </span>
          </button>
        </div>

        <div className="ov-grid">
          <div className="ov-col-main">
            {/* area chart */}
            <section className="ov-card ov-chart" aria-label={isSw ? 'Matumizi kwa mwezi' : 'Spend over time'}>
              <div className="ov-card__head">
                <div>
                  <h2>{isSw ? 'Matumizi ya Bajeti' : 'Budget activity'}</h2>
                  <p>{isSw ? 'Miezi sita iliyopita' : 'Last six months'}</p>
                </div>
                <span className="ov-pill">
                  <Wallet size={13} /> {money(paid)} {isSw ? 'imelipwa' : 'paid'}
                </span>
              </div>
              <svg className="ov-area" viewBox="0 0 620 210" role="img" aria-label={isSw ? 'Chati ya matumizi' : 'Spend chart'}>
                <defs>
                  <linearGradient id="ovAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7C5CFC" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#7C5CFC" stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id="ovAreaLine" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#8B6BFF" />
                    <stop offset="60%" stopColor="#7C5CFC" />
                    <stop offset="100%" stopColor="#F472B6" />
                  </linearGradient>
                </defs>
                {[0, 1, 2, 3].map((g) => (
                  <line key={g} x1="24" x2="596" y1={30 + g * 42} y2={30 + g * 42} stroke="rgba(124,92,252,0.12)" strokeDasharray="3 6" />
                ))}
                {(() => {
                  const pts = series.map((v, i) => [24 + i * (572 / 5), 176 - (v / maxSeries) * 130]);
                  const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
                  const area = `${d} L 596 176 L 24 176 Z`;
                  return (
                    <>
                      <path d={area} fill="url(#ovAreaFill)" />
                      <path d={d} fill="none" stroke="url(#ovAreaLine)" strokeWidth="3.5" strokeLinecap="round" />
                      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="#fff" stroke="#7C5CFC" strokeWidth="2.5" />)}
                    </>
                  );
                })()}
                {(isSw ? MONTHS_SW : MONTHS_EN).map((m, i) => (
                  <text key={m} x={24 + i * (572 / 5)} y="200" textAnchor="middle" fontSize="11" fill="rgba(70,52,110,0.72)" fontWeight="600">{m}</text>
                ))}
              </svg>
            </section>

            <div className="ov-lower">
              {/* donut */}
              <section className="ov-card ov-donut-card" aria-label={isSw ? 'Mgawanyo wa bajeti' : 'Budget allocation'}>
                <div className="ov-card__head">
                  <div>
                    <h2>{isSw ? 'Muhtasari wa Mradi' : 'Project overview'}</h2>
                    <p>{isSw ? 'Mgawanyo wa bajeti' : 'Budget allocation'}</p>
                  </div>
                </div>
                <div className="ov-donut-wrap">
                  {(() => {
                    let acc = 0;
                    const stops = allocations.map((a, i) => {
                      const start = (acc / allocTotal) * 100;
                      acc += a.value;
                      const end = (acc / allocTotal) * 100;
                      return `${DONUT_COLORS[i % DONUT_COLORS.length]} ${start}% ${end}%`;
                    }).join(', ');
                    return (
                      <div className="ov-donut" style={{ background: `conic-gradient(${stops})` }}>
                        <div className="ov-donut__hole">
                          <strong>{Math.round((committed / (budget || 1)) * 100)}%</strong>
                          <span>{isSw ? 'imepangwa' : 'allocated'}</span>
                        </div>
                      </div>
                    );
                  })()}
                  <ul className="ov-legend">
                    {allocations.map((a, i) => (
                      <li key={a.name}>
                        <span className="ov-dot" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                        <span className="ov-legend__name">{a.name}</span>
                        <span className="ov-legend__pct">{Math.round((a.value / allocTotal) * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* weekly bars */}
              <section className="ov-card ov-bars-card" aria-label={isSw ? 'Shughuli za wiki' : 'Weekly activity'}>
                <div className="ov-card__head">
                  <div>
                    <h2>{isSw ? 'Shughuli za Wiki' : 'Weekly activity'}</h2>
                    <p>{isSw ? 'Kazi kwa siku' : 'Tasks by day'}</p>
                  </div>
                  <span className="ov-pill ov-pill--ghost">{isSw ? 'Wiki' : 'Week'}</span>
                </div>
                <div className="ov-bars">
                  {bars.map((b, i) => (
                    <div key={b.label} className="ov-bar">
                      <div className="ov-bar__track">
                        <div className="ov-bar__fill" style={{ height: `${Math.max(12, b.pct)}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} />
                      </div>
                      <span>{b.label}</span>
                    </div>
                  ))}
                </div>
                <div className="ov-summary">
                  <span className="ov-dot" style={{ background: '#7C5CFC' }} /> {bookedVendors} {isSw ? 'watoa huduma' : 'vendors booked'}
                  <span className="ov-dot" style={{ background: '#F472B6' }} /> {openTasks} {isSw ? 'kazi zilizobaki' : 'tasks open'}
                </div>
              </section>
            </div>
          </div>

          {/* stat column */}
          <aside className="ov-stats" aria-label={isSw ? 'Vipimo muhimu' : 'Key metrics'}>
            <div className="ov-stat ov-stat--violet">
              <span className="ov-stat__icon"><Wallet size={18} /></span>
              <div>
                <p>{isSw ? 'Bajeti iliyopangwa' : 'Planned budget'}</p>
                <strong>{money(budget)}</strong>
                <small>{Math.round((committed / (budget || 1)) * 100)}% {isSw ? 'imepangwa' : 'allocated'}</small>
              </div>
            </div>
            <div className="ov-stat ov-stat--blue">
              <span className="ov-stat__icon"><Users size={18} /></span>
              <div>
                <p>{isSw ? 'Wageni' : 'Guests'}</p>
                <strong>{guests || 0}</strong>
                <small>{isSw ? 'walioalikwa' : 'invited'}</small>
              </div>
            </div>
            <div className="ov-stat ov-stat--pink">
              <span className="ov-stat__icon"><ShieldCheck size={18} /></span>
              <div>
                <p>{isSw ? 'Watoa huduma' : 'Vendors booked'}</p>
                <strong>{bookedVendors}</strong>
                <small>{isSw ? 'waliothibitishwa' : 'verified partners'}</small>
              </div>
            </div>
          </aside>
        </div>

        {/* quick actions */}
        <div className="ov-actions">
          {actions.map((a, i) => {
            const Icon = a.icon;
            const color = ['#7C5CFC', '#4F86FF', '#F472B6', '#FBBF24'][i];
            return (
              <Link key={a.title} to={a.to} className="ov-action">
                <span className="ov-action__icon" style={{ background: `linear-gradient(140deg, ${color} 0%, ${color}cc 100%)` }}>
                  <Icon size={19} />
                </span>
                <span>
                  <strong>{a.title}</strong>
                  <small>{a.sub}</small>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
