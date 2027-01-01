// Conseil d'achat : règles explicites, chacune donne sa raison. Aucune certitude sur les prix futurs.

const DAY = 86_400_000;
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
export const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

// Jours avant le départ où les prix sont le plus souvent bas : [ouverture, dernière limite].
// Court : moyenne Google Flights pour l'Europe (26 à 79 jours). Long : les sources divergent
// (49 à 120 jours), on prend la borne prudente.
export const WINDOWS = { short: [79, 26], long: [120, 49] };
const LONG_FLIGHT = 360; // minutes, sur un trajet

const euros = (n) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const median = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/**
 * @param trip    { depart: "AAAA-MM-JJ", target: number|null }
 * @param latest  { price, low, high, level, duration } du dernier relevé
 * @param history [[jour, prix]] trié par jour
 */
export function advise(trip, latest, history, today) {
  const days = daysBetween(today, trip.depart);
  const [open, last] = WINDOWS[(latest?.duration ?? 0) >= LONG_FLIGHT ? "long" : "short"];
  const window = { from: addDays(trip.depart, -open), to: addDays(trip.depart, -last) };
  const price = latest?.price ?? null;
  const prices = history.map((h) => h[1]);
  const hasRange = latest?.low > 0 && latest?.high >= latest?.low;
  const normal = hasRange ? (latest.low + latest.high) / 2 : prices.length >= 14 ? median(prices) : null;
  const gap = price && normal ? Math.round(((price - normal) / normal) * 100) : null;
  const confidence = hasRange && prices.length >= 30 ? "bonne" : normal ? "moyenne" : "faible";
  const result = (verdict, title, ...reasons) => ({ verdict, title, reasons: reasons.filter(Boolean), window, days, normal, gap, confidence });

  if (days < 0) return result("past", "Voyage passé");
  if (!price) return result("unknown", "Aucun vol trouvé", "Aucun vol ne correspond à vos critères. Essayez plus d'escales ou une durée plus longue.");

  const level = hasRange
    ? price <= latest.low ? "low" : price > latest.high ? "high" : "typical"
    : latest.level ?? (gap === null ? null : gap <= -15 ? "low" : gap >= 15 ? "high" : "typical");
  const rangeText = hasRange && `Prix habituel pour ce trajet à ces dates : ${euros(latest.low)} à ${euros(latest.high)}.`;
  const before = history.filter(([d]) => d < today && d >= addDays(today, -7)).map((h) => h[1]);
  const trend = before.length >= 3 ? (price - mean(before)) / mean(before) : 0;
  const trendText = Math.abs(trend) >= 0.05 && `Le prix a ${trend > 0 ? "augmenté" : "baissé"} de ${Math.abs(Math.round(trend * 100))} % par rapport aux 7 derniers jours.`;
  const limitText = `Ne décidez pas plus tard que le ${new Date(window.to).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" })} : ensuite, les prix montent souvent.`;

  if (trip.target && price <= trip.target) return result("buy", "Achetez maintenant", `Le prix est sous votre budget de ${euros(trip.target)}.`, rangeText, trendText);
  if (level === "low") return result("buy", "Achetez maintenant", "Le prix est bas pour ce trajet.", rangeText, trendText);
  if (days <= last) {
    return result("buy", level === "high" ? "Achetez, sans trop attendre" : "Achetez maintenant",
      `Le départ est dans ${days} jour${days > 1 ? "s" : ""} : attendre devient risqué.`,
      level === "high" && "Le prix est déjà élevé. Regardez aussi un autre aéroport ou un autre jour si vous le pouvez.", rangeText, trendText);
  }
  if (!level) return result("unknown", "Pas encore assez de relevés", "Le conseil arrivera quand le prix habituel de ce trajet sera connu.", limitText);
  if (level === "high") return result("wait", "Attendez", "Le prix est élevé pour ce trajet, et il reste du temps pour qu'il baisse.", rangeText, trendText, limitText);
  if (days <= open && trend >= 0.08) return result("buy", "Achetez maintenant", "Le prix est encore normal, mais il monte vite.", trendText, rangeText);
  const good = hasRange ? price <= latest.low + (latest.high - latest.low) / 3 : gap <= -8;
  if (days <= open && good) return result("buy", "Achetez maintenant", "Le prix est dans le bas de la fourchette habituelle, au bon moment pour acheter.", rangeText, trendText);
  return result("wait", "Attendez", days > open ? "Il est encore tôt : le prix est normal et rien ne presse." : "Le prix est normal. Il peut encore baisser.", rangeText, trendText, limitText);
}

const DEAL = -30; // écart avec le prix normal, en %

/** Une seule alerte par relevé, la plus importante. state est l'état gardé depuis la dernière alerte. */
export function alertFor(state, advice, price, threshold) {
  if (!price || advice.verdict === "past") return { state, alert: null };
  const next = { verdict: advice.verdict, deal: advice.gap !== null && advice.gap <= DEAL, ref: state?.ref ?? price };
  const pct = ((price - next.ref) / next.ref) * 100;
  let alert = null;
  if (next.deal && !state?.deal) alert = `Bonne affaire : ${advice.gap} % par rapport au prix normal`;
  else if (next.verdict === "buy" && state?.verdict !== "buy") alert = advice.title;
  else if (state && pct <= -threshold) alert = `Baisse de ${Math.round(-pct)} %`;
  else if (state && pct >= threshold) alert = `Hausse de ${Math.round(pct)} %`;
  if (alert) next.ref = price;
  return { state: next, alert };
}
