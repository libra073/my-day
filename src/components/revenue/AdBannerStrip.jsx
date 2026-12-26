import React, { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useAppContext } from '../../context/AppContext';
import { revenueApi } from '../../services/revenueApi';
import { glassCard } from './revenueShared';

// Public advertising placements. Only live campaigns are returned by the
// server; advertiser contact details and internal prices are never included.
export default function AdBannerStrip({ placement = 'homepage_banner', category = '' }) {
  const { language } = useAppContext();
  const isSw = language === 'sw';
  const [campaigns, setCampaigns] = useState([]);

  useEffect(() => {
    let cancelled = false;
    revenueApi.publicCampaigns({ placement, category })
      .then(res => { if (!cancelled) setCampaigns(res.campaigns || []); })
      .catch(() => { if (!cancelled) setCampaigns([]); });
    return () => { cancelled = true; };
  }, [placement, category]);

  if (!campaigns.length) return null;

  return (
    <section className="rev-ad-strip" aria-label={isSw ? 'Matangazo' : 'Advertisements'}>
      {campaigns.map(c => (
        <article key={c.id} className="rev-ad-card glass-slab glass-frosted-optical" style={glassCard}>
          <span className="rev-ad-label"><Megaphone size={12} /> {isSw ? 'Tangazo' : 'Advertisement'}</span>
          <div>
            <strong>{c.title}</strong>
            {c.description && <p>{c.description}</p>}
            <span className="rev-ad-by">{isSw ? 'Imetolewa na' : 'By'} {c.advertiserName}</span>
          </div>
        </article>
      ))}
    </section>
  );
}
