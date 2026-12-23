// Historique : liste de points [date ms, prix | null, devise], un point par changement.
// Un prix reste valable jusqu'au point suivant ; null = plus d'offre.

export const DAY = 86_400_000;

export function addPoint(points, t, price, currency) {
  const last = points.at(-1);
  if (!last && price === null) return points;
  if (last && last[1] === price && (price === null || last[2] === currency)) return points;
  return [...points, [t, price, price === null ? null : currency]];
}

export function toEur(amount, currency, rates) {
  if (amount === null || amount === undefined) return null;
  if (currency === "EUR") return amount;
  return rates?.[currency] ? Math.round((amount / rates[currency]) * 100) / 100 : null;
}

// Taux du jour pour tout l'historique : une courbe bouge parce qu'Amazon a changé
// son prix, jamais parce que la livre ou le zloty a bougé.
export const seriesEur = (points, rates) => points.map(([t, p, c]) => [t, toEur(p, c, rates)]);

export function valueAt(series, t) {
  let v = null;
  for (const [pt, p] of series) {
    if (pt > t) break;
    v = p;
  }
  return v;
}

/** Prix le plus bas, tous pays confondus, à chaque instant. */
export function bestSeries(list) {
  const times = [...new Set(list.flatMap((s) => s.map((p) => p[0])))].sort((a, b) => a - b);
  const out = [];
  for (const t of times) {
    const values = list.map((s) => valueAt(s, t)).filter((v) => v !== null);
    const best = values.length ? Math.min(...values) : null;
    if (!out.length ? best !== null : out.at(-1)[1] !== best) out.push([t, best]);
  }
  return out;
}

/** Évolution entre il y a `days` jours et maintenant (ou depuis le premier relevé). */
export function change(series, days, now) {
  const to = valueAt(series, now);
  if (to === null) return null;
  const since = now - days * DAY;
  let from = valueAt(series, since);
  let at = since;
  if (from === null) {
    const first = series.find(([t, p]) => t >= since && p !== null);
    if (!first) return null;
    [at, from] = first;
  }
  return { from, to, since: at, diff: Math.round((to - from) * 100) / 100, pct: ((to - from) / from) * 100 };
}

/** Min, max, et moyenne pondérée par la durée de chaque prix. */
export function stats(series, now) {
  let min = null, max = null, sum = 0, time = 0;
  series.forEach(([t, p], i) => {
    if (p === null) return;
    if (!min || p < min.price) min = { price: p, at: t };
    if (!max || p > max.price) max = { price: p, at: t };
    const d = Math.max(1, (series[i + 1]?.[0] ?? now) - t);
    sum += p * d;
    time += d;
  });
  return min && { min, max, avg: Math.round((sum / time) * 100) / 100, since: series[0][0] };
}

/** Une alerte part quand l'écart cumulé depuis la dernière alerte dépasse le seuil. */
export function alertFor(ref, price, settings) {
  if (!ref || !price) return null;
  const pct = ((price - ref) / ref) * 100;
  if (settings.notifyDrop && pct <= -settings.threshold) return { kind: "drop", pct };
  if (settings.notifyRise && pct >= settings.threshold) return { kind: "rise", pct };
  return null;
}
