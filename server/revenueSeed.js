// Revenue Management configuration seed for the JSON fallback store.
// Postgres gets the same rows from supabase/migrations/0004_revenue_management.sql.
// Prices and durations live in the database/config rows and are editable by
// administrators; no route hardcodes a package price.

const SUBSCRIPTION_FEATURES = {
  basic: {
    badge: '', priorityWeight: 0, maxPortfolioImages: 10,
    increasedVisibility: false, priorityPlacement: false, featuredProfile: false,
  },
  premium: {
    badge: 'Premium', priorityWeight: 20, maxPortfolioImages: 30,
    increasedVisibility: true, priorityPlacement: true, featuredProfile: true,
  },
  business: {
    badge: 'Business', priorityWeight: 40, maxPortfolioImages: 100,
    increasedVisibility: true, priorityPlacement: true, featuredProfile: true,
  },
};

const PACKAGES = [
  {
    id: 'revpkg-sub-basic',
    slug: 'basic',
    kind: 'subscription',
    sort: 1,
    priceTzs: 0,
    durationDays: 0,
    name: { en: 'Basic', sw: 'Msingi' },
    description: {
      en: 'Free listing for every verified MY DAY vendor.',
      sw: 'Orodha ya bure kwa kila muuzaji wa MY DAY aliyethibitishwa.',
    },
    benefits: [
      { en: 'Verified business profile on the marketplace', sw: 'Wasifu wa biashara uliothibitishwa kwenye soko' },
      { en: 'Up to 10 portfolio images', sw: 'Hadi picha 10 za kwingineko' },
      { en: 'Standard placement in search and categories', sw: 'Nafasi ya kawaida kwenye utafutaji na kategoria' },
    ],
    features: SUBSCRIPTION_FEATURES.basic,
  },
  {
    id: 'revpkg-sub-premium',
    slug: 'premium',
    kind: 'subscription',
    sort: 2,
    priceTzs: 20000,
    durationDays: 30,
    name: { en: 'Premium', sw: 'Premium' },
    description: {
      en: 'More visibility, a Premium badge and extra portfolio space.',
      sw: 'Mwonekano zaidi, beji ya Premium na nafasi zaidi ya kwingineko.',
    },
    benefits: [
      { en: 'Promotional Premium badge on your listings', sw: 'Beji ya promosheni ya Premium kwenye orodha yako' },
      { en: 'Increased visibility in marketplace search and categories', sw: 'Mwonekano zaidi kwenye utafutaji na kategoria za soko' },
      { en: 'Priority placement in recommended vendors', sw: 'Nafasi ya kipaumbele kwenye watoa huduma wanaopendekezwa' },
      { en: 'Up to 30 portfolio images', sw: 'Hadi picha 30 za kwingineko' },
      { en: 'Additional business profile features', sw: 'Vipengele zaidi vya wasifu wa biashara' },
    ],
    features: SUBSCRIPTION_FEATURES.premium,
  },
  {
    id: 'revpkg-sub-business',
    slug: 'business',
    kind: 'subscription',
    sort: 3,
    priceTzs: 50000,
    durationDays: 30,
    name: { en: 'Business', sw: 'Biashara' },
    description: {
      en: 'Maximum visibility and a Business badge for growing teams.',
      sw: 'Mwonekano wa juu zaidi na beji ya Biashara kwa timu zinazokua.',
    },
    benefits: [
      { en: 'Promotional Business badge on your listings', sw: 'Beji ya promosheni ya Biashara kwenye orodha yako' },
      { en: 'Highest visibility in marketplace search and categories', sw: 'Mwonekano wa juu zaidi kwenye utafutaji na kategoria za soko' },
      { en: 'Top priority placement in recommended vendors', sw: 'Nafasi ya kipaumbele cha juu kwenye watoa huduma wanaopendekezwa' },
      { en: 'Up to 100 portfolio images', sw: 'Hadi picha 100 za kwingineko' },
      { en: 'Full set of business profile features', sw: 'Seti kamili ya vipengele vya wasifu wa biashara' },
    ],
    features: SUBSCRIPTION_FEATURES.business,
  },
  {
    id: 'revpkg-feat-home',
    slug: 'featured-homepage',
    kind: 'featured',
    sort: 4,
    priceTzs: 30000,
    durationDays: 30,
    name: { en: 'Homepage Featured Placement', sw: 'Nafasi ya Kipekee ya Ukurasa wa Nyumbani' },
    description: {
      en: 'A clearly labelled Featured placement on the MY DAY homepage.',
      sw: 'Nafasi ya Kipekee iliyoandikwa wazi kwenye ukurasa wa nyumbani wa MY DAY.',
    },
    benefits: [
      { en: 'Featured section on the homepage', sw: 'Sehemu ya watoa huduma waliyoangaziwa kwenye ukurasa wa nyumbani' },
      { en: 'Priority position above standard listings', sw: 'Nafasi ya kipaumbele juu ya orodha za kawaida' },
      { en: 'Clearly labelled placement that expires automatically', sw: 'Nafasi iliyoandikwa wazi inayoisha kiotomatiki' },
    ],
    features: { badge: 'Featured', priorityWeight: 100, maxPortfolioImages: 0, increasedVisibility: true, priorityPlacement: true, featuredProfile: false },
  },
  {
    id: 'revpkg-feat-cat',
    slug: 'featured-category',
    kind: 'featured',
    sort: 5,
    priceTzs: 15000,
    durationDays: 30,
    name: { en: 'Category Featured Placement', sw: 'Nafasi ya Kipekee ya Kategoria' },
    description: {
      en: 'A Featured placement in one wedding service category.',
      sw: 'Nafasi ya Kipekee katika kategoria moja ya huduma za harusi.',
    },
    benefits: [
      { en: 'Featured placement on your chosen category page', sw: 'Nafasi ya Kipekee kwenye ukurasa wa kategoria uliyochagua' },
      { en: 'Priority position in category listings', sw: 'Nafasi ya kipaumbele kwenye orodha za kategoria' },
      { en: 'Clearly labelled placement that expires automatically', sw: 'Nafasi iliyoandikwa wazi inayoisha kiotomatiki' },
    ],
    features: { badge: 'Featured', priorityWeight: 80, maxPortfolioImages: 0, increasedVisibility: true, priorityPlacement: true, featuredProfile: false },
  },
  {
    id: 'revpkg-ad-home',
    slug: 'homepage-banner-ad',
    kind: 'advertising',
    sort: 6,
    priceTzs: 50000,
    durationDays: 14,
    defaultPlacement: 'homepage_banner',
    name: { en: 'Homepage Banner Advertising', sw: 'Matangazo ya Bango la Ukurasa wa Nyumbani' },
    description: {
      en: 'A managed advertising banner on the MY DAY homepage.',
      sw: 'Bango la matangazo linalosimamiwa kwenye ukurasa wa nyumbani wa MY DAY.',
    },
    benefits: [
      { en: 'Banner placement on the homepage', sw: 'Nafasi ya bango kwenye ukurasa wa nyumbani' },
      { en: 'Clear Advertisement label', sw: 'Lebo wazi ya Tangazo' },
      { en: 'Start and end dates set after payment verification', sw: 'Tarehe za kuanza na kuisha huwekwa baada ya uthibitishaji wa malipo' },
    ],
    features: { badge: '', priorityWeight: 0, maxPortfolioImages: 0, increasedVisibility: false, priorityPlacement: false, featuredProfile: false },
  },
  {
    id: 'revpkg-ad-market',
    slug: 'marketplace-banner-ad',
    kind: 'advertising',
    sort: 7,
    priceTzs: 35000,
    durationDays: 14,
    defaultPlacement: 'marketplace_banner',
    name: { en: 'Marketplace Banner Advertising', sw: 'Matangazo ya Bango la Soko' },
    description: {
      en: 'A managed advertising banner on the vendor marketplace.',
      sw: 'Bango la matangazo linalosimamiwa kwenye soko la watoa huduma.',
    },
    benefits: [
      { en: 'Banner placement on the marketplace page', sw: 'Nafasi ya bango kwenye ukurasa wa soko' },
      { en: 'Clear Advertisement label', sw: 'Lebo wazi ya Tangazo' },
      { en: 'Start and end dates set after payment verification', sw: 'Tarehe za kuanza na kuisha huwekwa baada ya uthibitishaji wa malipo' },
    ],
    features: { badge: '', priorityWeight: 0, maxPortfolioImages: 0, increasedVisibility: false, priorityPlacement: false, featuredProfile: false },
  },
  {
    id: 'revpkg-plan-consult',
    slug: 'premium-planning-consultation',
    kind: 'planning_service',
    sort: 8,
    priceTzs: 50000,
    durationDays: 0,
    name: { en: 'Premium Wedding Planning Consultation', sw: 'Ushauri wa Kipekee wa Kupanga Harusi' },
    description: {
      en: 'A private planning session with a MY DAY wedding planner. Optional paid service; the free AI Planner stays free.',
      sw: 'Kikao cha faragha cha kupanga na mpangaji wa harusi wa MY DAY. Huduma ya hiari ya kulipia; AI Planner ya bure inabaki bure.',
    },
    benefits: [
      { en: 'Dedicated planning consultation with a MY DAY planner', sw: 'Ushauri wa kupanga na mpangaji wa MY DAY' },
      { en: 'Budget and vendor shortlist review', sw: 'Mapitio ya bajeti na orodha fupi ya watoa huduma' },
      { en: 'Action plan you can apply in the free AI Planner', sw: 'Mpango wa utekelezaji unaoweza kutumia kwenye AI Planner ya bure' },
    ],
    features: { badge: '', priorityWeight: 0, maxPortfolioImages: 0, increasedVisibility: false, priorityPlacement: false, featuredProfile: false },
  },
  {
    id: 'revpkg-plan-coord',
    slug: 'wedding-day-coordination',
    kind: 'planning_service',
    sort: 9,
    priceTzs: 250000,
    durationDays: 0,
    name: { en: 'Premium Wedding Day Coordination', sw: 'Uratibu wa Kipekee wa Siku ya Harusi' },
    description: {
      en: 'Coordinated support for your wedding day from the MY DAY planning team. Optional paid service.',
      sw: 'Msaada wa uratibu wa siku ya harusi kutoka timu ya kupanga ya MY DAY. Huduma ya hiari ya kulipia.',
    },
    benefits: [
      { en: 'Wedding day timeline coordination', sw: 'Uratibu wa ratiba ya siku ya harusi' },
      { en: 'Supplier check-ins and on-day support', sw: 'Mawasiliano na watoa huduma na msaada wa siku husika' },
      { en: 'Works alongside your free MY DAY AI Planner plan', sw: 'Hufanya kazi pamoja na mpango wako wa bure wa AI Planner' },
    ],
    features: { badge: '', priorityWeight: 0, maxPortfolioImages: 0, increasedVisibility: false, priorityPlacement: false, featuredProfile: false },
  },
];

