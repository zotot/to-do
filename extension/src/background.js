import { STORES, asinFrom, productUrl } from "./lib/stores.js";
import { parseProduct, parseRates } from "./lib/parse.js";
import { DAY, addPoint, alertFor, bestSeries, change, seriesEur, stats, toEur } from "./lib/history.js";

const HOUR = 3_600_000;
const FRESH = HOUR; // pas de nouvelle requête si le relevé a moins d'une heure
const PAUSE = 6 * HOUR; // un pays qui demande un captcha est laissé tranquille
const STALE = 7 * DAY; // au-delà, un prix non revérifié ne compte plus
const MAX_UNTRACKED = 300;
const DEFAULTS = {
  stores: ["fr", "de", "it", "es", "be", "nl"],
  interval: 12, threshold: 5, notifyDrop: true, notifyRise: true, keepa: true,
};

const db = chrome.storage.local;
const read = async (key, fallback) => (await db.get(key))[key] ?? fallback;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getSettings = async () => ({ ...DEFAULTS, ...(await read("settings", {})) });
const euros = (n) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

// Toutes les écritures passent par une file, sinon deux relevés simultanés s'écrasent.
let queue = Promise.resolve();
function exclusive(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}
const update = (key, fallback, fn) => exclusive(async () => {
  const value = fn(await read(key, fallback));
  await db.set({ [key]: value });
  return value;
});
const newProduct = (asin) => ({ asin, title: "", image: null, tracked: false, target: null, seenAt: Date.now(), checkedAt: 0, offers: {}, history: {} });
const updateProduct = (asin, fn) => update(`p:${asin}`, newProduct(asin), (p) => { fn(p); return p; });

async function getRates() {
  const cached = await read("rates", null);
  if (cached && Date.now() - cached.at < 12 * HOUR) return cached.rates;
  try {
    const res = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", { signal: AbortSignal.timeout(10_000) });
    const rates = res.ok && parseRates(await res.text());
    if (rates) {
      await db.set({ rates: { at: Date.now(), rates } });
      return rates;
    }
  } catch { /* on garde les derniers taux connus */ }
  return cached?.rates ?? { EUR: 1 };
}

async function fetchOffer(store, asin, force) {
  const paused = await read("paused", {});
  if (!force && paused[store] > Date.now()) return { status: "captcha" };
  let result;
  try {
    const res = await fetch(productUrl(store, asin), { credentials: "include", signal: AbortSignal.timeout(20_000) });
    if (res.status === 404) return { status: "missing" };
    result = res.status === 429 || res.status === 503
      ? { status: "captcha" }
      : parseProduct(await res.text(), asin, STORES[store].currency);
  } catch {
    return { status: "error" };
  }
  if (result.status === "captcha") await update("paused", {}, (p) => ({ ...p, [store]: Date.now() + PAUSE }));
  else if (paused[store]) await update("paused", {}, ({ [store]: _, ...rest }) => rest);
  return result;
}

const running = new Map();
function refresh(asin, opts = {}) {
  if (!running.has(asin)) running.set(asin, doRefresh(asin, opts).finally(() => running.delete(asin)));
  return running.get(asin);
}

async function doRefresh(asin, { force = false, gentle = false }) {
  const { stores } = await getSettings();
  const todo = [...stores];
  const results = {};
  const worker = async () => {
    for (let s; (s = todo.shift());) {
      results[s] = await fetchOffer(s, asin, force);
      if (gentle && todo.length) await sleep(800 + Math.random() * 1500);
    }
  };
  await Promise.all(Array.from({ length: gentle ? 1 : 3 }, worker));

  const now = Date.now();
  await updateProduct(asin, (p) => {
    p.checkedAt = now;
    for (const s of stores) {
      const r = results[s];
      const points = p.history[s] ?? [];
      const old = p.offers[s];
      if (r.title && (!p.title || s === "fr")) p.title = r.title;
      if (r.image && !p.image) p.image = r.image;
      if (r.status === "ok") {
        p.offers[s] = { status: "ok", price: r.price, currency: r.currency, shipping: r.shipping, okAt: now };
        p.history[s] = addPoint(points, now, r.price, r.currency);
      } else if (r.status === "captcha" || r.status === "error") {
        // Échec de lecture : ce n'est pas un changement de prix, on garde le dernier connu.
        const keep = old?.price && now - old.okAt < STALE;
        p.offers[s] = keep ? { ...old, status: r.status } : { status: r.status };
        if (!keep) p.history[s] = addPoint(points, now, null);
      } else {
        p.offers[s] = { status: r.status };
        p.history[s] = addPoint(points, now, null);
      }
    }
  });
  await checkAlerts(asin);
  await prune();
}

