import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, MapPin } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { revenueApi } from '../../services/revenueApi';
import { glassCard, categoryLabel } from './revenueShared';

// Live paid featured placements only. The server filters by the active time
// window, so expired placements disappear without a client clock or cache.
export default function FeaturedVendorsStrip({ placement = 'homepage', category = '' }) {
  const { language } = useAppContext();
  const isSw = language === 'sw';
  const [listings, setListings] = useState([]);

  useEffect(() => {
    let cancelled = false;
    revenueApi.publicFeatured({ placement, category })
      .then(res => { if (!cancelled) setListings(res.listings || []); })
      .catch(() => { if (!cancelled) setListings([]); });
    return () => { cancelled = true; };
  }, [placement, category]);

  if (!listings.length) return null;

  return (
    <section className="rev-public-strip" aria-label={isSw ? 'Watoa huduma waliyoangaziwa' : 'Featured vendors'}>
      <div className="rev-public-strip-head">
        <span className="rev-public-label"><Sparkles size={13} /> {isSw ? 'Waliyoangaziwa' : 'Featured'}</span>
        <span className="rev-public-note">{isSw ? 'Nafasi za kipekee zilizolipiwa' : 'Paid featured placements'}</span>
      </div>
      <div className="rev-public-grid">
        {listings.map(l => (
          <Link
            key={l.id}
            to={`/vendor/${l.vendor?.category || 'kumbi'}/${l.vendorId}`}
            className="rev-public-card glass-slab glass-frosted-optical"
            style={{ ...glassCard, textDecoration: 'none' }}
          >
            <span className="rev-public-badge"><Sparkles size={11} /> {isSw ? 'Kipekee' : 'Featured'}</span>
            <strong>{l.vendor?.name || l.vendorId}</strong>
            <span className="rev-public-meta">
              <MapPin size={12} /> {l.vendor?.location || ''}
              {l.category ? ` · ${categoryLabel(l.category, language)}` : ''}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