export function seedRevenuePackages() {
  const now = new Date().toISOString();
  return PACKAGES.map(p => ({
    ...p,
    active: true,
    benefits: p.benefits.map(b => ({ ...b })),
    features: { ...p.features },
    createdAt: now,
    updatedAt: now,
  }));
}

export function defaultPaymentInstructions() {
  return {
    methods: {
      mpesa: {
        enabled: false,
        accountName: '',
        phone: '',
        instructions: {
          en: 'Send the exact package amount by M-Pesa, then enter the transaction reference below.',
          sw: 'Tuma kiasi kamili cha kifurushi kwa M-Pesa, kisha uweke kumbukumbu ya muamala hapa chini.',
        },
      },
      mixx: {
        enabled: false,
        accountName: '',
        phone: '',
        instructions: {
          en: 'Send the exact package amount by Mixx by Yas, then enter the transaction reference below.',
          sw: 'Tuma kiasi kamili cha kifurushi kwa Mixx by Yas, kisha uweke kumbukumbu ya muamala hapa chini.',
        },
      },
      airtel_money: {
        enabled: false,
        accountName: '',
        phone: '',
        instructions: {
          en: 'Send the exact package amount by Airtel Money, then enter the transaction reference below.',
          sw: 'Tuma kiasi kamili cha kifurushi kwa Airtel Money, kisha uweke kumbukumbu ya muamala hapa chini.',
        },
      },
      bank_transfer: {
        enabled: false,
        bankName: '',
        accountName: '',
        accountNumber: '',
        branch: '',
        instructions: {
          en: 'Transfer the exact package amount to the bank account above, then enter the bank reference below.',
          sw: 'Hamisha kiasi kamili cha kifurushi kwenye akaunti ya benki hapo juu, kisha uweke kumbukumbu ya benki hapa chini.',
        },
      },
      cash: {
        enabled: false,
        officeAddress: '',
        contactPhone: '',
        instructions: {
          en: 'Pay in person at the MY DAY office and enter the receipt reference below.',
          sw: 'Lipa ana kwa ana ofisi ya MY DAY kisha uweke kumbukumbu ya risiti hapa chini.',
        },
      },
    },
  };
}

export function seedRevenueSettings() {
  const now = new Date().toISOString();
  return [{
    id: 'payment_instructions',
    ...defaultPaymentInstructions(),
    updatedBy: null,
    updatedAt: now,
  }];
}