async function buildView(asin) {
  const [p, settings, rates] = await Promise.all([read(`p:${asin}`, null), getSettings(), getRates()]);
  if (!p) return null;
  const now = Date.now();
  const series = {};
  const offers = settings.stores.map((s) => {
    const o = p.offers[s] ?? { status: "pending" };
    series[s] = seriesEur(p.history[s] ?? [], rates);
    const eur = toEur(o.price, o.currency, rates);
    const ship = toEur(o.shipping, o.currency, rates);
    return {
      ...o, store: s, ...STORES[s], currency: o.currency ?? STORES[s].currency, url: productUrl(s, asin),
      eur, ship, total: eur === null ? null : Math.round((eur + (ship ?? 0)) * 100) / 100,
      change: change(series[s], 30, now),
    };
  }).sort((a, b) => (a.total ?? Infinity) - (b.total ?? Infinity));
  const best = bestSeries(Object.values(series));
  const { history, offers: _, ...product } = p;
  return {
    ...product, now, keepa: settings.keepa, nextAt: p.checkedAt + settings.interval * HOUR, offers, series, best,
    current: best.at(-1)?.[1] ?? null,
    stats: stats(best, now),
    changes: { d7: change(best, 7, now), d30: change(best, 30, now), d90: change(best, 90, now) },
  };
}

async function checkAlerts(asin) {
  const [view, settings] = await Promise.all([buildView(asin), getSettings()]);
  if (!view?.tracked || view.current === null) return;
  const price = view.current;
  const alert = alertFor(view.alertRef, price, settings);
  const hit = view.target && price <= view.target && !view.targetHit;
  await updateProduct(asin, (p) => {
    if (alert || !p.alertRef) p.alertRef = price;
    p.targetHit = Boolean(p.target && price <= p.target);
  });
  if (!alert && !hit) return;
  const store = view.offers.find((o) => o.eur === price);
  const pct = alert && `${Math.abs(alert.pct).toFixed(0)} %`;
  chrome.notifications.create(`${store?.store ?? "fr"}:${asin}`, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/128.png"),
    title: hit ? `🎯 Prix cible atteint : ${euros(price)}`
      : alert.kind === "drop" ? `▼ Baisse de ${pct} : ${euros(price)}` : `▲ Hausse de ${pct} : ${euros(price)}`,
    message: `${view.title || asin}${store ? ` – Amazon ${store.name}` : ""}`,
  });
}

chrome.notifications.onClicked.addListener((id) => {
  const [store, asin] = id.split(":");
  chrome.tabs.create({ url: productUrl(store, asin) });
  chrome.notifications.clear(id);
});

async function allProducts() {
  const all = await db.get(null);
  return Object.entries(all).filter(([k]) => k.startsWith("p:")).map(([, p]) => p);
}

async function prune() {
  const old = (await allProducts()).filter((p) => !p.tracked).sort((a, b) => b.seenAt - a.seenAt).slice(MAX_UNTRACKED);
  if (old.length) await db.remove(old.map((p) => `p:${p.asin}`));
}

// Un seul produit par passage : les relevés sont étalés plutôt que groupés.
async function tick() {
  const { interval } = await getSettings();
  const due = (await allProducts())
    .filter((p) => p.tracked && Date.now() - p.checkedAt >= interval * HOUR)
    .sort((a, b) => a.checkedAt - b.checkedAt)[0];
  if (due) await refresh(due.asin, { gentle: true });
}
const schedule = async () => {
  if (!await chrome.alarms.get("tick")) await chrome.alarms.create("tick", { periodInMinutes: 5, delayInMinutes: 1 });
};
schedule();
// Sans ces deux écouteurs, rien ne réveille l'extension au démarrage si le navigateur a oublié l'alarme.
chrome.runtime.onStartup.addListener(schedule);
chrome.runtime.onInstalled.addListener(schedule);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "tick") return tick(); });
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL("src/dashboard.html") }));

