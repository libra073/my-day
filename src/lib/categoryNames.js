// Vendor category names in both languages.
// The category id (for example "photography") is data and stays the same.
// Only the name the user reads changes with the language.
const CATEGORY_NAMES = {
  kumbi: { en: 'Venue', sw: 'Ukumbi' },
  photography: { en: 'Photography', sw: 'Upigaji picha' },
  catering: { en: 'Catering', sw: 'Chakula' },
  entertainment: { en: 'Entertainment', sw: 'Burudani' },
  transport: { en: 'Transport', sw: 'Usafiri' },
  wapambaji: { en: 'Decor', sw: 'Mapambo' },
  saloon: { en: 'Saloon & Barbershop', sw: 'Saluni na Kinyozi' },
  decor: { en: 'Decor', sw: 'Mapambo' },
  venue: { en: 'Venue', sw: 'Ukumbi' },
};

export function categoryName(category, language = 'en') {
  const entry = CATEGORY_NAMES[String(category || '').toLowerCase()];
  if (!entry) return category || '';
  return language === 'sw' ? entry.sw : entry.en;
}

export default CATEGORY_NAMES;
