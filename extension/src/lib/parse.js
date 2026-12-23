// Lecture d'une page produit Amazon. Sans DOMParser : il n'existe pas dans un service worker.

const ENTITIES = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", euro: "€", pound: "£" };

export function decode(s) {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

const text = (html) => decode(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function attr(tag, name) {
  const m = tag?.match(new RegExp(`\\s${escapeRe(name)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  return m ? decode(m[1] ?? m[2]) : null;
}

const tagWith = (html, name, value) =>
  html.match(new RegExp(`<\\w+\\b[^>]*\\s${name}\\s*=\\s*["']${escapeRe(value)}["'][^>]*>`, "i"));

const inputValue = (html, name, value) => attr(tagWith(html, name, value)?.[0], "value");

/** Portion de HTML qui commence à l'élément portant cet id. */
function section(html, id, length) {
  const m = tagWith(html, "id", id);
  return m ? html.slice(m.index, m.index + length) : "";
}

/** "1.299,00 €", "£1,299.00", "1 299,00 €", "1 299 kr" → nombre */
export function parseAmount(s) {
  const m = String(s ?? "").replace(/[\s\u00a0\u202f']/g, "").match(/\d[\d.,]*/);
  if (!m) return null;
  const raw = m[0].replace(/[.,]+$/, "");
  const d = raw.match(/^(.*)[.,](\d{1,2})$/);
  const n = d ? Number(`${d[1].replace(/[.,]/g, "")}.${d[2]}`) : Number(raw.replace(/[.,]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseCurrency(s) {
  const t = String(s ?? "");
  if (/€|EUR/i.test(t)) return "EUR";
  if (/£|GBP/i.test(t)) return "GBP";
  if (/zł|PLN/i.test(t)) return "PLN";
  if (/\bkr\b|\dkr|SEK/i.test(t)) return "SEK";
  if (/\$|USD/i.test(t)) return "USD";
  return null;
}

function findPrice(html) {
  const formAmount = inputValue(html, "name", "items[0.base][customerVisiblePrice][amount]");
  if (Number(formAmount) > 0) {
    return {
      price: Number(formAmount),
      currency: parseCurrency(inputValue(html, "name", "items[0.base][customerVisiblePrice][currencyCode]")),
    };
  }
  const twister = inputValue(html, "id", "twister-plus-price-data-price");
  if (Number(twister) > 0) {
    return {
      price: Number(twister),
      currency: parseCurrency(inputValue(html, "id", "twister-plus-price-data-price-unit")),
    };
  }
  for (const id of ["corePriceDisplay_desktop_feature_div", "corePriceDisplay_mobile_feature_div",
    "corePrice_feature_div", "corePrice_desktop", "apex_desktop"]) {
    const block = section(html, id, 6000);
    // Chaque prix commence par <span class="a-price ...">. Les prix barrés sont écartés.
    const parts = block.split(/(?=<span[^>]*class=["'][^"']*\ba-price\b(?!-)[^"']*["'])/i).slice(1)
      .filter((p) => !/^<span[^>]*(data-a-strike=["']true|a-text-price)/i.test(p));
    parts.sort((a, b) => /^<span[^>]*pricetopay/i.test(b) - /^<span[^>]*pricetopay/i.test(a));
    for (const p of parts) {
      const off = text(p.match(/class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "");
      if (parseAmount(off)) return { price: parseAmount(off), currency: parseCurrency(off) };
      const whole = text(p.match(/a-price-whole["'][^>]*>([\s\S]*?)(?:<span|<\/span)/i)?.[1] ?? "").replace(/\D/g, "");
      if (whole) {
        const cents = p.match(/a-price-fraction["'][^>]*>\s*(\d{1,2})/i)?.[1] ?? "00";
        const symbol = text(p.match(/a-price-symbol["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "");
        return { price: Number(`${whole}.${cents}`), currency: parseCurrency(symbol) };
      }
    }
  }
  for (const id of ["price_inside_buybox", "priceblock_dealprice", "priceblock_ourprice", "kindle-price"]) {
    const t = text(section(html, id, 400).match(/^<[^>]*>([^<]*)/)?.[1] ?? "");
    if (parseAmount(t)) return { price: parseAmount(t), currency: parseCurrency(t) };
  }
  return null;
}

function findShipping(html) {
  const raw = attr(html.match(/<[^>]*\sdata-csa-c-delivery-price\s*=[^>]*>/i)?.[0], "data-csa-c-delivery-price");
  if (!raw) return null;
  if (/grat|free|kosten(los|frei)|darmow|\bfri\b/i.test(raw)) return 0;
  return parseAmount(raw);
}

/**
 * status : ok | unavailable (pas d'offre neuve) | used (occasion seulement)
 *        | variant (Amazon a servi un autre produit) | captcha | error
 */
export function parseProduct(html, asin, defaultCurrency) {
  const titleTag = tagWith(html, "id", "productTitle");
  if (!titleTag) {
    return { status: /captcha|gokuProps|api-services-support@amazon/i.test(html) ? "captcha" : "error" };
  }
  const start = titleTag.index + titleTag[0].length;
  const title = text(html.slice(start, html.indexOf("</", start)));
  const img = tagWith(html, "id", "landingImage")?.[0];
  const image = attr(img, "data-old-hires") || attr(img, "src") || null;
  const info = { title, image: /^https:/.test(image ?? "") ? image : null };

  const served = inputValue(html, "id", "ASIN") ?? inputValue(html, "name", "ASIN");
  if (served && served.toUpperCase() !== asin) return { status: "variant" };
  if (tagWith(html, "id", "outOfStock")) return { ...info, status: "unavailable" };
  if (tagWith(html, "id", "usedOnlyBuybox")) return { ...info, status: "used" };

  const found = findPrice(html);
  if (!found) return { ...info, status: "unavailable" };
  return {
    ...info,
    status: "ok",
    price: found.price,
    currency: found.currency ?? defaultCurrency,
    shipping: findShipping(html),
  };
}

/** Taux de la BCE : 1 EUR = x devise */
export function parseRates(xml) {
  const rates = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) rates[m[1]] = Number(m[2]);
  return rates.GBP ? rates : null;
}
