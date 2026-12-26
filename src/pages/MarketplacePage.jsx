import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import ProviderCard from '../components/ProviderCard';
import SponsoredStrip from '../components/marketing/SponsoredStrip';
import FeaturedVendorsStrip from '../components/revenue/FeaturedVendorsStrip';
import AdBannerStrip from '../components/revenue/AdBannerStrip';
import {
  Search, X, Sparkles, MapPin, SlidersHorizontal,
  Building2, Palette, Music, UtensilsCrossed, Scissors, Car,
  ShieldCheck, Check, RotateCcw, Wallet, Star
} from 'lucide-react';
import GlassSelect from '../components/ui/GlassSelect';

export default function MarketplacePage() {
  const { providers, t, language } = useAppContext();
  const isSw = language === 'sw';
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchTerm, setSearchTerm] = useState(searchParams.get('q') || searchParams.get('query') || '');
  const [activeCategory, setActiveCategory] = useState(searchParams.get('category') || searchParams.get('cat') || '');
  const [selectedLocation, setSelectedLocation] = useState(searchParams.get('region') || 'All Locations');
  const [priceTier, setPriceTier] = useState('all'); // 'all' | 'under-15m' | '15m-3m' | 'above-3m'
  const [sortBy, setSortBy] = useState('recommended');
  const [isSearching, setIsSearching] = useState(false);

  React.useEffect(() => {
    const cat = searchParams.get('category') || searchParams.get('cat') || '';
    const q = searchParams.get('q') || searchParams.get('query') || '';
    const reg = searchParams.get('region') || 'All Locations';
    setActiveCategory(cat);
    setSearchTerm(q);
    setSelectedLocation(reg);
  }, [searchParams]);

  const CATEGORIES = [
    { id: '', name: isSw ? 'Makundi Yote' : 'All Categories', icon: '✨', short: 'All' },
    { id: 'kumbi', name: isSw ? 'Kumbi' : 'Venues', icon: '🏰', short: 'Venues' },
    { id: 'wapambaji', name: isSw ? 'Wapambaji' : 'Decorators', icon: '🎨', short: 'Decorators' },
    { id: 'entertainment', name: isSw ? 'MCs & Burudani' : 'MCs & Entertainment', icon: '🎤', short: 'MCs & Music' },
    { id: 'catering', name: isSw ? 'Huduma za Chakula' : 'Catering & Food', icon: '🍽️', short: 'Catering' },
    { id: 'saloon', name: isSw ? 'Saluni & Urembo' : 'Saloon & Beauty', icon: '💇', short: 'Saloon' },
    { id: 'transport', name: isSw ? 'Usafiri' : 'Transport & Luxury Cars', icon: '🚗', short: 'Transport' },
  ];

  const LOCATIONS = [
    { id: 'All Locations', label: isSw ? 'Mikoa Yote' : 'All Regions' },
    { id: 'Dar es Salaam', label: 'Dar es Salaam' },
    { id: 'Arusha', label: 'Arusha' },
    { id: 'Mwanza', label: 'Mwanza' },
    { id: 'Zanzibar', label: 'Zanzibar' },
    { id: 'Dodoma', label: 'Dodoma' }
  ];

  const PRICE_TIERS = [
    { id: 'all', label: isSw ? 'Bei Zote' : 'All Budgets' },
    { id: 'under-15m', label: isSw ? '< TSh 1.5M' : '< TSh 1.5M' },
    { id: '15m-3m', label: 'TSh 1.5M – 3M' },
    { id: 'above-3m', label: isSw ? '> TSh 3M' : '> TSh 3M' }
  ];

  // Helper to get vendor price
  const getVendorBasePrice = (p) => {
    return p.pricePerDay || p.pricePerEvent || (p.pricePerPerson ? p.pricePerPerson * 200 : null) || (p.packages && p.packages[0] ? p.packages[0].price : null) || p.priceRate || 1500000;
  };

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts = { '': providers.length };
    CATEGORIES.forEach(c => {
      if (c.id) {
        counts[c.id] = providers.filter(p => p.category === c.id).length;
      }
    });
    return counts;
  }, [providers]);

  const handleCategorySelect = (catId) => {
    setActiveCategory(catId);
    const params = {};
    if (catId) params.category = catId;
    if (searchTerm) params.q = searchTerm;
    if (selectedLocation !== 'All Locations') params.region = selectedLocation;
    setSearchParams(params);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setIsSearching(true);
    setTimeout(() => setIsSearching(false), 450);
    const params = {};
    if (activeCategory) params.category = activeCategory;
    if (searchTerm) params.q = searchTerm;
    if (selectedLocation !== 'All Locations') params.region = selectedLocation;
    setSearchParams(params);
  };

  const handleResetFilters = () => {
    setActiveCategory('');
    setSearchTerm('');
    setSelectedLocation('All Locations');
    setPriceTier('all');
    setSortBy('recommended');
    setSearchParams({});
  };

  const hasActiveFilters = activeCategory !== '' || searchTerm.trim() !== '' || selectedLocation !== 'All Locations' || priceTier !== 'all';

  const filteredProviders = useMemo(() => {
    let result = providers.filter(p => {
      const matchesCategory = activeCategory ? p.category === activeCategory : true;
      const matchesLocation = selectedLocation !== 'All Locations'
        ? (p.location && p.location.toLowerCase().includes(selectedLocation.toLowerCase()))
        : true;
      const matchesSearch = searchTerm
        ? (p.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.location?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          p.description?.toLowerCase().includes(searchTerm.toLowerCase()))
        : true;

      // Price tier matching
      let matchesPrice = true;
      const price = getVendorBasePrice(p);
      if (priceTier === 'under-15m') {
        matchesPrice = price < 1500000;
      } else if (priceTier === '15m-3m') {
        matchesPrice = price >= 1500000 && price <= 3000000;
      } else if (priceTier === 'above-3m') {
        matchesPrice = price > 3000000;
      }

      return matchesCategory && matchesLocation && matchesSearch && matchesPrice;
    });

    if (sortBy === 'price-asc') {
      result.sort((a, b) => getVendorBasePrice(a) - getVendorBasePrice(b));
    } else if (sortBy === 'price-desc') {
      result.sort((a, b) => getVendorBasePrice(b) - getVendorBasePrice(a));
    } else if (sortBy === 'rating') {
      result.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else {
      // Recommended: live featured placements and premium plans get priority
      // visibility. Expired placements lose their decoration server-side.
      result.sort((a, b) =>
        (Number(b.isFeatured) - Number(a.isFeatured))
        || ((Number(b.priorityScore) || 0) - (Number(a.priorityScore) || 0))
      );
    }

    return result;
  }, [providers, activeCategory, selectedLocation, searchTerm, priceTier, sortBy]);

  return (
    <div className="container" style={{ padding: '3rem 1.25rem 6.5rem' }}>
      <AdBannerStrip placement="marketplace_banner" />
      <AdBannerStrip placement="category" category={activeCategory} />
      <FeaturedVendorsStrip placement="category" category={activeCategory} />
      <SponsoredStrip location="banner" />
      <SponsoredStrip location="category" category={activeCategory} />
      {/* Top Hero Section with ample clearance */}
      <div className="mkt-hero">
        <div className="mkt-badge">
          <Sparkles size={14} color="var(--color-primary, #0071E3)" />
          {t('verified_directory', "Verified Tanzania Wedding Directory")}
        </div>

        <h1 className="mkt-title">
          {t('explore_vendors', "Explore Wedding Services & Verified Vendors")}
        </h1>

        <p className="mkt-sub">
          {isSw
            ? "Gundua, linganisha vifurushi vya harusi, hakiki halisi za wateja, kagua upatikanaji wa tarehe, na uweke akiba kwa dhamana ya malipo ya awali ya 30%."
            : "Discover, compare packages, verify real customer reviews, check date availability, and reserve with 30% deposit guarantee across Tanzania."}
        </p>

        {/* Trust Badges Bar */}
        <div className="mkt-trust-bar">
          <span className="mkt-trust-item">
            <ShieldCheck size={16} color="#16A34A" /> {isSw ? 'Watoa Huduma Waliothibitishwa' : '100% Verified Partners'}
          </span>
          <span className="mkt-trust-sep" aria-hidden="true">•</span>
          <span className="mkt-trust-item">
            <Wallet size={16} color="var(--color-primary, #0071E3)" /> {isSw ? 'Amana ya 30% Imelindwa' : 'Protected 30% Escrow'}
          </span>
          <span className="mkt-trust-sep" aria-hidden="true">•</span>
          <span className="mkt-trust-item">
            <Star size={16} color="#F5A623" fill="#F5A623" /> {isSw ? 'Ukadiriaji wa Nyota 4.9' : '4.9★ Average Rating'}
          </span>
        </div>
      </div>

      {/* Category Pills Bar */}
      <div className="mkt-categories-bar" role="tablist" aria-label={isSw ? 'Aina za huduma za harusi' : 'Wedding service categories'}>
        {CATEGORIES.map(cat => {
          const isActive = activeCategory === cat.id;
          const count = categoryCounts[cat.id] || 0;

          return (
            <button
              key={cat.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => handleCategorySelect(cat.id)}
              className={`mkt-cat-btn ${isActive ? 'is-active' : ''}`}
            >
              <span className="mkt-cat-icon">{cat.icon}</span>
              <span>{cat.name}</span>
              <span className="mkt-cat-badge">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Main Filter & Search Control Card */}
      <div className="mkt-filter-card">
        <form onSubmit={handleSearchSubmit}>
          <div className="mkt-filter-grid">
            {/* Search Input */}
            <div className={`mkt-search-wrap ${isSearching ? 'is-searching' : ''}`}>
              <Search size={18} className="mkt-search-icon" />
              <input
                type="text"
                placeholder={isSw ? "Tafuta mtoa huduma..." : "Search vendors or services"}
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  style={{
                    position: 'absolute',
                    right: '0.85rem',
                    background: 'none',
                    border: 'none',
                    color: '#9C7D64',
                    cursor: 'pointer',
                    padding: 0
                  }}
                  title={isSw ? 'Futa utafutaji' : 'Clear search'}
                  aria-label={isSw ? 'Futa utafutaji' : 'Clear search'}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Region Dropdown */}
            <div>
              <GlassSelect
                value={selectedLocation}
                onChange={(value) => {
                  setSelectedLocation(value);
                  const params = {};
                  if (activeCategory) params.category = activeCategory;
                  if (searchTerm) params.q = searchTerm;
                  if (value !== 'All Locations') params.region = value;
                  setSearchParams(params);
                }}
                ariaLabel={t('filter_region', 'Region')}
                options={LOCATIONS.map((loc) => ({ value: loc.id, label: loc.label }))}
              />
            </div>

            {/* Sort Dropdown */}
            <div>
              <GlassSelect
                value={sortBy}
                onChange={setSortBy}
                ariaLabel={t('sort_label', 'Sort vendors')}
                options={[
                  { value: 'recommended', label: t('sort_recommended', 'Sort by: Recommended') },
                  { value: 'rating', label: t('sort_rating', 'Sort by: Highest Rated') },
                  { value: 'price-asc', label: t('sort_price_asc', 'Sort by: Price Low to High') },
                  { value: 'price-desc', label: t('sort_price_desc', 'Sort by: Price High to Low') },
                ]}
              />
            </div>

            {/* Filter Submit Button */}
            <button type="submit" className="mkt-filter-btn">
              <SlidersHorizontal size={16} />
              {t('filter_btn', "Filter Vendors")} ({filteredProviders.length})
            </button>
          </div>

          {/* Quick Filter Chips (Regions & Budget Tiers) */}
          <div className="mkt-chips-bar">
            {/* Regions Group */}
            <div className="mkt-chips-group">
              <span className="mkt-chips-label">
                <MapPin size={13} style={{ display: 'inline', marginRight: 3 }} />
                {isSw ? 'Mikoa:' : 'Region:'}
              </span>
              {LOCATIONS.map(loc => (
                <button
                  key={loc.id}
                  type="button"
                  className={`vreg-pill-btn ${selectedLocation === loc.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedLocation(loc.id)}
                >
                  {loc.label}
                </button>
              ))}
            </div>

            {/* Budget Range Group */}
            <div className="mkt-chips-group">
              <span className="mkt-chips-label">
                <Wallet size={13} style={{ display: 'inline', marginRight: 3 }} />
                {isSw ? 'Kiwango cha Bei:' : 'Budget:'}
              </span>
              {PRICE_TIERS.map(pt => (
                <button
                  key={pt.id}
                  type="button"
                  className={`vreg-pill-btn ${priceTier === pt.id ? 'is-active' : ''}`}
                  onClick={() => setPriceTier(pt.id)}
                >
                  {pt.label}
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>

      {/* Results Header & Active Filter Summary */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        marginBottom: '1.75rem'
      }}>
        <div>
          <h2 style={{
            fontSize: '1.4rem',
            color: 'var(--app-text-primary, #0f172a)',
            fontWeight: 850,
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem'
          }}>
            {t('available_providers', "Available Service Providers")}
            <span style={{
              fontSize: '0.86rem',
              fontWeight: 800,
              color: 'var(--color-primary, #0071E3)',
              background: 'rgba(0, 102, 238, 0.12)',
              padding: '0.2rem 0.65rem',
              borderRadius: '999px',
              border: '1px solid rgba(0, 102, 238, 0.22)'
            }}>
              {filteredProviders.length} {t('listings_found', "listings found")}
            </span>
          </h2>

          {hasActiveFilters && (
            <div style={{ fontSize: '0.84rem', color: 'var(--app-text-secondary, #475569)', marginTop: '0.35rem' }}>
              {isSw ? 'Chujio lililowekwa:' : 'Filtered by:'}{' '}
              {activeCategory && <strong>{CATEGORIES.find(c => c.id === activeCategory)?.name} </strong>}
              {selectedLocation !== 'All Locations' && <span>• {selectedLocation} </span>}
              {priceTier !== 'all' && <span>• {PRICE_TIERS.find(p => p.id === priceTier)?.label} </span>}
              {searchTerm && <span>• "{searchTerm}" </span>}
            </div>
          )}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="glass-crystal"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.84rem',
              fontWeight: 750,
              color: 'var(--liquid-sapphire-500, #0066EE)',
              padding: '0.45rem 0.95rem',
              borderRadius: '999px',
              cursor: 'pointer',
              transition: 'all 0.18s ease'
            }}
          >
            <RotateCcw size={14} />
            {t('reset_filters', "Reset All Filters")}
          </button>
        )}
      </div>

      {/* Vendor Cards Grid */}
      {filteredProviders.length === 0 ? (
        <div className="glass-card glass-frosted-optical" style={{
          borderRadius: '28px',
          padding: '4.5rem 2rem',
          textAlign: 'center',
          maxWidth: '600px',
          margin: '0 auto'
        }}>
          <div className="glass-lens" style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem',
            fontSize: '2rem'
          }}>
            🔍
          </div>
          <h3 style={{ fontSize: '1.45rem', color: 'var(--app-text-primary, #0f172a)', marginBottom: '0.6rem', fontWeight: 850 }}>
            {t('no_vendors_match', "No vendors matched your search")}
          </h3>
          <p style={{ color: 'var(--app-text-secondary, #475569)', marginBottom: '1.75rem', lineHeight: 1.6 }}>
            {t('try_clearing', "Try clearing keyword filters or selecting a different service category.")}
          </p>
          <button
            onClick={handleResetFilters}
            className="btn-primary"
            style={{ margin: '0 auto', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1.75rem' }}
          >
            <RotateCcw size={16} />
            {t('reset_filters', "Reset All Filters")}
          </button>
        </div>
      ) : (
        <div className="mkt-grid">
          {filteredProviders.map((provider, idx) => (
            <div key={provider.id} style={{ '--stagger': idx }}>
              <ProviderCard provider={provider} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