function cleanSettings(s) {
  const number = (v, min, max, fallback) => (Number(v) >= min && Number(v) <= max ? Number(v) : fallback);
  const stores = Object.keys(STORES).filter((k) => s.stores?.includes(k));
  return {
    stores: stores.length ? stores : DEFAULTS.stores,
    interval: number(s.interval, 3, 168, DEFAULTS.interval),
    threshold: number(s.threshold, 1, 90, DEFAULTS.threshold),
    notifyDrop: Boolean(s.notifyDrop),
    notifyRise: Boolean(s.notifyRise),
    keepa: s.keepa !== false, // absent des sauvegardes antérieures à la 1.2
  };
}

// L'image passe par ici plutôt que par la page Amazon : ni cookie, ni page d'origine transmis à Keepa.
const KEEPA_EMPTY = 5168; // taille exacte de l'image « no price history available »
const keepaCache = new Map();
async function keepaImage(asin, store, days, narrow) {
  const domain = Object.hasOwn(STORES, store) && STORES[store].keepa;
  if (!domain || !(await getSettings()).keepa) return null;
  const query = new URLSearchParams({
    asin, domain, amazon: 1, new: 1, used: 0, range: Math.min(36500, Math.max(1, Math.round(days) || 90)),
    width: narrow ? 420 : 620, height: narrow ? 230 : 260,
  }).toString();
  const hit = keepaCache.get(query);
  if (hit && Date.now() - hit.at < 6 * HOUR) return hit.image;
  const res = await fetch(`https://graph.keepa.com/pricehistory.png?${query}`, {
    credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/png")) throw new Error("Keepa ne répond pas.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const image = bytes.length === KEEPA_EMPTY ? null : `data:image/png;base64,${btoa(binary)}`;
  if (keepaCache.size >= 50) keepaCache.delete(keepaCache.keys().next().value);
  keepaCache.set(query, { at: Date.now(), image });
  return image;
}

const handlers = {
  keepa: ({ asin, store, days, narrow }) => keepaImage(asin, store, days, narrow),
  async view({ asin, visit }) {
    if (visit) await updateProduct(asin, (p) => { p.seenAt = Date.now(); });
    return buildView(asin);
  },
  async refresh({ asin, force }) {
    const p = await read(`p:${asin}`, null);
    const { stores } = await getSettings();
    const fresh = p && Date.now() - p.checkedAt < FRESH && stores.every((s) => p.offers[s]);
    if (force || !fresh) await refresh(asin, { force });
    return buildView(asin);
  },
  async track({ asin, tracked }) {
    await updateProduct(asin, (p) => { p.tracked = Boolean(tracked); p.alertRef = null; p.targetHit = false; });
    await checkAlerts(asin); // fixe le prix de référence
    return buildView(asin);
  },
  async target({ asin, target }) {
    await updateProduct(asin, (p) => { p.target = Number(target) > 0 ? Number(target) : null; p.targetHit = false; });
    await checkAlerts(asin);
    return buildView(asin);
  },
  async remove({ asin }) {
    await running.get(asin)?.catch(() => {});
    await exclusive(() => db.remove(`p:${asin}`));
  },
  async list() {
    const products = (await allProducts()).filter((p) => p.tracked || p.checkedAt);
    return Promise.all(products.map((p) => buildView(p.asin)));
  },
  async settings({ value }) {
    if (value) await db.set({ settings: cleanSettings(value) });
    return { settings: await getSettings(), stores: STORES };
  },
  async export() {
    return { app: "prixeurope", version: 1, settings: await getSettings(), products: await allProducts() };
  },
  async import({ data }) {
    if (data?.app !== "prixeurope" || !Array.isArray(data.products)) throw new Error("Ce fichier n'est pas une sauvegarde PrixEurope.");
    const valid = data.products.filter((p) => asinFrom(p?.asin) === p?.asin && p.history && p.offers);
    await exclusive(() => db.set({
      ...Object.fromEntries(valid.map((p) => [`p:${p.asin}`, { ...newProduct(p.asin), ...p }])),
      ...(data.settings && { settings: cleanSettings(data.settings) }),
    }));
    return valid.length;
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const run = async () => {
    if (!Object.hasOwn(handlers, msg?.type)) throw new Error("Action inconnue");
    if ("asin" in msg) {
      msg.asin = asinFrom(msg.asin);
      if (!msg.asin) throw new Error("Adresse Amazon ou code ASIN non reconnu.");
    }
    return handlers[msg.type](msg);
  };
  run().then((data) => reply({ data }), (e) => reply({ error: e.message }));
  return true;
});
