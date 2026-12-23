// keepa : domaine du graphique Keepa. Les pays sans ce champ ne sont pas couverts par Keepa.
export const STORES = {
  fr: { name: "France", flag: "🇫🇷", host: "www.amazon.fr", keepa: "fr", currency: "EUR" },
  de: { name: "Allemagne", flag: "🇩🇪", host: "www.amazon.de", keepa: "de", currency: "EUR" },
  it: { name: "Italie", flag: "🇮🇹", host: "www.amazon.it", keepa: "it", currency: "EUR" },
  es: { name: "Espagne", flag: "🇪🇸", host: "www.amazon.es", keepa: "es", currency: "EUR" },
  be: { name: "Belgique", flag: "🇧🇪", host: "www.amazon.com.be", currency: "EUR" },
  nl: { name: "Pays-Bas", flag: "🇳🇱", host: "www.amazon.nl", keepa: "nl", currency: "EUR" },
  ie: { name: "Irlande", flag: "🇮🇪", host: "www.amazon.ie", currency: "EUR" },
  uk: { name: "Royaume-Uni", flag: "🇬🇧", host: "www.amazon.co.uk", keepa: "co.uk", currency: "GBP" },
  pl: { name: "Pologne", flag: "🇵🇱", host: "www.amazon.pl", currency: "PLN" },
  se: { name: "Suède", flag: "🇸🇪", host: "www.amazon.se", currency: "SEK" },
};

// th=1&psc=1 : demande la variante exacte (taille, couleur) et non le produit parent.
export const productUrl = (store, asin) => `https://${STORES[store].host}/dp/${asin}?th=1&psc=1`;

/** Accepte une adresse Amazon ou un ASIN seul. */
export function asinFrom(text) {
  const s = String(text || "").trim();
  if (/^[A-Z0-9]{10}$/i.test(s)) return s.toUpperCase();
  const m = s.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/ASIN)\/([A-Z0-9]{10})(?=[/?#]|$)/i);
  return m ? m[1].toUpperCase() : null;
}
